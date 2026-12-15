# 绫鸢立绘与头像

内置 `image_gen` 生成一张原创立绘 [lingyuan.png](lingyuan.png)。图像为 1672 × 941 像素，采用原生横构图。头像取自同一张立绘。

| 资源 | 尺寸 | 取图区域 | WebP 质量 |
| --- | --- | --- | --- |
| [横版立绘](../../public/art/8.webp) | 1672 × 941 | 完整原图 | 91 |
| [方形头像](../../public/art/p8.webp) | 256 × 256 | 从原图左上 (789, 0) 取 502 × 502 | 93 |

两张图均使用 FFmpeg 的 libwebp 编码，压缩等级 6，yuv420p。头像使用 Lanczos 缩小。画面右眼瞳接近 (1093, 241)，左眼瞳接近 (962, 261)，唇中心接近 (1049, 384)。

[裁切预览](preview.png) 使用独立无头 Edge 解码两张成品。上排从左至右为横屏主页、竖屏主页、横屏图鉴的背景取景。下排为宽屏主页、竖屏图鉴的背景取景，以及 152、94、64、48、34、22、14 像素的圆形头像。背景沿用项目的图片对齐方式，预览省略游戏界面的渐变、遮罩和模型。

## 最终提示词

```text
Use case: stylized-concept
Asset type: Widescreen 16:9 cinematic full-bleed hero splash artwork for the Chinese fantasy strategy game 云阙之战. Original image, landscape 1672 by 941 pixels. No text anywhere.
Primary request: A dramatic waist-up portrait of a completely original Chinese adult woman in her mid-twenties, Lingyuan, the aerial kite artificer. Graceful, masterfully controlled, a hint of a wry smile and a fiercely attentive gaze, a sense of speed as she pivots in the wind high over the roofs.
Composition: Extreme care with framing! One single person only. Her bust and upper body fill the RIGHT 65% of the canvas from the lower edge to nearly the top. Her face is large and prominent, fully lit, with the EYES near x=64% y=26% and chin around y=42%. Her face is a gentle three-quarter towards screen LEFT, eyes both visible, looking out toward the viewer. Near-frontal head pose, clean unobstructed eyes and mouth to make the image crop well as an avatar. The leftmost 30% is quiet, darker low-contrast atmosphere of blue mist with just the faintest distant traditional pavilions, reserved for later UI. Our heroine has dramatically swept ink-black hair with deep peacock-teal sheen in one long high ponytail trailing behind her to the right, two loose wispy locks framing her face. A small ornate gold folded-swallow ornament at her temple, a vermilion ribbon threaded through her ponytail curling to the right, and long slim amber drop earrings. Bright warm amber irises, soft natural pale skin with a warm blush, precisely painted lashes, delicate pointed chin, closed rose lips.
Costume and action: Athletic, elegant, high-collared flowing ivory silk wuxia jacket with dark peacock-green asymmetrical cross collar, emerald and ivory fitted sleeves, subtle pale gold embroidery of swallows and clouds, gold geometric trim, a vivid vermilion sash. She leans forward, holding a small ornate circular gold and dark jade kite-string reel at her waist with one graceful naturally posed hand, her other arm trailing out of frame. A beautiful pale gold origami swallow-shaped kite, distinct angular folded paper wings and a long split tail, swoops in the left middle at x=37% y=48%, attached to the reel by a taut, gleaming thin silk thread. A sweeping curl of luminous mint wind echoes its path. The threads stay below her face.
Scene: A high-altitude sea of cool jade clouds, distant suspended Chinese pagoda rooftops fading into mist near dusk, a warm apricot shaft of sunset from upper right gilding flyaway hair and the translucent edges of paper, airy depth.
Style: Premium polished Chinese fantasy game promotional illustration, very high-end semi-realistic digital painting with refined anime-influenced East Asian features, elegant and slightly stylized. Warm luminous skin with soft gradients, expressive intricately detailed eyes, gleaming metal, translucent silk motion, crisp focal details against painterly atmospheric depth. Cool jade and teal shadows, molten gold highlights, accents of bright red-orange and glowing mint. Refined, uncluttered and iconic.
Avoid: lettering, text, logo, watermark, UI, borders, montage, weapons, other people, duplicate face, any resemblance to existing fictional characters.
```
