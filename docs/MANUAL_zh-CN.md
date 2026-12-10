# 使用说明

[English](../MANUAL.md) | [한국어](MANUAL_ko.md) | 简体中文 | [日本語](MANUAL_ja.md)

## 1. 翻译
- 点击右上角的 **PROCESS** 按钮。  
![PROCESS 按钮](../manual/설명1.png)

- 默认选中当前页。
- **Text** 指普通对白（对话气泡、旁白、说明文字），**Sound effects** 指拟声词。
- 如果也想翻译拟声词，请勾选 **Sound effects**。
![Process 窗口](../manual/설명2.png)

## 2. API 密钥
- 第一次翻译时需要 API 密钥，推荐使用 Gemini。
- 打开窗口中提示的网址，申请密钥后粘贴进去。
- 如果订阅了 Claude Code 或 Codex，可在 设置 → 翻译模型 → 方式 中选择，无需密钥。

![API 密钥](../manual/설명3.png)
- flash 的翻译质量更好，但速度较慢，有时会失败。看重质量就选 flash，否则推荐 flash lite。
- flash 有 **API 调用次数限制**，使用时请一次翻译多页。

## 3. 结果

- 翻译完成后，右侧会显示该页的文字，可以在那里修改译文或更换字体。
- 点击右上角的 **EXPORT** 导出页面。
- Original = 原图，Erased = 去字后的图，Translated = 翻译完成的图。
![结果](../manual/image-7.png)

## 4. 工具栏
- 图片左上方：选择 · 抓手 · 添加区域 · 垃圾桶 · 连接 · 擦除画笔 · 遮挡画笔 · 重置本页 · 隐藏

![工具](../manual/tools.webp)

- 添加区域：框出应用漏掉的文字，再点 PROCESS → 只翻译新文本框
![添加区域](../manual/add_area.webp)

- 移动文本框：在 Original 或 Erased 视图中点击文本框拖动，控制点调整大小
![移动文本框](../manual/move_box.webp)

- 连接：把分开的两个文本框当作一个词来读
- 例：“轰”（中间隔着角色）“隆”。如果不连接，每个字会被单独翻译，读起来很别扭。
![连接的文本框](<../manual/스크린샷 2026-11-23 205408.png>)

- 擦除画笔：擦掉涂抹的地方（LaMa / FLUX）
![擦除画笔](../manual/brush.webp)

## 5. 画面
- 右下角的 % 按钮 → − / +
- Ctrl + 滚轮 = 缩放，Ctrl + 0 = 适应屏幕，抓手 = 拖动移动

![缩放](../manual/zoom.webp)

## 6. TEXT 面板
- Unmove · Direction（横排 / 竖排）· Erase（重新去字）· Render（重新绘制）· Delete（恢复原图）
![按钮](../manual/text_buttons.webp)

- 齿轮：Erase = LaMa / FLUX，Render = 字体 / Codex
![齿轮](../manual/gears.webp)

## 7. CHAT（Claude Code · Codex）
- 在 TEXT 旁的 CHAT 标签里用文字下指令：检查翻译 · 找漏掉的文字 · 重新擦除没擦干净的地方
- 使用本机已登录的 Claude Code · Codex（订阅，无需 API 密钥）

![CHAT](../manual/chat.webp)

- 齿轮：由谁（Claude Code / Codex）· 模型 · 思考强度
![CHAT 齿轮](../manual/chat_gear.webp)

## 8. Agent detect
- 选中没有译文的文本框（例如新画的）→ Agent detect 填写原文和译文
- 然后用 PROCESS 或 Render 绘制

![Agent detect](../manual/agent_detect.webp)

## 9. 遮挡画笔
- 涂抹的地方在发送给 Claude Code · Codex 时会被涂成灰色（导出的图片中没有）
- Hide / Unhide / Clear

![遮挡画笔](../manual/censor.webp)

## 10. Codex 绘制拟声词
- 设置 → 模型 → 拟声词绘制 → Codex：按原文风格绘制拟声词
- 图像模型 Flare（快）/ Sunburst（最好），Quality

![Codex 设置](../manual/codex_settings.webp)

- TEXT 面板 Render 齿轮 → Codex：一次重新绘制选中的拟声词
![Codex Render](../manual/codex_render.webp)

## 11. 设置
- 点击右下角的 **SETTINGS**，可以更改语言和模型。
- 拟声词字体在 模型 → 拟声词绘制 中，按大字和小字分别选择。

![设置：语言](../manual/settings_language.webp)

- OCR 是识别文字的模型，默认为 HAYAI。文字较长时，建议改用 PaddleOCR。
![设置：模型](../manual/settings_models.webp)

- **阈值**（模型标签页）= 检测器有多大把握时才保留文本框。默认值：文字 0.25 · 拟声词 0.4（0.1 ～ 0.95）。
- 调低 → 找到的更多，但也会把不是文字的东西框进来。调高 → 误检减少，但漏检增多。
- 拟声词漏检时 → 调低拟声词的值（例如 0.3）。装饰被当作拟声词擦掉时 → 调高（例如 0.5）。
- 从下一次 **PROCESS** 开始生效。已处理的页面会保留原来的文本框：先点 **重置本页**，再重新 PROCESS。
![设置：阈值](../manual/settings_thresholds.webp)

## 12. 其他
- 方向键可以翻页，按 **F** 可以全屏查看。
- **REPEAT** 会自动翻页。间隔可以自己调整，到最后一页后会回到第一页。
- 右上角的 **?** = 各功能说明 · 快捷键
![REPEAT](../manual/image-10.png)
