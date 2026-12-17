// The light: the new morning just after sunrise, and every other moment exactly as in the old version (715f721).
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { WORLDS } from "../src/scene/worlds/index.ts"
import { setWorld } from "../src/scene/land.ts"
import { lightAt, momentDate, sunAt } from "../src/scene/light.ts"

test("noon, evening, dusk, night and the afternoon look exactly as before in every world", () => {
  // test/light-gold.json was written by this same loop with the light of 715f721
  const gold: Record<string, number[]> = JSON.parse(readFileSync(new URL("./light-gold.json", import.meta.url), "utf8"))
  let n = 0
  for (const id of ["see", "meer", "berg"] as const) {
    setWorld(WORLDS[id]!)
    for (const day of ["2026-12-12T13:00:00Z", "2026-06-21T13:00:00Z", "2026-03-20T13:00:00Z"]) {
      const now = new Date(day)
      const dates: Record<string, Date> = { midday: momentDate("midday", now), evening: momentDate("evening", now), dusk: momentDate("dusk", now), night: momentDate("night", now), "03": new Date(day.slice(0, 10) + "T00:30:00Z"), "15": new Date(day.slice(0, 10) + "T14:30:00Z") }
      for (const [k, d] of Object.entries(dates)) {
        const L = lightAt(d)
        const v = [d.getTime(), ...L.top, ...L.mid, ...L.low, ...L.sun, ...L.ambTop, ...L.ambLow, ...L.cloud, L.haze, ...L.dir, ...L.sunDir, L.night].map((x) => Math.round(x * 1e6) / 1e6)
        assert.deepEqual(v, gold[`${id} ${day.slice(0, 10)} ${k}`], `${id} ${day.slice(0, 10)} ${k}`)
        n++
      }
    }
  }
  assert.equal(n, Object.keys(gold).length)
})

test("morning is a few minutes after sunrise: the sun barely up, weaker, with long shadows and a little more mist", () => {
  setWorld(WORLDS.see!)
  const now = new Date("2026-12-12T13:00:00Z")
  const morning = momentDate("morning", now)
  // Hamburg, 12 December: sunrise about 07:35 UTC
  assert.ok(Math.abs(morning.getTime() - Date.parse("2026-12-12T07:40:00Z")) <= 20 * 60000, morning.toISOString())
  const a = sunAt(morning).altitude
  assert.ok(a > 0.5 && a < 3.5, String(a))
  const L = lightAt(morning), later = lightAt(new Date(morning.getTime() + 3 * 3600000))
  assert.equal(L.night, 0)
  assert.ok(L.dir[1] < 0.15, "long shadows")
  assert.ok(L.haze > later.haze, "mist on the ground")
  assert.ok(L.low[0] > L.low[2], "a pink horizon")
  assert.ok(L.top[2] > L.top[0], "a cool sky above")
})
