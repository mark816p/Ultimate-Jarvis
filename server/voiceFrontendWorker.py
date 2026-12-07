import base64
import json
import math
import os
import struct
import sys
import time
from collections import deque

import numpy as np
import webrtcvad

if os.name == "nt":
    import msvcrt

    try:
        msvcrt.setmode(sys.stdin.fileno(), os.O_BINARY)
    except Exception:
        pass

SAMPLE_RATE = 16000
VAD_FRAME_MS = 30
VAD_FRAME_SAMPLES = 480  # 30ms @ 16kHz
VAD_FRAME_BYTES = VAD_FRAME_SAMPLES * 2  # 960 bytes s16le mono
RMS_FLOOR = 150.0

PRE_ROLL_FRAMES = 10  # 300ms
START_WINDOW = 5
START_MIN_VOICED = 3
HANGOVER_FRAMES = 10  # 300ms unvoiced
MAX_SEGMENT_FRAMES = int(8000 / VAD_FRAME_MS)  # 8s (~266 frames)
MIN_VOICED_FRAMES = int(150 / VAD_FRAME_MS)  # 150ms (5 frames)

WAKE_CHUNK_SAMPLES = 1280  # 80ms @ 16kHz
WAKE_CHUNK_BYTES = WAKE_CHUNK_SAMPLES * 2  # 2560 bytes
WAKE_THRESHOLD = 0.5
WAKE_REFRACTORY_SEC = 1.5


def emit(obj):
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()


def log_err(msg):
    sys.stderr.write(f"[VoiceFrontend] {msg}\n")
    sys.stderr.flush()


def frame_rms(frame_bytes):
    samples = struct.unpack(f"<{VAD_FRAME_SAMPLES}h", frame_bytes)
    sum_sq = sum(s * s for s in samples)
    return math.sqrt(sum_sq / VAD_FRAME_SAMPLES)


def load_wake_model():
    try:
        from openwakeword.model import Model
        try:
            model = Model(wakeword_models=["hey_jarvis"], inference_framework="onnx")
            return model
        except Exception:
            import openwakeword.utils as oww_utils

            oww_utils.download_models(["hey_jarvis"])
            model = Model(wakeword_models=["hey_jarvis"], inference_framework="onnx")
            return model
    except Exception as exc:
        log_err(f"openwakeword unavailable, running VAD-only: {exc}")
        return None


def main():
    vad = webrtcvad.Vad(3)
    wake_model = load_wake_model()
    emit({"type": "ready", "wake": wake_model is not None, "vad": "webrtcvad"})

    stdin_fd = sys.stdin.fileno()
    vad_buf = bytearray()
    wake_buf = bytearray()

    pre_roll = deque(maxlen=PRE_ROLL_FRAMES)
    recent_voiced = deque(maxlen=START_WINDOW)

    in_speech = False
    segment_chunks = []
    voiced_frames = 0
    total_frames = 0
    unvoiced_streak = 0
    wake_refractory_until = 0.0

    while True:
        try:
            chunk = os.read(stdin_fd, 4096)
        except Exception as exc:
            log_err(f"stdin read error: {exc}")
            break

        if not chunk:
            break

        vad_buf.extend(chunk)
        if wake_model is not None:
            wake_buf.extend(chunk)

            while len(wake_buf) >= WAKE_CHUNK_BYTES:
                w_bytes = bytes(wake_buf[:WAKE_CHUNK_BYTES])
                del wake_buf[:WAKE_CHUNK_BYTES]
                try:
                    arr = np.frombuffer(w_bytes, dtype=np.int16)
                    scores = wake_model.predict(arr)
                    if scores:
                        max_score = float(max(scores.values()))
                        now = time.monotonic()
                        if max_score >= WAKE_THRESHOLD and now >= wake_refractory_until:
                            wake_refractory_until = now + WAKE_REFRACTORY_SEC
                            emit({"type": "wake", "score": round(max_score, 4)})
                except Exception as exc:
                    log_err(f"wake predict error: {exc}")

        while len(vad_buf) >= VAD_FRAME_BYTES:
            frame = bytes(vad_buf[:VAD_FRAME_BYTES])
            del vad_buf[:VAD_FRAME_BYTES]

            try:
                is_speech = vad.is_speech(frame, SAMPLE_RATE) and frame_rms(frame) >= RMS_FLOOR
            except Exception as exc:
                log_err(f"vad frame error: {exc}")
                is_speech = False

            if not in_speech:
                pre_roll.append(frame)
                recent_voiced.append(1 if is_speech else 0)
                if sum(recent_voiced) >= START_MIN_VOICED:
                    in_speech = True
                    segment_chunks = list(pre_roll)
                    voiced_frames = sum(recent_voiced)
                    total_frames = len(segment_chunks)
                    unvoiced_streak = 0
                    pre_roll.clear()
                    recent_voiced.clear()
                    emit({"type": "speech_start"})
            else:
                segment_chunks.append(frame)
                total_frames += 1
                if is_speech:
                    voiced_frames += 1
                    unvoiced_streak = 0
                else:
                    unvoiced_streak += 1

                if unvoiced_streak >= HANGOVER_FRAMES or total_frames >= MAX_SEGMENT_FRAMES:
                    pcm_bytes = b"".join(segment_chunks)
                    v_frames = voiced_frames
                    t_frames = total_frames
                    in_speech = False
                    segment_chunks = []
                    voiced_frames = 0
                    total_frames = 0
                    unvoiced_streak = 0
                    recent_voiced.clear()

                    if v_frames >= MIN_VOICED_FRAMES:
                        emit(
                            {
                                "type": "segment",
                                "pcm_b64": base64.b64encode(pcm_bytes).decode("ascii"),
                                "ms": t_frames * VAD_FRAME_MS,
                            }
                        )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        log_err(f"fatal: {exc}")
        sys.exit(1)
