// Everything the garden knows, in one place. In the app it comes from the Mac side
// (Apple Erinnerungen through EventKit, plus a small local file for timers and trees);
// in a plain browser, or with ?sample, it is a fixed set of sample tasks.
import { addDays, localDay } from "./dates.ts"
import { t } from "./i18n.ts"
import { readImpulse, type ImpulseState } from "./impulses.ts"
import { readSettings, type Settings } from "./settings.ts"
import { seedFrom, SPECIES, type Species, type Tree } from "./grove.ts"
import type { Session } from "./session.ts"
import type { Status } from "./task.ts"
import { readZen, type Zen } from "./zen.ts"

/** One reminder as the Mac side sends it. Dates are ISO strings. */
export type Reminder = {
  id: string
  title: string
  list: string
  notes: string
  due: string | null
  completed: string | null
  priority: number
}

/** What the garden adds to a reminder: the timer and the minutes already focused. */
export type Local = { status?: Status; focusedMinutes: number; session: Session | null }

/** A task kept only in the garden, for those who do not use Erinnerungen. day: when it was written down. */
export type Own = { id: string; title: string; day: string; completed: string | null }

/**
 * world: which world the garden stands in (scene/world.ts), the moss garden when missing.
 * settings: language, source and how many tasks show (settings.ts). own: the garden's own tasks.
 * impulse: which sentence or quote stands over the garden, and for which moment (impulses.ts).
 * zen: the sitting of the zen mode while it lasts, so a restart finds the seat again (zen.ts); gone after standing up.
 */
export type Store = { version: 1; tasks: Record<string, Local>; trees: Tree[]; world?: string; settings?: Settings; own?: Own[]; impulse?: ImpulseState; zen?: Zen }

export type Access = "unknown" | "granted" | "denied"

/** A list in Erinnerungen, for the choice in the settings. */
export type List = { id: string; title: string; color: string }

export type Snapshot = {
  access: Access
  /** Open reminders due by the end of today, and those completed today. */
  reminders: Reminder[]
  /** Reminders completed on earlier days, for the trees of days before the app existed. */
  history: Reminder[]
  /** The lists in Erinnerungen. */
  lists: List[]
  store: Store
  loaded: boolean
  /**
   * The file has been read: a push with the stored state arrived (also when there was no file yet).
   * Until then nothing is written, so the empty stand-in can never overwrite the real garden.
   */
  stored: boolean
  /** Why nothing may be written now: the file is there but unreadable, or a main part has a shape this version cannot read. */
  blocked: "unreadable" | "damaged" | null
  /** The last write that was turned down (by the Mac or by this page), until one succeeds. */
  refused: string | null
  failure: string | null
}

type Native = { postMessage: (m: unknown) => void }
// The module also loads without a page (tests in Node): everything that touches the page asks first.
const win: Window | undefined = typeof window === "undefined" ? undefined : window
const query = () => new URLSearchParams(typeof location === "undefined" ? "" : location.search)
const native: Native | null = query().has("sample")
  ? null
  : ((win as unknown as { webkit?: { messageHandlers?: { zen?: Native } } } | undefined)?.webkit?.messageHandlers?.zen ?? null)

export const isSample = native === null

const empty: Store = { version: 1, tasks: {}, trees: [] }
let state: Snapshot = { access: "unknown", reminders: [], history: [], lists: [], store: empty, loaded: false, stored: false, blocked: null, refused: null, failure: null }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((f) => f())

export const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}
export const snapshot = () => state

function set(next: Partial<Snapshot>) {
  state = { ...state, ...next }
  emit()
}

// ---- talking to the Mac side ----

let seq = 0
const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()

type Push = { access: Access; reminders?: Reminder[]; history?: Reminder[]; lists?: List[]; store?: unknown; storeUnreadable?: boolean; failure?: string | null }
type Bridge = {
  __zenReply: (id: number, ok: boolean, payload: unknown) => void
  __zenPush: (payload: Push) => void
}

/**
 * The Mac side says why a change failed in German (mac/main.swift); these sentences are shown in the chosen language.
 * Anything else, such as a message from macOS itself, already speaks the system's language and stays as it is.
 */
