// Der Berg: TypeScript und GLSL müssen dasselbe Gelände beschreiben, sonst schweben Bäume oder versinken.
import assert from "node:assert/strict"
import { test } from "node:test"
import { berg, CLOUD } from "../src/scene/worlds/berg.ts"

type Land = { pathX: (z: number) => number; land: (x: number, z: number) => number }
/** Runs the GLSL land chunk as JavaScript: it only uses scalar maths, a vec2 p and smoothstep. */
function glslLand(src: string): Land {
  const js = src
    .replace(/float (\w+)\(float (\w+),float (\w+)\)\{/g, "function $1($2,$3){")
    .replace(/float (\w+)\(float z\)\{/g, "function $1(z){")
    .replace(/float land\(vec2 p\)\{/, "function land(px,py){ const p={x:px,y:py};")
    .replace(/\bfloat /g, "let ")
    .replace(/\b(sin|cos|abs|max|min|exp|pow|sqrt)\(/g, "Math.$1(")
  // eslint-disable-next-line no-new-func
  const make = new Function(`function smoothstep(a,b,x){ const t=Math.min(1,Math.max(0,(x-a)/(b-a))); return t*t*(3-2*t) }\n${js}\nreturn { pathX, land }`)
  return make() as Land
}

test("Gelände am Berg ist in TypeScript und GLSL gleich", () => {
  const g = glslLand(berg.glsl.land)
  for (let z = -300; z <= 40; z += 3.7)
    for (let x = -60; x <= 60; x += 2.3) {
      assert.ok(Math.abs(g.pathX(z) - berg.pathX(z)) < 1e-9, `pathX bei ${z}`)
      assert.ok(Math.abs(g.land(x, z) - berg.height(x, z)) < 1e-4, `land bei ${x}, ${z}`)
    }
})

test("Heute liegt oben, ältere Tage tiefer, etwa zwei Wochen über den Wolken", () => {
  const h = (day: number) => berg.lampSpot(day)[1]
  for (let day = 1; day < 60; day++) assert.ok(h(day) < h(day - 1) + 0.6, `Tag ${day} liegt höher als Tag ${day - 1}`)
  assert.ok(h(10) > CLOUD, "Tag 10 liegt schon in den Wolken")
  assert.ok(h(25) < CLOUD, "Tag 25 liegt noch über den Wolken")
})
