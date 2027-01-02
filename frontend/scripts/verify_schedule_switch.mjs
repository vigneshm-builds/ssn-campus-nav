// The Super Admin switch removes the schedule for visitors after a publication,
// without adding a single visitor Worker request.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { eventId, startBudgetServer } from './fixtures/networkBudgetServer.mjs'

const require = createRequire(import.meta.url)
const { chromium, devices } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright')
const errors = []
const requests = []
const fixture = await startBudgetServer({
  phase: () => phase, record: (entry, kind) => requests.push({ ...entry, kind }), onError: error => errors.push(error),
})
let phase = 'on'
let browser

try {
  browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL || 'chrome',
    args: ['--proxy-server=' + fixture.origin, '--disable-background-networking'],
  })
  const open = async (path = '/') => {
    const context = await browser.newContext({ ...devices['Pixel 5'], serviceWorkers: 'block', reducedMotion: 'reduce' })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.clock.install()
    await page.goto(fixture.origin + path)
    return { context, page }
  }
  const schedule = page => page.getByRole('link', { name: 'Fest Schedule' })
  const checkMissingPage = async (page, scheduleOn) => {
    const main = page.getByRole('main')
    await main.getByRole('heading', { level: 1, name: 'Page not found' }).waitFor({ timeout: 5000 })
    const mapLink = main.getByRole('link', { name: 'Back to campus map' })
    assert.equal(await mapLink.getAttribute('href'), '/')
    const scheduleLink = main.getByRole('link', { name: 'View schedule' })
    if (scheduleOn) {
      assert.equal(await scheduleLink.getAttribute('href'), '/events')
    } else {
      assert.equal(await scheduleLink.count(), 0, 'missing page linked to the disabled schedule')
      await schedule(page).waitFor({ state: 'hidden' })
      assert.equal(await scheduleLink.count(), 0, 'missing page linked to the disabled schedule after loading it')
    }
    return { mapLink, scheduleLink }
  }

  // A visitor who already has the app open while the schedule is still on.
  const early = await open('/')
  await schedule(early.page).waitFor()

  const missing = await open('/nothing-here')
  const { scheduleLink } = await checkMissingPage(missing.page, true)
  await scheduleLink.click()
  await missing.page.waitForURL(fixture.origin + '/events')
  await missing.page.getByRole('heading', { name: 'Fest Schedule' }).waitFor()
  await missing.context.close()

  // The owner switches it off in the admin console and publishes.
  phase = 'admin'
  const admin = await open('/admin')
  await admin.page.getByRole('textbox', { name: 'Username' }).fill('owner')
  await admin.page.getByRole('textbox', { name: 'Access key' }).fill(fixture.password)
  await admin.page.getByRole('button', { name: 'Sign in' }).click()
  await admin.page.getByRole('button', { name: 'Settings' }).click()
  await admin.page.getByRole('button', { name: 'Turn schedule off' }).click()
  await admin.page.getByRole('button', { name: 'Turn schedule on' }).waitFor()
  await fixture.publish()

  phase = 'off'
  for (let second = 0; second < 400 && await schedule(early.page).count(); second += 5) {
    await early.page.clock.runFor(5000)
    await early.page.waitForTimeout(50)
  }
  assert.equal(await schedule(early.page).count(), 0, 'an open app kept the Schedule button after the publication')

  for (const path of ['/nothing-here', '/schedule']) {
    const visitor = await open(path)
    const { mapLink } = await checkMissingPage(visitor.page, false)
    await mapLink.click()
    await visitor.page.waitForURL(fixture.origin + '/')
    await visitor.page.getByRole('textbox', { name: 'Search campus' }).waitFor()
    await visitor.context.close()
  }

  for (const path of ['/events', '/event/' + eventId]) {
    const visitor = await open(path)
    await visitor.page.getByRole('textbox', { name: 'Search campus' }).waitFor()
    await visitor.page.waitForURL(fixture.origin + '/')
    assert.equal(await schedule(visitor.page).count(), 0, path + ': Schedule button')
    await visitor.context.close()
  }

  const help = await open('/help')
  await help.page.locator('.campus-help-welcome').waitFor()
  await help.page.getByRole('button', { name: 'Fest events' }).waitFor({ state: 'detached' })
  const input = help.page.locator('.campus-help-form input')
  await input.fill('events today')
  await input.press('Enter')
  await help.page.getByText('This campus app has no events schedule.').waitFor()
  assert.equal(await help.page.locator('a[href^="/event"]').count(), 0, 'Ask Campus still links to events')
  assert.equal(await help.page.locator('.campus-help-chips button', { hasText: /event/i }).count(), 0)

  // And back on again.
  phase = 'admin'
  await admin.page.getByRole('button', { name: 'Turn schedule on' }).click()
  await admin.page.getByRole('button', { name: 'Turn schedule off' }).waitFor()
  await fixture.publish()
  phase = 'restored'
  const back = await open('/events')
  await schedule(back.page).waitFor()
  await back.page.getByText('Fest Schedule', { exact: true }).waitFor()

  const visitorCalls = requests.filter(entry => entry.kind === 'worker' && entry.phase !== 'admin')
  assert.deepEqual(visitorCalls.map(entry => entry.phase + ' ' + entry.path), [], 'visitors made Worker requests')
  assert.deepEqual(errors, [])
  console.log('Schedule switch: off removes the button, event pages and event answers; on restores them; 0 visitor Worker calls')
} finally {
  await browser?.close()
  await fixture.close()
}
