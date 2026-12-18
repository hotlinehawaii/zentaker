import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { addTask, deleteReminder, freshAfter, isOwn, pushesAtTick, pushesSeen, isSample, needsSource, openPrivacySettings, openReminder, refresh, removeOwn, renameTask, requestAccess, restoreOwn, setBar, setMenu, settingsOf, snapshot, writeStore, type Local, type Own } from "./data.ts"
import { addDays, localDay, dayMonth, timeOfDay, weekday } from "./dates.ts"
import { dayMinutes, growthNow, plantKey, seedFrom, speciesFor, streak, treeFor, type Tree } from "./grove.ts"
import { sceneDays, sceneTrees } from "./layout.ts"
import { resolveLang, setLang, t, t as words, type Lang } from "./i18n.ts"
import { Scene } from "./Scene.tsx"
import { AboutPanel } from "./About.tsx"
import { NewsPanel } from "./News.tsx"
import { reportBug } from "./bug.ts"
import { KeysPanel } from "./Panel.tsx"
import { Settings, SettingsMark } from "./Settings.tsx"
import { Tour, type Station } from "./Tour.tsx"
import { limit, type Settings as Choice } from "./settings.ts"
import type { Engine } from "./scene/engine.ts"
import { momentDate, MOMENTS, type Moment } from "./scene/light.ts"
import { builtWorlds, startWorld, worldFor } from "./scene/worlds/index.ts"
import { clock, elapsedSeconds, LENGTHS, phase, remainingSeconds } from "./session.ts"
import { Sound } from "./sound.ts"
import { advanceImpulse, impulseAt, impulseKey, isCalm, linesOf, nextCalm, nextImpulse, type Impulse } from "./impulses.ts"
import { changes, type Task } from "./task.ts"
import { useTasks } from "./tasks.ts"
import { useTrees } from "./trees.ts"
import { sitDown, standUp, ZEN_DEFAULT, ZEN_LENGTHS, ZEN_QUOTE_MS, zenClock, zenElapsed, zenEndMs, zenLeft, zenPause, zenPhase, zenResume, zenStale, type Zen } from "./zen.ts"

type Planted = { key: string; name: string; before: number; after: number; first?: boolean; undo: () => Promise<{ ok: boolean; message?: string }> }
type Problem = { message: string; retry: () => void }

const noon = (day: string) => new Date(`${day}T12:00:00Z`)
/** ?welcome shows the first-start page with the sample, for a look and for screenshots. */
const SHOW_WELCOME = new URLSearchParams(location.search).has("welcome")
/** ?tour starts the welcome tour with the sample, for a look and for screenshots. */
const SHOW_TOUR = new URLSearchParams(location.search).has("tour")
/** Finished tasks shown at the foot before "and n more done". */
const DONE_SHOWN = 3
/** Commands from the menu bar (and, in a plain browser, from the same keys). */
type Command = "settings" | "keys" | "about" | "bug" | "sound" | "light" | "today" | "newTask" | "away" | "back" | "zen" | `world:${number}`

