// Plays one story of rules-cases.json with a rules module; returns every answer and the final save.
export function run(R, s) {
  let now = s.now ?? 1_800_000_000_000
  const p = R.readProfile(s.raw ?? null, now)
  Object.assign(p, structuredClone(s.start ?? {}))
  const area = { id: 'garden', secrets: [{ id: 'pot', units: 10 }] }
  const answers = s.steps.map(([op, ...a]) => {
    switch (op) {
      case 'later': return (now += a[0])
      case 'deliver': return R.deliver(p, a[0], now, s.knobs)
      case 'event': return R.questEvent(p, a[0]) ?? null
      case 'settle': return R.settleQuests(p, now, s.knobs)
      case 'claimDaily': return R.claimDaily(p, a[0], now, s.knobs)
      case 'claimIndex': return R.claimIndex(p, a[0], now, s.knobs)
      case 'claimSecret': return R.claimSecret(p, area, a[0], now, s.knobs)
      case 'spin': return R.spin(p, a[0], now, s.knobs)
      case 'watchVideo': return R.watchVideo(p, a[0], now, s.knobs, a[1])
      default: return R[op](p, ...a)
    }
  })
  return JSON.parse(JSON.stringify({ answers, save: p }))
}
