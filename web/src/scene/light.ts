// Light by the real sun over one place. The height of the sun is scaled so that a December
// noon still feels like midday; sunrise and sunset keep their true times.
import { world } from "./land.ts"
import { clamp, lerp, lerp3, norm, smooth, type V3 } from "./math.ts"

export const hex = (h: string): V3 => [0, 2, 4].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2)) as V3

export type Stop = { at: number; top: V3; mid: V3; low: V3; sun: V3; power: number; ambTop: V3; ambLow: V3; ambient: number; cloud: V3; haze: number }
export const stop = (at: number, top: string, mid: string, low: string, sun: string, power: number, ambTop: string, ambLow: string, ambient: number, cloud: string, haze: number): Stop =>
  ({ at, top: hex(top), mid: hex(mid), low: hex(low), sun: hex(sun), power, ambTop: hex(ambTop), ambLow: hex(ambLow), ambient, cloud: hex(cloud), haze })


export type Light = Omit<Stop, "at" | "power" | "ambient"> & {
  dir: V3
  sunDir: V3
  moonDir: V3
  /** 0 by day, 1 deep in the night. Lamps, stars and fireflies follow it. */
  night: number
  /** Which ink reads on this sky. */
  ink: "dark" | "light"
}

const RAD = Math.PI / 180

/** Where the sun is computed for. Set these to your own place (degrees, east and north positive). */
export const LATITUDE = 53.55
export const LONGITUDE = 9.99

export function sunAt(date: Date) {
  const start = Date.UTC(date.getUTCFullYear(), 0, 1)
  const dayOfYear = (date.getTime() - start) / 86400000
  const decl = -23.44 * RAD * Math.cos(((dayOfYear + 10) / 365.24) * 2 * Math.PI)
  const lat = LATITUDE * RAD
  const solarHour = (((date.getTime() / 3600000) % 24) + LONGITUDE / 15) % 24
  const turn = (solarHour - 12) * 15 * RAD
  const sinAlt = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(turn)
  const noon = 90 - LATITUDE + decl / RAD
  const alt = Math.asin(sinAlt) / RAD
  return { altitude: alt > 0 ? (alt / noon) * 42 : alt, turn }
}

