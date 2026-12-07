import { useState, useRef, useCallback, useEffect } from 'react';
import { createSentenceChunker } from '../lib/speechChunker.js';
import { createSileroVad } from '../lib/sileroVad.js';
import { createSpeechQueue } from '../lib/speechQueue.js';

const BAR_COUNT = 35;
const VAD_SPEECH_THRESHOLD = 0.028;
const VAD_SILENCE_MS = 480;
const MAX_RECORD_MS = 25000;
const WARM_MIC_IDLE_MS = 90000;

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function float32ToPcm16Base64(float32) {
  const len = float32.length;
  const bytes = new Uint8Array(len * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < len; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function normalizeJarvisClientTranscript(text) {
  return String(text || '')
    .trim()
    .replace(
      /^(hey|hi|hello|yo|ok|okay)?[\s,.-]*(starbucks|chavez|jarves|jarvish|j\.a\.r\.v\.i\.s\.?)\b/i,
      (_m, prefix) => `${prefix ? `${prefix.trim()} ` : ''}Jarvis`
    )
    .trim();
}

/**
 * Instant Hybrid Voice Engine:
 * - Keeps a warm microphone MediaStream (auto-released after 90s idle) for <20ms mic start
 * - Uses Silero VAD v5 AudioWorklet (with seamless energy-VAD MediaRecorder fallback)
 * - Runs browser Web Speech Recognition in parallel with raw 16kHz PCM /api/stt fallback
 * - Streams /api/chat/stream tokens directly into a sentence-level ElevenLabs prefetch queue
 */
export function useVoiceEngine({ voiceId, voicePreset, voiceSpeed, onNewExchange }) {
  const [voiceState, setVoiceState] = useState('idle'); // 'idle' | 'listening' | 'transcribing' | 'processing' | 'speaking'
  const [transcript, setTranscript] = useState('');
  const [replyText, setReplyText] = useState('');
  const [voiceError, setVoiceError] = useState(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [waveformBars, setWaveformBars] = useState(() => new Array(BAR_COUNT).fill(0));

  const mediaRecorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const maxTimerRef = useRef(null);
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const rafRef = useRef(null);
  const warmStreamRef = useRef(null);
  const warmStreamTimerRef = useRef(null);
  const streamSourceRef = useRef(null);
  const recognitionRef = useRef(null);
  const handledByWebSpeechRef = useRef(false);
  const latestInterimRef = useRef('');
  const audioElRef = useRef(null);
  const speechQueueRef = useRef(null);
  const sileroVadRef = useRef(null);
  const sileroInitTriedRef = useRef(false);
  const vadCallbacksRef = useRef({ onSpeechStart: null, onSpeechEnd: null });
  const voiceStateRef = useRef('idle');

  useEffect(() => {
    voiceStateRef.current = voiceState;
  }, [voiceState]);

  const releaseWarmStream = useCallback(() => {
    if (warmStreamTimerRef.current) {
      clearTimeout(warmStreamTimerRef.current);
      warmStreamTimerRef.current = null;
    }
    if (sileroVadRef.current) {
      try {
        sileroVadRef.current.destroy();
      } catch {}
      sileroVadRef.current = null;
      sileroInitTriedRef.current = false;
    }
    if (streamSourceRef.current) {
      try {
        streamSourceRef.current.disconnect();
      } catch {}
      streamSourceRef.current = null;
    }
    if (warmStreamRef.current) {
      warmStreamRef.current.getTracks().forEach((t) => t.stop());
      warmStreamRef.current = null;
    }
  }, []);

  const scheduleWarmRelease = useCallback(() => {
    if (warmStreamTimerRef.current) clearTimeout(warmStreamTimerRef.current);
    warmStreamTimerRef.current = setTimeout(releaseWarmStream, WARM_MIC_IDLE_MS);
  }, [releaseWarmStream]);

  const stopRecognition = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }
  }, []);

  const stopAnalyser = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (maxTimerRef.current) {
      clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
    setAudioLevel(0);
    setWaveformBars(new Array(BAR_COUNT).fill(0));
  }, []);

  const ensureAudioContext = useCallback(() => {
    if (!audioCtxRef.current) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }, []);

  const startVisualizerLoop = useCallback((analyser, vadOptions = null) => {
    const data = new Uint8Array(analyser.frequencyBinCount);
    const half = Math.floor(BAR_COUNT / 2);

    let speechDetected = false;
    let lastSpeechAt = performance.now();
    let lastUiUpdateAt = 0;

    const tick = () => {
      analyser.getByteFrequencyData(data);
      let sum = 0;
      const bars = new Array(BAR_COUNT).fill(0);

      for (let i = 0; i <= half; i++) {
        const bin = Math.min(data.length - 1, Math.floor((i / (half + 1)) * (data.length * 0.55)));
        const val = data[bin] / 255;
        sum += val;
        bars[half - i] = val;
        bars[half + i] = val;
      }

      const normLevel = Math.min(1, (sum / (half + 1)) * 1.6);
      const now = performance.now();
      if (now - lastUiUpdateAt >= 45) {
        lastUiUpdateAt = now;
        setAudioLevel(normLevel);
        setWaveformBars(bars);
      }

      if (vadOptions && mediaRecorderRef.current?.state === 'recording') {
        if (normLevel >= VAD_SPEECH_THRESHOLD) {
          speechDetected = true;
          lastSpeechAt = now;
        } else if (speechDetected && now - lastSpeechAt >= VAD_SILENCE_MS) {
          vadOptions.onSilenceStop();
          return;
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const attachAudioAnalyser = useCallback(
    (audio) => {
      try {
        const ctx = ensureAudioContext();
        const source = ctx.createMediaElementSource(audio);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        analyserRef.current = analyser;
        startVisualizerLoop(analyser, null);
      } catch {}
    },
    [ensureAudioContext, startVisualizerLoop]
  );

  const speakText = useCallback(
    async (text, overrides = {}) => {
      if (!text || !text.trim()) return;
      try {
        if (speechQueueRef.current) {
          speechQueueRef.current.stop();
          speechQueueRef.current = null;
        }
        if (audioElRef.current) {
          audioElRef.current.pause();
          audioElRef.current = null;
        }
        setVoiceState('speaking');
        setVoiceError(null);

        const payload = {
          text,
          voiceId: overrides.voiceId || voiceId,
          voicePreset: overrides.voicePreset || voicePreset,
          voiceSpeed: overrides.voiceSpeed ?? voiceSpeed,
        };

        const playAudioElement = async (srcUrl, revokeAfter = false) => {
          const audio = new Audio(srcUrl);
          audio.preload = 'auto';
          audioElRef.current = audio;
          attachAudioAnalyser(audio);

          try {
            await new Promise((resolve, reject) => {
              audio.onended = resolve;
              audio.onerror = () => reject(new Error('Audio playback failed'));
              audio.play().catch(reject);
            });
          } finally {
            if (revokeAfter) URL.revokeObjectURL(srcUrl);
          }
        };

        let streamed = false;
        try {
          const prepRes = await fetch('/api/tts/prepare', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (prepRes.ok) {
            const prep = await prepRes.json();
            if (prep.streamUrl) {
              await playAudioElement(prep.streamUrl, false);
              streamed = true;
            }
          }
        } catch {}

        if (!streamed) {
          const res = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });

          if (!res.ok) {
            const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
            throw new Error(err.error || 'TTS failed');
          }

          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          await playAudioElement(url, true);
        }
      } catch (err) {
        setVoiceError(err.message);
      } finally {
        stopAnalyser();
        setVoiceState('idle');
      }
    },
    [voiceId, voicePreset, voiceSpeed, attachAudioAnalyser, stopAnalyser]
  );

  const stopSpeaking = useCallback(() => {
    if (speechQueueRef.current) {
      speechQueueRef.current.stop();
      speechQueueRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    stopAnalyser();
    setVoiceState('idle');
  }, [stopAnalyser]);

  const sendVoiceQuery = useCallback(
    async (spokenText) => {
      const clean = normalizeJarvisClientTranscript(spokenText);
      if (!clean) {
        setVoiceState('idle');
        return;
      }

      if (speechQueueRef.current) {
        speechQueueRef.current.stop();
        speechQueueRef.current = null;
      }

      setVoiceState('processing');
      setVoiceError(null);

      const queue = createSpeechQueue({
        voiceId,
        voicePreset,
        voiceSpeed,
        attachAnalyser: attachAudioAnalyser,
        onFirstPlay: () => setVoiceState('speaking'),
      });
      speechQueueRef.current = queue;

      let emittedChunks = 0;
      const chunker = createSentenceChunker((chunk) => {
        emittedChunks += 1;
        setVoiceState('speaking');
        queue.push(chunk);
      });

      try {
        const res = await fetch('/api/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: clean, source: 'voice' }),
        });

        if (!res.ok || !res.body) {
          const errData = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
          throw new Error(errData.error || `HTTP ${res.status}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let sseBuffer = '';
        let accumulated = '';
        let doneData = null;

        const handleSseBlock = (block) => {
          const lines = block.split(/\r?\n/);
          let eventName = 'message';
          const dataLines = [];
          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }
          if (dataLines.length === 0) return;
          let payload;
          try {
            payload = JSON.parse(dataLines.join('\n'));
          } catch {
            return;
          }

          if (eventName === 'delta') {
            const deltaText = payload?.text || '';
            if (deltaText) {
              accumulated += deltaText;
              setReplyText(accumulated);
              chunker.push(deltaText);
            }
          } else if (eventName === 'tool_call') {
            // Tool execution indicators ignored in voice TTS stream
          } else if (eventName === 'done') {
            doneData = payload;
            if (payload?.reply) {
              setReplyText(payload.reply);
            }
            chunker.flush();
            if (onNewExchange && payload) {
              onNewExchange(clean, payload);
            }
          } else if (eventName === 'error') {
            throw new Error(payload?.error || 'Voice stream failed');
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          sseBuffer += decoder.decode(value, { stream: true });
          const blocks = sseBuffer.split(/\r?\n\r?\n/);
          sseBuffer = blocks.pop() || '';
          for (const block of blocks) {
            if (block.trim()) handleSseBlock(block);
          }
        }
        if (sseBuffer.trim()) {
          handleSseBlock(sseBuffer);
        }

        if (!doneData) {
          chunker.flush();
        }

        await queue.end();

        if (emittedChunks === 0) {
          const fallbackReply = doneData?.reply || accumulated;
          if (fallbackReply && fallbackReply.trim()) {
            await speakText(fallbackReply);
            return;
          }
        }

        stopAnalyser();
        setVoiceState('idle');
      } catch (err) {
        queue.stop();
        stopAnalyser();
        setVoiceError(err.message);
        setVoiceState('idle');
      } finally {
        if (speechQueueRef.current === queue) {
          speechQueueRef.current = null;
        }
      }
    },
    [voiceId, voicePreset, voiceSpeed, attachAudioAnalyser, onNewExchange, speakText, stopAnalyser]
  );

  const finishRecording = useCallback(() => {
    stopRecognition();
    if (maxTimerRef.current) {
      clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
    if (sileroVadRef.current) {
      try {
        sileroVadRef.current.pause();
      } catch {}
    }

    if (
      !handledByWebSpeechRef.current &&
      latestInterimRef.current &&
      latestInterimRef.current.trim().length > 1
    ) {
      handledByWebSpeechRef.current = true;
      const instantText = normalizeJarvisClientTranscript(latestInterimRef.current);
      setTranscript(instantText);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      stopAnalyser();
      scheduleWarmRelease();
      sendVoiceQuery(instantText);
      return;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    } else if (sileroVadRef.current && !handledByWebSpeechRef.current) {
      stopAnalyser();
      scheduleWarmRelease();
      setVoiceState('idle');
    }
  }, [scheduleWarmRelease, sendVoiceQuery, stopAnalyser, stopRecognition]);

  const getOrCreateMicStream = useCallback(async () => {
    const existing = warmStreamRef.current;
    if (existing && existing.getAudioTracks().some((t) => t.readyState === 'live')) {
      scheduleWarmRelease();
      return existing;
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    warmStreamRef.current = stream;
    scheduleWarmRelease();
    return stream;
  }, [scheduleWarmRelease]);

  const startListening = useCallback(async () => {
    setVoiceError(null);
    if (voiceStateRef.current === 'speaking') {
      stopSpeaking();
      return;
    }
    if (voiceStateRef.current === 'listening') {
      finishRecording();
      return;
    }
    if (voiceStateRef.current === 'transcribing' || voiceStateRef.current === 'processing') {
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceError('Microphone capture is not supported in this browser.');
      return;
    }

    let stream;
    try {
      stream = await getOrCreateMicStream();
    } catch (err) {
      setVoiceError(`Microphone access denied: ${err.message}`);
      return;
    }

    recordedChunksRef.current = [];
    handledByWebSpeechRef.current = false;
    latestInterimRef.current = '';
    setTranscript('');
    setReplyText('');
    setVoiceState('listening');

    const ctx = ensureAudioContext();
    if (!sileroVadRef.current && !sileroInitTriedRef.current) {
      sileroInitTriedRef.current = true;
      sileroVadRef.current = await createSileroVad({
        stream,
        audioContext: ctx,
        onSpeechStart: () => vadCallbacksRef.current.onSpeechStart?.(),
        onSpeechEnd: (audio) => vadCallbacksRef.current.onSpeechEnd?.(audio),
      });
    }

    const vad = sileroVadRef.current;

    if (vad) {
      vadCallbacksRef.current.onSpeechStart = () => {};
      vadCallbacksRef.current.onSpeechEnd = async (float32Audio16k) => {
        if (maxTimerRef.current) {
          clearTimeout(maxTimerRef.current);
          maxTimerRef.current = null;
        }
        try {
          await vad.pause();
        } catch {}
        stopRecognition();
        stopAnalyser();
        scheduleWarmRelease();

        if (handledByWebSpeechRef.current) {
          return;
        }

        if (latestInterimRef.current && latestInterimRef.current.trim().length > 1) {
          handledByWebSpeechRef.current = true;
          const instantText = normalizeJarvisClientTranscript(latestInterimRef.current);
          setTranscript(instantText);
          await sendVoiceQuery(instantText);
          return;
        }

        if (!float32Audio16k || float32Audio16k.length < 800) {
          setVoiceError('No speech detected — click mic to try again.');
          setVoiceState('idle');
          return;
        }

        setVoiceState('transcribing');
        try {
          const pcmBase64 = float32ToPcm16Base64(float32Audio16k);
          const sttRes = await fetch('/api/stt', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pcmBase64 }),
          });
          const sttData = await sttRes.json();
          if (!sttRes.ok) throw new Error(sttData.error || `STT HTTP ${sttRes.status}`);

          const text = normalizeJarvisClientTranscript(sttData.transcript || '');
          if (!text) {
            setVoiceError('No speech detected — click mic to try again.');
            setVoiceState('idle');
            return;
          }
          setTranscript(text);
          await sendVoiceQuery(text);
        } catch (err) {
          setVoiceError(`Transcription error: ${err.message}`);
          setVoiceState('idle');
        }
      };
    }

    // Parallel live Web Speech Recognition for sub-100ms transcript streaming
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.interimResults = true;
        rec.continuous = false;
        rec.lang = 'en-US';
        rec.onresult = (ev) => {
          let interim = '';
          let finalStr = '';
          for (let i = 0; i < ev.results.length; i++) {
            const chunk = ev.results[i][0]?.transcript || '';
            if (ev.results[i].isFinal) finalStr += chunk;
            else interim += chunk;
          }
          const combined = normalizeJarvisClientTranscript(finalStr || interim);
          if (combined) {
            latestInterimRef.current = combined;
            setTranscript(combined);
          }
          if (finalStr.trim() && !handledByWebSpeechRef.current) {
            handledByWebSpeechRef.current = true;
            if (maxTimerRef.current) {
              clearTimeout(maxTimerRef.current);
              maxTimerRef.current = null;
            }
            stopRecognition();
            if (sileroVadRef.current) {
              try {
                sileroVadRef.current.pause();
              } catch {}
            }
            if (mediaRecorderRef.current?.state === 'recording') {
              try {
                mediaRecorderRef.current.stop();
              } catch {}
            } else {
              stopAnalyser();
              scheduleWarmRelease();
            }
            sendVoiceQuery(combined);
          }
        };
        rec.onerror = () => {
          // Silently fall back to Silero VAD / MediaRecorder -> /api/stt
          stopRecognition();
        };
        recognitionRef.current = rec;
        rec.start();
      } catch {}
    }

    try {
      if (!streamSourceRef.current) {
        streamSourceRef.current = ctx.createMediaStreamSource(stream);
      }
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      streamSourceRef.current.connect(analyser);
      analyserRef.current = analyser;
      startVisualizerLoop(analyser, vad ? null : { onSilenceStop: finishRecording });
    } catch {}

    maxTimerRef.current = setTimeout(finishRecording, MAX_RECORD_MS);

    if (vad) {
      try {
        await vad.start();
        return;
      } catch (vadErr) {
        console.warn('[SileroVAD] start() failed, using MediaRecorder fallback:', vadErr);
      }
    }

    const preferredTypes = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
      'audio/mp4',
    ];
    const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        recordedChunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = async () => {
      const actualMime = recorder.mimeType || mimeType || 'audio/webm';
      const chunks = recordedChunksRef.current;
      stopAnalyser();
      scheduleWarmRelease();

      if (handledByWebSpeechRef.current) {
        return;
      }

      if (!chunks.length) {
        setVoiceState('idle');
        return;
      }

      const blob = new Blob(chunks, { type: actualMime });
      if (blob.size < 350) {
        setVoiceError('No speech detected — click mic and speak clearly.');
        setVoiceState('idle');
        return;
      }

      setVoiceState('transcribing');
      try {
        const audioBase64 = await blobToBase64(blob);
        const sttRes = await fetch('/api/stt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ audioBase64, mimeType: actualMime }),
        });
        const sttData = await sttRes.json();
        if (!sttRes.ok) throw new Error(sttData.error || `STT HTTP ${sttRes.status}`);

        const text = normalizeJarvisClientTranscript(sttData.transcript || '');
        if (!text) {
          setVoiceError('No speech detected — click mic to try again.');
          setVoiceState('idle');
          return;
        }
        setTranscript(text);
        await sendVoiceQuery(text);
      } catch (err) {
        setVoiceError(`Transcription error: ${err.message}`);
        setVoiceState('idle');
      }
    };

    recorder.start(150);
  }, [
    ensureAudioContext,
    finishRecording,
    getOrCreateMicStream,
    scheduleWarmRelease,
    sendVoiceQuery,
    startVisualizerLoop,
    stopAnalyser,
    stopRecognition,
    stopSpeaking,
  ]);

  useEffect(() => {
    return () => {
      stopRecognition();
      if (speechQueueRef.current) {
        speechQueueRef.current.stop();
        speechQueueRef.current = null;
      }
      if (mediaRecorderRef.current?.state === 'recording') {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      if (audioElRef.current) audioElRef.current.pause();
      stopAnalyser();
      releaseWarmStream();
    };
  }, [releaseWarmStream, stopAnalyser, stopRecognition]);

  return {
    voiceState,
    transcript,
    replyText,
    voiceError,
    audioLevel,
    waveformBars,
    startListening,
    speakText,
    stopSpeaking,
  };
}
