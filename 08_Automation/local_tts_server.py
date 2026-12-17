#!/usr/bin/env python3
"""
Project RIN — Optional Local Rin Tohsaka AI Voice Weight Server
Supports Apple Silicon (M1/M2/M3/M4 Max via PyTorch MPS), Windows/Linux NVIDIA GPU (CUDA), or CPU.

Supported local weight directories:
  1. Qwen3-TTS / CustomVoice (HuggingFace snapshot dir with config.json + *.safetensors)
  2. GPT-SoVITS API bridge (--gptsovits-url http://127.0.0.1:9880 + optional ref audio)

Endpoints (strictly bound to 127.0.0.1):
  GET  /health            -> runtime device, backend, weight load status
  POST /synthesize        -> JSON { text, speaker?, language? } -> JSON { ok, audioBase64, mimeType }
  POST /v1/audio/speech   -> OpenAI-compatible TTS endpoint returning audio/wav bytes
"""
from __future__ import annotations
import argparse
import base64
import io
import json
import os
import sys
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path


class LocalRinTtsRuntime:
    def __init__(self, weight_dir: Path | None, gptsovits_url: str | None = None):
        self.weight_dir = weight_dir
        self.gptsovits_url = gptsovits_url.rstrip("/") if gptsovits_url else None
        self.backend = "uninitialized"
        self.device = "cpu"
        self.model = None
        self.load_error = None
        self._init_runtime()

    def _detect_device(self):
        try:
            import torch  # type: ignore

            if torch.cuda.is_available():
                return "cuda"
            if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
                return "mps"
        except Exception:
            pass
        return "cpu"

    def _init_runtime(self):
        self.device = self._detect_device()
        if self.gptsovits_url:
            self.backend = "gpt_sovits_bridge"
            return

        if not self.weight_dir or not self.weight_dir.exists():
            self.backend = "missing_weights"
            self.load_error = "未指定或未找到本地语音权重目录 (请选择 Qwen3-TTS CustomVoice 权重 或配置 GPT-SoVITS)"
            return

        has_safetensors = any(self.weight_dir.glob("*.safetensors"))
        has_config = (self.weight_dir / "config.json").exists()
        if has_config and has_safetensors:
            try:
                import torch  # type: ignore
                from qwen_tts import Qwen3TTSModel  # type: ignore

                dtype = torch.bfloat16 if self.device in ("cuda", "mps") else torch.float32
                print(f"[LocalTTS] Loading Qwen3-TTS weights from {self.weight_dir} on {self.device} ({dtype})...", flush=True)
                self.model = Qwen3TTSModel.from_pretrained(str(self.weight_dir), device_map=self.device, dtype=dtype)
                self.backend = "qwen3_tts"
                print("[LocalTTS] Qwen3-TTS Rin weights loaded successfully!", flush=True)
                return
            except ImportError:
                self.backend = "missing_deps"
                self.load_error = (
                    "检测到 Qwen3-TTS 权重目录，但当前 Python 环境未安装 qwen-tts / torch / soundfile。"
                    "请运行: pip install torch soundfile qwen-tts"
                )
                return
            except Exception as exc:
                self.backend = "load_error"
                self.load_error = f"加载 Qwen3-TTS 权重失败: {exc}"
                return

        self.backend = "unknown_weights"
        self.load_error = (
            f"目录 {self.weight_dir} 未发现标准 Qwen3-TTS (config.json + *.safetensors) 权重。"
            "若使用 GPT-SoVITS，请启动 GPT-SoVITS api_v2.py 并填写 --gptsovits-url http://127.0.0.1:9880"
        )

    def status(self):
        return {
            "ok": self.backend in ("qwen3_tts", "gpt_sovits_bridge"),
            "backend": self.backend,
            "device": self.device,
            "weightDir": str(self.weight_dir) if self.weight_dir else "",
            "gptsovitsUrl": self.gptsovits_url or "",
            "error": self.load_error,
        }

    def synthesize_wav(self, text: str, speaker: str = "rin", language: str = "Japanese") -> bytes:
        if self.backend == "qwen3_tts" and self.model is not None:
            import soundfile as sf  # type: ignore

            wavs, sr = self.model.generate_custom_voice(text=text, language=language, speaker=speaker)
            buf = io.BytesIO()
            sf.write(buf, wavs[0], sr, format="WAV", subtype="PCM_16")
            return buf.getvalue()

        if self.backend == "gpt_sovits_bridge" and self.gptsovits_url:
            lang_map = {"Japanese": "ja", "Chinese": "zh", "English": "en"}
            payload = json.dumps(
                {
                    "text": text,
                    "text_lang": lang_map.get(language, "ja"),
                    "media_type": "wav",
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                f"{self.gptsovits_url}/tts",
                data=payload,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=45) as resp:
                return resp.read()

        raise RuntimeError(self.load_error or f"Local TTS backend not ready ({self.backend})")


def make_handler(runtime: LocalRinTtsRuntime):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt, *args):
            sys.stdout.write("[LocalTTS] " + (fmt % args) + "\n")
            sys.stdout.flush()

        def _send_json(self, code: int, obj: dict):
            raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self):
            if self.path.rstrip("/") == "/health":
                self._send_json(200, runtime.status())
                return
            self._send_json(404, {"ok": False, "error": "Not found"})

        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0"))
            body = json.loads(self.rfile.read(length).decode("utf-8")) if length > 0 else {}
            text = str(body.get("text") or body.get("input") or "").strip()
            speaker = str(body.get("speaker") or body.get("voice") or "rin")
            language = str(body.get("language") or "Japanese")
            if not text:
                self._send_json(400, {"ok": False, "error": "Missing text"})
                return
            try:
                wav_bytes = runtime.synthesize_wav(text, speaker=speaker, language=language)
                if self.path.startswith("/v1/audio/speech"):
                    self.send_response(200)
                    self.send_header("Content-Type", "audio/wav")
                    self.send_header("Content-Length", str(len(wav_bytes)))
                    self.end_headers()
                    self.wfile.write(wav_bytes)
                else:
                    self._send_json(
                        200,
                        {
                            "ok": True,
                            "audioBase64": base64.b64encode(wav_bytes).decode("ascii"),
                            "mimeType": "audio/wav",
                            "backend": runtime.backend,
                            "device": runtime.device,
                        },
                    )
            except Exception as exc:
                self._send_json(503, {"ok": False, "error": str(exc), "backend": runtime.backend})

    return Handler


def main():
    parser = argparse.ArgumentParser(description="Project RIN Optional Local Rin AI Voice Server")
    parser.add_argument("--weights", type=Path, default=None, help="Path to local Qwen3-TTS Rin weight folder")
    parser.add_argument("--gptsovits-url", type=str, default=None, help="Optional running GPT-SoVITS API URL")
    parser.add_argument("--host", type=str, default="127.0.0.1")
    parser.add_argument("--port", type=int, default=38475)
    args = parser.parse_args()

    runtime = LocalRinTtsRuntime(args.weights, args.gptsovits_url)
    server = HTTPServer((args.host, args.port), make_handler(runtime))
    print(f"[LocalTTS] Listening on http://{args.host}:{args.port} | status={runtime.status()}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
