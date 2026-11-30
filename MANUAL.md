# Manual

English | [한국어](docs/MANUAL_ko.md) | [简体中文](docs/MANUAL_zh-CN.md) | [日本語](docs/MANUAL_ja.md)

## 1. Translating
- Press the **PROCESS** button at the top right.  
![PROCESS button](manual/설명1.png)

- The current page is selected by default.
- **Text** means ordinary dialogue (speech bubbles, narration, captions). **Sound effects** means onomatopoeia.
- Tick **Sound effects** if you want them translated too.
![Process window](manual/설명2.png)

## 2. API key
- The first time you translate you need an API key. Gemini is recommended.
- Open the address shown in the window, create a key and paste it in.

![API key](manual/설명3.png)
- flash translates better, but it is slower and sometimes fails. Choose flash if quality matters most, otherwise flash lite is recommended.
- flash has a **limit on the number of API calls**, so translate several pages at once when you use it.

## 3. Result

- When the translation is done, the text of the page appears on the right. You can edit it or change the font there.
- Press **EXPORT** at the top right to save the pages.
- Original = the source page, Erased = the page with the text removed, Translated = the finished translation.
![Result](manual/image-7.png)

## 4. Sound effects
- The app may miss some sound effects or lines. In that case you can mark the area yourself and hand it to the app.
- The **+** button lets you add an area, delete one, or delete all of them.
- The fifth tool (link) joins two boxes when two letters are apart but must be read together.
- Example: "BA" (a character in between) "NG". If the boxes are not linked, each letter is translated on its own and the result reads oddly.
- The sixth tool (brush) erases by hand.

![Tools](manual/설명4.png)
![Linked boxes](<manual/스크린샷 2026-11-23 205408.png>)

## 5. Settings
- Press **SETTINGS** at the bottom right to change the languages and models.
- **Auto** for sound effects picks a font that suits the size of the letters. You can change it.

![Settings: language](manual/image-8.png)

- OCR is the model that reads the text. The default is HAYAI. For long passages, switching to PaddleOCR is recommended.
![Settings: models](manual/image-9.png)

## 6. Extras
- The arrow keys turn the page, and **F** shows the page full screen.
- **REPEAT** turns the pages automatically. You can set the interval, and it goes back to the first page when it reaches the end.
![REPEAT](manual/image-10.png)
