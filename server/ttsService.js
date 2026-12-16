import { ENV, getSettings } from './config.js';
import * as telemetry from './telemetry.js';

const MAX_TTS_CACHE = 40;
const MAX_CACHEABLE_CHARS = 280;
const ttsCache = new Map();

function buildTtsCacheKey({ provider, voiceId, presetKey, speed, text }) {
  return `${provider}|${voiceId}|${presetKey}|${speed.toFixed(2)}|${text}`;
}

export function storeTtsCache(key, buffer) {
  if (!key || !Buffer.isBuffer(buffer) || buffer.length === 0) return;
  if (ttsCache.has(key)) ttsCache.delete(key);
  ttsCache.set(key, buffer);
  while (ttsCache.size > MAX_TTS_CACHE) {
    const oldestKey = ttsCache.keys().next().value;
    ttsCache.delete(oldestKey);
  }
}

function getTtsFromCache(key) {
  if (!key || !ttsCache.has(key)) return null;
  const buf = ttsCache.get(key);
  ttsCache.delete(key);
  ttsCache.set(key, buf);
  return buf;
}

export const VOICE_PRESETS = {
  natural: {
    stability: 0.38,
    similarity_boost: 0.78,
    style: 0.42,
    use_speaker_boost: true,
  },
  cinematic: {
    stability: 0.30,
    similarity_boost: 0.80,
    style: 0.55,
    use_speaker_boost: true,
  },
  crisp: {
    stability: 0.50,
    similarity_boost: 0.82,
    style: 0.28,
    use_speaker_boost: true,
  },
};

/**
 * Strip Markdown artifacts and shape natural rhetorical phrasing & "speed bumps"
 * so ElevenLabs delivers dynamic cadence instead of a flat monotone.
 */
