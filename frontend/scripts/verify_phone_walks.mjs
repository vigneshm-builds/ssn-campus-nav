// Whole walks on an emulated phone: noisy GPS, wrong turns, signal gaps, no
// internet, and compass events in both screen directions. It cannot replace a
// real phone: sensor quality, battery and sunlight still need a campus visit.
import assert from 'node:assert/strict'
import { every, metres, noise, runWalks } from './fixtures/phoneWalk.mjs'

const GATE = [12.75137, 80.204085], SPINE = [12.75135, 80.2010], ADMIN = [12.751549, 80.19531]
const jobs = []
const noisyWalk = (label, trip, seed, size, accuracy) => jobs.push([label, trip, async ({ at, arrived, offRoute, view }) => {
  const { path } = await view(), shake = noise(seed, size)
  const points = every(path, 4)
  for (const [i, point] of points.entries()) {
    await at(shake(point), accuracy)
    assert.equal(await offRoute(), 0, `${label}: ordinary GPS error was called off route at step ${i} of ${points.length}`)
    if (await arrived()) {
      assert.ok(metres(point, points.at(-1)) < 60, `${label}: arrived ${Math.round(metres(point, points.at(-1)))} m early`)
      return
    }
  }
  await at(points.at(-1), accuracy)
  assert.equal(await arrived(), 1, label + ': reached the place but never said so')
}])
noisyWalk('Main Gate to CSE, normal GPS', { from: GATE, to: 'CSE' }, 11, 6, 10)
noisyWalk('Main Gate to Central Library, poor GPS', { from: GATE, to: 'Central Library' }, 23, 14, 25)
noisyWalk('Admin Block to Main Canteen, small phone', { from: ADMIN, to: 'Main Canteen', device: 'iPhone SE' }, 37, 8, 12)
noisyWalk('Main Gate to Admin Block, landscape', { from: GATE, to: 'Admin Block', device: 'Pixel 5 landscape' }, 51, 8, 12)

jobs.push(['Short trip announces the remaining distance once, even after rerouting', {
  from: [12.751827, 80.197114], to: 'CSE Block', voice: true,
}, async ({ page, at, arrived, offRoute, view }) => {
  const distances = () => page.evaluate(() => window.__spoken
    .map(line => /^You are (\d+) meters from your destination\.$/.exec(line))
    .filter(Boolean).map(match => Number(match[1])))
  const { path } = await view()
  const initialDistance = path.slice(1).reduce((sum, point, i) =>
    sum + metres([path[i].lat, path[i].lng], [point.lat, point.lng]), 0)
  assert.ok(initialDistance > 50 && initialDistance < 95, `Expected a short trip, got ${initialDistance} m`)
  const initialCalls = await distances()

  // Three consecutive fixes away from the path trigger a reroute.
  for (let i = 0; i < 3; i++) await at([12.75212, 80.19728], 8)
  assert.equal(await offRoute(), 1, 'Expected a reroute during the short trip')
  for (const point of every((await view()).path, 5)) {
    await at(point)
    if (await arrived()) break
  }
  assert.equal(await arrived(), 1, 'The rerouted walk did not arrive')
  assert.equal(initialCalls.length, 1, `Expected one distance at the start, heard ${initialCalls.join(', ')}`)
  assert.ok(Math.abs(initialCalls[0] - initialDistance) <= 5, `Heard ${initialCalls[0]} m with ${initialDistance} m remaining`)
  assert.deepEqual(await distances(), initialCalls, 'A reroute repeated a destination distance')
}])

jobs.push(['A turn first seen close by gets one instruction', {
  from: [12.751827, 80.197114], to: 'CSE Block', voice: true,
}, async ({ page }) => {
  const turns = await page.evaluate(() => window.__spoken.filter(line => /\b(?:left|right|u-turn)\b/i.test(line)))
  assert.equal(turns.length, 1, `Expected one turn instruction, heard ${turns.join(' / ')}`)
  assert.match(turns[0], /left/i)
}])

jobs.push(['A turn first seen farther away still gets an early instruction and a confirmation', {
  from: GATE, to: 'CSE Block', voice: true,
}, async ({ page, at, view }) => {
  const turns = () => page.evaluate(() => window.__spoken.filter(line => /\b(?:left|right|u-turn)\b/i.test(line)))
  for (const point of every((await view()).path, 7)) {
    await at(point)
    if ((await turns()).length >= 2) break
  }
  const [early, confirm] = await turns()
  assert.match(early, /^In \d+ meters, .*left/i)
  assert.match(confirm, /^(?:Turn|Bear) left (?:in \d+ meters|now)\./i)
}])