export function App() {
  const [now, setNow] = useState(() => Date.now())
  const today = localDay(new Date(now))
  const store = useTasks(today)
  const grove = useTrees()
  const { tasks, save } = store
  // Language first: everything below speaks it.
  const choice = settingsOf(snapshot().store)
  // Until the garden's file has arrived, the app tells the chosen language at start.
  const langChoice = snapshot().loaded ? choice.lang : ((window as unknown as { __zenLang?: string }).__zenLang ?? choice.lang)
  const lang = resolveLang(langChoice === "system" ? undefined : langChoice)
  setLang(lang)
  const w = t()
  const fromReminders = store.source === "reminders"
  useEffect(() => {
    void setMenu({ ...w.menu, worlds: builtWorlds().map((x) => w.worlds[x.id] ?? x.name) })
  }, [lang]) // eslint-disable-line react-hooks/exhaustive-deps
  const change = (next: Partial<Choice>) => {
    const written = writeStore((s) => ({ ...s, settings: { ...settingsOf(s), ...next } }))
    // Another list or source means other reminders: the Mac side reads the choice from the file, then sends them.
    void written.then(() => ("list" in next || "source" in next ? refresh() : undefined)).catch(() => undefined)
    // Choosing Erinnerungen again asks macOS once, if it never was asked.
    if (next.source === "reminders" && store.access === "unknown") void requestAccess().then(() => refresh())
  }
  const [sheet, setSheet] = useState<null | "settings">(null)
  /** The small windows over the garden: "About Zentaker", the changelog and the shortcuts. */
  const [panel, setPanel] = useState<null | "about" | "keys" | "news">(null)
  const [more, setMore] = useState(false)
  const [moreDone, setMoreDone] = useState(false)
  const [adding, setAdding] = useState(false)

  const engine = useRef<Engine | null>(null)
  const flip = useGlide()
  const [ready, setReady] = useState(false)
  const [unable, setUnable] = useState(false)
  const [walk, setWalk] = useState(0)
  const [chosen, setChosen] = useState<string | null>(null)
  const [growing, setGrowing] = useState<string | null>(null)
  const [planted, setPlanted] = useState<Planted | null>(null)
  const [touched, setTouched] = useState<string | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [busy, setBusy] = useState(false)
  const [moment, setMoment] = useState<Moment>(() => {
    // ?moment=dusk shows another hour, for screenshots and for a look at the evening at noon.
    const asked = new URLSearchParams(location.search).get("moment") as Moment | null
    return asked && MOMENTS.includes(asked) ? asked : "now"
  })
  // The world: ?world=see for a look and for screenshots; otherwise each start rolls a world other than the last start's,
  // and a choice in the switcher holds until the next start.
  const [asked, setAsked] = useState(() => new URLSearchParams(location.search).get("world"))
  const [start] = useState(() => {
    let last: string | null = null
    try { last = localStorage.getItem("zen-start-world") } catch { /* no storage: any world */ }
    const id = startWorld(last).id
    try { localStorage.setItem("zen-start-world", id) } catch { /* fine */ }
    return id
  })
  const [pickedWorld, setPickedWorld] = useState<string | null>(null)
  const worldId = worldFor(asked ?? pickedWorld ?? start).id
  useEffect(() => sound.current?.setWorld(worldFor(worldId).sound), [worldId])
  const [worlds, setWorlds] = useState(false)
  const [fading, setFading] = useState(false)
  const restoredWorld = useRef(false)
  useEffect(() => {
    if (!worlds) return
    const away = (e: Event) => { if (!(e.target as Element).closest?.(".worlds")) setWorlds(false) }
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setWorlds(false)
    window.addEventListener("pointerdown", away)
    window.addEventListener("keydown", esc)
    return () => { window.removeEventListener("pointerdown", away); window.removeEventListener("keydown", esc) }
  }, [worlds])
  useEffect(() => {
    const e = engine.current
    if (!ready || !e) return
    const next = worldFor(worldId)
    // Fade through the haze while the new world is built, so nothing half-made shows.
    if (!restoredWorld.current) {
      restoredWorld.current = true
      e.setWorld(next)
      return
    }
    setFading(true)
    const t = setTimeout(() => {
      e.setWorld(next)
      requestAnimationFrame(() => requestAnimationFrame(() => setFading(false)))
    }, 520)
    return () => clearTimeout(t)
  }, [ready, worldId])
  const chooseWorld = (id: string) => {
    setWorlds(false)
    if (id === worldId) return
    if (asked) setAsked(null)
    setPickedWorld(id)
    void writeStore((s) => ({ ...s, world: id })).catch(() => undefined)
  }
  const [loud, setLoud] = useState(false)
  const toggleSound = () => { if (loud) sound.current!.off(); else sound.current!.on(); setLoud(!loud) }
  const sound = useRef<Sound | null>(null)
  sound.current ??= new Sound()
  sound.current.night = () => engine.current?.light.night ?? 0
  useEffect(() => () => sound.current?.close(), [])

  const task = tasks.find((t) => t.key === growing) ?? null
  // The zen mode: sitting a while without a task (zen.ts). Kept in the garden's file, so it is read from there.
  const zen = snapshot().store.zen ?? null
  const zenP = zenPhase(zen, now)
  const live = tasks.some((t) => phase(t.session, now) === "Running") || zenP === "Running"
  // Closed to the menu bar: no picture, no sound, and the clock only ticks once a minute.
  const [away, setAway] = useState(false)
  const wasLoud = useRef(false)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), away ? 60000 : live ? 200 : 5000)
    return () => clearInterval(t)
  }, [live, away])

  // A garden left open overnight asks Erinnerungen again on its own: at every new day, and every ten minutes besides,
  // so a reading the Mac missed (or one that came back empty) never stands for long. Each ask also checks the access again.
  const firstDay = useRef(today)
  useEffect(() => {
    if (isSample || today === firstDay.current) return
    void refresh().catch(() => undefined)
  }, [today])
  useEffect(() => {
    if (isSample) return
    const t = setInterval(() => void refresh().catch(() => undefined), 10 * 60_000)
    return () => clearInterval(t)
  }, [])

  // The sign in the menu bar: the running focus first, else a resting one, else one that has grown but is not planted yet.
  const barTask = tasks.find((t) => phase(t.session, now) === "Running")
    ?? tasks.find((t) => t.session?.state === "Paused")
    ?? tasks.find((t) => t.status !== "Done" && phase(t.session, now) === "Finished")
  const barPhase = barTask ? phase(barTask.session, now) : null
  // Sitting in the zen mode comes first: the minutes left, or for an open sitting a state the Mac does not know
  // ("open"), so only the seedling shows; when the time is up the menu says so instead of "grown".
  const bar = JSON.stringify(zen ? {
    on: choice.menuBar,
    title: w.zen.mode,
    state: zen.minutes === null ? "open" : zenP === "Running" ? "running" : zenP === "Paused" ? "paused" : "grown",
    endMs: zenP === "Running" ? zenEndMs(zen) : null,
    leftSeconds: zenP === "Paused" ? zenLeft(zen, now) : null,
    today: tasks.length ? w.bar.today(tasks.filter((t) => t.status === "Done").length, tasks.length) : null,
    words: { minutes: w.bar.minutes, rests: w.rests, grown: w.zen.timeUp, open: w.bar.open, quit: w.bar.quit },
  } : {
    on: choice.menuBar,
    title: barTask?.title ?? null,
    state: barPhase === "Running" ? "running" : barPhase === "Paused" ? "paused" : barPhase === "Finished" ? "grown" : null,
    // The Mac counts the minutes itself from the end, so the sign stays right while this page rests.
    endMs: barTask && barPhase === "Running" ? barTask.session!.startedMs! + (barTask.session!.minutes * 60 - barTask.session!.seconds) * 1000 : null,
    leftSeconds: barTask && barPhase === "Paused" ? remainingSeconds(barTask.session!, now) : null,
    today: tasks.length ? w.bar.today(tasks.filter((t) => t.status === "Done").length, tasks.length) : null,
    words: { minutes: w.bar.minutes, rests: w.rests, grown: w.grown, open: w.bar.open, quit: w.bar.quit },
  })
  const barReady = !store.loading && !grove.loading
  useEffect(() => { if (barReady) void setBar(JSON.parse(bar)) }, [bar, barReady])

  // Coming back while a session runs lands on that tree, at its true size.
  const restored = useRef(false)
  const jump = useRef(true)
  const loaded = !store.loading && !grove.loading
  useEffect(() => {
    if (restored.current || !loaded || store.failure) return
    restored.current = true
    const running = tasks.find((t) => t.session && t.session.state !== "Paused")
    if (running) setGrowing(running.key)
    // While a sitting or a focus goes on, the start does not roll a new world: it comes back to where it was.
    const kept = snapshot().store.world
    const goingOn = snapshot().store.zen || tasks.some((t) => t.session && t.session.state !== "Finished")
    if (goingOn && kept && !asked && builtWorlds().some((x) => x.id === kept)) setPickedWorld(kept)
    // A sitting whose time ran out long ago is over; any other is taken up again, on the seat at once.
    const sat = snapshot().store.zen
    if (sat && zenStale(sat, Date.now())) void writeStore(standUp).catch(() => undefined)
    requestAnimationFrame(() => (jump.current = false))
  }, [loaded, store.failure, tasks])

  // Write Finished once when the time is up, exactly as Today does.
  const settled = useRef<string | null>(null)
  useEffect(() => {
    const due = tasks.find((t) => t.session?.state === "Running" && phase(t.session, now) === "Finished")
    if (!due || busy || document.visibilityState !== "visible") return
    const id = `${due.key}:${due.session!.startedMs}`
    if (settled.current === id) return
    settled.current = id
    void save(due, changes.settle(due, now))
  }, [tasks, now, busy, save])

  // ---- the scene follows the rows ----

  /** The tree that is growing has no finished row yet, so it is drawn from the task. */
  const seedling = useMemo<Tree | null>(() => {
    if (!task) return null
    const key = plantKey(task.key, today)
    const standing = grove.trees.find((t) => t.key === key)
    const minutes = dayMinutes(task, grove.trees, today) + (task.session?.minutes ?? 0)
    return standing
      ? { ...standing, minutes: Math.max(standing.minutes, minutes) }
      : { page: null, key, name: task.title, species: speciesFor(task.area, task.title), seed: seedFrom(key), day: today, time: "99", minutes, growth: 0, finished: false, waterings: 0, wateredOn: null, task: task.key }
  }, [task, grove.trees, today])

  const shown = useMemo(() => (seedling ? [...grove.trees.filter((t) => t.key !== seedling.key), seedling] : grove.trees), [grove.trees, seedling])
  const days = useMemo(() => sceneDays(shown, today), [shown, today])
  const farthest = days.length - 1

  useEffect(() => {
    const e = engine.current
    // A lost GPU context takes the engine away until the page is back; then there is nothing to plant into.
    if (!ready || !loaded || !e) return
    e.setTrees(sceneTrees(shown, today))
    e.setDays(days)
  }, [ready, loaded, shown, days, today])

  const current = useRef({ task, trees: grove.trees })
  current.current = { task, trees: grove.trees }
  const growKey = seedling?.key ?? null
  const resting = task ? phase(task.session, now) === "Paused" : false
  useEffect(() => {
    const e = engine.current
    if (!ready || !loaded || !e) return
    e.setGrowing(
      growKey
        ? {
            id: growKey,
            resting,
            growth: () => {
              const { task: t, trees } = current.current
              if (!t) return 1
              const day = localDay(new Date())
              const standing = trees.find((x) => x.key === growKey)?.growth ?? 0
              if (!t.session) return standing
              return Math.max(standing, growthNow(dayMinutes(t, trees, day), t.session, Date.now()))
            },
          }
        : null,
      jump.current,
    )
  }, [ready, loaded, growKey, resting])

  useEffect(() => {
    const e = engine.current
    if (!e) return
    e.clock = () => momentDate(moment, new Date())
  }, [ready, moment])

  // The zen seat: the camera travels there and back; on a restart it is there at once.
  const seated = Boolean(zen)
  useEffect(() => {
    const e = engine.current
    if (!ready || !loaded || !e) return
    e.setSeat(seated ? worldFor(worldId).zen ?? null : null, jump.current)
  }, [ready, loaded, seated, worldId])
  useEffect(() => sound.current?.seat(seated), [seated])
  // One quiet bowl when the time is up, once per sitting, and only right then (not on a restart long after).
  const rang = useRef<number | null>(null)
  useEffect(() => {
    if (!zen || zenP !== "Finished" || away || document.visibilityState !== "visible") return
    const end = zenEndMs(zen) ?? 0
    if (rang.current === end) return
    rang.current = end
    if (Date.now() - end < 15000) sound.current!.zenEnd()
  }, [zen, zenP, away])

  const ink = useInk(engine, ready, moment, now)
  // The ink of a place follows the garden right behind it, when the engine has measured it ("zen-backdrop").
  const backdrop = useBackdrop()
  /** The controls of the focus view are asleep (Company), so the corner sleeps with them. */
  const [asleep, setAsleep] = useState(false)
  const goTo = useCallback((day: number) => {
    setWalk(day)
    engine.current?.setWalk(day)
  }, [])

  // ---- what you can do ----

  async function openRow(id: string) {
    setProblem(null)
    try {
      await openReminder(id)
    } catch (e) {
      setProblem({ message: (e as Error).message, retry: () => void openRow(id) })
    }
  }

  /** Runs one change; a failure, thrown or returned, shows with a way to try again. True when it landed. */
  async function attempt<T extends { ok: boolean }>(work: () => Promise<T | { ok: false; message: string }>): Promise<boolean> {
    setBusy(true)
    setProblem(null)
    let result: T | { ok: false; message: string }
    try {
      result = await work()
    } catch (e) {
      result = { ok: false, message: e instanceof Error ? e.message : t().notArrived }
    }
    setBusy(false)
    if (!result.ok) setProblem({ message: `${t().notSaved} ${(result as { message: string }).message}`, retry: () => void attempt(work) })
    return result.ok
  }

  const begin = (t: Task, change: (at: number) => ReturnType<typeof changes.start>) =>
    attempt(async () => {
      const other = tasks.find((o) => o.key !== t.key && phase(o.session, Date.now()) === "Running")
      if (other) {
        const r = await save(other, changes.pause(other, Date.now()))
        if (!r.ok) return r
      }
      goTo(0)
      setGrowing(t.key)
      setTouched(null)
      // The world of a running focus is kept, so a restart comes back to the same place (see the restore below).
      if (snapshot().store.world !== worldId) void writeStore((s) => ({ ...s, world: worldId })).catch(() => undefined)
      const at = Date.now()
      setNow(at)
      const r = await save(t, change(at))
      if (r.ok) {
        setChosen(null)
        sound.current!.begin()
      } else if (!t.session) setGrowing(null)
      return r
    })

  /** The tree first, then the task. If the second write fails, trying again finds the same tree. */
  function finish(t: Task) {
    const at = Date.now()
    const before = streak(grove.trees, today).days
    const tree = treeFor(t, grove.trees, at, true)
    // What the file held under this key before; a tree only shown from history is not in the file.
    const stored = snapshot().store.trees.find((x) => x.key === tree.key) ?? null
    const wasOpen = t.status !== "Done"
    const doneBefore = new Set(snapshot().reminders.filter((r) => r.completed).map((r) => r.id))
    /** The tree back to how the file had it before this planting. */
    const restoreTree = async (): Promise<{ ok: true } | { ok: false; message: string }> => {
      if (stored) {
        const r = await grove.plant(stored)
        return r.ok ? { ok: true } : r
      }
      try {
        await grove.remove(tree.key)
        return { ok: true }
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : words().notArrived }
      }
    }
    // Found once and kept, so trying the undo again opens the same reminder.
    let reopenKey: string | null | undefined
    let reopened = false
    // The reading count when Erinnerungen confirmed the tick; the undo looks only at readings taken after it.
    let tickedAt = pushesSeen()
    /**
     * Which reminder has to open again. A repeating reminder is ticked off as a done copy while the original moves
     * to its next date: then the copy is the one, found by title, list and the moment it was ticked off. When that
     * does not point to exactly one reminder, nothing is guessed (null).
     */
    const findReopen = (): string | null => {
      const all = snapshot().reminders
      const self = all.find((r) => r.id === t.key)
      if (self?.completed) return t.key
      const copies = all.filter((r) =>
        r.id !== t.key && !doneBefore.has(r.id) && r.completed && r.title.trim() === t.title.trim() &&
        (r.list || null) === t.area && Date.parse(r.completed) >= at - 60_000)
      if (copies.length === 1) return copies[0].id
      return copies.length === 0 ? t.key : null
    }
    /** Back to how it was: the reminder open again in Erinnerungen first, then the tree as it stood before. */
    const undo = async () => {
      if (wasOpen && !reopened) {
        if (reopenKey === undefined) {
          await freshAfter(tickedAt)
          reopenKey = findReopen()
        }
        if (reopenKey === null) return { ok: false, message: words().undoUnclear }
        const r = await save({ ...t, key: reopenKey, status: "Done", session: null }, { ...changes.reopen(t), status: t.focusedMinutes > 0 ? "In progress" : "Not started" })
        if (!r.ok) return r
        reopened = true
      }
      const back = await restoreTree()
      if (!back.ok) return back
      setPlanted(null)
      return { ok: true }
    }
    return attempt(async () => {
      const put = await grove.plant(tree)
      if (!put.ok) return put
      if (t.status !== "Done") {
        const r = await save(t, changes.complete(t, at))
        tickedAt = pushesAtTick()
        if (!r.ok) {
          // Not ticked off in Erinnerungen: no tree either, so the garden never shows what did not happen.
          // If the tick did land and only the timer could not be written, the tree stays with it.
          const ticked = Boolean(snapshot().reminders.find((x) => x.id === t.key)?.completed) && !isOwn(t.key)
          if (!ticked) await restoreTree()
          return r
        }
      }
      const after = streak([...grove.trees.filter((x) => x.key !== tree.key), put.tree], tree.day).days
      setPlanted({ key: tree.key, name: t.title, before, after, undo, first: grove.trees.length === 0 })
      setMore(false)
      setGrowing(null)
      setChosen(null)
      sound.current!.planted()
      // One frame later the tree stands in the grove under its own row.
      setTimeout(() => engine.current?.celebrate(tree.key), 60)
      return put
    })
  }

  /** Stopping early keeps the tree as it is now. A few seconds are not a tree yet. */
  function stopHere(t: Task) {
    const at = Date.now()
    const enough = t.session && elapsedSeconds(t.session, at) >= 10
    const tree = treeFor(t, grove.trees, at, false)
    return attempt(async () => {
      if (enough) {
        const put = await grove.plant(tree)
        if (!put.ok) return put
      }
      const r = await save(t, changes.endSession(t, at))
      if (r.ok) setGrowing(null)
      return r
    })
  }

  // ---- the zen mode: sit down without a task, no seed and no tree ----
  const [zenMenu, setZenMenu] = useState(false)
  const [zenLength, setZenLength] = useState<number | null>(() => {
    let v: string | null = null
    try { v = localStorage.getItem("zen-length") } catch { /* no storage: the default */ }
    return v === "open" ? null : (ZEN_LENGTHS as readonly number[]).includes(Number(v)) ? Number(v) : ZEN_DEFAULT
  })
  // Whether a quote stands by the seat at all (on unless switched off in the panel); kept on this Mac like the length.
  const [zenQuote, setZenQuote] = useState(() => {
    try { return localStorage.getItem("zen-quote") !== "off" } catch { return true }
  })
  const switchZenQuote = () => {
    const on = !zenQuote
    setZenQuote(on)
    if (!isSample) try { localStorage.setItem("zen-quote", on ? "on" : "off") } catch { /* only a convenience */ }
  }
  /** While a focus runs or rests, the zen mode waits (and while sitting, no focus can begin: the list is gone). */
  const zenWaits = Boolean(growing) || tasks.some((x) => { const p = phase(x.session, now); return p === "Running" || p === "Paused" })
  const changeZen = (f: (z: Zen) => Zen) => void attempt(async () => {
    await writeStore((s) => (s.zen ? { ...s, zen: f(s.zen) } : s))
    return { ok: true as const }
  })
  function sit() {
    if (zen || zenWaits) return
    setZenMenu(false); setSheet(null); setWorlds(false); setTouched(null); setPlanted(null); setChosen(null); setAdding(false); setMore(false)
    goTo(0)
    // Remembered for next time; not from the sample, which shares this storage with the real garden.
    if (!isSample) try { localStorage.setItem("zen-length", zenLength === null ? "open" : String(zenLength)) } catch { /* only a convenience */ }
    const at = Date.now()
    setNow(at)
    void attempt(async () => { await writeStore((s) => sitDown(s, zenLength, at, Boolean(impulseOn), worldId)); return { ok: true as const } })
      .then((ok) => { if (ok) sound.current!.begin() })
  }
  const rise = () => void attempt(async () => { await writeStore(standUp); return { ok: true as const } })
  // The panel closes when something else begins (a focus by key, the settings, a new task).
  useEffect(() => { if (zenWaits || sheet || adding) setZenMenu(false) }, [zenWaits, sheet, adding])
  useEffect(() => {
    if (!zenMenu) return
    const off = (e: Event) => { if (!(e.target as Element).closest?.(".zen-pick")) setZenMenu(false) }
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setZenMenu(false)
    window.addEventListener("pointerdown", off)
    window.addEventListener("keydown", esc)
    return () => { window.removeEventListener("pointerdown", off); window.removeEventListener("keydown", esc) }
  }, [zenMenu])

  const run = streak(grove.trees, today)
  const tree = touched ? grove.trees.find((t) => t.key === touched) : undefined
  const hereDay = addDays(today, -walk)
  // Erinnerungen' trouble is none of the garden's own list.
  const failure = fromReminders ? (store.failure ?? grove.failure) : null
  // With the sample, ?welcome shows the page until a source is chosen, as on a real first start.
  // Only once the garden's file has been read: a garden that is late must never be greeted as a new one.
  const welcome = loaded && snapshot().stored && (isSample ? SHOW_WELCOME && !snapshot().store.settings?.source : needsSource(snapshot().store, store.access))
  const denied = fromReminders && store.access === "denied"
  /** Where the zen mode can be chosen: over the garden itself, never over a page that asks something. */
  const zenOffered = ready && loaded && !unable && !welcome && !denied && !(fromReminders && store.access === "unknown")
  // ---- the welcome tour: by itself once after the welcome page, again from the settings ----
  /** The whole tour, or only the one station about ticking off and focus once the first task stands. */
  const [touring, setTouring] = useState<false | "all" | "coach" | "path">(false)
  // The planted moment goes back to today by itself after a while, unless someone is still reading it.
  useEffect(() => {
    if (!planted) return
    const t = setTimeout(() => setPlanted(null), 14000)
    return () => clearTimeout(t)
  }, [planted])
  const sawWelcome = useRef(false)
  if (welcome) sawWelcome.current = true
  const startTour = () => {
    setSheet(null); setWorlds(false); setPlanted(null); setTouched(null); setChosen(null); setMore(false); setAdding(false); goTo(0)
    // One frame for the list to stand where the tour will point.
    requestAnimationFrame(() => requestAnimationFrame(() => setTouring("all")))
  }
  const endTour = () => {
    const was = touring
    setTouring(false)
    setWorlds(false)
    const open = tasks.some((x) => x.status !== "Done")
    // After the word about pebble and title, the field for the next task is open again.
    if (was === "coach" && canAdd) setAdding(true)
    // Ending on an empty list, the first task can be typed at once.
    if (was === "all" && !open && canAdd) setAdding(true)
    // The tour that showed the pebble and the title on a real task needs no second word about them.
    const sawPath = (was === "all" && grove.trees.length > 0) || was === "path"
    const next = { ...(choice.toured ? {} : { toured: true }), ...(open || was === "coach" ? { coached: true } : {}), ...(sawPath ? { coachedPath: true } : {}) }
    if (Object.keys(next).length) change(next)
  }
  // The worlds station opens the world menu, so the choice is there to see.
  const onStation = (n: number) => setWorlds(stations[n]?.marks.includes("world-menu") ?? false)
  const listReady = loaded && !welcome && !denied && !(fromReminders && store.access !== "granted") && !failure && !task && !zen
  useEffect(() => {
    if ((sawWelcome.current || SHOW_TOUR) && listReady && !choice.toured && !touring) {
      sawWelcome.current = false
      // After the list has faded in (0.9 s), so the first open place is never empty.
      const t = setTimeout(startTour, 1500)
      return () => clearTimeout(t)
    }
  }, [listReady]) // eslint-disable-line react-hooks/exhaustive-deps
  // The first task of a new garden: one more station, now that there is a pebble and a title to point at.
  const firstOpen = tasks.find((x) => x.status !== "Done")?.key
  useEffect(() => {
    if (!firstOpen || touring || adding || !choice.toured || choice.coached || grove.trees.length > 0 || !listReady || walk > 0) return
    const t = setTimeout(() => setTouring("coach"), 700)
    return () => clearTimeout(t)
  }, [firstOpen, touring, adding, choice.toured, choice.coached, grove.trees.length, listReady, walk])
  // The first tree is explained in its own view (where it stands, how to look at it), so no station follows it.
  const hasOpen = tasks.some((x) => x.status !== "Done")
  // The same rule as the list: the line for a new task stands when it is switched on, or in an empty own list.
  const addShown = choice.adding || !fromReminders
  const allStations: Station[] = [
    { marks: hasOpen ? ["tasks"] : addShown ? ["add"] : [], title: w.tour.tasks[0], text: hasOpen ? w.tour.tasks[1] : addShown ? w.tour.tasksEmpty : w.tour.tasksEmptyReminders },
    { marks: hasOpen ? ["pebble", "title"] : [], beside: true, title: w.tour.focus[0], text: fromReminders ? w.tour.focus[1] : w.tour.focusGarden },
    { marks: grove.trees.length ? ["garden", "footer"] : ["garden"], top: true, title: w.tour.path[0],
      text: grove.trees.length ? (farthest > 0 ? w.tour.path[1] : w.tour.pathFirstDay) + (choice.streak ? ` ${w.tour.streak}` : "") : w.tour.pathEmpty },
    { marks: ["world", "world-menu"], title: w.tour.worlds[0], text: w.tour.worlds[1] },
    { marks: ["light", "sound", "zen"], title: w.tour.lightSound[0], text: w.tour.lightSound[1] },
    { marks: ["settings"], title: w.tour.settings[0], text: w.tour.settings[1] + (choice.menuBar ? ` ${w.tour.menuBar}` : "") },
  ]
  // Without a task there is nothing to tick off yet: that station waits for a gentle hint in the list instead.
  // A new garden has nothing to tick off and no tree yet: those two stations wait (the first comes back with the first task),
  // and the first station says in one sentence what the path is for.
  const stations = hasOpen ? allStations : allStations.filter((_, n) => n !== 1)
  const listName = fromReminders && choice.list ? snapshot().lists.find((l) => l.id === choice.list)?.title : undefined
  const quiet = Boolean(task) || Boolean(zen)
  const open = tasks.filter((x) => x.status !== "Done")
  const { shown: inView, hidden } = limit(open, more ? 0 : choice.visible, (x) => Boolean(x.session))
  const finishedTasks = tasks.filter((x) => x.status === "Done").sort((a, b) => `${a.completed?.time}`.localeCompare(`${b.completed?.time}`))
  const doneHidden = moreDone ? 0 : Math.max(0, finishedTasks.length - DONE_SHOWN)
  const canAdd = loaded && !failure && (!fromReminders || store.access === "granted")
  const file = snapshot()
  const fileHint = file.blocked === "unreadable"
    ? { text: w.fileUnreadable, label: w.retry, act: () => void refresh().catch(() => undefined) }
    : file.blocked === "damaged"
      ? { text: w.fileDamaged, label: w.reload, act: () => location.reload() }
      : file.refused && !isSample
        ? { text: w.saveRefused, label: w.reload, act: () => location.reload() }
        : null

  // ---- the impulse: a sentence or a quote over the garden ----
  // It belongs to a moment (the day, the hour, or the task at hand). When the moment changes, the next text comes;
  // the hourly one holds still while a timer runs. Kept in garten.json, so a restart shows the same one.
  const impulseOn = choice.impulses && loaded && snapshot().stored && !welcome
  // The task begun last stays the moment's task after its timer ends, so only beginning a new one changes it.
  const begun = useRef<string | null>(null)
  if (growing) begun.current = growing
  const impulseMoment = impulseKey(choice.impulseEvery, today, new Date(now), finishedTasks.length, begun.current)
  const storedImpulse = snapshot().store.impulse
  const firstSeed = useRef(isSample ? 1 : Math.floor(Math.random() * 1e9))
  // Sitting in the zen mode the quote holds still whatever its moment (a new one came when you sat down).
  const impulseState = impulseOn ? advanceImpulse(storedImpulse, impulseMoment, (choice.impulseEvery === "hour" && quiet) || Boolean(zen), () => firstSeed.current) : storedImpulse
  useEffect(() => {
    if (!impulseOn || !impulseState || impulseState === storedImpulse) return
    void writeStore((s) => ({ ...s, impulse: impulseState })).catch(() => undefined)
  }, [impulseOn, impulseState, storedImpulse])
  const impulseNow = useMemo(() => (impulseState ? impulseAt(impulseState.seed, impulseState.n) : null), [impulseState?.seed, impulseState?.n]) // eslint-disable-line react-hooks/exhaustive-deps
  // Seated with a text that is not calm (after a restart, or the impulses just switched on): the next calm one.
  useEffect(() => {
    if (!zen || !impulseOn || !impulseState || !impulseNow || isCalm(impulseNow)) return
    void writeStore((s) => (s.impulse ? { ...s, impulse: nextCalm(s.impulse) } : s)).catch(() => undefined)
  }, [Boolean(zen), impulseOn, impulseNow?.id, Boolean(storedImpulse)]) // eslint-disable-line react-hooks/exhaustive-deps
  // On the seat the quote stays a while, then goes quietly (over eight seconds, index.css); after a restart or a click
  // on it (the next one) it stays that while again. ?zenquote=5 shortens the while in the sample, for screenshots.
  const [quoteRested, setQuoteRested] = useState(false)
  const seatQuote = zen && impulseNow ? impulseNow.id : null
  useEffect(() => {
    setQuoteRested(false)
    if (seatQuote === null) return
    const asked = isSample ? Number(new URLSearchParams(location.search).get("zenquote")) : 0
    const t = setTimeout(() => setQuoteRested(true), asked > 0 ? asked * 1000 : ZEN_QUOTE_MS)
    return () => clearTimeout(t)
  }, [seatQuote])
  // On the zen seat a click brings the next calm one.
  const anotherImpulse = () => void writeStore((s) => (s.impulse ? { ...s, impulse: s.zen ? nextCalm(s.impulse) : nextImpulse(s.impulse) } : s)).catch(() => undefined)
  // Where it stands: over today's list, or in the focus view while a timer runs; never over a page that asks something.
  const overview = loaded && !unable && !welcome && !denied && !(fromReminders && store.access === "unknown") && !(failure && !tasks.length && !grove.trees.length) && !task && !zen && !planted && walk === 0
  const impulsePlace = !impulseOn || !impulseNow || !ready || touring || sheet || panel ? null : task?.session || (zen && zenQuote && !quoteRested) ? "focus" : overview ? "overview" : null
  // Both grounds and the quote fade out and in over a second instead of vanishing (walking through the days,
  // opening the settings): the picture must never jump brighter or darker. They stay where they last stood meanwhile.
  const lastPlace = useRef<"overview" | "focus" | null>(null)
  if (impulsePlace) lastPlace.current = impulsePlace
  const impulseAt_ = impulseOn && impulseNow && ready ? lastPlace.current : null

  // ---- deleting a task: a reminder in Erinnerungen (asked first in the row, cannot come back), an own one with undo ----
  const [removed, setRemoved] = useState<{ own: Own; at: number; local: Local | undefined } | null>(null)
  useEffect(() => {
    if (!removed) return
    const t = setTimeout(() => setRemoved(null), 9000)
    return () => clearTimeout(t)
  }, [removed])
  async function remove(key: string, title: string) {
    setChosen(null)
    if (!isOwn(key)) {
      await attempt(async () => { await deleteReminder(key); return { ok: true as const } })
      return
    }
    const s = snapshot().store
    const at = (s.own ?? []).findIndex((o) => o.id === key)
    const own = (s.own ?? [])[at] ?? { id: key, title, day: today, completed: null }
    const local = s.tasks[key]
    if (await attempt(async () => { await removeOwn(key); return { ok: true as const } })) setRemoved({ own, at, local })
  }
  const undoRemove = () => {
    if (!removed) return
    const r = removed
    setRemoved(null)
    void attempt(async () => { await restoreOwn(r.own, r.at, r.local); return { ok: true as const } })
  }

  // ---- commands: the menu bar calls them in the app; in a plain browser the same keys do ----
  const commands = useRef<(c: Command) => void>(() => undefined)
  commands.current = (c: Command) => {
    // Put away, the menu's keys must not change what cannot be seen (no sound out of nowhere, no hidden world change).
    if (away && c !== "back") return
    // During the tour the menu's keys wait, except the sound, so nothing opens under the veil.
    if (touring && c !== "sound" && c !== "away" && c !== "back") return
    // A small window is open: only its own keys count; the menu may still turn the sound and put the garden away.
    if (panel && c !== "sound" && c !== "away" && c !== "back" && c !== "about" && c !== "keys" && c !== "bug") return
    if (c === "settings") setSheet((s) => (s === "settings" ? null : "settings"))
    else if (c === "keys") setPanel("keys")
    else if (c === "about") setPanel("about")
    else if (c === "bug") reportBug()
    else if (c === "sound") toggleSound()
    else if (c === "away") {
      if (away) return
      setAway(true)
      if (engine.current) { engine.current.resting = true; engine.current.stop() }
      wasLoud.current = loud
      if (loud) { sound.current!.off(); setLoud(false) }
    } else if (c === "back") {
      if (!away) return
      setAway(false)
      setNow(Date.now())
      if (engine.current) { engine.current.resting = false; engine.current.start() }
      if (wasLoud.current) { sound.current!.on(); setLoud(true) }
    }
    else if (c === "light") setMoment(MOMENTS[(MOMENTS.indexOf(moment) + 1) % MOMENTS.length])
    else if (c === "today") { if (!quiet) { setTouched(null); setPlanted(null); goTo(0) } }
    else if (c === "newTask") { if (!quiet && canAdd) { setSheet(null); setPlanted(null); goTo(0); setAdding(true) } }
    else if (c === "zen") { if (!quiet && zenOffered && !zenWaits) { setSheet(null); setWorlds(false); setZenMenu((m) => !m) } }
    else if (c.startsWith("world:")) {
      const pick = builtWorlds()[Number(c.slice(6)) - 1]
      // Like the switcher: while a tree grows the world stays.
      if (pick && !live && !growing && !zen) chooseWorld(pick.id)
    }
  }
  useEffect(() => {
    const win = window as unknown as { __zenCommand?: (c: Command) => void }
    win.__zenCommand = (c) => commands.current(c)
    if (!isSample) return () => void (win.__zenCommand = undefined)
    const KEYS: Record<string, Command> = { ",": "settings", k: "sound", l: "light", n: "newTask", ArrowDown: "today", "1": "world:1", "2": "world:2", "3": "world:3", "4": "world:4" }
    const key = (e: KeyboardEvent) => {
      if (!e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || !KEYS[e.key]) return
      e.preventDefault()
      commands.current(KEYS[e.key])
    }
    window.addEventListener("keydown", key)
    return () => { window.removeEventListener("keydown", key); win.__zenCommand = undefined }
  }, [])
  // Esc closes the sheet; the space bar rests or resumes the growing tree, unless a control has the focus.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && sheet) { e.preventDefault(); setSheet(null); return }
      // Z opens the small panel of the zen mode, like a click on its sign; never while typing.
      if ((e.key === "z" || e.key === "Z") && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
        if ((e.target as Element).closest?.("input, textarea, [contenteditable]")) return
        if (sheet || panel || touring || away) return
        e.preventDefault()
        commands.current("zen")
        return
      }
      if (e.key !== " " || e.metaKey || e.ctrlKey || e.altKey || !(task || zen) || sheet || busy) return
      if ((e.target as Element).closest?.("button, input, textarea, [role=radio], [contenteditable]")) return
      if (zen) {
        const zp = zenPhase(zen, Date.now())
        if (zp === "Finished") return
        e.preventDefault()
        changeZen((z) => (zp === "Running" ? zenPause(z, Date.now()) : zenResume(z, Date.now())))
        return
      }
      if (!task) return
      const p = phase(task.session, Date.now())
      if (p !== "Running" && p !== "Paused") return
      e.preventDefault()
      if (p === "Running") void attempt(() => save(task, changes.pause(task, Date.now())))
      else void begin(task, (at) => changes.resume(task, at) as ReturnType<typeof changes.start>)
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  })

  const label = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const e = engine.current
    if (!e) return
    e.onFrame = () => {
      const el = label.current
      if (!el || !touched) return
      const p = e.topOf(touched)
      const w = el.offsetWidth, h = el.offsetHeight
      el.style.visibility = p ? "visible" : "hidden"
      if (p) el.style.transform = `translate(${Math.round(Math.min(innerWidth - w - 12, Math.max(12, p.x - w / 2)))}px, ${Math.round(Math.min(innerHeight - h - 70, Math.max(12, p.y - h - 14)))}px)`
    }
  }, [ready, touched])

  return (
    <main className="grove" data-ink={ink} data-quiet={quiet} data-sheet={sheet !== null} data-asleep={quiet && asleep} data-zen={Boolean(zen)} data-zen-quote={zen ? worldFor(worldId).zen?.quote ?? "right" : undefined} data-zen-rested={zen && quoteRested ? true : undefined} data-zen-boards={zen && worldFor(worldId).seatProps ? true : undefined}>
      <Scene engine={engine} onReady={() => setReady(true)} onFail={() => setUnable(true)} walk={walk} farthest={farthest} canWalk={!quiet && loaded}
        onWalk={(d) => { if (d === walk) return; setWalk(d); setPlanted(null); setChosen(null); setTouched(null) }} onTouch={(id) => { setTouched(id); if (id) setPlanted(null) }} />
      <div className="veil" data-gone={loaded && ready} />
      {impulseAt_ && impulseNow && <ImpulseQuote key={`${impulseAt_}-${impulseNow.id}`} impulse={impulseNow} place={impulseAt_} on={impulsePlace !== null} lang={lang} label={w.anotherImpulse} onNext={anotherImpulse} />}

      {unable ? (
        <Words><h1>{w.noWebgl[0]}</h1><p className="soft">{w.noWebgl[1]}</p></Words>
      ) : welcome ? (
        <Words key="welcome">
          <div className="welcome">
            <h1>{w.welcome[0]}</h1>
            <p className="promise">{w.promise}</p>
            <p className="soft">{w.welcome[1]}</p>
            <div className="paths">
              <button type="button" className="path" onClick={() => change({ source: "reminders" })}>
                <span>{w.connectReminders}</span><small>{w.remindersOn}</small>
              </button>
              <button type="button" className="path" onClick={() => change({ source: "garden" })}>
                <span>{w.useWithout}</span><small>{w.gardenNote}</small>
              </button>
              <p className="soft services-later">{w.moreAppsLater}</p>
            </div>

            <p className="soft hint">{w.changeLater}</p>
          </div>
        </Words>
      ) : denied ? (
        <Words alert>
          <h1>{w.needReminders[0]}</h1>
          <p className="soft">{w.needReminders[1]}</p>
          <div className="do" style={{ marginTop: "1em" }}>
            <button type="button" className="main" onClick={() => void openPrivacySettings()}>{w.openSystemSettings}</button>
            <button type="button" onClick={() => change({ source: "garden" })}>{w.startInGarden}</button>
          </div>
        </Words>
      ) : loaded && fromReminders && store.access === "unknown" ? (
        <Words>
          <h1>{w.almost[0]}</h1>
          <p className="soft">{w.almost[1]}</p>
          <div className="do" style={{ marginTop: "1em" }}>
            <button type="button" className="main" onClick={() => void requestAccess().then(() => refresh())}>{w.allowAccess}</button>
            <button type="button" onClick={() => change({ source: "garden" })}>{w.startInGarden}</button>
          </div>
        </Words>
      ) : failure && !tasks.length && !grove.trees.length ? (
        <Words alert><h1>{w.unreachable}</h1><p className="soft">{failure}</p><div className="do" style={{ marginTop: "1em" }}><button type="button" onClick={() => void refresh()}>{w.retry}</button></div></Words>
      ) : !loaded ? (
        <Words><p className="soft" aria-busy="true">{w.onTheWay}</p></Words>
      ) : zen ? (
        <ZenView zen={zen} now={now} busy={busy} side={worldFor(worldId).zen?.timer ?? "center"} showClock={choice.clock === "focus" || choice.clock === "both"}
          onRest={() => changeZen((z) => zenPause(z, Date.now()))} onGoOn={() => changeZen((z) => zenResume(z, Date.now()))} onStand={rise} onAsleep={setAsleep} />
      ) : task ? (
        <Company key={task.key} task={task} now={now} busy={busy} firstTime={grove.trees.length === 0} showClock={choice.clock === "focus" || choice.clock === "both"}
          onRest={() => void attempt(() => save(task, changes.pause(task, Date.now())))}
          onGoOn={() => void begin(task, (at) => changes.resume(task, at) as ReturnType<typeof changes.start>)}
          onFinish={() => void finish(task)} onStop={() => void stopHere(task)} onAsleep={setAsleep} />
      ) : planted ? (
        <Words key="planted">
          <div className="planted" aria-live="polite">
            <Roll from={planted.before} to={planted.after} />
            <p className="run">{planted.first ? w.firstTree : planted.after === 1 ? w.newStart : w.streak(planted.after)}</p>
            <p className="what">{planted.name}</p>
            {planted.first && <p className="soft first-tree">{w.tour.pathFirstTree}</p>}
            <div className="do">
              <button type="button" className="main" onClick={() => setPlanted(null)}>{w.backToToday}</button>
              {fromReminders && <button type="button" onClick={() => { const id = grove.trees.find((t) => t.key === planted.key)?.task; if (id) void openRow(id) }}>{w.openInReminders}</button>}
              <button type="button" disabled={busy} onClick={() => void attempt(async () => { const r = await planted.undo(); return r.ok ? { ok: true as const } : { ok: false as const, message: r.message ?? "" } })}>{w.undo}</button>
            </div>
          </div>
        </Words>
      ) : walk > 0 ? (
        <Words key="past" ink={backdrop.list}>
          <h1>{walk === 1 ? w.yesterday : weekday(noon(hereDay))}</h1>
          <p className="date">{dayMonth(noon(hereDay))}</p>
          <Past trees={grove.trees.filter((t) => t.day === hereDay)} touched={touched} onTouch={setTouched} />
        </Words>
      ) : (
        <>
        <Words key="today" ink={backdrop.list}>
          <h1>{weekday(new Date(now))}</h1>
          <p className="date">{dayMonth(new Date(now))}{(choice.clock === "overview" || choice.clock === "both") && <span className="sep">{timeOfDay(new Date(now))}</span>}{listName && <span className="sep">{listName}</span>}</p>
          <ul className="tasks" data-tour="tasks" data-choosing={Boolean(chosen)} ref={flip}>
            {inView.map((t, n) => (
              <Choice key={t.key} first={n === 0} firstSeed={grove.trees.length === 0} task={t} now={now} busy={busy} open={chosen === t.key} garden={!fromReminders} onOpen={() => { setChosen(chosen === t.key ? null : t.key); setTouched(null) }}
                onBegin={(m) => void begin(t, (at) => changes.start(t, m, at))} onReturn={() => { setTouched(null); setGrowing(t.key) }}
                onCheck={() => void finish(t)}
                onRename={(title) => void attempt(async () => { await renameTask(t.key, title); return { ok: true as const } })}
                onRemove={() => void remove(t.key, t.title)} />
            ))}
          </ul>
          {(hidden > 0 || more) && (
            <button type="button" className="more" aria-expanded={more} onClick={() => setMore(!more)}>{more ? w.less : w.more(hidden)}</button>
          )}
          {tasks.length === 0 && !adding && <p className="soft nothing">{w.nothingToday}</p>}

          {canAdd && (choice.adding || adding || !fromReminders) && <NewTask open={adding} onOpen={setAdding} onAdd={async (title) => {
            const ok = await attempt(async () => { await addTask(title); return { ok: true as const } })
            // The very first task of a new garden: the field closes, so the word about pebble and title can follow at once.
            if (ok && !choice.coached && choice.toured && grove.trees.length === 0 && !tasks.some((x) => x.status !== "Done")) setAdding(false)
            return ok
          }} />}
        </Words>
        {finishedTasks.length > 0 && (
          <ul className="tasks finished" aria-label={w.finished}>
            {doneHidden > 0 && <li className="done"><button type="button" className="more" onClick={() => setMoreDone(true)}>{w.moreDone(doneHidden)}</button></li>}
            {finishedTasks.slice(doneHidden).map((t) => {
              const its = grove.trees.find((x) => x.finished && (x.key === plantKey(t.key, today) || (x.day === today && x.name.trim() === t.title)))
              return (
                <li key={t.key} className="done" data-key={t.key}>
                  {its ? (
                    <button type="button" className="line" onClick={() => setTouched(its.key)}><Leaf /><span>{t.title}</span></button>
                  ) : (
                    <button type="button" className="line" disabled={busy} onClick={() => void finish(t)} aria-label={w.plantFor(t.title)}><SeedMark /><span>{t.title}</span><em>{w.plant}</em></button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        </>
      )}

      {tree && !quiet && (
        <div className="label" ref={label} role="group" aria-label={tree.name}>
          <p className="label-name">{tree.name}</p>
          <p className="label-more">{tree.day === today ? w.today : dayMonth(noon(tree.day))}, {tree.minutes > 0 ? w.bar.minutes.replace("%d", String(tree.minutes)) : w.withoutTimer}{tree.finished ? "" : `, ${w.stillYoung}`}</p>
          <div className="do">
            <button type="button" disabled={busy || tree.wateredOn === today || !tree.page} onClick={() => {
              engine.current?.water(tree.key)
              sound.current!.drops()
              void attempt(() => grove.water(tree, today))
            }}>{tree.wateredOn === today ? w.watered : w.water}</button>
            {tree.task && !isOwn(tree.task) && <button type="button" onClick={() => tree.task && void openRow(tree.task)}>{w.openInReminders}</button>}
          </div>
        </div>
      )}

      {loaded && !unable && !quiet && !welcome && (
        <footer data-tour="footer">
          {!planted && choice.streak && run.days > 0 && (
            <p className="streak"><strong>{run.days}</strong> {w.streak(run.days)}</p>
          )}
          <nav aria-label={w.walkDays}>
            {farthest > 0 && <button type="button" disabled={walk >= farthest} onClick={() => { setPlanted(null); setChosen(null); setMore(false); goTo(Math.min(farthest, walk + 1)) }}><Arrow back />{w.earlier}</button>}
            {walk > 0 && <button type="button" onClick={() => goTo(Math.max(0, walk - 1))}>{w.later}<Arrow /></button>}
            {walk > 1 && <button type="button" onClick={() => { setTouched(null); goTo(0) }}>{w.today}</button>}
          </nav>
        </footer>
      )}

      {!unable && (
        <div className="corner" data-ink={backdrop.corner} inert={Boolean(zen)}>
          <button type="button" onClick={() => setMoment(MOMENTS[(MOMENTS.indexOf(moment) + 1) % MOMENTS.length])} aria-label={w.lightAria(w.moments[moment])} title={w.light} data-tour="light">
            <SunMark />{moment !== "now" && <span>{w.moments[moment]}</span>}
          </button>
          <div className="worlds">
            <button type="button" aria-expanded={worlds} aria-label={w.worldAria(w.worlds[worldId] ?? worldFor(worldId).name)} title={live || zen ? w.worldLocked : w.world} disabled={live || !!growing || !!zen} data-tour="world"
              onClick={() => setWorlds(!worlds)}><WorldMark /></button>
            {worlds && (
              <ul role="menu" data-tour="world-menu">
                {builtWorlds().map((x) => (
                  <li key={x.id}><button type="button" role="menuitemradio" aria-checked={x.id === worldId} onClick={() => chooseWorld(x.id)}>{w.worlds[x.id] ?? x.name}</button></li>
                ))}
              </ul>
            )}
          </div>
          <button type="button" aria-pressed={loud} aria-label={w.sound} title={`${w.sound}  ⌘K`} onClick={toggleSound} data-tour="sound"><SoundMark on={loud} /></button>
          <div className="zen-pick">
            <button type="button" aria-expanded={zenMenu} aria-label={w.zen.mode} title={zenWaits ? w.zen.locked : `${w.zen.mode}  Z`} aria-keyshortcuts="Z"
              disabled={!zenOffered || zenWaits || !!zen} data-tour="zen" onClick={() => { setWorlds(false); setZenMenu(!zenMenu) }}><ZenMark /></button>
            {zenMenu && (
              <div className="zen-menu" role="dialog" aria-label={w.zen.mode}>
                <p className="zen-title">{w.zen.mode}</p>
                <p className="zen-note">{w.zen.note}</p>
                <div className="lengths" role="radiogroup" aria-label={w.minutesGroup}>
                  {ZEN_LENGTHS.map((m) => (
                    <button key={m} type="button" role="radio" aria-checked={zenLength === m} onClick={() => setZenLength(m)}>{m}</button>
                  ))}
                  <span>{w.minUnit}</span>
                  <button type="button" role="radio" className="wide" aria-checked={zenLength === null} onClick={() => setZenLength(null)}>{w.zen.open}</button>
                </div>
                {impulseOn && <button type="button" className="zen-quote" role="switch" aria-checked={zenQuote} onClick={switchZenQuote}><span>{w.zen.quote}</span><i className="switch" aria-hidden="true" /></button>}
                <div className="do"><button type="button" className="main" autoFocus disabled={busy || zenWaits} onClick={sit}>{w.zen.sit}</button></div>
              </div>
            )}
          </div>
          <button type="button" aria-expanded={sheet !== null} aria-label={w.settings} title={`${w.settings}  ⌘,`} onClick={() => setSheet(sheet ? null : "settings")} data-tour="settings"><SettingsMark /></button>
        </div>
      )}

      {sheet && (
        <Settings choice={choice} access={store.access} lists={snapshot().lists} locked={tasks.some((x) => phase(x.session, now) === "Running") || Boolean(growing)} onKeys={() => setPanel("keys")} onAbout={() => setPanel("about")} onNews={() => setPanel("news")} onChange={change} onClose={() => setSheet(null)}
          onAllow={() => void (store.access === "denied" ? openPrivacySettings() : requestAccess().then(() => refresh()))} onTour={startTour} />
      )}
      {panel === "about" && <AboutPanel onClose={() => setPanel(null)} />}
      {panel === "news" && <NewsPanel onClose={() => setPanel(null)} />}
      {panel === "keys" && <KeysPanel onClose={() => setPanel(null)} />}
      {touring && <div className="tour-garden" data-tour="garden" aria-hidden="true" />}
      {touring && <Tour key={touring} onEnd={endTour} onStation={onStation} doneLabel={touring === "all" ? (hasOpen ? w.tourToTasks : w.tourFirstTask) : undefined}
        stations={touring === "coach" ? [allStations[1]] : touring === "path" ? [{ ...allStations[2], marks: ["garden", "footer"], text: w.tour.pathFirstTree + (choice.streak ? ` ${w.tour.streak}` : "") }] : stations} />}

      {problem ? (
        <div className="problem" role="alert"><span>{problem.message}</span><button type="button" onClick={problem.retry}>{w.retry}</button></div>
      ) : removed ? (
        <div className="problem" role="status"><span>{w.removed(removed.own.title)}</span><button type="button" onClick={undoRemove}>{w.undo}</button></div>
      ) : fileHint && (
        // The garden file could not be read, or a write was turned down: said once, quietly, with the way back.
        <div className="problem" role="status"><span>{fileHint.text}</span><button type="button" onClick={fileHint.act}>{fileHint.label}</button></div>
      )}
      <div className="fade" data-on={fading} />
      <Frames engine={engine} />
      
    </main>
  )
}

/** ink: the engine's verdict on the garden behind the words (useBackdrop); without one the ink of the whole garden holds. */
const Words = ({ children, alert, ink }: { children: ReactNode; alert?: boolean; ink?: "dark" | "light" }) => <section className="words" role={alert ? "alert" : undefined} data-ink={ink}>{children}</section>

type Ink = "dark" | "light"
/**
 * The engine's verdict on the garden behind the list and the corner: an event "zen-backdrop" with { lum, ink },
 * ink one word for both places or one per place ({ list, corner }). Kept as state, so a list that is drawn anew
 * keeps its ink; nothing until the first verdict, and the ink of the whole garden holds.
 */
function useBackdrop(): { list?: Ink; corner?: Ink } {
  const [ink, setInk] = useState<{ list?: Ink; corner?: Ink }>({})
  useEffect(() => {
    const ok = (x: unknown): x is Ink => x === "dark" || x === "light"
    const on = (e: Event) => {
      const k = (e as CustomEvent<{ lum?: unknown; ink?: unknown }>).detail?.ink
      if (ok(k)) setInk((was) => (was.list === k && was.corner === k ? was : { list: k, corner: k }))
      else if (k && typeof k === "object") {
        const { list, corner } = k as Record<string, unknown>
        setInk((was) => {
          const next = { list: ok(list) ? list : was.list, corner: ok(corner) ? corner : was.corner }
          return next.list === was.list && next.corner === was.corner ? was : next
        })
      }
    }
    window.addEventListener("zen-backdrop", on)
    return () => window.removeEventListener("zen-backdrop", on)
  }, [])
  return ink
}

function Choice({ first, firstSeed, task, now, open, busy, garden, onOpen, onBegin, onReturn, onCheck, onRename, onRemove }: {
  first?: boolean; firstSeed?: boolean; task: Task; now: number; open: boolean; busy: boolean; garden: boolean; onOpen: () => void; onBegin: (minutes: number) => void; onReturn: () => void; onCheck: () => void
  /** Every task without a running timer: a double click renames it, a right click or ⇧F10 offers to rename or delete. */
  onRename: (title: string) => void; onRemove: () => void
}) {
  const w = t()
  // The very first seed takes ten minutes, so the first tree comes soon; after that, the usual 25.
  const [minutes, setMinutes] = useState(firstSeed ? 10 : 25)
  const [menu, setMenu] = useState(false)
  /** A reminder deleted in Erinnerungen cannot come back: the menu asks first, in place. */
  const [asking, setAsking] = useState(false)
  const [editing, setEditing] = useState(false)
  const own = isOwn(task.key)
  const title = useRef<HTMLButtonElement>(null)
  const p = phase(task.session, now)
  const closeMenu = (back = true) => {
    setMenu(false)
    setAsking(false)
    if (back) title.current?.focus({ preventScroll: true })
  }
  useEffect(() => {
    if (!menu) return
    const away = (e: Event) => { if (!(e.target as Element).closest?.(".rowmenu")) closeMenu(false) }
    const esc = (e: KeyboardEvent) => e.key === "Escape" && closeMenu()
    window.addEventListener("pointerdown", away)
    window.addEventListener("keydown", esc)
    return () => { window.removeEventListener("pointerdown", away); window.removeEventListener("keydown", esc) }
  }, [menu]) // eslint-disable-line react-hooks/exhaustive-deps
  const editable = p === "Ready"
  return (
    <li data-open={open} data-key={task.key} onContextMenu={editable ? (e) => { e.preventDefault(); setMenu(true) } : undefined}>
      <div className="row">
        <button type="button" className="check" data-tour={first ? "pebble" : undefined} role="checkbox" aria-checked="false" disabled={busy} onClick={onCheck} aria-label={w.checkAria(task.title)} title={garden ? w.checkTitleGarden : w.checkTitle}>
          <SeedMark /><CheckMark />
        </button>
        {editing ? (
          <TitleField initial={task.title} onDone={(text) => { setEditing(false); requestAnimationFrame(() => title.current?.focus({ preventScroll: true })); if (text && text !== task.title) onRename(text) }} />
        ) : (
          <button type="button" ref={title} className="line" data-tour={first ? "title" : undefined} title={editable ? (own ? w.renameHint : w.renameHintReminder) : undefined}
            aria-expanded={p === "Ready" ? open : undefined} aria-keyshortcuts={editable ? "Shift+F10" : undefined} onClick={p === "Ready" ? onOpen : onReturn}
            onDoubleClick={editable ? () => { setMenu(false); setEditing(true) } : undefined}
            onKeyDown={editable ? (e) => { if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) { e.preventDefault(); setMenu(true) } } : undefined}>
            <span>{task.title}</span>
            {p !== "Ready" && <em>{p === "Finished" ? w.grown : `${p === "Paused" ? `${w.rests} ` : ""}${clock(remainingSeconds(task.session!, now))}`}</em>}
          </button>
        )}
      </div>
      {menu && (
        <div className="rowmenu" role="menu" aria-label={task.title}>
          {asking ? (
            <>
              <span className="rowmenu-ask">{w.confirmDeleteReminder}</span>
              <button type="button" role="menuitem" disabled={busy} onClick={() => { closeMenu(false); onRemove() }}>{w.remove}</button>
              <button type="button" role="menuitem" autoFocus onClick={() => closeMenu()}>{w.cancel}</button>
            </>
          ) : (
            <>
              <button type="button" role="menuitem" autoFocus onClick={() => { setMenu(false); setEditing(true) }}>{w.rename}</button>
              <button type="button" role="menuitem" disabled={busy} onClick={() => { if (own) { closeMenu(false); onRemove() } else setAsking(true) }}>{w.remove}</button>
            </>
          )}
        </div>
      )}
      <div className="open" inert={!open}>
        <div>
          {task.note && <p className="note">{task.note}</p>}
          <div className="lengths" role="radiogroup" aria-label={w.minutesGroup}>
            {LENGTHS.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={m === minutes} onClick={() => setMinutes(m)}>{m}</button>
            ))}
            <span>{w.minUnit}</span>
          </div>
          <div className="do"><button type="button" className="main" disabled={busy} onClick={() => onBegin(minutes)}>{w.plantSeed}</button></div>
        </div>
      </div>
    </li>
  )
}

/** One line to type a title into. Return keeps it, Esc lets it go. Typing in Japanese confirms with Return first. */
function TitleField({ initial = "", placeholder, onDone, onAdd, addLabel }: { initial?: string; placeholder?: string; onDone: (title: string) => void; onAdd?: (title: string) => Promise<boolean>; addLabel?: string }) {
  const [text, setText] = useState(initial)
  const done = useRef(false)
  const add = () => { const title = text.trim(); if (onAdd && title) void onAdd(title).then((ok) => ok && setText("")) }
  return (
    <>
    <input className="field" autoFocus value={text} placeholder={placeholder} maxLength={200} aria-label={placeholder ?? t().rename}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation()
        // WebKit ends the composition before this key arrives; 229 marks the key that confirmed it.
        if (e.nativeEvent.isComposing || e.keyCode === 229) return
        if (e.key === "Enter") {
          const title = text.trim()
          if (onAdd) add()
          else { done.current = true; onDone(title) }
        } else if (e.key === "Escape") { done.current = true; onDone(onAdd ? "" : initial) }
      }}
      onBlur={() => {
        if (done.current) return
        // Leaving the field never adds a task; a title being renamed is kept as typed.
        if (onAdd) { if (!text.trim()) onDone("") }
        else onDone(text.trim() || initial)
      }} />
    {/* Besides Return, a quiet button; pressing it keeps the focus in the field for the next task. */}
    {onAdd && addLabel && <button type="button" className="field-add" disabled={!text.trim()} onMouseDown={(e) => e.preventDefault()} onClick={add}>{addLabel}</button>}
    </>
  )
}

/** The quiet last line of the list: a new task for today, in whichever source is chosen. */
function NewTask({ open, onOpen, onAdd }: { open: boolean; onOpen: (open: boolean) => void; onAdd: (title: string) => Promise<boolean> }) {
  const w = t()
  if (!open) {
    return <button type="button" className="line add" data-tour="add" onClick={() => onOpen(true)} title={`${w.newTask}  ⌘N`}><PlusMark /><span>{w.newTask}</span></button>
  }
  return (
    <div className="row add">
      <PlusMark />
      <TitleField placeholder={w.newTaskHint} onAdd={onAdd} addLabel={w.addTaskButton} onDone={() => onOpen(false)} />
      <small className="field-keys" aria-hidden="true">{w.fieldKeys}</small>
    </div>
  )
}

/** While a tree grows there is almost nothing else. The words come back when you move. */
function Company({ task, now, busy, showClock, firstTime, onRest, onGoOn, onFinish, onStop, onAsleep }: { task: Task; now: number; busy: boolean; showClock?: boolean; firstTime?: boolean; onRest: () => void; onGoOn: () => void; onFinish: () => void; onStop: () => void; onAsleep: (asleep: boolean) => void }) {
  const w = t()
  const p = phase(task.session, now)
  const [awake, setAwake] = useState(true)
  useEffect(() => {
    let t = setTimeout(() => setAwake(false), 5000)
    const stir = () => {
      setAwake(true)
      clearTimeout(t)
      t = setTimeout(() => setAwake(false), 3500)
    }
    for (const e of ["pointermove", "pointerdown", "keydown"]) window.addEventListener(e, stir)
    return () => {
      clearTimeout(t)
      for (const e of ["pointermove", "pointerdown", "keydown"]) window.removeEventListener(e, stir)
    }
  }, [])
  const sleeping = !(awake || p !== "Running")
  useEffect(() => { onAsleep(sleeping) }, [sleeping, onAsleep])
  useEffect(() => () => onAsleep(false), [onAsleep])
  return (
    <section className="company" data-awake={!sleeping} data-phase={p} aria-label={w.focus}>
      <h1>{task.title}</h1>
      <p className="time" role="timer" aria-live="off">{p === "Finished" ? w.fullyGrown : task.session ? clock(remainingSeconds(task.session, now)) : ""}</p>
      {/* The time of day under the countdown, quieter, and still there when the rest has faded. */}
      {showClock && <p className="now">{timeOfDay(new Date(now))}</p>}
      {/* The first time the controls fade, one quiet word says how they come back. */}
      {firstTime && !awake && p === "Running" && <p className="stir">{w.stirHint}</p>}
      {firstTime && awake && p === "Running" && <p className="stir">{w.timeUpHint}</p>}
      <div className="do">
        {p === "Running" && <button type="button" disabled={busy} onClick={onRest}>{w.pause}</button>}
        {p === "Paused" && <button type="button" className="main" disabled={busy} onClick={onGoOn}>{w.goOn}</button>}
        <button type="button" className={p === "Finished" ? "main" : ""} disabled={busy} onClick={onFinish}>{busy && p === "Finished" ? w.planting : w.done}</button>
        <button type="button" className="stay" disabled={busy} onClick={onStop}>{p === "Finished" ? w.notYet : w.stopForNow}</button>
      </div>
    </section>
  )
}

/**
 * Sitting in the zen mode: no title, no tree, only the time (left, or sat so far when open) and the way up again.
 * Like the focus view, the controls fall asleep after a few seconds; standing up stays, quiet, in the middle.
 */
function ZenView({ zen, now, busy, side, showClock, onRest, onGoOn, onStand, onAsleep }: { zen: Zen; now: number; busy: boolean; side: "left" | "center" | "right"; showClock?: boolean; onRest: () => void; onGoOn: () => void; onStand: () => void; onAsleep: (asleep: boolean) => void }) {
  const w = t()
  const p = zenPhase(zen, now)
  const [awake, setAwake] = useState(true)
  useEffect(() => {
    let t = setTimeout(() => setAwake(false), 5000)
    const stir = () => {
      setAwake(true)
      clearTimeout(t)
      t = setTimeout(() => setAwake(false), 3500)
    }
    for (const e of ["pointermove", "pointerdown", "keydown"]) window.addEventListener(e, stir)
    return () => {
      clearTimeout(t)
      for (const e of ["pointermove", "pointerdown", "keydown"]) window.removeEventListener(e, stir)
    }
  }, [])
  const sleeping = !(awake || p !== "Running")
  useEffect(() => { onAsleep(sleeping) }, [sleeping, onAsleep])
  useEffect(() => () => onAsleep(false), [onAsleep])
  const left = zenLeft(zen, now)
  return (
    <section className="company zen" data-awake={!sleeping} data-phase={p} data-side={side} aria-label={w.zen.mode}>
      <h1>{w.zen.mode}</h1>
      <p className="time" role="timer" aria-live="off">{p === "Finished" ? w.zen.timeUp : zenClock(left ?? zenElapsed(zen, now))}</p>
      {showClock && <p className="now">{timeOfDay(new Date(now))}</p>}
      <div className="do">
        {p === "Running" && <button type="button" disabled={busy} onClick={onRest}>{w.pause}</button>}
        {p === "Paused" && <button type="button" className="main" disabled={busy} onClick={onGoOn}>{w.goOn}</button>}
        <button type="button" className={p === "Finished" ? "stay main" : "stay"} disabled={busy} onClick={onStand}>{w.zen.standUp}</button>
      </div>
    </section>
  )
}

function Past({ trees, touched, onTouch }: { trees: Tree[]; touched: string | null; onTouch: (key: string) => void }) {
  if (!trees.length) return <p className="soft">{t().freeDay}</p>
  const minutes = Math.round(trees.reduce((n, t) => n + t.minutes, 0))
  return (
    <>
      <ul className="tasks">
        {[...trees].sort((a, b) => (a.time ?? "").localeCompare(b.time ?? "")).map((t) => (
          <li key={t.key} data-on={t.key === touched}><button type="button" className="line" onClick={() => onTouch(t.key)}><Leaf /><span>{t.name}</span></button></li>
        ))}
      </ul>
      <p className="soft">{t().focusMinutes(minutes)}</p>
    </>
  )
}

/** Each language's own quotation marks; French keeps a no-break space inside its guillemets. */
const QUOTE_MARKS: Record<Lang, [string, string]> = {
  de: ["\u00BB", "\u00AB"], en: ["\u201C", "\u201D"], fr: ["\u00AB\u00A0", "\u00A0\u00BB"],
  es: ["\u00AB", "\u00BB"], it: ["\u00AB", "\u00BB"], ja: ["\u300C", "\u300D"],
}

/**
 * The impulse, set like a quote in a magazine: lines broken by sense on two edges, a hanging opening mark before
 * the first edge, and its source small below. The garden's own words wear the same marks, without a source.
 * A click shows another one.
 */
function ImpulseQuote({ impulse, place, on, lang, label, onNext }: { impulse: Impulse; place: "overview" | "focus"; on: boolean; lang: Lang; label: string; onNext: () => void }) {
  const lines = linesOf(impulse.text[lang])
  const by = impulse.by ? impulse.by[lang] : null
  const [open, close] = QUOTE_MARKS[lang]
  return (
    <figure className="impulse" lang={lang} data-place={place} data-own={!by} data-on={on} aria-hidden={!on || undefined} inert={!on}>
      <blockquote>
        {lines.map((l, i) => (
          <span className="impulse-line" data-edge={l.edge} style={{ "--i": i } as CSSProperties} key={i}>
            {i === 0 && <span className="impulse-hang">{open}</span>}
            {l.text}
            {i === lines.length - 1 && close}
          </span>
        ))}
      </blockquote>
      {by && <figcaption>{by}</figcaption>}
      {/* The whole quote is the button; it says what it does, the words stay readable as text. */}
      <button type="button" className="impulse-next" title={label} aria-label={label} onClick={onNext} />
    </figure>
  )
}

/** The number turns over once, when the lamp on the path lights. */
function Roll({ from, to }: { from: number; to: number }) {
  const [n, setN] = useState(from)
  useEffect(() => {
    const t = setTimeout(() => setN(to), 1900)
    return () => clearTimeout(t)
  }, [to])
  return <p className="big" key={n} data-new={n !== from}>{n}</p>
}

/** Dark ink by day, light ink from dusk on. Follows the light in the scene. */
function useInk(engine: { current: Engine | null }, ready: boolean, moment: Moment, now: number) {
  const [ink, setInk] = useState<"dark" | "light">("light")
  useEffect(() => {
    const t = setTimeout(() => engine.current && setInk(engine.current.light.ink), 120)
    return () => clearTimeout(t)
  }, [engine, ready, moment, Math.floor(now / 30000)])
  return ink
}

/** With ?dev, F shows the measured frame times of the last ten seconds. Off otherwise. */
const DEV = new URLSearchParams(location.search).has("dev")
function Frames({ engine }: { engine: { current: Engine | null } }) {
  const [text, setText] = useState<string | null>(null)
  const on = text !== null
  useEffect(() => {
    if (!DEV) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== "f" || e.metaKey || e.ctrlKey || e.altKey || !engine.current) return
      engine.current.stats.frames.length = 0
      setText((t) => (t === null ? "Messe…" : null))
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  }, [engine])
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => {
      const e = engine.current, f = [...(e?.stats.frames ?? [])].sort((a, b) => a - b)
      if (!e || !f.length) return
      const at = (q: number) => f[Math.min(f.length - 1, Math.floor(f.length * q))].toFixed(1)
      setText(`${f.length} frames, median ${at(0.5)} ms, 95% ${at(0.95)} ms, worst ${at(1)} ms, over 25 ms: ${f.filter((x) => x > 25).length}. Page ${innerWidth}x${innerHeight}, drawn at ${e.stats.scale.toFixed(2)} of ${devicePixelRatio}`)
    }, 1000)
    return () => clearInterval(t)
  }, [on, engine])
  return on ? <p className="frames">{text}</p> : null
}

