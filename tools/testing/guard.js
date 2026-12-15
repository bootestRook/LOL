import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const launcher = fileURLToPath(new URL('./isolate.py', import.meta.url))

export function verifyIsolation(...pids) {
  const receipt = execFileSync('python', ['-I', '-X', 'utf8', launcher, '--verify', ...pids.map(String)], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
    encoding: 'utf8',
  })
  if (receipt.trim() !== 'YunQueTest:' + process.pid) throw new Error('缺少本进程的隔离确认，拒绝运行测试')
}

// Also covers direct node, node --test and imports outside the npm script.
verifyIsolation()