export function lightAt(date: Date): Light {
  // `at` is the scaled height of the sun in degrees; each world brings its own moods.
  const STOPS = world().stops
  const { altitude, turn } = sunAt(date)
  const a = clamp(altitude, -20, 42)
  let i = 0
  while (i < STOPS.length - 2 && a > STOPS[i + 1].at) i++
  const A = STOPS[i], B = STOPS[i + 1]
  const t = smooth(0, 1, (a - A.at) / (B.at - A.at)) * 0.5 + ((a - A.at) / (B.at - A.at)) * 0.5
  const mix = (k: "top" | "mid" | "low" | "sun" | "ambTop" | "ambLow" | "cloud") => lerp3(A[k], B[k], t)

  // Crosses the sky in front of you, left to right, so trees are lit from behind or the side.
  const across = clamp(turn / 1.9, -1, 1) * (world().sunSwing ?? 1) + (world().sunShift ?? 0)
  const sunDir = norm([Math.sin(across * 1.0 + 0.2), Math.sin(Math.max(a, -20) * RAD) + 0.02, -Math.cos(across * 1.0 + 0.2) * 0.9])
  const w = world(), m = w.moon ?? [0.17, 0.165, -0.95]
  const moonDir = norm(m)
  const moonLight = norm([m[0] + 0.33, 0.5, m[2] + 0.23]) // a little higher than it looks, so the grove keeps its shape
  // The directional light hands over from sun to moon while both are faint.
  const moonlit = altitude < -5.5
  const hand = moonlit ? smooth(-5.5, -11, altitude) : smooth(-5.5, 1, altitude)
  const power = lerp(A.power, B.power, t) * hand
  const low = mix("low")
  // Mornings are a little rosier and cooler than evenings.
  const w0 = world()
  const morning = (turn < 0 ? 1 : 0) * smooth(-12, 0, altitude) * (1 - smooth(8, 24, altitude)) * (w0.dawnTint ?? 1)
  const rosy = hex("dfe2cf") // morning mist, pale jade
  // Just after sunrise (the moment "morning"): a weak, slightly red sun, long shadows, a cool sky with a pink horizon
  // and a light mist on the ground. Nothing of it before dawn, after the first hours or in the afternoon.
  const early = (turn < 0 ? 1 : 0) * smooth(-6, 0, altitude) * (1 - smooth(0, 16, altitude)) * (w0.dawnTint ?? 1)
  const dawn = hex("ecc4c4") // the pink band low over the land
  const shade = 1 - 0.35 * smooth(-1, -16, altitude)
  const ambient = lerp(A.ambient, B.ambient, t)
  const scale = (c: V3, s: number): V3 => [c[0] * s, c[1] * s, c[2] * s]
  // The shadows may fall flatter than at any other time just after sunrise (the floor drops from 0.2 to 0.11).
  const lowest = 0.2 - 0.09 * (turn < 0 ? 1 - smooth(0, 8, altitude) : 0)
  const dir = moonlit ? moonLight : norm([sunDir[0], Math.max(lowest, sunDir[1]), sunDir[2]] as V3)
  // A world may show the sun lower in its sky than the light it casts (the disc and its glitter only).
  const shownSun: V3 = w.sunLift ? norm([sunDir[0], sunDir[1] * w.sunLift, sunDir[2]]) : sunDir
  const top = mix("top"), cool: V3 = [top[0] * 0.86, top[1] * 0.97, top[2] * 1.12]
  // the low sun only a little red, not golden: its own brightness in a pale rose
  const sunC = mix("sun"), sunL = 0.2126 * sunC[0] + 0.7152 * sunC[1] + 0.0722 * sunC[2], redder: V3 = [sunL * 1.3, sunL * 0.86, sunL * 0.7]
  const out: Light = {
    top: lerp3(top, cool, early), mid: lerp3(lerp3(mix("mid"), hex("b8c8c0"), morning * 0.3), dawn, early * 0.25),
    low: lerp3(lerp3(low, rosy, morning * 0.45), dawn, early * 0.55),
    sun: scale(lerp3(sunC, redder, early * 0.7), power * (1 - 0.3 * early)), ambTop: scale(mix("ambTop"), ambient * shade), ambLow: scale(mix("ambLow"), ambient * shade),
    cloud: lerp3(mix("cloud"), hex("e6c9cf"), early * 0.6), haze: lerp(A.haze, B.haze, t) * (1 + 0.3 * early),
    dir, sunDir: shownSun, moonDir, night: smooth(1, -9, altitude), ink: altitude > 2 ? "dark" : "light",
  }
  const ink = world().ink
  if (ink) out.ink = ink(out)
  return out
}

/** Moments to look at on purpose, as hours of the local day relative to today's sun. */
export const MOMENTS = ["now", "morning", "midday", "evening", "dusk", "night"] as const
export type Moment = (typeof MOMENTS)[number]

export function momentDate(moment: Moment, now: Date): Date {
  if (moment === "now") return now
  const base = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const at = (h: number) => new Date(base + h * 3600000)
  if (moment === "midday") return at(11.3)
  if (moment === "night") return at(22.6)
  // Morning a few minutes after sunrise, the sun two degrees up (of the scaled height); evening and dusk as before.
  const wanted = { morning: 2, evening: 9, dusk: -4.2 }[moment]
  // Walk the day in steps of five minutes (two in the morning) to the moment the sun stands at that height.
  const [from, to, step] = moment === "morning" ? [1, 11, 1 / 30] : [22, 11.2, -1 / 12]
  for (let h = from; step > 0 ? h < to : h > to; h += step) if (sunAt(at(h)).altitude >= wanted) return at(h)
  return at(11.3)
}
