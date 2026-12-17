// Der Zen-Modus: hinsetzen ohne Aufgabe. Ende, offen, Fortsetzen nach einem Neustart; kein Baum, die Serie bleibt.
import assert from "node:assert/strict"
import { test } from "node:test"
import { streak, type Tree } from "../src/grove.ts"
import { readZen, sitDown, zenClock, standUp, zenElapsed, zenEndMs, zenLeft, zenPause, zenPhase, zenResume, zenStale, zenStart, ZEN_LENGTHS } from "../src/zen.ts"
import { builtWorlds } from "../src/scene/worlds/index.ts"
import { seatView } from "../src/scene/world.ts"
import type { Store } from "../src/data.ts"

;(globalThis as unknown as Record<string, unknown>).window ??= {}
;(globalThis as unknown as Record<string, unknown>).location ??= { search: "" }
const { readFile, toFile } = await import("../src/data.ts")

const T0 = Date.UTC(2026, 11, 15, 12, 0, 0)
const s = (n: number) => T0 + n * 1000

test("lengths for a pause: 5, 10, 25, 50", () => assert.deepEqual([...ZEN_LENGTHS], [5, 10, 25, 50]))

test("with a length: the time runs down, ends at zero and stays seated, finished", () => {
  const z = zenStart(10, T0)
  assert.equal(zenPhase(z, s(0)), "Running")
  assert.equal(zenLeft(z, s(90)), 510)
  assert.equal(zenPhase(z, s(599)), "Running")
  assert.equal(zenPhase(z, s(600)), "Finished")
  assert.equal(zenLeft(z, s(5000)), 0)
  assert.equal(zenElapsed(z, s(5000)), 600)
  assert.equal(zenEndMs(z), s(600))
})

test("open: no end, the time counts up, it never finishes by itself", () => {
  const z = zenStart(null, T0)
  assert.equal(zenLeft(z, s(100)), null)
  assert.equal(zenElapsed(z, s(100)), 100)
  assert.equal(zenPhase(z, s(6 * 3600)), "Running")
  assert.equal(zenEndMs(z), null)
  assert.equal(zenStale(z, s(6 * 3600)), false)
})

test("pausing keeps the whole seconds, resuming goes on from there", () => {
  const z = zenPause(zenStart(5, T0), s(61.7))
  assert.deepEqual([z.state, z.seconds, z.startedMs], ["Paused", 61, null])
  assert.equal(zenLeft(z, s(1000)), 239, "a pause does not run down")
  const r = zenResume(z, s(1000))
  assert.equal(zenLeft(r, s(1010)), 229)
  assert.equal(zenPhase(r, s(1000 + 239)), "Finished")
  assert.equal(zenEndMs(r), s(1239))
})

test("after a restart the sitting goes on where the clock says; one long over is not taken up again", () => {
  const stored = JSON.parse(JSON.stringify(zenStart(25, T0)))
  const back = readZen(stored)!
  assert.equal(zenLeft(back, s(600)), 900)
  assert.equal(zenStale(back, s(1500 + 600)), false)
  assert.equal(zenStale(back, s(1500 + 3601)), true)
})

const tree = (day: string, key: string): Tree => ({ page: key, key, name: key, species: "Ahorn", seed: 1, day, time: "09:00", minutes: 25, growth: 1, finished: true, waterings: 0, wateredOn: null, task: null })

test("sitting down and standing up plant no tree and leave tasks and the streak as they were", () => {
  const trees = [tree("2026-12-13", "a"), tree("2026-12-14", "b")]
  const before: Store = { version: 1, tasks: { x: { focusedMinutes: 3, session: null } }, trees, impulse: { seed: 7, n: 2, key: "2026-12-15" } }
  const sat = sitDown(before, 10, T0, true)
  assert.equal(sat.trees, before.trees)
  assert.equal(sat.tasks, before.tasks)
  assert.deepEqual(sat.zen, zenStart(10, T0))
  assert.equal(sat.impulse!.n, 3, "a new sentence or quote greets you on the seat")
  assert.deepEqual(sitDown(before, null, T0, false).impulse, before.impulse, "impulses off: nothing changes there")
  const up = standUp({ ...sat, zen: zenPause(sat.zen!, s(600)) })
  assert.equal("zen" in up, false)
  assert.equal(up.trees, before.trees)
  assert.deepEqual(streak(up.trees, "2026-12-15"), streak(before.trees, "2026-12-15"))
  assert.deepEqual(streak(sat.trees, "2026-12-15"), streak(before.trees, "2026-12-15"))
})

test("garten.json: the sitting is read and written back; a sitting in an unknown shape stays exactly as it was", () => {
  const sitting = { state: "Running", minutes: null, seconds: 30, startedMs: T0, later: "kept" }
  const raw = { version: 1, tasks: {}, trees: [], zen: sitting, other: { a: 1 } }
  const { store, kept } = readFile(raw)
  assert.deepEqual(store.zen, sitting)
  assert.deepEqual(toFile(store, kept), raw)
  const odd = { version: 1, tasks: {}, trees: [], zen: { state: "Sitting", minutes: "ten" } }
  const r = readFile(odd)
  assert.equal(r.store.zen, undefined)
  assert.deepEqual(toFile(r.store, r.kept).zen, odd.zen)
  // Standing up writes the file without the sitting, everything else unchanged.
  const out = toFile(standUp(store), kept)
  assert.equal("zen" in out, false)
  assert.deepEqual(out.other, { a: 1 })
})

