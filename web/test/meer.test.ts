// Die Welt am Meer: TypeScript und GLSL müssen dasselbe Gelände beschreiben, sonst stehen Bäume in der Luft.
import assert from "node:assert/strict"
import { test } from "node:test"
import { meer, pathDX, shoreOf } from "../src/scene/worlds/meer.ts"

/** Runs the GLSL land chunk as JavaScript: it only uses scalar maths, a vec2 p and smoothstep. */
type Land = { pathX: (z: number) => number; pathDX: (z: number) => number; shoreOf: (z: number) => number; land: (x: number, z: number) => number }
function glslLand(src: string): Land {
  const js = src
    .replace(/float (\w+)\(float z\)\{/g, "function $1(z){")
    .replace(/float land\(vec2 p\)\{/, "function land(px,py){ const p={x:px,y:py};")
    .replace(/\bfloat /g, "let ")
    .replace(/\b(\d+\.\d*)\b/g, "$1")
    .replace(/\b(sin|cos|abs|max|min|exp|pow)\(/g, "Math.$1(")
  // eslint-disable-next-line no-new-func
  const make = new Function(`function smoothstep(a,b,x){ const t=Math.min(1,Math.max(0,(x-a)/(b-a))); return t*t*(3-2*t) }\n${js}\nreturn { pathX, pathDX, shoreOf, land }`)
  return make() as Land
}

test("Gelände am Meer ist in TypeScript und GLSL gleich", () => {
  const g = glslLand(meer.glsl.land)
  for (let z = -300; z <= 40; z += 3.7)
    for (let x = -60; x <= 60; x += 2.3) {
      assert.ok(Math.abs(g.pathX(z) - meer.pathX(z)) < 1e-9, `pathX bei ${z}`)
      assert.ok(Math.abs(g.pathDX(z) - pathDX(z)) < 1e-9, `pathDX bei ${z}`)
      assert.ok(Math.abs(g.shoreOf(z) - shoreOf(z)) < 1e-9, `shoreOf bei ${z}`)
      assert.ok(Math.abs(g.land(x, z) - meer.height(x, z)) < 1e-6, `land bei ${x}, ${z}`)
    }
})

test("Bäume und Laternen am Meer stehen auf trockenem Land, rechts nicht im Wasser", () => {
  for (let day = 0; day < 60; day++) {
    for (let i = 0; i < 9; i++) {
      const [x, y, z] = meer.treeSpot(day, i, 1000 + day * 13 + i)
      assert.ok(y > 0.4, `Baum ${day}/${i} steht zu tief (${y.toFixed(2)})`)
      assert.ok(x - meer.pathX(z) < 9, `Baum ${day}/${i} steht am Wasser`)
    }
    assert.ok(meer.lampSpot(day)[1] > 1, `Laterne ${day} auf dem Bohlenweg`)
  }
})

test("pathDX ist die Steigung von pathX", () => {
  for (let z = -200; z < 20; z += 7.3) assert.ok(Math.abs((meer.pathX(z + 1e-4) - meer.pathX(z - 1e-4)) / 2e-4 - pathDX(z)) < 1e-6)
})

test("jede GLSL-Funktion der Meer-Welt ist nur einmal definiert", () => {
  // The water chunk goes into waterFS only, where surface is not; every other chunk may meet every other.
  const { water, ...rest } = meer.glsl
  for (const all of [Object.values(rest).join("\n"), [meer.glsl.land, water ?? ""].join("\n")]) {
    // Blocks behind an include guard may appear in two chunks of one shader; the guard keeps one.
    const once = all.replace(/#ifndef (\w+)[\s\S]*?#endif/g, "")
    const names = [...once.matchAll(/^(?:float|vec2|vec3|vec4|void)\s+(\w+)\s*\(/gm)].map((m) => m[1])
    assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [])
  }
  const every = Object.values(meer.glsl).join("\n")
  for (const f of ["horizon", "surface", "blade", "waterSlope", "waterColour"]) assert.ok(every.includes(` ${f}(`), f)
})

test("kein Zeilenkommentar verschluckt GLSL-Code", () => {
  // A // comment in the middle of a line silently swallows the statements after it (this broke the water once).
  for (const [name, src] of Object.entries(meer.glsl))
    for (const line of (src ?? "").split("\n")) {
      const at = line.indexOf("//")
      if (at >= 0) assert.ok(!/(float|vec[234]|return|if|for)\b[^;]*;/.test(line.slice(at)), `${name}: ${line.trim().slice(0, 90)}`)
    }
})

// Without a browser in the test run the shaders cannot be compiled here, so this checks what broke them before:
// a name defined twice in one shader, unbalanced brackets, a reserved word used as a name, a guard left open.
const RESERVED = ["patch", "sample", "subroutine", "common", "partition", "active", "filter", "image", "sizeof", "cast", "namespace", "using",
  "input", "output", "noinline", "volatile", "public", "static", "extern", "external", "interface", "long", "short", "double", "half", "fixed",
  "unsigned", "superp", "goto", "class", "union", "enum", "typedef", "template", "this", "resource", "buffer", "shared", "coherent", "readonly", "writeonly"]

/** Keeps each #ifndef block only the first time its name is met, as the GLSL preprocessor does, and drops comments. */
function preprocess(src: string): string {
  const seen = new Set<string>()
  const out: string[] = []
  const skip: boolean[] = []
  for (const line of src.split("\n")) {
    const t = line.trim()
    let m: RegExpMatchArray | null
    if ((m = t.match(/^#ifndef (\w+)/))) { skip.push(seen.has(m[1]) || skip.includes(true)); continue }
    if ((m = t.match(/^#define (\w+)/)) && !t.includes(" ", 8 + m[1].length)) { if (!skip.includes(true)) seen.add(m[1]); continue }
    if (t.startsWith("#endif")) { skip.pop(); continue }
    if (!skip.includes(true)) out.push(line)
  }
  assert.equal(skip.length, 0, "an #ifndef without #endif")
  return out.join("\n").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, "")
}

test("die Meer-Shader sind in sich stimmig (Klammern, Namen, reservierte Wörter, Include-Schutz)", async () => {
  const { forWorld } = await import("../src/scene/shaders.ts")
  const shaders = forWorld(meer.glsl, meer.moonFrom ?? 0) as Record<string, string>
  for (const [name, raw] of Object.entries(shaders)) {
    const src = preprocess(raw)
    for (const [open, close] of [["(", ")"], ["{", "}"], ["[", "]"]] as const)
      assert.equal(src.split(open).length, src.split(close).length, `${name}: ${open}${close} unbalanced`)
    const defs = [...src.matchAll(/\b(?:float|int|bool|void|vec[234]|mat[234])\s+(\w+)\s*\(([^)]*)\)\s*\{/g)].map((m) => `${m[1]}(${m[2].replace(/\s+/g, " ").trim()})`)
    assert.deepEqual(defs.filter((d, i) => defs.indexOf(d) !== i), [], `${name}: a function is defined twice`)
    for (const w of RESERVED) assert.ok(!new RegExp(`\\b(?:float|int|bool|vec[234])\\s+${w}\\b`).test(src), `${name}: reserved word ${w} used as a name`)
  }
})
