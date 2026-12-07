<h1 align="center">FastManga</h1>

<h4 align="center">ワンクリックで漫画を翻訳：文字を見つけ、読み取り、翻訳し、原文を消して、訳文をその場所に組み込みます。効果音も。</h4>

<p align="center">
<a href="https://github.com/yusuklee/FastManga/releases/latest/download/Install-FastManga.exe"><img alt="Download" src="https://img.shields.io/github/v/release/yusuklee/FastManga?style=for-the-badge&label=Download&color=f2760a"></a>
<a href="MANUAL_ja.md"><img alt="Manual" src="https://img.shields.io/badge/Manual-1f6feb?style=for-the-badge"></a>
</p>

<p align="center">
<img alt="Downloads" src="https://img.shields.io/github/downloads/yusuklee/FastManga/total">
<img alt="Platform" src="https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-blue">
<img alt="GPU" src="https://img.shields.io/badge/GPU-NVIDIA-76b900">
<img alt="Last commit" src="https://img.shields.io/github/last-commit/yusuklee/FastManga">
</p>

<p align="center">
<a href="../README.md">English</a> | <a href="README_ko.md">한국어</a> | <a href="README_zh-CN.md">简体中文</a> | 日本語
</p>

<p align="center">
<a href="#機能">機能</a> •
<a href="#インストール">インストール</a> •
<a href="#翻訳例">翻訳例</a> •
<a href="#画面">画面</a> •
<a href="#仕組み">仕組み</a>
</p>

<p align="center">
<img src="../demo/hero_en.gif" width="760" alt="FastManga で翻訳する前と後：日本語の原文、英語の翻訳">
</p>

文字の検出、読み取り（OCR）、文字消しは、お使いの PC の GPU 上でローカルに動作します。翻訳には、ご自身の API キーで Gemini、Claude、ChatGPT、またはローカルモデルを使います。Claude Code / Codex のサブスクリプションも使えます。

0.2.9 の新機能：**Send GPT** はページをまるごと GPT の画像モデルに送り、翻訳済みの画像として受け取ります。一度に 32 ページまで。

## 機能

- **ワンクリック** — **PROCESS** を押すと、選んだページが 検出 → 読み取り → 翻訳 → 文字消し → 組み込み の順に処理されます
- **効果音** — 効果音を見つけて消し、描き直します。フォントで描くか、Codex が原文の文字の雰囲気で描きます
- **自分の PC で動作** — 検出・読み取り・文字消しは自分の GPU で動きます。NVIDIA の GPU なら 1 ページ約 1 秒
- **翻訳モデルを選べる** — 自分のキーで Gemini・Claude・ChatGPT・ローカル GGUF モデル、または Claude Code / Codex のサブスクリプション。翻訳先は 38 言語
- **編集** — ボックスの移動・サイズ変更・回転、フォント・サイズ・色・縁取り、効果音の Warp・Skew、一文字ごとの装飾、横書き ↔ 縦書き
- **消し直し** — 消しブラシとボックスごとの **Erase**、LaMa または FLUX
- **CHAT** — Claude Code・Codex に、翻訳の見直し、検出もれの確認、消し残しの修正を言葉で頼めます
- **検閲ブラシ** — AI サービスに送りたくない部分を塗って隠します
- **Send GPT** — 段階ごとの処理の代わりに、ページをまるごと GPT の画像モデルに任せます
- **そのほか** — ダーク・ライトモード、拡大・縮小、ショートカット設定、ガイド、画面の言語 4 つ（英語・韓国語・中国語・日本語）、アプリ内アップデート

## インストール

1. [Install-FastManga.exe をダウンロード](https://github.com/yusuklee/FastManga/releases/latest/download/Install-FastManga.exe)して実行します。
2. 初回起動時に CUDA 対応の PyTorch（約 3 GB、初回のみ、同じリリースから）をダウンロードし、進行状況を表示します。**PROCESS** を初めて押したときに、検出モデルと OCR モデル（約 0.8 GB）をダウンロードします。
3. **Settings** を開き、API キーを貼り付けます（[Gemini](https://aistudio.google.com/apikey)、[Claude](https://platform.claude.com/settings/keys)、または OpenAI）。または、そこで Claude Code / Codex にログインします。

> [!NOTE]
> Windows 10/11 の PC であれば動作します。NVIDIA の GPU（ドライバー 570 以降、CUDA ツールキットは不要）があれば、1 ページあたり約 1 秒です。ない場合は CPU で動作し、かなり遅くなります。

新しいバージョンが公開されると、スタート画面に **Update now** バーが表示されます。押すと新しいインストーラーをダウンロードし、そのまま上書きインストールして再起動します。パッケージ、モデル、プロジェクトはそのまま残ります。

パッケージ、モデル、プロジェクトはアプリのフォルダー（`%LOCALAPPDATA%\Programs\FastManga`）内に保存されます。アンインストールは Windows の 設定 → アプリ から行います。その際、プロジェクトも削除するかどうかを確認されます。

## 翻訳例

日本語 → 英語。FastManga で翻訳したものです。

<table>
<tr><th>原文</th><th>翻訳後</th></tr>
<tr><td><img src="../demo/bluearchive_original.webp" alt="Blue Archive original"></td><td><img src="../demo/bluearchive_translated_en.png" alt="Blue Archive translated"></td></tr>
<tr><td><img src="../demo/mha_original.png" alt="My Hero Academia original"></td><td><img src="../demo/mha_translated_en.png" alt="My Hero Academia translated"></td></tr>
<tr><td><img src="../demo/spyfamily_original.png" alt="SPY×FAMILY original"></td><td><img src="../demo/spyfamily_translated_en.png" alt="SPY×FAMILY translated"></td></tr>
</table>

## 画面

アプリに入っているサンプルを開いた編集画面です。翻訳された行はすべて **TEXT** パネルで直したり装飾したりできます。

<img src="../demo/app_editor.png" width="860" alt="FastManga の編集画面と TEXT パネル">

| ページを選んで PROCESS | Claude Code・Codex と CHAT |
|:--:|:--:|
| ![Process ダイアログ](../demo/app_process.png) | ![CHAT パネル](../demo/app_chat.png) |

詳しくは[使い方マニュアル](MANUAL_ja.md)へ：ツールバー、表示、TEXT パネル、CHAT、Agent detect、検閲ブラシ、Codex の効果音、設定。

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

## ソースからビルド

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
