import { build } from 'esbuild'
import { cp, mkdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { heroes } from '../shared/data.js'

// Check the actual models before replacing the browser build served to other players.
const meshes = new Set()
for (const [type, hero] of heroes.entries()) {
  const path = `public/heroes/${type}.glb`
  const data = await readFile(path)
  const json = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)))
  const digest = createHash('sha256').update(data).digest('hex')
  if (!json.skins?.length || !json.images?.length || meshes.has(digest))
    throw new Error(`${hero.name} 的模型缺少骨骼、贴图或与其他英雄重复。请检查 ${path}`)
  meshes.add(digest)
}

await mkdir('dist', { recursive: true })
await cp('public', 'dist', { recursive: true })
await build({
  entryPoints: ['client/main.js'],
  bundle: true,
  format: 'esm',
  define: { 'import.meta.offline': 'false' },
  target: 'es2022',
  outfile: 'dist/game.js',
  minify: true,
  charset: 'utf8',
  logLevel: 'info',
  legalComments: 'eof',
  external: ['/fonts/*', '/art/*'],
})
