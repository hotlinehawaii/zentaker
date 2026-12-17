import { locale } from "./i18n.ts"

/**
 * The time zone that decides what "today" is and how times are written to Notion.
 * Default: the viewer's browser zone. To make everyone share one day, put a fixed
 * IANA name here instead, for example "Europe/Berlin" or "America/New_York".
 */
export const ZONE: string = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"

/** YYYY-MM-DD in ZONE, whatever zone the viewer's browser is in. */
export const localDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(d)

export const localTime = (d: Date) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit" }).format(d)

export const weekday = (d: Date) => new Intl.DateTimeFormat(locale(), { timeZone: ZONE, weekday: "long" }).format(d)
/** The time of day as the language writes it, hours and minutes. */
export const timeOfDay = (d: Date) => new Intl.DateTimeFormat(locale(), { timeZone: ZONE, hour: "numeric", minute: "2-digit" }).format(d)
export const dayMonth = (d: Date) =>
  new Intl.DateTimeFormat(locale(), { timeZone: ZONE, day: "numeric", month: "long" }).format(d)

/** Notion date-time input: wall time in ZONE plus the zone. Notion keeps minutes, not seconds. */
export const localDateTime = (d: Date) => ({ start: `${localDay(d)}T${localTime(d)}:00`, timeZone: ZONE })

/** Splits a Notion date-time into the ZONE day and HH:MM. Values without an offset are already wall time. */
export function readDateTime(start: string): { day: string; time: string | null } {
  if (!start.includes("T")) return { day: start, time: null }
  if (!/(Z|[+-]\d\d:?\d\d)$/.test(start)) return { day: start.slice(0, 10), time: start.slice(11, 16) }
  const d = new Date(start)
  return { day: localDay(d), time: localTime(d) }
}

export const yesterday = (day: string) => {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

/** Shifts a YYYY-MM-DD by whole days. Noon UTC, so a clock change never eats a day. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000)

/** Hour of the day in ZONE as a fraction, 0 to 24. */
export function localHour(d: Date): number {
  const [h, m] = localTime(d).split(":").map(Number)
  return h + m / 60 + d.getUTCSeconds() / 3600
}
