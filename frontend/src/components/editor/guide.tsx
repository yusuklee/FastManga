import { useEffect, useState } from "react";
import { SHORTCUTS, keyOf, showKey } from "./shortcuts";

//설명창 (11-30): 화면을 어둡게 하고 가운데에 밝은 창을 띄운다. 그림 위, 핵심 설명 아래. 여러 쪽이면 넘겨 본다. ✕ 로 닫는다
//start = 프로젝트에 처음 들어옴, key = API 키가 필요해 설정 창이 뜸, add = ＋ 버튼을 처음 누름, canvas = 번역된 화면이 처음 보임, text = TEXT 칸 (canvas 다음), settings = SETTINGS 를 처음 누름
export type GuideId = "start" | "key" | "add" | "canvas" | "text" | "settings";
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
        en: ["Press PROCESS to translate", "Click the orange PROCESS button at the top right, choose the pages and press Start.", "It finds the text, reads it, translates it, erases the original and writes the translation in one go.", "PROCESS ALL starts with every page selected."],
        ko: ["PROCESS 를 누르면 번역이 시작됩니다", "오른쪽 위 주황색 PROCESS 버튼을 누르고, 쪽을 고른 뒤 Start 를 누르세요.", "글자 찾기 → 읽기 → 번역 → 지우기 → 번역문 쓰기를 한 번에 합니다.", "PROCESS ALL 은 모든 쪽을 고른 채로 시작합니다."],
        zh: ["点击 PROCESS 开始翻译", "点击右上角橙色的 PROCESS 按钮，选择页面后点击 Start。", "一次完成：查找文字 → 识别 → 翻译 → 去字 → 写入译文。", "PROCESS ALL 会默认选中所有页面。"],
        ja: ["PROCESS を押すと翻訳が始まります", "右上のオレンジ色の PROCESS ボタンを押し、ページを選んで Start を押します。", "文字の検出 → 読み取り → 翻訳 → 文字消し → 訳文の書き込みを一度に行います。", "PROCESS ALL はすべてのページを選んだ状態で始まります。"],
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
    name: { en: "The + tools (missed text)", ko: "+ 도구 (못 찾은 글자)", zh: "+ 工具（漏掉的文字）", ja: "+ ツール（検出漏れ）" },
    pages: [
      {
        img: "add1.webp",
        en: ["When the app misses a text", "Press + at the top left. The tools appear next to it, and the boxes found on this page are shown.", "Press + again to leave."],
        ko: ["앱이 글자를 못 찾았을 때", "왼쪽 위의 + 를 누르세요. 옆에 도구가 나오고, 이 쪽에서 찾은 상자가 보입니다.", "+ 를 다시 누르면 나갑니다."],
        zh: ["应用漏掉文字时", "点击左上角的 +。旁边会出现工具，并显示本页找到的文本框。", "再点一次 + 即可退出。"],
        ja: ["文字が検出されなかったとき", "左上の + を押します。横にツールが並び、このページで見つかったボックスが表示されます。", "もう一度 + を押すと終了します。"],
      },
      {
        img: "add2.webp",
        en: ["Add an area", "With the first tool, drag a rectangle around the text or sound effect the app missed.", "Then press PROCESS again. Only the new boxes are read and translated."],
        ko: ["영역 추가", "첫 번째 도구로, 앱이 놓친 대사나 효과음 둘레를 끌어서 네모를 그립니다.", "그런 다음 PROCESS 를 다시 누르세요. 새로 그린 상자만 읽고 번역합니다."],
        zh: ["添加区域", "用第一个工具，在应用漏掉的对白或拟声词周围拖出一个矩形。", "然后再次点击 PROCESS，只会识别并翻译新添加的文本框。"],
        ja: ["範囲を追加", "1 番目のツールで、検出されなかったセリフや効果音のまわりをドラッグして四角で囲みます。", "そのあと、もう一度 PROCESS を押します。新しく追加したボックスだけが読み取られ、翻訳されます。"],
      },
      {
        img: "add3.webp",
        en: ["Remove areas", "Trash: click a box to remove it.", "The round arrow next to it removes every area on the page."],
        ko: ["영역 지우기", "휴지통: 상자를 누르면 그 상자를 지웁니다.", "옆의 둥근 화살표는 이 쪽의 영역을 모두 지웁니다."],
        zh: ["删除区域", "垃圾桶：点击文本框即可删除。", "旁边的圆形箭头会删除本页的全部区域。"],
        ja: ["範囲を削除", "ごみ箱: ボックスをクリックすると削除されます。", "隣の丸い矢印は、このページの範囲をすべて削除します。"],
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
        en: ["Erase brush", "Paint over anything to erase it from the picture.", "The slider next to it sets the brush size."],
        ko: ["지우개 붓", "지우고 싶은 곳을 칠하면 그림에서 지워집니다.", "옆의 막대로 붓 크기를 정합니다."],
        zh: ["擦除画笔", "在想去掉的地方涂抹，即可从画面中擦除。", "旁边的滑块用于调整画笔大小。"],
        ja: ["消しブラシ", "消したい部分をなぞると、画像から消えます。", "横のスライダーでブラシの大きさを変えられます。"],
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
        en: ["Handles: box size and angle", "Drag one of the 8 square handles to change the box the text is fitted into.", "Drag the round handle at the top to rotate it."],
        ko: ["손잡이로 자리 크기와 각도를 바꿉니다", "네모 손잡이 8개를 끌면 글자가 들어갈 자리의 크기가 바뀝니다.", "위의 둥근 손잡이를 끌면 자리가 돌아갑니다."],
        zh: ["控制点：文本框大小与角度", "拖动 8 个方形控制点可以改变文字所在文本框的大小。", "拖动上方的圆形控制点可以旋转。"],
        ja: ["ハンドルで枠の大きさと角度を変更", "8 つの四角いハンドルをドラッグすると、文字を収める枠の大きさが変わります。", "上の丸いハンドルをドラッグすると回転します。"],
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
        en: ["The buttons", "Unmove puts back the position, box size and angle. It appears after you move the text.", "Direction switches between horizontal and vertical writing.", "Advanced erase erases this spot again with FLUX (slower, cleaner). Reset restores the original artwork and removes the box. Delete removes the box."],
        ko: ["버튼들", "Unmove 는 옮긴 자리 · 자리 크기 · 각도를 되돌립니다. 글자를 옮긴 뒤에 나타납니다.", "Direction 은 가로쓰기와 세로쓰기를 바꿉니다.", "Advanced erase 는 그 자리를 FLUX 로 다시 지웁니다(느리지만 더 깨끗함). Reset 은 원문 그림으로 되돌리고 상자를 뺍니다. Delete 는 상자를 지웁니다."],
        zh: ["按钮", "Unmove 恢复位置、文本框大小和角度。移动文字后才会出现。", "Direction 在横排和竖排之间切换。", "Advanced erase 用 FLUX 重新去字（较慢但更干净）。Reset 恢复原图并移除文本框。Delete 删除文本框。"],
        ja: ["ボタン", "Unmove は位置・枠の大きさ・角度を元に戻します。文字を動かすと表示されます。", "Direction は横書きと縦書きを切り替えます。", "Advanced erase はその場所を FLUX で消し直します（遅いがきれい）。Reset は原画に戻して枠を外します。Delete は枠を削除します。"],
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
  settings: {
    name: { en: "Settings", ko: "설정", zh: "设置", ja: "設定" },
    pages: [
      {
        img: "settings1.webp",
        en: ["Language", "Choose the interface language, the source language and the language to translate into.", "Choose the default fonts for dialogue and sound effects."],
        ko: ["언어", "화면 언어, 원문 언어, 번역할 언어를 고릅니다.", "대사와 효과음의 기본 글씨체를 고릅니다."],
        zh: ["语言", "选择界面语言、原文语言和译文语言。", "选择对白和拟声词的默认字体。"],
        ja: ["言語", "表示言語、原文の言語、翻訳先の言語を選びます。", "セリフと効果音の既定フォントを選びます。"],
      },
      {
        img: "settings2.webp",
        en: ["Models", "Choose the models for reading text (OCR), erasing and translating.", "Enter the API key of the translation service you use."],
        ko: ["모델", "글자 읽기(OCR) · 지우기 · 번역에 쓸 모델을 고릅니다.", "번역에 쓸 곳의 API 키를 넣습니다."],
        zh: ["模型", "选择用于文字识别（OCR）、去字和翻译的模型。", "填写所用翻译服务的 API 密钥。"],
        ja: ["モデル", "文字の読み取り（OCR）・文字消し・翻訳に使うモデルを選びます。", "使う翻訳サービスの API キーを入力します。"],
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
