// Leaf, needle, blossom and flower shapes of the moss garden, painted once into a texture.
// Red is light and dark between leaves, green marks blossom hearts, alpha is the outline.
import type { Species } from "../grove.ts"
import { rng, type Rng } from "./math.ts"

export const CELLS = 4
const SIZE = 256 // the drawing is laid out in 256 units a cell
const SCALE = 2 // and painted at twice that, so a big clump stays sharp up close
export const CELL: Record<Species | "seedling" | "star" | "hosta" | "fern" | "fallen", number> = {
  Kiefer: 0, Ahorn: 1, Kirsche: 2, Sicheltanne: 3, Ginkgo: 4, Bambus: 5, seedling: 6, star: 7, hosta: 8, fern: 9, fallen: 10,
  // Only wild: the tall pine wears the pine's needle pads; the birch has its own cell, painted after all others.
  Waldkiefer: 0, Birke: 11,
}

type Ctx = CanvasRenderingContext2D
const tone = (v: number, heart = 0) => `rgb(${Math.round(Math.min(1, v) * 255)},${Math.round(heart * 255)},0)`
/** Painted light within one leaf: darker at the stalk, fuller in the middle, lit toward the tip. */
function shaded(c: Ctx, l: number, v: number) {
  const g = c.createLinearGradient(0, 0, l, 0)
  g.addColorStop(0, tone(v * 0.62))
  g.addColorStop(0.45, tone(v * 0.95))
  g.addColorStop(1, tone(v * 1.12))
  return g
}

function oval(c: Ctx, x: number, y: number, l: number, w: number, a: number, v: number, vein = true) {
  c.save()
  c.translate(x, y)
  c.rotate(a)
  c.beginPath()
  c.moveTo(0, 0)
  c.bezierCurveTo(l * 0.3, -w, l * 0.75, -w * 0.8, l, 0)
  c.bezierCurveTo(l * 0.75, w * 0.8, l * 0.3, w, 0, 0)
  c.fillStyle = shaded(c, l, v)
  c.fill()
  // A soft shadow along one half, so the leaf reads as folded at the midrib rather than cut from paper.
  c.save()
  c.clip()
  c.fillStyle = tone(v * 0.55)
  c.globalAlpha = 0.35
  c.fillRect(0, 0, l, w)
  c.restore()
  if (vein) {
    c.beginPath()
    c.moveTo(l * 0.06, 0)
    c.lineTo(l * 0.92, 0)
    c.strokeStyle = tone(v * 1.18)
    c.lineWidth = Math.max(1, w * 0.1)
    c.stroke()
    if (l > 60) {
      c.lineWidth = Math.max(1, w * 0.05)
      for (let t = 0.22; t < 0.85; t += 0.13)
        for (const side of [-1, 1]) {
          c.beginPath()
          c.moveTo(l * t, 0)
          c.quadraticCurveTo(l * (t + 0.06), side * w * 0.35, l * (t + 0.14), side * w * 0.62)
          c.stroke()
        }
    }
  }
  c.restore()
}

function blossom(c: Ctx, x: number, y: number, s: number, a: number, v: number, petals = 5, heart = 0.24) {
  c.save()
  c.translate(x, y)
  c.rotate(a)
  for (let i = 0; i < petals; i++) {
    c.save()
    c.rotate((i / petals) * Math.PI * 2)
    c.beginPath()
    c.ellipse(s * 0.56, 0, s * 0.48, s * (petals > 6 ? 0.2 : 0.36), 0, 0, 7)
    c.fillStyle = tone(v * (0.93 + (i % 2) * 0.07))
    c.fill()
    c.restore()
  }
  c.beginPath()
  c.arc(0, 0, s * heart, 0, 7)
  c.fillStyle = tone(v, 1)
  c.fill()
  c.restore()
}

/** A Japanese maple leaf: seven slim lobes fanned from the stalk. */
function palm(c: Ctx, x: number, y: number, s: number, a: number, v: number) {
  c.save()
  c.translate(x, y)
  c.rotate(a)
  for (let i = 0; i < 7; i++) {
    const at = (i - 3) * 0.36
    const l = s * (1 - Math.abs(i - 3) * 0.13)
    c.save()
    c.rotate(at)
    c.beginPath()
    c.moveTo(0, 0)
    c.bezierCurveTo(l * 0.22, -l * 0.3, l * 0.68, -l * 0.2, l, 0)
    c.bezierCurveTo(l * 0.68, l * 0.2, l * 0.22, l * 0.3, 0, 0)
    c.fillStyle = shaded(c, l, v * (0.9 + (i % 2) * 0.1))
    c.fill()
    c.beginPath()
    c.moveTo(l * 0.05, 0)
    c.lineTo(l * 0.85, 0)
    c.strokeStyle = tone(v * 0.7)
    c.lineWidth = 1.2
    c.stroke()
    c.restore()
  }
  c.restore()
}

