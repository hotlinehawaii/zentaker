// The settings: a sheet of paper that slides in from the right over the garden, in the same tone as the
// world menu. Three tabs, each fits on one screen. Every choice sits in a light card: the name on the left,
// the menu or switch on the right, always in the same place. Every choice applies at once; nothing to save.
import { reportBug } from "./bug.ts"
import { createContext, useContext, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKey, type ReactNode } from "react"
import { loginItem, openLoginItems, type Access, type List } from "./data.ts"
import { LANG_NAMES, LANGS, systemLang, t, UNCHECKED, wordsFor, type Lang } from "./i18n.ts"
import { EVERY, type Every } from "./impulses.ts"
import { CLOCKS, RECOMMENDED, type Settings as Choice } from "./settings.ts"

/** Shown so one can see what could be connected one day. Nothing behind them yet. */
export const LATER = ["Things", "Obsidian", "OmniFocus", "Todoist", "Microsoft To Do", "Google Tasks", "TickTick", "Notion"]
const STEPS = [1, 2, 3, 4, 5, 0]
const TABS = ["tasks", "display", "general"] as const
type Tab = (typeof TABS)[number]
/** The tab last open, for the next time the sheet opens in this session. */
let lastTab: Tab = "tasks"

type Props = {
  choice: Choice
  access: Access
  /** The lists in Erinnerungen, to pick one. */
  lists: List[]
  onChange: (next: Partial<Choice>) => void
  onAllow: () => void
  /** Shows the welcome tour again. */
  onTour: () => void
  /** Opens the small windows for the shortcuts and for "About Zentaker". */
  onKeys: () => void
  onAbout: () => void
  onNews: () => void
  onClose: () => void
  /** While a tree grows its task must not vanish, so the source stays. */
  locked: boolean
}

