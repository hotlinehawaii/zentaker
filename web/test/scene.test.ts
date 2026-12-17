// The garden's own shapes and shaders: things a picture would only show once it is already wrong.
import assert from "node:assert/strict"
import { test } from "node:test"
import { SPECIES } from "../src/grove.ts"
import "../src/scene/worlds/index.ts"
import { lampSpot, treeSpot } from "../src/scene/land.ts"
import * as S from "../src/scene/shaders.ts"
import { BARK_STRIDE, buildTree, LEAF_STRIDE } from "../src/scene/tree.ts"

test("every kind of tree builds a sound mesh", () => {
  for (const species of SPECIES)
    for (const seed of [1, 77, 123456]) {
      const t = buildTree(species, seed)
      const verts = t.bark.length / BARK_STRIDE
      assert.ok(Number.isInteger(verts) && verts > 20, `${species} has bark`)
      assert.ok(t.index.every((i) => i < verts), `${species} indexes only its own vertices`)
      assert.equal(t.leaves.length, t.leafCount * LEAF_STRIDE)
      assert.ok(t.grownLeaves > 50 && t.grownLeaves <= t.leafCount, `${species} has a crown`)
      const tallest = species === "Waldkiefer" || species === "Birke" ? 18 : 12 // the forest's wild trees stand high over the garden
      assert.ok(t.height > 2 && t.height < tallest && t.crown.r > 0.3, `${species} has a sensible size`)
      assert.ok(t.bark.every(Number.isFinite) && t.leaves.every(Number.isFinite), `${species} has no NaN`)
    }
})

test("a bamboo clump draws every culm, not only the first", () => {
  const t = buildTree("Bambus", 5)
  const roots = new Set<number>()
  // Vertices sit in rings; rings at the foot of a culm stand apart from each other.
  for (let i = 0; i < t.bark.length; i += BARK_STRIDE) if (t.bark[i + 1] < 0.2) roots.add(Math.round(t.bark[i] * 10) * 1000 + Math.round(t.bark[i + 2] * 10))
  assert.ok(roots.size >= 5, `found ${roots.size} culm feet`)
})

test("every fragment shader writes a colour, so depth-only passes are not dropped by WebGL 2", () => {
  for (const [name, src] of Object.entries(S)) if (name.endsWith("FS")) assert.match(src, /out vec4 \w+;[\s\S]*\w+=vec4\(/, name)
})

test("lamps and trees keep their places", () => {
  assert.deepEqual(lampSpot(3), lampSpot(3))
  assert.deepEqual(treeSpot(2, 1, 99), treeSpot(2, 1, 99))
  assert.ok(Math.abs(lampSpot(0)[2] - lampSpot(1)[2]) > 4, "one lamp per day along the path")
})

test("no GLSL statement hides behind a // comment on the same line", () => {
  // A comment added at the end of a GLSL line silently swallows whatever code follows it there.
  for (const [name, src] of Object.entries(S)) {
    if (typeof src !== "string") continue
    for (const line of src.split("\n")) {
      const after = line.split("//")[1]
      if (after !== undefined) assert.doesNotMatch(after, /[a-zA-Z_]\w*(\.\w+)?\s*[*+-]?=\s*[^=][^;]*;/, `${name}: ${line.trim().slice(0, 80)}`)
    }
  }
})
