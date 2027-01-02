import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { findRoute } from '../src/offline/offlineRouter.js'
import { bearing, computeAllTurns, destinationPoint, haversine, pointAtDistanceAlongPath } from '../src/utils/geo.js'

const read = file => JSON.parse(readFileSync(new URL(`../public/data/${file}.json`, import.meta.url)))
const graph = read('graph')
const places = read('locations')
const route = (from, to) => findRoute(graph, [], from, to).path

// Check a particular passage through each junction. The same junction can
// still require a real turn when approached from another walkway.
for (const [from, to, quietJunction] of [
  ['admin-block', 'mini-hall-1', 'n_103'],
  ['admin-block', 'boys-hostel-gate', 'n_44'],
  ['mech-block', 'boys-hostel-office', 'n_37'],
  ['admin-block', 'boys-hostel-gate', 'n_108'],
  ['admin-block', 'biomed-block', 'n_15'],
  ['admin-block', 'food-aswins', 'n_105'],
]) {
  const path = route(from, to)
  assert(path.some(point => point.id === quietJunction && point.junction), `Fixture no longer crosses ${quietJunction}`)
  assert(!computeAllTurns(path, graph).some(turn => path[turn.turnIndex].id === quietJunction),
    `Gentle bend at ${quietJunction} should be quiet on ${from} → ${to}`)
}
const fork = computeAllTurns(route('admin-block', 'biomed-block'), graph).find(turn => turn.junctionId === 'n_37')
assert.equal(fork?.direction, 'slight right', 'Keep a gentle fork when another path is at least as straight')

// A short eastward link joins two north-south walkways. A long sample sees
// this as almost straight, but there are two separate decisions 4 m apart.
const cornerA = { id: 'a', lat: 12.751, lng: 80.197, junction: true }
function connected(id, origin, degrees, metres, junction = false) {
  return { ...destinationPoint(origin.lat, origin.lng, degrees, metres), id, junction }
}
const cornerB = connected('b', cornerA, 90, 4, true)
const from = connected('from', cornerA, 180, 25)
const to = connected('to', cornerB, 0, 25)
const branchA = connected('branch-a', cornerA, 0, 25)
const branchB = connected('branch-b', cornerB, 90, 25)
const edge = (from, to) => ({ from: from.id, to: to.id, path: [from, to] })
const closeCorners = computeAllTurns([from, cornerA, cornerB, to], {
  edges: [edge(from, cornerA), edge(cornerA, cornerB), edge(cornerB, to), edge(cornerA, branchA), edge(cornerB, branchB)],
})
assert.deepEqual(closeCorners.map(({ junctionId, direction, distanceM }) => [junctionId, direction, distanceM]),
  [['a', 'right', 25], ['b', 'left', 29]])

let routeCount = 0, previousTotal = 0, currentTotal = 0, hardBends = 0
const removed = new Map()
for (const from of places) for (const to of places) {
  if (from.id === to.id) continue
  const path = route(from.id, to.id)
  const previous = computeAllTurns(path), current = computeAllTurns(path, graph)
  const kept = new Set(current.map(turn => turn.turnIndex))
  routeCount++
  previousTotal += previous.length
  currentTotal += current.length
  for (const turn of previous) {
    if (kept.has(turn.turnIndex)) continue
    const { id } = path[turn.turnIndex]
    removed.set(id, (removed.get(id) ?? 0) + 1)
  }
  for (let i = 1; i < path.length - 1; i++) {
    const turn = path[i]
    if (!turn.junction) continue
    const before = pointAtDistanceAlongPath(path.slice(0, i + 1).reverse(), 15)
    const after = pointAtDistanceAlongPath(path.slice(i), 15)
    if ([before, after].some(point => haversine(point.lat, point.lng, turn.lat, turn.lng) < 0.1)) continue
    const inHeading = bearing(before.lat, before.lng, turn.lat, turn.lng)
    const outHeading = bearing(turn.lat, turn.lng, after.lat, after.lng)
    const angle = Math.abs(((outHeading - inHeading + 540) % 360) - 180)
    if (angle < 45) continue
    hardBends++
    assert(kept.has(i), `Lost a ${angle.toFixed(1)}° bend at ${turn.id} on ${from.id} → ${to.id}`)
  }
}
assert.equal(routeCount, places.length * (places.length - 1))
assert(currentTotal < previousTotal, 'Suppress noisy and gentle turns across campus')
const byJunction = [...removed].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
console.log(`PASS: ${routeCount} routes, ${previousTotal} turns before and ${currentTotal} after. Kept all ${hardBends} bends of at least 45°.`)
console.log(`Removed turns by junction (${removed.size} junctions): ${byJunction.map(([id, count]) => `${id} (${count})`).join(', ')}`)
