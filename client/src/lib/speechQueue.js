/**
 * Sequential streaming TTS sentence player with eager prefetching.
 * Prepares each pushed sentence immediately via /api/tts/prepare (falling back to /api/tts)
 * and plays queued Audio elements seamlessly in order.
 */

export function createSpeechQueue({
  voiceId,
  voicePreset,
  voiceSpeed,
  attachAnalyser,
  onFirstPlay,
}) {
  const queue = [];
  let running = false;
  let ended = false;
  let stopped = false;
  let playedAny = false;
  let currentAudio = null;
  const endWaiters = [];

  const resolveEndWaiters = () => {
    while (endWaiters.length > 0) {
      const fn = endWaiters.shift();
      fn();
    }
  };

  const prepareItem = async (text) => {
    const payload = { text, voiceId, voicePreset, voiceSpeed };
    try {
      const prepRes = await fetch('/api/tts/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (prepRes.ok) {
        const prep = await prepRes.json();
        if (prep?.streamUrl) {
          const audio = new Audio(prep.streamUrl);
          audio.preload = 'auto';
          return { audio, revokeUrl: null };
        }
      }
    } catch {}

    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return null;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.preload = 'auto';
      return { audio, revokeUrl: url };
    } catch {
      return null;
    }
  };

  const drain = async () => {
    if (running) return;
    running = true;
    try {
      while (queue.length > 0 && !stopped) {
        const entry = queue.shift();
        const prepared = await entry.preparePromise;
        if (stopped) {
          if (prepared?.revokeUrl) URL.revokeObjectURL(prepared.revokeUrl);
          break;
        }
        if (!prepared?.audio) continue;

        const { audio, revokeUrl } = prepared;
        currentAudio = audio;
        if (!playedAny) {
          playedAny = true;
          onFirstPlay?.();
        }
        try {
          attachAnalyser?.(audio);
        } catch {}

        await new Promise((resolve) => {
          audio.onended = resolve;
          audio.onerror = resolve;
          audio.play().catch(resolve);
        });

        if (revokeUrl) {
          try {
            URL.revokeObjectURL(revokeUrl);
          } catch {}
        }
        if (currentAudio === audio) {
          currentAudio = null;
        }
      }
    } finally {
      running = false;
      if (stopped || (ended && queue.length === 0)) {
        resolveEndWaiters();
      } else if (queue.length > 0 && !stopped) {
        drain();
      }
    }
  };

  return {
    push(text) {
      const clean = String(text || '').trim();
      if (!clean || ended || stopped) return;
      const preparePromise = prepareItem(clean);
      queue.push({ preparePromise });
      drain();
    },
    end() {
      ended = true;
      if (stopped || (!running && queue.length === 0)) {
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        endWaiters.push(resolve);
      });
    },
    stop() {
      stopped = true;
      queue.length = 0;
      if (currentAudio) {
        try {
          currentAudio.pause();
          currentAudio.src = '';
        } catch {}
        currentAudio = null;
      }
      resolveEndWaiters();
    },
    get hasItems() {
      return playedAny || running || queue.length > 0;
    },
  };
}
