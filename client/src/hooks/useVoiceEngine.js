import { useState, useRef, useCallback, useEffect } from 'react';

const BAR_COUNT = 35;
const VAD_SPEECH_THRESHOLD = 0.045;
const VAD_SILENCE_MS = 1600;
const MAX_RECORD_MS = 25000;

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

/**
 * Reliable Voice Engine using MediaRecorder + Web Audio VAD + Backend Gemini STT + ElevenLabs TTS.
 * Completely avoids browser Web Speech API `network` errors.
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
  const micStreamRef = useRef(null);
  const audioElRef = useRef(null);
  const voiceStateRef = useRef('idle');

  useEffect(() => {
    voiceStateRef.current = voiceState;
  }, [voiceState]);

  const stopAnalyser = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (maxTimerRef.current) {
      clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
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
      setAudioLevel(normLevel);
      setWaveformBars(bars);

      if (vadOptions && mediaRecorderRef.current?.state === 'recording') {
        const now = performance.now();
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

  const speakText = useCallback(
    async (text, overrides = {}) => {
      if (!text || !text.trim()) return;
      try {
        if (audioElRef.current) {
          audioElRef.current.pause();
          audioElRef.current = null;
        }
        setVoiceState('speaking');
        setVoiceError(null);

        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            voiceId: overrides.voiceId || voiceId,
            voicePreset: overrides.voicePreset || voicePreset,
            voiceSpeed: overrides.voiceSpeed ?? voiceSpeed,
          }),
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
          throw new Error(err.error || 'TTS failed');
        }

        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioElRef.current = audio;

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

        await new Promise((resolve) => {
          audio.onended = resolve;
          audio.onerror = resolve;
          audio.play().catch(resolve);
        });

        URL.revokeObjectURL(url);
      } catch (err) {
        setVoiceError(err.message);
      } finally {
        stopAnalyser();
        setVoiceState('idle');
      }
    },
    [voiceId, voicePreset, voiceSpeed, ensureAudioContext, startVisualizerLoop, stopAnalyser]
  );

  const stopSpeaking = useCallback(() => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    stopAnalyser();
    setVoiceState('idle');
  }, [stopAnalyser]);

  const sendVoiceQuery = useCallback(
    async (spokenText) => {
      const clean = (spokenText || '').trim();
      if (!clean) {
        setVoiceState('idle');
        return;
      }

      setVoiceState('processing');
      setVoiceError(null);
      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: clean, source: 'voice' }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

        setReplyText(data.reply);
        if (onNewExchange) onNewExchange(clean, data);
        await speakText(data.reply);
      } catch (err) {
        setVoiceError(err.message);
        setVoiceState('idle');
      }
    },
    [onNewExchange, speakText]
  );

  const finishRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
  }, []);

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
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      setVoiceError(`Microphone access denied: ${err.message}`);
      return;
    }

    micStreamRef.current = stream;
    recordedChunksRef.current = [];
    setTranscript('');
    setReplyText('');
    setVoiceState('listening');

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

      if (!chunks.length) {
        setVoiceState('idle');
        return;
      }

      const blob = new Blob(chunks, { type: actualMime });
      if (blob.size < 400) {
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

        const text = (sttData.transcript || '').trim();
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

    try {
      const ctx = ensureAudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      analyserRef.current = analyser;
      startVisualizerLoop(analyser, { onSilenceStop: finishRecording });
    } catch {}

    maxTimerRef.current = setTimeout(finishRecording, MAX_RECORD_MS);
    recorder.start(250);
  }, [
    ensureAudioContext,
    finishRecording,
    sendVoiceQuery,
    startVisualizerLoop,
    stopAnalyser,
    stopSpeaking,
  ]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current?.state === 'recording') {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      if (audioElRef.current) audioElRef.current.pause();
      stopAnalyser();
    };
  }, [stopAnalyser]);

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
