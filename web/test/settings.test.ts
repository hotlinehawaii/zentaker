import assert from "node:assert/strict"
import { test } from "node:test"
import { limit, readSettings } from "../src/settings.ts"

test("settings fall back to the defaults for missing or odd values", () => {
  assert.deepEqual(readSettings(undefined), { lang: "system", visible: 5, source: "reminders", adding: false, list: null, streak: true, clock: "off", menuBar: false, toured: false, coached: false, coachedPath: false, impulses: true, impulseEvery: "day" })
  assert.deepEqual(readSettings({ lang: "xx", visible: -2, source: "notion", adding: "ja" }), { lang: "system", visible: 5, source: "reminders", adding: false, list: null, streak: true, clock: "off", menuBar: false, toured: false, coached: false, coachedPath: false, impulses: true, impulseEvery: "day" })
  assert.deepEqual(readSettings({ impulses: false, impulseEvery: "task" }).impulses, false)
  assert.equal(readSettings({ impulseEvery: "task" }).impulseEvery, "task")
  assert.equal(readSettings({ impulseEvery: "week" }).impulseEvery, "day")
  assert.deepEqual(readSettings({ lang: "ja", visible: 0, source: "garden", adding: true, list: "abc", streak: false, clock: true, menuBar: true, toured: false, coached: false, coachedPath: false }), { lang: "ja", visible: 0, source: "garden", adding: true, list: "abc", streak: false, clock: "overview", menuBar: true, toured: false, coached: false, coachedPath: false, impulses: true, impulseEvery: "day" })
})

test("limit shows the first tasks and counts the rest", () => {
  const open = ["a", "b", "c", "d", "e", "f", "g"]
  assert.deepEqual(limit(open, 5, () => false), { shown: ["a", "b", "c", "d", "e"], hidden: 2 })
  assert.deepEqual(limit(open, 0, () => false), { shown: open, hidden: 0 })
  assert.deepEqual(limit(["a", "b"], 5, () => false), { shown: ["a", "b"], hidden: 0 })
})

test("a task with a running timer stays in view, in its place, and the list keeps its length", () => {
  const r = limit(["a", "b", "c", "d", "e", "f", "g"], 3, (x) => x === "f")
  assert.deepEqual(r, { shown: ["a", "b", "f"], hidden: 4 })
})

test("the clock can show in the focus view, the overview, both or nowhere", () => {
  assert.equal(readSettings({ clock: "focus" }).clock, "focus")
  assert.equal(readSettings({ clock: "both" }).clock, "both")
  assert.equal(readSettings({ clock: false }).clock, "off")
  assert.equal(readSettings({ clock: "anywhere" }).clock, "off")
})