/** A ginkgo leaf: a fan on a thin stalk, notched in the middle. */
function fan(c: Ctx, x: number, y: number, s: number, a: number, v: number) {
  c.save()
  c.translate(x, y)
  c.rotate(a)
  c.beginPath()
  c.moveTo(0, 0)
  c.lineTo(s * 0.32, -s * 0.05)
  c.quadraticCurveTo(s * 0.55, -s * 0.62, s * 1.02, -s * 0.42)
  c.quadraticCurveTo(s * 0.86, -s * 0.06, s * 0.98, -s * 0.02)
  c.lineTo(s * 0.86, s * 0.02)
  c.quadraticCurveTo(s * 0.86, s * 0.06, s * 1.02, s * 0.42)
  c.quadraticCurveTo(s * 0.55, s * 0.62, s * 0.32, s * 0.05)
  c.closePath()
  c.fillStyle = shaded(c, s, v)
  c.fill()
  c.strokeStyle = tone(v * 0.86)
  c.lineWidth = 1
  for (let i = -3; i <= 3; i++) {
    c.beginPath()
    c.moveTo(s * 0.34, 0)
    c.lineTo(s * 0.95, i * s * 0.12)
    c.stroke()
  }
  c.restore()
}

/** A pine tuft: needles bursting from one point, upward and outward. */
function tuft(c: Ctx, x: number, y: number, s: number, v: number, r: Rng) {
  c.lineWidth = 3.2
  for (let i = 0; i < 26; i++) {
    const a = -Math.PI / 2 + r.range(-1.45, 1.45)
    const l = s * r.range(0.6, 1)
    c.beginPath()
    c.moveTo(x, y + s * 0.15)
    c.quadraticCurveTo(x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.45, x + Math.cos(a) * l, y + Math.sin(a) * l * 0.8)
    c.strokeStyle = tone(v * r.range(0.7, 1))
    c.stroke()
  }
}

/**
 * A painted clump of foliage, as in the reference: a lumpy dome of many leaves, lit on top, dark below and
 * at its heart. The crown is built from these, so it reads as soft masses rather than as single leaves.
 */
function clump(r: Rng, n: number, draw: (x: number, y: number, a: number, v: number) => void, flat = 1) {
  // flat < 1 squashes the dome into a pad, as a pruned pine holds its needles.
  const blobs = [{ x: 128, y: 136, rx: 78, ry: 58 * flat }]
  for (let i = 0; i < 5; i++) {
    const a = Math.PI + (i / 4) * Math.PI + r.range(-0.2, 0.2)
    blobs.push({ x: 128 + Math.cos(a) * 62, y: 140 + Math.sin(a) * 40 * flat, rx: r.range(34, 46), ry: r.range(28, 38) * flat })
  }
  const inside = (x: number, y: number) => blobs.some((b) => ((x - b.x) / b.rx) ** 2 + ((y - b.y) / b.ry) ** 2 < 1)
  const spots: { x: number; y: number; v: number }[] = []
  while (spots.length < n) {
    const x = r.range(20, 236), y = r.range(40, 210)
    if (!inside(x, y)) continue
    const height = 1 - (y - 40) / 170 // lit from above
    const heart = Math.min(1, Math.hypot((x - 128) / 110, (y - 132) / 80)) // and at the shell
    spots.push({ x, y, v: Math.min(1, 0.32 + 0.5 * height + 0.25 * heart + r.range(-0.1, 0.1)) })
  }
  spots.sort((a, b) => a.v - b.v) // the dark ones underneath, the lit ones laid over them
  for (const s of spots) draw(s.x, s.y, r() * 6.283, s.v)
}

