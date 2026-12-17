// Die Sprachen: jedes Wort in jeder Sprache, und was der Mac auf Deutsch sagt, kommt übersetzt an.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { LANGS, setLang, t, wordsFor } from "../src/i18n.ts"

;(globalThis as unknown as Record<string, unknown>).window ??= {}
;(globalThis as unknown as Record<string, unknown>).location ??= { search: "" }
const { NATIVE_ERRORS, nativeError } = await import("../src/data.ts")

/** Every text of one language, functions called with sample values, keyed by path. */
function texts(v: unknown, path = "", out: Record<string, string> = {}): Record<string, string> {
  if (typeof v === "function") out[path] = String(v.length === 2 ? v(1, 5) : v(1))
  else if (Array.isArray(v)) v.forEach((x, i) => texts(x, `${path}[${i}]`, out))
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) texts(x, path ? `${path}.${k}` : k, out)
  else out[path] = String(v)
  return out
}

test("jede Sprache hat jeden Text, keiner ist leer", () => {
  const de = Object.keys(texts(wordsFor("de")))
  for (const l of LANGS) {
    const all = texts(wordsFor(l))
    assert.deepEqual(Object.keys(all), de, l)
    for (const [k, v] of Object.entries(all)) assert.ok(v.trim() && !v.includes("undefined"), `${l} ${k}`)
  }
})

test("im Französischen bricht vor : ; ? ! und in « » keine Zeile um", () => {
  for (const [k, v] of Object.entries(texts(wordsFor("fr")))) assert.ok(!/ [:;?!»]|« /.test(v), `fr ${k}: ${v}`)
})

test("die deutschen Fehlersätze des Macs stehen so in main.swift und kommen übersetzt an", () => {
  const swift = readFileSync(new URL("../../mac/main.swift", import.meta.url), "utf8")
  for (const sentence of Object.keys(NATIVE_ERRORS)) assert.ok(swift.includes(`"${sentence}"`), sentence)
  setLang("en")
  assert.equal(nativeError("Diese Erinnerung gibt es nicht mehr."), t().reminderGone)
  assert.equal(nativeError("Something from macOS."), "Something from macOS.")
  assert.equal(nativeError(""), t().notArrived)
  setLang("de")
})
