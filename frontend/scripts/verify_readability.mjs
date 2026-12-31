// Things people read or reach by hand: place cards by keyboard, very large text
// on a small phone, and event times in the 12-hour clock.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { startBudgetServer } from './fixtures/networkBudgetServer.mjs'
import { encodeSnapshot } from './export_snapshot.mjs'
import { controlGps, fix, startTracking } from './fixtures/phoneGps.mjs'

const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright')
const errors = [], failed = []
const fixture = await startBudgetServer({ phase: () => 'readability', record: () => {}, onError: error => errors.push(error) })
const NOON = new Date('2026-12-03T14:45:00+05:30'), GATE = [12.75137, 80.204085]

// Two afternoon events at the Main Gate, both happening at 14:45.
const data = await (await fetch(fixture.origin + '/data/' + fixture.version().file)).json()
const [sample] = data.schedule.data
data.schedule.data = ['one', 'two'].map(id => ({
  ...sample, id: 'afternoon-' + id, name: 'Afternoon ' + id, date: '2026-12-03', start_time: '14:30', end_time: '16:00',
  location_id: 'main-gate', ...(sample.location && { location: { id: 'main-gate', name: 'Main Gate / Entrance', lat: GATE[0], lng: GATE[1] } }),
}))
data.schedule.meta.qr_ids = data.schedule.data.map(event => event.id)
data.posters.data = []
const { pointer, bytes } = encodeSnapshot(data, 10)
fixture.overridePayload(pointer.file, bytes)
fixture.overrideVersion(JSON.stringify(pointer))

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL || 'chrome',
  args: ['--proxy-server=' + fixture.origin, '--disable-background-networking'],
})
// Opening a food place shows its route, which is easy to see from outside.
async function check(name, test, options = {}) {
  const context = await browser.newContext({ ...devices['Pixel 5'], serviceWorkers: 'block', reducedMotion: 'reduce', permissions: ['geolocation'], ...options })
  try {
    await controlGps(context)
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(name + ': ' + error.message))
    page.setDefaultTimeout(10000)
    await page.clock.install({ time: NOON })
    await test(page)
    console.log('PASS', name)
  } catch (error) { failed.push(name); console.log('FAIL', name, error.message.split('\n').slice(0, 5).join(' | ')) } finally { await context.close() }
}

