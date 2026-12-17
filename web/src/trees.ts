// The planted trees: those the garden planted itself, plus one for every reminder ticked off
// on an earlier day, so the grove and the streak start from your real history.
import { t } from "./i18n.ts"
import { useCallback, useMemo, useSyncExternalStore } from "react"
import { removeTree, snapshot, subscribe, writeStore } from "./data.ts"
import { localDay, localTime } from "./dates.ts"
import { plantKey, seedFrom, speciesFor, unique, water, type Tree } from "./grove.ts"

export function useTrees() {
  const snap = useSyncExternalStore(subscribe, snapshot)
  const today = localDay(new Date())

  const trees = useMemo(() => {
    const own = snap.store.trees
    const keys = new Set(own.map((t) => t.key))
    // A repeating reminder is ticked off as a copy with a new id: the same name on the same day is the same tree.
    const named = new Set(own.map((t) => `${t.name.trim()}|${t.day}`))
    const fromHistory: Tree[] = []
    for (const r of snap.history) {
      // Only reminders with a date were ever in "Heute"; a ticked-off shopping list is no day of work.
      if (!r.completed || !r.due) continue
      const at = new Date(r.completed)
      const day = localDay(at)
      if (day >= today) continue
      const key = plantKey(r.id, day)
      if (keys.has(key) || named.has(`${r.title.trim()}|${day}`)) continue
      const minutes = snap.store.tasks[r.id]?.focusedMinutes ?? 0
      fromHistory.push({
        page: key, key, name: r.title.trim() || t().untitled, species: speciesFor(r.list, r.title), seed: seedFrom(key),
        day, time: localTime(at), minutes, growth: 1, finished: true, waterings: 0, wateredOn: null, task: r.id,
      })
    }
    return unique([...own, ...fromHistory])
  }, [snap.store.trees, snap.store.tasks, snap.history, today])

  const plant = useCallback(async (tree: Tree): Promise<{ ok: true; tree: Tree } | { ok: false; message: string }> => {
    const saved: Tree = { ...tree, page: tree.page ?? tree.key }
    try {
      await writeStore((s) => ({ ...s, trees: [...s.trees.filter((t) => t.key !== saved.key), saved] }))
      return { ok: true, tree: saved }
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : t().treeNotSaved }
    }
  }, [])

  const give = useCallback(async (tree: Tree, today: string): Promise<{ ok: true } | { ok: false; message: string }> => {
    const next = water(tree, today)
    if (next === tree) return { ok: true }
    try {
      // A tree from history is written down the first time it is watered.
      await writeStore((s) => ({ ...s, trees: [...s.trees.filter((t) => t.key !== tree.key), next] }))
      return { ok: true }
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : t().notSaved }
    }
  }, [])

  const remove = useCallback(async (key: string): Promise<void> => {
    await removeTree(key)
  }, [])

  return { trees, plant, remove, water: give, loading: !snap.loaded, failure: null as string | null, truncated: false }
}
