import { useEffect, useState } from "react";
import { SHORTCUTS, keyOf, showKey } from "./shortcuts";

//설명창 (11-30): 화면을 어둡게 하고 가운데에 밝은 창을 띄운다. 그림 위, 핵심 설명 아래. 여러 쪽이면 넘겨 본다. ✕ 로 닫는다
//start = 프로젝트에 처음 들어옴, key = API 키가 필요해 설정 창이 뜸, add = 도구를 처음 고름 (도구 줄), canvas = 번역된 화면이 처음 보임, text = TEXT 칸 (canvas 다음), settings = SETTINGS 를 처음 누름. view · censor · chat · agent · codex (12-03) 는 ? 버튼에서만 연다
export type GuideId = "start" | "key" | "add" | "view" | "censor" | "canvas" | "text" | "chat" | "agent" | "codex" | "settings";
import type { UiLang } from "./i18n";
//쪽마다 그림 하나 + 언어별 글 [제목, 핵심 설명 줄...]. 그림에는 글자를 넣지 않아 언어와 상관없이 쓴다
type Page = { img: string } & Record<UiLang, string[]>;
const IMG = `${import.meta.env.BASE_URL}guide/`;

export const GUIDES: Record<GuideId, { name: Record<UiLang, string>; pages: Page[] }> = {
  start: {
    name: { en: "Getting started (PROCESS)", ko: "시작하기 (PROCESS)", zh: "开始使用（PROCESS）", ja: "はじめに（PROCESS）" },
    pages: [
      {
        img: "start1.webp",
        en: ["Press PROCESS to translate", "Click the orange PROCESS button at the top right, choose the pages and press Start.", "It finds the text, reads it, translates it, erases the original and writes the translation in one go.", "Send GPT sends the chosen pages whole to GPT (Codex) and shows the translated picture it returns."],
        ko: ["PROCESS 를 누르면 번역이 시작됩니다", "오른쪽 위 주황색 PROCESS 버튼을 누르고, 쪽을 고른 뒤 Start 를 누르세요.", "글자 찾기 → 읽기 → 번역 → 지우기 → 번역문 쓰기를 한 번에 합니다.", "Send GPT 는 고른 쪽을 통째로 GPT(Codex)에 보내 번역된 그림을 받습니다."],
        zh: ["点击 PROCESS 开始翻译", "点击右上角橙色的 PROCESS 按钮，选择页面后点击 Start。", "一次完成：查找文字 → 识别 → 翻译 → 去字 → 写入译文。", "Send GPT 会把所选页面整页发送给 GPT（Codex），并显示返回的翻译图片。"],
        ja: ["PROCESS を押すと翻訳が始まります", "右上のオレンジ色の PROCESS ボタンを押し、ページを選んで Start を押します。", "文字の検出 → 読み取り → 翻訳 → 文字消し → 訳文の書き込みを一度に行います。", "Send GPT は選んだページを丸ごと GPT（Codex）に送り、翻訳された画像を受け取ります。"],
      },
      {
        img: "start2.webp",
        en: ["Pick a page, switch the view", "Pick a page in PAGES on the left. Hold Ctrl or Shift to pick several.", "Original · Erased · Translated at the top switch between the source image, the image with text erased and the translated image."],
        ko: ["쪽 고르기와 화면 바꾸기", "왼쪽 PAGES 에서 쪽을 고릅니다. Ctrl·Shift 를 누른 채 누르면 여러 쪽을 고릅니다.", "위의 Original · Erased · Translated 로 원본, 글자를 지운 그림, 번역된 그림을 바꿔 봅니다."],
        zh: ["选择页面，切换视图", "在左侧 PAGES 中选择页面。按住 Ctrl 或 Shift 可多选。", "上方的 Original · Erased · Translated 可在原图、去字后的图和翻译后的图之间切换。"],
        ja: ["ページの選択と表示の切り替え", "左の PAGES でページを選びます。Ctrl や Shift を押しながらクリックすると複数選べます。", "上の Original · Erased · Translated で、原画・文字を消した画像・翻訳後の画像を切り替えます。"],
      },
    ],
  },
  key: {
    name: { en: "API key", ko: "API 키 넣기", zh: "填写 API 密钥", ja: "API キーの入力" },
    pages: [
      {
        img: "key1.webp",
        en: ["Translation needs an API key", "In Settings → Models, paste your key into the API key field and press OK.", "The link under the field opens the page where you get a key.", "Provider chooses which service translates (Gemini, ChatGPT, Claude and others)."],
        ko: ["번역에는 API 키가 필요합니다", "설정 → 모델의 API 키 칸에 키를 붙여 넣고 확인을 누르세요.", "칸 아래의 링크를 누르면 키를 받는 곳이 열립니다.", "제공자에서 번역에 쓸 곳(Gemini · ChatGPT · Claude 등)을 고릅니다."],
        zh: ["翻译需要 API 密钥", "在 设置 → 模型 中，把密钥粘贴到 API 密钥 一栏，然后点击确定。", "输入框下方的链接可以打开获取密钥的页面。", "在 服务商 中选择用于翻译的服务（Gemini、ChatGPT、Claude 等）。"],
        ja: ["翻訳には API キーが必要です", "設定 → モデル の API キー欄にキーを貼り付けて OK を押します。", "欄の下のリンクから、キーを取得するページを開けます。", "プロバイダーで翻訳に使うサービス（Gemini・ChatGPT・Claude など）を選びます。"],
      },
    ],
  },
  add: {
    name: { en: "The tool bar", ko: "도구 줄", zh: "工具栏", ja: "ツールバー" },
    pages: [
      {
        img: "add1.webp",
        en: ["The tool bar", "The tools are in the column at the top left of the picture: Select · Hand · Add area · Trash · Link · Erase brush · Censor brush.", "Below them, the round arrow resets this page and ‹ hides the bar.", "Hover over a tool to see its name."],
        ko: ["도구 줄", "그림 왼쪽 위의 세로 줄에 도구가 있습니다: 고르기 · 손바닥 · 영역 추가 · 휴지통 · 잇기 · 지우기 붓 · 검열 붓.", "그 아래의 둥근 화살표는 이 쪽을 초기화하고, ‹ 는 도구 줄을 숨깁니다.", "도구 위에 마우스를 올리면 이름이 보입니다."],
        zh: ["工具栏", "工具在图片左上方的竖排中：选择 · 抓手 · 添加区域 · 垃圾桶 · 连接 · 擦除画笔 · 遮挡画笔。", "下方的圆形箭头会重置本页，‹ 可隐藏工具栏。", "把鼠标移到工具上可以看到名称。"],
        ja: ["ツールバー", "ツールは絵の左上の縦の列にあります：選択 · 手のひら · 範囲を追加 · ごみ箱 · リンク · 消しブラシ · 検閲ブラシ。", "その下の丸い矢印はこのページをリセットし、‹ はツールバーを隠します。", "ツールにマウスを重ねると名前が表示されます。"],
      },
      {
        img: "add2.webp",
        en: ["Add an area (missed text)", "Pick the dashed-square tool and drag a rectangle around the text or sound effect the app missed.", "Then press PROCESS again. Only the new boxes are read, translated and drawn.", "Or select the new box and press Agent detect to let Claude Code or Codex read it (see Agent detect)."],
        ko: ["영역 추가 (못 찾은 글자)", "점선 네모 도구를 고르고, 앱이 놓친 대사나 효과음 둘레를 끌어서 네모를 그립니다.", "그런 다음 PROCESS 를 다시 누르세요. 새로 그린 상자만 읽고 번역하고 그립니다.", "또는 새 상자를 고르고 Agent detect 를 누르면 Claude Code 나 Codex 가 읽어 줍니다(Agent detect 설명 참고)."],
        zh: ["添加区域（漏掉的文字）", "选择虚线方框工具，在应用漏掉的对白或拟声词周围拖出一个矩形。", "然后再次点击 PROCESS，只会识别、翻译并绘制新添加的文本框。", "也可以选中新文本框并点击 Agent detect，让 Claude Code 或 Codex 来识别（见 Agent detect 说明）。"],
        ja: ["範囲を追加（検出漏れ）", "点線の四角のツールを選び、検出されなかったセリフや効果音のまわりをドラッグして四角で囲みます。", "そのあと、もう一度 PROCESS を押します。新しいボックスだけが読み取られ、翻訳され、描かれます。", "または新しいボックスを選んで Agent detect を押すと、Claude Code か Codex が読み取ります（Agent detect の説明を参照）。"],
      },
      {
        img: "add7.webp",
        en: ["Pick, move and resize a box", "With the Select tool, click a box on the picture in the Original or Erased view. Ctrl+click adds or removes boxes.", "With one box picked, an orange box with 8 handles appears. Drag inside it to move it, drag a handle to make it bigger or smaller.", "The source text, translation and mask stay the same."],
        ko: ["상자 고르기 · 옮기기 · 크기 바꾸기", "고르기 도구로 Original 이나 Erased 보기에서 그림 위의 상자를 누릅니다. Ctrl+클릭으로 넣거나 뺍니다.", "하나만 고르면 손잡이 8개가 달린 주황 상자가 생깁니다. 안쪽을 끌면 옮기고, 손잡이를 끌면 키우거나 줄입니다.", "원문 · 번역문 · 마스크는 그대로입니다."],
        zh: ["选择、移动和调整文本框", "使用选择工具，在 Original 或 Erased 视图中点击图片上的文本框。Ctrl+点击可添加或取消。", "只选中一个时，会出现带 8 个控制点的橙色框。拖动框内可移动，拖动控制点可放大或缩小。", "原文、译文和遮罩保持不变。"],
        ja: ["ボックスの選択・移動・サイズ変更", "選択ツールで、Original か Erased 表示の絵の上のボックスをクリックします。Ctrl+クリックで追加・解除します。", "1 つだけ選ぶと、8 つのハンドルが付いたオレンジの枠が出ます。中をドラッグすると移動し、ハンドルをドラッグすると大きさが変わります。", "原文・訳文・マスクはそのままです。"],
      },
      {
        img: "add3.webp",
        en: ["Remove boxes, reset the page", "Trash: click a box to remove it. If the spot was already erased, it goes back to the original picture.", "The round arrow under the tools resets this page to the original image: every box and the erased picture are thrown away."],
        ko: ["상자 빼기 · 쪽 초기화", "휴지통: 상자를 누르면 그 상자를 뺍니다. 이미 지운 자리는 원본 그림으로 돌아옵니다.", "도구 아래의 둥근 화살표는 이 쪽을 원본 이미지로 초기화합니다. 상자 전부와 지운 그림을 버립니다."],
        zh: ["删除文本框、重置本页", "垃圾桶：点击文本框即可删除。已去字的位置会恢复为原图。", "工具下方的圆形箭头会把本页重置为原图：所有文本框和去字后的图都会被丢弃。"],
        ja: ["ボックスの削除・ページのリセット", "ごみ箱: ボックスをクリックすると削除します。すでに消した場所は元の絵に戻ります。", "ツールの下の丸い矢印は、このページを元の画像に戻します。すべてのボックスと消した絵が捨てられます。"],
      },
      {
        img: "add4.webp",
        en: ["Link areas", "Use the link tool when one word is split into separate boxes, for example by a character drawn in between.", "Drag from the dot of one box to the dot of the next. They are then read and translated as one word.", "Right-click a dot to unlink it."],
        ko: ["영역 잇기", "한 단어가 떨어진 상자로 나뉘었을 때(예: 글자 사이에 캐릭터가 그려진 경우) 잇기 도구를 씁니다.", "한 상자의 점에서 다음 상자의 점으로 끌어 놓습니다. 그러면 한 단어로 읽고 번역합니다.", "점을 오른쪽 클릭하면 이은 것이 풀립니다."],
        zh: ["连接区域", "当一个词被分成几个文本框时（例如中间画着角色），使用连接工具。", "从一个文本框的圆点拖到下一个文本框的圆点，它们就会作为一个词来识别和翻译。", "右键点击圆点可取消连接。"],
        ja: ["範囲をつなぐ", "1 つの言葉が離れたボックスに分かれているとき（間にキャラクターが描かれている場合など）は、リンクツールを使います。", "あるボックスの点から次のボックスの点までドラッグします。すると 1 つの言葉として読み取られ、翻訳されます。", "点を右クリックするとリンクが外れます。"],
      },
      {
        img: "add5.webp",
        en: ["Erase brush", "Paint over anything to erase it from the picture.", "The slider sets the brush size.", "The menu next to it picks the model that erases: LaMa (fast) or FLUX (slower, cleaner)."],
        ko: ["지우기 붓", "지우고 싶은 곳을 칠하면 그림에서 지워집니다.", "막대로 붓 크기를 정합니다.", "옆의 메뉴에서 지울 모델을 고릅니다: LaMa(빠름) 또는 FLUX(느리지만 더 깨끗함)."],
        zh: ["擦除画笔", "在想去掉的地方涂抹，即可从画面中擦除。", "滑块用于调整画笔大小。", "旁边的菜单选择擦除用的模型：LaMa（快）或 FLUX（较慢但更干净）。"],
        ja: ["消しブラシ", "消したい部分をなぞると、画像から消えます。", "スライダーでブラシの大きさを変えます。", "横のメニューで消すモデルを選びます：LaMa（速い）か FLUX（遅いがきれい）。"],
      },
      {
        img: "add6.webp",
        en: ["Hide the tool bar", "‹ at the bottom of the bar hides it so it does not cover the picture.", "› at the top left of the picture brings it back."],
        ko: ["도구 줄 숨기기", "줄 맨 아래의 ‹ 를 누르면 그림을 가리지 않게 도구 줄이 숨겨집니다.", "그림 왼쪽 위의 › 를 누르면 다시 나옵니다."],
        zh: ["隐藏工具栏", "点击工具栏底部的 ‹ 可隐藏工具栏，不再遮挡图片。", "点击图片左上方的 › 可重新显示。"],
        ja: ["ツールバーを隠す", "列のいちばん下の ‹ を押すと、絵を隠さないようにツールバーが隠れます。", "絵の左上の › を押すと元に戻ります。"],
      },
    ],
  },
  view: {
    name: { en: "Zoom and move the view", ko: "화면 확대 · 이동", zh: "缩放与移动画面", ja: "表示の拡大・移動" },
    pages: [
      {
        img: "view1.webp",
        en: ["Zoom", "The button at the bottom right of the picture shows the zoom (%). Press it for − and +, 10% a step.", "Ctrl + mouse wheel zooms in and out around the mouse. Ctrl + 0 fits the page to the screen.", "↔ fit and ↕ fit at the top fit the width or the height of the page."],
        ko: ["확대 · 축소", "그림 칸 오른쪽 아래의 버튼에 지금 배율(%)이 적혀 있습니다. 누르면 − 와 + 가 나오고 10% 씩 바뀝니다.", "Ctrl + 마우스 휠로 마우스 자리를 기준으로 확대 · 축소합니다. Ctrl + 0 은 화면에 맞춥니다.", "위쪽의 ↔ fit · ↕ fit 은 쪽의 폭 · 높이에 맞춥니다."],
        zh: ["缩放", "图片区域右下角的按钮显示当前缩放比例（%）。点击后出现 − 和 +，每次 10%。", "Ctrl + 鼠标滚轮以鼠标位置为中心缩放。Ctrl + 0 适应屏幕。", "上方的 ↔ fit 和 ↕ fit 按页面宽度或高度适应。"],
        ja: ["拡大・縮小", "絵の右下のボタンに今の倍率（%）が出ています。押すと − と + が出て、10% ずつ変わります。", "Ctrl + マウスホイールで、マウスの位置を中心に拡大・縮小します。Ctrl + 0 で画面に合わせます。", "上の ↔ fit・↕ fit はページの幅・高さに合わせます。"],
      },
      {
        img: "view2.webp",
        en: ["Move around", "Pick the Hand tool and drag the picture to move it.", "The mouse wheel without Ctrl scrolls the page. Over a selected text it changes the text size instead."],
        ko: ["옮겨 보기", "손바닥 도구를 고르고 그림을 끌면 화면이 움직입니다.", "Ctrl 없이 마우스 휠을 굴리면 스크롤됩니다. 고른 글자 위에서는 대신 글자 크기가 바뀝니다."],
        zh: ["移动画面", "选择抓手工具并拖动图片即可移动画面。", "不按 Ctrl 滚动鼠标滚轮会滚动页面。在选中的文字上则会改变文字大小。"],
        ja: ["表示を動かす", "手のひらツールを選んで絵をドラッグすると、表示が動きます。", "Ctrl なしでホイールを回すとスクロールします。選んだ文字の上では文字のサイズが変わります。"],
      },
    ],
  },
  censor: {
    name: { en: "Censor brush", ko: "검열 붓", zh: "遮挡画笔", ja: "検閲ブラシ" },
    pages: [
      {
        img: "censor1.webp",
        en: ["Hide parts from Claude Code and Codex", "Pick the censor brush (the crossed-out eye) and paint over the parts that must not be sent.", "When the app sends a picture to Claude Code or Codex (CHAT, Agent detect, Codex drawing), those parts are painted gray. In the picture that comes back, the original is put back there.", "The dark cover is only shown in the app. It is not in the exported images. LaMa and FLUX don't use it."],
        ko: ["Claude Code · Codex 에 안 보낼 곳 가리기", "검열 붓(눈에 줄 그은 아이콘)을 고르고 보내면 안 되는 곳을 칠합니다.", "앱이 Claude Code 나 Codex 에 그림을 보낼 때(CHAT · Agent detect · Codex 그리기) 그 자리를 회색으로 칠해 보냅니다. 받은 그림의 그 자리에는 원본을 다시 붙입니다.", "검은 덮개는 앱 화면에서만 보이고 내보낸 그림에는 없습니다. LaMa · FLUX 는 가리지 않습니다."],
        zh: ["对 Claude Code 和 Codex 隐藏部分画面", "选择遮挡画笔（划掉的眼睛图标），涂抹不能发送的部分。", "应用把图片发送给 Claude Code 或 Codex 时（CHAT、Agent detect、Codex 绘制），这些部分会被涂成灰色。收到的图片中，这些位置会贴回原图。", "深色遮罩只在应用中显示，不会出现在导出的图片中。LaMa 和 FLUX 不使用遮挡。"],
        ja: ["Claude Code・Codex に送らない部分を隠す", "検閲ブラシ（線を引いた目のアイコン）を選び、送ってはいけない部分を塗ります。", "アプリが Claude Code や Codex に絵を送るとき（CHAT・Agent detect・Codex の描画）、その部分を灰色に塗って送ります。返ってきた絵のその部分には元の絵を貼り戻します。", "黒い覆いはアプリの画面だけに表示され、書き出した画像には入りません。LaMa・FLUX では隠しません。"],
      },
      {
        img: "censor2.webp",
        en: ["Size, Hide / Unhide, Clear", "The slider sets the brush size.", "Hide paints the cover. Unhide removes the cover where you paint.", "Clear removes all cover on this page.", "Text under the cover is not erased by Codex. It stays as in the original."],
        ko: ["크기 · Hide / Unhide · Clear", "막대로 붓 크기를 정합니다.", "Hide 는 가리고, Unhide 는 칠한 곳의 가림을 걷어 냅니다.", "Clear 는 이 쪽의 가린 곳을 모두 걷어 냅니다.", "가린 곳 위의 글자는 Codex 가 지우지 않고 원본 그대로 남습니다."],
        zh: ["大小、Hide / Unhide、Clear", "滑块用于调整画笔大小。", "Hide 涂上遮挡，Unhide 去掉涂抹处的遮挡。", "Clear 去掉本页所有遮挡。", "遮挡下的文字不会被 Codex 擦除，保持原样。"],
        ja: ["サイズ・Hide / Unhide・Clear", "スライダーでブラシの大きさを変えます。", "Hide で覆い、Unhide で塗った部分の覆いを外します。", "Clear はこのページの覆いをすべて外します。", "覆った部分の文字は Codex では消されず、元のまま残ります。"],
      },
    ],
  },
  canvas: {
    name: { en: "Working with translated text", ko: "번역된 글자 다루기", zh: "调整译文", ja: "訳文の調整" },
    pages: [
      {
        img: "canvas1.webp",
        en: ["Click a text to select it", "A blue dashed box with handles appears around the text.", "Hold Ctrl and click to select several."],
        ko: ["글자를 눌러 고릅니다", "번역된 글자를 누르면 파란 점선 테두리와 손잡이가 생깁니다.", "Ctrl 을 누른 채 누르면 여러 개를 고릅니다."],
        zh: ["点击文字即可选中", "文字周围会出现带控制点的蓝色虚线框。", "按住 Ctrl 点击可多选。"],
        ja: ["文字をクリックして選択", "文字のまわりに、ハンドル付きの青い点線の枠が表示されます。", "Ctrl を押しながらクリックすると複数選べます。"],
      },
      {
        img: "canvas2.webp",
        en: ["Drag to move", "Press on a text and drag it to a new place.", "Unmove in the TEXT panel puts it back."],
        ko: ["끌어서 옮깁니다", "글자를 누른 채 끌면 자리가 바뀝니다.", "TEXT 칸의 Unmove 를 누르면 원래 자리로 돌아갑니다."],
        zh: ["拖动即可移动", "按住文字拖到新的位置。", "TEXT 面板里的 Unmove 可以恢复原位。"],
        ja: ["ドラッグで移動", "文字を押したままドラッグすると位置が変わります。", "TEXT パネルの Unmove で元の位置に戻ります。"],
      },
      {
        img: "canvas3.webp",
        en: ["Scroll to resize", "Roll the mouse wheel over a selected text to make it 10% bigger or smaller."],
        ko: ["휠로 크기를 바꿉니다", "고른 글자 위에서 마우스 휠을 굴리면 글자가 10% 씩 커지거나 작아집니다."],
        zh: ["滚轮调整大小", "在选中的文字上滚动鼠标滚轮，文字会放大或缩小 10%。"],
        ja: ["ホイールでサイズ変更", "選択した文字の上でマウスホイールを回すと、文字が 10% ずつ大きく・小さくなります。"],
      },
      {
        img: "canvas4.webp",
        en: ["Handles: box size and angle", "Drag one of the 8 square handles to change the box the text is fitted into. The text keeps its size and wraps to the new box.", "Drag the round handle at the top to rotate it."],
        ko: ["손잡이로 자리 크기와 각도를 바꿉니다", "네모 손잡이 8개를 끌면 글자가 들어갈 자리의 크기가 바뀝니다. 글자 크기는 그대로이고 새 자리에 맞춰 줄이 바뀝니다.", "위의 둥근 손잡이를 끌면 자리가 돌아갑니다."],
        zh: ["控制点：文本框大小与角度", "拖动 8 个方形控制点可以改变文字所在文本框的大小。字号不变，按新文本框换行。", "拖动上方的圆形控制点可以旋转。"],
        ja: ["ハンドルで枠の大きさと角度を変更", "8 つの四角いハンドルをドラッグすると、文字を収める枠の大きさが変わります。文字の大きさはそのままで、新しい枠に合わせて改行されます。", "上の丸いハンドルをドラッグすると回転します。"],
      },
    ],
  },
  text: {
    name: { en: "The TEXT panel", ko: "TEXT 칸", zh: "TEXT 面板", ja: "TEXT パネル" },
    pages: [
      {
        img: "text1.webp",
        en: ["Selecting", "All · Text · Sound Effect select every text of that kind on the page.", "Click a row to select that text and open its settings.", "With two or more selected, the fields at the top change them all at once."],
        ko: ["고르기", "All · Text · Sound Effect 로 이 쪽의 글자를 종류별로 한 번에 고릅니다.", "목록의 줄을 누르면 그 글자를 고르고 서식 칸이 열립니다.", "두 개 이상 고르면 위쪽 칸에서 한 번에 바꿉니다."],
        zh: ["选择", "All · Text · Sound Effect 可一次选中本页该类型的全部文字。", "点击列表中的一行可选中该文字并展开设置。", "选中两个以上时，可用上方的选项一次修改。"],
        ja: ["選択", "All · Text · Sound Effect で、このページの文字を種類ごとにまとめて選べます。", "一覧の行をクリックすると、その文字が選択され設定が開きます。", "2 つ以上選ぶと、上の欄でまとめて変更できます。"],
      },
      {
        img: "text2.webp",
        en: ["Translation and colors", "Edit the Translation box and the image updates right away.", "Text color sets the color of the letters. Outline sets the outline."],
        ko: ["번역문과 색", "Translation 칸을 고치면 그림에 바로 반영됩니다.", "Text color 는 글자색, Outline 은 테두리입니다."],
        zh: ["译文与颜色", "修改 Translation 输入框，画面会立即更新。", "Text color 设置文字颜色，Outline 设置描边。"],
        ja: ["訳文と色", "Translation 欄を編集すると、すぐに画像に反映されます。", "Text color は文字の色、Outline は縁取りです。"],
      },
      {
        img: "text2b.webp",
        en: ["Outline color and thickness", "Click Outline to pick the outline color.", "Thickness is in px. 0 means no outline."],
        ko: ["테두리 색과 두께", "Outline 을 누르면 테두리 색을 고릅니다.", "Thickness 는 두께(px)입니다. 0 은 테두리 없음입니다."],
        zh: ["描边颜色与粗细", "点击 Outline 选择描边颜色。", "Thickness 为粗细（px）。0 表示无描边。"],
        ja: ["縁取りの色と太さ", "Outline をクリックして縁取りの色を選びます。", "Thickness は太さ（px）です。0 は縁取りなしです。"],
      },
      {
        img: "text3.webp",
        en: ["Font and Size px", "Font picks a typeface for this text only.", "Type a number in Size px to fix the size. Leave it empty to fit the box automatically."],
        ko: ["Font · Size px", "Font 에서 이 글자만 쓸 글씨체를 고릅니다.", "Size px 에 숫자를 넣으면 그 크기로 고정됩니다. 비우면 자리에 맞춰 자동으로 정합니다."],
        zh: ["Font 与 Size px", "Font 只为这段文字选择字体。", "在 Size px 中输入数字可固定字号。留空则自动适应文本框。"],
        ja: ["Font と Size px", "Font でこの文字だけのフォントを選びます。", "Size px に数値を入れるとその大きさに固定されます。空欄にすると枠に合わせて自動で決まります。"],
      },
      {
        img: "text4.webp",
        en: ["By letter", "Press By letter and pick one letter.", "Color, outline, font and size then apply to that letter only. Press it again to go back to the whole text."],
        ko: ["By letter", "By letter 를 누르고 글자 하나를 고릅니다.", "그러면 색·테두리·글씨체·크기가 그 글자에만 들어갑니다. 다시 누르면 전체로 돌아갑니다."],
        zh: ["By letter（逐字）", "点击 By letter 并选择一个字。", "之后颜色、描边、字体和字号只作用于这个字。再点一次回到整段文字。"],
        ja: ["By letter（1 文字ずつ）", "By letter を押して 1 文字を選びます。", "色・縁取り・フォント・サイズがその文字だけに適用されます。もう一度押すと全体に戻ります。"],
      },
      {
        img: "text5.webp",
        en: ["The buttons", "Unmove puts back the position, box size and angle. It appears after you move the text or use its handles.", "Direction switches between horizontal and vertical writing.", "Erase erases this spot again. Render draws the translation again.", "Delete removes the box and puts the original picture back."],
        ko: ["버튼들", "Unmove 는 옮긴 자리 · 자리 크기 · 각도를 되돌립니다. 글자를 옮기거나 손잡이를 쓰면 나타납니다.", "Direction 은 가로쓰기와 세로쓰기를 바꿉니다.", "Erase 는 그 자리를 다시 지우고, Render 는 번역문을 다시 그립니다.", "Delete 는 상자를 빼고 그 자리를 원본 그림으로 되돌립니다."],
        zh: ["按钮", "Unmove 恢复位置、文本框大小和角度。移动文字或使用控制点后才会出现。", "Direction 在横排和竖排之间切换。", "Erase 重新去字，Render 重新绘制译文。", "Delete 移除文本框并恢复原图。"],
        ja: ["ボタン", "Unmove は位置・枠の大きさ・角度を元に戻します。文字を動かしたりハンドルを使うと表示されます。", "Direction は横書きと縦書きを切り替えます。", "Erase はその場所を消し直し、Render は訳文を描き直します。", "Delete は枠を外して原画に戻します。"],
      },
      {
        img: "text7.webp",
        en: ["Erase and Render gears", "The gear next to Erase picks the model: LaMa (fast) or FLUX.3 Klein (slower, cleaner).", "The gear next to Render picks how it draws: Font (the font from Settings) or Codex for sound effects (see Codex drawing).", "With several texts selected, the Erase and Render at the top do them all at once."],
        ko: ["Erase · Render 톱니바퀴", "Erase 옆 톱니바퀴로 지울 모델을 고릅니다: LaMa(빠름) 또는 FLUX.3 Klein(느리지만 더 깨끗함).", "Render 옆 톱니바퀴로 그리는 방법을 고릅니다: Font(설정의 글씨체) 또는 효과음은 Codex(Codex 그리기 설명 참고).", "여러 개를 고르면 위쪽의 Erase · Render 가 한 번에 합니다."],
        zh: ["Erase 与 Render 的齿轮", "Erase 旁的齿轮选择擦除模型：LaMa（快）或 FLUX.3 Klein（较慢但更干净）。", "Render 旁的齿轮选择绘制方式：Font（设置中的字体），拟声词也可选 Codex（见 Codex 绘制说明）。", "选中多个时，上方的 Erase 和 Render 会一次处理全部。"],
        ja: ["Erase・Render の歯車", "Erase の横の歯車で消すモデルを選びます：LaMa（速い）か FLUX.3 Klein（遅いがきれい）。", "Render の横の歯車で描き方を選びます：Font（設定のフォント）、効果音は Codex も選べます（Codex 描画の説明を参照）。", "複数選ぶと、上の Erase・Render でまとめて処理します。"],
      },
      {
        img: "text6.webp",
        en: ["Warp (sound effects)", "Sound effects have a Warp button. It bends the text like Warp Text in Photoshop.", "Skew at the bottom slants it."],
        ko: ["Warp (효과음)", "효과음에는 Warp 버튼이 있습니다. 포토샵의 텍스트 뒤틀기처럼 글자를 휩니다.", "아래의 Skew 는 글자를 기울입니다."],
        zh: ["Warp（拟声词）", "拟声词有 Warp 按钮，可像 Photoshop 的文字变形一样弯曲文字。", "下方的 Skew 用于倾斜。"],
        ja: ["Warp（効果音）", "効果音には Warp ボタンがあります。Photoshop のワープテキストのように文字を曲げます。", "下の Skew で文字を傾けます。"],
      },
    ],
  },
  chat: {
    name: { en: "CHAT (Claude Code · Codex)", ko: "CHAT (Claude Code · Codex)", zh: "CHAT（Claude Code · Codex）", ja: "CHAT（Claude Code・Codex）" },
    pages: [
      {
        img: "chat1.webp",
        en: ["Ask Claude Code or Codex", "Open the CHAT tab next to TEXT and type what you want, for example \"Check the translations on this page\".", "It can fix wrong translations and misread source text, add boxes for missed text, and erase spots again that were not erased well.", "It knows the page you are on and the texts you selected.", "It uses the Claude Code or Codex program installed and logged in on this PC (your subscription). No API key is needed."],
        ko: ["Claude Code · Codex 에 시키기", "TEXT 옆의 CHAT 탭을 열고 할 일을 적습니다. 예: \"이 쪽 번역 검수해 줘\".", "잘못된 번역문과 잘못 읽은 원문을 고치고, 못 찾은 글자에 상자를 넣고, 잘 안 지워진 곳을 다시 지웁니다.", "지금 보는 쪽과 고른 글자를 같이 알려 줍니다.", "이 PC 에 깔려 로그인된 Claude Code · Codex 프로그램(구독)을 씁니다. API 키는 필요 없습니다."],
        zh: ["让 Claude Code 或 Codex 帮忙", "打开 TEXT 旁边的 CHAT 标签，输入要做的事，例如“检查本页的翻译”。", "它可以修正错误的译文和识别错误的原文，为漏掉的文字添加文本框，并重新擦除没擦干净的地方。", "它会知道你正在看的页面和选中的文字。", "使用本机已安装并登录的 Claude Code 或 Codex 程序（你的订阅），不需要 API 密钥。"],
        ja: ["Claude Code・Codex に頼む", "TEXT の横の CHAT タブを開き、やってほしいことを書きます。例：「このページの翻訳をチェックして」。", "間違った訳文や読み間違えた原文を直し、検出漏れの文字にボックスを追加し、うまく消えていない所を消し直します。", "今見ているページと選んだ文字も一緒に伝わります。", "この PC にインストールしてログインした Claude Code・Codex のプログラム（サブスクリプション）を使います。API キーは不要です。"],
      },
      {
        img: "chat2.webp",
        en: ["Who answers", "The gear picks Claude Code or Codex, the model and how hard it thinks.", "Changing who answers starts a new chat."],
        ko: ["누가 답할지", "톱니바퀴에서 Claude Code / Codex, 모델, 생각 수준을 고릅니다.", "상대를 바꾸면 새 대화로 시작합니다."],
        zh: ["由谁回答", "齿轮中选择 Claude Code 或 Codex、模型和思考强度。", "更换对象会开始新的对话。"],
        ja: ["誰が答えるか", "歯車で Claude Code / Codex、モデル、思考レベルを選びます。", "相手を変えると新しいチャットになります。"],
      },
      {
        img: "chat3.webp",
        en: ["While it works", "What it is doing is shown in the chat and in the status bar at the bottom (Reading page 1..., Erasing page 1...).", "The page updates each time it changes something. Stop ends it.", "Don't edit the page by hand while it works: those edits are lost when the page reloads."],
        ko: ["일하는 동안", "하는 일이 CHAT 과 아래 상태 줄에 보입니다(Reading page 1..., Erasing page 1...).", "무언가 바꿀 때마다 그림이 새로 고쳐집니다. Stop 을 누르면 멈춥니다.", "일하는 동안 손으로 고치지 마세요. 쪽을 다시 불러올 때 사라집니다."],
        zh: ["工作期间", "正在做的事会显示在 CHAT 和底部状态栏中（Reading page 1...、Erasing page 1...）。", "每次修改后画面都会更新。点击 Stop 可停止。", "工作期间请不要手动修改，页面重新加载时这些修改会丢失。"],
        ja: ["作業中", "している作業が CHAT と下のステータスバーに表示されます（Reading page 1...、Erasing page 1...）。", "何かを変えるたびに絵が更新されます。Stop で止まります。", "作業中は手で編集しないでください。ページを読み直すときに消えます。"],
      },
      {
        img: "chat4.webp",
        en: ["The answer", "When it is done, its answer appears in the chat. Type again to continue the same chat.", "New chat starts over."],
        ko: ["답", "끝나면 답이 CHAT 에 나옵니다. 이어서 적으면 같은 대화를 이어 갑니다.", "New chat 은 새 대화로 시작합니다."],
        zh: ["回答", "完成后回答会显示在 CHAT 中。继续输入即可接着同一个对话。", "New chat 开始新的对话。"],
        ja: ["答え", "終わると答えが CHAT に表示されます。続けて書くと同じチャットが続きます。", "New chat で新しいチャットを始めます。"],
      },
    ],
  },
  agent: {
    name: { en: "Agent detect", ko: "Agent detect", zh: "Agent detect", ja: "Agent detect" },
    pages: [
      {
        img: "agent1.webp",
        en: ["Let Claude Code or Codex read a box", "Select a box that has no translation, for example one you just drew. An Agent detect button appears next to it.", "The gear next to it picks who reads it (Claude Code / Codex), the model and the thinking level."],
        ko: ["Claude Code · Codex 가 상자 읽기", "번역문이 없는 상자(예: 방금 그린 상자)를 고르면 옆에 Agent detect 버튼이 생깁니다.", "옆의 톱니바퀴로 누가 읽을지(Claude Code / Codex), 모델, 생각 수준을 고릅니다."],
        zh: ["让 Claude Code 或 Codex 识别文本框", "选中没有译文的文本框（例如刚画的），旁边会出现 Agent detect 按钮。", "旁边的齿轮选择由谁识别（Claude Code / Codex）、模型和思考强度。"],
        ja: ["Claude Code・Codex にボックスを読ませる", "訳文のないボックス（いま描いたボックスなど）を選ぶと、横に Agent detect ボタンが出ます。", "横の歯車で、誰が読むか（Claude Code / Codex）、モデル、思考レベルを選びます。"],
      },
      {
        img: "agent2.webp",
        en: ["It fills in the text", "Press Agent detect. The CHAT tab opens and the picture of the box is sent with the request.", "It writes the source text and the translation into the box. It does not erase or draw."],
        ko: ["원문 · 번역문을 채웁니다", "Agent detect 를 누르면 CHAT 탭이 열리고 상자 그림이 같이 보내집니다.", "상자에 원문과 번역문을 적어 넣습니다. 지우거나 그리지는 않습니다."],
        zh: ["填写文字", "点击 Agent detect 后，CHAT 标签会打开，文本框的图片会一起发送。", "它会把原文和译文写进文本框，不会擦除或绘制。"],
        ja: ["原文・訳文を埋める", "Agent detect を押すと CHAT タブが開き、ボックスの絵が一緒に送られます。", "ボックスに原文と訳文を書き込みます。消したり描いたりはしません。"],
      },
      {
        img: "agent3.webp",
        en: ["Then draw it", "Press PROCESS or Render to erase the original and draw the translation.", "PROCESS keeps the text it wrote and does not read the box again."],
        ko: ["그다음 그리기", "PROCESS 나 Render 를 누르면 원문을 지우고 번역문을 그립니다.", "PROCESS 는 적어 넣은 글을 그대로 쓰고 상자를 다시 읽지 않습니다."],
        zh: ["然后绘制", "点击 PROCESS 或 Render，会擦除原文并绘制译文。", "PROCESS 会直接使用写入的文字，不会重新识别该文本框。"],
        ja: ["そのあと描く", "PROCESS か Render を押すと、原文を消して訳文を描きます。", "PROCESS は書き込まれた文字をそのまま使い、ボックスを読み直しません。"],
      },
    ],
  },
  codex: {
    name: { en: "Codex drawing (sound effects)", ko: "Codex 그리기 (효과음)", zh: "Codex 绘制（拟声词）", ja: "Codex 描画（効果音）" },
    pages: [
      {
        img: "codex1.webp",
        en: ["Codex draws sound effects", "Settings → Models → Sound effect rendering: choose Codex for large or small sound effects.", "Codex erases the original and draws the translation in the same style in one go. PROCESS sends all pages at once (up to 32 at a time).", "Image model: Flare (fast) or Sunburst (best). Quality: auto to max.", "Codex host model (?) only passes the request to the image model. It matters little; the default is fine."],
        ko: ["Codex 가 효과음을 그립니다", "설정 → 모델 → 효과음 그리기에서 큰 글씨나 작은 글씨를 Codex 로 고릅니다.", "Codex 가 원문을 지우고 번역문을 원문 느낌으로 한 번에 그립니다. PROCESS 는 모든 쪽을 한꺼번에 보냅니다(동시에 32개까지).", "그림 모델: Flare(빠름) 또는 Sunburst(가장 좋음). Quality: auto ~ max.", "Codex host model(?)은 요청을 그림 모델에 넘기는 모델이라 별로 중요하지 않습니다. 기본값이면 충분합니다."],
        zh: ["由 Codex 绘制拟声词", "在 设置 → 模型 → 拟声词绘制 中，为大字或小字选择 Codex。", "Codex 会一次擦除原文并以原文风格绘制译文。PROCESS 会一次发送所有页面（同时最多 32 个）。", "图像模型：Flare（快）或 Sunburst（最好）。Quality：auto 到 max。", "Codex host model（?）只负责把请求交给图像模型，影响不大，默认即可。"],
        ja: ["Codex が効果音を描く", "設定 → モデル → 効果音の描画 で、大きい文字か小さい文字に Codex を選びます。", "Codex が原文を消し、訳文を原文の雰囲気で一度に描きます。PROCESS はすべてのページを一度に送ります（同時に 32 個まで）。", "画像モデル：Flare（速い）か Sunburst（最高）。Quality：auto～max。", "Codex host model（?）は依頼を画像モデルに渡すだけなので、あまり重要ではありません。既定値で十分です。"],
      },
      {
        img: "codex2.webp",
        en: ["Draw again with Codex", "In the TEXT panel, open the gear next to Render, choose Codex, then the image model and Quality.", "Select several sound effects and press Render: they are all sent at the same time.", "It needs the Codex program logged in with a ChatGPT account. Pictures OpenAI blocks (for example sexual content) fail."],
        ko: ["Codex 로 다시 그리기", "TEXT 칸에서 Render 옆 톱니바퀴를 열고 Codex 를 고른 뒤 그림 모델과 Quality 를 고릅니다.", "효과음을 여러 개 고르고 Render 를 누르면 모두 동시에 보냅니다.", "ChatGPT 계정으로 로그인된 Codex 프로그램이 필요합니다. OpenAI 가 막는 그림(예: 성적인 그림)은 실패합니다."],
        zh: ["用 Codex 重新绘制", "在 TEXT 面板中打开 Render 旁的齿轮，选择 Codex，再选择图像模型和 Quality。", "选中多个拟声词并点击 Render，会同时全部发送。", "需要用 ChatGPT 账号登录的 Codex 程序。OpenAI 拦截的图片（例如色情内容）会失败。"],
        ja: ["Codex で描き直す", "TEXT パネルで Render の横の歯車を開き、Codex を選んでから画像モデルと Quality を選びます。", "効果音を複数選んで Render を押すと、すべて同時に送ります。", "ChatGPT アカウントでログインした Codex プログラムが必要です。OpenAI が拒否する絵（性的な内容など）は失敗します。"],
      },
    ],
  },
  settings: {
    name: { en: "Settings", ko: "설정", zh: "设置", ja: "設定" },
    pages: [
      {
        img: "settings1.webp",
        en: ["Language", "Choose the interface language, the source language and the language to translate into.", "Theme switches between the white and the black mode.", "Choose the default fonts for dialogue and sound effects."],
        ko: ["언어", "화면 언어, 원문 언어, 번역할 언어를 고릅니다.", "화면 모드로 화이트 · 블랙 모드를 바꿉니다.", "대사와 효과음의 기본 글씨체를 고릅니다."],
        zh: ["语言", "选择界面语言、原文语言和译文语言。", "主题可在白色和黑色模式之间切换。", "选择对白和拟声词的默认字体。"],
        ja: ["言語", "表示言語、原文の言語、翻訳先の言語を選びます。", "テーマで白・黒のモードを切り替えます。", "セリフと効果音の既定フォントを選びます。"],
      },
      {
        img: "settings2.webp",
        en: ["Models", "OCR model reads the text. Inpainting model erases it: LaMa or FLUX.3 Klein.", "Sound effect rendering: Font or Codex, for large and for small sound effects.", "Translation model: API (needs a key), Claude Code or Codex (the program on this PC). Pages per API call sets how many pages go in one request."],
        ko: ["모델", "OCR 모델은 글자를 읽고, 지우기 모델은 글자를 지웁니다: LaMa 또는 FLUX.3 Klein.", "효과음 그리기: 큰 글씨 · 작은 글씨마다 Font 또는 Codex.", "번역 모델: API(키 필요), Claude Code, Codex(이 PC 의 프로그램). API 1회 호출 page 는 요청 한 번에 보내는 쪽 수입니다."],
        zh: ["模型", "OCR 模型识别文字，去字模型擦除文字：LaMa 或 FLUX.3 Klein。", "拟声词绘制：大字和小字分别选择 Font 或 Codex。", "翻译模型：API（需要密钥）、Claude Code 或 Codex（本机程序）。每次 API 调用的页数决定一次请求发送多少页。"],
        ja: ["モデル", "OCR モデルが文字を読み、文字消しモデルが文字を消します：LaMa か FLUX.3 Klein。", "効果音の描画：大きい文字・小さい文字ごとに Font か Codex。", "翻訳モデル：API（キーが必要）、Claude Code、Codex（この PC のプログラム）。API 1 回の呼び出しのページ数は、1 回の依頼で送るページ数です。"],
      },
      {
        img: "settings3.webp",
        en: ["Shortcuts", "Change the key for each action: click the key, then press the new key.", "Reset puts every key back to its default."],
        ko: ["단축키", "동작마다 단축키를 바꿉니다. 키 칸을 누른 뒤 새 키를 누르세요.", "기본값을 누르면 모두 기본 키로 돌아갑니다."],
        zh: ["快捷键", "修改每个操作的按键：点击按键后按下新的按键。", "点击重置可恢复全部默认按键。"],
        ja: ["ショートカット", "操作ごとにキーを変更できます。キーの欄をクリックしてから新しいキーを押します。", "「初期値に戻す」ですべて既定のキーに戻ります。"],
      },
    ],
  },
};

