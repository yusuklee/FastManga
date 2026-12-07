<h1 align="center">FastManga</h1>

<h4 align="center">Manga translation in one click: finds the text, reads it, translates it, erases the original and letters the translation back in. Sound effects too.</h4>

<p align="center">
<a href="https://github.com/yusuklee/FastManga/releases/latest/download/Install-FastManga.exe"><img alt="Download" src="https://img.shields.io/github/v/release/yusuklee/FastManga?style=for-the-badge&label=Download&color=f2760a"></a>
<a href="MANUAL.md"><img alt="Manual" src="https://img.shields.io/badge/Manual-1f6feb?style=for-the-badge"></a>
</p>

<p align="center">
<img alt="Downloads" src="https://img.shields.io/github/downloads/yusuklee/FastManga/total">
<img alt="Platform" src="https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-blue">
<img alt="GPU" src="https://img.shields.io/badge/GPU-NVIDIA-76b900">
<img alt="Last commit" src="https://img.shields.io/github/last-commit/yusuklee/FastManga">
</p>

<p align="center">
English | <a href="docs/README_ko.md">한국어</a> | <a href="docs/README_zh-CN.md">简体中文</a> | <a href="docs/README_ja.md">日本語</a>
</p>

<p align="center">
<a href="#features">Features</a> •
<a href="#install">Install</a> •
<a href="#examples">Examples</a> •
<a href="#screenshots">Screenshots</a> •
<a href="#how-it-works">How it works</a>
</p>

<p align="center">
<img src="demo/hero_en.gif" width="760" alt="A manga page before and after FastManga: Japanese original, then English translation">
</p>

Detection, OCR and inpainting run locally on your GPU. Translation uses Gemini, Claude, ChatGPT or a local model with your own API key, or your Claude Code / Codex subscription.

New in 0.2.9: **Send GPT** sends whole pages to the GPT image model and gets them back translated, up to 32 pages at once.

## Features

- **One click** — press **PROCESS** and the picked pages go through detect → OCR → translate → erase → typeset
- **Sound effects** — onomatopoeia is found, erased and redrawn, with a font or by Codex in the style of the original lettering
- **Runs on your PC** — detection, OCR and inpainting use your own GPU; a page takes about a second on an NVIDIA card
- **Your choice of translator** — Gemini, Claude, ChatGPT or a local GGUF model with your own key, or a Claude Code / Codex subscription. 38 target languages
- **Editor** — move, resize and rotate boxes; change font, size, colour and outline; warp and skew sound effects; style single letters; switch between horizontal and vertical
- **Erase again** — an eraser brush and a per-box **Erase**, with LaMa or FLUX
- **CHAT** — ask Claude Code or Codex to review the translation, find text the detector missed, or fix leftover erasing
- **Censor brush** — paint over areas you do not want sent to an AI service
- **Send GPT** — hand whole pages to the GPT image model instead of the step-by-step pipeline
- **Small things** — dark and light mode, zoom, configurable shortcuts, built-in guides, UI in English, Korean, Chinese and Japanese, in-app updates

## Install

1. [Download Install-FastManga.exe](https://github.com/yusuklee/FastManga/releases/latest/download/Install-FastManga.exe) and run it.
2. The first start downloads PyTorch with CUDA (about 3 GB, one time, from the same release) and shows the progress. The first time you press **PROCESS** it downloads the detection and OCR models (about 0.8 GB).
3. Open **Settings** and paste your API key ([Gemini](https://aistudio.google.com/apikey), [Claude](https://platform.claude.com/settings/keys) or OpenAI), or log in to Claude Code / Codex there.

> [!NOTE]
> Works on any Windows 10/11 PC. With an NVIDIA GPU (driver 570 or newer, no CUDA toolkit needed) a page takes about a second. Without one it falls back to the CPU and is much slower.

When a new version is released the app shows an **Update now** bar on the start screen; it downloads the new Setup, installs it in place and restarts. Packages, models and projects are kept.

Packages, models and your projects stay inside the app folder (`%LOCALAPPDATA%\Programs\FastManga`). Uninstall from Windows Settings → Apps; it asks whether to delete your projects too.

## Examples

Japanese → English, translated with FastManga.

<table>
<tr><th>Original</th><th>Translated</th></tr>
<tr><td><img src="demo/bluearchive_original.webp" alt="Blue Archive original"></td><td><img src="demo/bluearchive_translated_en.png" alt="Blue Archive translated"></td></tr>
<tr><td><img src="demo/mha_original.png" alt="My Hero Academia original"></td><td><img src="demo/mha_translated_en.png" alt="My Hero Academia translated"></td></tr>
<tr><td><img src="demo/spyfamily_original.png" alt="SPY×FAMILY original"></td><td><img src="demo/spyfamily_translated_en.png" alt="SPY×FAMILY translated"></td></tr>
</table>

## Screenshots

The editor, with the bundled sample (Japanese → Korean). Every translated line can be edited and restyled in the **TEXT** panel.

<img src="demo/app_editor.png" width="860" alt="FastManga editor with the TEXT panel">

| Pick the pages, then PROCESS | CHAT with Claude Code or Codex |
|:--:|:--:|
| ![Process dialog](demo/app_process.png) | ![CHAT panel](demo/app_chat.png) |

More in the [Manual](MANUAL.md): tool bar, view, TEXT panel, CHAT, Agent detect, censor brush, Codex sound effects, settings.

## How it works

| Step | What happens | Model |
|---|---|---|
| Detect | Finds text, speech bubbles and onomatopoeia | RF-DETR |
| OCR | Reads the text in every box | HAYAI OCR (PaddleOCR-VL optional) |
| Translate | Sends the page text to the LLM you pick (Japanese → Korean by default, 38 languages available) | Gemini / Claude / ChatGPT / local / Claude Code / Codex |
| Erase | Removes the original text | LaMa / FLUX.3 Klein |
| Render | Typesets the translation into the bubbles with the font you pick; sound effects are redrawn in a matching style | Font, or Codex for sound effects |
| Export | Writes the finished pages to a folder | – |

## Models

- Detection: [Koharu Layout RF-DETR Seg 2XL](https://huggingface.co/mayocream/koharu-layout-rfdetr-seg-2xl-1152)
- OCR: [HAYAI OCR v2.5](https://huggingface.co/JustANormalTinkerer/hayai-ocr-v2.5-nova), optional [PaddleOCR-VL](https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.6-GGUF)
- Text mask: [comic-text-detector](https://github.com/dmMaze/comic-text-detector)
- Sound effect mask: [SAM 2.1](https://huggingface.co/facebook/sam2.1-hiera-large)
- Inpainting: [LaMa (anime-manga-big-lama)](https://github.com/advimman/lama), [FLUX.3 Klein (GGUF)](https://huggingface.co/unsloth/flux-3-image-klein-GGUF)
- Translation: Gemini flash models, Claude (Sonnet / Haiku / Opus), ChatGPT, or a local GGUF model via llama.cpp

## Build from source

Python 3.13 and Node.js.

```
pip install -r requirements.txt -r requirements-models.txt
cd frontend && npm install && npm run build && cd ..
python -m fastapi dev backend.py     # API server (frontend: cd frontend && npm run dev)
python build/build.py 0.2.0          # portable zip + Setup.exe (needs Inno Setup)
```

## Acknowledgements

  - Text mask and layout approach: Koharu
  - Detection / OCR / inpainting models: linked above
