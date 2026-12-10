# 使い方マニュアル

[English](../MANUAL.md) | [한국어](MANUAL_ko.md) | [简体中文](MANUAL_zh-CN.md) | 日本語

## 1. 翻訳
- 右上の **PROCESS** ボタンを押します。  
![PROCESS ボタン](../manual/설명1.png)

- 既定では現在のページが選択されています。
- **Text** は通常のセリフ（吹き出し、ナレーション、キャプション）、**Sound effects** は効果音を指します。
- 効果音も翻訳したい場合は **Sound effects** にチェックを入れてください。
![Process ウィンドウ](../manual/설명2.png)

## 2. API キー
- 初めて翻訳するときは API キーが必要です。Gemini をおすすめします。
- 画面に表示されるアドレスを開き、キーを発行して貼り付けてください。
- Claude Code・Codex のサブスクリプションがあれば、設定 → 翻訳モデル → 方式 で選べます。キーは不要です。

![API キー](../manual/설명3.png)
- 翻訳の品質は flash のほうが高いですが、遅く、失敗することもあります。品質を重視するなら flash、そうでなければ flash lite をおすすめします。
- flash には **API 呼び出し回数の制限** があるため、使う場合は複数ページをまとめて翻訳してください。

## 3. 結果

- 翻訳が終わると、右側にそのページのセリフが表示され、訳文の修正やフォントの変更ができます。
- 右上の **EXPORT** を押すと書き出せます。
- Original = 原画、Erased = 文字を消した画像、Translated = 翻訳後の完成画像です。
![結果](../manual/image-7.png)

## 4. ツールバー
- 絵の左上：選択 · 手のひら · 範囲を追加 · ごみ箱 · リンク · 消しブラシ · 検閲ブラシ · ページのリセット · 隠す

![ツール](../manual/tools.webp)

- 範囲を追加：検出されなかった文字を四角で囲んで PROCESS → 新しいボックスだけ翻訳
![範囲を追加](../manual/add_area.webp)

- ボックスの移動：Original・Erased 表示でボックスをクリックしてドラッグ、ハンドルで大きさ
![ボックスの移動](../manual/move_box.webp)

- リンク：離れた 2 つのボックスを 1 つの言葉として読む
- 例: 「ド」（間にキャラクター）「ン」。つながないと 1 文字ずつ翻訳され、不自然になります。
![つないだボックス](<../manual/스크린샷 2026-11-23 205408.png>)

- 消しブラシ：塗った所を消す（LaMa / FLUX）
![消しブラシ](../manual/brush.webp)

## 5. 表示
- 右下の % ボタン → − / +
- Ctrl + ホイール = 拡大・縮小、Ctrl + 0 = 画面に合わせる、手のひら = ドラッグで移動

![拡大](../manual/zoom.webp)

## 6. TEXT パネル
- Unmove · Direction（横書き / 縦書き）· Erase（消し直す）· Render（描き直す）· Delete（原画に戻す）
![ボタン](../manual/text_buttons.webp)

- 歯車：Erase = LaMa / FLUX、Render = フォント / Codex
![歯車](../manual/gears.webp)

## 7. CHAT（Claude Code・Codex）
- TEXT の横の CHAT タブに言葉で頼む：翻訳チェック · 検出漏れ探し · 消え残りの消し直し
- この PC でログインした Claude Code・Codex を使う（サブスクリプション、API キー不要）

![CHAT](../manual/chat.webp)

- 歯車：誰が（Claude Code / Codex）· モデル · 思考レベル
![CHAT の歯車](../manual/chat_gear.webp)

## 8. Agent detect
- 訳文のないボックス（新しく描いたものなど）を選ぶ → Agent detect が原文と訳文を埋める
- そのあと PROCESS か Render で描く

![Agent detect](../manual/agent_detect.webp)

## 9. 検閲ブラシ
- 塗った所は Claude Code・Codex に送るとき灰色で隠す（書き出した画像にはない）
- Hide / Unhide / Clear

![検閲ブラシ](../manual/censor.webp)

## 10. Codex で効果音を描く
- 設定 → モデル → 効果音の描画 → Codex：原文の雰囲気のまま効果音を描く
- 画像モデル Flare（速い）/ Sunburst（最高）、Quality

![Codex の設定](../manual/codex_settings.webp)

- TEXT パネルの Render の歯車 → Codex：選んだ効果音をまとめて描き直す
![Codex Render](../manual/codex_render.webp)

## 11. 設定
- 右下の **SETTINGS** を押すと、言語とモデルを変更できます。
- 効果音のフォントは モデル → 効果音の描画 で、大きい文字・小さい文字ごとに選びます。

![設定: 言語](../manual/settings_language.webp)

- OCR は文字を読み取るモデルで、既定は HAYAI です。長文の場合は PaddleOCR への変更をおすすめします。
![設定: モデル](../manual/settings_models.webp)

- **しきい値**（モデルタブ）= 検出器がどれくらい確かなときにボックスとして残すかを決める値です。既定: テキスト 0.25 · 効果音 0.4（0.1 〜 0.95）。
- 下げる → より多く見つけますが、文字でないものも拾います。上げる → 誤ったボックスは減りますが、見逃しが増えます。
- 効果音を見逃すとき → 効果音の値を下げます（例: 0.3）。飾りが効果音として消されるとき → 上げます（例: 0.5）。
- 次の **PROCESS** から適用されます。処理済みのページはボックスがそのままなので、**ページのリセット** を押してからもう一度 PROCESS します。
![設定: しきい値](../manual/settings_thresholds.webp)

## 12. その他
- 矢印キーでページをめくれます。**F** を押すと全画面表示になります。
- **REPEAT** はページを自動でめくる機能です。間隔を調整でき、最後まで行くと最初に戻ります。
- 右上の **?** = 機能ごとの説明 · ショートカット
![REPEAT](../manual/image-10.png)
