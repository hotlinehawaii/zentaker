// The focus session as it is saved on a task row. Remaining time is always derived
// from these fields plus the clock, never counted down in memory, so the block can
// unmount, reload or open on another device and still show the right time.

export type SessionState = "Running" | "Paused" | "Finished"

export type Session = {
  state: SessionState
  /** Chosen length. */
  minutes: number
  /** Whole seconds focused before the current run. */
  seconds: number
  /** Epoch ms of the current run's start; null unless Running. */
  startedMs: number | null
}

export const LENGTHS = [1, 10, 25, 50] as const
export const DEFAULT_LENGTH = 25

/** Whole seconds focused so far, between 0 and the session length. */
export function elapsedSeconds(s: Session, now: number): number {
  return Math.floor(elapsedExact(s, now))
}

/** Fractional version, for drawing the dial smoothly. */
export function elapsedExact(s: Session, now: number): number {
  const length = s.minutes * 60
  if (s.state === "Finished") return length
  // A clock slightly behind the device that started the session must not go negative.
  const run = s.state === "Running" && s.startedMs !== null ? Math.max(0, now - s.startedMs) / 1000 : 0
  return Math.min(length, Math.max(0, s.seconds + run))
}

export function remainingSeconds(s: Session, now: number): number {
  return s.minutes * 60 - elapsedSeconds(s, now)
}

/** A Running session whose time is up counts as Finished, whether or not that was written yet. */
export function phase(s: Session | null, now: number): "Ready" | SessionState {
  if (!s) return "Ready"
  return s.state === "Running" && remainingSeconds(s, now) <= 0 ? "Finished" : s.state
}

export function start(minutes: number, now: number): Session {
  return { state: "Running", minutes, seconds: 0, startedMs: now }
}

/** Pausing saves exactly the whole seconds on screen, so the display never jumps. */
export function pause(s: Session, now: number): Session {
  if (phase(s, now) !== "Running") return settle(s, now)
  return { ...s, state: "Paused", seconds: elapsedSeconds(s, now), startedMs: null }
}

export function resume(s: Session, now: number): Session {
  return s.state === "Paused" ? { ...s, state: "Running", startedMs: now } : s
}

/** Turns a run that reached zero into a saved Finished session; anything else is unchanged. */
export function settle(s: Session, now: number): Session {
  return phase(s, now) === "Finished" ? { ...s, state: "Finished", seconds: s.minutes * 60, startedMs: null } : s
}

/** Focused minutes on the row after this session is counted, to one decimal. */
export function bankedMinutes(previous: number, s: Session | null, now: number): number {
  const total = previous + (s ? elapsedSeconds(s, now) / 60 : 0)
  return Math.round(total * 10) / 10
}

export function clock(totalSeconds: number): string {
  const t = Math.max(0, Math.round(totalSeconds))
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`
}
