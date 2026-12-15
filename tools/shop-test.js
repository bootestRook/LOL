// Run after npm run build. Isolated loopback match with real server input and snapshots.
import { launchBrowser } from './testing/browser.js'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { createGameServer } from '../server/index.js'
import { Simulation } from '../server/simulation.js'
import { heroes, items, recommend } from '../shared/data.js'
import { startSolo } from './draft-test.js'

const output = 'work/shop'
await mkdir(output, { recursive: true })
const { snapshot, tick, input } = Simulation.prototype
let me
Simulation.prototype.snapshot = function (team) {
  this.snapshot = snapshot
  for (const h of this.heroes) this.setBot(h.id, false)
  const jungle = this.heroes[0].type === 8
  me = Object.assign(this.heroes[0], { gold: jungle ? 500 : 2400, spells: [0, jungle ? 6 : 1], auto: false })
  if (me.type === 0) Object.assign(me, { gold: 335, items: [2021], stacks: [1] })
  let advance = false
  this.input = (id, action) => {
    if (id === me.id && (action.buy || action.undo || action.sell)) advance = true
    input.call(this, id, action)
  }
  this.tick = dt => {
    if (advance) tick.call(this, dt)
    else this.events = []
    advance = false
  }
  return snapshot.call(this, team)
}

