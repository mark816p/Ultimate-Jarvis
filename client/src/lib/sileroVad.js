/**
 * Browser-side Silero VAD wrapper (@ricky0123/vad-web).
 * Dynamically imports the ONNX/AudioWorklet runtime so it stays out of the main bundle,
 * and falls back cleanly (returning null) if WASM/Worklet initialization fails.
 */

export async function createSileroVad({ stream, audioContext, onSpeechStart, onSpeechEnd }) {
  try {
    const { MicVAD } = await import('@ricky0123/vad-web');
    const vad = await MicVAD.new({
      model: 'v5',
      baseAssetPath: '/vad/',
      onnxWASMBasePath: '/vad/',
      positiveSpeechThreshold: 0.5,
      negativeSpeechThreshold: 0.35,
      redemptionMs: 288,
      preSpeechPadMs: 300,
      minSpeechMs: 150,
      startOnLoad: false,
      ...(audioContext ? { audioContext } : {}),
      getStream: async () => stream,
      // No-op pauseStream so warm microphone tracks in useVoiceEngine remain open between turns
      pauseStream: async () => {},
      resumeStream: async (existing) => existing || stream,
      onSpeechStart: () => {
        onSpeechStart?.();
      },
      onSpeechEnd: (audio) => {
        onSpeechEnd?.(audio);
      },
      onVADMisfire: () => {},
    });

    return {
      start: () => vad.start(),
      pause: () => vad.pause(),
      destroy: () => vad.destroy(),
    };
  } catch (err) {
    console.warn('[SileroVAD] Failed to initialize, falling back to energy VAD:', err?.message || err);
    return null;
  }
}
