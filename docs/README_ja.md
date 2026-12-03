<h1 align="center">FastManga</h1>

<p align="center">
<a href="https://github.com/yusuklee/FastManga/releases/latest/download/Install-FastManga.exe"><img alt="Download" src="https://img.shields.io/github/v/release/yusuklee/FastManga?style=for-the-badge&label=Download&color=f2760a"></a>
</p>

<p align="center">
<a href="../README.md">English</a> | <a href="README_ko.md">한국어</a> | <a href="README_zh-CN.md">简体中文</a> | 日本語
</p>

---

文字の検出、読み取り（OCR）、文字消しは、お使いの PC の GPU 上でローカルに動作します。翻訳には、ご自身の API キーで Gemini、Claude、ChatGPT、またはローカルモデルを使います。Claude Code / Codex のサブスクリプションも使えます。

0.2.8 の新機能：CHAT（Claude Code・Codex）、Agent detect、Codex での効果音描画、検閲ブラシ、ツールバー、拡大・縮小、ダークモード。[使い方](MANUAL_ja.md)を参照。

## インストール

2. 初回起動時に CUDA 対応の PyTorch（約 3 GB、初回のみ、同じリリースから）をダウンロードし、進行状況を表示します。**PROCESS** を初めて押したときに、検出モデルと OCR モデル（約 0.8 GB）をダウンロードします。
3. **Settings** を開き、API キーを貼り付けます（[Gemini](https://aistudio.google.com/apikey)、[Claude](https://platform.claude.com/settings/keys)、または OpenAI）。

新しいバージョンが公開されると、スタート画面に **Update now** バーが表示されます。押すと新しいインストーラーをダウンロードし、そのまま上書きインストールして再起動します。パッケージ、モデル、プロジェクトはそのまま残ります。

パッケージ、モデル、プロジェクトはアプリのフォルダー（`%LOCALAPPDATA%\Programs\FastManga`）内に保存されます。アンインストールは Windows の 設定 → アプリ から行います。その際、プロジェクトも削除するかどうかを確認されます。

> [!NOTE]
> Windows 10/11 の PC であれば動作します。NVIDIA の GPU（ドライバー 570 以降、CUDA ツールキットは不要）があれば、1 ページあたり約 1 秒です。ない場合は CPU で動作し、かなり遅くなります。

## マニュアル
[使い方マニュアル](MANUAL_ja.md)

## 翻訳例

日本語 → 韓国語。FastManga で翻訳したものです。

<table>
<tr><th>原文</th><th>翻訳後</th></tr>
<tr><td><img src="../demo/bluearchive_original.webp" alt="Blue Archive original"></td><td><img src="../demo/bluearchive_translated.png" alt="Blue Archive translated"></td></tr>
<tr><td><img src="../demo/mha_original.png" alt="My Hero Academia original"></td><td><img src="../demo/mha_translated.png" alt="My Hero Academia translated"></td></tr>
<tr><td><img src="../demo/spyfamily_original.png" alt="SPY×FAMILY original"></td><td><img src="../demo/spyfamily_translated.png" alt="SPY×FAMILY translated"></td></tr>
</table>

## 仕組み

| ステップ | 内容 | モデル |
|---|---|---|
| Detect | 文字、吹き出し、効果音を検出します | RF-DETR |
| OCR | 各ボックスの文字を読み取ります | HAYAI OCR（PaddleOCR-VL も選択可） |
| Translate | ページの文章を選んだ LLM に送ります（既定は日本語 → 韓国語、38 言語に対応） | Gemini / Claude / ChatGPT / ローカル / Claude Code / Codex |
| Erase | 原文の文字を消します | LaMa / FLUX.3 Klein |
| Render | 選んだフォントで訳文を吹き出しに組みます。効果音は似た雰囲気で描き直します | フォント、効果音は Codex も可 |
| Export | 完成したページをフォルダーに書き出します | – |

## モデル

- 検出: [Koharu Layout RF-DETR Seg 2XL](https://huggingface.co/mayocream/koharu-layout-rfdetr-seg-2xl-1152)
- OCR: [HAYAI OCR v2.5](https://huggingface.co/JustANormalTinkerer/hayai-ocr-v2.5-nova)、オプションで [PaddleOCR-VL](https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.6-GGUF)
- 文字マスク: [comic-text-detector](https://github.com/dmMaze/comic-text-detector)
- 効果音マスク: [SAM 2.1](https://huggingface.co/facebook/sam2.1-hiera-large)
- 文字消し: [LaMa (anime-manga-big-lama)](https://github.com/advimman/lama)、[FLUX.3 Klein (GGUF)](https://huggingface.co/unsloth/flux-3-image-klein-GGUF)
- 翻訳: Gemini flash モデル、Claude（Sonnet / Haiku / Opus）、ChatGPT、または llama.cpp で動かすローカル GGUF モデル

## 開発環境

Python 3.13 と Node.js が必要です。

```
pip install -r requirements.txt -r requirements-models.txt
cd frontend && npm install && npm run build && cd ..
python -m fastapi dev backend.py     # API サーバー（フロントエンド: cd frontend && npm run dev）
python build/build.py 0.2.0          # ポータブル zip + Setup.exe（Inno Setup が必要）
```

## 謝辞

  - 文字マスクとレイアウトの手法: Koharu
  - 検出 / OCR / 文字消しモデル: 上記リンク
