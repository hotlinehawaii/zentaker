// A task as the garden sees it, and every change it can make. A task is a reminder from
// Apple Erinnerungen plus the garden's own timer. Each change is a plain patch with absolute
// values, so retrying one that may already have landed is harmless.
import { t } from "./i18n.ts"
import type { Local, Reminder } from "./data.ts"
import { localDay, localTime } from "./dates.ts"
import { bankedMinutes, pause, resume, settle, start, type Session } from "./session.ts"

export type Status = "Not started" | "In progress" | "Done"
export type Task = {
  key: string
  title: string
  area: string | null
  note: string
  order: number
  status: Status
  focusedMinutes: number
  completed: { day: string; time: string | null } | null
  session: Session | null
}
export type Patch = Partial<Pick<Task, "status" | "focusedMinutes" | "completed" | "session">>

/** The reminder decides title, list, note and whether it is done; the garden adds the timer. */
export function fromReminder(r: Reminder, local: Local | undefined, order: number): Task {
  const done = r.completed !== null
  const at = done ? new Date(r.completed!) : null
  return {
    key: r.id,
    title: r.title.trim() || t().untitled,
    area: r.list || null,
    note: r.notes.trim(),
    order,
    status: done ? "Done" : local?.session || (local?.focusedMinutes ?? 0) > 0 ? "In progress" : "Not started",
    focusedMinutes: local?.focusedMinutes ?? 0,
    completed: at ? { day: localDay(at), time: localTime(at) } : null,
    session: done ? null : (local?.session ?? null),
  }
}

/** The order Erinnerungen uses in Heute, close enough: overdue first, then by time, then priority. */
export function sortReminders(list: Reminder[]): Reminder[] {
  const p = (r: Reminder) => (r.priority === 0 ? 10 : r.priority)
  return [...list].sort((a, b) => (a.due ?? "").localeCompare(b.due ?? "") || p(a) - p(b) || a.title.localeCompare(b.title, "de"))
}

export const changes = {
  start: (t: Task, minutes: number, now: number): Patch => ({
    status: "In progress",
    focusedMinutes: bankedMinutes(t.focusedMinutes, t.session, now),
    session: start(minutes, now),
  }),
  pause: (t: Task, now: number): Patch => ({ session: t.session && pause(t.session, now) }),
  resume: (t: Task, now: number): Patch => ({ session: t.session && resume(t.session, now) }),
  settle: (t: Task, now: number): Patch => ({ session: t.session && settle(t.session, now) }),
  /** Keep the minutes, drop the session, stay on the task. */
  endSession: (t: Task, now: number): Patch => ({
    focusedMinutes: bankedMinutes(t.focusedMinutes, t.session, now),
    session: null,
  }),
  complete: (t: Task, now: number): Patch => ({
    status: "Done",
    focusedMinutes: bankedMinutes(t.focusedMinutes, t.session, now),
    completed: { day: localDay(new Date(now)), time: localTime(new Date(now)) },
    session: null,
  }),
  reopen: (_t: Task): Patch => ({ status: "Not started", completed: null }),
}

/** What "Heute" means: anything open that is due today or earlier, and what was finished today. */
export function isOnToday(t: Task, today: string): boolean {
  return t.status !== "Done" || t.completed?.day === today
}
