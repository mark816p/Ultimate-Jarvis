import base64
import json
import os
import sys
import time
import numpy as np
from faster_whisper import WhisperModel
from faster_whisper.audio import decode_audio

try:
    import webrtcvad
    HAS_WEBRTCVAD = True
except Exception:
    webrtcvad = None
    HAS_WEBRTCVAD = False

DEFAULT_PROMPT = (
    "Jarvis, hey Jarvis, hi Jarvis, open the memory tab, active tasks, statistics, "
    "MCP servers, Gmail MCP, obsidian vault, system diagnostics, weather."
)

def emit(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()

def trim_pcm_with_vad(pcm_bytes, vad, pad_frames=5):
    """Trim leading/trailing silence using webrtcvad on 30ms 16kHz frames (960 bytes)."""
    frame_bytes = 960
    total_frames = len(pcm_bytes) // frame_bytes
    if total_frames == 0:
        return b"", 0.0
    if vad is None:
        return pcm_bytes, 1.0

    speech_frames = 0
    first_idx = None
    last_idx = None
    for idx in range(total_frames):
        off = idx * frame_bytes
        if vad.is_speech(pcm_bytes[off:off + frame_bytes], 16000):
            speech_frames += 1
            if first_idx is None:
                first_idx = idx
            last_idx = idx

    speech_ratio = speech_frames / total_frames
    if speech_ratio < 0.08 or first_idx is None:
        return b"", speech_ratio

    start_frame = max(0, first_idx - pad_frames)
    end_frame = min(total_frames, last_idx + pad_frames + 1)
    return pcm_bytes[start_frame * frame_bytes:end_frame * frame_bytes], speech_ratio

def main():
    t0 = time.perf_counter()
    model = WhisperModel("tiny.en", device="cpu", compute_type="int8", cpu_threads=8)
    vad = webrtcvad.Vad(2) if HAS_WEBRTCVAD else None
    # Warm up CTranslate2 kernels so the very first utterance is fast
    try:
        warmup_segs, _ = model.transcribe(
            np.zeros(8000, dtype=np.float32),
            language="en",
            beam_size=1,
            best_of=1,
            temperature=0.0,
            vad_filter=False,
            without_timestamps=True,
            condition_on_previous_text=False,
        )
        list(warmup_segs)
    except Exception:
        pass
    emit({
        "event": "ready",
        "model": "tiny.en",
        "vad": "webrtcvad" if vad else "silero",
        "loadMs": round((time.perf_counter() - t0) * 1000),
    })

    for line in sys.stdin:
        raw_line = line.strip()
        if not raw_line:
            continue
        req_id = None
        try:
            req = json.loads(raw_line)
            req_id = req.get("id")
            cmd = req.get("cmd")
            prompt = req.get("initial_prompt") or DEFAULT_PROMPT
            t_start = time.perf_counter()

            if cmd == "transcribe_pcm":
                pcm_bytes = base64.b64decode(req.get("audio_b64") or "")
                if len(pcm_bytes) < 960:
                    emit({"id": req_id, "ok": True, "transcript": "", "speechRatio": 0.0, "latencyMs": 1})
                    continue

                trimmed_pcm, speech_ratio = trim_pcm_with_vad(pcm_bytes, vad)
                if not trimmed_pcm:
                    emit({
                        "id": req_id,
                        "ok": True,
                        "transcript": "",
                        "speechRatio": round(speech_ratio, 3),
                        "latencyMs": round((time.perf_counter() - t_start) * 1000),
                    })
                    continue

                audio_np = np.frombuffer(trimmed_pcm, dtype=np.int16).astype(np.float32) / 32768.0
                segments, _ = model.transcribe(
                    audio_np,
                    language="en",
                    beam_size=1,
                    best_of=1,
                    temperature=0.0,
                    max_new_tokens=64,
                    without_timestamps=True,
                    vad_filter=(vad is None),
                    condition_on_previous_text=False,
                    initial_prompt=prompt,
                )
                text = " ".join(s.text.strip() for s in segments if s.text and s.text.strip()).strip()
                emit({
                    "id": req_id,
                    "ok": True,
                    "transcript": text,
                    "speechRatio": round(speech_ratio, 3),
                    "latencyMs": round((time.perf_counter() - t_start) * 1000),
                })

            elif cmd == "transcribe_file":
                fpath = req.get("path")
                if not fpath or not os.path.exists(fpath):
                    emit({"id": req_id, "ok": False, "error": "Audio file not found"})
                    continue

                audio_f32 = decode_audio(fpath, sampling_rate=16000)
                pcm_bytes = np.clip(audio_f32 * 32768.0, -32768, 32767).astype(np.int16).tobytes()
                trimmed_pcm, speech_ratio = trim_pcm_with_vad(pcm_bytes, vad)
                if not trimmed_pcm:
                    emit({
                        "id": req_id,
                        "ok": True,
                        "transcript": "",
                        "speechRatio": round(speech_ratio, 3),
                        "latencyMs": round((time.perf_counter() - t_start) * 1000),
                    })
                    continue

                audio_np = np.frombuffer(trimmed_pcm, dtype=np.int16).astype(np.float32) / 32768.0
                segments, _ = model.transcribe(
                    audio_np,
                    language="en",
                    beam_size=1,
                    best_of=1,
                    temperature=0.0,
                    max_new_tokens=64,
                    without_timestamps=True,
                    vad_filter=(vad is None),
                    condition_on_previous_text=False,
                    initial_prompt=prompt,
                )
                text = " ".join(s.text.strip() for s in segments if s.text and s.text.strip()).strip()
                emit({
                    "id": req_id,
                    "ok": True,
                    "transcript": text,
                    "speechRatio": round(speech_ratio, 3),
                    "latencyMs": round((time.perf_counter() - t_start) * 1000),
                })

            else:
                emit({"id": req_id, "ok": False, "error": f"Unknown cmd: {cmd}"})
        except Exception as exc:
            emit({"id": req_id, "ok": False, "error": str(exc)})

if __name__ == "__main__":
    main()
