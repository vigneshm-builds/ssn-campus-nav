// Shared by the walk tests: walk a route in the real app on an emulated phone.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { startBudgetServer } from './networkBudgetServer.mjs'
import { encodeSnapshot } from '../export_snapshot.mjs'
import { controlGps, startTracking, fix, mapView } from './phoneGps.mjs'

const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright')
const errors = []
const fixture = await startBudgetServer({ phase: () => 'walks', record: () => {}, onError: error => errors.push(error) })
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL || 'chrome',
  args: ['--proxy-server=' + fixture.origin, '--disable-background-networking'],
})
// Start with every road open; the fixture closes one.
const open = await (await fetch(fixture.origin + '/data/' + fixture.version().file)).json()
for (const road of open.closures.data) road.closed = false
const { pointer, bytes } = encodeSnapshot(open, 10)
fixture.overridePayload(pointer.file, bytes)
fixture.overrideVersion(JSON.stringify(pointer))
export const LAT = 110574, LNG = 108570
export const metres = (a, b) => Math.hypot((a[0] - b[0]) * LAT, (a[1] - b[1]) * LNG)
export const every = (path, step) => path.slice(1).flatMap((end, i) => {
  const from = [path[i].lat, path[i].lng], to = [end.lat, end.lng], count = Math.max(1, Math.round(metres(from, to) / step))
  return Array.from({ length: count }, (_, n) => from.map((value, axis) => value + (to[axis] - value) * (n + 1) / count))
})
// The same "random" GPS error on every run. Real error drifts, so it is smoothed.
export const noise = (seed, size) => {
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5
  let drift = [0, 0]
  return ([lat, lng]) => {
    drift = drift.map(value => value * 0.8 + random() * size)
    return [lat + drift[0] / LAT, lng + drift[1] / LNG]
  }
}

async function walk(name, { from, to, device = 'Pixel 5', viewport, voice = false, init, eventPath }, test) {
  const context = await browser.newContext({ ...devices[device], ...(viewport && { viewport }), permissions: ['geolocation'], serviceWorkers: 'block', reducedMotion: 'reduce' })
  try {
    await controlGps(context)
    if (init) await context.addInitScript(init)
    await context.addInitScript(() => localStorage.setItem('ssn-debug', '1'))
    if (voice) await context.addInitScript(({ enabled = true, voices, voiceURI = '' }) => {
      localStorage.setItem('ssn-nav-voice-settings-v2', JSON.stringify({ enabled, volume: 1, rate: 1, voiceURI }))
      window.__spoken = []
      window.__speechEvents = []
      const synthesis = new EventTarget()
      let available = voices ?? [{ voiceURI: 'local-en-IN', name: 'Local English (India)', lang: 'en-IN', localService: true }]
      synthesis.getVoices = () => available
      synthesis.speak = ({ text, voice }) => {
        window.__spoken.push(text)
        window.__speechEvents.push({ text, voiceURI: voice?.voiceURI, time: Date.now() })
      }
      synthesis.cancel = () => {
        synthesis.speaking = false
        window.__speechEvents.push({ cancel: true, time: Date.now() })
      }
      window.__changeVoices = list => {
        available = list
        synthesis.dispatchEvent(new Event('voiceschanged'))
      }
      Object.defineProperty(window, 'speechSynthesis', { value: synthesis })
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class {
        constructor(text) { this.text = text }
      } })
    }, voice === true ? {} : voice)
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(name + ': ' + error.message))
    page.setDefaultTimeout(10000)
    await page.clock.install()
    await page.goto(fixture.origin)
    const search = page.getByRole('textbox', { name: 'Search campus' })
    await search.waitFor()
    await startTracking(page)
    if (from) await fix(page, from, 8)
    else await page.clock.runFor(8500)
    if (eventPath) {
      await page.goto(fixture.origin + eventPath)
      await page.getByRole('button', { name: 'Get Directions' }).click()
      await page.getByRole('button', { name: 'Start Navigation' }).click()
    } else {
      await search.fill(to)
      await search.press('Enter')
      // An exact name wins, so "Sports Complex" does not open "Sports Complex & Ground".
      const exact = page.locator('.location-card').filter({ has: page.getByText(to, { exact: true }) })
      const card = await exact.count() ? exact : page.locator('.location-card').filter({ hasText: to })
      await card.first().getByRole('button', { name: 'Directions' }).click()
      await page.locator('.preview-collapsed-start-btn:not([disabled])').click()
    }
    await page.locator('.nav-exit-btn').waitFor()
    await page.clock.runFor(1000)
    const at = async (point, accuracy = 10, ms = 2000) => { await fix(page, point, accuracy); await page.clock.runFor(ms) }
    const arrived = () => page.locator('.arrival-card').count()
    // A reroute finishes inside one GPS fix, so "off route" is never on screen
    // long enough to look for. The app's own log keeps every reroute.
    const offRoute = () => page.evaluate(() =>
      JSON.parse(localStorage.getItem('ssn-reroute-debug-log') || '[]').filter(entry => !entry.skipped).length)
    await test({ page, context, at, arrived, offRoute, view: () => mapView(page) })
    console.log('PASS', name)
  } finally { await context.close() }
}

export async function runWalks(jobs, together = 4) {
  const only = new RegExp(process.argv[2] || '.')
  const queue = jobs.filter(job => only.test(job[0]))
  const failed = []
  await Promise.all(Array.from({ length: together }, async () => {
    while (queue.length) {
      const job = queue.shift()
      try { await walk(...job) } catch (error) { failed.push(job[0]); console.log('FAIL', job[0], error.message.split('\n').slice(0, 4).join(' | ')) }
    }
  }))
  await browser.close()
  await fixture.close()
  assert.deepEqual(errors, [])
  assert.deepEqual(failed, [])
}
