import { ENV } from './config.js';
import * as localSttService from './localSttService.js';

/**
 * Rewrite common phonetic STT mishearings of "Jarvis" (e.g., Starbucks, Chavez, Jarves).
 */
export function normalizeJarvisTranscript(text) {
  return String(text || '')
    .trim()
    .replace(
      /^(hey|hi|hello|yo|ok|okay)?[\s,.-]*(starbucks|chavez|jarves|jarvish|j\.a\.r\.v\.i\.s\.?)\b/i,
      (_m, prefix) => `${prefix ? `${prefix.trim()} ` : ''}Jarvis`
    )
    .trim();
}

function pcmToWav(pcmBuffer) {
  const header = Buffer.alloc(44);
  const dataLen = pcmBuffer.length;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataLen, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16000, 24);
  header.writeUInt32LE(32000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataLen, 40);
  return Buffer.concat([header, pcmBuffer]);
}

async function transcribeWithGemini(audioBase64, mimeType = 'audio/webm') {
  if (!ENV.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured for fallback speech-to-text');
  }

  const cleanBase64 = audioBase64.replace(/^data:[^;]+;base64,/, '');
  const cleanMime = String(mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';

  const candidates = ['gemini-flash-lite-latest', 'gemini-flash-latest'];
  let lastErr = null;

  for (const model of candidates) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(ENV.GEMINI_API_KEY)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: 'Transcribe ONLY the exact words spoken in this audio clip (English or Hinglish). Important context: the speaker frequently addresses their AI assistant named "Jarvis" — never mishear "Jarvis" as "Starbucks", "Chavez", "Travis", or similar sounding words when the speaker is calling their assistant. If the clip is silent, background noise, or contains no intelligible human speech, output literally EMPTY. Never echo or repeat these instructions.',
              },
              {
                inlineData: {
                  mimeType: cleanMime,
                  data: cleanBase64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.05,
          maxOutputTokens: 512,
        },
      }),
      signal: AbortSignal.timeout(20000),
    });

    if (!res.ok) {
      const errText = await res.text();
      lastErr = new Error(`STT Gemini ${res.status}: ${errText.slice(0, 200)}`);
      if ([404, 429, 503].includes(res.status)) continue;
      throw lastErr;
    }

    const data = await res.json();
    const raw =
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || '';

    if (!raw || raw.toUpperCase() === 'EMPTY') {
      return { transcript: '', engine: 'gemini' };
    }
    return { transcript: normalizeJarvisTranscript(raw), engine: 'gemini' };
  }

  throw lastErr || new Error('Speech-to-text failed');
}

/**
 * Transcribe raw 16kHz s16le mono PCM directly via warm local faster-whisper + webrtcvad (~150ms),
 * falling back to Gemini only if the local worker is unavailable.
 */
export async function transcribePcm16k(pcmBuffer) {
  if (!pcmBuffer || pcmBuffer.length === 0) {
    return { transcript: '', engine: 'faster-whisper', latencyMs: 0 };
  }

  if (localSttService.getStatus().ready) {
    try {
      const res = await localSttService.transcribePcm16k(pcmBuffer);
      return {
        ...res,
        transcript: normalizeJarvisTranscript(res.transcript),
      };
    } catch (err) {
      console.warn('[STT] Local PCM worker failed, falling back to Gemini:', err.message);
    }
  }

  const wav = pcmToWav(pcmBuffer);
  return await transcribeWithGemini(wav.toString('base64'), 'audio/wav');
}

/**
 * Transcribe uploaded audio base64 (from browser MediaRecorder) via local faster-whisper first,
 * falling back to Gemini only if local worker is unavailable.
 */
export async function transcribeAudio(audioBase64, mimeType = 'audio/webm') {
  if (!audioBase64 || typeof audioBase64 !== 'string') {
    throw new Error('No audio data provided');
  }

  if (localSttService.getStatus().ready) {
    try {
      const res = await localSttService.transcribeAudioBase64(audioBase64, mimeType);
      return {
        ...res,
        transcript: normalizeJarvisTranscript(res.transcript),
      };
    } catch (err) {
      console.warn('[STT] Local file worker failed, falling back to Gemini:', err.message);
    }
  }

  return await transcribeWithGemini(audioBase64, mimeType);
}
