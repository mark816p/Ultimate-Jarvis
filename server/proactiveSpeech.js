import { broadcastEvent, getSseClientCount } from './events.js';
import * as conversationStore from './conversationStore.js';
import * as wakeWordService from './wakeWordService.js';
import { getSettings } from './config.js';

let proactiveSeq = 0;

/**
 * Speak unprompted to the user (e.g. after background coding finishes, after planning
 * when asking a clarifying question, or when an approval is needed).
 *
 * Avoids duplicate audio: if an SSE UI client is connected and voiceAutoSpeak is enabled,
 * the UI plays the `proactive_speak` event via its audio pipeline; otherwise headless
 * `ffplay` speaks it directly.
 */
export async function speakProactively(
  text,
  {
    reason = 'update',
    speak = true,
    askFollowUp = false,
    recordInChat = true,
    toolCalls = [],
    source = 'proactive',
    model = 'jarvis-proactive',
    followUpSeconds = 18,
  } = {}
) {
  const clean = String(text || '').trim();
  if (!clean) return { ok: false, reason: 'empty' };

  const id = `pro-${Date.now()}-${++proactiveSeq}`;
  const shouldFollowUp = Boolean(askFollowUp || clean.endsWith('?'));

  if (recordInChat) {
    try {
      conversationStore.appendProactiveMessage(clean, {
        source,
        reason,
        model,
        toolCalls,
      });
    } catch (err) {
      console.warn('[ProactiveSpeech] Failed to record proactive message:', err.message);
    }
  }

  if (shouldFollowUp) {
    try {
      wakeWordService.openFollowUpWindow(followUpSeconds);
    } catch (err) {
      console.warn('[ProactiveSpeech] Failed to open follow-up window:', err.message);
    }
  }

  broadcastEvent('proactive_speak', {
    id,
    text: clean,
    reason,
    askFollowUp: shouldFollowUp,
    speak: Boolean(speak),
    timestamp: new Date().toISOString(),
  });

  const settings = getSettings();
  const hasUiClient = getSseClientCount() > 0;
  const uiWillSpeak = hasUiClient && settings.voiceAutoSpeak !== false;

  if (speak && !uiWillSpeak) {
    // Fire headless speech without blocking callers indefinitely, but catch errors
    wakeWordService.speakTextHeadless(clean).catch((err) => {
      console.warn('[ProactiveSpeech] Headless speech failed:', err.message);
    });
  }

  return {
    ok: true,
    id,
    text: clean,
    reason,
    askFollowUp: shouldFollowUp,
    spokenVia: !speak ? 'silent' : uiWillSpeak ? 'ui_sse' : 'headless',
  };
}