const WORDS: Record<string, Record<UiLang, string>> = {
  close: { en: "Close", ko: "닫기", zh: "关闭", ja: "閉じる" },
  next: { en: "Next", ko: "다음", zh: "下一步", ja: "次へ" },
  prev: { en: "Back", ko: "이전", zh: "上一步", ja: "戻る" },
  keys: { en: "Change the keys in Settings → Shortcuts.", ko: "설정 → 단축키에서 키를 바꿀 수 있습니다.", zh: "可在 设置 → 快捷键 中修改按键。", ja: "設定 → ショートカット でキーを変更できます。" },
};

export function Guide({ id, ui, onClose }: { id: GuideId; ui: UiLang; onClose: () => void }) {
  const pages = GUIDES[id].pages;
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [id]);
  useEffect(() => {   //Esc = 닫기, ← → = 쪽 넘기기. 뒤 화면의 단축키로 새지 않게 먼저 잡는다
    const onKey = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") setI((n) => Math.min(pages.length - 1, n + 1));
      else if (e.key === "ArrowLeft") setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pages.length, onClose]);
  const p = pages[Math.min(i, pages.length - 1)], last = i >= pages.length - 1;
  const [title, ...lines] = p[ui] ?? p.en;
  return (
    <div data-guide={id} className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75">
      <div className="flex max-h-[calc(100vh-2rem)] w-[46rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border bg-background shadow-2xl">
        <div className="flex h-11 shrink-0 items-center justify-between border-b px-5">
          <h2 className="text-sm font-semibold">{GUIDES[id].name[ui]}</h2>
          <button data-guide-close className="rounded px-1.5 text-muted-foreground hover:bg-muted" onClick={onClose} title={WORDS.close[ui]}>✕</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <img src={IMG + p.img} alt="" className="block max-h-[52vh] w-full bg-muted object-contain" />
          <div className="px-6 py-4">
            <h3 className="text-base font-semibold">{title}</h3>
            <ul className="mt-2 space-y-1 text-sm leading-relaxed text-muted-foreground">
              {lines.map((line) => <li key={line}>· {line}</li>)}
            </ul>
          </div>
        </div>
        <div className="flex h-12 shrink-0 items-center justify-between border-t px-5">
          <span className="flex gap-1.5">
            {pages.map((_, n) => <button key={n} className={`h-2 w-2 rounded-full ${n === i ? "bg-primary" : "bg-muted-foreground/30"}`} onClick={() => setI(n)} title={`${n + 1} / ${pages.length}`} />)}
          </span>
          <span className="flex gap-2 text-sm">
            {i > 0 && <button className="h-8 rounded-lg border px-3 hover:bg-muted" onClick={() => setI(i - 1)}>{WORDS.prev[ui]}</button>}
            <button data-guide-next className="h-8 rounded-lg bg-primary px-4 text-primary-foreground hover:opacity-90" onClick={() => (last ? onClose() : setI(i + 1))}>{last ? WORDS.close[ui] : WORDS.next[ui]}</button>
          </span>
        </div>
      </div>
    </div>
  );
}

