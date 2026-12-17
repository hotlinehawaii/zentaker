// Writing a tree exactly once. The key decides: an existing row is updated, never doubled,
// and two calls for the same key share one write. Notion can confirm late, so a create that
// failed or timed out is looked up again before anything new is made.
import type { Tree } from "./grove.ts"

export type TreeRows = {
  /** The row for this key as Notion has it now, or null. */
  find: (key: string) => Promise<Tree | null>
  create: (tree: Tree) => Promise<Tree>
  update: (page: string, tree: Tree) => Promise<Tree>
}

export function planter(rows: TreeRows) {
  const inFlight = new Map<string, Promise<Tree>>()
  /** Keys this block already created, for the moment before the live query shows them. */
  const made = new Map<string, string>()

  async function write(tree: Tree): Promise<Tree> {
    const page = tree.page ?? made.get(tree.key) ?? (await rows.find(tree.key))?.page ?? null
    if (page) return rows.update(page, { ...tree, page })
    try {
      const saved = await rows.create(tree)
      if (saved.page) made.set(tree.key, saved.page)
      return saved
    } catch (error) {
      const landed = await rows.find(tree.key)
      if (!landed?.page) throw error
      made.set(tree.key, landed.page)
      return landed
    }
  }

  return function plant(tree: Tree): Promise<Tree> {
    const running = inFlight.get(tree.key)
    if (running) return running
    const p = write(tree).finally(() => inFlight.delete(tree.key))
    inFlight.set(tree.key, p)
    return p
  }
}