export const NATIVE_ERRORS: Record<string, "reminderGone" | "emptyTitle" | "fileUnreadable" | "wouldLose" | "fileDamaged"> = {
  "Diese Erinnerung gibt es nicht mehr.": "reminderGone",
  "Ein Titel darf nicht leer sein.": "emptyTitle",
  "Die Gartendatei lässt sich gerade nicht lesen. Nichts wurde überschrieben.": "fileUnreadable",
  "Der Garten hätte Einträge verloren. Nichts wurde überschrieben.": "wouldLose",
  "Ein Teil der Gartendatei hat eine unbekannte Form. Nichts wurde überschrieben.": "fileDamaged",
}
export const nativeError = (payload: unknown): string =>
  typeof payload === "string" && payload ? (payload in NATIVE_ERRORS ? t()[NATIVE_ERRORS[payload]] : payload) : t().notArrived

function reply(id: number, ok: boolean, payload: unknown) {
  const p = waiting.get(id)
  if (!p) return
  waiting.delete(id)
  if (ok) p.resolve(payload)
  else p.reject(new Error(nativeError(payload)))
}

// Counts the readings that came from the Mac, so a step can wait for one taken after a change of its own.
let pushCount = 0
const pushWaiters = new Set<() => void>()
export const pushesSeen = () => pushCount
let seenAtTick = 0
/** The reading count at the last tick confirmed by Erinnerungen. */
export const pushesAtTick = () => seenAtTick
/** Resolves once a reading newer than `count` has arrived, or after `ms` without one. */
export function freshAfter(count: number, ms = 5000): Promise<void> {
  if (!native || pushCount > count) return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => { pushWaiters.delete(done); clearTimeout(timer); resolve() }
    const timer = setTimeout(done, ms)
    pushWaiters.add(done)
  })
}

function push(payload: Push) {
  const next: Partial<Snapshot> = {
    access: payload.access,
    reminders: payload.reminders ?? [],
    history: payload.history ?? [],
    lists: payload.lists ?? [],
    loaded: true,
    failure: payload.failure ?? (payload.access === "denied" ? "denied" : null),
  }
  // The file counts once, from the first push that carries it; after that this page is its only writer, so a
  // later push never rolls it back. A push after a start that gave up still brings it and replaces the empty stand-in.
  if (!state.stored && payload.storeUnreadable === true) {
    // There but unreadable for now: nothing is taken, nothing is written, until a later push reads it.
    next.blocked = "unreadable"
  } else if (!state.stored && "store" in payload) {
    next.stored = true
    next.blocked = null
    if (payload.store !== null && payload.store !== undefined) {
      const read = readFile(payload.store)
      next.store = read.store
      kept = read.kept
      if (["trees", "tasks", "own", "settings"].some((k) => k in read.kept.shapes)) next.blocked = "damaged"
    }
  }
  set(next)
  pushCount++
  for (const w of [...pushWaiters]) w()
}

if (win) {
  const w = win as unknown as Bridge
  w.__zenReply = reply
  w.__zenPush = push
}

function call<T>(op: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!native) return Promise.resolve(sampleCall(op, args) as T)
  const id = ++seq
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve: resolve as (v: unknown) => void, reject })
    native.postMessage({ id, op, args })
    setTimeout(() => {
      if (!waiting.has(id)) return
      waiting.delete(id)
      reject(new Error(t().noAnswer))
    }, 15000)
  })
}

// ---- reading and writing garten.json ----
// Tolerant: what can be used goes into the store, everything else is kept apart and written back unchanged
// (fields this version does not know, a newer version number, entries it cannot read), so nothing in the
// file is lost because this version cannot use it.

const isText = (x: unknown): x is string => typeof x === "string"
const isNumber = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x)
const isObject = (x: unknown): x is Record<string, unknown> => Boolean(x) && typeof x === "object" && !Array.isArray(x)
/** A real calendar day between 2000 and 2199. */
const isDay = (x: unknown): x is string => {
  if (typeof x !== "string" || !/^(2[01]\d\d)-(\d\d)-(\d\d)$/.test(x)) return false
  const [y, m, d] = x.split("-").map(Number)
  const at = new Date(Date.UTC(y, m - 1, d))
  return at.getUTCMonth() === m - 1 && at.getUTCDate() === d
}
const isMoment = (x: unknown): x is string => typeof x === "string" && Number.isFinite(Date.parse(x))
/** Optional: missing or null is fine, otherwise it must pass. */
const maybe = (x: unknown, ok: (v: unknown) => boolean) => x === undefined || x === null || ok(x)
const SESSION_STATES = ["Running", "Paused", "Finished"]