await Promise.all([
  check('a place card opens with Tab and Enter', async page => {
    await page.goto(fixture.origin)
    await page.getByRole('textbox', { name: 'Search campus' }).fill('Main Canteen')
    const card = page.locator('.location-card').first(), open = card.getByRole('button', { name: 'Main Canteen', exact: true })
    await open.waitFor()
    assert.equal(await page.locator('button button').count(), 0, 'A button is inside another button')
    for (let i = 0; i < 40 && !await open.evaluate(el => el === document.activeElement); i++) await page.keyboard.press('Tab')
    assert.ok(await open.evaluate(el => el === document.activeElement), 'Tab never reached the card')
    assert.notEqual(await open.evaluate(el => getComputedStyle(el, '::after').outlineStyle), 'none', 'Focus is not visible')
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement.innerText.trim()), 'Directions')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Enter')
    await page.locator('.preview-collapsed-start-btn').waitFor()
  }),
  check('tapping the edge of a place card still opens it', async page => {
    await page.goto(fixture.origin)
    await page.getByRole('textbox', { name: 'Search campus' }).fill('Main Canteen')
    // Enter closes the keyboard and settles the list, as in the walk tests.
    await page.getByRole('textbox', { name: 'Search campus' }).press('Enter')
    await page.waitForTimeout(800)
    const icon = page.locator('.location-card').filter({ hasText: 'Main Canteen' }).first().locator('.category-tile')
    await icon.scrollIntoViewIfNeeded()
    const box = await icon.boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await page.locator('.preview-collapsed-start-btn').waitFor()
  }),
  check('text at 200% stays inside its box on a 360 px phone', async page => {
    const large = () => page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
    const spills = selector => page.locator(selector).evaluateAll(boxes => boxes.filter(box => {
      const range = document.createRange()
      range.selectNodeContents(box)
      const text = range.getBoundingClientRect(), edge = box.getBoundingClientRect()
      return text.left < edge.left - 1 || text.right > edge.right + 1 || text.top < edge.top - 1 || text.bottom > edge.bottom + 1
    }).map(box => box.innerText))
    await page.goto(fixture.origin + '/help')
    await page.getByRole('heading', { name: 'Ask Campus' }).waitFor()
    const columns = () => page.locator('.campus-help-topics').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)
    assert.equal(await columns(), 2, 'Normal text keeps two columns')
    await large()
    assert.deepEqual(await spills('.campus-help-topics button, .campus-help-chips button'), [])
    await page.evaluate(() => document.fonts.ready)
    const hint = await page.getByRole('textbox', { name: 'Ask a campus question' }).evaluate(input => {
      const style = getComputedStyle(input), pen = document.createElement('canvas').getContext('2d')
      pen.font = getComputedStyle(input, '::placeholder').fontSize + ' ' + style.fontFamily
      return pen.measureText(input.placeholder).width - (input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight))
    })
    assert.ok(hint <= 0, `The question hint is cut off by ${Math.round(hint)} px`)
    await page.goto(fixture.origin)
    await startTracking(page)
    await page.getByText('Obtaining your location…').waitFor()
    await large()
    assert.deepEqual(await spills('.status-pill'), [])
    await page.getByRole('textbox', { name: 'Search campus' }).fill('Main Canteen')
    await page.locator('.sheet-title', { hasText: '"Main Canteen"' }).waitFor()
    // The sheet slides after a search, so measure all boxes together once it stops.
    const boxes = () => page.evaluate(() => ['.sheet-title', '.sheet-search-clear-btn', '.location-btn', '.location-card']
      .map(name => { const { x, y, width, height } = document.querySelector(name).getBoundingClientRect(); return { x, y, width, height } }))
    let last, now = await boxes()
    for (let i = 0; i < 20 && JSON.stringify(last) !== JSON.stringify(now); i++) { await page.waitForTimeout(250); last = now; now = await boxes() }
    assert.deepEqual(now, last, 'The sheet never stopped moving')
    assert.deepEqual(await spills('.location-name, .location-sub, .location-btn, .sheet-title'), [])
    const apart = (a, b) => a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1
    const [title, clear, locate] = now
    assert.ok(apart(title, clear) && apart(clear, locate) && apart(title, locate), 'The search title and its buttons overlap: ' + JSON.stringify(now))
    // Long names wrap instead of being cut off.
    await page.getByRole('textbox', { name: 'Search campus' }).fill('Admin Block')
    await page.locator('.sheet-title', { hasText: '"Admin Block"' }).waitFor()
    await page.waitForTimeout(500)
    assert.deepEqual(await spills('.location-name'), [])
  }, { viewport: { width: 360, height: 740 } }),
  check('nearby events use the 12-hour clock', async page => {
    await page.goto(fixture.origin + '/event/afternoon-one')
    assert.match(await page.locator('.nearby-event-meta').first().innerText(), /2:30 PM – 4:00 PM/)
  }),
  check('the arrival card uses the 12-hour clock', async page => {
    await page.goto(fixture.origin)
    await startTracking(page)
    await fix(page, [12.75135, 80.2030], 5)
    await page.getByRole('textbox', { name: 'Search campus' }).fill('Main Gate')
    await page.locator('.location-card').filter({ hasText: 'Main Gate' }).first().getByRole('button', { name: 'Directions' }).click()
    await page.locator('.preview-collapsed-start-btn:not([disabled])').click()
    await page.locator('.nav-exit-btn').waitFor()
    for (const lng of [80.2034, 80.2038, 80.20408, 80.204085]) { await fix(page, [GATE[0], lng], 5); await page.clock.runFor(1500) }
    assert.match(await page.locator('.arrival-venue-event-time').first().innerText(), /2:30 PM – 4:00 PM/)
  }),
])
await browser.close()
await fixture.close()
assert.deepEqual(errors, [])
assert.deepEqual(failed, [])