export function Settings({ choice, access, lists, onChange, onAllow, onClose, onTour, onKeys, onAbout, onNews, locked }: Props) {
  const w = t()
  const sheet = useRef<HTMLElement>(null)
  const [tab, setTabState] = useState<Tab>(lastTab)
  const setTab = (next: Tab) => { lastTab = next; setTabState(next) }
  // Opening puts the focus on the chosen tab, closing gives it back to where it was (the settings button, as a rule).
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    sheet.current?.querySelector<HTMLElement>("[role=tab][aria-selected=true]")?.focus({ preventScroll: true })
    return () => {
      const back = before && before !== document.body && before.isConnected ? before : (document.querySelector<HTMLElement>(".corner [data-tour=settings]") ?? document.querySelector<HTMLElement>("main.grove"))
      back?.focus({ preventScroll: true })
    }
  }, [])

  // Tab stays on the sheet while it is open.
  const trap = (e: ReactKey) => {
    if (e.key !== "Tab" || !sheet.current) return
    const all = [...sheet.current.querySelectorAll<HTMLElement>("button:not(:disabled):not([role=tab][aria-selected=false]), select:not(:disabled)")].filter((el) => el.offsetParent !== null)
    const unique = [...new Set(all)]
    if (!unique.length) return
    // Every Tab is passed on here, so buttons are reached too when macOS keyboard navigation is off.
    e.preventDefault()
    const at = unique.indexOf(document.activeElement as HTMLElement)
    const next = at < 0 ? (e.shiftKey ? unique.length - 1 : 0) : (at + (e.shiftKey ? -1 : 1) + unique.length) % unique.length
    unique[next].focus()
  }
  // When a tree starts to grow, the source and the tour turn off. A focus that sat on one of them goes to the chosen tab.
  useEffect(() => {
    if (!locked) return
    const at = document.activeElement
    if (at === document.body || (at instanceof HTMLButtonElement || at instanceof HTMLSelectElement) && at.disabled)
      sheet.current?.querySelector<HTMLElement>("[role=tab][aria-selected=true]")?.focus({ preventScroll: true })
  }, [locked])
  // Left and right arrows move between the tabs, as in every tab bar.
  const tabKeys = (e: ReactKey) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return
    e.preventDefault()
    const next = e.key === "Home" ? TABS[0] : e.key === "End" ? TABS[TABS.length - 1] : TABS[(TABS.indexOf(tab) + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length]
    setTab(next)
    requestAnimationFrame(() => sheet.current?.querySelector<HTMLElement>(`#tab-${next}`)?.focus())
  }

  // Whether the app starts at login lives in macOS, so it is asked each time the sheet opens.
  const [login, setLogin] = useState<Awaited<ReturnType<typeof loginItem>>>("unavailable")
  useEffect(() => { void loginItem().then(setLogin).catch(() => setLogin("unavailable")) }, [])
  const toggleLogin = () => void loginItem(login === "off").then(setLogin).catch(() => undefined)

  const sys = systemLang()
  const tooMany = choice.visible === 0 || choice.visible > RECOMMENDED
  const names: Record<Tab, string> = { tasks: w.tasksHeading, display: w.display, general: w.general }

  return (
    <>
      <div className="dim" onPointerDown={onClose} />
      <aside className="sheet" ref={sheet} role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabIndex={-1} onKeyDown={trap}>
        <header>
          <h2 id="sheet-title">{w.settings}</h2>
          <button type="button" className="shut" onClick={onClose} aria-label={w.close} title={`${w.close}  esc`}><CloseMark /></button>
        </header>

        <div className="tabs" role="tablist" aria-label={w.settings} onKeyDown={tabKeys}>
          {TABS.map((id) => (
            <button key={id} id={`tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls={tab === id ? `panel-${id}` : undefined}
              tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>{names[id]}</button>
          ))}
        </div>

        {tab === "tasks" && (
          <section id="panel-tasks" role="tabpanel" aria-labelledby="tab-tasks">
            <Card note={locked ? w.sourceLocked : choice.source === "reminders" ? (access === "granted" ? (choice.list && lists.some((l) => l.id === choice.list) ? w.listNote : w.remindersOn) : undefined) : w.gardenNote}>
              <Pick label={w.source} value={choice.source} disabled={locked} title={locked ? w.sourceLocked : undefined}
                onChange={(v) => onChange({ source: v as Choice["source"] })}>
                <option value="reminders">{w.reminders}</option>
                <option value="garden">{w.garden}</option>
                <option value="later" disabled>{w.moreApps}</option>
              </Pick>
              {choice.source === "reminders" && access !== "granted" && (
                <div className="row state">
                  <span className="warn">{access === "denied" ? w.remindersOff : w.remindersAsk}</span>
                  <button type="button" className="act" onClick={onAllow}>{access === "denied" ? w.openSystemSettings : w.allowAccess}</button>
                </div>
              )}
              {choice.source === "reminders" && access === "granted" && lists.length > 0 && (
                <Pick label={w.whichList} value={lists.some((l) => l.id === choice.list) ? choice.list! : ""} disabled={locked}
                  onChange={(v) => onChange({ list: v || null })}>
                  <option value="">{w.todayAll}</option>
                  {lists.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
                </Pick>
              )}
            </Card>

            <Card note={tooMany ? w.tooMany : w.visibleNote} warn={tooMany}>
              <Pick label={w.visible} value={String(choice.visible)} onChange={(v) => onChange({ visible: Number(v) })}>
                {STEPS.map((n) => <option key={n} value={n}>{n === 0 ? w.all : n}</option>)}
              </Pick>
            </Card>
          </section>
        )}

        {tab === "display" && (
          <section id="panel-display" role="tabpanel" aria-labelledby="tab-display">
            <Card note={w.clockShort}>
              <Pick label={w.showClock} value={choice.clock} onChange={(v) => onChange({ clock: v as Choice["clock"] })}>
                {CLOCKS.map((c) => <option key={c} value={c}>{w.clockWhere[c]}</option>)}
              </Pick>
            </Card>
            <Card note={w.showStreakNote}>
              <Switch label={w.showStreak} on={choice.streak} onChange={() => onChange({ streak: !choice.streak })} />
            </Card>
            <Card note={w.addNote}>
              <Switch label={w.addInOverview} on={choice.adding} onChange={() => onChange({ adding: !choice.adding })} />
            </Card>
            <Card note={choice.impulses ? w.impulseNote[choice.impulseEvery] : undefined}>
              <Switch label={w.showImpulses} on={choice.impulses} onChange={() => onChange({ impulses: !choice.impulses })} />
              {choice.impulses && (
                <Pick label={w.impulseEvery} value={choice.impulseEvery} onChange={(v) => onChange({ impulseEvery: v as Every })}>
                  {EVERY.map((e) => <option key={e} value={e}>{w.impulseWhen[e]}</option>)}
                </Pick>
              )}
            </Card>
          </section>
        )}

        {tab === "general" && (
          <section id="panel-general" role="tabpanel" aria-labelledby="tab-general">
            <Card note={UNCHECKED.includes(choice.lang === "system" ? sys : choice.lang) ? wordsFor(choice.lang === "system" ? sys : choice.lang).unchecked : undefined}>
              <Pick label={w.language} value={choice.lang} onChange={(v) => onChange({ lang: v as Choice["lang"] })}>
                <option value="system">{w.system(LANG_NAMES[sys])}</option>
                {LANGS.map((l: Lang) => <option key={l} value={l} lang={l}>{UNCHECKED.includes(l) ? `${LANG_NAMES[l]} · ${wordsFor(l).unchecked}` : LANG_NAMES[l]}</option>)}
              </Pick>
            </Card>
            <Card note={w.showMenuBarNote}>
              <Switch label={w.showMenuBar} on={choice.menuBar} onChange={() => onChange({ menuBar: !choice.menuBar })} />
            </Card>
            {login !== "unavailable" && <Card>
              <Switch label={w.launchAtLogin} on={login !== "off"} onChange={toggleLogin} />
              {login === "approval" && (
                <div className="row state">
                  <span className="warn">{w.launchWaiting}</span>
                  <button type="button" className="act" onClick={() => void openLoginItems()}>{w.openLoginItems}</button>
                </div>
              )}
            </Card>}

            {/* What does something instead of setting something: its own card, in green, without a control on the right. */}
            <Card note={locked ? w.tourLocked : undefined} own>
              <Go label={w.tourAgain} onClick={onTour} disabled={locked} />
              <Go label={w.keysHeading} onClick={onKeys} />
              <Go label={w.news} onClick={onNews} />
              <Go label={w.reportBug} onClick={reportBug} />
              <Go label={w.aboutApp} onClick={onAbout} />
            </Card>
          </section>
        )}
      </aside>
    </>
  )
}

/** A light card of rows, with at most one short sentence below it. */
// The sentence under a card describes its controls, so a screen reader reads it with them.
const NoteId = createContext<string | undefined>(undefined)
function Card({ children, note, warn, own }: { children: ReactNode; note?: string; warn?: boolean; own?: boolean }) {
  const id = useId()
  return (
    <>
      <NoteId.Provider value={note && !own ? id : undefined}><div className="card">{children}</div></NoteId.Provider>
      {note ? <p className="card-note" id={id} data-warn={warn}>{note}</p> : <div className="card-gap" />}
    </>
  )
}

/** A row with a choice: the name on the left, the macOS pop-up on the right. */
function Pick({ label, value, onChange, disabled, title, children }: {
  label: string; value: string; onChange: (value: string) => void; disabled?: boolean; title?: string; children: ReactNode
}) {
  return (
    <label className="row" title={title}>
      <span>{label}</span>
      <select value={value} disabled={disabled} aria-describedby={useContext(NoteId)} onChange={(e) => onChange(e.target.value)}>{children}</select>
    </label>
  )
}

/** A row with a switch. The whole row can be clicked. */
function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: () => void }) {
  return (
    <button type="button" className="row" role="switch" aria-checked={on} aria-describedby={useContext(NoteId)} onClick={onChange}>
      <span>{label}</span><i className="switch" aria-hidden="true" />
    </button>
  )
}

/** A row that does something instead of setting something: in dark green and medium weight, without a control on the right. */
function Go({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="row go" onClick={onClick} disabled={disabled} aria-describedby={useContext(NoteId)}>
      <span>{label}</span>
    </button>
  )
}

const CloseMark = () => <svg viewBox="0 0 24 24" className="mark" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></svg>
/** Three reeds at different heights: the settings. */
export const SettingsMark = () => (
  <svg viewBox="0 0 24 24" className="mark" aria-hidden="true"><path d="M5 20V4M12 20V4M19 20V4" opacity="0.55" /><path d="M3 9h4M10 15h4M17 7h4" /></svg>
)
