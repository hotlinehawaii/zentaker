// Puts the engine on a canvas that fills its space, and turns pointer, wheel and keys into walking and touching.
import { useEffect, useRef, type RefObject } from "react"
import { Engine } from "./scene/engine.ts"

type Props = {
  engine: RefObject<Engine | null>
  onReady: () => void
  onFail: () => void
  walk: number
  farthest: number
  canWalk: boolean
  onWalk: (day: number) => void
  onTouch: (id: string | null) => void
}

export function Scene({ engine, onReady, onFail, ...rest }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const now = useRef(rest)
  now.current = rest

  useEffect(() => {
    const c = canvas.current!
    let e: Engine
    try {
      e = new Engine(c)
    } catch (error) {
      console.error(error)
      onFail()
      return
    }
    engine.current = e
    Object.assign(window, { grove: e })
    const motion = matchMedia("(prefers-reduced-motion: reduce)")
    const calm = () => {
      e.still = motion.matches || new URLSearchParams(location.search).has("still") // still pictures for the image check
      e.stop()
      e.start()
    }
    calm()
    motion.addEventListener("change", calm)
    onReady()

    // Ink that follows the garden: dark letters on a bright ground, light on a dark one, for the list (.words) and the
    // corner (.corner), with a band of hysteresis so a passing cloud does not make the words flicker. Each holder gets
    // data-ink (its colours are the stylesheet's), and every place is announced as "zen-backdrop" { lum, ink }.
    // Over the list the quote keeps its own light ink on its own dark ground and is not measured; on the zen seat it is,
    // and before something bright (fog, a pale sky) it turns dark and its ground goes (index.css).
    const PLACES: Record<string, string> = { list: ".words, .notes-flow", corner: ".corner, .controls", quote: '.grove[data-zen="true"] .impulse' }
    const measure = () => {
      const box = c.getBoundingClientRect()
      const rel = (sel: string) => {
        // the first of the names that is on the page (the old names first, then the newer ones)
        const el = sel.split(", ").map((x) => document.querySelector(x)).find(Boolean)
        const r = el?.getBoundingClientRect()
        return r && r.width > 0 && r.height > 0 ? { left: r.left - box.left, top: r.top - box.top, right: r.right - box.left, bottom: r.bottom - box.top } : null
      }
      e.setInkAreas(Object.fromEntries(Object.entries(PLACES).map(([k, sel]) => [k, rel(sel)])))
    }
    measure()
    const measuring = setInterval(measure, 1000)
    const inks: Record<string, "dark" | "light"> = {}
    e.onBackdrop = (lum) => {
      for (const [k, l] of Object.entries(lum)) {
        // light ink (luminance ~0.86) and dark ink (~0.01) read equally well at about 0.18; switch only well past it.
        // The quote's light ink has its own dark ground, which carries it over grass and water: it turns dark only before
        // something really bright, fog or a pale sky, where that ground would stand as a patch.
        const [down, mid, up] = k === "quote" ? [0.36, 0.42, 0.48] : [0.14, 0.18, 0.23]
        const was = inks[k] ?? (l > mid ? "dark" : "light")
        inks[k] = was === "dark" ? (l < down ? "light" : "dark") : (l > up ? "dark" : "light")
        const el = (PLACES[k] ?? "").split(", ").map((x) => document.querySelector<HTMLElement>(x)).find(Boolean)
        if (el && el.dataset.ink !== inks[k]) el.dataset.ink = inks[k]
      }
      window.dispatchEvent(new CustomEvent("zen-backdrop", { detail: { lum, ink: { ...inks } } }))
    }

    let at = 0 // where the walk is heading, between days while you move
    let settle = 0 as unknown as ReturnType<typeof setTimeout>
    const go = (d: number) => {
      const { farthest, canWalk, onWalk } = now.current
      if (!canWalk) return
      at = Math.min(farthest, Math.max(0, at + d))
      e.setWalk(at)
      onWalk(Math.round(at))
      clearTimeout(settle)
      settle = setTimeout(() => {
        at = Math.round(at)
        e.setWalk(at)
      }, 350)
    }
    const sync = () => (at = Math.abs(at - now.current.walk) > 0.5 ? now.current.walk : at)

    let drag: { x: number; y: number; moved: number } | null = null
    const wheel = (ev: WheelEvent) => {
      ev.preventDefault()
      sync()
      go(Math.max(-0.6, Math.min(0.6, -(ev.deltaY + ev.deltaX) / 320)))
    }
    const down = (ev: PointerEvent) => {
      sync()
      drag = { x: ev.clientX, y: ev.clientY, moved: 0 }
      c.setPointerCapture(ev.pointerId)
    }
    const move = (ev: PointerEvent) => {
      const r = c.getBoundingClientRect()
      e.setPointer(((ev.clientX - r.left) / r.width) * 2 - 1, ((ev.clientY - r.top) / r.height) * 2 - 1)
      if (!drag) {
        const id = now.current.canWalk ? e.pick(ev.clientX - r.left, ev.clientY - r.top) : null
        c.style.cursor = id ? "pointer" : now.current.canWalk ? "grab" : "default"
        return
      }
      const dy = ev.clientY - drag.y
      drag.moved += Math.abs(dy) + Math.abs(ev.clientX - drag.x)
      drag.x = ev.clientX
      drag.y = ev.clientY
      if (drag.moved > 6) {
        c.style.cursor = "grabbing"
        go(dy / 90)
      }
    }
    const up = (ev: PointerEvent) => {
      const r = c.getBoundingClientRect()
      if (drag && drag.moved <= 6 && now.current.canWalk) now.current.onTouch(e.pick(ev.clientX - r.left, ev.clientY - r.top))
      drag = null
    }
    const key = (ev: KeyboardEvent) => {
      const step = { ArrowUp: 1, ArrowLeft: 1, ArrowDown: -1, ArrowRight: -1 }[ev.key]
      // ⌘↓ goes home through the menu; typing and the settings keep their own arrows.
      if (!step || ev.metaKey || ev.ctrlKey || ev.altKey || (ev.target as HTMLElement).closest?.("[role=radiogroup], input, .sheet")) return
      ev.preventDefault()
      sync()
      at = Math.round(at)
      go(step)
    }
    const cancel = () => (drag = null)
    const lost = (ev: Event) => {
      ev.preventDefault()
      e.stop()
    }
    // A lost GPU context takes everything with it; starting over is quick and the rows hold all state.
    const back = () => location.reload()
    c.addEventListener("wheel", wheel, { passive: false })
    c.addEventListener("pointerdown", down)
    c.addEventListener("pointermove", move)
    c.addEventListener("pointerup", up)
    c.addEventListener("pointercancel", cancel)
    c.addEventListener("webglcontextlost", lost)
    c.addEventListener("webglcontextrestored", back)
    window.addEventListener("keydown", key)
    return () => {
      clearInterval(measuring)
      e.onBackdrop = null
      motion.removeEventListener("change", calm)
      window.removeEventListener("keydown", key)
      c.removeEventListener("webglcontextrestored", back)
      clearTimeout(settle)
      engine.current = null
      e.dispose()
    }
  }, [])

  return <canvas ref={canvas} className="scene" aria-hidden="true" />
}
