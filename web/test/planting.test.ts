import assert from "node:assert/strict"
import { test } from "node:test"
import type { Tree } from "../src/grove.ts"
import { planter } from "../src/planting.ts"

const tree = { page: null, key: "task:2026-12-04", name: "T", growth: 1, finished: true } as Tree
const tick = () => new Promise((r) => setTimeout(r, 5))

/** A tiny stand-in for the Grove data source. */
function notion(opts: { failCreate?: "before" | "after" } = {}) {
  const rows: Tree[] = []
  let fail = opts.failCreate
  return {
    rows,
    find: async (key: string) => (await tick(), rows.find((r) => r.key === key) ?? null),
    create: async (t: Tree) => {
      await tick()
      const mode = fail
      fail = undefined
      if (mode === "before") throw new Error("permission")
      const saved = { ...t, page: `row-${rows.length + 1}` }
      rows.push(saved)
      if (mode === "after") throw new Error("request_timeout")
      return saved
    },
    update: async (page: string, t: Tree) => {
      await tick()
      const i = rows.findIndex((r) => r.page === page)
      rows[i] = { ...t, page }
      return rows[i]
    },
  }
}

test("a double click plants one tree", async () => {
  const db = notion()
  const plant = planter(db)
  const [a, b] = await Promise.all([plant(tree), plant(tree)])
  assert.equal(db.rows.length, 1)
  assert.equal(a.page, b.page)
})
test("a retry after a create that did land finds the row", async () => {
  const db = notion({ failCreate: "after" })
  const plant = planter(db)
  assert.equal((await plant(tree)).page, "row-1")
  await plant(tree)
  assert.equal(db.rows.length, 1)
})
test("a retry after a create that never landed plants it then", async () => {
  const db = notion({ failCreate: "before" })
  const plant = planter(db)
  await assert.rejects(plant(tree))
  assert.equal(db.rows.length, 0)
  await plant(tree)
  assert.equal(db.rows.length, 1)
})
test("after a reload a new planter updates the same row", async () => {
  const db = notion()
  await planter(db)({ ...tree, growth: 0.4, finished: false })
  await planter(db)(tree)
  assert.equal(db.rows.length, 1)
  assert.deepEqual([db.rows[0].growth, db.rows[0].finished], [1, true])
})
test("another task or another day is another tree", async () => {
  const db = notion()
  const plant = planter(db)
  await plant(tree)
  await plant({ ...tree, key: "task:2026-12-05" })
  assert.equal(db.rows.length, 2)
})