const server = createGameServer()
const browser = await launchBrowser()
async function play(touch, hero = 2) {
  const viewport = touch ? { width: 844, height: 390 } : { width: 1600, height: 900 }
  const page = await browser.newPage({ viewport, isMobile: touch, hasTouch: touch })
  const errors = []
  page.on('pageerror', error => errors.push(error.stack))
  page.on('response', response => { if (response.status() >= 400) errors.push(response.url()) })
  const shot = name => page.screenshot({ path: output + '/in-match-' + name + (touch ? '-touch' : '') + '.png' })
  const press = selector => touch ? page.tap(selector) : page.click(selector)
  const names = key => page.locator('[data-' + key + ']').evaluateAll((list, k) => list.map(b => b.dataset[k]), key)
  const stock = page.locator('.yp-stock [data-item]')
  const op = key => press('.yp-shop [data-op="' + key + '"]')
  const bag = id => '.yp-bag [data-gear="' + id + '"]'
  try {
    const connection = page.waitForEvent('websocket')
    await page.goto('http://127.0.0.1:' + server.address().port)
    const socket = await connection
    await startSolo(page, hero)
    if (touch) await press('#shop')
    else await page.keyboard.press('KeyP')
    await page.waitForSelector('.ys-card')
    assert.equal(await page.locator('.ys-card').count(), 3)
    await page.evaluate(() => document.fonts.ready)
    if (hero === 0) {
      const card = page.locator('.ys-card[data-item="6610"]')
      const price = page.locator('.ys-tree [data-item="6610"][aria-pressed="true"] b')
      const double = () => card.evaluate(button => { button.click(); button.click() })
      const nextState = () => socket.waitForEvent('framereceived', ({ payload }) => JSON.parse(payload).op === 'state')
      await press('.ys-build [data-item="6610"]')
      await card.click({ button: 'right' })
      await nextState()
      assert.equal(await price.textContent(), '1950')
      assert.equal(await page.isDisabled('.yp-shop [data-op=undo]'), true)
      assert.deepEqual(me.items, [2021])
      assert.equal(me.gold, 335)
      await double()
      await page.waitForSelector(bag(2022))
      assert.deepEqual(me.items, [2021, 2022])
      assert.equal(me.gold, 85)
      assert.equal(await price.textContent(), '1700')
      assert.equal(await page.locator('.ys-paid').count(), 2)
      await double()
      await nextState()
      assert.deepEqual(me.items, [2021, 2022])
      assert.equal(me.gold, 85)
      await op('undo')
      await page.waitForSelector(bag(2022), { state: 'detached' })
      assert.deepEqual(me.items, [2021])
      assert.equal(me.gold, 335)
      assert.equal(await price.textContent(), '1950')
      assert.equal(await page.isDisabled('.yp-shop [data-op=undo]'), true)
      assert.deepEqual(errors, [])
      console.log(viewport, 'Double-click buys the missing 250 gold component, keeps the recipe selected and undoes once')
      return
    }
    if (hero === 8) {
      assert.deepEqual(await page.locator('.ys-build [data-item]').evaluateAll(buttons => buttons.map(b => +b.dataset.item)),
        recommend(8))
      assert.deepEqual(await page.locator('.ys-card').evaluateAll(cards => cards.map(card => +card.dataset.item)),
        [1101, 1102, 1103])
      await page.waitForFunction(() => Array.from(document.querySelectorAll('.ys-card img')).every(im => im.naturalWidth))
      await shot('jungle')
      await op('buy')
      await page.waitForSelector(bag(1101))
      await press('.ys-quick [data-item="2003"]')
      await op('buy')
      await page.waitForSelector(bag(2003))
      assert.equal(me.gold, 0)
      assert.deepEqual(me.items, [1101, 2003])
      assert.deepEqual(errors, [])
      console.log(viewport, 'Jungle companion recommendations and 500 gold opening passed')
      return
    }
    await shot('recommended')
    await press('[data-tab="所有物品"]')
    assert.deepEqual(await names('role'), ['所有物品', '热门', '战士', '射手', '刺客', '法师', '坦克', '辅助'])
    assert.deepEqual(await names('filter'), ['清空筛选', '攻击', '暴击', '攻击速度', '攻击特效', '护甲穿透',
      '法术强度', '法力值&回复', '法术穿透', '生命值&回复', '护甲', '魔法抗性', '技能急速', '移动速度', '生命偷取与全能吸血'])
    assert.equal(await stock.count(), 206)
    await press('[data-role="法师"]')
    await press('.yp-stock [data-item="4005"]')
    assert.equal(await page.locator('.ys-tree [data-item="1052"]').count(), 3)
    await page.locator('.yp-stock').evaluate(el => { el.scrollTop = 0 })
    await page.waitForFunction(() => Array.from(document.querySelectorAll('.yp-shop img')).every(im => im.complete && im.naturalWidth))
    await shot('mage')
    await press('[data-filter="法术穿透"]')
    const hits = await stock.evaluateAll(list => list.map(b => b.dataset.item))
    assert.ok(hits.length && hits.every(id => items[id].filters.includes('法术穿透')))
    await press('[data-filter="清空筛选"]')
    await press('[data-role="所有物品"]')
    const search = page.locator('.ys-search input')
    for (const id of [1052, 1004, 2022, 1052, 1052, 4005]) {
      await search.fill(items[id].name)
      await press('.yp-stock [data-item="' + id + '"]')
      if (id === 4005) {
        assert.match(await page.textContent('.yp-shop [data-op=buy]'), /750/)
        assert.equal(await page.locator('.ys-paid').count(), 5)
      }
      const gold = me.gold - (id === 4005 ? 750 : items[id].cost)
      await op('buy')
      await page.waitForFunction(n => +document.querySelector('.yp-bag b span').textContent === n, gold)
    }
    assert.deepEqual(me.items, [4005])
    assert.equal(me.ap, 60)
    assert.equal(me.gold, 0)
    await op('undo')
    await page.waitForSelector(bag(1004))
    assert.deepEqual(me.items, [1052, 1004, 2022, 1052, 1052])
    await op('buy')
    await page.waitForSelector(bag(4005))
    await press(bag(4005))
    await op('sell')
    await page.waitForSelector(bag(4005), { state: 'detached' })
    assert.equal(me.gold, 1680)
    await op('undo')
    await page.waitForSelector(bag(4005))
    assert.equal(me.gold, 0)
    await press('[data-tab="配装方案"]')
    assert.equal(await page.locator('.ys-build').count(), heroes.length)
    const kite = page.locator('.ys-choice h3:has-text("绫鸢") + .ys-build [data-item]')
    assert.deepEqual(await kite.evaluateAll(buttons => buttons.map(b => +b.dataset.item)), recommend(8))
    await op('close')
    await page.waitForSelector('#panels', { state: 'hidden' })
    assert.deepEqual(errors, [])
    console.log(viewport, 'Shop filters, purchase, recipe credit, undo, sale, builds passed')
  } catch (error) {
    console.error(errors)
    await shot('error')
    throw error
  } finally {
    await page.close()
  }
}

try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  await play(false, 0)
  await play(false)
  await play(true)
  await play(false, 8)
} finally {
  await browser.close()
  server.close()
}
