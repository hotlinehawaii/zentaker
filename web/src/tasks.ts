// Today's tasks: the reminders of "Heute" in Apple Erinnerungen, with the garden's timers on top.
import { useCallback, useMemo, useSyncExternalStore } from "react"
import { isSample, ownReminders, setCompleted, settingsOf, snapshot, subscribe, writeStore, type Local, type Reminder } from "./data.ts"
import { t } from "./i18n.ts"
import { fromReminder, isOnToday, sortReminders, type Patch, type Task } from "./task.ts"

export type SaveResult = { ok: true; task: Task } | { ok: false; message: string }

/** The sample has no Mac side to ask, so it picks the chosen list itself. */
function sampleList(reminders: Reminder[]): Reminder[] {
  const { store, lists } = snapshot()
  const id = settingsOf(store).list
  if (!isSample || !id) return reminders
  const title = lists.find((l) => l.id === id)?.title
  return reminders.filter((r) => r.list === title)
}

export function useTasks(today: string) {
  const snap = useSyncExternalStore(subscribe, snapshot)
  const source = settingsOf(snap.store).source
  const tasks = useMemo(
    () =>
      sortReminders(source === "garden" ? ownReminders(snap.store) : sampleList(snap.reminders))
        .map((r, i) => fromReminder(r, snap.store.tasks[r.id], i))
        .filter((t) => isOnToday(t, today)),
    [source, snap.store, snap.reminders, today],
  )

  const save = useCallback(async (task: Task, patch: Patch): Promise<SaveResult> => {
    const next: Task = { ...task, ...patch }
    try {
      // Erinnerungen first: if the reminder can't be ticked, the timer stays as it was.
      if (patch.status === "Done" && task.status !== "Done") await setCompleted(task.key, true)
      if (patch.status && patch.status !== "Done" && task.status === "Done") await setCompleted(task.key, false)
      const local: Local = { status: next.status, focusedMinutes: next.focusedMinutes, session: next.session }
      await writeStore((s) => ({ ...s, tasks: { ...s.tasks, [task.key]: local } }))
      return { ok: true, task: next }
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : t().notArrived }
    }
  }, [])

  return {
    tasks,
    save,
    loading: !snap.loaded,
    access: snap.access,
    source,
    failure: snap.failure,
    truncated: null as number | null,
  }
}
