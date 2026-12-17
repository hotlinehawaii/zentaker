// What every world brings has to fit the shared shaders it is pasted into.
import assert from "node:assert/strict"
import { test } from "node:test"
import "../src/scene/worlds/index.ts"
import { builtWorlds } from "../src/scene/worlds/index.ts"

test("a world's veil uses nothing from NOISE: it also runs in the tree and leaf shaders, which have no noise()", () => {
  for (const w of builtWorlds()) assert.doesNotMatch(w.glsl.veil, /\b(noise|fbm|pebbles|hash)\s*\(/, `${w.id} veil`)
})

test("every world gives every GLSL part it must", () => {
  for (const w of builtWorlds()) {
    assert.match(w.glsl.land, /float pathX\(float z\)/, `${w.id} land`)
    assert.match(w.glsl.land, /float land\(vec2 p\)/, `${w.id} land`)
    assert.match(w.glsl.surface, /vec3 surface\(/, `${w.id} surface`)
    assert.match(w.glsl.horizon, /vec3 horizon\(/, `${w.id} horizon`)
    assert.match(w.glsl.veil, /vec3 veil\(/, `${w.id} veil`)
  }
})

test("the garden starts in the forest; stored worlds that are not offered (moos, kirsche, unknown) fall back to it", async () => {
  const { worldFor, builtWorlds, FIRST_WORLD } = await import("../src/scene/worlds/index.ts")
  assert.equal(FIRST_WORLD.id, "wald")
  assert.deepEqual(builtWorlds().map((w) => w.id), ["wald", "see", "meer", "berg"])
  for (const id of [undefined, null, "", "moos", "kirsche", "irgendwo"]) assert.equal(worldFor(id).id, "wald", String(id))
  for (const id of ["wald", "see", "meer", "berg"]) assert.equal(worldFor(id).id, id)
})

test("the forest names the sound's forest layer for the day", async () => {
  const { WORLDS } = await import("../src/scene/worlds/index.ts")
  const { LAYERS } = await import("../src/sound.ts")
  assert.equal(WORLDS.wald!.sound.day, "wald")
  assert.ok(LAYERS[WORLDS.wald!.sound.day] && LAYERS[WORLDS.wald!.sound.night])
})

test("each start rolls a world, never the last start's", async () => {
  const { startWorld, builtWorlds } = await import("../src/scene/worlds/index.ts")
  const ids = builtWorlds().map((x) => x.id)
  for (const last of [...ids, null, "moos"]) for (const r of [0, 0.3, 0.6, 0.9999]) {
    const got = startWorld(last, () => r).id
    assert.ok(ids.includes(got)); assert.notEqual(got, last)
  }
  const seen = new Set(Array.from({ length: 200 }, () => startWorld("see").id))
  assert.deepEqual([...seen].sort(), ids.filter((i) => i !== "see").sort())
})