test("readZen turns down what is not a sitting", () => {
  for (const bad of [null, 1, "x", [], { state: "Running", minutes: 10, seconds: 0, startedMs: null }, { state: "Paused", minutes: 0, seconds: 0, startedMs: null },
    { state: "Paused", minutes: 10, seconds: -1, startedMs: null }, { state: "Finished", minutes: 10, seconds: 600, startedMs: null }])
    assert.equal(readZen(bad), null, JSON.stringify(bad))
  assert.ok(readZen({ state: "Paused", minutes: null, seconds: 12, startedMs: null }))
})

test("every world has a zen seat, above the ground and out of the water", () => {
  for (const w of builtWorlds()) {
    assert.ok(w.zen, `${w.id} has a seat`)
    const v = seatView(w, w.zen!)
    for (const n of [...v.eye, ...v.at, v.fov]) assert.ok(Number.isFinite(n), w.id)
    const ground = w.height(v.eye[0], v.eye[2])
    if (w.zen!.y === undefined) assert.ok(v.eye[1] - ground > 0.5 && v.eye[1] - ground < 2, `${w.id}: eye ${(v.eye[1] - ground).toFixed(2)} above the ground`)
    if (w.water) assert.ok(v.eye[1] > w.water.level + 0.4, `${w.id}: eye above the water`)
    assert.ok(v.at[1] < v.eye[1] + 1 && v.at[1] > v.eye[1] - 3, `${w.id}: looking out, not into the sky or the ground`)
  }
})

test("am See sitzt man auf dem Steg: sein Kopf liegt unter dem Auge, über dem Wasser, unten im Bild; nur der See hat ihn", () => {
  const see = builtWorlds().find((w) => w.id === "see")!
  const v = seatView(see, see.zen!), wood = see.seatProps!()
  const planks = wood.filter((p) => p.kind === "log" && p.radius < 0.05)
  assert.ok(planks.length > 8, "Latten")
  for (const p of planks) {
    assert.ok(v.eye[1] - p.y! > 0.5 && v.eye[1] - p.y! < 1, "Auge sitzend über den Latten")
    assert.ok(p.y! > see.water!.level + 0.3, "Latten über dem Wasser")
  }
  // Rechts vor dem Sitz (in Blickrichtung und rechts davon) liegt Steg, so weit vorn, dass ihn der untere Bildrand trifft.
  const yaw = (see.zen!.yaw * Math.PI) / 180, below = (-see.zen!.pitch * Math.PI) / 180 + v.fov / 2
  const near = (v.eye[1] - planks[0].y!) / Math.tan(below)
  const ahead = planks.map((p) => (p.x - v.eye[0]) * Math.sin(yaw) - (p.z - v.eye[2]) * Math.cos(yaw))
  assert.ok(Math.max(...ahead) > near, "Steg unten im Bild")
  for (const w of builtWorlds()) if (w.id !== "see") assert.equal(w.seatProps, undefined, `${w.id} ohne Steg am Sitz`)
})

test("an open sitting from long ago is over after a restart; the seat shows hours once there are any", () => {
  assert.equal(zenStale(zenStart(null, T0), s(11 * 3600)), false)
  assert.equal(zenStale(zenStart(null, T0), s(13 * 3600)), true)
  assert.equal(zenClock(59 * 60 + 5), "59:05")
  assert.equal(zenClock(3600 + 62), "1:01:02")
})

test("a sitting in an unreadable shape is replaced by a new one and does not come back after standing up", async () => {
  const sent: { id: number; op: string; args: Record<string, unknown> }[] = []
  const win: Record<string, unknown> = { webkit: { messageHandlers: { zen: { postMessage: (m: (typeof sent)[number]) => sent.push(m) } } } }
  ;(globalThis as unknown as Record<string, unknown>).window = win
  ;(globalThis as unknown as Record<string, unknown>).location = { search: "" }
  const data = await import("../src/data.ts?zen-shape")
  const w = win as { __zenReply: (id: number, ok: boolean, p: unknown) => void; __zenPush: (p: unknown) => void }
  w.__zenPush({ access: "granted", store: { version: 1, tasks: {}, trees: [], zen: { state: "Sitting" } } })
  const tick = () => new Promise((r) => setImmediate(r))
  const write = async (f: (s: Store) => Store) => { const p = data.writeStore(f); await tick(); const m = sent.at(-1)!; w.__zenReply(m.id, true, true); await p; return m.args.store as Record<string, unknown> }
  assert.deepEqual((await write((x) => x)).zen, { state: "Sitting" }, "kept while nobody sits")
  assert.equal(((await write((x) => sitDown(x, 5, T0, false))).zen as { minutes: number }).minutes, 5)
  assert.equal("zen" in (await write(standUp)), false)
})

test("on the seat only calm texts: at least eight, and sitting down brings one; the world is kept", async () => {
  const { CALM, impulseAt, impulseById, isCalm, nextCalm } = await import("../src/impulses.ts")
  assert.ok(CALM.size >= 8)
  for (const id of CALM) assert.ok(impulseById(id), id)
  for (let seed = 1; seed < 40; seed++) {
    const st = nextCalm({ seed, n: 0, key: "k" })
    assert.ok(isCalm(impulseAt(seed, st.n)), String(seed))
    assert.ok(st.n > 0)
  }
  const sat = sitDown({ version: 1, tasks: {}, trees: [], impulse: { seed: 3, n: 0, key: "k" } }, 10, T0, true, "berg")
  assert.ok(isCalm(impulseAt(3, sat.impulse!.n)))
  assert.equal(sat.world, "berg")
})
