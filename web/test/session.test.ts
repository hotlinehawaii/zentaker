import assert from "node:assert/strict"
import { test } from "node:test"
import { bankedMinutes, clock, elapsedSeconds, pause, phase, remainingSeconds, resume, settle, start } from "../src/session.ts"

const T0 = 1_796_300_000_000
const at = (s: number) => T0 + s * 1000

test("a running session counts from its saved start, not from ticks", () => {
  const s = start(25, T0)
  assert.equal(remainingSeconds(s, T0), 1500)
  assert.equal(remainingSeconds(s, at(61.4)), 1439)
})

test("a session read back from the row after a reload shows the right time", () => {
  const row = JSON.parse(JSON.stringify(start(25, T0)))
  assert.equal(clock(remainingSeconds(row, at(600))), "15:00")
})

test("pausing freezes the second on screen; time away does not count", () => {
  const paused = pause(start(25, T0), at(90.9))
  assert.deepEqual(paused, { state: "Paused", minutes: 25, seconds: 90, startedMs: null })
  assert.equal(remainingSeconds(paused, at(90.9)), remainingSeconds(start(25, T0), at(90.9)))
  assert.equal(remainingSeconds(paused, at(9000)), 1410)
})

test("pause and resume accumulate", () => {
  let s = pause(start(1, T0), at(20))
  s = resume(s, at(500))
  assert.equal(remainingSeconds(s, at(510)), 30)
  s = pause(s, at(510))
  assert.equal(s.seconds, 30)
  assert.equal(phase(resume(s, at(600)), at(630)), "Finished")
})

test("reaching zero while away finishes and never goes past the length", () => {
  const s = start(1, T0)
  assert.equal(phase(s, at(59.9)), "Running")
  assert.equal(phase(s, at(60)), "Finished")
  assert.equal(remainingSeconds(s, at(99_999)), 0)
  assert.deepEqual(settle(s, at(99_999)), { state: "Finished", minutes: 1, seconds: 60, startedMs: null })
  assert.equal(pause(s, at(99_999)).state, "Finished")
})

test("settling twice, or before zero, changes nothing", () => {
  const s = start(1, T0)
  assert.equal(settle(s, at(30)), s)
  assert.deepEqual(settle(settle(s, at(60)), at(70)), settle(s, at(60)))
})

test("a device clock behind the one that started the session stays at full length", () => {
  assert.equal(elapsedSeconds(start(25, T0), at(-40)), 0)
})

test("minutes are banked to one decimal on top of earlier sessions", () => {
  assert.equal(bankedMinutes(0, start(1, T0), at(300)), 1)
  assert.equal(bankedMinutes(0, start(25, T0), at(43)), 0.7)
  assert.equal(bankedMinutes(25, pause(start(25, T0), at(750)), at(9999)), 37.5)
  assert.equal(bankedMinutes(12, null, T0), 12)
})
