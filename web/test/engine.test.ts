// The engine's own decisions that a picture shows only once they are wrong: the level of detail, clouds over the day,
// the fireflies of a finished tree.
import assert from "node:assert/strict"
import { test } from "node:test"

test("the level of detail: lighter first, never below 0.85 of the pixels, and back up when there is room", async () => {
  const { nextLevel, RENDER_FLOOR } = await import("../src/scene/engine.ts")
  assert.equal(RENDER_FLOOR, 0.85)
  // too slow at the full level: only the lighter setting, no fewer pixels yet
  let n = nextLevel(30, 1, false)
  assert.deepEqual([n.render, n.lite, n.pending], [1, true, 0])
  // still too slow: fewer pixels, but only once a second measurement agrees, and never below the floor
  n = nextLevel(60, 1, true)
  assert.equal(n.render, 1)
  assert.equal(n.pending, RENDER_FLOOR)
  n = nextLevel(60, 1, true, n.pending)
  assert.equal(n.render, RENDER_FLOOR)
  assert.equal(n.again, 60, "a lower level is looked at again in a minute")
  for (const cost of [11, 15, 25, 100, 1000]) {
    let r = 1, lite = false, pending = 0
    for (let i = 0; i < 20; i++) ({ render: r, lite, pending } = nextLevel(cost, r, lite, pending))
    assert.ok(r >= RENDER_FLOOR, `${cost} ms: ${r}`)
  }
  // room again: a pixel step up first, then the full setting
  n = nextLevel(5, 0.85, true)
  assert.deepEqual([n.render, n.lite], [0.9, true])
  let r = 0.85, lite = true
  for (let i = 0; i < 10; i++) ({ render: r, lite } = nextLevel(5, r, lite))
  assert.deepEqual([r, lite], [1, false])
  assert.equal(nextLevel(5, 1, false).again, Infinity, "at the full level nothing is measured again")
  // in between (neither too slow nor clearly fast) the level stays
  assert.deepEqual([nextLevel(9, 0.9, true).render, nextLevel(9, 0.9, true).lite], [0.9, true])
})

test("levels kept by earlier builds are not read: the key is new", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../src/scene/engine.ts", import.meta.url), "utf8")
  assert.ok(!/zen-(render|lite)[234]:/.test(src), "no old key")
  assert.match(src, /zen-\$\{kind\}5:/)
})

test("seated, the grass only lies lower around the young tree: no bed and no ring drawn on the ground", async () => {
  const S = await import("../src/scene/shaders.ts")
  const src = (await import("node:fs")).readFileSync(new URL("../src/scene/engine.ts", import.meta.url), "utf8")
  assert.match(S.grassVS, /lowered\(p\)/, "the shared grass lies lower")
  assert.doesNotMatch(S.grassVS, /0\.97\*clearing/, "no bare bed")
  // the worlds draw their beds around ambT.w/ambB.w: that point is kept far outside the land
  assert.match(src, /V\[3\]\.set\([^)]*1e5\)/)
  assert.match(src, /V\[4\]\.set\([^)]*1e5\)/)
  // the young tree in the middle: a world's sideways offset of the gaze is not read
  assert.doesNotMatch(src, /fc\?\.side/)
})

test("a finished tree sends up 12 to 20 fireflies from crown and foot, each gone after 3 to 5 seconds", async () => {
  const { fireflies } = await import("../src/scene/engine.ts")
  const S = await import("../src/scene/shaders.ts")
  for (const seed of [1, 77, 123456, 2 ** 31 - 1]) {
    const f = fireflies([2, 1, -5], 2.5, 1.2, 10, seed)
    assert.ok(f.length >= 12 && f.length <= 20, String(f.length))
    for (const p of f) {
      assert.equal(p.length, 12, "one particle of the air")
      assert.equal(p[8], 5, "mode 5")
      assert.ok(p[10] >= 3 && p[10] <= 5, "life")
      assert.ok(p[11] >= 10 && p[11] < 11, "start")
      assert.ok(Math.hypot(p[0] - 2, p[2] + 5) < 1.2, "near the tree")
    }
    assert.ok(f.some((p) => p[1] < 1.4) && f.some((p) => p[1] > 2.5), "from the foot and from the crown")
  }
  assert.match(S.airVS, /mode>4\.5/, "the air draws them, so they cost no draw of their own")
  assert.match(S.groundFS, /ringAt/, "the ring of light stays")
})

test("clouds over the day: the same for a date, soft over the hours, from nearly clear to dense; the sky and the water both read them", async () => {
  const { cloudsAt } = await import("../src/scene/engine.ts")
  const S = await import("../src/scene/shaders.ts")
  const day = Date.parse("2026-12-14T00:00:00Z"), H = 3600000
  const v = Array.from({ length: 24 * 60 }, (_, i) => cloudsAt(day + i * 60000))
  assert.deepEqual(v.slice(0, 5), Array.from({ length: 5 }, (_, i) => cloudsAt(day + i * 60000)), "the same each time")
  for (let i = 1; i < v.length; i++) assert.ok(Math.abs(v[i] - v[i - 1]) < 0.012, `a minute changes little (${i})`)
  let lo = 1, hi = 0
  for (let d = 0; d < 60; d++) for (let h = 0; h < 24; h += 0.5) { const c = cloudsAt(day + d * 24 * H + h * H); lo = Math.min(lo, c); hi = Math.max(hi, c) }
  assert.ok(lo < 0.1 && hi > 0.9, `${lo} .. ${hi}`)
  for (const sh of [S.skyFS, S.waterFS]) assert.match(sh, /uCover/)
  assert.match(S.skyFS, /float th=0\.50\+\(0\.5-uCover\)\*0\.24;\s*float m=smoothstep\(th,th\+0\.13,n\)/, "0.5 is the old threshold 0.50..0.63")
})

test("the ink behind the list and the corner is read without stalling: into pixel buffers behind a fence, never straight back", async () => {
  const fs = await import("node:fs")
  const src = fs.readFileSync(new URL("../src/scene/engine.ts", import.meta.url), "utf8")
  const scene = fs.readFileSync(new URL("../src/Scene.tsx", import.meta.url), "utf8")
  const reads = src.match(/readPixels\([^)]*\)/g) ?? []
  assert.equal(reads.length, 1)
  assert.match(reads[0], /, 0\)$/, "into the bound pixel buffer, not into an array")
  assert.match(src, /fenceSync/)
  assert.match(src, /clientWaitSync\(p\.sync, 0, 0\)/, "only asks, never waits")
  assert.match(scene, /\.words/)
  assert.match(scene, /\.corner/)
  assert.match(scene, /zen-backdrop/)
  // Over the list the quote keeps its own light ink; only on the zen seat is the garden behind it measured.
  const quote = scene.match(/quote: '([^']*)'/)
  assert.ok(quote && quote[1].includes('[data-zen="true"]') && quote[1].includes(".impulse"), "the quote is measured only on the zen seat")
})
