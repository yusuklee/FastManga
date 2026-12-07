<h1 align="center">FastManga</h1>

<h4 align="center">一键翻译漫画：找到文字、识别、翻译、去掉原文，再把译文排回原位。拟声词也一样。</h4>

<p align="center">
<a href="https://github.com/yusuklee/FastManga/releases/latest/download/Install-FastManga.exe"><img alt="Download" src="https://img.shields.io/github/v/release/yusuklee/FastManga?style=for-the-badge&label=Download&color=f2760a"></a>
<a href="MANUAL_zh-CN.md"><img alt="Manual" src="https://img.shields.io/badge/Manual-1f6feb?style=for-the-badge"></a>
</p>

<p align="center">
<img alt="Downloads" src="https://img.shields.io/github/downloads/yusuklee/FastManga/total">
<img alt="Platform" src="https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-blue">
<img alt="GPU" src="https://img.shields.io/badge/GPU-NVIDIA-76b900">
<img alt="Last commit" src="https://img.shields.io/github/last-commit/yusuklee/FastManga">
</p>

<p align="center">
<a href="../README.md">English</a> | <a href="README_ko.md">한국어</a> | 简体中文 | <a href="README_ja.md">日本語</a>
</p>

<p align="center">
<a href="#功能">功能</a> •
<a href="#安装">安装</a> •
<a href="#示例">示例</a> •
<a href="#界面">界面</a> •
<a href="#工作流程">工作流程</a>
</p>

<p align="center">
<img src="../demo/hero_en.gif" width="760" alt="FastManga 翻译前后：日语原图，英语译图">
</p>

文字检测、文字识别（OCR）和去字都在你电脑的显卡上本地运行。翻译使用你自己的 API 密钥，可选 Gemini、Claude、ChatGPT 或本地模型，或使用 Claude Code / Codex 订阅。

0.2.9 新功能：**Send GPT** 把整页发送给 GPT 图像模型，直接拿回翻译好的图片，一次最多 32 页。

## 功能

- **一键完成** — 点击 **PROCESS**，选中的页面依次经过 检测 → 识别 → 翻译 → 去字 → 排版
- **拟声词** — 找到拟声词，去掉后重新绘制。可以用字体绘制，也可以让 Codex 按原文字体的感觉来画
- **在自己的电脑上运行** — 检测、识别和去字都用自己的显卡。有 NVIDIA 显卡时每页约一秒
- **自选翻译模型** — 用自己的密钥调用 Gemini、Claude、ChatGPT 或本地 GGUF 模型，或使用 Claude Code / Codex 订阅。支持 38 种目标语言
- **编辑** — 移动、缩放、旋转文本框；修改字体、字号、颜色和描边；拟声词的 Warp 和 Skew；单个文字的样式；横排 ↔ 竖排
- **重新去字** — 去字画笔和按文本框的 **Erase**，可选 LaMa 或 FLUX
- **CHAT** — 用文字让 Claude Code 或 Codex 校对译文、检查漏检的文字、修复没去干净的地方
- **遮挡画笔** — 把不想发送给 AI 服务的区域涂掉
- **Send GPT** — 不走分步流程，把整页交给 GPT 图像模型
- **其他** — 黑色和白色模式、缩放、快捷键设置、内置指南、4 种界面语言（英语、韩语、中文、日语）、应用内更新

## 安装

