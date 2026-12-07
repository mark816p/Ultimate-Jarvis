/**
 * Shared sentence/clause chunker and speech text cleaner for low-latency streaming TTS.
 */

export function cleanForSpeech(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|mailto:)[^)]+\)/gi, '$1')
    .replace(/https?:\/\/\S+/gi, 'the link')
    .replace(/[*_#>|`~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function createSentenceChunker(onChunk) {
  let buffer = '';
  let emittedCount = 0;

  const emitChunk = (raw) => {
    const cleaned = cleanForSpeech(raw);
    if (!cleaned) return false;
    emittedCount += 1;
    onChunk(cleaned);
    return true;
  };

  // Find boundary where at least minChars precede [.!?]\s or \n
  const findSentenceBoundary = (str, minChars) => {
    for (let i = minChars; i < str.length; i++) {
      const ch = str[i];
      if (ch === '\n') {
        return i + 1;
      }
      if ((ch === '.' || ch === '!' || ch === '?') && i + 1 < str.length && /\s/.test(str[i + 1])) {
        return i + 2;
      }
    }
    return -1;
  };

  // Merge whole sentences for subsequent chunks until at least minMergedChars
  const findMergedSentenceBoundary = (str, minMergedChars) => {
    let lastBoundary = -1;
    let i = 0;
    while (i < str.length) {
      const ch = str[i];
      if (ch === '\n') {
        lastBoundary = i + 1;
        if (lastBoundary >= minMergedChars) return lastBoundary;
      } else if ((ch === '.' || ch === '!' || ch === '?') && i + 1 < str.length && /\s/.test(str[i + 1])) {
        lastBoundary = i + 2;
        if (lastBoundary >= minMergedChars) return lastBoundary;
      }
      i++;
    }
    return -1;
  };

  // Find last clause delimiter [,;:] when buffer gets long without a sentence end
  const findLastClauseBoundary = (str) => {
    for (let i = str.length - 1; i >= 12; i--) {
      if ((str[i] === ',' || str[i] === ';' || str[i] === ':') && (i + 1 === str.length || /\s/.test(str[i + 1]))) {
        return i + 1;
      }
    }
    return -1;
  };

  const drain = () => {
    while (buffer.length > 0) {
      if (emittedCount === 0) {
        const sentIdx = findSentenceBoundary(buffer, 12);
        if (sentIdx > 0) {
          const slice = buffer.slice(0, sentIdx);
          buffer = buffer.slice(sentIdx);
          emitChunk(slice);
          continue;
        }
        if (buffer.length > 90) {
          const clauseIdx = findLastClauseBoundary(buffer);
          if (clauseIdx > 0) {
            const slice = buffer.slice(0, clauseIdx);
            buffer = buffer.slice(clauseIdx);
            emitChunk(slice);
            continue;
          }
        }
        break;
      } else {
        const mergedIdx = findMergedSentenceBoundary(buffer, 80);
        if (mergedIdx > 0) {
          const slice = buffer.slice(0, mergedIdx);
          buffer = buffer.slice(mergedIdx);
          emitChunk(slice);
          continue;
        }
        break;
      }
    }
  };

  return {
    push(delta) {
      if (!delta) return;
      buffer += String(delta);
      drain();
    },
    flush() {
      drain();
      if (buffer.trim()) {
        const rem = buffer;
        buffer = '';
        emitChunk(rem);
      } else {
        buffer = '';
      }
      return emittedCount;
    },
  };
}
