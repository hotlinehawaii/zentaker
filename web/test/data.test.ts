// Die Gartendatei: erst schreiben, wenn sie gelesen ist; Kaputtes und Unbekanntes bleibt erhalten; Entfernen nur ausdrücklich.
import assert from "node:assert/strict"
import { mock, test } from "node:test"
import { t } from "../src/i18n.ts"

type Msg = { id: number; op: string; args: Record<string, unknown> }
type G = Record<string, unknown>
let fresh = 0

/** A fresh copy of data.ts on a page with the Mac's message handler (or with ?sample). */
async function load(search = "", bridge = true) {
  const sent: Msg[] = []
  const win: Record<string, unknown> = bridge ? { webkit: { messageHandlers: { zen: { postMessage: (m: Msg) => sent.push(m) } } } } : {}
  ;(globalThis as unknown as G).window = win
  ;(globalThis as unknown as G).location = { search }
  const data = await import(`../src/data.ts?case=${++fresh}`)
  const w = win as { __zenReply: (id: number, ok: boolean, p: unknown) => void; __zenPush: (p: unknown) => void }
  return { data, sent, reply: w.__zenReply, push: w.__zenPush }
}
const tick = () => new Promise((r) => setImmediate(r))

const oldTree = { key: "k", name: "Alt", species: "Ahorn", seed: 5, day: "2026-11-01", time: "09:00", minutes: 3, growth: 1, finished: true, waterings: 0, wateredOn: null, task: "a", page: "k" }

test("data.ts loads in Node without a page", async () => {
  const g = globalThis as unknown as G
  delete g.window
  delete g.location
  const data = await import(`../src/data.ts?case=${++fresh}`)
  assert.equal(data.isSample, true)
})

test("an older file is read as it is", async () => {
  const { data, push } = await load()
  push({ access: "granted", store: { version: 1, tasks: { a: { focusedMinutes: 4, session: null } }, trees: [oldTree] } })
  const s = data.snapshot().store
  assert.deepEqual(s.tasks, { a: { focusedMinutes: 4, session: null } })
  assert.deepEqual(s.trees, [oldTree])
  assert.equal("world" in s, false)
  assert.equal("own" in s, false)
})

test("a tree written by the newer garden has no page: the key stands in, so it can be watered", async () => {
  const { data, push } = await load()
  const { page: _none, ...newTree } = oldTree
  push({ access: "granted", store: { version: 1, tasks: {}, trees: [{ ...newTree, key: "n", wateredOn: null }] } })
  assert.equal(data.snapshot().store.trees[0].page, "n")
})

test("only the first push brings the stored state", async () => {
  const { data, push } = await load()
  push({ access: "unknown", store: { version: 1, tasks: {}, trees: [oldTree] } })
  push({ access: "granted", reminders: [{ id: "r", title: "R", list: "", notes: "", due: null, completed: null, priority: 0 }], store: { version: 1, tasks: {}, trees: [] } })
  const s = data.snapshot()
  assert.equal(s.store.trees.length, 1)
  assert.equal(s.reminders.length, 1)
  assert.equal(s.access, "granted")
})

test("no file yet still counts as read, with an empty garden", async () => {
  const { data, push } = await load()
  push({ access: "unknown", store: null })
  assert.deepEqual([data.snapshot().stored, data.snapshot().blocked, data.snapshot().store.trees.length], [true, null, 0])
})

test("writes go one after the other, each with the newest state", async () => {
  const { data, sent, reply, push } = await load()
  push({ access: "granted", store: { version: 1, tasks: {}, trees: [] } })
  const saves = () => sent.filter((m) => m.op === "save")
  const p1 = data.writeStore((s: { world?: string }) => ({ ...s, world: "see" }))
  assert.equal(data.snapshot().store.world, "see")
  const p2 = data.writeStore((s: object) => ({ ...s, world: "meer" }))
  assert.equal(data.snapshot().store.world, "meer")
  const p3 = data.writeStore((s: object) => ({ ...s, world: "berg" }))
  assert.equal(data.snapshot().store.world, "berg")
  await tick()
  assert.equal(saves().length, 1)
  reply(saves()[0].id, true, true)
  await p1
  await tick()
  assert.equal(saves().length, 2)
  reply(saves()[1].id, false, "voll")
  await assert.rejects(p2, { message: "voll" })
  await tick()
  assert.equal(saves().length, 3)
  assert.equal((saves()[2].args.store as { world: string }).world, "berg")
  reply(saves()[2].id, true, true)
  await p3
})

