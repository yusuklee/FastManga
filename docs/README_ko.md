<h1 align="center">FastManga</h1>

<h4 align="center">버튼 한 번으로 만화 번역: 글자를 찾고, 읽고, 번역하고, 원문을 지우고, 번역문을 그 자리에 써넣습니다. 효과음까지.</h4>

<p align="center">
<a href="https://github.com/yusuklee/FastManga/releases/latest/download/Install-FastManga.exe"><img alt="Download" src="https://img.shields.io/github/v/release/yusuklee/FastManga?style=for-the-badge&label=Download&color=f2760a"></a>
<a href="MANUAL_ko.md"><img alt="Manual" src="https://img.shields.io/badge/Manual-1f6feb?style=for-the-badge"></a>
</p>

<p align="center">
<img alt="Downloads" src="https://img.shields.io/github/downloads/yusuklee/FastManga/total">
<img alt="Platform" src="https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-blue">
<img alt="GPU" src="https://img.shields.io/badge/GPU-NVIDIA-76b900">
<img alt="Last commit" src="https://img.shields.io/github/last-commit/yusuklee/FastManga">
</p>

<p align="center">
<a href="../README.md">English</a> | 한국어 | <a href="README_zh-CN.md">简体中文</a> | <a href="README_ja.md">日本語</a>
</p>

<p align="center">
<a href="#기능">기능</a> •
<a href="#설치">설치</a> •
<a href="#예시">예시</a> •
<a href="#화면">화면</a> •
<a href="#동작-방식">동작 방식</a>
</p>

<p align="center">
<img src="../demo/hero_ko.gif" width="760" alt="FastManga 로 번역하기 전과 후: 일본어 원본, 한국어 번역">
</p>

글자 탐지, 글자 읽기(OCR), 글자 지우기는 내 PC의 그래픽카드에서 돌아갑니다. 번역은 내 API 키로 Gemini, Claude, ChatGPT 또는 로컬 모델을 쓰거나, Claude Code / Codex 구독을 씁니다.

0.2.9 새 기능: **Send GPT** 는 쪽을 통째로 GPT 그림 모델에 보내 번역된 그림으로 받습니다. 한 번에 32쪽까지.

## 기능

- **버튼 한 번** — **PROCESS** 를 누르면 고른 쪽이 탐지 → 읽기 → 번역 → 지우기 → 써넣기를 거칩니다
- **효과음** — 효과음을 찾아 지우고 다시 그립니다. 폰트로 그리거나, Codex 가 원본 글씨 느낌으로 그립니다
- **내 PC 에서** — 탐지 · 읽기 · 지우기는 내 그래픽카드로 돌아갑니다. NVIDIA 카드면 한 쪽에 1초쯤
- **번역 모델 선택** — 내 키로 Gemini · Claude · ChatGPT · 로컬 GGUF 모델, 또는 Claude Code / Codex 구독. 번역 언어 38개
- **편집** — 상자 옮기기 · 크기 · 돌리기, 폰트 · 크기 · 색 · 테두리, 효과음 Warp · Skew, 글자 하나씩 꾸미기, 가로쓰기 ↔ 세로쓰기
- **다시 지우기** — 지우기 붓과 상자별 **Erase**, LaMa 또는 FLUX
- **CHAT** — Claude Code · Codex 에게 번역 검수, 탐지 누락 확인, 덜 지워진 곳 고치기를 말로 시킵니다
- **검열 붓** — AI 서비스에 보내고 싶지 않은 자리를 칠해 가립니다
- **Send GPT** — 단계별 처리 대신 쪽을 통째로 GPT 그림 모델에 맡깁니다
- **그 밖에** — 블랙 · 화이트 모드, 확대 · 축소, 단축키 설정, 설명창, 화면 언어 4개(영어 · 한국어 · 중국어 · 일본어), 앱 안에서 업데이트

## 설치

