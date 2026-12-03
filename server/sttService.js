import { ENV } from './config.js';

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

/**
 * Transcribe spoken audio using Gemini multimodal audio input with hotword biasing toward "Jarvis".
 */
export async function transcribeAudio(audioBase64, mimeType = 'audio/webm') {
  if (!audioBase64 || typeof audioBase64 !== 'string') {
    throw new Error('No audio data provided');
  }
  if (!ENV.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured for speech-to-text');
  }

  // Strip optional data URL prefix if present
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
      return { transcript: '' };
    }
    return { transcript: normalizeJarvisTranscript(raw) };
  }

  throw lastErr || new Error('Speech-to-text failed');
}