test("a garden that arrives after the start gave up replaces the stand-in, and nothing is written before", async () => {
  mock.timers.enable({ apis: ["setTimeout"] })
  try {
    const { data, sent, push } = await load()
    data.boot()
    assert.equal(sent.at(-1)!.op, "refresh")
    mock.timers.tick(15_000)
    await tick()
    const s = data.snapshot()
    assert.deepEqual([s.loaded, s.stored, s.store.trees.length], [true, false, 0])
    // Anything that writes now stays in memory and is refused: the empty stand-in never reaches the file.
    await assert.rejects(data.writeStore((x: object) => ({ ...x, world: "see" })))
    await tick()
    assert.equal(sent.some((m) => m.op === "save"), false)
    // The real garden comes late, with the answer to the Erinnerungen dialog.
    push({ access: "granted", store: { version: 1, tasks: { a: { focusedMinutes: 2, session: null } }, trees: [oldTree] } })
    const after = data.snapshot()
    assert.deepEqual([after.stored, after.failure, after.store.trees.length, "a" in after.store.tasks, after.store.world], [true, null, 1, true, undefined])
    const p = data.writeStore((x: object) => ({ ...x, world: "see" }))
    await tick()
    const save = sent.filter((m) => m.op === "save")
    assert.equal(save.length, 1)
    assert.equal((save[0].args.store as { trees: unknown[] }).trees.length, 1)
    assert.deepEqual(save[0].args.removes, {})
    void p.catch(() => undefined)
  } finally {
    mock.timers.reset()
  }
})

test("broken entries are skipped for the garden but kept in the file", async () => {
  const { data, sent, push, reply } = await load()
  const unknownKind = { ...oldTree, key: "m", species: "Moos" }
  const noDay = { key: "n", name: "Ohne Tag", species: "Ahorn", seed: 3 }
  const badOwn = { id: "own-b", title: "Ohne Datum" }
  push({
    access: "granted",
    store: {
      version: 1,
      trees: [oldTree, unknownKind, noDay, null, "Baum"],
      own: [{ id: "own-a", title: "Gut", day: "2026-12-01", completed: null }, badOwn, { id: 5 }],
      tasks: { a: { focusedMinutes: 2, session: null }, b: { focusedMinutes: "7", session: null }, c: { focusedMinutes: 1, session: { state: "Läuft" } } },
      settings: { source: "garden" },
    },
  })
  const s = data.snapshot().store
  assert.deepEqual(s.trees.map((x: { key: string }) => x.key), ["k"])
  assert.deepEqual(s.own.map((x: { id: string }) => x.id), ["own-a"])
  assert.deepEqual(Object.keys(s.tasks), ["a"])
  assert.equal(data.ownReminders(s).length, 1)
  const p = data.writeStore((x: object) => ({ ...x, world: "see" }))
  await tick()
  const file = sent.find((m) => m.op === "save")!.args.store as { trees: unknown[]; own: unknown[]; tasks: Record<string, unknown> }
  assert.deepEqual(file.trees, [oldTree, unknownKind, noDay, null, "Baum"])
  assert.deepEqual(file.own, [{ id: "own-a", title: "Gut", day: "2026-12-01", completed: null }, badOwn, { id: 5 }])
  assert.deepEqual(Object.keys(file.tasks).sort(), ["a", "b", "c"])
  reply(sent.find((m) => m.op === "save")!.id, true, true)
  await p
})

