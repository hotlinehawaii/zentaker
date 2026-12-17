// The welcome tour: a soft veil over the garden that leaves one place open, and a small card of
// paper beside it. Only HTML over the scene: no camera moves, nothing more drawn in 3D.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { t } from "./i18n.ts"

export type Station = {
  /** The places to leave open, by their data-tour mark; none or missing means a card in the middle. */
  marks: string[]
  title: string
  text: string
  /** Put the card beside the open place, for a single row in a list it would otherwise cover. */
  beside?: boolean
  /** Put the card at the top, over the first open place, when the places reach across the window. */
  top?: boolean
}

type Box = { x: number; y: number; w: number; h: number }
const PAD = 12

/** One open place per mark that is on screen, each around everything that carries the mark. */
function places(marks: string[]): Box[] {
  // Several places side by side get a narrower margin, so their openings do not run into each other.
  const pad = marks.length > 1 ? 5 : PAD
  return marks.map((m) => around([m], pad)).filter((b): b is Box => b !== null)
}

/** One box around every mark that is on screen, or null when none is. */
function around(marks: string[], pad = PAD): Box | null {
  const rects = marks
    .flatMap((m) => [...document.querySelectorAll(`[data-tour="${m}"]`)])
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0)
  if (!rects.length) return null
  const x0 = Math.min(...rects.map((r) => r.left)), y0 = Math.min(...rects.map((r) => r.top))
  const x1 = Math.max(...rects.map((r) => r.right)), y1 = Math.max(...rects.map((r) => r.bottom))
  // Inside the window, so the ring is never cut at an edge.
  const e = 4
  const x = Math.max(e, x0 - pad), y = Math.max(e, y0 - pad)
  return { x, y, w: Math.min(innerWidth - e, x1 + pad) - x, h: Math.min(innerHeight - e, y1 + pad) - y }
}

