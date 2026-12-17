[English](../README.md) · [简体中文](../docs/README.zh-CN.md) · [日本語](../docs/README.ja.md) · **한국어**

# 토오사카 린 데스크톱 펫

『작혼』과 『Fate/stay night』 컬래버레이션의 토오사카 린입니다. 투명 배경과 달밤 장면 사이를 전환할 수 있습니다. 두 가지 애니메이션 모드와 일러스트 세 종류 모두 마우스 포인터를 눈으로 따라갑니다.

<p align="center"><img src="../docs/preview.png" width="284" alt="토오사카 린 데스크톱 펫"></p>

**[Apple Silicon 버전 다운로드 · macOS arm64](https://github.com/TrombeCryB/RinTohsaka-DesktopPet/releases/download/v1.0.0/RinTohsaka-DesktopPet-v1.0.0-macOS-arm64.zip)** · [Release & SHA-256](https://github.com/TrombeCryB/RinTohsaka-DesktopPet/releases/tag/v1.0.0)

앱과 소스 코드에 이미지, Spine 데이터, 일본어 음성 149개, 일본어 및 중국어 간체 자막이 들어 있습니다. 오프라인에서 사용할 수 있으며 앱 화면은 중국어 간체로 표시됩니다.

macOS arm64 ZIP 파일의 압축을 풀고 앱을 응용 프로그램 폴더로 옮긴 다음 실행하세요. 이 빌드는 임시 서명을 사용하며 Apple 공증을 받지 않아 macOS가 첫 실행을 차단할 수 있습니다. Windows x64에서는 소스 코드로 빌드할 수 있습니다.

## 조작 방법

캐릭터를 드래그해 옮기고 우클릭해 설정을 여세요. 메뉴 막대나 시스템 트레이의 얼굴 아이콘으로도 조작할 수 있습니다. 클릭이 뒤쪽 창으로 전달되면 트레이 메뉴나 아래 두 번째 단축키로 해제하세요.

- `Cmd/Ctrl + Alt + Shift + 3` — 표시 또는 숨기기
- `Cmd/Ctrl + Alt + Shift + 4` — 클릭 통과 전환

## 소스에서 실행

Git · Node.js 22 · pnpm 11

```sh
git clone https://github.com/TrombeCryB/RinTohsaka-DesktopPet.git
cd RinTohsaka-DesktopPet/07_Desktop_App
pnpm install --frozen-lockfile
pnpm start
```

기본 캐릭터는 자동으로 불러옵니다. 같은 디렉터리에서 테스트하거나 패키지를 만들 수 있습니다.

- 테스트 · `pnpm test`
- macOS arm64 · `pnpm package:mac`
- Windows x64 · `pnpm package:win`

## 선택 기능 · AI와 음성 합성

「对话与 AI」에서 OpenAI 호환 API 또는 로컬 llama-server에 연결하세요. 화면 인식에는 비전 모델이 필요하며 기본값은 꺼짐입니다. 활성화하면 선택한 서비스에 스크린샷이 전송될 수 있습니다. 로컬 설정에는 API 키가 포함될 수 있으므로 공유하지 마세요.

음성 합성은 GPT-SoVITS나 Gradio에 연결하거나 Python 3.10 이상, torch, soundfile, qwen-tts 환경에서 Qwen3-TTS CustomVoice를 실행하세요. AI 및 음성 모델 가중치는 별도로 준비해야 합니다.

- TTS · `127.0.0.1:38475`
- Agent API · `127.0.0.1:38474` · `GET /api/status` · WebSocket `/ws`
- Bearer token · `RIN_API_TOKEN` · `rintohsakadesktoppet/api_token`

## 모델 및 음성 추가

「模型」에서 다른 모델이나 음성 폴더를 가져올 수 있습니다. Spine 스켈레톤, 같은 이름의 아틀라스와 텍스처는 한 폴더에 두세요. 대사에 맞춰 재생하려면 음성 폴더에 다음 파일을 추가하세요.

- P2L `.p2lrt` · PNG · WebP · Spine 3.8 / 4.0 / 4.1 / 4.2
- MP3 · WAV · OGG · M4A · FLAC
- `custom_voices_manifest.json`

```json
{"voices":[{"id":"hello","file":"hello.wav","subtitle":"こんにちは。","subtitleCn":"你好。","expression":"Smile","situations":["greeting"]}]}
```

## 출처 및 라이선스

- [Project CHRISTINA](https://github.com/TrombeCryB/Project-CHRISTINA) · [PSD2Live](https://github.com/TrombeCryB/Project-CHRISTINA/blob/main/THIRD_PARTY_LICENSES.md)
- [Spine](../07_Desktop_App/public/SPINE-LICENSE) · [Spine 4.2](../07_Desktop_App/public/SPINE-4.2-LICENSE)
- 앱 아이콘 · [Fate/stay night — Unlimited Blade Works](https://www.fate-sn.com/ubw/story/img/01/02.jpg)

비공식 팬 프로젝트입니다. 캐릭터, 이미지, 모델과 음성의 권리는 각 권리자에게 있으며 코드 라이선스는 이 자료에 적용되지 않습니다.