test("fields this version does not know travel back to the file", async () => {
  const { data, sent, push, reply } = await load()
  push({ access: "granted", store: { version: 2, tasks: {}, trees: [oldTree], notionToken: "x", garden: { mood: "still" }, settings: { lang: "de", theme: "dark", source: "reminders" } } })
  assert.equal("notionToken" in data.snapshot().store, false)
  const p = data.writeStore((x: object) => ({ ...x, world: "berg" }))
  await tick()
  const file = sent.find((m) => m.op === "save")!.args.store as Record<string, unknown>
  assert.equal(file.version, 2)
  assert.equal(file.notionToken, "x")
  assert.deepEqual(file.garden, { mood: "still" })
  assert.equal(file.world, "berg")
  assert.deepEqual([(file.settings as Record<string, unknown>).theme, (file.settings as Record<string, unknown>).lang, (file.settings as Record<string, unknown>).source], ["dark", "de", "reminders"])
  reply(sent.find((m) => m.op === "save")!.id, true, true)
  await p
})

test("a deliberate removal names exactly what goes", async () => {
  const { data, sent, push, reply } = await load()
  push({ access: "granted", store: { version: 1, tasks: {}, trees: [], own: [{ id: "own-a", title: "Weg", day: "2026-12-01", completed: null }], settings: { source: "garden" } } })
  const p = data.removeOwn("own-a")
  await tick()
  assert.equal(sent.at(-1)!.op, "save")
  assert.deepEqual(sent.at(-1)!.args.removes, { own: ["own-a"], tasks: ["own-a"] })
  reply(sent.at(-1)!.id, true, true)
  await p
})

test("main parts in a wrong shape block all writing and go back unchanged", async () => {
  const { data, sent, push } = await load()
  push({ access: "granted", store: { version: 1, trees: { a: oldTree }, tasks: [1, 2], own: [{ id: "own-a", title: "Gut", day: "2026-12-01", completed: null }] } })
  const s = data.snapshot()
  assert.deepEqual([s.stored, s.blocked, s.store.trees.length], [true, "damaged", 0])
  await assert.rejects(data.writeStore((x: object) => ({ ...x, world: "see" })))
  await tick()
  assert.equal(sent.some((m) => m.op === "save"), false)
  assert.ok(data.snapshot().refused)
  const file = data.toFile(data.snapshot().store, data.readFile({ version: 1, trees: { a: oldTree }, tasks: [1, 2] }).kept)
  assert.deepEqual([file.trees, file.tasks], [{ a: oldTree }, [1, 2]])
})

test("a file that cannot be read now blocks writing until a later push reads it", async () => {
  const { data, sent, push, reply } = await load()
  push({ access: "granted", store: null, storeUnreadable: true })
  assert.deepEqual([data.snapshot().stored, data.snapshot().blocked], [false, "unreadable"])
  // Planting and taking the tree away again must not reach the file.
  await assert.rejects(data.writeStore((x: { trees: unknown[] }) => ({ ...x, trees: [oldTree] })))
  await assert.rejects(data.writeStore((x: object) => ({ ...x, trees: [] }), { trees: ["k"] }))
  await tick()
  assert.equal(sent.some((m) => m.op === "save"), false)
  push({ access: "granted", store: { version: 1, tasks: {}, trees: [oldTree, { ...oldTree, key: "k2" }] } })
  assert.deepEqual([data.snapshot().stored, data.snapshot().blocked, data.snapshot().store.trees.length], [true, null, 2])
  const p = data.writeStore((x: object) => ({ ...x, world: "see" }))
  await tick()
  reply(sent.find((m) => m.op === "save")!.id, true, true)
  await p
  assert.equal(data.snapshot().refused, null)
})

test("a write the Mac turns down is told", async () => {
  const { data, sent, push, reply } = await load()
  push({ access: "granted", store: { version: 1, tasks: {}, trees: [oldTree] } })
  const p = data.writeStore((x: object) => ({ ...x, world: "see" }))
  await tick()
  reply(sent.find((m) => m.op === "save")!.id, false, "Der Garten hätte Einträge verloren.")
  await assert.rejects(p)
  assert.equal(data.snapshot().refused, "Der Garten hätte Einträge verloren.")
})

