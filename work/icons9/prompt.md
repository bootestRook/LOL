# 绘魂师 · 绛离的技能图标

内置 OpenAI image_gen 生成原创图集 `sheet.png`，原始尺寸 1254 × 1254。按画面实际分界取样，保留傀儡冲锋的侧脸和飘带。FFmpeg 对各区域使用 Lanczos 缩放为 160 × 160，再用 libwebp 编码，质量 94，压缩等级 6。

| 画面 | 左上角 x, y | 宽 × 高 | 游戏文件 |
| --- | --- | --- | --- |
| 被动 · 白瓷面具 | 0, 0 | 416 × 388 | `public/art/s9-p.webp` |
| 本体 Q · 投出傀儡 | 419, 0 | 415 × 388 | `public/art/s9-0.webp` |
| 本体 W · 四枚纸翎 | 837, 0 | 417 × 388 | `public/art/s9-3.webp` |
| 本体 E · 双线交错 | 0, 392 | 416 × 396 | `public/art/s9-1.webp` |
| 本体 R · 化纸隐遁 | 419, 392 | 415 × 396 | `public/art/s9-2.webp` |
| 傀儡 Q · 收线 | 837, 392 | 417 × 396 | `public/art/s9-0b.webp` |
| 傀儡 W · 换位 | 0, 792 | 416 × 416 | `public/art/s9-3b.webp` |
| 傀儡 E · 缠缚 | 419, 792 | 415 × 415 | `public/art/s9-1b.webp` |
| 傀儡 R · 冲锋 | 898, 803 | 356 × 356 | `public/art/s9-2b.webp` |

`preview.png` 为无头 Edge 解码九张 WebP 后的截图。顺序与表格一致，分别检查原尺寸方形图及 88、58、24 像素的圆形裁切。

## 生成提示词

```text
Use case: stylized-concept
Asset: original hand-painted ability icon atlas for a Chinese fantasy MOBA. ONE SQUARE CANVAS, EXACTLY NINE EQUAL SQUARE TILES tiled in an exact THREE COLUMN by THREE ROW grid. Each tile fills exactly one third of image width and one third of image height. Paint to each corner of each square. Instant transitions from one illustration to the next, NO frames, borders, gutters, margins, grid lines, labels, digits, text, lettering, signatures or watermark. Keep each scene and every effect fully confined within its own cell. This sheet will be sliced directly into individual game icons.
Art direction: An original Chinese shadow theater and its vermilion silk puppeteer. Poetic, fierce, mysterious, beautifully rendered, bold and highly legible. Silky brush strokes, faceted glossy highlights, sharp edges, dramatic graphic shape language. Ink-black shadows, midnight indigo, cinnabar, imperial red lacquer, porcelain white and glowing molten gold. Give each tile its own distinct silhouette and color balance. Use a single oversized simple visual idea filling the center of each square, the main idea must read clearly even in a tiny circular crop. Bright rim lighting and high contrast against dark corners. Avoid noise and complex ornament.

TOP ROW left to right, three distinct square paintings.
Left: Front view of a single centered ivory porcelain theatrical mask with narrow black eye slits, graceful red temple marks, and a small red diamond at forehead, on a background of inky crimson silk. Powerful symmetrical white focal shape.
Middle: Launching a marionette. A small full-body dark red carved puppet with a white mask, thrown upward with arms spread, lifted by three glowing vertical gold threads. Brilliant upward golden explosion beneath it, black cherry shadows.
Right: Exactly FOUR large separated sharp feather-like ivory folded paper darts streak toward the upper right, fanning outward from a common lower left origin, trailing red light over dark indigo. Glowing scarlet central folds. Make the four white shapes very clear.

MIDDLE ROW left to right, three distinct square paintings.
Left: Two taut blazing gold silk cords cross diagonally forming one enormous luminous X. A bright white-gold spark where they meet at the very center over an explosive crimson ground. No figures.
Middle: Ultimate escape. Three-quarter profile of a handsome adult East Asian man with long black hair in a high ponytail, gold hair clasp and red robe, facing left. The right half of his head dissolves dramatically into flying scarlet paper shards. Intense white rim light and a hot crimson halo against midnight black, his face placed at center.
Right: Recall. A single large graceful porcelain-white hand making a hooking gesture, winding back strings of glowing red silk that wrap around fingers and curl downwards to a golden point of light. Deep indigo background and sparkling crimson. Anatomically correct.

BOTTOM ROW left to right, three distinct square paintings.
Left: Swap. A pair of bold curved arrows chasing each other in a yin-yang circle, one brilliant ivory gold and the other fiery vermilion. A theatrical mask in shadow in the middle. Dark navy background, very clear arrowheads.
Middle: Bind. One dark featureless humanoid silhouette tightly bound inside three glowing red-gold elliptical coils of silk like a luminous cage. Bright backlight and ember red shadows, upright frontal view. No arrows.
Right: Dash. Extreme closeup side profile of the white-masked red lacquer marionette lunging horizontally to the RIGHT with a long ruby silk scarf streaking behind to the left, white-hot golden horizontal speed lines over nearly black. Sharp and aggressive diagonal pose, carved red wood, ivory mask with black eye slit.

Exactly THREE columns and THREE rows, nine full-bleed flush square icon paintings, no border or text anywhere.
```
