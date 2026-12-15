# 司辰使 · 夜衡的技能图标

使用 OpenAI 内置 image_gen 生成 1536 × 1024 原创图集 `sheet.png`。分界位于 x = 512、1024 和 y = 493 附近。横向起点为 2、514、1026，第一行从 y = 1 取 508 × 490，第二行从 y = 495 取 508 × 508。通过 FFmpeg 以 Lanczos 缩放至 160 × 160 方图，使用 libwebp 编码，质量 94，压缩等级 6。运行时图标位于 `public/art`。

| 图集位置 | 技能 | 文件名 |
| --- | --- | --- |
| 上左 | 被动 · 连星 | s7-p.webp |
| 上中 | Q 第一、二段 · 星遁 | s7-0.webp |
| 上右 | Q 第三段 · 归轨 | s7-0b.webp |
| 下左 | E · 引星 | s7-1.webp |
| 下中 | W · 晷界 | s7-3.webp |
| 下右 | R · 天轨五斩 | s7-2.webp |

`preview.png` 使用 Edge 加载六张 WebP，按被动、Q、Q 第三段、W、E、R 排列。分别检查原始 160 像素方图和 88、58、24 像素的圆形裁剪。

## 生成提示词

```text
Use case: stylized-concept
Asset: One original production game skill icon ATLAS. A 3:2 landscape sheet of exactly THREE COLUMNS and TWO ROWS containing SIX SQUARE illustrations. Each tile occupies 1/3 of the whole width and 1/2 of the whole height precisely. Tiles TOUCH. Fill every single tile from edge to edge right to its corners. Each tile has its own background. No gutters, outlines, white spaces, labels, text, letters, numerals, logos, watermarks, frames, borders, grid lines, or UI. Keep each painting entirely in its own cell. This atlas will be sliced into six independently displayed icons.

Art direction: Moonless sky, spinning glints of starlight. An ORIGINAL astral duelist in a Chinese fantasy highland observatory. A polished action MOBA ability set in the same visual family. Color language is luminous violet and a molten amber-gold against midnight blue to near black corners. High contrast powerful silhouette, saturated sculpted painterly rendering, bold graphic shapes, bright white-hot edges, flares and clean curving streaks of light. A single dominant enlarged subject centered in each square, readable in a tiny circular crop. Every tile must have a clearly different silhouette and a distinctive color balance. NO intricate clutter, NO filigree outside main motifs. Only the top middle tile contains a human.

TOP ROW (three separate touching square paintings, LEFT to RIGHT)
1. The four-star seal. A perfectly symmetrical heraldic motif made from FOUR large sharply faceted luminous PURPLE diamond-shaped crystals, top, bottom, left, right, carefully converging into one bright white-gold four-point star at the absolute center. Bold jewel-like shape, rich purple shadows, sparkling gold facets. Front view.
2. The dash. Dynamic extreme close-up in profile of a handsome adult East Asian male duelist speed-dashing from bottom-left to upper right. Streaming long black-purple high ponytail with a white silver forelock, small gold crown, black and gold shoulder armor, flowing long violet scarf and electric lavender speed trails behind his head. His determined face is central, turning to the RIGHT, sharp gold rim lighting. Deep cobalt blue sky.
3. Return. A single massive, clearly readable, brilliantly GLOWING TURQUOISE arrow of magical energy swirls in a wide U-turn clockwise to the LEFT to home in on a single little sparkling GOLD four-point star of light on the left. The tip of the arrow is bold and clear. Aqua-white on navy with violet star dust.

BOTTOM ROW (three separate touching square paintings, LEFT to RIGHT)
1. Starlight enchanted blade. Extreme close-up of a single gorgeous large faceted amethyst crystal sword blade with polished gold guard tilted from lower left toward upper right. A luminous golden ribbon wraps around the sharp blade and ignites it in one large starburst of intense golden light at the center. Molten yellow highlights, violet glass facets, amber-orange background with very dark corners.
2. The astral sundial. A huge low perspective floating elliptical CIRCULAR GOLD MAGIC RING, made of solid glowing golden star-metal, with sundial notches and elongated spokes, white-violet luminous straight needle pointing straight up at center, translucent protective lavender energy wall sparking around the rim. Glowing intense purple pool of starlight in the ring. Viewed from an angle above. Deep indigo.
3. Legendary ultimate strike. A powerful impact of FIVE distinct thick blade-shaped curved slashes of light intersecting at the center: three long electric ultraviolet parallel strokes from bottom-left to upper-right, crossed by two sweeping golden comet-like slashes curving the opposite way. Explosive white star-shaped impact where they intersect against deep magenta-purple shadows, blazing hot gold streaks and a few angular purple crystals flying out. No figures.

EXACT three columns, two rows, six separate flush square paintings with no gaps, no borders. No words, characters or digits anywhere.
```
