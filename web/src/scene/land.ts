// The lay of the land. A path winds away from you; every day is one step further along it.
// What the land looks like belongs to the world you are in (world.ts, worlds/); this file answers for the
// world chosen right now, so the rest of the scene never needs to know which one it is.
import type { V3 } from "./math.ts"
import type { World } from "./world.ts"

/** Distance along the path between two days. */
export const DAY = 4.6

let current: World | null = null
export function setWorld(w: World) {
  current = w
}
export function world(): World {
  if (!current) throw new Error("no world chosen yet (import scene/worlds/index.ts first)")
  return current
}

export const pathX = (z: number) => world().pathX(z)
export const height = (x: number, z: number) => world().height(x, z)
export const onGround = (x: number, z: number): V3 => [x, height(x, z), z]

export const dayZ = (offset: number) => -offset * DAY

/** Where the nth tree of a day stands. Fixed by day and order, so nothing ever moves. */
export const treeSpot = (offset: number, index: number, seed: number): V3 => world().treeSpot(offset, index, seed)
export const lampSpot = (offset: number): V3 => world().lampSpot(offset)
