// A small window in the middle of the garden, for "About Zentaker" and the shortcuts. It keeps the keyboard
// to itself while open (Tab stays inside, Esc closes) and gives the focus back to where it was opened from.
import { useEffect, useRef, type ReactNode } from "react"
import { t } from "./i18n.ts"

export function Panel({ label, onClose, wide, children }: { label: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    return () => before?.focus?.({ preventScroll: true })
  }, [])
  // The main button takes the focus when the window opens and when it turns to the licences, never on a mere re-render.
  useEffect(() => { box.current?.querySelector<HTMLElement>("[data-first]")?.focus({ preventScroll: true }) }, [label, wide])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close.current(); return }
      // Every other key stays with the window: its own buttons and scrolling still work, the garden behind hears nothing.
      if (e.key !== "Tab" || !box.current) { if (!e.metaKey) e.stopPropagation(); return }
      const all = [...box.current.querySelectorAll<HTMLElement>("button:not(:disabled), summary, [tabindex='0']")].filter((el) => el.offsetParent !== null)
      if (!all.length) return
      e.preventDefault(); e.stopPropagation()
      const at = all.indexOf(document.activeElement as HTMLElement)
      if (at < 0) { all[e.shiftKey ? all.length - 1 : 0].focus(); return }
      all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus()
    }
    // Before every other key handler of the page: the garden behind must not walk or open anything.
    addEventListener("keydown", key, true)
    return () => removeEventListener("keydown", key, true)
  }, [])
  return (
    <div className="panel-layer">
      <div className="panel-dim" onPointerDown={() => close.current()} />
      <div className={wide ? "panel wide" : "panel"} ref={box} role="dialog" aria-modal="true" aria-label={label}>
        {children}
      </div>
    </div>
  )
}

/** Every key the garden knows, as its own small window (also from the Help menu). */
export function KeysPanel({ onClose }: { onClose: () => void }) {
  const w = t()
  const rows: [string, string][] = [
    ["⌘ ,", w.keys.settings], ["⌘ N", w.keys.newTask], ["⌘ K", w.keys.sound], ["⌘ L", w.keys.light], ["⌘ 1 – 4", w.keys.worlds],
    ["Z", w.keys.zen], [w.spaceKey, w.keys.pause], ["← →", w.keys.days], ["⌘ ↓", w.keys.today], ["⌃ ⌘ F", w.keys.full], ["Esc", w.keys.close],
  ]
  return (
    <Panel label={w.keysHeading} onClose={onClose}>
      <div className="keys-panel">
        <h3>{w.keysHeading}</h3>
        <dl>{rows.map(([k, what]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{what}</dd></div>)}</dl>
        <div className="panel-do end"><button type="button" className="main" data-first onClick={onClose}>{w.close}</button></div>
      </div>
    </Panel>
  )
}
