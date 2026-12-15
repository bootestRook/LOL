import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { createReadStream, stat } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { attachRooms } from './rooms.js'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.glb': 'model/gltf-binary',
}

function lanURLs(port, preferred) {
  const addresses = []
  for (const [adapter, entries] of Object.entries(networkInterfaces())) {
    const virtual = /virtual|vethernet|vmware|vgate|hyper-v|vbox|vpn|tailscale|docker|wsl|虚拟/i.test(adapter)
    for (const { address, family, internal } of entries) {
      if (internal || family !== 'IPv4' || address.startsWith('169.254.')) continue
      const local = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)
      const rank = address === preferred ? -1 : (virtual ? 2 : 0) + (local ? 0 : 1)
      addresses.push({ url: `http://${address}:${port}`, rank })
    }
  }
  return [...new Set(addresses.sort((a, b) => a.rank - b.rank).map((a) => a.url))]
}

function serve(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
  }

  let path
  try {
    path = decodeURIComponent(req.url.split('?')[0])
  } catch {
    return res.writeHead(400).end()
  }
  if (path === '/api/info') {
    const urls = lanURLs(req.socket.localPort, req.socket.localAddress)
    return res
      .writeHead(200, { 'Content-Type': mime['.json'], 'Cache-Control': 'no-store' })
      .end(JSON.stringify({ urls }))
  }

  // Only serve regular build files. Reject path aliases, separators and NTFS streams.
  if (path === '/') path = '/index.html'
  if (
    !path.startsWith('/') ||
    /[\x00-\x1f\\:*?"<>|]/.test(path) ||
    path
      .slice(1)
      .split('/')
      .some((p) => !p || p.startsWith('.') || /[. ]$/.test(p))
  ) {
    return res.writeHead(404).end()
  }
  const file = join(dist, path)
  stat(file, (err, info) => {
    if (err || !info.isFile()) return res.writeHead(404).end()
    const etag = `"${info.size}-${info.mtimeMs}"`
    res.setHeader('ETag', etag)
    res.setHeader('Cache-Control', 'no-cache')
    if (req.headers['if-none-match'] === etag) return res.writeHead(304).end()
    res.writeHead(200, {
      'Content-Type': mime[extname(file)] || 'application/octet-stream',
      'Content-Length': info.size,
    })
    if (req.method === 'HEAD') return res.end()
    const stream = createReadStream(file)
    res.once('close', () => stream.destroy())
    stream.on('error', () => res.destroy()).pipe(res)
  })
}

export function createGameServer() {
  const server = createServer(serve)
  attachRooms(server)
  return server
}

if (import.meta.main) {
  const port = Number(process.env.PORT || 5173)
  const server = createGameServer()
  const launch = process.argv.includes('--open') && process.platform === 'win32'
  function openGame(onPort) {
    const url = `http://localhost:${onPort}`
    spawn('explorer.exe', [url], { windowsHide: true, stdio: 'ignore', detached: true })
      .once('error', () => console.log(`请用浏览器打开 ${url}`))
      .unref()
  }
  server.once('error', async (err) => {
    if (err.code === 'EADDRINUSE' && launch) {
      const page = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500), redirect: 'error' })
        .then(response => response.text()).catch(() => '')
      if (page.includes('<title>云阙之战 · 天镜峡谷</title>')) return openGame(port)
    }
    console.error(
      err.code === 'EADDRINUSE' ? `端口 ${port} 已被占用，请关闭旧服务或修改 PORT。` : err.message,
    )
    process.exitCode = 1
  })
  server.listen(port, '0.0.0.0', () => {
    const actual = server.address().port
    console.log(`云阙之战 · 本机 http://localhost:${actual}`)
    for (const url of lanURLs(actual)) console.log(`局域网   ${url}`)
    console.log('请保持本窗口运行。关闭窗口或按 Ctrl+C 将结束全部对局。')
    if (launch) openGame(actual)
  })
}
