// From rows to a scene: which day each tree belongs to, its order that day, and its size.
import { daysBetween } from "./dates.ts"
import type { Tree } from "./grove.ts"
import type { SceneDay, SceneTree } from "./scene/engine.ts"

/** Longer work makes a slightly larger tree. Short sessions still grow real ones. */
export const sizeOf = (minutes: number) => 0.8 + 0.2 * Math.min(1, minutes / 50)

export function sceneTrees(trees: Tree[], today: string): SceneTree[] {
  const days = new Map<number, Tree[]>()
  for (const t of trees) {
    const ago = daysBetween(t.day, today)
    if (ago >= 0) days.set(ago, [...(days.get(ago) ?? []), t])
  }
  return [...days].flatMap(([day, list]) =>
    list
      .sort((a, b) => (a.time ?? "").localeCompare(b.time ?? "") || a.key.localeCompare(b.key))
      .map((t, index) => ({ id: t.key, species: t.species, seed: t.seed, day, index, growth: t.growth, size: sizeOf(t.minutes), flowers: t.waterings })),
  )
}

/** One lamp for today and every day back to the first tree. Lit means something was finished. */
export function sceneDays(trees: Pick<Tree, "day" | "finished">[], today: string): SceneDay[] {
  const lit = new Set(trees.filter((t) => t.finished).map((t) => daysBetween(t.day, today)))
  const oldest = Math.max(0, ...trees.map((t) => daysBetween(t.day, today)))
  return Array.from({ length: oldest + 1 }, (_, day) => ({ day, lit: lit.has(day) }))
}