/**
 * A tree the garden can show, or null. Optional fields get their plain defaults; anything else on it stays.
 * Trees written by the newer garden have no page: the page is the key then, as for trees from history,
 * so they can be watered like any other.
 */
function readTree(x: unknown): Tree | null {
  if (!isObject(x) || !isText(x.key) || !isText(x.name) || !SPECIES.includes(x.species as Species) || !isNumber(x.seed) || !isDay(x.day)) return null
  // An optional field in a wrong shape sets the whole tree aside rather than quietly replacing the value.
  if (!maybe(x.page, isText) || !maybe(x.time, isText) || !maybe(x.minutes, isNumber) || !maybe(x.growth, isNumber) || !maybe(x.finished, (v) => typeof v === "boolean")) return null
  if (!maybe(x.waterings, isNumber) || !maybe(x.wateredOn, isDay) || !maybe(x.task, isText)) return null
  return {
    ...x,
    page: isText(x.page) ? x.page : x.key,
    key: x.key, name: x.name, species: x.species as Species, seed: x.seed, day: x.day,
    time: isText(x.time) ? x.time : null,
    minutes: isNumber(x.minutes) ? x.minutes : 0,
    growth: isNumber(x.growth) ? x.growth : 1,
    finished: typeof x.finished === "boolean" ? x.finished : true,
    waterings: isNumber(x.waterings) ? x.waterings : 0,
    wateredOn: isDay(x.wateredOn) ? x.wateredOn : null,
    task: isText(x.task) ? x.task : null,
  }
}

function readSession(x: unknown): Session | null | undefined {
  if (x === null || x === undefined) return null
  if (!isObject(x) || !SESSION_STATES.includes(x.state as string) || !isNumber(x.minutes) || !isNumber(x.seconds)) return undefined
  if (!maybe(x.startedMs, isNumber)) return undefined
  return { ...x, state: x.state as Session["state"], minutes: x.minutes, seconds: x.seconds, startedMs: isNumber(x.startedMs) ? x.startedMs : null } as Session
}

/** A task's timer state, or null when it cannot be read. */
function readLocal(x: unknown): Local | null {
  if (!isObject(x)) return null
  const minutes = x.focusedMinutes === undefined ? 0 : x.focusedMinutes
  const session = readSession(x.session)
  if (!isNumber(minutes) || session === undefined) return null
  return { ...x, focusedMinutes: minutes, session } as Local
}

function readOwn(x: unknown): Own | null {
  if (!isObject(x) || !isText(x.id) || !isText(x.title) || !isDay(x.day) || !maybe(x.completed, isMoment)) return null
  return { ...x, id: x.id, title: x.title, day: x.day, completed: isText(x.completed) ? x.completed : null }
}

/** What is kept apart while the garden runs, to go back into the file around the store. */
export type Kept = {
  top: Record<string, unknown>; settings: Record<string, unknown>; trees: unknown[]; own: unknown[]; tasks: Record<string, unknown>
  /** Main parts in a shape this version cannot read (trees not a list, …), exactly as they were. */
  shapes: Record<string, unknown>
}
const KNOWN_TOP = ["version", "tasks", "trees", "world", "settings", "own", "impulse", "zen"]
const noneKept = (): Kept => ({ top: {}, settings: {}, trees: [], own: [], tasks: {}, shapes: {} })
let kept: Kept = noneKept()