1. [下载 Install-FastManga.exe](https://github.com/yusuklee/FastManga/releases/latest/download/Install-FastManga.exe) 并运行。
2. 首次启动时会下载带 CUDA 的 PyTorch（约 3 GB，仅一次，来自同一个发布版本），并显示进度。第一次点击 **PROCESS** 时会下载检测和 OCR 模型（约 0.8 GB）。
3. 打开 **Settings**，粘贴你的 API 密钥（[Gemini](https://aistudio.google.com/apikey)、[Claude](https://platform.claude.com/settings/keys) 或 OpenAI），或者在那里登录 Claude Code / Codex。

> [!NOTE]
> 任何 Windows 10/11 电脑都可以使用。如果有 NVIDIA 显卡（驱动 570 或更新，无需安装 CUDA 工具包），每页大约只需一秒。没有的话会改用 CPU，速度会慢很多。

有新版本发布时，启动界面会出现 **Update now** 提示条。点击后会下载新的安装程序，原地安装并重新启动。依赖包、模型和项目都会保留。

依赖包、模型和你的项目都保存在应用文件夹（`%LOCALAPPDATA%\Programs\FastManga`）中。卸载请在 Windows 设置 → 应用 中进行，卸载时会询问是否同时删除项目。

## 示例

日语 → 英语，使用 FastManga 翻译。

<table>
<tr><th>原图</th><th>翻译后</th></tr>
<tr><td><img src="../demo/bluearchive_original.webp" alt="Blue Archive original"></td><td><img src="../demo/bluearchive_translated_en.png" alt="Blue Archive translated"></td></tr>
<tr><td><img src="../demo/mha_original.png" alt="My Hero Academia original"></td><td><img src="../demo/mha_translated_en.png" alt="My Hero Academia translated"></td></tr>
<tr><td><img src="../demo/spyfamily_original.png" alt="SPY×FAMILY original"></td><td><img src="../demo/spyfamily_translated_en.png" alt="SPY×FAMILY translated"></td></tr>
</table>

## 界面

打开应用自带示例后的编辑界面。每一行译文都可以在 **TEXT** 面板里修改和调整样式。

<img src="../demo/app_editor.png" width="860" alt="FastManga 编辑界面和 TEXT 面板">

| 选择页面后点击 PROCESS | 与 Claude Code 或 Codex CHAT |
|:--:|:--:|
| ![Process 对话框](../demo/app_process.png) | ![CHAT 面板](../demo/app_chat.png) |

更多内容见[使用说明](MANUAL_zh-CN.md)：工具栏、视图、TEXT 面板、CHAT、Agent detect、遮挡画笔、Codex 拟声词、设置。

## 工作流程

| 步骤 | 内容 | 模型 |
|---|---|---|
| Detect | 查找文字、对话气泡和拟声词 | RF-DETR |
| OCR | 识别每个文本框中的文字 | HAYAI OCR（可选 PaddleOCR-VL） |
| Translate | 把页面文字发送给你选择的 LLM（默认日语 → 韩语，支持 38 种语言） | Gemini / Claude / ChatGPT / 本地 / Claude Code / Codex |
| Erase | 去除原文 | LaMa / FLUX.3 Klein |
| Render | 用你选择的字体把译文排进气泡；拟声词会以相近的样式重新绘制 | 字体，拟声词也可用 Codex |
| Export | 把完成的页面保存到文件夹 | – |

## 模型

- 检测：[Koharu Layout RF-DETR Seg 2XL](https://huggingface.co/mayocream/koharu-layout-rfdetr-seg-2xl-1152)
- OCR：[HAYAI OCR v2.5](https://huggingface.co/JustANormalTinkerer/hayai-ocr-v2.5-nova)，可选 [PaddleOCR-VL](https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.6-GGUF)
- 文字蒙版：[comic-text-detector](https://github.com/dmMaze/comic-text-detector)
- 拟声词蒙版：[SAM 2.1](https://huggingface.co/facebook/sam2.1-hiera-large)
- 去字：[LaMa (anime-manga-big-lama)](https://github.com/advimman/lama)，[FLUX.3 Klein (GGUF)](https://huggingface.co/unsloth/flux-3-image-klein-GGUF)
- 翻译：Gemini flash 系列、Claude（Sonnet / Haiku / Opus）、ChatGPT，或通过 llama.cpp 运行的本地 GGUF 模型

## 从源码构建

需要 Python 3.13 和 Node.js。

```
pip install -r requirements.txt -r requirements-models.txt
cd frontend && npm install && npm run build && cd ..
python -m fastapi dev backend.py     # API 服务（前端：cd frontend && npm run dev）
python build/build.py 0.2.0          # 便携版 zip + Setup.exe（需要 Inno Setup）
```

## 致谢

  - 文字蒙版与版面方案：Koharu
  - 检测 / OCR / 去字模型：见上方链接
