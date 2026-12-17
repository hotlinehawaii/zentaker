// The place itself, drawn with three.js. React tells it which trees and days exist, where you are
// and what is growing; everything that moves is eased in here, frame by frame.
// three.js does the GPU bookkeeping (buffers, programs, render targets, state); the look lives in
// shaders.ts, which three.js runs as raw GLSL 3, so nothing of its own lighting or tone mapping applies.
import {
  BufferAttribute, BufferGeometry, Camera, Color, ClampToEdgeWrapping, ColorManagement, CustomBlending, DepthTexture, DoubleSide, GLSL3,
  HalfFloatType, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBuffer, InterleavedBufferAttribute, LessEqualCompare,
  LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, Matrix4, Mesh, NearestFilter, NoColorSpace, OneFactor, OneMinusSrcAlphaFactor, SrcAlphaFactor, RawShaderMaterial,
  Scene, Texture, Uniform, UniformsGroup, UnsignedByteType, UnsignedIntType, Vector4, WebGLRenderer, WebGLRenderTarget, type Object3D,
} from "three"
import type { Species } from "../grove.ts"
import { CELL, paintAtlas } from "./atlas.ts"
import { DAY, dayZ, height, lampSpot, onGround, pathX, setWorld, treeSpot, world } from "./land.ts"
import { lightAt, type Light } from "./light.ts"
import { add, clamp, damp, dot, lerp, lerp3, lookAt, mul, multiply, norm, ortho, perspective, rng, smooth, sub, type M4, type V3 } from "./math.ts"
import { forWorld, type Shaders } from "./shaders.ts"
import { buildTree, type TreeMesh } from "./tree.ts"
import { seatView, type World, type ZenSeat } from "./world.ts"
import "./worlds/index.ts" // chooses the first world

ColorManagement.enabled = false // every colour here is already linear light

export type SceneTree = { id: string; species: Species; seed: number; day: number; index: number; growth: number; size: number; flowers: number }
export type SceneDay = { day: number; lit: boolean }

type Look = { deep: V3; body: V3; accent: V3; heart: V3; barkA: V3; barkB: V3; paper: number; petal: V3 | null }
const LOOKS: Record<Species, Look> = {
  Kirsche: { deep: [0.36, 0.14, 0.24], body: [0.76, 0.40, 0.50], accent: [0.90, 0.60, 0.67], heart: [0.80, 0.30, 0.36], barkA: [0.075, 0.05, 0.045], barkB: [0.24, 0.13, 0.11], paper: 3, petal: [0.86, 0.62, 0.68] },
  Ahorn: { deep: [0.30, 0.03, 0.03], body: [0.56, 0.05, 0.04], accent: [0.92, 0.34, 0.09], heart: [0, 0, 0], barkA: [0.11, 0.085, 0.075], barkB: [0.27, 0.21, 0.18], paper: 0, petal: [0.66, 0.08, 0.05] },
  Ginkgo: { deep: [0.26, 0.19, 0.02], body: [0.78, 0.60, 0.10], accent: [0.98, 0.86, 0.34], heart: [0, 0, 0], barkA: [0.16, 0.145, 0.13], barkB: [0.34, 0.31, 0.28], paper: 0, petal: [0.90, 0.70, 0.16] },
  Sicheltanne: { deep: [0.012, 0.055, 0.05], body: [0.05, 0.14, 0.115], accent: [0.11, 0.23, 0.17], heart: [0, 0, 0], barkA: [0.13, 0.065, 0.045], barkB: [0.29, 0.15, 0.10], paper: 0, petal: null },
  Kiefer: { deep: [0.008, 0.04, 0.034], body: [0.04, 0.115, 0.075], accent: [0.09, 0.2, 0.12], heart: [0, 0, 0], barkA: [0.05, 0.04, 0.035], barkB: [0.24, 0.15, 0.11], paper: 4, petal: null },
  Bambus: { deep: [0.04, 0.10, 0.03], body: [0.16, 0.30, 0.07], accent: [0.32, 0.45, 0.12], heart: [0, 0, 0], barkA: [0.16, 0.27, 0.06], barkB: [0.36, 0.48, 0.13], paper: 2, petal: null },
  // Only wild (the forest world): birch with white bark (paper 5), tall pine with furrowed rust-brown bark.
  Birke: { deep: [0.025, 0.055, 0.012], body: [0.09, 0.17, 0.035], accent: [0.24, 0.32, 0.08], heart: [0, 0, 0], barkA: [0.035, 0.03, 0.03], barkB: [0.62, 0.6, 0.55], paper: 5, petal: null },
  Waldkiefer: { deep: [0.008, 0.04, 0.03], body: [0.04, 0.11, 0.065], accent: [0.10, 0.21, 0.11], heart: [0, 0, 0], barkA: [0.06, 0.04, 0.03], barkB: [0.30, 0.15, 0.08], paper: 6, petal: null },
}

type Built = { mesh: TreeMesh; bark: BufferGeometry; leaf: InstancedBufferGeometry }
/** shown is how grown a tree looks; fade (near the lens, at the far end of the wood) and seen (arriving) say how visible
 *  it is, and both glide, so nothing pops in or out. fade -1: not yet set, it starts where it is meant to be. */
type Stand = SceneTree & { at: V3; turn: number; shown: number; scale: number; shimmer: number; key: string; wild?: boolean; fade: number; seen: number }
type Cam = { eye: V3; at: V3; fov: number }
type Pulse = { at: V3; start: number }
type Mats = { bark: Mesh; leaf: Mesh; barkShadow: Mesh; leafShadow: Mesh; n: number }
type Pool = { geo: InstancedBufferGeometry; layout: [string, number][]; per: number; buf: InstancedInterleavedBuffer | null; cap: number; count: number }

/** Height comes early in a life and fullness late, so half a session already looks like a tree. */
const grown = (g: number) => g // the tree takes the whole session; earlier it was mostly there after a third
/** A young tree is a small whole tree: its size goes from half to full while it grows (matches place() in shaders.ts). */
const sized = (g: number) => lerp(0.5, 1, smooth(0, 1, g))

const MAX_PIXELS = 3.4e6
/** The stretch over which the old wood around the grove repeats as you walk. */
const WILD_SPAN = 84
/** The fewest pixels the scene is drawn with, per side against the window's: below this the enlarged picture shows steps. */
export const RENDER_FLOOR = 0.85
/** What one picture may cost (ms), so 60 pictures a second hold with room to spare. */
const BUDGET = 10.5
/** Where the measured level is kept, per world. Generation 5: levels kept by earlier builds (generation 2 could sink
 *  to 0.5 and never rise again, 3 and 4 belong to another engine) are left behind. */
const LEVEL_KEY = (kind: "render" | "lite", world: string) => `zen-${kind}5:${world}`

/**
 * The next level of detail from the measured cost of one picture (ms, at the current level). Too slow: first the
 * lighter setting (less far grass, a smaller shadow map, two samples per pixel instead of four; no change of colour
 * or light), only then fewer pixels, never below RENDER_FLOOR, and a smaller size only once a second measurement
 * agrees (pending). Clearly fast enough again: a pixel step back up first, then the full setting. While not at the
 * full level the cost is looked at again in a minute, so a busy spell is never kept for good.
 */
export function nextLevel(cost: number, render: number, lite: boolean, pending = 0): { render: number; lite: boolean; pending: number; again: number } {
  if (cost > BUDGET) {
    if (!lite) return { render, lite: true, pending: 0, again: 1.5 }
    const want = clamp(Math.floor(render * Math.sqrt(BUDGET / cost) * 20) / 20, RENDER_FLOOR, 1)
    if (want < render) {
      if (pending !== want) return { render, lite, pending: want, again: 2.5 }
      render = want
    }
  } else if (cost < BUDGET * 0.7 && (render < 1 || lite)) {
    if (render < 1) render = Math.min(1, Math.round((render + 0.05) * 20) / 20)
    else lite = false
  }
  return { render, lite, pending: 0, again: render < 1 || lite ? 60 : Infinity }
}
const NEAR = 0.12
const FAR = 190
const SHADOW = 2048

/** Pictures for development and tests (?sample) never keep or read a measured size: they share the store of the real app. */
const KEEP = typeof location === "undefined" || !new URLSearchParams(location.search).has("sample")

/** A slim stone lantern: foot, post, ledge, a glowing light box, a wide roof and a bud on top. The day's sign unless a world brings its own. */
const LANTERN: NonNullable<World["sign"]> = {
  profile: [
    [0.0001, -0.05, 0], [0.17, -0.05, 0], [0.17, 0.07, 0], [0.11, 0.1, 0], [0.065, 0.13, 0], [0.065, 0.46, 0], [0.15, 0.5, 0], [0.15, 0.56, 0], [0.11, 0.575, 0],
    [0.1, 0.59, 1], [0.1, 0.75, 1], [0.12, 0.765, 0], [0.27, 0.8, 0], [0.25, 0.835, 0], [0.08, 0.94, 0], [0.05, 0.96, 0], [0.055, 1.0, 0], [0.0001, 1.05, 0],
  ],
  sides: 6, wobble: 0.012, light: 0.84,
}

/** three.js writes its own `#version` line for GLSL 3. */
const raw = (src: string) => src.replace(/^#version 300 es\s*/, "")
const u = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }]))
const QUAD = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1])
const QUAD_INDEX = [0, 1, 2, 2, 1, 3]
/** three.js draws triangle lists only; this turns a strip into one. */
const stripIndex = (n: number) => Array.from({ length: n - 2 }, (_, i) => (i % 2 ? [i + 1, i, i + 2] : [i, i + 1, i + 2])).flat()

type Targets = { scene: WebGLRenderTarget; chain: WebGLRenderTarget[]; spare: WebGLRenderTarget[]; rays: WebGLRenderTarget; sky: WebGLRenderTarget | null; skyFull: WebGLRenderTarget | null; out: WebGLRenderTarget | null; depth: WebGLRenderTarget | null }

type Prop = { kind: "log" | "post"; x: number; z: number; turn: number; length: number; radius: number; y?: number }
/** A world's props as instances of the log and post pools: each sits on the ground (or at its y), turned about the vertical; lifted by up, logs marked with kind. */
function propInstances(props: Prop[], logs: number[], posts: number[], up: number, kind: number) {
  for (const p of props) {
    const y = p.y ?? height(p.x, p.z)
    if (p.y !== undefined && p.kind === "log") { logs.push(p.x, p.y + up, p.z, p.turn, p.length, p.radius, p.radius, kind); continue }
    if (p.kind === "log") logs.push(p.x, y + p.radius * 0.6 + up, p.z, p.turn, p.length, p.radius, p.radius, kind)
    else posts.push(p.x, y + p.length * 0.5 - p.radius * 1.5 + up, p.z, p.turn, p.radius, p.length, p.radius, 0)
  }
}

export class Engine {
  readonly renderer: WebGLRenderer
  light: Light = lightAt(new Date())
  /** The real clock, unless someone asked to see another hour. */
  clock: () => Date = () => new Date()
  still = false
  /** Called after each frame, for labels that follow a tree. */
  onFrame: (() => void) | null = null
  /** 0 walking, 1 fully with the growing tree. */
  focus = 0
  stats = { fps: 0, worst: 0, scale: 1, render: 1, cost: 0, lite: false, draws: 0, frames: [] as number[] }

  private S!: Shaders
  private skyTex: { value: Texture | null } = { value: null }
  private skyAge = 0
  private skyReady = false
  private G: UniformsGroup
  private g: { VP: Matrix4; SM: Matrix4; v: Vector4[]; lamp: Vector4[] }
  private atlas: Texture
  private foam: Texture
  private shadow: WebGLRenderTarget
  private built = new Map<string, Built>()
  private mats = new Map<string, Mats>()
  private stands: Stand[] = []
  private wild: Stand[] = []
  private days: (SceneDay & { at: V3; glow: number })[] = []
  private walkTo = 0
  private walk = 0
  private growing: { id: string; growth: () => number; resting: boolean } | null = null
  private lens = 0
  /** The zen mode: the seat of this world, whether one sits on it, and the journey there (as lens and focus for a tree). */
  private seat: ZenSeat | null = null
  private seated = false
  /** The world's own logs and posts (World.props) as instances, kept so a seat's own wood (World.seatProps) can be laid next to them and taken away. */
  private propLogs: number[] = []
  private propPosts: number[] = []
  /** How far the seat's wood lies below its place now (it rises out of the lake on the way to the seat and sinks back
   *  on the way up), or null when it is not laid: only while one sits or travels there and back. */
  private seatWoodAt: number | null = null
  private sitLens = 0
  private sit = 0
  private cam: Cam = { eye: [0, 5, 10], at: [0, 1, 0], fov: 0.66 }
  private pulse: Pulse | null = null
  private bursts: { at: V3; colour: V3; mode: 3 | 4; start: number; spread: number; n: number; size: number }[] = []
  private pointer: [number, number] = [0, 0]
  private ease: [number, number] = [0, 0]
  private wind = 1
  private time = 100
  private last = 0
  private raf = 0
  private raysOn = true
  /** Share of the pixels drawn on this machine, per side, set by calibrate(). */
  private render = 1
  private ow = 0
  private oh = 0
  private slow = 0
  private airDirty = true
  private gone = false
  private view: { vp: M4; right: V3; up: V3; fwd: V3; tan: [number, number] } | null = null

