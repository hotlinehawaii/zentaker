// The garden's settings, kept in garten.json next to the trees. Missing or odd values fall back
// to the defaults, so an older file or a hand edit never breaks the garden.
import { LANGS, type Lang } from "./i18n.ts"
import { EVERY, type Every } from "./impulses.ts"

export type Source = "reminders" | "garden"
/** Where the time of day shows: nowhere, next to the date, in the focus view, or both. */
export type Clock = "off" | "overview" | "focus" | "both"
export const CLOCKS: Clock[] = ["off", "overview", "focus", "both"]
/**
 * visible: how many open tasks stand in the list; 0 shows all of them.
 * adding: whether the overview offers a line for a new task. Off by default, to keep the garden quiet; ⌘N works either way.
 */
/** streak: the days in a row at the bottom left. clock: the time of day next to the date. menuBar: a small sign in the Mac's menu bar; closing the window then keeps the app running there. */
export type Settings = { lang: Lang | "system"; visible: number; source: Source; adding: boolean; list: string | null; streak: boolean; clock: Clock; menuBar: boolean; toured: boolean; coached: boolean; coachedPath: boolean; impulses: boolean; impulseEvery: Every }

/** list: one list from Erinnerungen by its id, or null for "Heute" across all lists. */
export const DEFAULTS: Settings = { lang: "system", visible: 5, source: "reminders", adding: false, list: null, streak: true, clock: "off", menuBar: false, toured: false, coached: false, coachedPath: false, impulses: true, impulseEvery: "day" }
/** More than this is allowed, with a word that it rarely helps. */
export const RECOMMENDED = 5

export function readSettings(raw: unknown): Settings {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof Settings, unknown>>
  const lang = s.lang === "system" || LANGS.includes(s.lang as Lang) ? (s.lang as Settings["lang"]) : DEFAULTS.lang
  const visible = typeof s.visible === "number" && Number.isInteger(s.visible) && s.visible >= 0 && s.visible <= 20 ? s.visible : DEFAULTS.visible
  const source = s.source === "garden" || s.source === "reminders" ? s.source : DEFAULTS.source
  const adding = typeof s.adding === "boolean" ? s.adding : DEFAULTS.adding
  const list = typeof s.list === "string" && s.list ? s.list : null
  const streak = typeof s.streak === "boolean" ? s.streak : DEFAULTS.streak
  // An older file has a plain on or off, which meant next to the date.
  const clock = s.clock === true ? "overview" : CLOCKS.includes(s.clock as Clock) ? (s.clock as Clock) : DEFAULTS.clock
  const menuBar = typeof s.menuBar === "boolean" ? s.menuBar : DEFAULTS.menuBar
  // toured: the welcome tour was seen or skipped once; it never starts by itself again.
  const toured = s.toured === true
  // coached: the one station about the pebble and the title was seen, after the first task stood in the list.
  const coached = s.coached === true
  // coachedPath: the station about the path was seen, with the first tree standing on it.
  const coachedPath = s.coachedPath === true
  // impulses: a sentence or a quote over the garden; impulseEvery: when a new one comes.
  const impulses = typeof s.impulses === "boolean" ? s.impulses : DEFAULTS.impulses
  const impulseEvery = EVERY.includes(s.impulseEvery as Every) ? (s.impulseEvery as Every) : DEFAULTS.impulseEvery
  return { lang, visible, source, adding, list, streak, clock, menuBar, toured, coached, coachedPath, impulses, impulseEvery }
}

/**
 * The open tasks to show: the first `visible`, and always the one whose timer is running or resting,
 * so a session never disappears from view. Returns what is shown and how many wait below.
 */
export function limit<T>(open: T[], visible: number, keep: (t: T) => boolean): { shown: T[]; hidden: number } {
  if (visible <= 0 || open.length <= visible) return { shown: open, hidden: 0 }
  const shown = open.slice(0, visible)
  const held = open.slice(visible).filter(keep)
  for (const h of held) {
    // The kept task takes the last free place, so the list keeps its length.
    const drop = [...shown].reverse().find((s) => !keep(s))
    if (drop) shown.splice(shown.lastIndexOf(drop), 1)
    shown.push(h)
  }
  const order = new Map(open.map((t, i) => [t, i]))
  shown.sort((a, b) => order.get(a)! - order.get(b)!)
  return { shown, hidden: open.length - shown.length }
}
