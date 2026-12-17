// Every world the garden can stand in. To add one: import it and put it into WORLDS under its id.
// The moss garden is out of the choice for now (its file stays); the forest is the first world.
import { setWorld } from "../land.ts"
import { WORLD_IDS, type World, type WorldId } from "../world.ts"
import { berg } from "./berg.ts"
import { meer } from "./meer.ts"
import { see } from "./see.ts"
import { wald } from "./wald.ts"

export const WORLDS: Partial<Record<WorldId, World>> = { wald, see, meer, berg }

/** The world a garden starts in, and where a stored world that is not offered (moos, kirsche, unknown) lands. */
export const FIRST_WORLD: World = wald

export const worldFor = (id: string | null | undefined): World => WORLDS[id as WorldId] ?? FIRST_WORLD
/** Every start picks a world at random, never the one of the last start (when there is a choice). */
export const startWorld = (last: string | null | undefined, roll: () => number = Math.random): World => {
  const all = WORLD_IDS.filter((id) => WORLDS[id]).map((id) => WORLDS[id]!)
  const open = all.filter((x) => x.id !== last)
  const from = open.length ? open : all
  return from[Math.min(from.length - 1, Math.floor(roll() * from.length))]
}
export const builtWorlds = () => WORLD_IDS.filter((id) => WORLDS[id]).map((id) => WORLDS[id]!)

setWorld(FIRST_WORLD)
