// Der Klang: das Windspiel im Wald, nur am Tag, leise unter den Klangschalen.
import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { test } from "node:test"
import { builtWorlds } from "../src/scene/worlds/index.ts"
import { chimeCurve, CHIMES, gust, LAYERS, Sound } from "../src/sound.ts"

/** A small, steady random source for repeatable gusts. */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = Math.imul(a ^ (a >>> 15), 1 | a)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

test("every world names sounds the table knows", () => {
  for (const w of builtWorlds()) {
    assert.ok(LAYERS[w.sound.day], `${w.id} day ${w.sound.day}`)
    assert.ok(LAYERS[w.sound.night], `${w.id} night ${w.sound.night}`)
  }
})

test("every recording in the table is there", () => {
  for (const layer of Object.values(LAYERS))
    for (const f of [...layer.beds, ...layer.events].map((x) => x.url)) assert.ok(existsSync(new URL(`../public/${f}`, import.meta.url)), f)
})

test("a sound made without permission to play stays silent and throws nothing", () => {
  const s = new Sound()
  s.begin(); s.planted(); s.drops(); s.setWorld({ day: "wald", night: "grillen" }); s.off()
  assert.equal(typeof (globalThis as { AudioContext?: unknown }).AudioContext, "undefined")
})

test("the forest has the wind chime by day, with leaves and the far bird; no other layer has one", () => {
  assert.equal(LAYERS.wald.chimes, CHIMES)
  assert.deepEqual(LAYERS.wald.beds[0], LAYERS.blaetter.beds[0])
  assert.ok(LAYERS.wald.beds.some((b) => b.url === "sounds/bach.flac"), "the brook by day")
  assert.ok(LAYERS["wald-nacht"].beds.some((b) => b.url === "sounds/bach.flac"), "the brook by night")
  assert.deepEqual(LAYERS.wald.events, LAYERS.blaetter.events)
  for (const [name, layer] of Object.entries(LAYERS)) if (name !== "wald") assert.equal(layer.chimes, undefined, name)
})

test("the chime stays well under the bowls and keeps to the pentatonic, without D, A and B3", () => {
  const r = seeded(2112)
  const pentatonic = [293.66, 329.63, 369.99, 440, 493.88].map((f) => Math.log2(f) % 1)
  for (let g = 0; g < 2000; g++) {
    for (const n of gust(r, CHIMES)) {
      assert.ok(n.db <= -44 && n.db >= -60, `${n.db}`)
      if (n.bar === "tube") assert.ok(n.db <= -50)
      assert.ok(pentatonic.some((p) => Math.abs((Math.log2(n.pitch) % 1) - p) < 0.003), `${n.pitch}`)
      assert.ok(Math.abs(n.pitch - 293.66) > 1 && Math.abs(n.pitch - 440) > 1 && Math.abs(n.pitch - 246.94) > 1, `${n.pitch}`)
    }
  }
})

test("gusts are rare and small: 1 to 4 notes, the first of wood, one tube at most", () => {
  const r = seeded(77)
  const sizes = [0, 0, 0, 0, 0]
  let tubes = 0
  const N = 4000
  for (let g = 0; g < N; g++) {
    const notes = gust(r, CHIMES)
    sizes[notes.length]++
    assert.equal(notes[0].bar, "wood")
    assert.ok(notes.filter((n) => n.bar === "tube").length <= 1)
    if (notes.some((n) => n.bar === "tube")) tubes++
    for (let i = 1; i < notes.length; i++) assert.ok(notes[i].at - notes[i - 1].at >= CHIMES.gap[0])
  }
  assert.equal(sizes[0], 0)
  assert.ok(sizes[1] > 0 && sizes[4] > 0)
  assert.ok(tubes / N > 0.2 && tubes / N < 0.45, `${tubes / N}`)
  assert.ok(CHIMES.every[0] >= 20 && CHIMES.every[1] <= 40)
})

test("a chime swells in softly instead of being struck", () => {
  for (const bar of [CHIMES.wood, CHIMES.tube]) {
    assert.ok(bar.attack >= 0.2)
    assert.ok(bar.lowpass <= 3200)
    const c = chimeCurve(1)
    assert.equal(c[0], 0)
    assert.ok(Math.abs(c[c.length - 1] - 1) < 1e-6)
    for (let i = 1; i < c.length; i++) assert.ok(c[i] >= c[i - 1])
    assert.ok(c[Math.floor((0.05 / bar.attack) * (c.length - 1))] <= 0.15)
  }
})
