#!/usr/bin/env python3
"""
Project RIN — Batch TTS Voice Pack Synthesizer
Takes an exported `rin_tts_corpus_*.json` from Project RIN (AI大脑&TTS -> 导出待配音语料),
batch-synthesizes authentic Rin Tohsaka voice clips via either:
  1) Your running Colab Gradio endpoint (`--gradio-url https://xxxx.gradio.live`), OR
  2) Your local Qwen3-TTS / GPT-SoVITS server (`--local-tts http://127.0.0.1:38475`)
Automatically computes exact audio duration and 30fps RMS lip-sync envelopes, and writes
`custom_voices_manifest.json` + audio clips into `--out`, ready for 1-click import in the app!

Usage:
  python3 08_Automation/batch_synthesize_corpus.py \
    --jobs ~/Desktop/rin_tts_corpus_2026-12-15.json \
    --out ~/Desktop/rin_custom_voice_pack \
    --gradio-url https://xxxx.gradio.live
"""
from __future__ import annotations

import argparse
import base64
import json
import math
import os
import struct
import sys
import urllib.request
import wave
from pathlib import Path


def compute_wav_metrics(wav_path: Path) -> tuple[float, list[float]]:
    """Compute exact duration (sec) and 30fps normalized RMS lip-sync envelope from WAV PCM."""
    try:
        with wave.open(str(wav_path), "rb") as wf:
            n_channels = wf.getnchannels()
            sampwidth = wf.getsampwidth()
            framerate = wf.getframerate()
            n_frames = wf.getnframes()
            raw = wf.readframes(n_frames)
        if framerate <= 0 or n_frames <= 0:
            return 3.0, [0.3] * 30
        duration = round(n_frames / float(framerate), 3)
        if sampwidth == 2:
            total_samples = len(raw) // 2
            samples = struct.unpack(f"<{total_samples}h", raw)
            mono = samples[::n_channels] if n_channels > 1 else samples
            step = max(1, int(framerate / 30))
            rms_vals: list[float] = []
            for start in range(0, len(mono), step):
                chunk = mono[start : start + step]
                if not chunk:
                    continue
                rms = math.sqrt(sum(s * s for s in chunk) / len(chunk)) / 32768.0
                rms_vals.append(round(min(1.0, rms * 4.5), 3))
            return duration, rms_vals or [0.3] * 30
        return duration, [0.3] * max(15, int(duration * 30))
    except Exception:
        return 3.0, [0.35] * 45


def synthesize_via_local_tts(endpoint: str, text: str, speaker: str, language: str) -> bytes:
    url = endpoint.rstrip("/") + "/synthesize"
    body = json.dumps({"text": text, "speaker": speaker, "language": language}).encode("utf-8")
    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=120) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    if not data.get("ok") or not data.get("audioBase64"):
        raise RuntimeError(data.get("error") or "Local TTS returned no audio")
    return base64.b64decode(data["audioBase64"])


def synthesize_via_gradio(gradio_url: str, text: str, speaker: str, language: str) -> bytes:
    base = gradio_url.rstrip("/")
    body = json.dumps({"data": [text, speaker, language]}).encode("utf-8")
    req = urllib.request.Request(
        f"{base}/gradio_api/call/synthesize",
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=45) as resp:
        event_id = json.loads(resp.read().decode("utf-8")).get("event_id")
    if not event_id:
        raise RuntimeError("Missing event_id from Gradio endpoint")

    with urllib.request.urlopen(f"{base}/gradio_api/call/synthesize/{event_id}", timeout=120) as resp:
        sse = resp.read().decode("utf-8", errors="replace")

    audio_url = ""
    lines = sse.splitlines()
    for i, line in enumerate(lines):
        if line.startswith("event: complete") and i + 1 < len(lines) and lines[i + 1].startswith("data: "):
            arr = json.loads(lines[i + 1][6:])
            if arr and isinstance(arr[0], dict):
                audio_url = arr[0].get("url") or (f"{base}/gradio_api/file={arr[0]['path']}" if arr[0].get("path") else "")
    if not audio_url:
        raise RuntimeError("Gradio stream returned no audio URL")

    with urllib.request.urlopen(audio_url, timeout=60) as resp:
        return resp.read()


