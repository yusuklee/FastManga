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
- With a Claude Code or Codex subscription, pick it in Settings → Translation model → Method. No key needed.

![API key](manual/설명3.png)
- flash translates better, but it is slower and sometimes fails. Choose flash if quality matters most, otherwise flash lite is recommended.
- flash has a **limit on the number of API calls**, so translate several pages at once when you use it.

## 3. Result

- When the translation is done, the text of the page appears on the right. You can edit it or change the font there.
- Press **EXPORT** at the top right to save the pages.
- Original = the source page, Erased = the page with the text removed, Translated = the finished translation.
![Result](manual/image-7.png)

## 4. Tool bar
- Top left of the picture: Select · Hand · Add area · Trash · Link · Erase brush · Censor brush · Reset page · Hide

![Tools](manual/tools.webp)

- Add area: draw a box around text the app missed, then PROCESS → only the new boxes are translated
![Add area](manual/add_area.webp)

- Move a box: in the Original or Erased view, click a box and drag it; handles resize it
![Move a box](manual/move_box.webp)

- Link: two separate boxes are read as one word
- Example: "BA" (a character in between) "NG". If the boxes are not linked, each letter is translated on its own and the result reads oddly.
![Linked boxes](<manual/스크린샷 2026-11-23 205408.png>)

- Erase brush: erases what you paint (LaMa / FLUX)
![Erase brush](manual/brush.webp)

## 5. View
- % button at the bottom right → − / +
- Ctrl + wheel = zoom, Ctrl + 0 = fit, Hand = drag to move

![Zoom](manual/zoom.webp)

## 6. TEXT panel
- Unmove · Direction (horizontal / vertical) · Erase (erase again) · Render (draw again) · Delete (back to the original)
![Buttons](manual/text_buttons.webp)

- Gears: Erase = LaMa / FLUX, Render = Font / Codex
![Gears](manual/gears.webp)

## 7. CHAT (Claude Code · Codex)
- Tell it what to do in the CHAT tab next to TEXT: check translations · find missed text · erase bad spots again
- Uses Claude Code or Codex logged in on this PC (subscription, no API key)

![CHAT](manual/chat.webp)

- Gear: who (Claude Code / Codex) · model · thinking level
![CHAT gear](manual/chat_gear.webp)

## 8. Agent detect
- Select a box with no translation (for example a new one) → Agent detect fills in the source text and translation
- Then draw it with PROCESS or Render

![Agent detect](manual/agent_detect.webp)

## 9. Censor brush
- What you paint is hidden (gray) when pictures are sent to Claude Code or Codex. Not in the exported pages.
- Hide / Unhide / Clear

![Censor brush](manual/censor.webp)

## 10. Codex sound effects
- Settings → Models → Sound effect rendering → Codex: draws the sound effect in the original style
- Image model Flare (fast) / Sunburst (best), Quality

![Codex settings](manual/codex_settings.webp)

- TEXT panel, Render gear → Codex: redraws the selected sound effects all at once
![Codex Render](manual/codex_render.webp)

## 11. Settings
- Press **SETTINGS** at the bottom right to change the languages and models.
- Sound effect fonts are chosen in Models → Sound effect rendering, for big and small text.

![Settings: language](manual/settings_language.webp)

- OCR is the model that reads the text. The default is HAYAI. For long passages, switching to PaddleOCR is recommended.
![Settings: models](manual/settings_models.webp)

- **Thresholds** (Models tab) = how sure the detector must be to keep a box. Defaults: Text 0.25 · Sound effects 0.4 (0.1 – 0.95).
- Lower → finds more, but also picks up things that are not letters. Higher → fewer wrong boxes, but misses more.
- Sound effects are missed → lower Sound effects (e.g. 0.3). Decorations are erased as sound effects → raise it (e.g. 0.5).
- Applies from the next **PROCESS**. Pages already processed keep their boxes: press **Reset page**, then PROCESS again.
![Settings: thresholds](manual/settings_thresholds.webp)

## 12. Extras
- The arrow keys turn the page, and **F** shows the page full screen.
- **REPEAT** turns the pages automatically. You can set the interval, and it goes back to the first page when it reaches the end.
- **?** at the top right = a guide for each feature · shortcuts
![REPEAT](manual/image-10.png)
