# 远坂凛桌宠 · Rin Tohsaka

Fate/stay night 主题桌面伙伴，支持 macOS Apple Silicon 和 Windows x64。基于 [Project CHRISTINA](https://github.com/TrombeCryB/Project-CHRISTINA/tree/5582b5674769a5d19188a45165057fdc571d4001/07_Desktop_App) 的 Electron、React、P2L 和对话引擎。

### 本地角色包

默认以「命运之夜」透明动态角色启动。可切换至场景模式、初始立绘、契约立绘或命运之夜立绘。支持 135 条常规语音及 14 条短句，口型由音量和原模型的嘴型部件驱动。

在项目根目录运行以下命令导入自己的资源。需要 Python 3.10+ 和 ffmpeg。解压目录应包含 art、voice、voice_spot 和 voice_manifest.json。本地可选字幕文件为 `08_Automation/spot.txt`，每行按录音顺序存放日文和中文，中间用 `|` 分隔。

```sh
python3 08_Automation/import_character.py "/path/to/雀魂_远坂凛"
```

透明角色、场景和三套内置立绘都支持双眼跟随全屏鼠标位置。点击菜单栏头像可打开桌宠菜单。

### 运行

使用 Node.js 22 和 pnpm 11。进入项目目录后执行

```sh
cd 07_Desktop_App
pnpm install --frozen-lockfile
pnpm start
```

没有本地角色包时显示文字卡片。拖动角色或卡片标题可移动窗口，右键打开控制面板。快捷键 Cmd/Ctrl+Alt+Shift+3 切换显示，Cmd/Ctrl+Alt+Shift+4 切换点击穿透。可从系统托盘恢复。

### 模型与声音

Git 仓库不含角色模型、立绘、录音、字幕包或权重。请使用自己有权使用的本地文件。通过面板导入的模型按路径引用，移除条目不会删除原文件。

- 在「模型」中选择 .p2lrt、PNG、WebP 或 Spine 3.8 / 4.0 / 4.1 / 4.2 的 .skel、.skel.txt、.json。Spine 的同名 .atlas 或 .atlas.txt 和图集列出的纹理须在同一目录。动画可在「动作道具」选择。
- P2L 的表情、视线、口型和手臂随模型参数生效。Spine 播放文件自带动画，静态图片只显示立绘。未集成 Cubism Core。
- 在「模型」导入音频目录，支持 MP3、WAV、OGG、M4A 和 FLAC。无清单时仅按文件名浏览试听。需要按台词匹配语音时，在目录中放置 custom_voices_manifest.json，例如

```json
{"voices":[{"id":"hello","file":"hello.wav","subtitle":"こんにちは。","subtitleCn":"你好。","expression":"Smile","situations":["greeting"]}]}
```

### 对话、看屏和 TTS

在「对话与 AI」配置 OpenAI 兼容接口或本地 llama-server。画面识别需要视觉模型，本地 GGUF 可搭配 mmproj。屏幕、系统状态、定时观察默认关闭。授权后，对话或观察时截图和已授权的状态会发给所选服务。匹配录音模式会把候选台词发给模型。配置含 API Key，保存在本机应用数据目录，请勿共享。历史可在面板管理和导出。

本地语音端口为 38475。可在 Python 3.10+ 环境安装 torch、soundfile、qwen-tts，选择 Qwen3-TTS CustomVoice 权重，填写它支持的说话人 ID 并启动服务。也可指定已配好参考音频的 GPT-SoVITS 服务，或填写自己的 Gradio 地址。未配音的新回复以文字显示。批处理入口为 08_Automation/batch_synthesize_corpus.py。

本地 Agent API 绑定 127.0.0.1:38474，支持 HTTP /api/status 和 WebSocket /ws。令牌在应用数据目录 rintohsakadesktoppet/api_token，可通过 RIN_API_TOKEN 覆盖。测试用 pnpm test，构建用 pnpm build，打包用 pnpm package:mac 或 pnpm package:win。

### 第三方组件

PSD2Live WebGL Player 和 WASM 运行时沿用原项目，见 [上游说明](https://github.com/TrombeCryB/Project-CHRISTINA/blob/main/THIRD_PARTY_LICENSES.md)。使用 Spine 运行时前请查阅 [Spine 许可协议](07_Desktop_App/public/SPINE-LICENSE) 和 [Spine 4.2 许可协议](07_Desktop_App/public/SPINE-4.2-LICENSE)。角色及作品名称属于各自权利人。

应用与菜单栏头像取自[《Fate/stay night [Unlimited Blade Works]》第 00 话官方剧照](https://www.fate-sn.com/ubw/story/img/01/02.jpg)，原图权利归原权利人所有。