/** Reads garten.json tolerantly: what can be used goes into the store, the rest into `kept`. */
export function readFile(raw: unknown): { store: Store; kept: Kept } {
  const r = isObject(raw) ? raw : {}
  const aside = noneKept()
  for (const [k, v] of Object.entries(r)) if (!KNOWN_TOP.includes(k)) aside.top[k] = v
  if (r.version !== undefined && r.version !== 1) aside.top.version = r.version
  const present = (k: string) => r[k] !== undefined && r[k] !== null
  if (present("trees") && !Array.isArray(r.trees)) aside.shapes.trees = r.trees
  if (present("tasks") && !isObject(r.tasks)) aside.shapes.tasks = r.tasks
  if (present("own") && !Array.isArray(r.own)) aside.shapes.own = r.own
  if (present("settings") && !isObject(r.settings)) aside.shapes.settings = r.settings
  if (present("world") && !isText(r.world)) aside.shapes.world = r.world
  if (present("impulse") && !readImpulse(r.impulse)) aside.shapes.impulse = r.impulse
  if (present("zen") && !readZen(r.zen)) aside.shapes.zen = r.zen

  const tasks: Record<string, Local> = {}
  if (isObject(r.tasks)) {
    for (const [id, v] of Object.entries(r.tasks)) {
      const local = readLocal(v)
      if (local) tasks[id] = local
      else aside.tasks[id] = v
    }
  }
  const trees: Tree[] = []
  if (Array.isArray(r.trees)) for (const v of r.trees) { const tree = readTree(v); if (tree) trees.push(tree); else aside.trees.push(v) }

  const store: Store = { version: 1, tasks, trees }
  if (isText(r.world)) store.world = r.world
  if (isObject(r.settings)) {
    const read = readSettings(r.settings)
    for (const [k, v] of Object.entries(r.settings)) if (!(k in read)) aside.settings[k] = v
    store.settings = read
  }
  const impulse = readImpulse(r.impulse)
  if (impulse) store.impulse = impulse
  const zen = readZen(r.zen)
  if (zen) store.zen = zen
  if (Array.isArray(r.own)) {
    store.own = []
    for (const v of r.own) { const o = readOwn(v); if (o) store.own.push(o); else aside.own.push(v) }
  }
  return { store, kept: aside }
}

/** The store as it goes to the file: everything kept apart is put back around it. */
export function toFile(store: Store, aside: Kept): Record<string, unknown> {
  const out: Record<string, unknown> = { ...aside.top, ...store }
  if ("version" in aside.top) out.version = aside.top.version
  out.trees = [...store.trees, ...aside.trees]
  out.tasks = { ...aside.tasks, ...store.tasks }
  if (store.own || aside.own.length) out.own = [...(store.own ?? []), ...aside.own]
  if (store.settings || Object.keys(aside.settings).length) out.settings = { ...aside.settings, ...(store.settings ?? {}) }
  // Parts in an unreadable shape go back exactly as they were (the page writes nothing while they exist).
  // A new impulse, a newly chosen world or a new sitting replaces one that could not be read.
  for (const [k, v] of Object.entries(aside.shapes)) if (!(k === "impulse" && store.impulse) && !(k === "world" && store.world) && !(k === "zen" && store.zen)) out[k] = v
  return out
}

/** Only the store part of a file. */
export const normalize = (raw: unknown): Store => readFile(raw).store

export const settingsOf = (s: Store): Settings => readSettings(s.settings)

/**
 * A new garden asks where its tasks come from before anything else. A garden used before
 * the choice existed, or one with Erinnerungen already allowed, keeps Erinnerungen.
 */
export const needsSource = (s: Store, access: Access) =>
  !s.settings?.source && access !== "granted" && s.trees.length === 0 && Object.keys(s.tasks).length === 0

/** The garden's own tasks dressed as reminders, so the list, the timer and the trees treat both alike. */
export function ownReminders(s: Store): Reminder[] {
  // Written-down order: each one a second after the one before, so the list keeps it.
  return (s.own ?? []).map((o, i) => ({
    id: o.id, title: o.title, list: "", notes: "",
    due: new Date(Date.parse(`${o.day}T00:00:00`) + i * 1000).toISOString(),
    completed: o.completed, priority: 0,
  }))
}

export const isOwn = (id: string) => id.startsWith("own-")

/** Tasks ticked off more than this many days ago leave the file; their trees stay. */
const KEEP_DAYS = 60