test("odd values set an entry aside instead of changing it", async () => {
  const { data } = await load()
  const read = data.readFile({
    version: 1,
    trees: [oldTree, { ...oldTree, key: "m", minutes: "40" }, { ...oldTree, key: "d", day: "2026-13-45" }, { ...oldTree, key: "o", day: "0001-01-01" }, { ...oldTree, key: "t", time: 900 }],
    own: [{ id: "own-a", title: "Gut", day: "2026-12-01", completed: "2026-12-02T08:00:00.000Z" }, { id: "own-b", title: "Kaputt", day: "2026-12-01", completed: "kaputt" }, { id: "own-c", title: "Zahl", day: "2026-12-01", completed: 5 }],
  })
  assert.deepEqual(read.store.trees.map((x: { key: string }) => x.key), ["k"])
  assert.equal(read.kept.trees.length, 4)
  assert.deepEqual(read.store.own.map((x: { id: string }) => x.id), ["own-a"])
  assert.equal(read.kept.own.length, 2)
  assert.equal(data.ownReminders(read.store).length, 1)
  assert.equal(data.pruneOwn(read.store, "2026-12-12"), read.store)
})

test("renaming a reminder goes to Erinnerungen and shows at once; an own task changes in the file", async () => {
  const { data, sent, push, reply } = await load()
  push({ access: "granted", store: { version: 1, tasks: {}, trees: [], own: [{ id: "own-a", title: "Alt", day: "2026-12-01", completed: null }] }, reminders: [{ id: "r1", title: "Brot", list: "", notes: "", due: null, completed: null, priority: 0 }] })
  const p = data.renameTask("r1", "  Brot und Butter ")
  assert.deepEqual([sent.at(-1)!.op, sent.at(-1)!.args], ["rename", { id: "r1", title: "Brot und Butter" }])
  reply(sent.at(-1)!.id, true, true)
  await p
  assert.equal(data.snapshot().reminders[0].title, "Brot und Butter")
  const before = sent.length
  await data.renameTask("r1", "   ")
  assert.equal(sent.length, before)
  const q = data.renameTask("own-a", "Neu")
  await tick()
  assert.equal(sent.at(-1)!.op, "save")
  assert.equal(data.snapshot().store.own[0].title, "Neu")
  reply(sent.at(-1)!.id, true, true)
  await q
  const r = data.renameTask("r1", "Weg")
  reply(sent.at(-1)!.id, false, "Diese Erinnerung gibt es nicht mehr.")
  await assert.rejects(r, { message: "Diese Erinnerung gibt es nicht mehr." })
  assert.equal(data.snapshot().reminders[0].title, "Brot und Butter")
})

test("deleting a reminder goes to Erinnerungen, forgets its timer state and leaves the trees", async () => {
  const { data, sent, push, reply } = await load()
  push({ access: "granted", store: { version: 1, tasks: { r1: { focusedMinutes: 12, session: null } }, trees: [{ ...oldTree, task: "r1" }] }, reminders: [{ id: "r1", title: "Brot", list: "", notes: "", due: null, completed: null, priority: 0 }] })
  const p = data.deleteReminder("r1")
  assert.deepEqual([sent.at(-1)!.op, sent.at(-1)!.args], ["delete", { id: "r1" }])
  reply(sent.at(-1)!.id, true, true)
  await tick()
  const save = sent.at(-1)!
  assert.equal(save.op, "save")
  assert.deepEqual(save.args.removes, { tasks: ["r1"] })
  reply(save.id, true, true)
  await p
  const s = data.snapshot()
  assert.deepEqual([s.reminders.length, "r1" in s.store.tasks, s.store.trees.length], [0, false, 1])
})

test("undoing a planting names the tree it takes away", async () => {
  const { data, sent, push, reply } = await load()
  push({ access: "granted", store: { version: 1, tasks: {}, trees: [oldTree, { ...oldTree, key: "k2" }] } })
  const p = data.removeTree("k2")
  await tick()
  assert.deepEqual(sent.at(-1)!.args.removes, { trees: ["k2"] })
  assert.deepEqual((sent.at(-1)!.args.store as { trees: { key: string }[] }).trees.map((x) => x.key), ["k"])
  reply(sent.at(-1)!.id, true, true)
  await p
})

