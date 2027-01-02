const directions = {
  'slight left': 'Bear left', 'slight right': 'Bear right',
  left: 'Turn left', right: 'Turn right', 'u-turn': 'Make a U-turn',
}

// One utterance per fix. Keep history only for the current audible trip.
export function nextPrompt(trip, { arrived, offRoute, recalcVersion, remainingDist, turn }) {
  const starting = !trip.started
  const updated = !starting && trip.version !== recalcVersion
  trip.started = true
  trip.version = recalcVersion
  if (trip.arrived) return
  if (arrived) {
    trip.arrived = true
    return 'You have arrived at your destination.'
  }
  if (offRoute) {
    if (trip.offRoute) return
    trip.offRoute = true
    trip.previousDistance = null
    return 'Off route. Recalculating.'
  }

  const recovered = trip.offRoute
  trip.offRoute = false
  const previous = trip.previousDistance
  trip.previousDistance = remainingDist
  const intro = updated ? 'Route updated.' : starting ? 'Navigation started.' : ''
  const key = turn && [turn.lat.toFixed(5), turn.lng.toFixed(5), turn.direction].join(',')
  if (updated || recovered) {
    // A new path can approach the same junction from a different side.
    if (key !== trip.key || recovered) trip.stage = 0
    trip.milestones = new Set()
  }
  if (turn && turn.distanceM <= 80) {
    const stage = turn.distanceM <= 25 ? 2 : 1
    if (key !== trip.key || stage > trip.stage) {
      trip.key = key
      trip.stage = stage
      const step = stage === 2 ? 5 : 10
      const meters = Math.round(turn.distanceM / step) * step
      const when = meters <= 5 ? 'now' : 'in ' + meters + ' meters'
      return [intro, directions[turn.direction] + ' ' + when + '.'].filter(Boolean).join(' ')
    }
    return intro || undefined
  }
  if (intro) return intro + ' Follow the highlighted path.'
  if (remainingDist == null || previous == null) return
  // A short trip or a GPS jump must never announce a distance already passed.
  for (const mark of [200, 100]) {
    if (previous > mark && remainingDist <= mark && remainingDist > mark - 10 &&
        !trip.milestones?.has(mark)) {
      trip.milestones ??= new Set()
      trip.milestones.add(mark)
      return 'About ' + mark + ' meters to your destination.'
    }
  }
}
