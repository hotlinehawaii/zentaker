import assert from "node:assert/strict"
import { test } from "node:test"
import { addDays, localDay, daysBetween } from "../src/dates.ts"
import { dayMinutes, growthNow, plantKey, seedFrom, speciesFor, streak, treeFor, unique, water, type Tree } from "../src/grove.ts"
import { pause, start } from "../src/session.ts"
import type { Task } from "../src/task.ts"

const T0 = Date.parse("2026-12-04T09:00:00Z")
const task = (over: Partial<Task> = {}): Task => ({
  key: "1a2b3c4d-0000-4000-8000-00000000abcd", title: "Write the opening", area: "Writing", note: "", order: 1,
  status: "In progress", focusedMinutes: 0, completed: null, session: null, ...over,
})
const day = (d: string, finished = true) => ({ day: d, finished })
const run = (last: string, n: number) => Array.from({ length: n }, (_, i) => day(addDays(last, -i)))

test("streak: twelve days up to yesterday, today still open", () => {
  assert.deepEqual(streak(run("2026-12-03", 12), "2026-12-04"), { days: 12, today: false, since: "2026-11-22" })
})
test("streak: the first finished task today makes it thirteen, a second one changes nothing", () => {
  const trees = [...run("2026-12-03", 12), day("2026-12-04")]
  assert.equal(streak(trees, "2026-12-04").days, 13)
  assert.equal(streak([...trees, day("2026-12-04")], "2026-12-04").days, 13)
})
test("streak: a gap ends the number, the trees behind it are untouched", () => {
  const trees = [...run("2026-12-03", 2), ...run("2026-11-30", 9)]
  assert.equal(streak(trees, "2026-12-04").days, 2)
  assert.equal(trees.length, 11)
})
test("streak: a missed yesterday means zero until today's first task", () => {
  assert.deepEqual(streak(run("2026-12-02", 5), "2026-12-04"), { days: 0, today: false, since: null })
  assert.equal(streak([...run("2026-12-02", 5), day("2026-12-04")], "2026-12-04").days, 1)
})
test("streak: a sapling from an early stop does not count as a finished day", () => {
  assert.equal(streak([...run("2026-12-03", 3), day("2026-12-04", false)], "2026-12-04").days, 3)
})
test("streak: empty grove", () => assert.equal(streak([], "2026-12-04").days, 0))

test("Berlin days: just before and after midnight, and across both clock changes", () => {
  assert.equal(localDay(new Date("2026-12-04T22:59:00Z")), "2026-12-04")
  assert.equal(localDay(new Date("2026-12-04T23:01:00Z")), "2026-12-05")
  assert.equal(addDays("2026-10-26", -1), "2026-10-25")
  assert.equal(addDays("2026-03-29", 1), "2026-03-30")
  assert.equal(daysBetween("2026-10-24", "2026-10-27"), 3)
  assert.equal(streak(run("2026-10-27", 6), "2026-10-27").days, 6)
})
test("a task finished at 00:30 Berlin belongs to the new day", () => {
  assert.equal(treeFor(task(), [], Date.parse("2026-12-04T23:30:00Z"), true).day, "2026-12-05")
})

test("growth: seed at the start, half way, and full at the end, for every length", () => {
  for (const m of [1, 10, 25, 50]) {
    const s = start(m, T0)
    assert.equal(growthNow(0, s, T0), 0)
    assert.equal(growthNow(0, s, T0 + m * 30000), 0.5)
    assert.equal(growthNow(0, s, T0 + m * 60000), 1)
    assert.equal(growthNow(0, s, T0 + m * 600000), 1)
  }
})
test("growth: finishing early lets the tree grow up, stopping early keeps it small", () => {
  const t = task({ session: { state: "Running", minutes: 1, seconds: 0, startedMs: T0 } })
  assert.equal(treeFor(t, [], T0 + 15000, true).growth, 1)
  assert.equal(treeFor(t, [], T0 + 15000, false).growth, 0.25)
})
test("growth: resting holds it still", () => {
  const p = pause(start(1, T0), T0 + 30000)
  assert.equal(growthNow(0, p, T0 + 30000), 0.5)
  assert.equal(growthNow(0, p, T0 + 9e6), 0.5)
})
test("growth: never goes backwards, and minutes from earlier today are a head start", () => {
  const s = start(10, T0)
  let last = -1
  for (let t = -5000; t < 700000; t += 5000) {
    const g = growthNow(10, s, T0 + t)
    assert.ok(g >= last && g <= 1)
    last = g
  }
  assert.equal(growthNow(10, s, T0), 0.5)
  assert.equal(last, 1)
})
test("stopping early keeps a smaller tree, finishing later grows the same one", () => {
  const t = task({ session: start(10, T0) })
  const sapling = treeFor(t, [], T0 + 150000, false)
  assert.equal(sapling.finished, false)
  assert.equal(sapling.growth, 0.25)
  assert.equal(sapling.minutes, 2.5)
  const saved = { ...sapling, page: "row-1" }
  const later = treeFor(task({ focusedMinutes: 2.5, session: start(10, T0 + 600000) }), [saved], T0 + 1200000, true)
  assert.deepEqual([later.page, later.key, later.seed, later.time], ["row-1", sapling.key, sapling.seed, sapling.time])
  assert.deepEqual([later.finished, later.growth, later.minutes], [true, 1, 12.5])
})
test("writing the tree and retrying after the reload gives the same numbers", () => {
  const t = task({ session: start(1, T0) })
  const first = treeFor(t, [], T0 + 60000, true)
  const again = treeFor(t, [{ ...first, page: "row-1" }], T0 + 90000, true)
  assert.deepEqual([again.minutes, again.growth, again.page], [first.minutes, first.growth, "row-1"])
})
test("minutes of earlier days stay with the earlier trees", () => {
  const old = { task: task().key, day: "2026-12-03", minutes: 25 } as Tree
  assert.equal(dayMinutes(task({ focusedMinutes: 30 }), [old], "2026-12-04"), 5)
  assert.equal(dayMinutes(task({ focusedMinutes: 0 }), [old], "2026-12-04"), 0)
})
test("finished without a timer still plants a young tree", () => {
  assert.equal(treeFor(task(), [], T0, true).growth, 0.38)
})

test("keys and seeds are stable; the same task always grows the same species", () => {
  assert.equal(plantKey("1a2b3c4d-0000-4000-8000-00000000abcd", "2026-12-04"), "1a2b3c4d00004000800000000000abcd:2026-12-04")
  assert.equal(seedFrom("a"), seedFrom("a"))
  assert.notEqual(seedFrom("a"), seedFrom("b"))
  assert.equal(speciesFor("Daily", "Sport gemacht?"), speciesFor("Andere Liste", " sport gemacht? "))
})
test("two rows with one key are shown as one tree", () => {
  const a = treeFor(task(), [], T0, true)
  assert.equal(unique([{ ...a, page: "1" }, { ...a, page: "2" }]).length, 1)
})
test("watering counts once a day", () => {
  const a = treeFor(task(), [], T0, true)
  const once = water(a, "2026-12-04")
  assert.equal(once.waterings, 1)
  assert.equal(water(once, "2026-12-04").waterings, 1)
  assert.equal(water(once, "2026-12-05").waterings, 2)
})