def main() -> int:
    parser = argparse.ArgumentParser(description="Batch synthesize exported Project RIN corpus into a Custom Voice Pack")
    parser.add_argument("--jobs", required=True, help="Path to exported rin_tts_corpus_*.json")
    parser.add_argument("--out", required=True, help="Output voice pack directory (import this folder in the app)")
    parser.add_argument("--gradio-url", default="", help="Colab Gradio endpoint URL (e.g. https://xxxx.gradio.live)")
    parser.add_argument("--local-tts", default="", help="Local TTS server URL (e.g. http://127.0.0.1:38475)")
    args = parser.parse_args()

    if not args.gradio_url and not args.local_tts:
        print("Error: specify either --gradio-url or --local-tts", file=sys.stderr)
        return 1

    jobs_data = json.loads(Path(args.jobs).read_text(encoding="utf-8"))
    jobs = jobs_data.get("jobs", [])
    if not jobs:
        print("No jobs found in corpus file.")
        return 1

    out_dir = Path(args.out).expanduser().resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = out_dir / "custom_voices_manifest.json"

    # Preserve existing custom entries if appending to an existing voice pack
    existing_voices: list[dict] = []
    if manifest_path.exists():
        try:
            existing_voices = json.loads(manifest_path.read_text(encoding="utf-8")).get("voices", [])
        except Exception:
            existing_voices = []
    existing_by_text = {v.get("subtitle", "").strip(): v for v in existing_voices}

    voices = list(existing_voices)
    next_idx = len(voices) + 1

    for i, job in enumerate(jobs, 1):
        text = str(job.get("text") or job.get("subtitle") or "").strip()
        if not text:
            continue
        if text in existing_by_text:
            print(f"[{i}/{len(jobs)}] Skip existing: {text[:36]}")
            continue

        vid = f"custom_{next_idx:03d}"
        next_idx += 1
        speaker = str(job.get("speaker") or "rin")
        language = str(job.get("language") or "Japanese")
        print(f"[{i}/{len(jobs)}] Synthesizing {vid}: {text[:44]} ...")
        try:
            if args.gradio_url:
                audio_bytes = synthesize_via_gradio(args.gradio_url, text, speaker, language)
            else:
                audio_bytes = synthesize_via_local_tts(args.local_tts, text, speaker, language)
        except Exception as exc:
            print(f"  ! Failed ({vid}): {exc}", file=sys.stderr)
            continue

        ext = ".mp3" if audio_bytes[:3] == b"ID3" or audio_bytes[:2] == b"\xff\xfb" else ".wav"
        filename = f"{vid}{ext}"
        file_path = out_dir / filename
        file_path.write_bytes(audio_bytes)

        duration, rms_30fps = compute_wav_metrics(file_path) if ext == ".wav" else (3.0, [0.35] * 45)
        entry = {
            "id": vid,
            "category": "custom",
            "expression": str(job.get("expression") or "Smile"),
            "speaker": speaker,
            "language": language,
            "source": "custom_pack",
            "sourceTag": "自训语音",
            "situations": job.get("situations") or ["curious"],
            "text": text,
            "subtitle": text,
            "subtitleCn": str(job.get("subtitleCn") or ""),
            "file": filename,
            "duration": duration,
            "rms_30fps": rms_30fps,
        }
        voices.append(entry)
        existing_by_text[text] = entry

        # Incremental save so interrupted Colab sessions keep all progress!
        manifest_path.write_text(
            json.dumps({"format": "project-rin-custom-voice-pack-v1", "count": len(voices), "voices": voices}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    print(f"\nDone! Voice pack ready ({len(voices)} clips): {out_dir}")
    print("In Project RIN -> AI大脑&TTS -> 导入已合成语音包 -> select this folder.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
