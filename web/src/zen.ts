// The zen mode: sitting down for a while without a task, by the water or with a view. No seed, no tree, no streak:
// only a timer, or none ("open", counting up until you stand up). The sitting is kept in garten.json as `zen`, so a
// restart finds you on the seat again; standing up removes it. Like the focus session, the time is always derived
// from these fields and the clock, never counted down in memory.
import type { Store } from "./data.ts"
import { nextCalm } from "./impulses.ts"

export type ZenState = "Running" | "Paused"
export type Zen = {
  state: ZenState
  /** Chosen length, or null for open: no end, the time counts up. */
  minutes: number | null
  /** Whole seconds sat before the current run. */
  seconds: number
  /** Epoch ms of the current run's start; null unless Running. */
  startedMs: number | null
}

/** The lengths offered for sitting: a short pause first; the focus' 1 is a test value. */
export const ZEN_LENGTHS = [5, 10, 25, 50] as const
export const ZEN_DEFAULT = 10
/** How long the quote stays on the seat before it goes quietly (smaller, and away after a few minutes). */
export const ZEN_QUOTE_MS = 120_000

export function zenStart(minutes: number | null, now: number): Zen {
  return { state: "Running", minutes, seconds: 0, startedMs: now }
}

/** Whole seconds sat so far; with a length, never more than it. */
export function zenElapsed(z: Zen, now: number): number {
  const run = z.state === "Running" && z.startedMs !== null ? Math.max(0, now - z.startedMs) / 1000 : 0
  const all = Math.floor(Math.max(0, z.seconds + run))
  return z.minutes === null ? all : Math.min(z.minutes * 60, all)
}

/** Seconds left, or null when open. */
export function zenLeft(z: Zen, now: number): number | null {
  return z.minutes === null ? null : z.minutes * 60 - zenElapsed(z, now)
}

/** An open sitting never finishes by itself; one with a length does when its time is up, and you stay seated. */
export function zenPhase(z: Zen | null | undefined, now: number): "Ready" | ZenState | "Finished" {
  if (!z) return "Ready"
  const left = zenLeft(z, now)
  return left !== null && left <= 0 ? "Finished" : z.state
}

export function zenPause(z: Zen, now: number): Zen {
  return zenPhase(z, now) === "Running" ? { ...z, state: "Paused", seconds: zenElapsed(z, now), startedMs: null } : z
}

export function zenResume(z: Zen, now: number): Zen {
  return z.state === "Paused" ? { ...z, state: "Running", startedMs: now } : z
}

/** When the time ran out (epoch ms), for a running sitting with a length; otherwise null. */
export function zenEndMs(z: Zen): number | null {
  return z.minutes !== null && z.state === "Running" && z.startedMs !== null ? z.startedMs + (z.minutes * 60 - z.seconds) * 1000 : null
}

/** Not taken up again after a restart: a sitting whose time ran out more than an hour ago, or an open one begun more than twelve hours ago. */
export function zenStale(z: Zen, now: number): boolean {
  const end = zenEndMs(z)
  if (end !== null) return now - end > 3600_000
  return z.minutes === null && z.state === "Running" && z.startedMs !== null && now - z.startedMs > 12 * 3600_000
}

/** The time as the seat shows it: mm:ss, from an hour on h:mm:ss (an open sitting may grow long). */
export function zenClock(seconds: number): string {
  const t = Math.max(0, Math.round(seconds)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60
  const two = (n: number) => String(n).padStart(2, "0")
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`
}

/**
 * Sitting down: only the sitting is written, and the next calm sentence or quote if the impulses are on, so a new
 * one greets you on the seat. Trees, tasks and with them the streak stay exactly as they were.
 */
export function sitDown(s: Store, minutes: number | null, now: number, impulses: boolean, world?: string): Store {
  // The world one sits in is kept, so a restart finds the same seat (the start otherwise rolls a world).
  return { ...s, zen: zenStart(minutes, now), ...(world ? { world } : {}), ...(impulses && s.impulse ? { impulse: nextCalm(s.impulse) } : {}) }
}

/** Standing up removes the sitting from the file; nothing else changes. */
export function standUp(s: Store): Store {
  const { zen: _gone, ...rest } = s
  return rest
}

const isNumber = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x)

/** A sitting as garten.json keeps it, or null when it cannot be read. Anything else on it stays. */
export function readZen(x: unknown): Zen | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null
  const r = x as Record<string, unknown>
  if (r.state !== "Running" && r.state !== "Paused") return null
  if (!(r.minutes === null || (isNumber(r.minutes) && r.minutes > 0)) || !isNumber(r.seconds) || r.seconds < 0) return null
  if (!(r.startedMs === null || r.startedMs === undefined || isNumber(r.startedMs))) return null
  const startedMs = isNumber(r.startedMs) ? r.startedMs : null
  if (r.state === "Running" && startedMs === null) return null
  return { ...r, state: r.state, minutes: r.minutes as number | null, seconds: r.seconds, startedMs } as Zen
}