export function Tour({ stations, onEnd, onStation, doneLabel }: { stations: Station[]; onEnd: () => void; onStation?: (i: number) => void; doneLabel?: string }) {
  const w = t()
  const [i, setI] = useState(0)
  const [holes, setHoles] = useState<Box[]>([])
  const [card, setCard] = useState<{ x: number; y: number } | null>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  // The latest callbacks without new effects on every tick of the app.
  const end = useRef(onEnd)
  end.current = onEnd
  const told = useRef(onStation)
  told.current = onStation
  const station = stations[Math.min(i, stations.length - 1)]
  const last = i >= stations.length - 1
  const count = stations.length
  const sig = `${i}|${station.marks.join(",")}|${station.beside ?? ""}|${station.top ?? ""}`

  const go = useCallback((d: number) => {
    setI((n) => {
      const to = n + d
      if (to >= count) { end.current(); return n }
      return Math.max(0, to)
    })
  }, [count])
  useEffect(() => { told.current?.(i) }, [i])

  // Where the open place is, and where the card goes: below it if there is room, else above, never off screen.
  const place = useCallback(() => {
    const b = around(station.marks)
    setHoles(places(station.marks))
    const c = cardRef.current
    if (!c) return
    const cw = c.offsetWidth, ch = c.offsetHeight, vw = innerWidth, vh = innerHeight, m = 24
    if (!b) { setCard({ x: (vw - cw) / 2, y: (vh - ch) / 2 }); return }
    const below = b.y + b.h + 14, above = b.y - ch - 14
    const y = below + ch <= vh - m ? below : above >= m ? above : Math.max(m, Math.min(vh - ch - m, b.y + b.h / 2 - ch / 2))
    // Beside the place when asked, or when neither above nor below has room, so the card never covers what it explains.
    const room = b.x + b.w + 14 + cw <= vw - m
    // Beside a row, the card starts at the row's height, so it reads as belonging to it.
    if (station.beside && room) { setCard({ x: b.x + b.w + 14, y: Math.max(m, Math.min(vh - ch - m, b.y - 6)) }); return }
    if (station.top) {
      const first = places(station.marks)[0] ?? b
      setCard({ x: Math.max(m, Math.min(vw - cw - m, first.x + first.w / 2 - cw / 2)), y: Math.max(88, first.y - ch - 14) }) // below the corner signs, which stay readable
      return
    }
    const side = y !== below && y !== above
    const x = side ? (room ? b.x + b.w + 14 : b.x - cw - 14) : b.x + b.w / 2 > vw / 2 ? b.x + b.w - cw : b.x
    setCard({ x: Math.max(m, Math.min(vw - cw - m, x)), y })
  }, [sig]) // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => { place() }, [place])
  useEffect(() => {
    const again = () => place()
    addEventListener("resize", again)
    // Lists settle, menus open and fonts arrive after the first frame; look again a few times, cheaply.
    const t1 = setTimeout(again, 120), t2 = setTimeout(again, 600)
    return () => { removeEventListener("resize", again); clearTimeout(t1); clearTimeout(t2) }
  }, [place])
  // The main button has the focus at each station; when the tour ends, the focus goes back where it was.
  useEffect(() => { if (card) next.current?.focus({ preventScroll: true }) }, [i, card !== null]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    return () => before?.focus?.({ preventScroll: true })
  }, [])

  // The tour's keys come first: arrows must not walk the garden, Tab stays on the card,
  // Return and Space press the button that has the focus, and nothing behind the veil.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const k = e.key
      if (e.metaKey) return
      const inCard = Boolean((document.activeElement as Element | null)?.closest?.(".tour-card"))
      if (k === "Tab") {
        const all = [...(cardRef.current?.querySelectorAll<HTMLElement>("button") ?? [])]
        if (!all.length) return
        e.preventDefault(); e.stopPropagation()
        const at = all.indexOf(document.activeElement as HTMLElement)
        all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus()
        return
      }
      if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Enter", "Escape", " "].includes(k)) return
      if ((k === "Enter" || k === " ") && inCard) { e.stopPropagation(); return }
      e.preventDefault()
      e.stopPropagation()
      if (k === "Escape") end.current()
      else if (k === "ArrowRight" || k === "Enter") go(1)
      else if (k === "ArrowLeft") go(-1)
    }
    addEventListener("keydown", key, true)
    return () => removeEventListener("keydown", key, true)
  }, [go])

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text" onWheel={(e) => e.stopPropagation()}>
      <Veil holes={holes} />
      <div className="tour-card" ref={cardRef} key={i} style={card ? { left: card.x, top: card.y } : { opacity: 0 }} aria-live="polite">
        {count > 1 && <p className="tour-step">{w.tourStep(i + 1, count)}</p>}
        <h2 id="tour-title">{station.title}</h2>
        <p className="tour-text" id="tour-text">{station.text}</p>
        {/* A quiet way out on every station after the first, besides Esc. */}
        {i > 0 && count > 1 && !last && <button type="button" className="tour-close" onClick={() => end.current()} aria-label={w.tourSkip} title={`${w.tourSkip}  esc`}>×</button>}
        <div className="tour-do">
          <span className="tour-dots" aria-hidden="true">{count > 1 && stations.map((_, n) => <i key={n} data-on={n === i} />)}</span>
          {i > 0 && <button type="button" onClick={() => go(-1)}>{w.tourBack}</button>}
          {i === 0 && count > 1 && <button type="button" onClick={() => end.current()}>{w.tourSkip}</button>}
          <button type="button" className="main" ref={next} onClick={() => go(1)}>{count === 1 ? w.tourGotIt : last ? (doneLabel ?? w.tourDone) : w.tourNext}</button>
        </div>
      </div>
    </div>
  )
}

/**
 * The veil: dark over everything except the open places, which glide from one station to the next.
 * One SVG mask, so two places side by side are two clean openings; the glide is a short eased tween.
 */
function Veil({ holes }: { holes: Box[] }) {
  const [shown, setShown] = useState<Box[]>(holes)
  const from = useRef<Box[]>(holes)
  useEffect(() => {
    const start = from.current
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches
    if (still || !start.length) { from.current = holes; setShown(holes); return }
    const t0 = performance.now(), dur = 600
    let raf = 0
    const ease = (x: number) => 1 - Math.pow(1 - x, 3)
    const step = () => {
      const k = ease(Math.min(1, (performance.now() - t0) / dur))
      const now = holes.map((h, n) => {
        const a = start[Math.min(n, start.length - 1)]
        return { x: a.x + (h.x - a.x) * k, y: a.y + (h.y - a.y) * k, w: a.w + (h.w - a.w) * k, h: a.h + (h.h - a.h) * k }
      })
      setShown(now)
      from.current = now
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [holes])
  return (
    <svg className="tour-veil" width="100%" height="100%" aria-hidden="true">
      <defs>
        <mask id="tour-mask">
          <rect width="100%" height="100%" fill="white" />
          {shown.map((h, n) => <rect key={n} x={h.x} y={h.y} width={h.w} height={h.h} rx={12} fill="black" />)}
        </mask>
      </defs>
      <rect width="100%" height="100%" className="veil-dark" mask="url(#tour-mask)" />
      {shown.map((h, n) => <rect key={n} x={h.x + 0.5} y={h.y + 0.5} width={Math.max(0, h.w - 1)} height={Math.max(0, h.h - 1)} rx={12} className="veil-ring" />)}
    </svg>
  )
}
