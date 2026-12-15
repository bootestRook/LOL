import './testing/guard.js'
import assert from 'node:assert/strict'
import { draftMs } from '../shared/selection.js'

// Each script hosts its own test server. Skip only the selection wait, keeping
// its wall clock monotonic across rematches and its 20 Hz simulation unmodified.
const now = Date.now
let offset = 0
export function advanceDraft() {
  offset += draftMs + 1
  Date.now = () => now() + offset
}

export async function startSolo(page, hero = 1) {
  await page.click('[data-action=solo]')
  await page.click('[data-room=fill]')
  await page.click('[data-room=confirm]')
  await page.click(`[data-hero="${hero}"]`)
  await page.click('[data-room=lock]')
  await page.waitForSelector('[data-room=lock]:disabled')
  assert.equal(await page.isVisible('#field'), false)
  if (page.url().startsWith('file:')) await page.clock.fastForward(draftMs + 1)
  else advanceDraft()
  await page.waitForSelector('#field')
}