function mockWakeLock() {
  const calls = []
  let current
  window.__wakeLock = { calls, hidden(value) {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: value ? 'hidden' : 'visible' })
    if (value && current) current.released = true
    document.dispatchEvent(new Event('visibilitychange'))
  } }
  Object.defineProperty(navigator, 'wakeLock', { value: {
    async request(type) {
      calls.push(type)
      current = {
        released: false,
        async release() { this.released = true; calls.push('released') },
      }
      return current
    },
  } })
}

jobs.push(['Screen wake lock starts, resumes and releases on Exit', {
  from: GATE, to: 'CSE Block', init: mockWakeLock,
}, async ({ page }) => {
  const calls = () => page.evaluate(() => window.__wakeLock.calls)
  assert.deepEqual(await calls(), ['screen'])
  await page.evaluate(() => window.__wakeLock.hidden(true))
  assert.deepEqual(await calls(), ['screen'])
  await page.evaluate(() => window.__wakeLock.hidden(false))
  await page.waitForFunction(() => window.__wakeLock.calls.length === 2)
  await page.getByRole('button', { name: 'Exit navigation' }).click()
  await page.waitForFunction(() => window.__wakeLock.calls.includes('released'))
  await page.evaluate(() => window.__wakeLock.hidden(false))
  assert.deepEqual(await calls(), ['screen', 'screen', 'released'])
}])

jobs.push(['Screen wake lock releases on arrival', {
  from: [12.751827, 80.197114], to: 'CSE Block', init: mockWakeLock,
}, async ({ page, at, arrived, view }) => {
  for (const point of every((await view()).path, 5)) {
    await at(point)
    if (await arrived()) break
  }
  assert.equal(await arrived(), 1)
  assert.deepEqual(await page.evaluate(() => window.__wakeLock.calls), ['screen', 'released'])
}])

jobs.push(['Wrong turn gives a new route, with no internet', { from: SPINE, to: 'Admin Block' }, async ({ context, at, arrived, view }) => {
  await context.setOffline(true)
  const first = await view()
  // Walk away from the destination, back towards the gate.
  const away = every([{ lat: SPINE[0], lng: SPINE[1] }, { lat: GATE[0], lng: GATE[1] }], 5)
  for (const point of away.slice(0, 30)) await at(point)
  const second = await view()
  assert.notDeepEqual(second.path, first.path, 'Walking the wrong way never changed the route')
  for (const point of every(second.path, 5)) { await at(point); if (await arrived()) return }
  assert.fail('The new route never reached the place')
}])
jobs.push(['Signal gap between buildings', { from: GATE, to: 'CSE' }, async ({ page, at, arrived, offRoute, view }) => {
  const points = every((await view()).path, 5)
  const third = Math.floor(points.length / 3)
  for (const point of points.slice(0, third)) await at(point)
  await page.clock.runFor(45000)
  for (const point of points.slice(third + 10)) {
    await at(point)
    assert.equal(await offRoute(), 0, 'Coming back from a signal gap on the route was called off route')
    if (await arrived()) return
  }
  assert.fail('No arrival after the signal gap')
}])
// Facing north-east, the map must agree whichever way the phone is held.
const turned = (value, target) => Math.abs(((value - target) % 360 + 540) % 360 - 180)
const compass = (label, device, event) => jobs.push([label, { from: SPINE, to: 'Admin Block', device }, async ({ page, at, view }) => {
  for (let i = 0; i < 12; i++) {
    await page.evaluate(({ alpha, webkit, absolute, angle }) => {
      Object.defineProperty(screen.orientation, 'angle', { configurable: true, value: angle })
      const reading = new DeviceOrientationEvent('deviceorientationabsolute', { alpha, beta: 40, gamma: 0, absolute })
      if (webkit != null) Object.defineProperty(reading, 'webkitCompassHeading', { value: webkit })
      window.dispatchEvent(reading)
    }, event)
    await at(SPINE, 6, 500)
  }
  const { bearing } = await view()
  if (event.ignored) assert.ok(turned(bearing, 0) < 5, `${label}: map left north-up for ${bearing}`)
  else assert.ok(turned(bearing, 315) < 15, `${label}: map bearing ${bearing}, expected about 315`)
}])
compass('Compass, upright phone', 'Pixel 5', { alpha: 315, absolute: true, angle: 0 })
compass('Compass, phone on its side', 'Pixel 5 landscape', { alpha: 45, absolute: true, angle: 90 })
compass('Compass, phone on its other side', 'Pixel 5 landscape', { alpha: 225, absolute: true, angle: 270 })
compass('Compass, iPhone on its side', 'Pixel 5 landscape', { alpha: 5, webkit: 315, absolute: false, angle: 90 })
compass('Compass without true north is ignored', 'Pixel 5', { alpha: 315, absolute: false, angle: 0, ignored: true })

await runWalks(jobs)
console.log('PASS: noisy walks, wrong turn offline, signal gap and compass direction on emulated phones.')
