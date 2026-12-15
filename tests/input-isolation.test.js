import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { inputLocks } from '../client/ui.js'

test('测试入口首先核验隔离，业务测试不能直接启动 Playwright', () => {
  const files = [
    ...readdirSync('tests').filter(name => name.endsWith('.test.js')).map(name => 'tests/' + name),
    ...readdirSync('tools').filter(name => /(?:test|check|balance)\.js$/.test(name)).map(name => 'tools/' + name),
    'tools/item-art.js', 'tools/rigging/check.mjs',
  ]
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    const firstImport = source.match(/^import .+$/m)?.[0] ?? ''
    assert.match(firstImport, /['"](?:\.\.?\/)+(?:tools\/)?testing\/(?:guard|browser)\.js['"]/, file)
    assert.doesNotMatch(source, /['"](?:playwright(?:-core)?|puppeteer)['"]/, file)
  }
})

// Local stand-ins only. These tests never open a window or call desktop APIs.
test('普通玩家使用对局元素锁指针，大厅和对局正常切换全屏', t => {
  const calls = []
  const field = { requestPointerLock() { calls.push(this) } }
  const screen = { requestFullscreen() { calls.push(this) } }
  const doc = {
    documentElement: screen,
    exitPointerLock() { calls.push(this) },
    exitFullscreen() { calls.push(this) },
  }
  const keyboard = {}
  Object.defineProperty(globalThis, 'document', { value: doc, configurable: true })
  Object.defineProperties(navigator, {
    webdriver: { value: false, configurable: true },
    keyboard: { value: keyboard, configurable: true },
  })
  t.after(() => {
    delete globalThis.document
    delete navigator.webdriver
    delete navigator.keyboard
    delete globalThis.__yunQueVirtualPointer
  })
  const player = inputLocks(field)
  player.requestPointerLock()
  player.requestFullscreen()
  player.exitPointerLock()
  player.exitFullscreen()
  assert.equal(player.keyboard, keyboard)
  assert.deepEqual(calls, [field, screen, doc, doc])

  Object.defineProperty(navigator, 'webdriver', { value: true })
  assert.equal(inputLocks(field), null)
  assert.equal(inputLocks(), null)
  const mock = { requestPointerLock() { calls.push('virtual') } }
  globalThis.__yunQueVirtualPointer = mock
  const automated = inputLocks(field)
  automated.requestPointerLock()
  assert.equal(automated.requestFullscreen, undefined)
  assert.equal(automated.keyboard, undefined)
  assert.deepEqual(calls, [field, screen, doc, doc, 'virtual'])
})
