// A world is one place the garden can stand in: its land and path, its light, its horizon and its ground.
// Everything else is shared by all worlds: the trees and their leaves, wind, birds, the grade, the list,
// the timer and the data. One file per world lives in worlds/; worlds/index.ts lists them.
//
// Rules every world keeps, so the app still reads the same way:
// - Today is in front, older days lie further along the path toward -z (dayZ in land.ts, DAY apart).
// - The camera stands a little above the path and looks along it toward the older days.
// - Trees stand mostly to the right; the left upper third stays calm for the list.
// - The sun crosses in front from left (morning) to right (evening); the moon stands in front.
import type { Species } from "../grove.ts"
import type { Light, Stop } from "./light.ts"
import type { Rng, V3 } from "./math.ts"

/** The worlds you can choose, the first is where a new garden starts. The moss garden is out of the choice for now (worlds/moos.ts stays). */
export const WORLD_IDS = ["wald", "see", "meer", "berg"] as const
export type WorldId = (typeof WORLD_IDS)[number] | "moos"

export type World = {
  id: WorldId
  /** German, as the switcher shows it. */
  name: string

  // ---- the land; every function here has a GLSL twin in glsl.land and both must agree

  /** Centre line of the path, x for a given z. Must give one x per z (no switchbacks that run back). */
  pathX(z: number): number
  height(x: number, z: number): number
  /** Where the nth tree of a day stands, fixed by day (days ago), order and seed, so nothing ever moves. */
  treeSpot(offset: number, index: number, seed: number): V3
  /** Where the day's sign stands (lantern, post, cairn). */
  lampSpot(offset: number): V3
  /** The old wood around the grove: 30 trees, x relative to the path, z spread over 84 and repeated as you walk. */
  /** Strength of the shafts of light from the low sun (1 as everywhere). */
  rays?: number
  /** How many trees the old wood has (30 if left out). */
  wildCount?: number
  /** How much each tree of the old wood differs in the shade of its leaves (0 if left out: all alike), e.g. 0.6. */
  wildVary?: number
  /** Draw the old wood at the sizes wildSpot gives (worlds that leave it out draw every tree at size 1, as they always did). */
  wildSized?: boolean
  wildSpot(i: number, r: Rng): { species: Species; seed: number; x: number; z: number; size: number }

  // ---- light and view

  /** Colour moods by the scaled height of the sun, in the format of light.ts. */
  stops: Stop[]
  /** Camera over the path: eye height above the ground, distance behind the day, height of the point looked at. Moss garden: 4.9, 10.6, 3.9.
   *  side moves the point looked at to the right (units), e.g. to show more of the water. */
  view: { up: number; back: number; look: number; side?: number }
  /** How far the sun swings left and right across the sky (1 as in the moss garden; less keeps the low sun in the picture). */
  sunSwing?: number
  /** Moves the whole path of the sun to the right (+) or left (-), in the units of sunSwing (1 is its full swing to one side). */
  sunShift?: number
  /** Shows the sun disc this much lower or higher than the light it casts (sky and water only; e.g. 0.5 for a low evening sun). */
  sunLift?: number
  /** How much of the rosy, cool morning mist the sunrise brings (1 as everywhere, 0 a plain golden morning). */
  dawnTint?: number
  /** Direction of the moon disc (default [0.17, 0.165, -0.95], a little right of ahead); the night light turns with it. */
  moon?: V3
  /** From which value of night (0 day, 1 deep night) the moon disc shows; default at once. E.g. 0.6 so dusk has no second sun. */
  moonFrom?: number
  /** Draws the sky and the world's far land on their own at this fraction of the resolution (e.g. 0.5) and lays them in behind.
   *  Saves most of the cost of an expensive horizon. With it, skyBehind(p) in GLSL reads that sky where p is on screen. */
  skyScale?: number
  /** With skyScale: while the camera stands (only swaying), draw the sky at full size but only every this many pictures
   *  and keep it in between; while it travels, draw it every picture at skyScale. */
  skyEvery?: number
  /** With skyEvery: draw the standing sky in strips of columns instead of bands of rows. For far land that lies in a few rows
   *  (a mountain horizon), so its cost is spread over all pictures and no one picture carries it. */
  skyColumns?: boolean
  /** In focus the seat looks along the path; this turns it (radians, negative turns right, e.g. -1.1 to look over water on the right). */
  focusTurn: number

  // ---- things in the land

  /** Flat stepping slabs on the path and mossy boulders beside it, as in the moss garden. */
  stones: { slabs: boolean; boulders: boolean }
  /** A raised boardwalk along the path: planks across it, an edge beam on both sides and posts into the ground. Width, lift above the ground, plank pitch. */
  deck?: { width: number; lift: number; pitch: number }
  /** Things the world lays about, made of wood: "log" lies along its turn (length along, radius thick), "post" stands upright
   *  (length tall, radius thick, sunk a little). y: height of the log's middle or the post's foot, if not on the ground. Positions in the land; called once when the world is built (keep to a few hundred). */
  props?: () => { kind: "log" | "post"; x: number; z: number; turn: number; length: number; radius: number; y?: number }[]
  /** More of the same wood, laid only while one sits on the zen seat or travels there (e.g. a jetty widening under the seat,
   *  so its boards come into the bottom of the picture). The world without the zen mode stays exactly as it was. */
  seatProps?: () => { kind: "log" | "post"; x: number; z: number; turn: number; length: number; radius: number; y?: number }[]
  /** In focus: pitch lifts (+) or lowers (-) the gaze in radians, moving the horizon; side turns the gaze so the seedling sits off centre
   *  (radians, + to the left of the picture's centre, i.e. the seedling moves right). */
  /** lift raises the eye; back scales the distance from the tree (1 as usual); level seats you at least as high as the tree's foot. */
  focus?: { pitch?: number; side?: number; offDeck?: boolean; timer?: "left" | "center" | "right"; lift?: number; back?: number; level?: boolean }
  /** The seat of the zen mode: where you sit down without a task, by the water or with a view. Easy to move: x and z in the
   *  land, the eye lift above the ground there (or y, an absolute height, for a seat over water such as a jetty), the gaze
   *  in degrees (yaw 0 looks toward -z, the older days, + turns right; pitch + looks up), the vertical field of view in
   *  radians (0.85 if left out), and where the timer stands (centre if left out). seatView() turns it into a camera. */
  zen?: ZenSeat
  /** Colour of the wood of the props (linear), e.g. bleached driftwood; leave out for dark wood. */
  propTint?: V3
  /** Draw the props as living pine stems instead (grey plates low, rust bark higher up, a bright edge against the sun). */
  pineProps?: boolean
  /** What grows in the ground, as shares of 5600 plants: white or lilac stars, ferns, fallen leaves, hostas; the rest tall ferns.
   *  pink: share of the stars that are pink (thrift on a dune), size: their size (1 as in the moss garden). Leave out for the moss garden's mix. */
  flowers?: { star: number; fern: number; fallen: number; hosta: number; pink?: number; size?: number }
  /** The day's sign as a lathe profile, drawn 1.25 times its size: [radius, height, 1 where it glows][], sides, wobble of the outline,
   *  and the height of its light above the ground. Leave out for the slim stone lantern. */
  sign?: { profile: [number, number, number][]; sides: number; wobble: number; light: number }
  /** Which ink reads on this world's sky, if not the default (dark by day, light from dusk). */
  ink?: (light: Light) => "dark" | "light"
  /** Water at this height, drawn by the shared water (water.ts). The shore is wherever land() dips below the level.
   *  waves 0 is a still lake, 1 an open sea with swell; deep and shallow are linear colours, the deep colour is reached at depth clear (default 2.2). null: no water.
   *  Water beyond the far edge of the land (an open sea to the horizon) belongs in glsl.horizon. */
  water: {
    level: number; waves: number; deep: V3; shallow: V3; clear?: number
    /** A finer band of water along the shore, lifted by real breaking waves (glsl.surf). Its width toward the land
     *  (inner) and toward the open water (outer) from the line surfShore(z). */
    surf?: { inner: number; outer: number }
    /** Mirror images of shore, dunes and trees from the last picture: how many steps along the mirrored ray (8 to 16;
     *  leave out for none) and how strongly they show (default 0.85). Costs about a millisecond. */
    mirror?: number
    mirrorStrength?: number
  } | null

  /** The quiet layer of nature under the sound, by day and by night, as names the sound code knows
   *  (e.g. "blaetter", "grillen", "meer", "wind-hoch"). sound.ts decides how each name sounds. */
  sound: { day: string; night: string }

  // ---- GLSL, pasted into the shared shaders. Every chunk may use what shaders.ts defines before it
  // (GLOBALS, NOISE, LIGHT: noise, fbm, pebbles, hash, clearing, ambient, shade, lamps).
  glsl: {
    /** float pathX(float z); float land(vec2 p); */
    land: string
    /** vec3 meadow(vec2 p) ground colour under the grass; float cushion(vec2 p); float drift(vec2 p) where grass grows in drifts;
     *  float trail(vec2 p) 1 where nothing grows: the path, and also water, bare sand or rock. Grass and flowers use these too. */
    ground: string
    /** vec3 surface(vec3 p, vec3 n, out vec3 bump, out float occ): colour of the ground before light, the bent normal for light,
     *  and a factor on ambient light (1 = none). Also draws the bed around a growing seed (clearing(), ambT.w/ambB.w is its centre). */
    surface: string
    /** vec3 horizon(vec3 c, vec3 d, float sd, float night, float warm): far land painted over the sky colour c for view direction d.
     *  Runs in the sky shader (uLow, uMid, uSunDir, fog, fogSun, ambB, sunCol, eye are there). Return c to paint nothing. */
    horizon: string
    /** void blade(vec2 p, float isl, float rz, inout float h, inout vec3 base, inout vec3 tip): change a grass blade's height
     *  and its colour at the foot and the tip. isl is 1 in a drift, rz a random 0..1 per blade. Leave the body empty to keep the moss garden's grass. */
    grass: string
    /** float fogFloor(vec3 p): the height the haze counts from (0 in a flat world). vec3 veil(vec3 c, vec3 p): last word on
     *  every lit surface after the haze, e.g. a cloud layer that swallows what lies below it. Moss: return 0.0 and return c. */
    veil: string
    /** Optional: void waterSlope(vec3 p, float depth, inout vec2 g) adds to the water's slope (e.g. breakers running up a beach);
     *  void waterColour(vec3 p, float depth, float lit, inout vec3 body, inout float foam, inout float fres) changes the colour seen into the water
     *  (lit 0 in shadow, 1 in sun), the foam, and fres, how much of the sky it mirrors (lower it in the shallows to show turquoise). Runs in waterFS; uWater (level, waves, -, clear), swell() and sceneAt(q) are there (sceneAt: what the last picture showed at the
     *  screen position of q, soft and half size, for mirror images of things the world knows the shape of), and
     *  foamTex(p): painted foam that tiles every 8 units, x the lace of rings and bubbles, y a softer veil (0..1). */
    water?: string
    /** With water.surf: float surfShore(float z) the x of the shore line the band follows, and float surfHeight(vec2 p)
     *  how far the breaking waves lift the water at p (0 at the band's edges is done for you). Runs in the water's vertex
     *  and fragment shader; the slope for the light is taken from surfHeight. */
    surf?: string
  }
}

/** A world's seat for the zen mode (World.zen). */
export type ZenSeat = {
  x: number; z: number; lift?: number; y?: number; yaw: number; pitch: number; fov?: number; timer?: "left" | "center" | "right"
  /** Trees of the old wood closer to the seat than this step aside while one sits (none if left out). */
  clear?: number
  /** Which side the quote stands on while one sits (right if left out), so it never lies over a crown. */
  quote?: "left" | "right"
}

/** The camera on a world's zen seat: the eye, a point ten units along the gaze, the field of view. */
export function seatView(w: World, s: ZenSeat): { eye: V3; at: V3; fov: number } {
  const eye: V3 = [s.x, s.y ?? w.height(s.x, s.z) + (s.lift ?? 1), s.z]
  const yaw = (s.yaw * Math.PI) / 180, pitch = (s.pitch * Math.PI) / 180
  const at: V3 = [eye[0] + Math.sin(yaw) * Math.cos(pitch) * 10, eye[1] + Math.sin(pitch) * 10, eye[2] - Math.cos(yaw) * Math.cos(pitch) * 10]
  return { eye, at, fov: s.fov ?? 0.85 }
}