//단축키 표 (? 버튼 → Shortcuts, 또는 단축키). 지금 걸린 키를 종류별로 보여 준다
export function ShortcutHelp({ keys, ui, t, onClose }: { keys?: Record<string, string>; ui: UiLang; t: (s: string) => string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { e.stopImmediatePropagation(); if (e.key === "Escape" || e.key === "F1") { e.preventDefault(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  const groups = [...new Set(SHORTCUTS.map((s) => s.group))];
  return (
    <div data-shortcut-help className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75" onMouseDown={onClose}>
      <div className="w-[26rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border bg-background shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex h-11 items-center justify-between border-b px-5">
          <h2 className="text-sm font-semibold">{t("Shortcuts")}</h2>
          <button className="rounded px-1.5 text-muted-foreground hover:bg-muted" onClick={onClose} title={WORDS.close[ui]}>✕</button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-3">
          {groups.map((g) => (
            <div key={g} className="mb-3">
              <div className="mb-1 text-[11px] font-semibold tracking-wide text-muted-foreground">{t(g).toUpperCase()}</div>
              {SHORTCUTS.filter((s) => s.group === g).map((s) => (
                <div key={s.id} className="flex items-center justify-between py-1 text-sm">
                  <span>{t(s.label)}</span>
                  <kbd className="rounded-md border bg-muted px-2 py-0.5 text-xs">{showKey(keyOf(keys, s.id))}</kbd>
                </div>
              ))}
            </div>
          ))}
          <p className="text-[11px] text-muted-foreground">{WORDS.keys[ui]}</p>
        </div>
      </div>
    </div>
  );
}

//? 버튼: 설명창 다시 보기 + 단축키 표
export function HelpButton({ ui, t, onGuide, onShortcuts }: { ui: UiLang; t: (s: string) => string; onGuide: (id: GuideId) => void; onShortcuts: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <span className="relative" onMouseDown={(e) => e.stopPropagation()}>
      <button data-help type="button" className="h-8 w-8 rounded-lg border bg-background text-sm hover:bg-muted" onClick={() => setOpen(!open)} title="Help">?</button>
      {open && (
        <div data-help-menu className="absolute right-0 top-9 z-40 w-52 overflow-hidden rounded-lg border bg-popover py-1 text-sm shadow-lg">
          {(Object.keys(GUIDES) as GuideId[]).map((g) => (
            <button key={g} className="block w-full px-3 py-1.5 text-left hover:bg-muted" onClick={() => { setOpen(false); onGuide(g); }}>{GUIDES[g].name[ui]}</button>
          ))}
          <div className="my-1 border-t" />
          <button className="block w-full px-3 py-1.5 text-left hover:bg-muted" onClick={() => { setOpen(false); onShortcuts(); }}>{t("Shortcuts")}</button>
        </div>
      )}
    </span>
  );
}
