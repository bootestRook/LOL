// npm run build:offline makes one movable HTML. No URLs are resolved against file://.
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'
import { heroes } from '../shared/data.js'

const output = 'release/云阙之战.html'
const models = 'work/portable-models/'
const files = []
const manifest = []
function add(path, type, bytes) {
  manifest.push([path, type, bytes.length])
  files.push(bytes)
}

const bundle = await build({
  entryPoints: ['client/main.js'],
  outfile: 'game.js',
  write: false,
  bundle: true,
  minify: true,
  charset: 'utf8',
  target: 'es2022',
  format: 'esm',
  external: ['/fonts/*', '/art/*'],
  define: { 'import.meta.offline': 'true' },
})
for (const file of bundle.outputFiles) {
  if (file.path.endsWith('.css')) add('/game.css', 'text/css', file.contents)
  else add('/game.js', 'text/javascript', file.contents)
}

for (const i of heroes.keys()) {
  const path = 'heroes/' + i + '.glb'
  add('/' + path, 'model/gltf-binary', await readFile(models + path))
}
add('/art/guardian.glb', 'model/gltf-binary', await readFile(models + 'art/guardian.glb'))
const crest = await readFile('public/crest.svg')
add('/crest.svg', 'image/svg+xml', crest)
for (const name of await readdir('public/voice')) {
  if (name.endsWith('.mp3')) add('/voice/' + name, 'audio/mpeg', await readFile('public/voice/' + name))
}
for (const name of await readdir('public/art')) {
  const path = '/art/' + name
  if (name.endsWith('.svg')) add(path, 'image/svg+xml', await readFile('public' + path))
  if (!name.endsWith('.webp')) continue
  const splash = /^\d+\.webp$/.test(name) || name === 'valley.webp' || name === 'arena.webp'
  const size = name === 'valley.webp' ? 1600 : name === 'arena.webp' ? 768 : splash ? 1056 : name.startsWith('p') ? 192 : 88
  const image = execFileSync('ffmpeg', [
    '-v', 'error', '-i', 'public' + path, '-vf', `scale=${size}:-2:flags=lanczos`,
    '-c:v', 'libwebp', '-compression_level', '6', '-quality', splash ? '71' : '76',
    '-f', 'webp', 'pipe:1',
  ])
  add(path, 'image/webp', image)
}

// Only the wordmark, large titles and hero names use the brush face.
const titles = '云阙之战天镜峡谷胜利战败模式选择英雄' + heroes.map((h) => h.name).join('')
execFileSync('python', [
  '-X', 'utf8', '-m', 'fontTools.subset', 'public/fonts/brush.woff2',
  '--text=' + titles, '--flavor=woff2', '--name-IDs+=13,14', '--output-file=' + models + 'brush.woff2',
])
add('/fonts/brush.woff2', 'font/woff2', await readFile(models + 'brush.woff2'))
add('/fonts/serif.woff2', 'font/woff2', await readFile('public/fonts/serif.woff2'))

// This function is embedded verbatim. Keep the executable code and binary assets
// in one gzip stream, then expose only the decoded local URLs to Three.js.
async function boot(index) {
  const payload = document.getElementById('bundle')
  const binary = atob(payload.textContent)
  payload.remove()
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; ++i) bytes[i] = binary.charCodeAt(i)
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const data = new Uint8Array(await new Response(stream).arrayBuffer())
  const urls = globalThis.gameAssets = {}
  let offset = 0, css
  for (const [path, type, length] of index) {
    const chunk = data.subarray(offset, offset + length)
    if (path === '/game.css') css = new TextDecoder().decode(chunk)
    else urls[path] = URL.createObjectURL(new Blob([chunk], { type }))
    offset += length
  }
  const style = document.createElement('style')
  style.textContent = css.replace(/url\(["']?(\/[^"')]+)["']?\)/g, (_, path) => 'url(' + urls[path] + ')')
  document.head.appendChild(style)
  await import(urls['/game.js'])
  document.getElementById('opening').remove()
  document.getElementById('firstPaint').remove()
}

const licenses = await Promise.all([
  'node_modules/three/LICENSE', 'node_modules/gltfpack/LICENSE.md',
  'node_modules/qrcode/license', 'node_modules/dijkstrajs/LICENSE.md',
  'public/fonts/SOURCES.txt', 'public/fonts/brush-OFL.txt', 'public/fonts/serif-OFL.txt',
].map((name) => readFile(name, 'utf8')))
const payload = gzipSync(Buffer.concat(files), { level: 9 }).toString('base64')
const launch = `<script id="bundle" type="application/octet-stream">${payload}</script>
<script>
(${boot.toString()})(${JSON.stringify(manifest)}).catch(error => {
  console.error(error)
  document.getElementById('opening').textContent = '启动失败，请用新版 Chrome 或 Edge 打开完整的 HTML 文件。'
})
</script>`
const html = (await readFile('public/index.html', 'utf8'))
  .replaceAll('/crest.svg', 'data:image/svg+xml;base64,' + crest.toString('base64'))
  .replace(/ *<link rel="preload"[^>]*>\r?\n/g, '')
  .replace('<link rel="stylesheet" href="/game.css" />', `<style id="firstPaint">
    body {background:#081a29;color:#f2d69a} main {visibility:hidden}
    #opening {position:fixed;inset:0;display:grid;place-content:center;font:20px serif}
    </style>`)
  .replace('<body>', '<body><div id="opening">云阙之战　·　准备战场<noscript>请在浏览器中打开并启用 JavaScript。</noscript></div>')
  .replace('<script type="module" src="/game.js"></script>', () => launch)
  .replace('</body>', () => '<!--\n' + licenses.join('\n') + '\n-->\n</body>')

await mkdir('release', { recursive: true })
await writeFile(output, html, 'utf8')
console.log(output, (Buffer.byteLength(html) / 1048576).toFixed(2), 'MiB')
