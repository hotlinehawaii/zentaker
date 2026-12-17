// Die Impulse: jeder Text kommt einmal, bevor einer wiederkommt; der Wechsel folgt Tag, Stunde oder Aufgabe.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  advanceImpulse, GOETHE, impulseAt, impulseKey, linesOf, nextImpulse, OWN, readImpulse, round,
} from "../src/impulses.ts"
import { normalize } from "../src/data.ts"
import { readSettings } from "../src/settings.ts"
import { LANGS } from "../src/i18n.ts"

const ALL = [...OWN, ...GOETHE]

test("ids are unique and every text has all six languages, quotes their source in each", () => {
  assert.equal(new Set(ALL.map((i) => i.id)).size, ALL.length)
  for (const i of ALL) {
    for (const l of LANGS) {
      assert.ok(i.text[l]?.trim(), `${i.id} ${l}`)
      if (i.by) assert.ok(i.by[l]?.trim(), `source of ${i.id} ${l}`)
    }
    assert.equal(!!i.by, GOETHE.includes(i), `only the quotes carry a source: ${i.id}`)
  }
})

test("every text has short lines broken by sense, in every language", () => {
  for (const i of ALL) {
    for (const l of LANGS) {
      const text = i.text[l]
      assert.ok(!/\s\||\|\s/.test(text), `no space around a break: ${i.id} ${l}`)
      const lines = linesOf(text)
      assert.ok(lines.length <= 4, `at most four lines (index.css --q-tallest): ${i.id} ${l}`)
      assert.equal(lines[0].edge, "a", `the first line stands on the first edge, under the hanging mark: ${i.id} ${l}`)
      // one size for every line, so every line stays short; a Japanese sign is about twice as wide
      const most = l === "ja" ? 11 : 22
      for (const x of lines) assert.ok(x.text.length <= most && x.text.trim() === x.text && x.text, `line in ${i.id} ${l}: ${x.text}`)
    }
  }
})

test("each language keeps its own marks", () => {
  for (const i of ALL) {
    const { fr, es, ja } = i.text
    assert.ok(!/ [?!:;]/.test(fr), `French: a narrow no-break space before ? ! : ; in ${i.id}`)
    assert.ok(!/'/.test(Object.values(i.text).join("")), `typographic apostrophe in ${i.id}`)
    if (es.includes("?")) assert.ok(es.startsWith("¿"), `Spanish opens a question: ${i.id}`)
    if (es.includes("!")) assert.ok(es.startsWith("¡"), `Spanish opens an exclamation: ${i.id}`)
    assert.ok(!/[ ,.?!:;]/.test(ja), `Japanese: no spaces, full-width marks: ${i.id}`)
  }
})

test("German follows the house style: no dash as a pause, no comma before und", () => {
  for (const i of OWN) {
    assert.ok(!/[–—]/.test(i.text.de), i.id)
    assert.ok(!/,\s*und\b/.test(i.text.de.replace(/\|/g, " ")), i.id)
  }
})

test("one round holds every text once, a quote at every fourth place while quotes last", () => {
  const r = round(7, 0)
  assert.equal(r.length, ALL.length)
  assert.equal(new Set(r.map((i) => i.id)).size, ALL.length)
  for (let k = 3; k < GOETHE.length * 4; k += 4) assert.ok(r[k].by, `place ${k}`)
  assert.deepEqual(round(7, 0).map((i) => i.id), r.map((i) => i.id), "the same seed gives the same order")
  assert.notDeepEqual(round(7, 1).map((i) => i.id), r.map((i) => i.id), "the next round is shuffled anew")
})

test("no text repeats within a round, across the seam the order goes on", () => {
  const seen = new Set<string>()
  for (let n = 0; n < ALL.length; n++) seen.add(impulseAt(3, n).id)
  assert.equal(seen.size, ALL.length)
  assert.ok(impulseAt(3, ALL.length))
})

test("the key changes with the day, the hour or the task", () => {
  const at = new Date(2026, 11, 13, 9, 30)
  assert.equal(impulseKey("day", "2026-12-13", at, 2, "x"), "2026-12-13")
  assert.equal(impulseKey("hour", "2026-12-13", at, 2, "x"), "2026-12-13T09")
  assert.notEqual(impulseKey("task", "2026-12-13", at, 2, null), impulseKey("task", "2026-12-13", at, 2, "x"), "beginning a task")
  assert.equal(impulseKey("task", "2026-12-13", at, 2, "x"), impulseKey("task", "2026-12-13", at, 2, "x"), "the begun task stays the key after its timer ends")
  assert.notEqual(impulseKey("task", "2026-12-13", at, 2, null), impulseKey("task", "2026-12-13", at, 3, null), "checking one off")
  assert.notEqual(impulseKey("task", "2026-12-13", at, 0, null), impulseKey("task", "2026-12-14", at, 0, null), "at the latest the next day")
})

test("advancing: new state once, the same while the key holds, held still on request, one further on change", () => {
  const first = advanceImpulse(undefined, "a", false, () => 5)
  assert.deepEqual(first, { seed: 5, n: 0, key: "a" })
  assert.equal(advanceImpulse(first, "a", false, () => 9), first)
  assert.equal(advanceImpulse(first, "b", true, () => 9), first)
  assert.deepEqual(advanceImpulse(first, "b", false, () => 9), { seed: 5, n: 1, key: "b" })
  assert.deepEqual(nextImpulse(first), { seed: 5, n: 1, key: "a" })
})

test("stored state survives normalize; odd values fall away; old files load with the defaults", () => {
  assert.deepEqual(normalize({ impulse: { seed: 4, n: 2, key: "k" } }).impulse, { seed: 4, n: 2, key: "k" })
  assert.equal(normalize({ impulse: { seed: "x", n: 2, key: "k" } }).impulse, undefined)
  assert.equal(readImpulse({ seed: 1, n: -1, key: "k" }), undefined)
  const s = readSettings({ lang: "de" })
  assert.equal(s.impulses, true)
  assert.equal(s.impulseEvery, "day")
  assert.equal(readSettings({ impulseEvery: "week" }).impulseEvery, "day")
  assert.equal(readSettings({ impulses: false, impulseEvery: "task" }).impulses, false)
})