1. [Install-FastManga.exe 를 내려받아](https://github.com/yusuklee/FastManga/releases/latest/download/Install-FastManga.exe) 실행합니다.
2. 처음 켜면 CUDA용 PyTorch(약 3GB, 한 번만, 같은 릴리스에서)를 내려받고 진행 상황을 보여 줍니다. **PROCESS**를 처음 누를 때 탐지·OCR 모델(약 0.8GB)을 내려받습니다.
3. **Settings**를 열고 API 키를 붙여 넣습니다([Gemini](https://aistudio.google.com/apikey), [Claude](https://platform.claude.com/settings/keys) 또는 OpenAI). 또는 거기서 Claude Code / Codex 에 로그인합니다.

> [!NOTE]
> Windows 10/11 PC라면 어디서든 됩니다. NVIDIA 그래픽카드(드라이버 570 이상, CUDA 툴킷은 필요 없음)가 있으면 한 쪽에 1초쯤 걸립니다. 없으면 CPU로 돌아가며 훨씬 느립니다.

새 버전이 나오면 시작 화면에 **Update now** 막대가 뜹니다. 누르면 새 설치 파일을 내려받아 그 자리에 설치하고 다시 켭니다. 패키지, 모델, 프로젝트는 그대로 남습니다.

패키지, 모델, 내 프로젝트는 앱 폴더(`%LOCALAPPDATA%\Programs\FastManga`) 안에 있습니다. 지울 때는 Windows 설정 → 앱에서 제거하며, 프로젝트도 지울지 물어봅니다.

## 예시

일본어 → 한국어. FastManga로 번역했습니다.

<table>
<tr><th>원본</th><th>번역</th></tr>
<tr><td><img src="../demo/bluearchive_original.webp" alt="Blue Archive original"></td><td><img src="../demo/bluearchive_translated.png" alt="Blue Archive translated"></td></tr>
<tr><td><img src="../demo/mha_original.png" alt="My Hero Academia original"></td><td><img src="../demo/mha_translated.png" alt="My Hero Academia translated"></td></tr>
<tr><td><img src="../demo/spyfamily_original.png" alt="SPY×FAMILY original"></td><td><img src="../demo/spyfamily_translated.png" alt="SPY×FAMILY translated"></td></tr>
</table>

## 화면

앱에 들어 있는 샘플을 연 편집 화면입니다. 번역된 줄은 모두 **TEXT** 칸에서 고치고 꾸밀 수 있습니다.

<img src="../demo/app_editor.png" width="860" alt="FastManga 편집 화면과 TEXT 칸">

| 쪽을 고르고 PROCESS | Claude Code · Codex 와 CHAT |
|:--:|:--:|
| ![Process 창](../demo/app_process.png) | ![CHAT 칸](../demo/app_chat.png) |

더 자세한 내용은 [사용 설명서](MANUAL_ko.md)에 있습니다: 도구 줄, 화면 보기, TEXT 칸, CHAT, Agent detect, 검열 붓, Codex 효과음, 설정.

## 동작 방식

| 단계 | 하는 일 | 모델 |
|---|---|---|
| Detect | 글자, 말풍선, 효과음을 찾습니다 | RF-DETR |
| OCR | 상자마다 글자를 읽습니다 | HAYAI OCR (PaddleOCR-VL 선택 가능) |
| Translate | 쪽의 글을 고른 LLM에 보냅니다 (기본 일본어 → 한국어, 38개 언어 지원) | Gemini / Claude / ChatGPT / 로컬 / Claude Code / Codex |
| Erase | 원문 글자를 지웁니다 | LaMa / FLUX.3 Klein |
| Render | 고른 폰트로 번역문을 말풍선에 써넣습니다. 효과음은 비슷한 모양으로 다시 그립니다 | 폰트, 효과음은 Codex 도 가능 |
| Export | 완성된 쪽을 폴더에 저장합니다 | – |

## 모델

- 탐지: [Koharu Layout RF-DETR Seg 2XL](https://huggingface.co/mayocream/koharu-layout-rfdetr-seg-2xl-1152)
- OCR: [HAYAI OCR v2.5](https://huggingface.co/JustANormalTinkerer/hayai-ocr-v2.5-nova), 선택 사항 [PaddleOCR-VL](https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.6-GGUF)
- 글자 마스크: [comic-text-detector](https://github.com/dmMaze/comic-text-detector)
- 효과음 마스크: [SAM 2.1](https://huggingface.co/facebook/sam2.1-hiera-large)
- 지우기: [LaMa (anime-manga-big-lama)](https://github.com/advimman/lama), [FLUX.3 Klein (GGUF)](https://huggingface.co/unsloth/flux-3-image-klein-GGUF)
- 번역: Gemini flash 모델, Claude (Sonnet / Haiku / Opus), ChatGPT, 또는 llama.cpp로 돌리는 로컬 GGUF 모델

## 소스에서 빌드

Python 3.13과 Node.js가 필요합니다.

```
pip install -r requirements.txt -r requirements-models.txt
cd frontend && npm install && npm run build && cd ..
python -m fastapi dev backend.py     # API 서버 (프런트: cd frontend && npm run dev)
python build/build.py 0.2.0          # 포터블 zip + Setup.exe (Inno Setup 필요)
```

## 감사의 말

  - 글자 마스크와 레이아웃 방식: Koharu
  - 탐지 / OCR / 지우기 모델: 위 링크