export function paintAtlas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = CELLS * SIZE * SCALE
  const c = canvas.getContext("2d")!
  c.lineCap = "round"
  const r = rng(77)
  const paint: Record<number, () => void> = {
    // Pads of needles, as a pruned pine carries them.
    [CELL.Kiefer]: () => clump(r, 24, (x, y, _a, v) => tuft(c, x, y, r.range(30, 40), v, r), 0.55),
    [CELL.Ahorn]: () => clump(r, 55, (x, y, a, v) => palm(c, x, y, r.range(24, 31), a, v)),
    // Weeping cherry: small, five-petalled, almost white.
    [CELL.Kirsche]: () => clump(r, 80, (x, y, a, v) => blossom(c, x, y, r.range(13, 18), a, v, 5, 0.2)),
    [CELL.Ginkgo]: () => clump(r, 45, (x, y, a, v) => fan(c, x, y, r.range(28, 36), a, v)),
    [CELL.Sicheltanne]: () => {
      c.lineWidth = 4.5
      for (let b = 0; b < 7; b++) {
        const a = Math.PI / 2 + (b - 3) * 0.33
        const l = SIZE * (0.8 - Math.abs(b - 3) * 0.07)
        const x0 = SIZE / 2, y0 = SIZE * 0.1
        for (let t = 0.06; t < 1; t += 0.05)
          for (const s of [-1, 1]) {
            const x = x0 + Math.cos(a) * l * t, y = y0 + Math.sin(a) * l * t
            const n = 22 * (1 - t * 0.55)
            c.beginPath()
            c.moveTo(x, y)
            c.lineTo(x + Math.cos(a + s * 0.45) * n, y + Math.sin(a + s * 0.45) * n)
            c.strokeStyle = tone(0.5 + 0.5 * t * r.range(0.75, 1))
            c.stroke()
          }
      }
    },
    // Bamboo: slim lance leaves hanging in fans from short twigs.
    [CELL.Bambus]: () => {
      // Twigs slanting down, leaves along them, all drooping the same way.
      for (let f = 0; f < 4; f++) {
        const x0 = SIZE * r.range(0.25, 0.6), y0 = SIZE * r.range(0.05, 0.3), a = r.range(0.5, 1.1), l = SIZE * r.range(0.45, 0.6), v = r.range(0.6, 1)
        c.beginPath()
        c.moveTo(x0, y0)
        c.lineTo(x0 + Math.cos(a) * l, y0 + Math.sin(a) * l)
        c.strokeStyle = tone(v * 0.6)
        c.lineWidth = 2.5
        c.stroke()
        for (let t = 0.15; t < 1; t += 0.17) {
          const side = Math.round(t * 6) % 2 ? 1 : -1
          oval(c, x0 + Math.cos(a) * l * t, y0 + Math.sin(a) * l * t, r.range(58, 78), r.range(6.5, 8.5), a + side * 0.55 + 0.35, v * r.range(0.85, 1), false)
        }
      }
    },
    [CELL.seedling]: () => {
      // Drawn from the card's centre outward: the card sits on the stem, so the stalk always meets it.
      c.beginPath(); c.moveTo(SIZE * 0.5, SIZE / 2); c.quadraticCurveTo(SIZE * 0.54, SIZE * 0.47, SIZE * 0.58, SIZE * 0.47)
      c.strokeStyle = tone(0.5); c.lineWidth = SIZE * 0.04; c.lineCap = "round"; c.stroke()
      oval(c, SIZE * 0.56, SIZE * 0.47, SIZE * 0.38, SIZE * 0.15, -0.08, 0.92)
    },
    // Moss saxifrage: tiny white stars over the moss.
    [CELL.star]: () => {
      for (let i = 0; i < 7; i++) blossom(c, SIZE * r.range(0.2, 0.8), SIZE * r.range(0.2, 0.8), SIZE * r.range(0.09, 0.13), r() * 6, r.range(0.8, 1), 5, 0.28)
    },
    // Hosta: a low clump of broad, ribbed leaves.
    [CELL.hosta]: () => {
      for (let i = 0; i < 9; i++) oval(c, SIZE / 2 + r.range(-10, 10), SIZE * 0.95, SIZE * r.range(0.42, 0.56), SIZE * 0.13, -Math.PI / 2 + (i - 4) * 0.3 + r.range(-0.08, 0.08), 0.55 + 0.45 * (1 - Math.abs(i - 4) / 4))
    },
    // A young fern: fronds arching out of the moss.
    [CELL.fern]: () => {
      for (let f = 0; f < 4; f++) {
        const a = -Math.PI / 2 + (f - 1.5) * 0.4
        for (let t = 0.1; t < 0.95; t += 0.06) {
          const x = SIZE / 2 + Math.cos(a) * SIZE * 0.85 * t + Math.sin(t * 3) * 6, y = SIZE * 0.98 + Math.sin(a) * SIZE * 0.85 * t + t * t * 30
          for (const s of [-1, 1]) oval(c, x, y, 34 * (1 - t * 0.7), 7, a + s * 1.25, 0.55 + 0.45 * t, false)
        }
      }
    },
    // One fallen maple leaf, lying flat.
    [CELL.fallen]: () => palm(c, SIZE / 2, SIZE * 0.62, SIZE * 0.4, -Math.PI / 2, 0.95),
    // Birch: many small pointed oval leaves, loosely hung.
    [CELL.Birke]: () => clump(r, 70, (x, y, a, v) => oval(c, x, y, r.range(20, 27), r.range(7, 9.5), a, v, false)),
  }
  for (const [cell, f] of Object.entries(paint)) {
    c.save()
    c.scale(SCALE, SCALE)
    c.translate((+cell % CELLS) * SIZE, Math.floor(+cell / CELLS) * SIZE)
    c.beginPath()
    c.rect(3, 3, SIZE - 6, SIZE - 6)
    c.clip()
    f()
    c.restore()
  }
  return canvas
}