/** A new task for today, in the source that is chosen: a real reminder in Erinnerungen, or one of the garden's own. */
export async function addTask(title: string): Promise<void> {
  const clean = title.trim()
  if (!clean) return
  if (settingsOf(state.store).source === "garden") {
    const today = localDay(new Date())
    const id = `own-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    // Old done tasks leave the file only now, when a new one is written down, and named as such for the Mac.
    const gone = (state.store.own ?? []).map((o) => o.id).filter((o) => !(pruneOwn(state.store, today).own ?? []).some((k) => k.id === o))
    await writeStore((s) => {
      const pruned = pruneOwn(s, today)
      return { ...pruned, own: [...(pruned.own ?? []), { id, title: clean, day: today, completed: null }] }
    }, { own: gone, tasks: gone })
    return
  }
  if (!native) {
    const id = `sample-new-${Date.now()}`
    set({ reminders: [...state.reminders, { id, title: clean, list: "", notes: "", due: new Date().toISOString(), completed: null, priority: 0 }] })
    return
  }
  await call("create", { title: clean })
}

/** Drops own tasks done before the limit, with their timer state. Their trees stay. Same object when nothing goes. */
export function pruneOwn(s: Store, today: string): Store {
  const limit = addDays(today, -KEEP_DAYS)
  const gone = (s.own ?? []).filter((o) => o.completed && localDay(new Date(o.completed)) < limit).map((o) => o.id)
  if (!gone.length) return s
  const tasks = { ...s.tasks }
  for (const id of gone) delete tasks[id]
  return { ...s, tasks, own: (s.own ?? []).filter((o) => !gone.includes(o.id)) }
}

export const renameOwn = (id: string, title: string) =>
  title.trim() ? writeStore((s) => ({ ...s, own: (s.own ?? []).map((o) => (o.id === id ? { ...o, title: title.trim() } : o)) })) : Promise.resolve()

export const removeOwn = (id: string) =>
  writeStore((s) => {
    const { [id]: _gone, ...tasks } = s.tasks
    return { ...s, tasks, own: (s.own ?? []).filter((o) => o.id !== id) }
  }, { own: [id], tasks: [id] })

/** Puts a removed own task back at its place, with its timer state. */
export const restoreOwn = (own: Own, at: number, local: Local | undefined) =>
  writeStore((s) => {
    const list = (s.own ?? []).filter((o) => o.id !== own.id)
    list.splice(Math.min(at, list.length), 0, own)
    return { ...s, own: list, tasks: local ? { ...s.tasks, [own.id]: local } : s.tasks }
  })

/**
 * A new title for any task: an own task in the file, a reminder in Erinnerungen (the change comes back with
 * the next push; until then the list already shows it). Empty titles change nothing.
 */
export async function renameTask(id: string, title: string): Promise<void> {
  const text = title.trim()
  if (!text) return
  if (isOwn(id)) return renameOwn(id, text)
  if (native) await call("rename", { id, title: text })
  set({ reminders: state.reminders.map((r) => (r.id === id ? { ...r, title: text } : r)) })
}

/**
 * Deletes a reminder in Erinnerungen (which cannot be undone; the page asks first) and forgets its timer state.
 * The trees it already grew stay in the garden.
 */
export async function deleteReminder(id: string): Promise<void> {
  if (native) await call("delete", { id })
  set({ reminders: state.reminders.filter((r) => r.id !== id) })
  if (id in state.store.tasks) {
    await writeStore((s) => {
      const { [id]: _gone, ...tasks } = s.tasks
      return { ...s, tasks }
    }, { tasks: [id] })
  }
}

/** Takes a tree out of the garden on purpose (a planting undone), and names it for the Mac. */
export const removeTree = (key: string) => writeStore((s) => ({ ...s, trees: s.trees.filter((t) => t.key !== key) }), { trees: [key] })

// ---- what the rest of the app can do ----

/** Ask for the latest reminders. The answer arrives as a push. */
export const refresh = () => call("refresh")
export const requestAccess = () => call("requestAccess")
export const openPrivacySettings = () => call("openSettings")
export const openReminder = (id: string) => call("open", { id })
/** Start at login: reads the state from macOS, or sets it first. "approval" waits for a yes in System Settings. */
export const loginItem = (on?: boolean): Promise<"enabled" | "off" | "approval" | "unavailable"> =>
  native ? call<"enabled" | "off" | "approval">("loginItem", on === undefined ? {} : { on }) : Promise.resolve("unavailable")
export const openLoginItems = () => call("openLoginItems")
/** The menu bar in the app's language, with the names of the worlds for ⌘1 to ⌘4. */
export const setMenu = (labels: Record<string, unknown>) => (native ? call("menu", labels).catch(() => undefined) : Promise.resolve())

/** What the sign in the Mac's menu bar shows: whether it is there at all, the focus and the day so far. */
/** Also with the sample inside the app, so the sign can be tried without touching the real garden; nothing is written by it. */
export const setBar = (state: Record<string, unknown>) => {
  const mac = (win as unknown as { webkit?: { messageHandlers?: { zen?: Native } } } | undefined)?.webkit?.messageHandlers?.zen
  if (native) return call("bar", state).catch(() => undefined)
  mac?.postMessage({ id: 0, op: "bar", args: state })
  return Promise.resolve()
}

/** Marks a reminder done (or open again) in Apple Erinnerungen. */
export async function setCompleted(id: string, done: boolean): Promise<void> {
  if (isOwn(id)) {
    const at = new Date().toISOString()
    await writeStore((s) => ({ ...s, own: (s.own ?? []).map((o) => (o.id === id ? { ...o, completed: done ? at : null } : o)) }))
    return
  }
  await call("complete", { id, done })
  // Taken the moment Erinnerungen confirms: every reading counted after this one was made after the tick.
  seenAtTick = pushCount
  const at = new Date().toISOString()
  set({ reminders: state.reminders.map((r) => (r.id === id ? { ...r, completed: done ? at : null } : r)) })
}

/** What a write removes on purpose, by key or id; the Mac lets exactly these vanish from the file. */
export type Removes = { trees?: string[]; tasks?: string[]; own?: string[] }

function refuse(message: string): Promise<void> {
  set({ refused: message })
  return Promise.reject(new Error(message))
}

/**
 * Saves the garden's own data. Changes show at once; the file follows, one write after the other, each with
 * the state as it is when its turn comes. Nothing is written before the file has been read, while it cannot
 * be read, or while a main part has a shape this version cannot read: such a change stays in memory, fails,
 * and `refused` says so.
 */
let writing: Promise<unknown> = Promise.resolve()
/**
 * Removals asked for and not yet confirmed by a write that landed. Every write carries all of them: a write
 * queued before a removal already sends the state without that entry when its turn comes.
 */
const owed: Required<Removes> = { trees: [], tasks: [], own: [] }
export function writeStore(change: (s: Store) => Store, removes: Removes = {}): Promise<void> {
  set({ store: change(state.store) })
  // A new sitting replaces one in a shape this version could not read, also after standing up again.
  if (state.store.zen) delete kept.shapes.zen
  if (native) {
    if (state.blocked === "unreadable") return refuse(t().fileUnreadable)
    if (state.blocked === "damaged") return refuse(t().fileDamaged)
    if (!state.stored) return refuse(t().notArrived)
  }
  for (const k of ["trees", "tasks", "own"] as const) for (const id of removes[k] ?? []) if (!owed[k].includes(id)) owed[k].push(id)
  // One write at a time, in order, so an older state can never land after a newer one.
  const mine = writing.then(async () => {
    const sent = Object.fromEntries((["trees", "tasks", "own"] as const).filter((k) => owed[k].length).map((k) => [k, [...owed[k]]])) as Removes
    await call("save", { store: toFile(state.store, kept), removes: sent })
    for (const k of ["trees", "tasks", "own"] as const) owed[k] = owed[k].filter((id) => !(sent[k] ?? []).includes(id))
  })
  writing = mine.catch(() => undefined)
  return mine.then(
    () => { if (state.refused) set({ refused: null }) },
    (e: unknown) => refuse(e instanceof Error && e.message ? e.message : t().notArrived),
  )
}

// ---- sample data, for the browser and for screenshots ----

const SAMPLE: { title: string; list: string; notes: string; doneAt?: string }[] = [
  { title: "Antwort an das Fernhill-Team", list: "Büro", notes: "Dienstag bestätigen und den Grundriss anhängen.", doneAt: "08:40" },
  { title: "Den Einstieg für meinen Vortrag schreiben", list: "Schreiben", notes: "Eine Geschichte, eine Frage, dann aufhören." },
  { title: "Die Fernhill-Startseite prüfen", list: "Gestaltung", notes: "Den ersten Screen auf dem Handy ansehen." },
  { title: "Den Januar-Workshop planen", list: "Planung", notes: "Drei Übungen auswählen, den Rest streichen." },
  { title: "Priya das neue Budget schicken", list: "Büro", notes: "Erst die Druckkosten aktualisieren." },
  { title: "Den Zug nach Leipzig buchen", list: "Besorgungen", notes: "Morgens, Fensterplatz." },
]

// [days ago, time, title, list, minutes, waterings]: twelve days in a row up to yesterday, then a gap.
const HISTORY: [number, string, string, string, number, number][] = [
  [1, "09:40", "Den Vortrag in drei Teilen skizzieren", "Schreiben", 50, 1],
  [1, "15:10", "Den Sitzplan zeichnen", "Planung", 25, 0],
  [2, "10:15", "Das Titelfoto auswählen", "Gestaltung", 35, 0],
  [3, "09:05", "Den Winter-Newsletter entwerfen", "Schreiben", 50, 2],
  [3, "14:30", "Die Oktober-Belege ablegen", "Büro", 20, 0],
  [4, "11:20", "Termine mit Fernhill abstimmen", "Planung", 25, 0],
  [5, "10:00", "Das Workshop-Handout neu zeichnen", "Gestaltung", 45, 0],
  [5, "16:05", "Die Druckfahnen abholen", "Besorgungen", 15, 1],
  [6, "12:10", "Die lange Mail von Jonas beantworten", "Büro", 25, 0],
  [7, "09:30", "Die Über-mich-Seite neu schreiben", "Schreiben", 40, 0],
  [8, "10:45", "Drei Farben für das Plakat wählen", "Gestaltung", 25, 0],
  [8, "15:40", "Den Bibliotheksausweis verlängern", "Besorgungen", 10, 0],
  [9, "09:15", "Die erste Januarhälfte planen", "Planung", 50, 3],
  [10, "11:00", "Den Museumsvertrag prüfen", "Büro", 35, 0],
  [10, "14:20", "Das Interview mit Priya redigieren", "Schreiben", 50, 0],
  [11, "10:30", "Den Fotoessay setzen", "Gestaltung", 50, 1],
  [12, "09:50", "Auflisten, was der Workshop braucht", "Planung", 20, 0],
  [14, "09:20", "Den Anfang des Essays schreiben", "Schreiben", 50, 0],
  [14, "13:45", "Den geliehenen Beamer zurückgeben", "Besorgungen", 15, 0],
  [15, "10:10", "Den Projektordner aufräumen", "Büro", 25, 0],
  [16, "11:30", "Zwei Layouts für die Menükarte probieren", "Gestaltung", 40, 0],
  [17, "09:00", "Den Besuch in Leipzig planen", "Planung", 30, 0],
  [17, "15:25", "Das Programmheft Korrektur lesen", "Schreiben", 35, 0],
  [18, "10:40", "Papiermuster bestellen", "Besorgungen", 10, 0],
  [19, "09:35", "Die Quartalszahlen vorbereiten", "Büro", 50, 0],
  [20, "10:20", "Die Namensschilder gestalten", "Gestaltung", 25, 0],
  [22, "09:10", "Den alten Nachbarn schreiben", "Schreiben", 25, 2],
  [23, "11:15", "Das Workshop-Feedback sortieren", "Planung", 45, 0],
  [23, "16:00", "Das Fahrradlicht reparieren", "Besorgungen", 15, 0],
  [24, "10:05", "Die Versicherungspapiere aktualisieren", "Büro", 30, 0],
  [25, "09:45", "Das Türschild malen", "Gestaltung", 50, 0],
  [26, "10:50", "Das Kapitel über Flüsse beenden", "Schreiben", 50, 0],
  [28, "09:25", "Einen Ort für den Frühling finden", "Planung", 35, 0],
  [29, "14:10", "Den gerahmten Druck abholen", "Besorgungen", 20, 0],
  [30, "10:35", "Die Farbbibliothek aufräumen", "Gestaltung", 25, 0],
  [30, "15:50", "Die Reisekosten abrechnen", "Büro", 15, 0],
  [31, "09:55", "Die erste Seite schreiben", "Schreiben", 50, 1],
  [33, "11:05", "Den Herbstplan aufstellen", "Planung", 40, 0],
  [34, "10:25", "Ein kleines Etikett gestalten", "Gestaltung", 25, 0],
  [35, "09:30", "Den Schreibtisch leeren", "Besorgungen", 10, 4],
]

/** The sample's lists, for a look at the choice in the settings. */
const SAMPLE_LISTS: List[] = [
  { id: "l-buero", title: "Büro", color: "#1badf8" }, { id: "l-schreiben", title: "Schreiben", color: "#ff9500" },
  { id: "l-gestaltung", title: "Gestaltung", color: "#af52de" }, { id: "l-planung", title: "Planung", color: "#34c759" }, { id: "l-besorgungen", title: "Besorgungen", color: "#ff2d55" },
]

// Each kind of work grows its own tree, so the sample shows the whole garden.
const SAMPLE_SPECIES: Record<string, Species> = { Schreiben: "Kirsche", Gestaltung: "Ahorn", Planung: "Ginkgo", Büro: "Kiefer", Besorgungen: "Bambus" }

function sampleSnapshot(): Snapshot {
  const now = new Date()
  const today = localDay(now)
  const at = (day: string, time: string) => new Date(`${day}T${time}:00`).toISOString()
  const reminders: Reminder[] = SAMPLE.map((s, i) => ({
    id: `sample-${i + 1}`,
    title: s.title,
    list: s.list,
    notes: s.notes,
    due: at(today, "09:00"),
    completed: s.doneAt ? at(today, s.doneAt) : null,
    priority: 0,
  }))
  const trees: Tree[] = HISTORY.map(([ago, time, name, list, minutes, waterings]) => {
    const day = addDays(today, -ago)
    const key = `sample-h-${seedFrom(name)}:${day}`
    return {
      page: key, key, name, species: SAMPLE_SPECIES[list] ?? "Ahorn", seed: seedFrom(name), day, time, minutes,
      growth: minutes >= 25 ? 1 : 0.7, finished: true, waterings,
      wateredOn: waterings ? addDays(today, -Math.max(1, ago - 1)) : null, task: null,
    }
  })
  const tasks: Record<string, Local> = { "sample-1": { status: "Done", focusedMinutes: 10, session: null } }
  // ?fresh: a garden on its first day, nothing planted and nothing planned, for a look at the first start.
  const ready = { loaded: true, stored: true, blocked: null, refused: null, failure: null }
  if (query().has("fresh"))
    return { access: "granted", reminders: [], history: [], lists: SAMPLE_LISTS, store: { version: 1, tasks: {}, trees: [] }, ...ready }
  // ?zen=10 (or ?zen=open): already seated in the zen mode for three minutes, for a look and for screenshots.
  const zen = query().get("zen")
  const seated = zen === "open" || Number(zen) > 0 ? { zen: { state: "Running" as const, minutes: zen === "open" ? null : Number(zen), seconds: 180, startedMs: Date.now() } } : {}
  return { access: "granted", reminders, history: [], lists: SAMPLE_LISTS, store: { version: 1, tasks, trees, ...seated }, ...ready }
}

function sampleCall(op: string, args: Record<string, unknown>): unknown {
  if (op === "refresh" && !state.loaded) set(sampleSnapshot())
  if (op === "complete") return true
  if (op === "save") {
    try { sessionStorage.setItem("zen-sample", JSON.stringify(args.store)) } catch { /* private mode */ }
  }
  return true
}

/** Starts the conversation with the Mac side, or loads the sample. */
export function boot() {
  if (!native) {
    set(sampleSnapshot())
    return
  }
  void call("refresh").catch((e: Error) => set({ loaded: true, failure: e.message }))
}

// For checks from the Mac side (--selftest) and the Web Inspector.
;if (win) (win as unknown as { zen: unknown }).zen = { snapshot: () => state, call }
