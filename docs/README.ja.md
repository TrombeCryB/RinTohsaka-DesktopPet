[English](../README.md) · [简体中文](../docs/README.zh-CN.md) · **日本語** · [한국어](../docs/README.ko.md)

# 遠坂凛 デスクトップマスコット

『雀魂』と『Fate/stay night』のコラボに登場した遠坂凛です。背景を透明にするか、月夜のシーンを表示できます。アニメーションの両モードと3種類の立ち絵すべてで、凛がカーソルを目で追います。

<p align="center"><img src="../docs/preview.png" width="284" alt="遠坂凛 デスクトップマスコット"></p>

**[Apple Silicon 版をダウンロード · macOS arm64](https://github.com/TrombeCryB/RinTohsaka-DesktopPet/releases/download/v1.0.0/RinTohsaka-DesktopPet-v1.0.0-macOS-arm64.zip)** · [Release & SHA-256](https://github.com/TrombeCryB/RinTohsaka-DesktopPet/releases/tag/v1.0.0)

アプリとソースコードには、画像、Spine データ、日本語ボイス 149 件、日本語と簡体字中国語の字幕が含まれます。オフラインでも利用できます。画面表示は簡体字中国語です。

macOS arm64 版の ZIP を展開し、アプリを「アプリケーション」に移して開きます。アドホック署名を使用しており、Apple の公証を受けていないため、初回起動時に macOS が実行を止めることがあります。Windows x64 ではソースからビルドできます。

## 操作方法

ドラッグで移動し、右クリックで設定を開きます。メニューバーまたはタスクトレイの顔アイコンからも操作できます。クリックが背景に通る場合は、メニューか下の2番目のショートカットで解除できます。

- `Cmd/Ctrl + Alt + Shift + 3` — 表示・非表示
- `Cmd/Ctrl + Alt + Shift + 4` — クリック透過の切り替え

## ソースから起動

Git · Node.js 22 · pnpm 11

```sh
git clone https://github.com/TrombeCryB/RinTohsaka-DesktopPet.git
cd RinTohsaka-DesktopPet/07_Desktop_App
pnpm install --frozen-lockfile
pnpm start
```

内蔵キャラクターが自動的に読み込まれます。テストとパッケージ作成は同じディレクトリで実行します。

- テスト · `pnpm test`
- macOS arm64 · `pnpm package:mac`
- Windows x64 · `pnpm package:win`

## AI と音声合成の設定

「对话与 AI」で OpenAI 互換 API またはローカルの llama-server に接続します。画面認識には視覚モデルが必要で、初期設定では無効です。有効にすると、選択したサービスにスクリーンショットが送られることがあります。ローカル設定には API キーが含まれる場合があるため、共有しないでください。

音声合成には GPT-SoVITS や Gradio を接続するか、Python 3.10 以降、torch、soundfile、qwen-tts で Qwen3-TTS CustomVoice をローカル実行します。AI と音声合成のモデルの重みは別途ご用意ください。

- TTS · `127.0.0.1:38475`
- Agent API · `127.0.0.1:38474` · `GET /api/status` · WebSocket `/ws`
- Bearer token · `RIN_API_TOKEN` · `rintohsakadesktoppet/api_token`

## モデルと音声の追加

「模型」からモデルやボイスフォルダーを追加できます。Spine の骨格、同名のアトラス、テクスチャは同じフォルダーに置いてください。セリフに合わせた再生には次のファイルを音声フォルダーに置きます。

- P2L `.p2lrt` · PNG · WebP · Spine 3.8 / 4.0 / 4.1 / 4.2
- MP3 · WAV · OGG · M4A · FLAC
- `custom_voices_manifest.json`

```json
{"voices":[{"id":"hello","file":"hello.wav","subtitle":"こんにちは。","subtitleCn":"你好。","expression":"Smile","situations":["greeting"]}]}
```

## クレジットとライセンス

- [Project CHRISTINA](https://github.com/TrombeCryB/Project-CHRISTINA) · [PSD2Live](https://github.com/TrombeCryB/Project-CHRISTINA/blob/main/THIRD_PARTY_LICENSES.md)
- [Spine](../07_Desktop_App/public/SPINE-LICENSE) · [Spine 4.2](../07_Desktop_App/public/SPINE-4.2-LICENSE)
- アプリアイコン · [Fate/stay night — Unlimited Blade Works](https://www.fate-sn.com/ubw/story/img/01/02.jpg)

非公式のファンプロジェクトです。キャラクター、画像、モデル、音声の権利は各権利者に帰属し、コードのライセンスの対象外です。