const Leaf = () => <svg viewBox="0 0 24 24" className="mark" aria-hidden="true"><path d="M5 19C4 10 10 5 20 4c0 10-5 16-13 14M5 20c2-5 5-8 9-10" /></svg>
const CheckMark = () => <svg viewBox="0 0 24 24" className="mark tick" aria-hidden="true"><path d="M6.5 12.5 10.5 16.5 18 8" /></svg>
/** A pebble on raked gravel. */
const SeedMark = () => <svg viewBox="0 0 24 24" className="mark" aria-hidden="true"><path d="M5 13.200c0-2.900 3.100-4.700 7-4.700s7 1.700 7 4.200-3 4-7 4-7-1-7-3.500Z" /><path d="M2.800 19.600c4.500 1.300 13.900 1.300 18.400 0" opacity="0.5" /></svg>
const Arrow = ({ back }: { back?: boolean }) => <svg viewBox="0 0 24 24" className="mark" aria-hidden="true"><path d={back ? "M12 19V6M6.500 11 12 5.500 17.500 11" : "M12 5v13M6.500 13 12 18.500 17.500 13"} /></svg>
const SunMark = () => <svg viewBox="0 0 24 24" className="mark" aria-hidden="true"><path d="M8 12a4 4 0 1 0 8 0 4 4 0 0 0-8 0ZM12 3v1.500M12 19.500V21M3 12h1.500M19.500 12H21M5.600 5.600l1 1M17.400 17.400l1 1M5.600 18.400l1-1M17.400 6.600l1-1" /></svg>
const WorldMark = () => <svg viewBox="0 0 24 24" className="mark" aria-hidden="true"><path d="M3 17.5c2.500-1.200 4.500-1.200 6 0s3.500 1.200 6 0 4.500-1.200 6 0M5 13.500 9.500 6l3.200 5 1.800-2.500L19 13.500" /></svg>
/** An ensō: one open brush circle, thicker where the brush set down, thinning to the gap at the top right. */
const ZenMark = () => <svg viewBox="0 0 24 24" className="mark" aria-hidden="true"><path d="M16.600 5.500A8 8 0 1 0 19.300 8.700" /><path d="M4.800 15.600a8 8 0 0 0 4.200 3.800" strokeWidth="2.600" /></svg>
const PlusMark = () => <svg viewBox="0 0 24 24" className="mark" aria-hidden="true"><path d="M12 6.5v11M6.5 12h11" /></svg>
const SoundMark = ({ on }: { on: boolean }) => <svg viewBox="0 0 24 24" className="mark" aria-hidden="true"><path d="M5 10v4h3l4 3.500v-11L8 10Z" />{on ? <path d="M15 9.500c1.500 1.500 1.500 3.500 0 5M17.500 7c3 3 3 7 0 10" /> : <path d="m15.500 10 4.500 4.500M20 10l-4.500 4.500" />}</svg>


/**
 * When a task is ticked off it glides down to the finished ones instead of jumping there:
 * every row remembers where it stood and eases from there to its new place.
 */
function useGlide(): (el: HTMLUListElement | null) => void {
  const tops = useRef(new Map<string, number>())
  const list = useRef<HTMLUListElement | null>(null)
  useLayoutEffect(() => {
    const ul = list.current
    if (!ul) return
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches
    const next = new Map<string, number>()
    // Open and finished tasks sit in two lists, so rows are followed by where they stand on screen.
    for (const li of document.querySelectorAll<HTMLLIElement>(".tasks > li[data-key]")) {
      const key = li.dataset.key!, top = li.getBoundingClientRect().top
      next.set(key, top)
      const was = tops.current.get(key)
      if (was !== undefined && was !== top && !still)
        li.animate([{ transform: `translateY(${was - top}px)`, opacity: 1 }, { transform: "translateY(0)" }], { duration: 1100, easing: "cubic-bezier(0.25, 0.8, 0.25, 1)" })
    }
    tops.current = next
  })
  return (el) => { list.current = el }
}