test("adding an own task tidies old done ones away and names them", async () => {
  const { data, sent, push, reply } = await load()
  const today = new Date()
  const old = new Date(today.getTime() - 90 * 86400000).toISOString()
  push({ access: "granted", store: { version: 1, tasks: { "own-old": { focusedMinutes: 5, session: null } }, trees: [], settings: { source: "garden" },
    own: [{ id: "own-old", title: "Alt", day: "2026-01-01", completed: old }, { id: "own-new", title: "Offen", day: "2026-12-01", completed: null }] } })
  const p = data.addTask("Neu")
  await tick()
  const save = sent.at(-1)!
  assert.deepEqual(save.args.removes, { own: ["own-old"], tasks: ["own-old"] })
  assert.deepEqual((save.args.store as { own: { title: string }[] }).own.map((o) => o.title), ["Offen", "Neu"])
  reply(save.id, true, true)
  await p
})

test("the first push alone writes nothing", async () => {
  const { sent, push } = await load()
  push({ access: "granted", store: { version: 1, tasks: {}, trees: [oldTree], own: [{ id: "own-old", title: "Alt", day: "2026-01-01", completed: "2026-01-02T08:00:00.000Z" }] } })
  await tick()
  assert.equal(sent.some((m) => m.op === "save"), false)
})

test("the impulse is kept in the file; one in an odd shape goes back as it was", async () => {
  const { data } = await load()
  const good = data.readFile({ version: 1, impulse: { seed: 3, n: 2, key: "2026-12-14" } })
  assert.deepEqual(good.store.impulse, { seed: 3, n: 2, key: "2026-12-14" })
  const odd = data.readFile({ version: 1, impulse: "kaputt" })
  assert.equal(odd.store.impulse, undefined)
  assert.equal(data.toFile(odd.store, odd.kept).impulse, "kaputt")
})

test("the sample garden counts as read, so its changes can be tried", async () => {
  const { data } = await load("?sample", false)
  data.boot()
  const s = data.snapshot()
  assert.deepEqual([s.loaded, s.stored, s.blocked], [true, true, null])
  await data.writeStore((x: object) => ({ ...x, world: "see" }))
  assert.equal(data.snapshot().refused, null)
})

test("a write queued before a removal carries that removal too, so the Mac does not turn it down", async () => {
  const { data, sent, push, reply } = await load()
  push({ access: "granted", store: { version: 1, tasks: {}, trees: [oldTree, { ...oldTree, key: "k2" }] } })
  const saves = () => sent.filter((m) => m.op === "save")
  const a = data.writeStore((x: object) => ({ ...x, world: "see" }))
  const b = data.writeStore((x: object) => ({ ...x, world: "meer" }))
  const c = data.removeTree("k2")
  await tick()
  // The first write goes out when its turn comes, with the state already without k2: it names it.
  assert.deepEqual(saves()[0].args.removes, { trees: ["k2"] })
  reply(saves()[0].id, false, "voll")
  await assert.rejects(a)
  await tick()
  // Turned down: the removal is still owed, so the next write names it again.
  assert.deepEqual(saves()[1].args.removes, { trees: ["k2"] })
  reply(saves()[1].id, true, true)
  await b
  await tick()
  assert.deepEqual(saves()[2].args.removes, {})
  reply(saves()[2].id, true, true)
  await c
  const d = data.writeStore((x: object) => ({ ...x, world: "berg" }))
  await tick()
  assert.deepEqual(saves()[3].args.removes, {})
  reply(saves()[3].id, true, true)
  await d
})

test("a newly chosen world replaces one stored in an odd shape", async () => {
  const { data } = await load()
  const read = data.readFile({ version: 1, world: 7 })
  assert.equal(data.toFile(read.store, read.kept).world, 7)
  assert.equal(data.toFile({ ...read.store, world: "see" }, read.kept).world, "see")
})