export function shapeProsodyForJarvis(text) {
  let out = String(text || '')
    .replace(/```[\s\S]*?```/g, ' ... Code block omitted. ... ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>]/g, '');

  // Convert list markers into smooth spoken clauses
  out = out.replace(/^\s*[-*•]\s+/gm, '... ').replace(/^\s*\d+\.\s+/gm, '... ');

  // Convert paragraph breaks into natural breath pauses
  out = out.replace(/\n{2,}/g, ' ... ').replace(/\n/g, ', ');

  // Normalize colons into natural em-dash inflection
  out = out.replace(/:\s+/g, ' — ');

  // Add subtle conversational speed bumps after classic JARVIS transitions
  out = out.replace(
    /\b(Sir,|Indeed,|Certainly,|However,|Furthermore,|Of course,|Very well,|Naturally,|As you wish,)(?!\s*(\.\.\.|—))/gi,
    '$1...'
  );

  // Add brief breath pause before contrastive conjunctions in long sentences
  out = out.replace(/,\s+(but|yet|though|however)\s+/gi, ' — $1 ');

  // Collapse excess whitespace and repeated ellipses
  out = out
    .replace(/(\.\.\.\s*){2,}/g, '... ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2500);

  return out;
}

function resolveFishVoiceId(requestedVoiceId) {
  const val = String(requestedVoiceId || '').trim();
  // Fish Audio reference_id values are 32-char hex IDs; ignore ElevenLabs IDs stored in legacy settings
  if (/^[a-f0-9]{32}$/i.test(val)) return val;
  return ENV.FISH_AUDIO_VOICE_ID || '612b878b113047d9a770c069c8b4fdfe';
}

async function synthesizeFishStream({ text, voiceId, speed, cacheKey }) {
  const referenceId = resolveFishVoiceId(voiceId);
  const primaryModel = ENV.FISH_AUDIO_MODEL || 's3-pro-free';
  const models = [primaryModel];
  if (!models.includes('s2.1-pro-free')) models.push('s2.1-pro-free');

  let lastErr = null;
  for (const model of models) {
    try {
      const res = await fetch('https://api.fish.audio/v1/tts', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ENV.FISH_AUDIO_API_KEY}`,
          'Content-Type': 'application/json',
          model,
        },
        body: JSON.stringify({
          text,
          reference_id: referenceId,
          format: 'mp3',
          latency: 'balanced',
          prosody: { speed, volume: 0 },
        }),
        signal: AbortSignal.timeout(25000),
      });

      if (!res.ok || !res.body) {
        const errText = await res.text().catch(() => '');
        lastErr = new Error(`FishAudio ${model} ${res.status}: ${errText.slice(0, 200)}`);
        continue;
      }

      telemetry.recordTtsCall();
      return {
        webStream: res.body,
        cacheKey: text.length <= MAX_CACHEABLE_CHARS ? cacheKey : null,
        cacheHit: false,
        contentType: 'audio/mpeg',
      };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Fish Audio speech synthesis failed');
}

/**
 * Synthesize natural, low-latency speech stream using Fish Audio (free s3-pro-free / s2.1-pro-free)
 * when configured, or ElevenLabs Flash v2.5 with automatic fallback and in-memory LRU caching.
 */
export async function synthesizeSpeechStream(rawText, options = {}) {
  const settings = getSettings();
  const useFish =
    Boolean(ENV.FISH_AUDIO_API_KEY) &&
    (ENV.TTS_PROVIDER === 'fish' || !ENV.ELEVENLABS_API_KEY);
  const voiceId = useFish
    ? resolveFishVoiceId(options.voiceId)
    : options.voiceId || settings.voiceId || ENV.ELEVENLABS_VOICE_ID;
  const presetKey = options.voicePreset || settings.voicePreset || 'natural';
  const preset = VOICE_PRESETS[presetKey] || VOICE_PRESETS.natural;

  const rawSpeed = Number(options.voiceSpeed ?? settings.voiceSpeed ?? 1.06);
  const speed = Number.isFinite(rawSpeed) ? Math.min(1.2, Math.max(0.75, rawSpeed)) : 1.06;

  const text = shapeProsodyForJarvis(rawText);

  if (!text) {
    throw new Error('No text provided for speech synthesis');
  }

  const key = buildTtsCacheKey({
    provider: useFish ? 'fish' : 'elevenlabs',
    voiceId,
    presetKey,
    speed,
    text,
  });
  const cachedBuffer = getTtsFromCache(key);
  if (cachedBuffer) {
    return {
      cachedBuffer,
      cacheKey: key,
      cacheHit: true,
      contentType: 'audio/mpeg',
    };
  }

  if (useFish) {
    try {
      return await synthesizeFishStream({ text, voiceId, speed, cacheKey: key });
    } catch (fishErr) {
      if (!ENV.ELEVENLABS_API_KEY) throw fishErr;
      console.warn(`[TTS] Fish Audio failed (${fishErr.message}); falling back to ElevenLabs`);
    }
  }

  if (!ENV.ELEVENLABS_API_KEY) {
    throw new Error('No TTS API key configured (FISH_AUDIO_API_KEY or ELEVENLABS_API_KEY)');
  }

  const attempts = [
    {
      url: `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(
        voiceId
      )}/stream?optimize_streaming_latency=4&output_format=mp3_22050_32`,
      model_id: 'eleven_flash_v2_5',
      voice_settings: {
        stability: preset.stability,
        similarity_boost: preset.similarity_boost,
        speed,
      },
    },
    {
      url: `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/stream`,
      model_id: 'eleven_multilingual_v2',
      voice_settings: {
        ...preset,
        speed,
      },
    },
  ];

  let lastErr = null;
  for (const attempt of attempts) {
    try {
      const res = await fetch(attempt.url, {
        method: 'POST',
        headers: {
          'xi-api-key': ENV.ELEVENLABS_API_KEY,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text,
          model_id: attempt.model_id,
          voice_settings: attempt.voice_settings,
        }),
        signal: AbortSignal.timeout(25000),
      });

      if (!res.ok || !res.body) {
        const errText = await res.text().catch(() => '');
        lastErr = new Error(`ElevenLabs ${attempt.model_id} ${res.status}: ${errText.slice(0, 200)}`);
        continue;
      }

      telemetry.recordTtsCall();
      return {
        webStream: res.body,
        cacheKey: text.length <= MAX_CACHEABLE_CHARS ? key : null,
        cacheHit: false,
        contentType: 'audio/mpeg',
      };
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error('ElevenLabs speech synthesis failed');
}

/**
 * Synthesize full speech Buffer (backed by the same streaming endpoint + LRU cache).
 */
export async function synthesizeSpeech(rawText, options = {}) {
  const result = await synthesizeSpeechStream(rawText, options);
  if (result.cachedBuffer) {
    return result.cachedBuffer;
  }
  const chunks = [];
  for await (const chunk of result.webStream) {
    chunks.push(Buffer.from(chunk));
  }
  const buf = Buffer.concat(chunks);
  if (result.cacheKey) {
    storeTtsCache(result.cacheKey, buf);
  }
  return buf;
}