  private clearColour = new Color()
  private stage = new Scene()
  private eyeless = new Camera()
  private screenGeo = (() => { const g = new BufferGeometry(); g.setDrawRange(0, 3); return g })()
  private m: Record<string, Mesh> = {}
  private pools: Record<string, Pool> = {}
  private birdMeshes: Mesh[] = []
  private t: Targets | null = null
  private w = 0
  private h = 0

  private canvas: HTMLCanvasElement
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: false })
    const r = this.renderer
    r.autoClear = false
    r.sortObjects = false
    r.setPixelRatio(1)
    r.debug.checkShaderErrors = (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV ?? false
    if (!r.extensions.has("EXT_color_buffer_float") && !r.extensions.has("EXT_color_buffer_half_float")) console.warn("no float colour buffers")

    // The shared block every shader reads: matrices, light, fog, lamps. Order and types match GLOBALS in shaders.ts.
    this.g = { VP: new Matrix4(), SM: new Matrix4(), v: Array.from({ length: 10 }, () => new Vector4()), lamp: Array.from({ length: 16 }, () => new Vector4()) }
    this.G = new UniformsGroup().setName("G")
    this.G.add(new Uniform(this.g.VP)).add(new Uniform(this.g.SM))
    for (const v of this.g.v) this.G.add(new Uniform(v))
    this.G.add(new Uniform(this.g.lamp))

    this.atlas = this.makeAtlas()
    this.foam = this.makeFoam()
    const depth = new DepthTexture(SHADOW, SHADOW, UnsignedIntType)
    depth.compareFunction = LessEqualCompare
    depth.minFilter = depth.magFilter = LinearFilter
    this.shadow = new WebGLRenderTarget(SHADOW, SHADOW, { depthBuffer: true, depthTexture: depth, generateMipmaps: false, type: UnsignedByteType })

    this.S = forWorld(world().glsl, world().moonFrom)
    this.makeWorld()
    this.makeAir()
    this.remembered()
    this.worldUi()
  }

  /** Everything that belongs to the world: ground, grass, stones and lamps, flowers, sky and the wood around. */
  private makeWorld() {
    this.makeGround()
    this.makeGrass()
    this.makeSolids()
    this.makeFlowers()
    this.makeScreens()
    this.makeWater()
    const rr = rng(404), w = world()
    this.wildBase.clear()
    this.wild = Array.from({ length: w.wildCount ?? 30 }, (_, i) => {
      const t = w.wildSpot(i, rr)
      return {
        id: `wild${i}`, species: t.species, seed: t.seed, key: `${t.species}${t.seed}`, day: 0, index: 0, growth: 1, size: t.size, flowers: 0,
        at: [t.x, 0, t.z] as V3, turn: rr() * 6.28, shown: 1, scale: w.wildSized ? t.size : 1, shimmer: 0, wild: true, fade: -1, seen: 0,
      }
    })
  }

  /** Moves the whole garden into another world. The trees, the days and where you are stay as they were. */
  setWorld(next: World) {
    if (next === world()) return
    const drop = (o: Mesh | undefined) => o && (o.material as RawShaderMaterial).dispose()
    for (const name of ["ground", "grassNear", "grassFar", "grassFocus", "stone", "stoneShadow", "plank", "plankShadow", "log", "logShadow", "post", "postShadow", "lamp", "lampShadow", "flower", "sky", "skyCopy", "up", "depthCopy", "water", "rays", "grade", ...Array.from({ length: 8 }, (_, i) => `blur${i}`)]) drop(this.m[name])
    delete this.m.water
    if (this.m.surf) { this.m.surf.geometry.dispose(); (this.m.surf.material as RawShaderMaterial).dispose(); delete this.m.surf }
    this.m.ground?.geometry.dispose()
    this.m.grassNear?.geometry.dispose()
    for (const name of ["stone", "plank", "log", "post", "lamp", "flower"]) this.pools[name]?.geo.dispose()
    for (const m of this.mats.values()) for (const o of [m.bark, m.leaf, m.barkShadow, m.leafShadow]) (o.material as RawShaderMaterial).dispose()
    this.mats.clear()
    this.ghosts = []
    this.glow = []
    for (const b of this.birdMeshes) (b.material as RawShaderMaterial).dispose()
    ;(this.m.air.material as RawShaderMaterial).dispose()
    setWorld(next)
    this.S = forWorld(next.glsl, next.moonFrom)
    this.makeWorld()
    this.makeAir()
    // A heavy world may have lowered the sharpness; every world starts sharp again.
    this.render = 1
    this.cal = { at: 0, frames: [], done: false, first: 0 } // a new world may cost more or less: measure again
    this.remembered()
    this.worldUi()
    this.slow = 0
    this.w = 0 // new targets: the sky may be drawn at another size in this world
    this.light = lightAt(this.clock())
    const trees = this.stands.map(({ at: _a, turn: _t, shown: _s, scale: _c, shimmer: _h, key: _k, fade: _f, seen: _n, ...t }) => t)
    this.stands = []
    this.setTrees(trees)
    this.setDays(this.days.map(({ day, lit }) => ({ day, lit })))
    if (this.growing) this.yawFor = null
    this.lastFocus = this.growing ? this.stands.find((t) => t.id === this.growing!.id) : undefined
    if (!this.seated) this.sit = this.sitLens = 0
    this.wake()
  }

  // ---- materials ----

  private material(vs: string, fs: string, uniforms: Record<string, unknown> = {}, extra: Partial<RawShaderMaterial> = {}) {
    const m = new RawShaderMaterial({ vertexShader: raw(vs), fragmentShader: raw(fs), glslVersion: GLSL3, uniforms: u(uniforms), side: DoubleSide })
    Object.assign(m, extra)
    if (vs.includes("uniform G") || fs.includes("uniform G")) m.uniformsGroups = [this.G]
    if (m.uniforms.uSky) m.uniforms.uSky = this.skyTex // one shared slot, filled when the sky target is (re)made
    return m
  }
  private shadowed(o: Record<string, unknown> = {}) {
    return { uShadow: this.shadow.depthTexture, uAtlas: this.atlas, uSky: null, ...o }
  }
  private object(geo: BufferGeometry, mat: RawShaderMaterial): Mesh {
    const o = new Mesh(geo, mat)
    o.frustumCulled = false
    o.matrixAutoUpdate = false
    return o
  }
  private un(o: Mesh) {
    return (o.material as RawShaderMaterial).uniforms
  }

  // ---- what React calls ----

  setTrees(list: SceneTree[]) {
    const old = new Map(this.stands.map((s) => [s.id, s]))
    const first = this.stands.length === 0
    // Trees that arrive together (the garden at the start, the real garden after a stand-in) or come from earlier days
    // already stand at their size and fade in once they are built; only a single new tree of today grows from the ground.
    const together = first || list.filter((t) => !old.has(t.id)).length > 1
    this.stands = list.map((t) => {
      const was = old.get(t.id), standing = together || t.day > 0
      return {
        ...t, at: treeSpot(t.day, t.index, t.seed), turn: rng(t.seed)() * 6.283, key: `${t.species}${t.seed}`,
        shown: was?.shown ?? (standing ? t.growth : 0), scale: was?.scale ?? t.size, shimmer: was?.shimmer ?? 0,
        fade: was?.fade ?? -1, seen: was?.seen ?? (standing ? 0 : 1),
      }
    })
    const keep = new Set([...this.stands, ...this.wild].map((s) => s.id))
    for (const [id, m] of this.mats) if (!keep.has(id)) {
      for (const o of [m.bark, m.leaf, m.barkShadow, m.leafShadow]) (o.material as RawShaderMaterial).dispose()
      this.mats.delete(id)
    }
    // Shapes no tree uses any more give their buffers back.
    const kinds = new Set([...this.stands, ...this.wild].map((s) => s.key))
    for (const [key, b] of this.built) if (!kinds.has(key)) {
      b.bark.dispose()
      b.leaf.dispose()
      this.built.delete(key)
    }
    this.airDirty = true
    this.fillFlowers()
    this.wake()
  }

  setDays(days: SceneDay[]) {
    const old = new Map(this.days.map((d) => [d.day, d]))
    this.days = days.map((d) => ({ ...d, at: lampSpot(d.day), glow: old.get(d.day)?.glow ?? (d.lit ? 1 : 0) }))
    this.fillSolids()
    this.airDirty = true
    if (this.growing && this.focus < 0.02) this.yawFor = null
    this.wake()
  }

  setWalk(day: number, jump = false) {
    this.walkTo = day
    if (jump || this.still) this.walk = day
    this.wake()
  }
  get walking() { return this.walk }

  /** The tree whose growth is read every frame, and which the camera keeps company. */
  setGrowing(g: { id: string; growth: () => number; resting: boolean } | null, jump = false) {
    // The view is chosen once the tree stands in the garden (camera), which may be a moment after this call.
    if (g && g.id !== this.growing?.id) this.yawFor = null
    this.growing = g
    if (jump || this.still) this.focus = this.lens = g ? 1 : 0
    this.airDirty = true
    this.wake()
  }

  /** Sitting down in the zen mode (a world's zen seat) or standing up again (null): the camera travels there and back. */
  setSeat(seat: ZenSeat | null, jump = false) {
    if (seat) this.seat = seat // kept while standing up, for the way back
    this.seated = Boolean(seat)
    if (jump || this.still) this.sit = this.sitLens = seat ? 1 : 0
    this.airDirty = true
    this.wake()
  }
  get sitting() { return this.sit }

  private yaw = 0
  /** Which tree the yaw was chosen for. */
  private yawFor: string | null = null
  /** From which side does the new tree stand most freely against the valley? */
  private clearView(id: string): number {
    // Seated behind the seedling, looking the same way as on the path: down the line of the grown trees
    // toward the mountains. Only turn a little if a lamp or a trunk would stand right in front of the eye.
    const s = this.stands.find((t) => t.id === id)
    if (!s) return 0
    const z = dayZ(this.walk)
    const back = world().view.back
    const fx = pathX(z - 13) - pathX(z + back), fz = -13 - back
    const base = Math.atan2(-fx, -fz) + world().focusTurn
    let best = base, least = Infinity
    for (let turn = -0.55; turn <= 0.55; turn += 0.03) {
      const yaw = base + turn
      const dir: V3 = [-Math.sin(yaw), 0, -Math.cos(yaw)]
      let cost = Math.abs(turn) * 1.6
      const block = (at: V3, weight: number) => {
        const rel = sub(at, s.at), along = dot(rel, dir)
        if (along < -8 || along > 13) return // what stands in front of the eye, or right behind the seedling, would merge with it
        const side = Math.abs(rel[0] * dir[2] - rel[2] * dir[0])
        cost += weight * Math.exp(-((side / (1.1 + Math.max(0, along) * 0.18)) ** 2))
      }
      for (const o of this.stands) if (o.id !== id) block(o.at, 1.6)
      const tall = (world().sign ?? LANTERN).light / LANTERN.light // a tall post blocks more of the view than a low lantern
      for (const l of this.days.slice(0, 4)) block(l.at, 1.4 * tall)
      if (cost < least) (least = cost), (best = yaw)
    }
    return best
  }

  setPointer(x: number, y: number) { this.pointer = [x, y] }

  /** The moment a tree joins the grove: a ring of light runs out through the grass. */
  celebrate(id: string) {
    const s = this.stands.find((t) => t.id === id)
    if (!s) return
    const b = this.built.get(s.key)
    this.pulse = { at: s.at, start: this.time }
    this.attend = { id, t0: this.time }
    s.shimmer = 1
    const colour = LOOKS[s.species].petal ?? LOOKS[s.species].accent
    const crown = b ? b.mesh.crown : { y: 3, r: 2 }
    const scale = s.scale * sized(grown(s.shown))
    this.bursts.push({ at: add(s.at, [0, crown.y * scale, 0]), colour, mode: 3, start: this.time, spread: crown.r * scale * 1.5, n: 170, size: 0.055 })
    // and fireflies rise from its crown and its foot, beside the ring of light
    this.glow.push(...fireflies(s.at, crown.y * scale, crown.r * scale, this.time, s.seed))
    this.airDirty = true
    this.wake()
  }

  water(id: string) {
    const s = this.stands.find((t) => t.id === id)
    const b = s && this.built.get(s.key)
    if (!s || !b) return
    const scale = s.scale * sized(grown(s.shown))
    this.bursts.push({ at: add(s.at, [0, b.mesh.height * scale + 0.5, 0]), colour: [0.75, 0.9, 1.1], mode: 4, start: this.time, spread: b.mesh.crown.r * scale, n: 150, size: 0.022 })
    s.shimmer = Math.max(s.shimmer, 0.5)
    this.airDirty = true
    this.wake()
  }

  /** The tree under a point given in CSS pixels, nearest to you first. */
  pick(x: number, y: number): string | null {
    let best: string | null = null, near = Infinity
    for (const s of this.stands) {
      const b = this.built.get(s.key)
      if (!b || s.shown < 0.02) continue
      const scale = s.scale * sized(grown(s.shown))
      const c = this.project(add(s.at, [0, b.mesh.crown.y * scale, 0]))
      const foot = this.project(s.at)
      if (!c || !foot) continue
      const px = (this.canvas.clientHeight / 2 / Math.tan(this.cam.fov / 2)) / c.depth
      const rx = Math.max(16, b.mesh.crown.r * scale * 0.92 * px), ry = Math.max(16, (foot.y - c.y) * 0.8)
      const inCrown = ((x - c.x) / rx) ** 2 + ((y - c.y) / ry) ** 2 < 1
      const inStem = Math.abs(x - c.x) < Math.max(9, 0.25 * px) && y > c.y && y < foot.y + 6
      if ((inCrown || inStem) && c.depth < near) (near = c.depth), (best = s.id)
    }
    return best
  }

  /** Where the top of a tree is on screen, for its label. */
  topOf(id: string): { x: number; y: number } | null {
    const s = this.stands.find((t) => t.id === id)
    const b = s && this.built.get(s.key)
    if (!s || !b) return null
    return this.project(add(s.at, [0, b.mesh.height * s.scale * sized(grown(s.shown)), 0]))
  }

  private project(p: V3) {
    if (!this.view) return null
    const m = this.view.vp
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]
    if (w < 0.3) return null
    const x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w
    return { x: (x * 0.5 + 0.5) * this.canvas.clientWidth, y: (0.5 - y * 0.5) * this.canvas.clientHeight, depth: w }
  }

  /** Put away to the menu bar: nothing draws, not even the still picture's occasional wake. */
  resting = false
  start() {
    if (!this.raf && !this.gone && !this.resting) this.raf = requestAnimationFrame(this.frame)
  }
  stop() {
    cancelAnimationFrame(this.raf)
    clearTimeout(this.nap)
    this.raf = 0
  }
  dispose() {
    this.gone = true
    this.stop()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }

  private nap = 0 as unknown as ReturnType<typeof setTimeout>
  private wake() {
    if (!this.still || this.gone || this.resting) return
    clearTimeout(this.nap)
    cancelAnimationFrame(this.raf)
    this.raf = requestAnimationFrame(this.frame)
  }

  // ---- one-time geometry ----

  /** The painted leaves, with mipmaps made here and stopped at 32 px so distant crowns stay full. */
  /**
   * Painted foam that tiles: lace of soft rings and bubbles drawn once on a canvas, for the water's surf.
   * Red: the lace, green: a softer veil of foam around it.
   */
  private makeFoam() {
    const n = 512, c = document.createElement("canvas")
    c.width = c.height = n
    const x = c.getContext("2d")!
    x.fillStyle = "#000"
    x.fillRect(0, 0, n, n)
    const r = rng(2024)
    const blob = (cx: number, cy: number, rad: number, ring: number, a: number, colour: string) => {
      for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) { // drawn into the neighbours too, so the edges meet
        x.beginPath()
        x.arc(cx + dx, cy + dy, rad, 0, Math.PI * 2)
        x.strokeStyle = colour.replace("A", String(a))
        x.lineWidth = ring
        x.stroke()
      }
    }
    x.globalCompositeOperation = "lighter"
    for (let i = 0; i < 260; i++) blob(r() * n, r() * n, 6 + r() * 34, 1.5 + r() * 4, 0.10 + r() * 0.22, "rgba(255,0,0,A)") // lace: open rings that cross
    for (let i = 0; i < 900; i++) blob(r() * n, r() * n, 1 + r() * 3.5, 1 + r() * 1.5, 0.25 + r() * 0.35, "rgba(255,0,0,A)") // bubbles
    x.filter = "blur(10px)"
    for (let i = 0; i < 120; i++) blob(r() * n, r() * n, 10 + r() * 40, 18 + r() * 20, 0.08 + r() * 0.12, "rgba(0,255,0,A)") // the veil
    x.filter = "none"
    const tex = new Texture(c)
    tex.wrapS = tex.wrapT = RepeatWrapping
    tex.colorSpace = NoColorSpace
    tex.minFilter = LinearMipmapLinearFilter
    tex.magFilter = LinearFilter
    tex.generateMipmaps = true
    tex.needsUpdate = true
    return tex
  }

  private makeAtlas() {
    const top = paintAtlas()
    const levels: HTMLCanvasElement[] = [top]
    for (let i = 1; i <= 5; i++) {
      const prev = levels[i - 1], c = document.createElement("canvas")
      c.width = c.height = prev.width >> 1
      const x = c.getContext("2d")!
      x.imageSmoothingQuality = "high"
      x.drawImage(prev, 0, 0, c.width, c.height)
      levels.push(c)
    }
    const tex = new Texture(top)
    tex.mipmaps = levels
    tex.generateMipmaps = false
    tex.premultiplyAlpha = true
    tex.flipY = false
    tex.colorSpace = NoColorSpace
    tex.minFilter = LinearMipmapLinearFilter
    tex.magFilter = LinearFilter
    tex.anisotropy = 4
    tex.needsUpdate = true
    return tex
  }

  private quad(instanced: [string, number][], per: number, count = 1): Pool {
    const geo = new InstancedBufferGeometry()
    geo.setAttribute("a", new BufferAttribute(QUAD, 2))
    geo.setIndex(QUAD_INDEX)
    return this.pool(geo, instanced, per, count)
  }
  private pool(geo: InstancedBufferGeometry, layout: [string, number][], per: number, cap: number): Pool {
    const p: Pool = { geo, layout, per, buf: null, cap: 0, count: 0 }
    this.grow(p, Math.max(1, cap))
    return p
  }
  private grow(p: Pool, cap: number) {
    if (p.buf) p.geo.dispose()
    const buf = new InstancedInterleavedBuffer(new Float32Array(cap * p.per), p.per, 1)
    buf.setUsage(35048) // DYNAMIC_DRAW
    let off = 0
    for (const [name, n] of p.layout) {
      p.geo.setAttribute(name, new InterleavedBufferAttribute(buf, n, off))
      off += n
    }
    p.buf = buf
    p.cap = cap
  }
  private refill(p: Pool, data: ArrayLike<number>) {
    const n = data.length / p.per
    if (n > p.cap) this.grow(p, Math.ceil(n * 1.5))
    const buf = p.buf!
    ;(buf.array as Float32Array).set(data)
    buf.clearUpdateRanges()
    buf.addUpdateRange(0, data.length)
    buf.needsUpdate = true
    p.count = n
    p.geo.instanceCount = n
  }

  private makeGround() {
    // Fine near the path and near you, coarse toward the haze.
    const xs: number[] = [], zs: number[] = []
    for (let i = -48; i <= 48; i++) xs.push(Math.sign(i) * (Math.abs(i) * 0.34 + Math.pow(Math.abs(i) / 48, 3) * 62))
    // Some land behind you too: with a growing tree the view can turn sideways.
    for (let i = 24; i > 0; i--) zs.push(14 + i * 1.2 + Math.pow(i / 24, 2) * 60)
    for (let i = 0; i <= 120; i++) zs.push(14 - i * 0.42 - Math.pow(i / 120, 2.6) * 110)
    const data = new Float32Array(xs.length * zs.length * 2)
    zs.forEach((z, j) => xs.forEach((x, i) => data.set([x, z], (j * xs.length + i) * 2)))
    const index: number[] = []
    for (let j = 0; j < zs.length - 1; j++)
      for (let i = 0; i < xs.length - 1; i++) {
        const a = j * xs.length + i
        index.push(a, a + 1, a + xs.length, a + 1, a + xs.length + 1, a + xs.length)
      }
    const geo = new BufferGeometry()
    geo.setAttribute("a", new BufferAttribute(data, 2))
    geo.setIndex(new BufferAttribute(new Uint16Array(index), 1))
    this.m.ground = this.object(geo, this.material(this.S.groundVS, this.S.groundFS, this.shadowed({ uCentre: [0, 0] })))
  }

  /** Still or moving water over the same grid as the ground, if this world has any. */
  private makeWater() {
    const w = world().water
    if (!w) return
    const band = w.surf
    const make = (geo: BufferGeometry, on: number) => this.object(geo, this.material(this.S.waterVS, this.S.waterFS, this.shadowed({
      uCentre: [0, 0], uWater: [w.level, w.waves, 0, w.clear ?? 2.2], uDeep: w.deep, uShallow: w.shallow, uPrev: null,
      uBand: [on, 0, band?.inner ?? 0, band ? band.outer : 0], uFoam: this.foam, uPrevDepth: null, uMirror: [w.mirror ?? 0, w.mirrorStrength ?? 0.85, 120, 0],
      uTop: [0, 0, 0], uMid: [0, 0, 0], uLow: [0, 0, 0], uCloud: [0, 0, 0], uSunDir: [0, 1, 0], uMoonDir: [0, 1, 0], uCover: 0.5,
    // With mirror images the water must not hide what lies behind it in the depth kept for the next picture.
    }), { transparent: true, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthWrite: !w.mirror }))
    this.m.water = make(this.m.ground.geometry, 0)
    if (!band) return
    // The surf band: a fine grid along the shore, across from -inner to +outer and along 100 units around the eye.
    const across = Math.ceil((band.inner + band.outer) / 0.2), along = 420
    const data = new Float32Array((across + 1) * (along + 1) * 2), index: number[] = []
    for (let j = 0; j <= along; j++) for (let i = 0; i <= across; i++) data.set([-band.inner + (i / across) * (band.inner + band.outer), 16 - j * (100 / along)], (j * (across + 1) + i) * 2)
    for (let j = 0; j < along; j++) for (let i = 0; i < across; i++) { const q = j * (across + 1) + i; index.push(q, q + 1, q + across + 1, q + 1, q + across + 2, q + across + 1) }
    const geo = new BufferGeometry()
    geo.setAttribute("a", new BufferAttribute(data, 2))
    geo.setIndex(new BufferAttribute(new Uint32Array(index), 1))
    this.m.surf = make(geo, 1)
  }

  private makeGrass() {
    const geo = new InstancedBufferGeometry()
    geo.setAttribute("a", new BufferAttribute(new Float32Array([-1, 0, 1, 0, -1, 0.4, 1, 0.4, -1, 0.75, 1, 0.75, 0, 1]), 2))
    geo.setIndex(stripIndex(7))
    const r = rng(9), n = 46000
    const p = this.pool(geo, [["r", 4]], 4, n)
    this.refill(p, Float32Array.from({ length: n * 4 }, () => r()))
    // Two patches travel with you: a dense one at your feet and a wider, coarser one beyond.
    this.m.grassNear = this.object(geo, this.material(this.S.grassVS, this.S.flatFS, this.shadowed({ uPatch: [0, 0, 19, 1] })))
    this.m.grassFar = this.object(geo, this.material(this.S.grassVS, this.S.flatFS, this.shadowed({ uPatch: [0, 0, 52, 1.6] })))
    // The patches share one geometry; the far one draws only half its blades in the lighter setting.
    const all = p.count
    this.m.grassFar.onBeforeRender = () => (geo.instanceCount = this.lite ? all >> 1 : all)
    this.m.grassNear.onBeforeRender = () => (geo.instanceCount = all)
    // Seated at a seedling the grass close to the eye is denser. A patch that changed its size would move every blade,
    // so the dense patch is a third one that only grows in while the camera settles, and the others keep their size.
    this.m.grassFocus = this.object(geo, this.material(this.S.grassVS, this.S.flatFS, this.shadowed({ uPatch: [0, 0, 8, 0] })))
    this.m.grassFocus.onBeforeRender = () => (geo.instanceCount = all)
  }

  private makeSolids() {
    // A river stone, and a lamp: stone foot, paper drum, stone cap.
    const lathe = (profile: [number, number, number][], sides: number, wobble: number) => {
      const v: number[] = [], idx: number[] = []
      profile.forEach(([rad, y, m], j) => {
        for (let i = 0; i <= sides; i++) {
          const a = (i / sides) * 6.28318
          const w = 1 + wobble * (Math.sin(a * 2 + y * 3) * 0.6 + Math.sin(a * 3 + 1.3) * 0.4)
          const p = profile[Math.max(0, j - 1)], q = profile[Math.min(profile.length - 1, j + 1)]
          const n = norm([Math.cos(a) * (q[1] - p[1]), -(q[0] - p[0]), Math.sin(a) * (q[1] - p[1])])
          v.push(Math.cos(a) * rad * w, y, Math.sin(a) * rad * w, ...n, m)
        }
      })
      for (let j = 0; j < profile.length - 1; j++)
        for (let i = 0; i < sides; i++) {
          const a = j * (sides + 1) + i
          idx.push(a, a + sides + 1, a + 1, a + 1, a + sides + 1, a + sides + 2)
        }
      return [new Float32Array(v), idx] as const
    }
    const dome = (r0: number, y0: number, y1: number, m: number, n = 8): [number, number, number][] =>
      Array.from({ length: n + 1 }, (_, i) => {
        const a = -Math.PI / 2 + (i / n) * Math.PI
        return [Math.max(0.0001, Math.cos(a) * r0), (y0 + y1) / 2 + (Math.sin(a) * (y1 - y0)) / 2, m]
      })
    const solid = (name: string, [data, index]: readonly [Float32Array, number[]]) => {
      const geo = new InstancedBufferGeometry()
      const vb = new InterleavedBuffer(data, 7)
      geo.setAttribute("a", new InterleavedBufferAttribute(vb, 3, 0))
      geo.setAttribute("aN", new InterleavedBufferAttribute(vb, 3, 3))
      geo.setAttribute("aM", new InterleavedBufferAttribute(vb, 1, 6))
      geo.setIndex(index)
      this.pools[name] = this.pool(geo, [["aI", 4], ["aS", 4]], 8, 64)
      this.m[name] = this.object(geo, this.material(this.S.solidVS, this.S.solidFS, this.shadowed({ uTint: [1, 1, 1, 0] })))
      this.m[`${name}Shadow`] = this.object(geo, this.material(this.S.solidShadowVS, this.S.emptyFS, {}, { polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 3 }))
    }
    solid("stone", lathe(dome(1, -1, 1, 0, 9), 14, 0.1))
    // A plank: a box one unit wide across the path, made of wood (material 2).
    const box = (): readonly [Float32Array, number[]] => {
      const v: number[] = [], idx: number[] = []
      const faces: [V3, V3, V3][] = [[[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[-1, 0, 0], [0, 0, -1], [0, 1, 0]], [[0, 0, 1], [0, 1, 0], [1, 0, 0]], [[0, 0, -1], [1, 0, 0], [0, 1, 0]]]
      for (const [n, a, b] of faces) {
        const base = v.length / 7
        for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) v.push(n[0] * 0.5 + a[0] * i * 0.5 + b[0] * j * 0.5, n[1] * 0.5 + a[1] * i * 0.5 + b[1] * j * 0.5, n[2] * 0.5 + a[2] * i * 0.5 + b[2] * j * 0.5, ...n, 2)
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
      }
      return [new Float32Array(v), idx] as const
    }
    solid("plank", box())
    // Things a world lays about: a log lying along x (driftwood), and an upright round post.
    const log = (): readonly [Float32Array, number[]] => {
      const [v, idx] = lathe([[0.0001, -0.5, 2], [0.85, -0.49, 2], [1, -0.4, 2], [1.02, 0, 2], [0.95, 0.38, 2], [0.75, 0.49, 2], [0.0001, 0.5, 2]], 9, 0.08)
      for (let i = 0; i < v.length; i += 7) { const x = v[i], y = v[i + 1], nx = v[i + 3], ny = v[i + 4]; v[i] = y; v[i + 1] = x; v[i + 3] = ny; v[i + 4] = nx } // lay it down
      return [v, idx] as const
    }
    solid("log", log())
    solid("post", lathe([[0.0001, -0.5, 2], [1, -0.5, 2], [1, 0.45, 2], [0.8, 0.5, 2], [0.0001, 0.5, 2]], 7, 0.06))
    // A slim stone lantern: foot, post, ledge, a glowing light box, a wide roof and a bud on top.
    const sign = world().sign ?? LANTERN
    solid("lamp", lathe(sign.profile, sign.sides, sign.wobble))
  }

  private fillSolids() {
    const stones: number[] = []
    const r = rng(5), { slabs, boulders } = world().stones
    for (let i = -14; i < 190; i++) {
      // Flat stepping slabs set into the gravel (where shaders.ts rakes its rings), and now and then a mossy boulder.
      r.range(0, 1) // keeps the rest of the garden where it was
      const z = -i * 0.98
      const s = r.range(0.27, 0.46)
      const x = pathX(z) + (Math.abs(i) % 2 ? 0.16 : -0.16)
      r.range(0, 1)
      const turn = r() * 6.28, long = s * r.range(1.05, 1.45)
      if (slabs) stones.push(x, height(x, z) + 0.0, z, turn, long, 0.06, s, 0)
      if (i % 5 === 0 && boulders) {
        const bx = pathX(z) + r.sign() * r.range(1.9, 6), bs = r.range(0.2, 0.62)
        const turn = r() * 6.28
        if (this.stands.some((s) => Math.hypot(s.at[0] - bx, s.at[2] - z) < 2.4)) continue // never where something grows
        stones.push(bx, height(bx, z) + bs * 0.12, z, turn, bs * 1.3, bs * 0.62, bs, 0)
      }
    }
    this.refill(this.pools.stone, stones)
    // The boardwalk: planks across the path, each turned with it, a hand's gap between them.
    const deck = world().deck, planks: number[] = []
    if (deck) {
      const q = rng(77)
      for (let z = 24; z > -300; z -= deck.pitch) {
        const x = pathX(z), turn = Math.atan(-(pathX(z - 0.5) - pathX(z + 0.5))) // the plank lies across the path
        const y = Math.max(height(x, z), height(x - deck.width * 0.45, z), height(x + deck.width * 0.45, z)) + deck.lift
        planks.push(x, y, z, turn + (q() - 0.5) * 0.02, deck.width * q.range(0.97, 1.03), 0.06, deck.pitch * 0.82, 0)
        const c = Math.cos(turn), s = Math.sin(turn), step = Math.round(z / deck.pitch)
        for (const side of [-1, 1]) {
          const ex = x + c * side * deck.width * 0.5, ez = z - s * side * deck.width * 0.5
          // an edge beam under the planks' ends, one piece per four planks
          if (step % 4 === 0) planks.push(ex, y - 0.09, ez, turn + Math.PI / 2, deck.pitch * 4.05, 0.13, 0.07, 0)
          // a post down into the sand every twelve planks
          if (step % 12 === 0) { const g = height(ex, ez), tall = y - g + 0.35; planks.push(ex, g - 0.35 + tall / 2, ez, turn, 0.11, tall, 0.11, 0) }
        }
      }
    }
    this.refill(this.pools.plank, planks)
    // A world's own things: driftwood and posts. Each sits on the ground, turned about the vertical.
    const logs: number[] = [], posts: number[] = []
    propInstances(world().props?.() ?? [], logs, posts, 0, 0)
    const tint = world().propTint
    for (const name of ["log", "post"]) this.un(this.m[name]).uTint.value = world().pineProps ? [1, 1, 1, 2] : tint ? [...tint, 1] : [1, 1, 1, 0]
    this.propLogs = logs
    this.propPosts = posts
    this.seatWoodAt = null
    this.refill(this.pools.log, logs)
    this.refill(this.pools.post, posts)
    this.fillLamps()
  }
  private fillLamps() {
    this.refill(this.pools.lamp, this.days.flatMap((d) => [...d.at, d.day * 1.7, 1.25, 1.25, 1.25, d.glow]))
  }

  private makeFlowers() {
    this.pools.flower = this.quad([["aR", 4], ["aF", 4]], 8, 4000)
    this.m.flower = this.object(this.pools.flower.geo, this.material(this.S.flowerVS, this.S.flowerFS, this.shadowed({ uRight: [1, 0, 0], uUp: [0, 1, 0], uPatch: [0, 0, 30, 1] }), { alphaToCoverage: true }))
    this.fillFlowers()
  }
  private fillFlowers() {
    // What grows in the moss: stars of saxifrage, ferns, hostas, and leaves that fell from the trees.
    const r = rng(31), out: number[] = [], f = world().flowers
    const [c1, c2, c3, c4] = f ? [f.star, f.star + f.fern, f.star + f.fern + f.fallen, f.star + f.fern + f.fallen + f.hosta] : [0.5, 0.56, 0.9, 0.93]
    const tint = (q: number) => (f?.pink && q < f.pink ? 6 : q < 0.35 ? 5 : 0)
    for (let i = 0; i < 5600; i++) {
      const k = r()
      if (k < c1) out.push(r(), r(), 0, 0, CELL.star, 0.14 * (f?.size ?? 1) * r.range(0.8, 1.25), tint(r()), r()) // white and pale lilac (or pink)
      else if (k < c2) out.push(r(), r(), 0, 0, CELL.fern, 0.4 * r.range(0.75, 1.2), 2, r())
      else if (k < c3) out.push(r(), r(), 0, 0, CELL.fallen, 0.15 * r.range(0.8, 1.2), r() < 0.7 ? 3 : 4, r())
      else if (k < c4) out.push(r(), r(), 0, 0, CELL.hosta, 0.42 * r.range(0.85, 1.15), 1, r())
      else out.push(r(), r(), 0, 0, CELL.fern, 0.6 * r.range(0.8, 1.1), 2, r())
    }
    // Watering leaves something behind: a few more flowers around the foot each time.
    for (const s of this.stands) {
      const q = rng(s.seed + 5)
      for (let i = 0; i < Math.min(48, s.flowers * 9); i++) {
        const a = q() * 6.283, d = 0.45 + q() * (0.7 + s.flowers * 0.12)
        out.push(s.at[0] + Math.cos(a) * d, s.at[2] + Math.sin(a) * d, 1, -1, i % 4 ? CELL.star : CELL.hosta, i % 4 ? 0.17 : 0.4, i % 4 ? 0 : 1, q())
      }
    }
    this.refill(this.pools.flower, out)
  }

  private makeAir() {
    this.pools.air = this.quad([["aP", 4], ["aC", 4], ["aE", 4]], 12, 2000)
    this.m.air = this.object(this.pools.air.geo, this.material(this.S.airVS, this.S.airFS, { uRight: [1, 0, 0], uUp: [0, 1, 0], uBox: [0, 0, 0] }, {
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, depthWrite: false,
    }))
    const bird = new BufferGeometry()
    bird.setAttribute("a", new BufferAttribute(new Float32Array([
      0, 0, 0.42, 0.06, 0, 0, 0, 0, -0.5, 0, 0, 0.42, -0.06, 0, 0, 0, 0, -0.5,
      0.04, 0, 0.16, 0.62, 0, 0.1, 0.04, 0, -0.14, 0.62, 0, 0.1, 1.25, 0, -0.22, 0.04, 0, -0.14,
      -0.04, 0, 0.16, -0.62, 0, 0.1, -0.04, 0, -0.14, -0.62, 0, 0.1, -1.25, 0, -0.22, -0.04, 0, -0.14,
    ]), 3))
    this.birdMeshes = Array.from({ length: 5 }, () => this.object(bird, this.material(this.S.birdVS, this.S.flatFS, { uBird: [0, 0, 0, 0], uWay: [0, 0, 0, 0] })))
  }

  private makeScreens() {
    const screen = (name: string, fs: string, uniforms: Record<string, unknown>) =>
      (this.m[name] = this.object(this.screenGeo, this.material(this.S.screenVS, fs, uniforms, { depthTest: false, depthWrite: false })))
    this.m.sky = this.object(this.screenGeo, this.material(this.S.screenVS, this.S.skyFS, {
      uRight: [1, 0, 0], uUp: [0, 1, 0], uFwd: [0, 0, -1], uTan: [1, 1], uTop: [0, 0, 0], uMid: [0, 0, 0], uLow: [0, 0, 0], uCloud: [0, 0, 0], uSunDir: [0, 1, 0], uMoonDir: [0, 1, 0], uCover: 0.5,
    }, { depthWrite: false }))
    // One blur material per step of the chain, so each keeps its own source and size.
    for (let i = 0; i < 8; i++) screen(`blur${i}`, this.S.blurFS, { uTex: null, uStep: [0, 0], uCut: 0 })
    this.m.skyCopy = this.object(this.screenGeo, this.material(this.S.screenVS, this.S.skyCopyFS, { uTex: null, uIn: [1, 1] }, { depthWrite: false }))
    screen("up", this.S.upscaleFS, { uTex: null, uIn: [1, 1], uOut: [1, 1], uSharp: 0.8 })
    screen("depthCopy", this.S.depthCopyFS, { uDepth: null, uNF: [NEAR, FAR] })
    screen("rays", this.S.raysFS, { uTex: null, uDepth: null, uAt: [0, 0, 0] })
    screen("grade", this.S.gradeFS, { uScene: null, uSoft: null, uBloom: null, uBloom2: null, uRays: null, uDepth: null, uLens: [10, 0, NEAR, FAR], uMood: [1, 0, 0, 0], uPx: [0, 0] })
  }

  /** Places on the page whose ink follows the garden behind them, in CSS pixels of the canvas (setInkAreas). */
  private inkAreas: Record<string, { left: number; top: number; right: number; bottom: number }> = {}
  private lastRead = -Infinity
  /** Called about every two seconds with the mean brightness (linear, 0..1) of the finished picture behind each ink area. */
  onBackdrop: ((lum: Record<string, number>) => void) | null = null
  /** Names the places whose ink should follow the garden behind them (the list, the corner). */
  setInkAreas(areas: Record<string, { left: number; top: number; right: number; bottom: number } | null>) {
    this.inkAreas = {}
    for (const [k, b] of Object.entries(areas)) if (b && b.right > b.left && b.bottom > b.top) this.inkAreas[k] = b
  }
  private pending: { sync: WebGLSync; reads: { name: string; buf: WebGLBuffer; w: number; h: number }[] } | null = null
  private packBufs = new Map<string, { buf: WebGLBuffer; size: number }>()
  /**
   * Reads the finished picture behind each ink area without ever making the picture wait: every two seconds the areas
   * are copied on the graphics card into pixel buffers (readPixels into a PIXEL_PACK_BUFFER, a fence behind it), and
   * only once the fence has passed does a later frame take the numbers out. Every fourth row and column is counted.
   */
  private readBackdrop() {
    const gl = this.renderer.getContext() as WebGL2RenderingContext
    const p = this.pending
    if (p) {
      const st = gl.clientWaitSync(p.sync, 0, 0)
      if (st === gl.TIMEOUT_EXPIRED) return
      gl.deleteSync(p.sync)
      this.pending = null
      if (st === gl.WAIT_FAILED) return
      const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }
      const out: Record<string, number> = {}
      for (const r of p.reads) {
        const px = new Uint8Array(r.w * r.h * 4)
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, r.buf)
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px)
        let sum = 0, n = 0
        for (let y = 0; y < r.h; y += 4) for (let x = 0; x < r.w; x += 4) {
          const i = (y * r.w + x) * 4
          sum += 0.2126 * lin(px[i]) + 0.7152 * lin(px[i + 1]) + 0.0722 * lin(px[i + 2])
          n++
        }
        out[r.name] = n ? sum / n : 0
      }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
      this.onBackdrop?.(out)
      return
    }
    if (!this.onBackdrop || performance.now() - this.lastRead < 2000) return
    const names = Object.keys(this.inkAreas)
    if (!names.length) return
    this.lastRead = performance.now()
    const cw = this.canvas.width, ch = this.canvas.height
    const sx = cw / Math.max(1, this.canvas.clientWidth), sy = ch / Math.max(1, this.canvas.clientHeight)
    this.renderer.setRenderTarget(null)
    const reads: { name: string; buf: WebGLBuffer; w: number; h: number }[] = []
    for (const k of names) {
      const b = this.inkAreas[k]
      const x0 = clamp(Math.floor(b.left * sx), 0, cw - 1), x1 = clamp(Math.ceil(b.right * sx), x0 + 1, cw)
      const y0 = clamp(Math.floor(ch - b.bottom * sy), 0, ch - 1), y1 = clamp(Math.ceil(ch - b.top * sy), y0 + 1, ch)
      const w = x1 - x0, h = y1 - y0
      let pb = this.packBufs.get(k)
      if (!pb || pb.size < w * h * 4) {
        if (pb) gl.deleteBuffer(pb.buf)
        pb = { buf: gl.createBuffer()!, size: w * h * 4 }
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb.buf)
        gl.bufferData(gl.PIXEL_PACK_BUFFER, pb.size, gl.STREAM_READ)
        this.packBufs.set(k, pb)
      }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb.buf)
      gl.readPixels(x0, y0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0)
      reads.push({ name: k, buf: pb.buf, w, h })
    }
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    if (sync) this.pending = { sync, reads }
  }

  private airFixed: number[] = []
  /** How cloudy the sky is, 0 nearly clear .. 1 dense; 0.5 is the sky the moods were made with. */
  private cloudiness = 0.5
  private lastClock = 0
  /** Fireflies rising from a tree that is done (fireflies()), as particles of the air. */
  private glow: number[][] = []
  private fillAir() {
    const r = rng(63), out: number[] = []
    for (let i = 0; i < 170; i++) out.push(r(), r(), r(), 0.04, 1, 1, 1, 1, 1, r(), 0, 0)
    for (const s of this.stands) {
      const petal = LOOKS[s.species].petal, b = this.built.get(s.key)
      if (!petal || !b || s.shown < 0.95 || Math.abs(dayZ(s.day) - dayZ(this.walk)) > 34) continue
      const q = rng(s.seed), y = b.mesh.crown.y * s.scale
      for (let i = 0; i < (s.species === "Kirsche" ? 10 : 7); i++) out.push(s.at[0], s.at[1] + y * q.range(0.8, 1.2), s.at[2], q.range(0.045, 0.07), ...petal, b.mesh.crown.r * s.scale * 0.8, 2, q(), q.range(9, 15), 0)
    }
    this.bursts = this.bursts.filter((b) => this.time - b.start < 9)
    this.glow = this.glow.filter((f) => this.time - f[11] < f[10])
    for (const f of this.glow) out.push(...f)
    for (const b of this.bursts)
      for (let i = 0; i < b.n; i++) out.push(...b.at, b.size * r.range(0.7, 1.3), ...mul(b.colour, r.range(0.8, 1.1)), b.spread, b.mode, r(), b.mode === 3 ? r.range(4.5, 7.5) : 0.95, b.start)
    this.airFixed = out
    this.airDirty = false
  }

  private tree(s: { key: string; species: Species; seed: number }): Built | null {
    const ready = this.built.get(s.key)
    if (ready) return ready
    // A few milliseconds per frame at most, nearest trees first.
    if (performance.now() - this.frameStart > 7 && this.built.size > 0 && !this.still) return null
    const mesh = buildTree(s.species, s.seed)
    this.lastBuild = performance.now()
    const bark = new BufferGeometry()
    const vb = new InterleavedBuffer(mesh.bark as Float32Array, 13)
    bark.setAttribute("aC", new InterleavedBufferAttribute(vb, 3, 0))
    bark.setAttribute("aQ", new InterleavedBufferAttribute(vb, 3, 3))
    bark.setAttribute("aN", new InterleavedBufferAttribute(vb, 3, 6))
    bark.setAttribute("aB", new InterleavedBufferAttribute(vb, 4, 9))
    bark.setIndex(new BufferAttribute(mesh.index, 1))
    const leaf = new InstancedBufferGeometry()
    leaf.setAttribute("a", new BufferAttribute(QUAD, 2))
    leaf.setIndex(QUAD_INDEX)
    const lb = new InstancedInterleavedBuffer(mesh.leaves as Float32Array, 13, 1)
    leaf.setAttribute("aP", new InterleavedBufferAttribute(lb, 4, 0))
    leaf.setAttribute("aN", new InterleavedBufferAttribute(lb, 4, 4))
    leaf.setAttribute("aT", new InterleavedBufferAttribute(lb, 4, 8))
    leaf.setAttribute("aH", new InterleavedBufferAttribute(lb, 1, 12))
    leaf.instanceCount = mesh.leafCount
    const b = { mesh, bark, leaf }
    this.built.set(s.key, b)
    this.airDirty = true
    return b
  }

  /** Each tree keeps its own four draws, so its place, growth and colours stay with it. */
  private standMats(s: Stand, b: Built): Mats {
    let m = this.mats.get(s.id)
    if (m && (m.bark.geometry !== b.bark)) m = undefined
    if (m) return m
    const grow = () => ({ uPlace: [0, 0, 0, 0], uTree: [0, 0, 0, 0] })
    const leafU = () => ({ ...grow(), uLeaf: [0, 0, 1, 0], uRight: [1, 0, 0], uUp: [0, 1, 0], uCrown: [0, 0, 0, 1] })
    const offset = { polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 3 }
    const made: Mats = {
      bark: this.object(b.bark, this.material(this.S.barkVS, this.S.barkFS, this.shadowed({ ...grow(), uBarkA: [0, 0, 0], uBarkB: [0, 0, 0], uPaper: 0, uFade: 1 }))),
      leaf: this.object(b.leaf, this.material(this.S.leafVS, this.S.leafFS, this.shadowed({ ...leafU(), uA: [0, 0, 0], uB: [0, 0, 0], uC: [0, 0, 0], uHeart: [0, 0, 0], uFade: 1 }), { alphaToCoverage: true })),
      barkShadow: this.object(b.bark, this.material(this.S.barkShadowVS, this.S.emptyFS, grow(), offset)),
      leafShadow: this.object(b.leaf, this.material(this.S.leafShadowVS, this.S.leafShadowFS, { ...leafU(), uAtlas: this.atlas }, offset)),
      n: 0,
    }
    // The leaf geometry is shared by every tree of the same kind; each draw says how many of its cards to show.
    made.leaf.onBeforeRender = () => ((made.leaf.geometry as InstancedBufferGeometry).instanceCount = made.n)
    made.leafShadow.onBeforeRender = () => ((made.leafShadow.geometry as InstancedBufferGeometry).instanceCount = Math.min(made.n, b.mesh.shadowLeaves))
    this.mats.set(s.id, made)
    return made
  }

  // ---- size ----

  private resize() {
    const cw = Math.max(1, this.canvas.clientWidth), ch = Math.max(1, this.canvas.clientHeight)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const out = Math.min(dpr, Math.sqrt(MAX_PIXELS / (cw * ch)))
    const ow = Math.max(2, Math.round(cw * out)), oh = Math.max(2, Math.round(ch * out))
    const w = Math.max(2, Math.round(ow * this.render)), h = Math.max(2, Math.round(oh * this.render))
    if (w === this.w && h === this.h && ow === this.ow && oh === this.oh) return
    this.w = w
    this.h = h
    this.ow = ow
    this.oh = oh
    this.stats.scale = out * this.render
    this.stats.render = this.render
    this.renderer.setSize(ow, oh, false)
    if (this.t) for (const x of [this.t.scene, ...this.t.chain, ...this.t.spare, this.t.rays, ...(this.t.sky ? [this.t.sky] : []), ...(this.t.skyFull ? [this.t.skyFull] : []), ...(this.t.out ? [this.t.out] : []), ...(this.t.depth ? [this.t.depth] : [])]) x.dispose()
    const at = (d: number) => new WebGLRenderTarget(Math.max(2, w >> d), Math.max(2, h >> d), { type: HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping })
    // The place itself: four samples per pixel, resolved into a colour and a depth picture for the passes after.
    const depth = new DepthTexture(w, h, UnsignedIntType)
    depth.minFilter = depth.magFilter = NearestFilter
    const scene = new WebGLRenderTarget(w, h, { type: HalfFloatType, samples: this.lite ? 2 : 4, depthBuffer: true, depthTexture: depth, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter })
    // chain 0 is the soft picture for depth of field, 1.. the glow
    const sk = world().skyScale
    const sky = sk ? new WebGLRenderTarget(Math.max(2, Math.round(w * sk)), Math.max(2, Math.round(h * sk)), { type: HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping }) : null
    this.skyTex.value = sky?.texture ?? null
    // A world that redraws its sky only every few pictures keeps a full-size one for when the camera is (almost) still.
    const skyFull = world().skyEvery ? new WebGLRenderTarget(w, h, { type: HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping }) : null
    this.skyAge = 0
    this.skyReady = false
    // Drawn smaller than the screen: the finished picture goes into its own target and is enlarged from there.
    const outT = w !== ow ? new WebGLRenderTarget(w, h, { type: UnsignedByteType, depthBuffer: false, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping }) : null
    this.t = { scene, chain: [at(1), at(2), at(3), at(4), at(5)], spare: [at(3), at(4)], rays: at(2), sky, skyFull, out: outT, depth: world().water?.mirror ? at(1) : null }
  }

  // ---- every frame ----

  private frameStart = 0
  private frame = (now: number) => {
    this.raf = 0
    if (this.gone || this.renderer.getContext().isContextLost()) return
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60
    const times = this.calibrate(now)
    if (this.last) this.measure(now - this.last)
    this.last = now
    this.frameStart = performance.now()
    if (!this.still) this.time += dt
    this.resize()
    this.move(dt)
    for (let i = 0; i < times; i++) this.draw()
    this.readBackdrop()
    this.onFrame?.()
    if (this.still) this.nap = setTimeout(() => (this.raf = requestAnimationFrame(this.frame)), this.growing ? 1000 : 4000)
    else this.raf = requestAnimationFrame(this.frame)
  }

  private measure(ms: number) {
    const f = this.stats.frames
    f.push(ms)
    if (f.length > 600) f.shift()
    // If this machine falls behind for a while after all, measure again rather than shrinking in small steps.
    this.slow = ms > 19.5 && ms < 120 ? this.slow + 1 : Math.max(0, this.slow - 0.5)
    if (this.slow > 90 && this.cal.done && !this.still) {
      this.slow = 0
      this.cal = { at: 0, frames: [], done: false, first: 0 }
    }
  }

  /**
   * How much one picture costs on this machine, measured once a few seconds after the start (and after a change of world):
   * for a moment every picture is drawn twice and the time between pictures is taken. From that the share of pixels is
   * chosen that keeps the picture under 10.5 ms, so 60 pictures a second hold with room to spare. Below a share of 1 the
   * picture is drawn smaller and enlarged with a sharpening filter, instead of shrinking silently while you watch.
   */
  private cal = { at: 0, frames: [] as number[], done: false, first: 0 }
  /** The lighter setting for slower machines (see calibrate). */
  private lite = false
  private setLite(on: boolean) {
    if (on === this.lite) return
    this.lite = on
    this.shadow.setSize(on ? SHADOW / 2 : SHADOW, on ? SHADOW / 2 : SHADOW)
    this.w = 0 // new scene target with the other number of samples
    this.stats.lite = on
    if (KEEP) try { localStorage.setItem(LEVEL_KEY("lite", world().id), on ? "1" : "0") } catch { /* only a convenience */ }
  }
  /** Things outside the picture that follow the world: where the timer sits in focus. */
  private worldUi() {
    if (typeof document !== "undefined") document.documentElement.dataset.timer = world().focus?.timer ?? "center"
  }
  /** What this Mac measured for this world before: start straight away at that level. */
  private remembered() {
    let v = NaN
    if (KEEP) try { v = Number(localStorage.getItem(LEVEL_KEY("render", world().id))) } catch { /* none */ }
    let lite = false
    if (KEEP) try { lite = localStorage.getItem(LEVEL_KEY("lite", world().id)) === "1" } catch { /* none */ }
    this.setLite(lite)
    if (v >= RENDER_FLOOR && v <= 1) {
      this.render = v
      this.stats.render = v
      // The full level needs no second look. A lower one is checked again half a minute in, when the start is long over,
      // and then every minute (nextLevel): a busy moment when it was measured must not leave the picture soft for good.
      if (v >= 1 && !lite) this.cal.done = true
      else this.cal = { at: performance.now() + 30000, frames: [], done: false, first: 0 }
    }
  }
  private lastBuild = 0
  private calibrate(now: number): number {
    const c = this.cal
    if (c.done || this.still || document.hidden) return 1
    if (!c.at) { c.at = now + 4000; return 1 }
    if (now < c.at) return 1
    // Not while trees are still being built or shaders compiled: those frames say nothing about the steady cost.
    if (performance.now() - this.lastBuild < 600 && !c.frames.length) { c.at = now + 600; return 1 }
    if (this.last) c.frames.push(now - this.last)
    // The time between pictures, while each is drawn twice (or four times when drawn smaller, where a single drawing
    // may hide under the display's pace), says what one costs; nothing waits on the graphics card for it.
    // A look again later (at a lower level) takes fewer pictures, so it is over before it could be felt.
    const again = this.render < 1 || this.lite
    const enough = c.frames.length >= (again ? 18 : 40) || (c.frames.length >= 6 && now - c.at > 700)
    const k = this.render < 1 ? 4 : 2
    if (!enough) return k
    const f = c.frames.slice(3).sort((a, b) => a - b)
    const per = f[f.length >> 1] / k
    this.stats.cost = per
    const was = { render: this.render, lite: this.lite }
    const n = nextLevel(per, this.render, this.lite, c.first)
    this.setLite(n.lite)
    this.render = n.render
    this.stats.render = n.render
    this.cal = { at: now + n.again * 1000, frames: [], done: n.again === Infinity, first: n.pending }
    if (n.pending) return 1
    if (KEEP) try { localStorage.setItem(LEVEL_KEY("render", world().id), String(this.render)) } catch { /* only a convenience */ }
    if (was.render !== this.render || was.lite !== this.lite) this.w = 0
    return 1
  }

  private move(dt: number) {
    const snap = this.still
    const to = (a: number, b: number, rate: number) => (snap ? b : damp(a, b, rate, dt))
    const clockMs = this.clock().getTime()
    this.light = lightAt(new Date(clockMs))
    // The day's clouds: with the running clock they come and go over the hours; a moment that stands still (the light
    // switch, a picture) keeps the middle sky, which is the sky as it always was.
    const running = this.lastClock > 0 && clockMs - this.lastClock > dt * 500 && clockMs - this.lastClock < 60000
    const cover = running && !this.still ? cloudsAt(clockMs) : 0.5
    this.cloudiness = this.lastClock === 0 || this.still ? cover : damp(this.cloudiness, cover, 0.5, dt)
    this.lastClock = clockMs
    this.walk = to(this.walk, this.walkTo, 2.1)
    const g = this.growing
    // A longer, softer journey than plain easing: slow to leave, slow to arrive.
    this.lens = to(this.lens, g ? 1 : 0, g ? 1.15 : 0.8)
    this.focus = to(this.focus, this.lens, 2.4)
    // The same soft journey to the zen seat and back.
    this.sitLens = to(this.sitLens, this.seated ? 1 : 0, this.seated ? 1.15 : 0.8)
    this.sit = to(this.sit, this.sitLens, 2.4)
    this.laySeatWood()
    this.wind = to(this.wind, this.still ? 0 : g?.resting ? 0.22 : 1, 1.2)
    this.ease = [to(this.ease[0], this.pointer[0], 1.6), to(this.ease[1], this.pointer[1], 1.6)]
    let glow = false
    for (const d of this.days) {
      const next = to(d.glow, d.lit ? 1 : 0, 1.6)
      if (Math.abs(next - d.glow) > 0.0005) glow = true
      d.glow = next
    }
    if (glow) this.fillLamps()
    for (const s of this.stands) {
      const live = g?.id === s.id
      s.shown = live ? Math.max(g.growth(), 0.0001) : to(s.shown, s.growth, 1.4)
      s.scale = to(s.scale, s.size, 1)
      s.shimmer = to(s.shimmer, 0, 0.75)
    }
    if (this.pulse && this.time - this.pulse.start > 9) this.pulse = null
    this.camera()
    this.glide(dt)
    if (this.airDirty) this.fillAir()
  }

  private camera() {
    const aspect = this.w / this.h
    const z = dayZ(this.walk)
    const sway = this.still ? 0 : 1
    const bx = Math.sin(this.time * 0.11) * 0.16 * sway + this.ease[0] * 0.5, by = Math.sin(this.time * 0.083 + 1) * 0.07 * sway - this.ease[1] * 0.16
    // Standing above the path, a little to its right, looking along the days.
    const wide = smooth(1.2, 2.1, aspect)
    const ex = pathX(z + 8) * 0.55 + pathX(z - 4) * 0.45 - 0.35
    const wv = world().view
    const eye: V3 = [ex + bx, height(ex, z + wv.back) + wv.up + by, z + wv.back]
    const ax = pathX(z - 13) * 0.5 + ex * 0.5 - lerp(0.2, 1.5, wide) + (world().view.side ?? 0)
    const rest: Cam = { eye, at: [ax + bx * 0.3, height(ax, z - 13) + wv.look, z - 13], fov: lerp(0.84, 0.66, smooth(0.9, 1.9, aspect)) }
    // The seat is kept: when the session ends, the seedling becomes a planted tree (a new stand, perhaps elsewhere in
    // the day's row) or leaves the garden, and the eye rises from where it sat until it is back on the path.
    const s = this.growing ? this.stands.find((t) => t.id === this.growing!.id) : this.lastFocus
    if (s) this.lastFocus = s
    if (s && this.growing && this.yawFor !== s.id) {
      this.yaw = this.clearView(s.id)
      this.yawFor = s.id
    }
    if (s && this.focus > 0.0005) {
      const b = this.built.get(s.key)
      const tall = (b?.mesh.height ?? 5) * s.scale
      // The stem reaches its height faster than its scale suggests; this follows the visible top.
      const now = Math.max(0.05, tall * sized(grown(s.shown)) * smooth(-0.05, 0.62, grown(s.shown)) * 1.02)
      // Sitting on the ground in front of the seedling, as if in meditation: the eye just above the moss,
      // looking a little upward past the young tree into the valley, the crown against the sky.
      const tight = smooth(1.4, 0.8, aspect)
      const back = (1.35 + now * (1.15 + tight * 0.45)) * (world().focus?.back ?? 1)
      const yaw = this.yaw + bx * 0.04
      const dir: V3 = [-Math.sin(yaw), 0, -Math.cos(yaw)] // from the eye toward the tree and on into the distance
      let eye = add(s.at, [-dir[0] * back, 0, -dir[2] * back])
      // A world may want the seat beside its boardwalk, never on it: move closer to the tree until off the planks.
      const dk = world().deck
      if (dk && world().focus?.offDeck) {
        // On or right beside the planks: step sideways off them, to the side the tree stands on, keeping the distance to the tree.
        const px = pathX(eye[2])
        // (a seat right beside the walk would still look up at the planks: keep almost a metre clear of them)
        // Held on the tree's side of the walk, never set over to the far side: as the tree grows and the seat moves back,
        // it slides along the edge instead of jumping across the planks.
        const side = Math.sign(s.at[0] - px || 1), clear = dk.width / 2 + 0.95
        if ((eye[0] - px) * side < clear) {
          eye[0] = px + side * clear
          // and moves back along the walk as far as it had to come closer across it, so the tree keeps its size in the picture
          const dx = eye[0] - s.at[0], dz = eye[2] - s.at[2]
          eye[2] = s.at[2] + Math.sign(dz || 1) * Math.sqrt(Math.max(dz * dz, back * back - dx * dx))
          eye[0] = pathX(eye[2]) + side * clear
        }
      }
      // Seated on the boardwalk if the seat falls on it, so the eye looks over the planks rather than into them.
      const deck = world().deck, px = pathX(eye[2])
      const floor = deck && Math.abs(eye[0] - px) < deck.width / 2 + 0.3
        ? Math.max(height(eye[0], eye[2]), height(px - deck.width * 0.45, eye[2]), height(px, eye[2]), height(px + deck.width * 0.45, eye[2])) + deck.lift + 0.03
        : height(eye[0], eye[2])
      // A world on a slope may seat you level with the tree's foot, so the horizon does not tip with the hillside.
      const base = world().focus?.level ? Math.max(floor, s.at[1]) : floor
      eye[1] = base + 0.24 + (world().focus?.lift ?? 0) + now * 0.06 + by * 0.06
      // The seedling sits low in the picture, above the words; as it grows the gaze rises with its crown.
      const seed = Math.atan2(s.at[1] + Math.min(now, 0.4) * 0.5 - eye[1], back)
      // A world may lift or lower the horizon and set the seedling off the centre of the picture.
      const fc = world().focus
      const up = lerp(seed + 0.17, 0.2, smooth(0.05, 0.9, grown(s.shown))) + (fc?.pitch ?? 0)
      // The young tree stands in the middle of the picture in every world, also when the seat had to move aside
      // (a world's focus.side is no longer followed).
      const look = Math.atan2(-(s.at[0] - eye[0]), -(s.at[2] - eye[2])) + bx * 0.04, gaze: V3 = [-Math.sin(look), 0, -Math.cos(look)]
      const close: Cam = { eye, at: add(eye, [gaze[0] * 10, Math.tan(up) * 10, gaze[2] * 10]), fov: lerp(0.86, 0.98, tight) }
      const k = smooth(0, 1, this.focus)
      this.cam = { eye: lerp3(rest.eye, close.eye, k), at: lerp3(rest.at, close.at, k), fov: lerp(rest.fov, close.fov, k) }
    } else this.cam = rest
    this.seatCamera(bx, by)
    this.attendTo(aspect)
    const { view, right, up, fwd } = lookAt(this.cam.eye, this.cam.at)
    const ty = Math.tan(this.cam.fov / 2)
    this.view = { vp: multiply(perspective(this.cam.fov, aspect, NEAR, FAR), view), right, up, fwd, tan: [ty * aspect, ty] }
  }
  private lastFocus: Stand | undefined
  /**
   * A world's wood that belongs to its zen seat (World.seatProps), e.g. the lake's jetty widening at its end under the
   * seat. Laid only while one sits or travels there and back, so the world without the zen mode stays exactly as it was.
   * Seen from the path it would appear at once: instead it rises out of the lake during the first part of the journey
   * (and sinks again on the way back). Its logs are marked (kind -2) for the grain along them seen close (shaders.ts).
   */
  private laySeatWood() {
    const extra = world().seatProps, want = Boolean(extra) && Boolean(this.seat) && this.sit > 0.0005
    const down = want ? -0.8 * (1 - smooth(0.08, 0.7, this.sit)) : null
    if (down === this.seatWoodAt || (down !== null && this.seatWoodAt !== null && Math.abs(down - this.seatWoodAt) < 0.002)) return
    this.seatWoodAt = down
    const logs = [...this.propLogs], posts = [...this.propPosts]
    if (down !== null && extra) propInstances(extra(), logs, posts, down, -2)
    this.refill(this.pools.log, logs)
    this.refill(this.pools.post, posts)
  }

  /** On the zen seat, or on the way there: from the path (or a tree) to the seat, over the ground, with a little sway. */
  private seatCamera(bx: number, by: number) {
    if (!this.seat || this.sit < 0.0005) return
    const v = seatView(world(), this.seat)
    const yaw = (this.seat.yaw * Math.PI) / 180 + bx * 0.03
    const d: V3 = sub(v.at, v.eye), turn: V3 = [Math.sin(yaw) * Math.hypot(d[0], d[2]), d[1], -Math.cos(yaw) * Math.hypot(d[0], d[2])]
    const eye: V3 = [v.eye[0] + bx * 0.25, v.eye[1] + by * 0.12, v.eye[2]]
    const k = smooth(0, 1, this.sit)
    const at = lerp3(this.cam.at, add(eye, turn), k), e = lerp3(this.cam.eye, eye, k)
    // Never through a hill on the way: above the ground wherever the journey passes, rising a little in the middle.
    if (k < 1) e[1] = Math.max(e[1], height(e[0], e[2]) + 0.6 + Math.sin(k * Math.PI) * 0.8)
    this.cam = { eye: e, at, fov: lerp(this.cam.fov, v.fov, k) }
  }
  /** A tree just planted: the view turns gently toward it for a few seconds (celebrate). */
  private attend: { id: string; t0: number } | null = null
  /**
   * A tree just planted that stands near the edge of the picture: the gaze turns toward it, softly in over a second,
   * held while one reads the moment, softly back after nine seconds, so far that its crown stands a fifth of the width
   * from the middle. It grows in with the eye's rise from the seat, never all at once when the rise is done.
   */
  private attendTo(aspect: number) {
    const a = this.attend
    if (!a) return
    const s = this.stands.find((t) => t.id === a.id), age = this.time - a.t0, k = smooth(0, 1, this.focus)
    if (!s || age > 11.5) { this.attend = null; return }
    const wgt = this.still ? 0 : smooth(0, 1.2, age) * (1 - smooth(9, 11.5, age)) * (1 - k) * (1 - k)
    if (wgt <= 0) return
    const { eye, at } = this.cam
    const b = this.built.get(s.key), cy = (b?.mesh.crown.y ?? 2) * s.scale * sized(grown(Math.max(s.shown, 0.3)))
    const look = Math.atan2(at[0] - eye[0], -(at[2] - eye[2])), tree = Math.atan2(s.at[0] - eye[0], -(s.at[2] - eye[2]))
    const off = Math.atan2(Math.sin(tree - look), Math.cos(tree - look))
    const keep = Math.atan(Math.tan(this.cam.fov / 2) * aspect) * 0.4
    const turn = Math.abs(off) > keep ? (off - Math.sign(off) * keep) * wgt : 0
    if (turn === 0) return
    const dx = at[0] - eye[0], dz = at[2] - eye[2], c = Math.cos(turn), sn = Math.sin(turn)
    this.cam = { ...this.cam, at: [eye[0] + dx * c - dz * sn, at[1] + (s.at[1] + cy - at[1]) * 0.15 * wgt, eye[2] + dx * sn + dz * c] }
  }
  private haze: V3 = [0.5, 0.5, 0.5]

  /** Draws a list of objects in exactly this order into a target. */
  private paint(list: Object3D[], target: WebGLRenderTarget | null) {
    this.stage.children = list
    this.renderer.setRenderTarget(target)
    this.renderer.render(this.stage, this.eyeless)
  }

  private draw() {
    const t = this.t!, v = this.view!, L = this.light, r = this.renderer
    const { eye } = this.cam
    const focused = smooth(0, 1, this.focus)

    // Sun's view, fitted around what you are looking at.
    // On the zen seat: around the ground some way ahead of the eye, as far as the near view reaches.
    const sat = this.seat ? smooth(0, 1, this.sit) : 0
    const seatAt = sat > 0 ? this.cam.eye : null
    const ahead = seatAt ? this.patchCentre(7) : null
    const reach = lerp(lerp(17, 8, focused), 14, sat)
    const centre = sat > 0.5 && ahead ? onGround(ahead[0], ahead[1]) : focused > 0.5 && this.lastFocus ? lerp3(this.lastFocus.at, add(this.lastFocus.at, [0, 2, -1]), 0.5) : onGround(pathX(dayZ(this.walk) - 6), dayZ(this.walk) - 6.5)
    const texel = (reach * 2) / this.shadow.width
    const sunView = lookAt(add(centre, mul(L.dir, 40)), centre)
    // Snap to whole texels so shadows do not crawl while the camera drifts.
    const sx = Math.round(dot(centre, sunView.right) / texel) * texel - dot(centre, sunView.right), sy = Math.round(dot(centre, sunView.up) / texel) * texel - dot(centre, sunView.up)
    const c2 = add(centre, add(mul(sunView.right, sx), mul(sunView.up, sy)))
    const sm = multiply(ortho(reach, reach, 2, 85), lookAt(add(c2, mul(L.dir, 40)), c2).view)

    // Lamps near the eye light what is around them.
    const lit = this.days.filter((d) => d.glow > 0.01).map((d) => ({ d, far: Math.hypot(d.at[0] - eye[0], d.at[2] - (eye[2] - 8)) })).sort((a, b) => a.far - b.far).slice(0, 14)
    const G = this.g, V = G.v
    G.VP.fromArray(v.vp)
    G.SM.fromArray(sm)
    V[0].set(eye[0], eye[1], eye[2], this.time)
    V[1].set(L.dir[0], L.dir[1], L.dir[2], L.night)
    // more cloud than the middle sky: the sun a little weaker; nothing ever gets brighter than the moods were made
    const sunK = 1 - 0.35 * Math.max(0, this.cloudiness - 0.5)
    V[2].set(L.sun[0] * sunK, L.sun[1] * sunK, L.sun[2] * sunK, this.wind)
    const bed = this.lastFocus
    // No bed is drawn around the growing tree any more: where the worlds would draw one lies far outside the land.
    V[3].set(L.ambTop[0], L.ambTop[1], L.ambTop[2], 1e5)
    V[4].set(L.ambLow[0], L.ambLow[1], L.ambLow[2], 1e5)
    const fog = lerp3(L.low, L.mid, 0.5)
    this.haze = fog
    V[5].set(fog[0], fog[1], fog[2], 0.0125 * L.haze)
    const fs = lerp3(L.low, norm(L.sun), 0.35)
    // Seated: how far around the young tree the grass lies lower; it spreads as the time runs.
    // On the zen seat the grass lies low around where you sit, and the near grass stays short so the view stays open.
    const seatReach = seatAt && sat > 0.05 ? 1.6 * sat : bed ? lerp(0, 1.0 + 0.9 * bed.shown, focused) : 0
    V[6].set(fs[0], fs[1], fs[2], seatReach)
    V[9].set(seatAt && sat > 0.05 ? seatAt[0] : bed?.at[0] ?? 0, seatAt && sat > 0.05 ? seatAt[2] : bed?.at[2] ?? 0, seatReach, seatAt && sat > 0.05 ? 1 : 0)
    if (this.pulse) V[7].set(this.pulse.at[0], this.pulse.at[1], this.pulse.at[2], this.time - this.pulse.start)
    else V[7].set(0, 0, 0, -1)
    const extra = this.seedLight()
    V[8].set(Math.min(16, lit.length + (extra ? 1 : 0)), 1 / this.shadow.width, this.w, this.h)
    lit.forEach(({ d }, i) => G.lamp[i].set(d.at[0], d.at[1] + (world().sign ?? LANTERN).light, d.at[2], d.glow * lerp(0.12, 0.8, L.night) * (0.94 + 0.06 * Math.sin(this.time * 2.1 + d.day * 5))))
    if (extra) G.lamp[lit.length].set(extra[0], extra[1], extra[2], extra[3])

    // Which trees, and how many of their leaves, matter from here.
    const list: { s: Stand; b: Built; d: number; n: number; thin: number }[] = []
    const everyone = [...this.stands, ...this.wild, ...this.ghosts].map((s) => {
      const at: V3 = s.at // the wood's trees were moved to their stretch in glide()
      const rel = sub(at, eye)
      return { s, at, d: Math.hypot(rel[0], rel[2]), ahead: dot(rel, v.fwd), side: Math.abs(dot(rel, v.right)) }
    }).filter((x) => x.s.shown > 0.0002 && x.ahead > -5 && x.d < (x.s.wild ? 82 : 120) && x.side < Math.max(4, x.ahead) * v.tan[0] + 6).sort((a, b) => a.d - b.d)
    for (const x of everyone) {
      const b = this.tree(x.s)
      if (!b) continue
      const px = (this.h / 2 / v.tan[1]) / Math.max(2, x.d)
      const keep = clamp((px / 62) * (x.s.wild ? 0.75 : 1.05), 0.13, 1)
      list.push({ s: x.s, b, d: x.d, n: x.s.shown > 0.992 ? Math.ceil(b.mesh.grownLeaves * keep) : b.mesh.leafCount, thin: x.s.shown <= 0.992 ? 1 : Math.pow(1 / keep, 0.42) })
    }

    // 1. shadows
    const casts = list.filter((x) => Math.hypot(x.s.at[0] - centre[0], x.s.at[2] - centre[2]) < reach * 1.9)
    const sunCam = lookAt(add(centre, mul(L.dir, 40)), centre)
    r.setRenderTarget(this.shadow)
    r.clear(false, true, false)
    this.paint([...this.trees(casts, sunCam.right, sunCam.up, true), this.m.lampShadow, this.m.stoneShadow, this.m.plankShadow, this.m.logShadow, this.m.postShadow], this.shadow)

    // 2. the place
    r.setRenderTarget(t.scene)
    r.setClearColor(this.clearColour.setRGB(fog[0], fog[1], fog[2]), 1)
    r.clear(true, true, false)
    const flower = this.un(this.m.flower), front = this.patchCentre(6.5)
    flower.uRight.value = v.right
    flower.uUp.value = v.up
    flower.uPatch.value = [front[0], front[1], 30, 1]
    const near = this.patchCentre(lerp(6, 1.6, focused)), far = this.patchCentre(lerp(17, 10, focused))
    // Fixed sizes: the blades stay where they grow while the patches follow the eye.
    this.un(this.m.grassNear).uPatch.value = [near[0], near[1], 19, lerp(1, 0.82, focused)]
    this.un(this.m.grassFar).uPatch.value = [far[0], far[1], 52, lerp(1.6, 1.25, focused)]
    const seat = this.patchCentre(1.6)
    this.un(this.m.grassFocus).uPatch.value = [seat[0], seat[1], 8, 0.82 * smooth(0.55, 1, focused)]
    this.un(this.m.ground).uCentre.value = [Math.round(eye[0] / 2) * 2, Math.round((eye[2] - world().view.back) / 2) * 2]
    const sky = this.un(this.m.sky)
    sky.uRight.value = v.right
    sky.uUp.value = v.up
    sky.uFwd.value = v.fwd
    sky.uTan.value = v.tan
    sky.uTop.value = L.top
    sky.uMid.value = L.mid
    sky.uLow.value = L.low
    sky.uCloud.value = L.cloud
    sky.uSunDir.value = L.sunDir
    sky.uMoonDir.value = L.moonDir
    sky.uCover.value = this.cloudiness
    if (this.m.water) {
      const water = this.un(this.m.water)
      water.uCentre.value = this.un(this.m.ground).uCentre.value
      for (const k of ["uTop", "uMid", "uLow", "uCloud", "uSunDir", "uMoonDir", "uCover"]) water[k].value = sky[k].value
      ;(water.uWater.value as number[])[2] = lit.length // the day's lights, not the seed's
      water.uPrev.value = t.chain[0].texture // still the last picture: it is drawn anew only after this pass
      water.uPrevDepth.value = t.depth?.texture ?? null
      if (this.m.surf) { // the band takes this picture's values, not the last one's (a still picture has no last one)
        const surf = this.un(this.m.surf)
        for (const k of Object.keys(water)) if (k !== "uBand") surf[k].value = water[k].value
        ;(surf.uBand.value as number[])[1] = Math.round(eye[2] / 0.5) * 0.5 // the band travels with you in whole steps of its grid
      }
    }
    // A world with an expensive horizon draws its sky on its own first, smaller, and lays it in behind.
    // While the camera travels (walking through the days, the flight into focus) the sky is drawn every picture at its
    // own size; standing still (only the slight sway) a full-size sky is drawn every skyEvery pictures and kept between.
    const every = world().skyEvery ?? 0
    const travelling = Math.abs(this.walk - this.walkTo) > 0.004 || Math.abs(this.focus - this.lens) > 0.004 || (this.focus > 0.004 && this.focus < 0.996)
      || Math.abs(this.sit - this.sitLens) > 0.004 || (this.sit > 0.004 && this.sit < 0.996)
    const still = !!t.skyFull && every > 0 && !travelling
    // Standing, the full-size sky is drawn one band of rows per picture, so no single picture carries all of it.
    if (still && t.skyFull) {
      const f = t.skyFull, n = this.still ? 1 : every, k = this.skyAge % n // a still picture gets it whole
      if (world().skyColumns) {
        const cols = Math.ceil(f.width / n)
        f.scissor.set(k * cols, 0, cols, f.height)
      } else {
        const rows = Math.ceil(f.height / n)
        f.scissor.set(0, k * rows, f.width, rows)
      }
      f.scissorTest = true
      this.paint([this.m.sky], f)
      f.scissorTest = false
      this.skyAge++
      if (this.skyAge >= n) this.skyReady = true
    } else {
      this.skyAge = 0
      this.skyReady = false
    }
    const target = still && this.skyReady ? t.skyFull : t.sky
    if (target) {
      if (target === t.sky) this.paint([this.m.sky], target) // while travelling, or until the full sky is complete
      this.skyTex.value = target.texture
      this.un(this.m.skyCopy).uTex.value = target.texture
      this.un(this.m.skyCopy).uIn.value = [1 / target.width, 1 / target.height]
    }
    this.paint([
      ...this.trees(list, v.right, v.up, false), this.m.flower, this.m.lamp, this.m.stone, this.m.plank, this.m.log, this.m.post, this.m.grassNear, this.m.grassFar, ...(focused > 0.56 ? [this.m.grassFocus] : []), this.m.ground, ...(this.m.water ? [this.m.water] : []), ...(this.m.surf ? [this.m.surf] : []),
      ...this.birds(), t.sky || t.skyFull ? this.m.skyCopy : this.m.sky, this.air(),
    ], t.scene)

    // 3. soften, glow, grade (the scene target resolves its samples and depth when it is done)
    const pass = (i: number, from: WebGLRenderTarget, to: WebGLRenderTarget, cut = 0) => {
      const o = this.m[`blur${i}`], q = this.un(o)
      q.uTex.value = from.texture
      q.uStep.value = [1 / from.width, 1 / from.height]
      q.uCut.value = cut
      this.paint([o], to)
    }
    pass(0, t.scene, t.chain[0])
    // Keep this picture's depth for the water's mirror images in the next one.
    if (t.depth) {
      const dc = this.un(this.m.depthCopy)
      dc.uDepth.value = t.scene.depthTexture
      this.paint([this.m.depthCopy], t.depth)
    }
    pass(1, t.chain[0], t.chain[1], lerp(1.15, 0.5, L.night))
    pass(2, t.chain[1], t.chain[2])
    pass(3, t.chain[2], t.spare[0])
    pass(4, t.spare[0], t.chain[2])
    pass(5, t.chain[2], t.chain[3])
    pass(6, t.chain[3], t.chain[4])
    pass(7, t.chain[4], t.spare[1])
    // Shafts of light, only while the sun is in or near the picture.
    const sunAt = this.project(add(eye, mul(L.sunDir, 100)))
    const on = sunAt ? smooth(-0.04, 0.05, L.sunDir[1]) * lerp(0.42, 0.26, this.focus) * (world().rays ?? 1) : 0
    const rays = this.un(this.m.rays)
    rays.uTex.value = t.chain[0].texture
    rays.uDepth.value = t.scene.depthTexture
    rays.uAt.value = [(sunAt?.x ?? 0) / this.canvas.clientWidth, 1 - (sunAt?.y ?? 0) / this.canvas.clientHeight, this.raysOn ? on : 0]
    this.paint([this.m.rays], t.rays)

    const grade = this.un(this.m.grade)
    grade.uScene.value = t.scene.texture
    grade.uSoft.value = t.chain[0].texture
    grade.uBloom.value = t.chain[2].texture
    grade.uBloom2.value = t.spare[1].texture
    grade.uRays.value = t.rays.texture
    grade.uDepth.value = t.scene.depthTexture
    const focusAt = this.lastFocus ? Math.max(0.6, Math.hypot(...sub(this.lastFocus.at, eye))) : 10
    grade.uLens.value = [focusAt, focused, NEAR, FAR]
    grade.uMood.value = [1, this.time, focused, L.night]
    grade.uPx.value = [1 / this.h * (this.h / this.w), 1 / this.h]
    if (t.out) {
      this.paint([this.m.grade], t.out)
      const up = this.un(this.m.up)
      up.uTex.value = t.out.texture
      up.uIn.value = [1 / t.out.width, 1 / t.out.height]
      up.uOut.value = [1 / this.ow, 1 / this.oh]
      this.paint([this.m.up], null)
    } else this.paint([this.m.grade], null)
    this.stats.draws = r.info.render.calls
  }

  /** A point on the ground ahead of the eye, for the patches of grass that travel with it. */
  private patchCentre(ahead: number): [number, number] {
    const f = this.view!.fwd, l = Math.hypot(f[0], f[2]) || 1
    return [this.cam.eye[0] + (f[0] / l) * ahead, this.cam.eye[2] + (f[2] / l) * ahead]
  }
  /** The old wood around the grove repeats as you walk, so the valley has no end. */
  private wildSpot(s: Stand, zEye: number): V3 {
    const span = WILD_SPAN, base = this.wildBase.get(s.id) ?? (this.wildBase.set(s.id, [...s.at]), s.at)
    let z = base[2]
    while (z > zEye + 6) z -= span
    while (z < zEye + 6 - span) z += span
    return onGround(pathX(z) + base[0], z)
  }
  private wildBase = new Map<string, V3>()

  /**
   * How visible each tree is, gliding over about half a second whatever decides it (the lens coming near, the end of
   * a seat, the far end of the wood where it moves on, a tree arriving), so nothing pops in or out. A still picture
   * takes the values at once.
   */
  private glide(dt: number) {
    const k = this.still ? 1 : 1 - Math.exp(-6 * dt), zEye = this.cam.eye[2]
    for (const s of this.stands) this.glideOne(s, this.near(s), k)
    for (const s of this.wild) {
      const at = this.wildSpot(s, zEye)
      // Moved on to the other end of its stretch: it arrives unseen and fades in there, and where it stood in front,
      // far off in the haze, a copy of it fades out.
      if (s.fade >= 0 && Math.abs(at[2] - s.at[2]) > 40) {
        if (zEye - s.at[2] > 0 && !this.still) this.ghosts.push({ ...s, id: `${s.id}~${this.time}`, at: s.at })
        s.seen = 0
      }
      s.at = at
      this.glideOne(s, this.near(s), k)
    }
    this.ghosts = this.ghosts.filter((g) => {
      g.seen -= g.seen * k
      if (g.seen > 0.02) return true
      const m = this.mats.get(g.id)
      if (m) for (const o of [m.bark, m.leaf, m.barkShadow, m.leafShadow]) (o.material as RawShaderMaterial).dispose()
      this.mats.delete(g.id)
      return false
    })
  }
  /** Trees of the wood fading out where they stood before they moved on (glide). */
  private ghosts: Stand[] = []
  private glideOne(s: Stand, to: number, k: number) {
    s.fade = s.fade < 0 ? to : s.fade + (to - s.fade) * k
    if (this.built.has(s.key) || this.still) s.seen = s.seen + (1 - s.seen) * k // a still picture builds every tree in its first frame
  }

  /** A tree that stands right at the lens would hide the day behind it, so it dissolves as you pass. */
  private near(s: Stand): number {
    if (this.growing?.id === s.id || (this.focus > 0.02 && s.id === this.lastFocus?.id)) return 1
    const d = Math.hypot(s.at[0] - this.cam.eye[0], s.at[2] - this.cam.eye[2])
    const walking = lerp(smooth(5.2, 8.2, d), smooth(1.2, 2.6, d), smooth(0, 1, this.focus))
    // On the zen seat the view is the place itself: the trees of the days step out of its near part, so none
    // grows up through the picture in front of the water or the peaks (the old wood stays as it stands). Measured from
    // the seat itself, not the swaying eye, with a narrow edge: a tree is all there or gone, never half seen.
    if (this.sit < 0.002 || !this.seat) return walking
    const e = seatView(world(), this.seat).eye, ds = Math.hypot(s.at[0] - e[0], s.at[2] - e[2])
    // The old wood stays, unless the seat asks it to step back so far (ZenSeat.clear), e.g. for an open view.
    const r = s.wild ? this.seat.clear ?? 0 : 12
    return r ? Math.min(walking, lerp(1, smooth(r - 0.4, r + 0.4, ds), smooth(0.3, 1, this.sit))) : walking
  }

  /** All bark first, then all leaves, as the old renderer drew them. */
  private trees(list: { s: Stand; b: Built; n: number; thin: number }[], right: V3, up: V3, shadow: boolean): Mesh[] {
    const barks: Mesh[] = [], leaves: Mesh[] = []
    for (const { s, b, n, thin } of list) {
      const k = LOOKS[s.species], m = this.standMats(s, b)
      m.n = n
      const place = [...s.at, s.turn], tree = [grown(s.shown), s.scale, s.turn * 3, s.shimmer]
      const bark = shadow ? m.barkShadow : m.bark, leaf = shadow ? m.leafShadow : m.leaf
      const bu = this.un(bark), lu = this.un(leaf)
      bu.uPlace.value = place
      bu.uTree.value = tree
      lu.uPlace.value = place
      lu.uTree.value = tree
      lu.uRight.value = right
      lu.uUp.value = up
      lu.uLeaf.value = [CELL[s.species], CELL.seedling, thin, 0]
      const sc = s.scale * sized(grown(s.shown))
      lu.uCrown.value = [s.at[0], s.at[1] + b.mesh.crown.y * sc, s.at[2], Math.max(0.3, b.mesh.crown.r * sc)]
      if (!shadow) {
        const fade = Math.max(0, s.fade) * s.seen
        bu.uBarkA.value = k.barkA
        bu.uBarkB.value = k.barkB
        bu.uPaper.value = k.paper
        bu.uFade.value = fade
        const hue = s.wild ? 0 : (rng(s.seed + 1)() - 0.5) * 0.26
        // A world may let each tree of its wood keep a shade of its own (wildVary), lighter or darker, yellower or bluer.
        const vary = s.wild ? world().wildVary ?? 0 : 0, q = vary ? rng(parseInt(s.id.slice(4)) * 977 + 5) : null
        const vf = q ? [1 + (q() - 0.5) * vary, (q() - 0.5) * vary] : [1, 0]
        const tint = (c: V3): V3 => (s.wild ? lerp3([c[0] * vf[0] * (1 + vf[1]), c[1] * vf[0], c[2] * vf[0] * (1 - vf[1])], [0.07, 0.15, 0.06], 0.3) : [c[0] * (1 + hue), c[1] * (1 - hue * 0.35), c[2] * (1 - hue * 0.5)])
        // In focus the other trees step back into the haze, so the young tree stands clear against them.
        const quiet = this.focus > 0.01 && s.id !== this.lastFocus?.id ? 0.38 * smooth(0, 1, this.focus) : 0
        const tinted = (c: V3): V3 => lerp3(tint(c), this.haze, quiet)
        lu.uA.value = tinted(k.deep)
        lu.uB.value = tinted(k.body)
        lu.uC.value = tinted(k.accent)
        lu.uHeart.value = k.heart
        lu.uFade.value = fade
      }
      barks.push(bark)
      leaves.push(leaf)
    }
    return [...barks, ...leaves]
  }

  /** A seed in the ground has a little light of its own, until it has leaves to show instead. */
  private seedLight(): number[] | null {
    const s = this.growing && this.lastFocus
    if (!s) return null
    const last = smooth(0.84, 1, s.shown) * (s.shown < 1 ? 1 : 0.35)
    const k = (1 - smooth(0.02, 0.3, s.shown)) * 0.16 + last * 0.3 * lerp(0.5, 1, this.light.night)
    return k > 0.004 ? [s.at[0] + 0.1, s.at[1] + 0.12 + last * 1.4, s.at[2] + 0.25, k * this.focus] : null
  }

  private air(): Mesh {
    const v = this.view!, night = this.light.night
    const out = [...this.airFixed]
    for (const d of this.days) {
      if (d.glow < 0.02) continue
      const flick = 0.93 + 0.07 * Math.sin(this.time * 2.1 + d.day * 5)
      out.push(d.at[0], d.at[1] + (world().sign ?? LANTERN).light, d.at[2], lerp(0.5, 1.2, night), 1, 0.55, 0.2, d.glow * flick * lerp(0.22, 0.5, night), 0, 0, 0, 0)
    }
    const s = this.growing && this.lastFocus
    if (s) {
      const k = (1 - smooth(0.0, 0.2, s.shown)) * this.focus
      if (k > 0.01) out.push(s.at[0], s.at[1] + 0.07, s.at[2], 0.3, 1, 0.8, 0.4, k * (0.8 + 0.2 * Math.sin(this.time * 1.7)), 0, 0, 0, 0)
    }
    this.refill(this.pools.air, out)
    const q = this.un(this.m.air)
    q.uRight.value = v.right
    q.uUp.value = v.up
    const c = this.patchCentre(lerp(9, 4, this.focus))
    q.uBox.value = [c[0], 0, c[1]]
    return this.m.air
  }

  private birds(): Mesh[] {
    if (this.still || this.light.night > 0.75) return []
    const period = 46
    const turn = Math.floor(this.time / period), k = (this.time % period) / 24
    if (k > 1) return []
    const r = rng(turn + 3)
    const dir = r.sign(), n = 1 + Math.floor(r() * 3.2), high = r.range(8, 12), deep = r.range(24, 38)
    const out: Mesh[] = []
    for (let i = 0; i < n; i++) {
      const x = this.cam.eye[0] + dir * (k * 2 - 1) * deep * 1.15 - dir * i * 1.5 + Math.sin(k * 7 + i) * 0.4
      const z = this.cam.eye[2] - deep + Math.sin(k * 3.1 + turn) * 5 - i * 0.9
      const y = this.cam.eye[1] + high * 0.55 + Math.sin(k * 5 + i * 0.7) * 0.7 + (i % 2) * 0.5
      const glide = smooth(0.1, 0.5, Math.sin(this.time * 0.55 + i * 1.3))
      const b = this.birdMeshes[i], q = this.un(b)
      q.uBird.value = [x, y, z, 0.5]
      q.uWay.value = [dir, Math.cos(k * 3.1 + turn) * 0.25, Math.sin(this.time * 8.4 + i * 2) * glide + 0.14 * (1 - glide), 0]
      out.push(b)
    }
    return out
  }
}

