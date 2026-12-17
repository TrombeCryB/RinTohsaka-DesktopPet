[English](../README.md) · **简体中文** · [日本語](../docs/README.ja.md) · [한국어](../docs/README.ko.md)

# 远坂凛桌宠

《雀魂》与《Fate/stay night》联动的远坂凛可在透明桌面与月夜场景间切换。两种动态模式和三套立绘都支持双眼跟随鼠标。

<p align="center"><img src="../docs/preview.png" width="284" alt="远坂凛桌宠"></p>

**[下载 Apple Silicon 版 · macOS arm64](https://github.com/TrombeCryB/RinTohsaka-DesktopPet/releases/download/v1.0.0/RinTohsaka-DesktopPet-v1.0.0-macOS-arm64.zip)** · [Release & SHA-256](https://github.com/TrombeCryB/RinTohsaka-DesktopPet/releases/tag/v1.0.0)

安装包和源码均包含贴图、Spine 骨骼、149 条日语录音及日中双语字幕。桌宠可离线使用，界面为简体中文。

解压 macOS arm64 版 ZIP，将应用移入「应用程序」后打开。此版本使用本机临时签名，未经 Apple 公证，macOS 可能会阻止首次启动。Windows x64 可从源码构建。

## 桌面操作

拖动角色可移动窗口。右键单击角色打开设置，也可点击菜单栏或系统托盘的头像。开启点击穿透后，可从托盘菜单或用下方第二个快捷键恢复。

- `Cmd/Ctrl + Alt + Shift + 3` — 显示或隐藏
- `Cmd/Ctrl + Alt + Shift + 4` — 切换点击穿透

## 从源码启动

Git · Node.js 22 · pnpm 11

```sh
git clone https://github.com/TrombeCryB/RinTohsaka-DesktopPet.git
cd RinTohsaka-DesktopPet/07_Desktop_App
pnpm install --frozen-lockfile
pnpm start
```

内置角色会自动加载，无需手动导入。在同一目录可运行测试或打包。

- 测试 · `pnpm test`
- macOS arm64 · `pnpm package:mac`
- Windows x64 · `pnpm package:win`

## 可选的 AI 与语音服务

在「对话与 AI」中连接 OpenAI 兼容接口或本地 llama-server。看屏需视觉模型，默认关闭。开启后，截图可能会发送给所选服务。本地设置可能含 API 密钥，请勿分享。

如需合成语音，可连接 GPT-SoVITS 或 Gradio 服务，也可使用 Python 3.10+、torch、soundfile、qwen-tts 在本地运行 Qwen3-TTS CustomVoice。大模型和语音模型权重均需另行准备。

- TTS · `127.0.0.1:38475`
- Agent API · `127.0.0.1:38474` · `GET /api/status` · WebSocket `/ws`
- Bearer token · `RIN_API_TOKEN` · `rintohsakadesktoppet/api_token`

## 自定义模型与语音

在「模型」中可导入其他模型或语音文件夹。Spine 骨骼、同名图集与对应贴图需放在一起。如需匹配台词，请在音频目录放置以下清单。

- P2L `.p2lrt` · PNG · WebP · Spine 3.8 / 4.0 / 4.1 / 4.2
- MP3 · WAV · OGG · M4A · FLAC
- `custom_voices_manifest.json`

```json
{"voices":[{"id":"hello","file":"hello.wav","subtitle":"こんにちは。","subtitleCn":"你好。","expression":"Smile","situations":["greeting"]}]}
```

## 来源与许可

- [Project CHRISTINA](https://github.com/TrombeCryB/Project-CHRISTINA) · [PSD2Live](https://github.com/TrombeCryB/Project-CHRISTINA/blob/main/THIRD_PARTY_LICENSES.md)
- [Spine](../07_Desktop_App/public/SPINE-LICENSE) · [Spine 4.2](../07_Desktop_App/public/SPINE-4.2-LICENSE)
- 应用图标 · [Fate/stay night — Unlimited Blade Works](https://www.fate-sn.com/ubw/story/img/01/02.jpg)

非官方同人项目。角色、图像、模型和录音归各自权利人所有，代码许可不涵盖这些素材。
