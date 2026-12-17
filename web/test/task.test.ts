import assert from "node:assert/strict"
import { test } from "node:test"
import type { Local, Reminder } from "../src/data.ts"
import { localDay, readDateTime, yesterday } from "../src/dates.ts"
import { changes, fromReminder, isOnToday, sortReminders, type Patch, type Task } from "../src/task.ts"

const NOW = Date.parse("2026-12-03T22:30:00Z") // 23:30 in Berlin
const reminder: Reminder = { id: "a", title: "Write", list: "Arbeit", notes: "", due: "2026-12-03T08:00:00Z", completed: null, priority: 0 }
const task = fromReminder(reminder, { focusedMinutes: 10, session: null }, 0)

/** Plays a patch through what is stored (Erinnerungen plus the garden's file) and back, as a reload would. */
const roundTrip = (t: Task, patch: Patch) => {
  const next = { ...t, ...patch }
  const r: Reminder = { ...reminder, completed: next.status === "Done" ? new Date(NOW).toISOString() : null }
  const local: Local = { status: next.status, focusedMinutes: next.focusedMinutes, session: next.session }
  return fromReminder(r, local, 0)
}

test("a reminder becomes a task with its list as area and the garden's minutes", () => {
  assert.deepEqual([task.key, task.title, task.area, task.status, task.focusedMinutes], ["a", "Write", "Arbeit", "In progress", 10])
  assert.equal(fromReminder({ ...reminder, title: "  " }, undefined, 0).title, "Ohne Titel")
  assert.equal(fromReminder(reminder, undefined, 0).status, "Not started")
})

test("start, pause, resume and complete survive a reload", () => {
  let t = roundTrip(task, changes.start(task, 25, NOW))
  assert.equal(t.status, "In progress")
  assert.equal(t.session?.startedMs, NOW)
  t = roundTrip(t, changes.pause(t, NOW + 65_000))
  assert.deepEqual(t.session, { state: "Paused", minutes: 25, seconds: 65, startedMs: null })
  t = roundTrip(t, changes.resume(t, NOW + 600_000))
  t = roundTrip(t, changes.complete(t, NOW + 655_000))
  assert.equal(t.status, "Done")
  assert.equal(t.session, null)
  assert.equal(t.focusedMinutes, 12) // 10 before + 120 s now
})

test("a reminder ticked off in Erinnerungen drops its running timer", () => {
  const running = roundTrip(task, changes.start(task, 25, NOW))
  const done = fromReminder({ ...reminder, completed: new Date(NOW).toISOString() }, { focusedMinutes: 10, session: running.session }, 0)
  assert.deepEqual([done.status, done.session], ["Done", null])
  assert.deepEqual(done.completed, { day: "2026-12-03", time: "23:30" })
})

test("starting another session keeps the minutes of the finished one", () => {
  const t = roundTrip(task, changes.start(task, 1, NOW))
  assert.equal(changes.start(t, 25, NOW + 90_000).focusedMinutes, 11)
})

test("reopening clears the completion and keeps the focus time", () => {
  const done = roundTrip(task, changes.complete(task, NOW))
  const t = roundTrip(done, changes.reopen(done))
  assert.deepEqual([t.status, t.completed, t.focusedMinutes], ["In progress", null, 10])
})

test("Heute is sorted overdue first, then by time and priority", () => {
  const list = sortReminders([
    { ...reminder, id: "late", due: "2026-12-03T15:00:00Z" },
    { ...reminder, id: "old", due: "2026-12-01T08:00:00Z" },
    { ...reminder, id: "urgent", due: "2026-12-03T15:00:00Z", priority: 1 },
  ])
  assert.deepEqual(list.map((r) => r.id), ["old", "urgent", "late"])
})

test("days are Berlin days, near midnight and across both date formats", () => {
  assert.equal(localDay(new Date("2026-12-03T23:30:00Z")), "2026-12-04")
  assert.deepEqual(readDateTime("2026-12-03T23:30:00.000Z"), { day: "2026-12-04", time: "00:30" })
  assert.deepEqual(readDateTime("2026-12-03T08:40:00"), { day: "2026-12-03", time: "08:40" })
  assert.equal(yesterday("2026-03-01"), "2026-02-28")
})

test("Heute keeps open tasks and drops ones finished on another day", () => {
  assert.equal(isOnToday(task, "2026-12-03"), true)
  const done = { ...task, status: "Done" as const, completed: { day: "2026-12-02", time: "10:00" } }
  assert.equal(isOnToday(done, "2026-12-03"), false)
})