/**
 * How cloudy the sky is at a time, 0..1: a smooth path through the day, the same for everyone on the same date.
 * Value noise over three-hour steps, eased between them, so a change takes the better part of an hour; shaped so that
 * some stretches are nearly clear and some dense.
 */
export function cloudsAt(ms: number): number {
  const STEP = 3 * 3600000
  const k = Math.floor(ms / STEP), f = (ms - k * STEP) / STEP
  const at = (i: number) => rng(((i * 2654435761) >>> 0) ^ 0x5c10d)()
  const e = f * f * (3 - 2 * f)
  return smooth(0.12, 0.88, at(k) * (1 - e) + at(k + 1) * e)
}

/**
 * The fireflies that rise from a tree when it is done: 12 to 20, half from the crown and half from the foot. Each is one
 * particle of the air (12 numbers: place, size, colour, mode 5, a random, its life of 3 to 5 s, its start), so they cost
 * no draw of their own. Their own seed, so the same tree always sends up the same.
 */
export function fireflies(foot: V3, crownY: number, crownR: number, t0: number, seed: number): number[][] {
  const r = rng((seed ^ 0x6f1e) >>> 0)
  const n = 12 + Math.floor(r() * 9)
  const out: number[][] = []
  for (let i = 0; i < n; i++) {
    const high = i % 2 === 0, a = r() * Math.PI * 2, d = r()
    const o: V3 = high
      ? [foot[0] + Math.cos(a) * crownR * 0.8 * d, foot[1] + crownY + (r() - 0.5) * crownR * 0.6, foot[2] + Math.sin(a) * crownR * 0.8 * d]
      : [foot[0] + Math.cos(a) * 0.5 * d, foot[1] + 0.1 + r() * 0.2, foot[2] + Math.sin(a) * 0.5 * d]
    out.push([...o, 0.085, 1, 1, 1, 1, 5, r(), 3 + r() * 2, t0 + r() * 0.8])
  }
  return out
}

export { DAY }
