<h1 align="center">FastManga</h1>

<p align="center">
<a href="https://github.com/yusuklee/FastManga/releases/latest/download/Install-FastManga.exe"><img alt="Download" src="https://img.shields.io/github/v/release/yusuklee/FastManga?style=for-the-badge&label=Download&color=f2760a"></a>
</p>

<p align="center">
<a href="../README.md">English</a> | 한국어 | <a href="README_zh-CN.md">简体中文</a> | <a href="README_ja.md">日本語</a>
</p>

---

글자 탐지, 글자 읽기(OCR), 글자 지우기는 내 PC의 그래픽카드에서 돌아갑니다. 번역은 내 API 키로 Gemini, Claude, ChatGPT 또는 로컬 모델을 쓰거나, Claude Code / Codex 구독을 씁니다.

0.2.8 새 기능: CHAT(Claude Code · Codex), Agent detect, Codex 효과음 그리기, 검열 붓, 도구 줄, 확대 · 축소, 블랙 모드. [사용 설명서](MANUAL_ko.md) 참고.

## 설치

2. 처음 켜면 CUDA용 PyTorch(약 3GB, 한 번만, 같은 릴리스에서)를 내려받고 진행 상황을 보여 줍니다. **PROCESS**를 처음 누를 때 탐지·OCR 모델(약 0.8GB)을 내려받습니다.
3. **Settings**를 열고 API 키를 붙여 넣습니다([Gemini](https://aistudio.google.com/apikey), [Claude](https://platform.claude.com/settings/keys) 또는 OpenAI).

새 버전이 나오면 시작 화면에 **Update now** 막대가 뜹니다. 누르면 새 설치 파일을 내려받아 그 자리에 설치하고 다시 켭니다. 패키지, 모델, 프로젝트는 그대로 남습니다.

패키지, 모델, 내 프로젝트는 앱 폴더(`%LOCALAPPDATA%\Programs\FastManga`) 안에 있습니다. 지울 때는 Windows 설정 → 앱에서 제거하며, 프로젝트도 지울지 물어봅니다.

> [!NOTE]
> Windows 10/11 PC라면 어디서든 됩니다. NVIDIA 그래픽카드(드라이버 570 이상, CUDA 툴킷은 필요 없음)가 있으면 한 쪽에 1초쯤 걸립니다. 없으면 CPU로 돌아가며 훨씬 느립니다.

## 설명서
[사용 설명서](MANUAL_ko.md)

## 예시

일본어 → 한국어. FastManga로 번역했습니다.

<table>
<tr><th>원본</th><th>번역</th></tr>
<tr><td><img src="../demo/bluearchive_original.webp" alt="Blue Archive original"></td><td><img src="../demo/bluearchive_translated.png" alt="Blue Archive translated"></td></tr>
<tr><td><img src="../demo/mha_original.png" alt="My Hero Academia original"></td><td><img src="../demo/mha_translated.png" alt="My Hero Academia translated"></td></tr>
<tr><td><img src="../demo/spyfamily_original.png" alt="SPY×FAMILY original"></td><td><img src="../demo/spyfamily_translated.png" alt="SPY×FAMILY translated"></td></tr>
</table>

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

## 개발 환경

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
