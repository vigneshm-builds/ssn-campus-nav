import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { nextPrompt } from '../src/hooks/voicePrompts.js'
import { metres, runWalks } from './fixtures/phoneWalk.mjs'

const turn = { lat: 12.75, lng: 80.2, distanceM: 20, direction: 'right' }
const fix = { remainingDist: 70, turn, recalcVersion: 0 }
const trip = {}
assert.equal(nextPrompt(trip, fix), 'Navigation started. Turn right in 20 meters.')
assert.equal(nextPrompt(trip, fix), undefined)
assert.equal(nextPrompt(trip, { ...fix, offRoute: true }), 'Off route. Recalculating.')
assert.equal(nextPrompt(trip, { ...fix, offRoute: true }), undefined)
assert.equal(nextPrompt(trip, { ...fix, recalcVersion: 1 }), 'Route updated. Turn right in 20 meters.')
assert.equal(nextPrompt(trip, { ...fix, recalcVersion: 2 }), 'Route updated.')
assert.match(nextPrompt(trip, { ...fix, recalcVersion: 3, turn: { ...turn, direction: 'left' } }), /Turn left/)
assert.equal(nextPrompt(trip, { ...fix, arrived: true }), 'You have arrived at your destination.')
assert.equal(nextPrompt(trip, { ...fix, arrived: true }), undefined)
assert.match(nextPrompt({}, fix), /^Navigation started/)
const straight = {}
const distance = remainingDist => nextPrompt(straight, { remainingDist })
assert.match(distance(230), /^Navigation started/)
assert.match(distance(198), /200 meters/)
assert.equal(distance(205), undefined)
assert.equal(distance(199), undefined)
assert.equal(distance(70), undefined)
const approach = {}
assert.match(nextPrompt(approach, { turn: { ...turn, distanceM: 72 } }), /70 meters/)
assert.equal(nextPrompt(approach, { turn }), 'Turn right in 20 meters.')
assert.equal(nextPrompt(approach, { turn: { ...turn, distanceM: 26 } }), undefined)

const places = JSON.parse(readFileSync(new URL('../public/data/locations.json', import.meta.url)))
const gate = places.find(place => place.id === 'main-gate')
const from = [gate.lat, gate.lng]
await runWalks([['Navigation settings and spoken directions', {
  from, to: 'Central Library', voice: true,
}, async ({ page, view }) => {
  const heard = () => page.evaluate(() => window.__spoken.splice(0))
  assert.equal((await heard()).filter(text => /^Starting directions to Central Library \(CS Block\)\./.test(text)).length, 1)
  await page.clock.runFor(2000)
  assert.ok(metres((await view()).center, from) < 10, 'Follow starts at the walker')
  await page.mouse.move(170, 275)
  await page.mouse.down()
  await page.mouse.move(340, 275, { steps: 12 })
  await page.mouse.up()
  await page.clock.runFor(1500)
  assert.ok(metres((await view()).center, from) > 20, 'Dragging pauses follow')
  await page.getByRole('button', { name: 'Resume navigation follow' }).click()
  await page.clock.runFor(1500)
  assert.ok(metres((await view()).center, from) < 10, 'Recenter works without another GPS fix')
  await page.evaluate(([latitude, longitude]) => window.__watchers.at(-1)({
    coords: { latitude, longitude, accuracy: 5, speed: 1.6, heading: 90 }, timestamp: Date.now(),
  }), from)
  await page.clock.runFor(2000)
  assert.ok(Math.abs((await view()).bearing - 270) < 1, 'Walking east should rotate the map automatically')
  await page.getByRole('button', { name: 'Drag or tap to resize navigation details' }).click()
  await page.getByRole('button', { name: 'Navigation Settings' }).click()
  const dialog = page.getByRole('dialog', { name: 'Navigation settings' })
  await dialog.waitFor()
  assert.equal(await dialog.getByRole('checkbox').count(), 2)
  const rotate = dialog.getByLabel('Rotate map while walking')
  assert.ok(await rotate.isChecked())
  await rotate.uncheck()
  await page.clock.runFor(500)
  assert.equal((await view()).bearing, 0)
  await page.evaluate(() => {
    window.__cancelled = 0
    speechSynthesis.cancel = () => window.__cancelled++
  })
  const voice = dialog.getByLabel('Voice guidance')
  await voice.uncheck()
  assert.ok(await page.evaluate(() => window.__cancelled > 0))
  assert.equal(await dialog.getByRole('slider').count(), 0)
  await heard()
  await voice.check()
  await page.clock.runFor(500)
  assert.match((await heard()).join(' '), /Navigation started/)
  await page.setViewportSize({ width: 740, height: 360 })
  await page.clock.runFor(500)
  const close = dialog.getByRole('button', { name: 'Close settings' })
  assert.ok((await close.boundingBox()).y >= 0)
  await dialog.getByRole('button', { name: 'Test voice' }).click()
  assert.deepEqual(await heard(), ['This is a sample of your navigation voice.'])
  await close.click()
  await dialog.waitFor({ state: 'hidden' })
}]])
