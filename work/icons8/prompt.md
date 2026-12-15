# 绫鸢的技能图标

通过 OpenAI 内置 image_gen 一次生成 1536 × 1024 的原创图集 `sheet.png`。每格 512 × 512，向内留 2 像素排除相邻格颜色。FFmpeg 从 x = 2、514、1026 和 y = 2、514 开始截取 508 × 508 像素，Lanczos 缩至 160 × 160，使用 libwebp 编码，yuv420p，质量 94，压缩等级 6。

| 图集位置 | 对应状态 | 图案 | 运行时资源 |
| --- | --- | --- | --- |
| 上左 | 被动 | 双线交光 | `public/art/s8-p.webp` |
| 上中 | Q | 迎风突进 | `public/art/s8-0.webp` |
| 上右 | E 首段 | 纸燕放飞 | `public/art/s8-1.webp` |
| 下左 | E 换位 | 双色纸燕反向飞行 | `public/art/s8-1b.webp` |
| 下中 | R | 朱金风筝阵 | `public/art/s8-2.webp` |
| 下右 | W | 翠色回旋风刃 | `public/art/s8-3.webp` |

`preview.png` 通过无头 Edge 解码和绘制这六张 WebP，按被动、Q、W、E、E 换位、R 排列，依次呈现 160 像素方图与 88、58、24 像素的圆形裁剪。

## 生成提示词

```text
Use case: stylized-concept
Asset: One original production MOBA ability atlas. LANDSCAPE 1536x1024 image with EXACTLY THREE COLUMNS and TWO ROWS, SIX EQUALLY SIZED 512x512 SQUARE hand-painted illustrations. Adjoining edges touch, no gaps. Fill each square to the corners with its own background. The artworks must stay in their own cells and not bleed into one another. No lines separating the paintings, borders, margins, frames, words, labels, letters, numbers, symbols of writing, watermarks, logos or UI. Each illustration will be cut out and used separately.

Art direction: The wind and silk of a Chinese fantasy kite artisan who commands folded paper swallows. Premium painterly game icon rendering. Deep pine-teal and midnight skies, brilliant mint green luminescence, luminous white ivory, warm metallic gold edges, bold vermilion orange silk streamers. Very strong visual hierarchy, crisp beveled planes of colored light, directional brushstrokes, sharp rim highlights, dark corners, luminous high contrast. Each square has ONE dominant centered heroic silhouette in the central 78% of the cell, large graphic shapes readable at tiny circular crop. Avoid clutter, avoid noisy dust. Differentiate each tile in composition, motion direction and color. Only the top middle tile contains a person.

TOP ROW separate equal touching square illustrations, left to right:
TOP LEFT: The crossing. Two broad taut, curving, shining strands of kite line, one fiery orange-gold, the other brilliant turquoise, crossing like a strong X knot. At their intersection in dead center a large dazzling four-pointed white-gold flare with long elegant pointed rays. Elegant graphic simplicity, rich deep peacock-blue negative space.
TOP MIDDLE: Lightning dash. Intense side profile close-up of a beautiful determined adult East Asian female kite artisan dashing FAST diagonally from lower left to upper right. Her face is in the center looking right, windswept long blue-black high ponytail, golden swallow-shaped hair clip at her temple, ivory and deep green mantle, a vibrant vermilion-orange scarf flying behind her, sweeping parallel slanted mint-white speed lines and radiant jade rim light. Head and shoulders only, dynamic and close.
TOP RIGHT: Launch. A single huge luminous ivory origami swallow streaks from lower left to upper right, shown from slightly above, its two wide swept wings crisply folded in angular planes, gold-tipped beak, forked tail dragging a narrow curling flame-orange kite streamer, silhouetted against radiant rich emerald sky. Bird dominates the square.

BOTTOM ROW separate equal touching square illustrations, left to right:
BOTTOM LEFT: Swap. Exactly TWO smaller angular folded-paper swallow silhouettes orbiting each other, one above and one below, flying horizontally in OPPOSITE directions. Upper is bright orange-gold pointing LEFT, lower is icy mint-white pointing RIGHT. Two curving arcs of matching colored comet light create a dynamic yin-yang flow with clear dark negative space between the two birds. Midnight petrol-blue background.
BOTTOM MIDDLE: Ultimate kite array. A monumental upright glowing vermilion-red traditional diamond-shaped paper kite viewed perfectly head-on, with broad glowing gold bamboo ribs forming bold diamond lattice inside it, gleaming molten gold diamond core, gold points of light at each of its four vertices, and two short scarlet fluttering tails. Surrounded by a radiant burst of amber-gold light on dark cinnabar and near-black sky. Emphatic red-orange, ceremonial, symmetrical, simple legible silhouette.
BOTTOM RIGHT: Spinning wind. A massive luminous whirling vortex of three thick crescent-shaped mint-white gusts spinning into a rich dark teal center, with sharp curved tapering tips. Mint and glacial-cyan spiral with a few golden paper fragments caught in the wind. Powerful jade energy, smooth sweeping strokes. No birds.

EXACT three columns and two rows of touching equal full-bleed SQUARE images. No text or borders anywhere.
```
