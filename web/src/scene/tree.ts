// Procedural trees. Branches grow toward points scattered in a crown (space colonisation),
// so every tree is different, looks grown rather than drawn, and carries a natural birth
// order: each ring and leaf knows at which point of the session it appears.
import type { Species } from "../grove.ts"
import { add, clamp, cross, dot, len, lerp, lerp3, mul, norm, rng, sub, type Rng, type V3 } from "./math.ts"

export type TreeMesh = {
  height: number
  /** Crown centre and radius, for petals, picking and labels. */
  crown: { y: number; r: number }
  bark: Float32Array // BARK_STRIDE floats per vertex
  index: Uint16Array
  leaves: Float32Array // LEAF_STRIDE floats per card, in random order so a prefix is a thinner tree
  leafCount: number
  grownLeaves: number
  /** Cards a growing tree casts into the shadow map: everything but the leaves along its twigs. */
  shadowLeaves: number
}
/** centre 3, previous centre 3, outward 3, radius, birth, previous birth, along */
export const BARK_STRIDE = 13
/** position 3, birth, normal 3, size, tone, turn, shade, death, hang */
export const LEAF_STRIDE = 13

type Lobe = { c: V3; r: V3 }
type Shape = {
  height: [number, number]
  trunk: number // share of the height before the crown opens
  lean: number
  lobes: (h: number, r: Rng) => Lobe[]
  attractors: number
  step: number
  rise: number // upward pull while growing
  thick: number
  perTip: number
  card: number
  spread: number
  hang?: number
  clump?: boolean // the card is a painted clump of leaves (atlas.ts), kept upright so its light stays on top
}

const ring = (n: number, r: Rng, f: (a: number, i: number) => Lobe): Lobe[] => {
  const turn = r() * 6.28
  return Array.from({ length: n }, (_, i) => f(turn + (i / n) * 6.283 + r.range(-0.25, 0.25), i))
}

const SHAPES: Record<Exclude<Species, "Sicheltanne" | "Bambus">, Shape> = {
  // Trauerkirsche: a dome whose twigs hang down in long veils of pale blossom.
  Kirsche: {
    height: [3.8, 4.5], trunk: 0.32, lean: 0.65, attractors: 190, step: 0.2, rise: 0.06, thick: 0.042, perTip: 3, card: 0.7, spread: 0.26, hang: 0.38, clump: true,
    lobes: (h, r) => [
      { c: [0, h * 0.86, 0], r: [h * 0.3, h * 0.14, h * 0.3] },
      ...ring(5, r, (a) => {
        const d = h * r.range(0.26, 0.34), s = h * r.range(0.13, 0.17)
        return { c: [Math.cos(a) * d, h * r.range(0.7, 0.8), Math.sin(a) * d], r: [s * 1.2, s * 0.7, s * 1.2] }
      }),
    ],
  },
  // Fächerahorn: low and wide, the crown in flat tiers of fine red leaves.
  Ahorn: {
    height: [3.6, 4.4], trunk: 0.14, lean: 0.6, attractors: 300, step: 0.18, rise: 0.02, thick: 0.04, perTip: 4, card: 0.95, spread: 0.32, clump: true,
    lobes: (h, r) => [
      { c: [r.range(-0.2, 0.2), h * 0.8, r.range(-0.2, 0.2)], r: [h * 0.26, h * 0.13, h * 0.26] },
      ...[0, 1, 2].flatMap((tier) =>
        ring(3, r, (a) => {
          const d = h * (0.4 - tier * 0.09) * r.range(0.8, 1.1), s = h * (0.21 - tier * 0.03)
          return { c: [Math.cos(a) * d, h * (0.46 + tier * 0.17), Math.sin(a) * d], r: [s * 1.2, s * 0.6, s * 1.2] }
        }),
      ),
    ],
  },
  // Ginkgo: tall and loose, a narrow cone of golden fans.
  Ginkgo: {
    height: [6.2, 7.4], trunk: 0.28, lean: 0.15, attractors: 220, step: 0.24, rise: 0.3, thick: 0.03, perTip: 3, card: 0.9, spread: 0.34, clump: true,
    lobes: (h, r) =>
      [0, 1, 2, 3].map((i) => {
        const s = h * (0.2 - i * 0.035)
        return { c: [r.range(-0.15, 0.15), h * (0.42 + i * 0.14), r.range(-0.15, 0.15)], r: [s, s * 0.75, s] }
      }),
  },
  // Kiefer: a leaning, bent stem; the needles held in flat, layered clouds, as a gardener prunes them.
  Kiefer: {
    height: [4.4, 5.4], trunk: 0.38, lean: 1.1, attractors: 300, step: 0.2, rise: -0.02, thick: 0.05, perTip: 3, card: 0.9, spread: 0.22, clump: true,
    lobes: (h, r) => [
      { c: [r.range(-0.3, 0.3), h * 0.94, r.range(-0.3, 0.3)], r: [h * 0.14, h * 0.045, h * 0.14] },
      ...ring(6, r, (a, i) => {
        const d = h * r.range(0.22, 0.4) * (1 - i * 0.06), s = h * r.range(0.1, 0.14)
        return { c: [Math.cos(a) * d, h * (0.42 + i * 0.085), Math.sin(a) * d], r: [s * 1.2, s * 0.3, s * 1.2] }
      }),
    ],
  },
  // Only wild, in the forest: a tall Scots pine. A long, strong stem, the crown up at the top in several full,
  // rounded clouds of needles, one above the other and a little to the sides.
  Waldkiefer: {
    height: [13, 16.5], trunk: 0.62, lean: 0.35, attractors: 170, step: 0.3, rise: 0.05, thick: 0.026, perTip: 2, card: 1.45, spread: 0.36, clump: true,
    lobes: (h, r) => [
      { c: [r.range(-0.3, 0.3), h * 0.92, r.range(-0.3, 0.3)], r: [h * 0.12, h * 0.08, h * 0.12] },
      ...ring(6, r, (a, i) => {
        const d = h * r.range(0.07, 0.15) * (1 - i * 0.05), s = h * r.range(0.075, 0.105)
        return { c: [Math.cos(a) * d, h * (0.68 + i * 0.04), Math.sin(a) * d], r: [s * 1.15, s * 0.78, s * 1.15] }
      }),
    ],
  },
  // Only wild, in the forest: a slender birch, a narrow airy crown of small leaves on twigs that droop a little.
  Birke: {
    height: [9.5, 12], trunk: 0.38, lean: 0.4, attractors: 170, step: 0.22, rise: 0.12, thick: 0.02, perTip: 2, card: 0.62, spread: 0.24, hang: 0.06, clump: true,
    lobes: (h, r) => [
      { c: [0, h * 0.74, 0], r: [h * 0.15, h * 0.24, h * 0.15] },
      ...ring(3, r, (a) => {
        const d = h * r.range(0.08, 0.12), s = h * r.range(0.08, 0.11)
        return { c: [Math.cos(a) * d, h * r.range(0.56, 0.72), Math.sin(a) * d], r: [s, s * 1.2, s] }
      }),
    ],
  },
}

type Node ={ p: V3; parent: number; kids: number[]; path: number; r: number; birth: number }
type Leaf = { p: V3; birth: number; n: V3; size: number; tone: number; turn: number; shade: number; death: number; hang: number }

export function buildTree(species: Species, seed: number): TreeMesh {
  const r = rng(seed)
  const nodes: Node[] = [{ p: [0, -0.12, 0], parent: -1, kids: [], path: 0, r: 0, birth: 0 }]
  const push = (p: V3, parent: number) => {
    nodes.push({ p, parent, kids: [], path: nodes[parent].path + len(sub(p, nodes[parent].p)), r: 0, birth: 0 })
    nodes[parent].kids.push(nodes.length - 1)
    return nodes.length - 1
  }
  const leaves: Leaf[] = []
  const twigs: Leaf[] = []
  let height: number
  let thick: number
  let lobes: Lobe[] = []

  if (species === "Sicheltanne") {
    height = r.range(6.2, 7.8)
    thick = 0.026
    const top = spire(r, height, nodes, push)
    void top
  } else if (species === "Bambus") {
    height = r.range(6, 7.5)
    thick = 0.016
    bamboo(r, height, nodes, push)
  } else {
    const s = SHAPES[species]
    height = r.range(...s.height)
    thick = s.thick
    lobes = s.lobes(height, r)
    colonise(s, r, height, lobes, nodes, push)
  }

  // Thickness follows what a branch carries; births follow the distance from the root.
  // Births go by rank of the distance from the root, not by the distance itself: most twigs are far out,
  // so by distance they would all come at once at the end. By rank the tree gains about as much every moment.
  const maxPath = Math.max(...nodes.map((n) => n.path))
  const rank = new Map(nodes.map((n, i) => [n, i] as const).sort((x, y) => x[0].path - y[0].path).map(([n], i) => [n, i / Math.max(1, nodes.length - 1)]))
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i]
    n.r = n.kids.length ? Math.pow(n.kids.reduce((sum, k) => sum + Math.pow(nodes[k].r, 2.25), 0), 1 / 2.25) : 0.011
    n.birth = 0.07 + 0.8 * Math.pow(0.5 * n.path / maxPath + 0.5 * rank.get(n)!, 1.35)
  }
  const scale = (thick * height) / nodes[0].r
  for (const n of nodes) {
    const flare = 1 + 0.75 * Math.exp(-Math.max(0, n.p[1]) * 3.2)
    n.r = Math.max(0.009, n.r * lerp(1, scale, clamp(n.r / nodes[0].r + 0.25))) * (n.path < height * 0.3 && species !== "Bambus" ? flare : 1)
  }

  if (species === "Sicheltanne") spireLeaves(r, height, nodes, leaves)
  else if (species === "Bambus") {
    bambooLeaves(r, height, nodes, leaves)
    youngLeaves({ spread: 0.3, card: 0.5 } as Shape, r, height, nodes, leaves)
  } else {
    crownLeaves(SHAPES[species], r, height, lobes, nodes, leaves)
    youngLeaves(SHAPES[species], r, height, nodes, leaves)
    twigLeaves(SHAPES[species], r, height, nodes, twigs)
  }
  seedlingLeaves(r, nodes, leaves)

  // Shuffled, so drawing the first k cards is a lighter version of the same tree.
  for (let i = leaves.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[leaves[i], leaves[j]] = [leaves[j], leaves[i]]
  }
  // Leaves that only belong to a young tree go last, so a grown one never pays for them.
  leaves.sort((a, b) => Number(a.death < 1) - Number(b.death < 1))
  // Leaves along the twigs go very last: only a growing tree draws them, and never into the shadow map.
  const shadowLeaves = leaves.length
  for (let i = twigs.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [twigs[i], twigs[j]] = [twigs[j], twigs[i]] }
  leaves.push(...twigs)
  const data = new Float32Array(leaves.length * LEAF_STRIDE)
  leaves.forEach((l, i) => data.set([...l.p, l.birth, ...l.n, l.size, l.tone, l.turn, l.shade, l.death, l.hang], i * LEAF_STRIDE))

  const ys = leaves.filter((l) => l.death > 1).map((l) => l.p[1])
  const top = Math.max(...ys), low = Math.min(...ys)
  const reach = Math.max(...leaves.map((l) => Math.hypot(l.p[0], l.p[2])))
  return { height: top + 0.2, crown: { y: (top + Math.max(low, height * 0.35)) / 2, r: reach }, ...barkMesh(nodes, r), leaves: data, leafCount: leaves.length, shadowLeaves, grownLeaves: leaves.filter((l) => l.death > 1).length }
}

function colonise(s: Shape, r: Rng, h: number, lobes: Lobe[], nodes: Node[], push: (p: V3, parent: number) => number) {
  const a = r() * 6.283
  const lean: V3 = [Math.cos(a) * s.lean, 0, Math.sin(a) * s.lean * 0.6]
  let tip = 0
  const trunk = h * s.trunk
  const bend = r.range(-1, 1) * 0.12
  for (let y = s.step * 0.6; y < trunk; y += s.step) {
    const t = y / trunk
    tip = push([lean[0] * t * t * 0.55 + Math.sin(t * 3.1) * bend, y, lean[2] * t * t * 0.55 + Math.cos(t * 2.6) * bend * 0.6 - bend * 0.6], tip)
  }
  const volume = lobes.map((l) => l.r[0] * l.r[1] * l.r[2])
  const total = volume.reduce((x, y) => x + y, 0)
  const points: V3[] = []
  lobes.forEach((l, i) => {
    const n = Math.max(12, Math.round((s.attractors * volume[i]) / total))
    for (let k = 0; k < n; k++) {
      // Toward the shell: that is where the light is.
      const d = norm([r() * 2 - 1, r() * 2 - 1, r() * 2 - 1])
      const m = Math.pow(r(), 0.42)
      points.push([l.c[0] + d[0] * l.r[0] * m + lean[0], l.c[1] + d[1] * l.r[1] * m, l.c[2] + d[2] * l.r[2] * m + lean[2]])
    }
  })
  let alive = points.map((p) => ({ p, near: 0, d: Infinity }))
  let fresh = 0
  const kill = s.step * 1.25
  for (let iter = 0; iter < 110 && alive.length; iter++) {
    for (const at of alive)
      for (let i = fresh; i < nodes.length; i++) {
        const d = len(sub(at.p, nodes[i].p))
        if (d < at.d) (at.d = d), (at.near = i)
      }
    fresh = nodes.length
    alive = alive.filter((at) => at.d > kill)
    const pull = new Map<number, V3>()
    for (const at of alive) pull.set(at.near, add(pull.get(at.near) ?? [0, 0, 0], norm(sub(at.p, nodes[at.near].p))))
    for (const [i, dir] of pull) {
      if (nodes[i].kids.length > 3) continue
      const parent = nodes[i].parent >= 0 ? norm(sub(nodes[i].p, nodes[nodes[i].parent].p)) : ([0, 1, 0] as V3)
      const d = norm(add(add(norm(dir), mul(parent, 0.55)), [r.range(-0.16, 0.16), s.rise + r.range(-0.1, 0.1), r.range(-0.16, 0.16)]))
      push(add(nodes[i].p, mul(d, s.step)), i)
    }
    if (nodes.length > 1500) break
  }
  // One relaxing pass takes the stair-steps out of the branches.
  const soft = nodes.map((n) => (n.parent >= 0 && n.kids.length ? lerp3(n.p, mul(add(nodes[n.parent].p, nodes[n.kids[0]].p), 0.5), 0.5) : n.p))
  nodes.forEach((n, i) => (n.p = soft[i]))
}

function crownLeaves(s: Shape, r: Rng, h: number, lobes: Lobe[], nodes: Node[], out: Leaf[]) {
  const centre: V3 = [0, h * 0.58, 0]
  const radius = Math.max(...lobes.map((l) => Math.hypot(l.c[0], l.c[2]) + l.r[0]))
  const bottom = Math.min(...lobes.map((l) => l.c[1] - l.r[1])), top = Math.max(...lobes.map((l) => l.c[1] + l.r[1]))
  const inCloud: Leaf[][] = []
  for (const n of nodes) {
    const tip = n.kids.length === 0
    if (!tip && !(n.r < 0.03 && n.path > h * 0.35 && r() < 0.5)) continue
    let lobe = lobes[0], best = Infinity
    for (const l of lobes) {
      const d = len([(n.p[0] - l.c[0]) / l.r[0], (n.p[1] - l.c[1]) / l.r[1], (n.p[2] - l.c[2]) / l.r[2]]) // the lobe a twig is really in, by all three radii
      if (d < best) (best = d), (lobe = l)
    }
    const count = tip ? s.perTip : Math.ceil(s.perTip / 3)
    for (let k = 0; k < count; k++) {
      const off = mul(norm([r() * 2 - 1, (r() * 2 - 1) * 0.8, r() * 2 - 1]), s.spread * Math.pow(r(), 0.5))
      const p = add(n.p, off)
      const inLobe = norm([(p[0] - lobe.c[0]) / lobe.r[0], (p[1] - lobe.c[1]) / lobe.r[1] + 0.12, (p[2] - lobe.c[2]) / lobe.r[2]])
      // Each lobe is its own cloud: lit on its top and shell, dark at its heart and underside.
      const normal = norm(add(mul(inLobe, 0.9), mul(norm(sub(p, centre)), 0.2)))
      // The buds open as the twig arrives, never after it: no bare spikes.
      const leaf: Leaf = { p, birth: Math.min(0.95, Math.max(0.05, n.birth - 0.05 + r() * 0.05)), n: normal, size: s.card * r.range(0.72, 1.2), tone: r(), turn: s.clump ? r.range(-0.3, 0.3) : r() * 6.283, shade: 1, death: 2, hang: 0 }
      out.push(leaf)
      const li = lobes.indexOf(lobe)
      ;(inCloud[li] ??= []).push(leaf)
    }
    for (let strand = 0; s.hang && tip && n.p[1] > h * 0.5 && strand < (s.hang > 0.45 ? 2 : 1) && r() < 0.8; strand++) {
      // Strands: cards strung below the tip, swinging more the lower they are.
      const outward = norm([n.p[0], 0, n.p[2]])
      const length = Math.min(n.p[1] - 0.45, h * s.hang * r.range(0.25, 1.2))
      const ox = r.range(-0.3, 0.3), oz = r.range(-0.3, 0.3), bow = r.range(0.15, 0.5)
      for (let d = 0.1; d < length; d += s.clump ? 0.08 * r.range(0.8, 1.3) : 0.2) {
        const t = d / length
        out.push({
          p: [n.p[0] + ox + outward[0] * bow * Math.sqrt(t), n.p[1] - d, n.p[2] + oz + outward[2] * bow * Math.sqrt(t)],
          birth: Math.min(0.97, n.birth + 0.04 + t * 0.14), n: norm([outward[0], 0.35 - t * 0.3, outward[2]]), size: s.card * lerp(0.85, 0.5, t) * r.range(0.85, 1.1) * (s.clump ? lerp(0.9, 0.35, t) : 1), // a veil thins toward its end
          tone: r(), turn: r.range(-0.22, 0.22), shade: (0.6 + 0.4 * clamp(Math.hypot(n.p[0], n.p[2]) / radius)) * lerp(1, 0.82, t), death: 2, hang: d,
        })
      }
    }
  }
  // Each lobe is its own cloud, shaded across the leaves it really holds: dark at its heart and underside,
  // lit on its shell and top. (Measured against the lobe's own leaves, not its nominal radii, which they overrun.)
  inCloud.forEach((cloud, li) => {
    if (!cloud) return
    const c = lobes[li].c
    const far = Math.max(...cloud.map((l) => len(sub(l.p, c)))) || 1
    const lo = Math.min(...cloud.map((l) => l.p[1])), hi = Math.max(...cloud.map((l) => l.p[1]))
    for (const l of cloud) {
      const depth = Math.pow(len(sub(l.p, c)) / far, 0.8)
      const up = 0.85 * clamp((l.p[1] - lo) / Math.max(0.01, hi - lo)) + 0.15 * clamp((l.p[1] - bottom) / (top - bottom))
      l.shade = (0.7 + 0.3 * depth) * (0.4 + 0.6 * up) // what is seen of a cloud is its shell, so its top and underside carry the shape
      // Some clumps deep in a cloud are left out, so the crown has gaps where its limbs show.
      if (s.clump && depth < 0.55 && r() < 0.45) l.size = 0
    }
  })
  const kept = out.filter((l) => l.size > 0)
  out.length = 0
  out.push(...kept)
}

/** While a branch is still growing, wherever it ends is a leafy tip. Those leaves thin out once it has moved on. */
/**
 * While the tree grows it wears leaves all along its twigs, not only at their tips, so it is never a bare fork.
 * About 1200 cards, drawn only while the tree grows (they sort after the grown crown, see buildTree).
 */
function twigLeaves(s: Shape, r: Rng, h: number, nodes: Node[], out: Leaf[]) {
  const along = nodes.filter((n) => n.parent >= 0 && n.path > h * 0.3 && n.p[1] > h * 0.28) // twigs up in the crown, the stem stays bare
  const each = Math.max(1, Math.round(700 / Math.max(1, along.length)))
  for (const n of along) {
    const p = nodes[n.parent]
    const dir = norm(sub(n.p, p.p))
    for (let k = 0; k < each; k++) {
      const t = r()
      const side = norm(cross(dir, norm([r() * 2 - 1, r() * 2 - 1, r() * 2 - 1])))
      const at = add(lerp3(p.p, n.p, t), mul(side, r.range(0.06, 0.22)))
      out.push({
        p: at, birth: Math.max(0.1, lerp(p.birth, n.birth, t) + 0.015 + r() * 0.03), n: norm(add(side, [0, 0.45, 0])), size: s.card * r.range(0.42, 0.6) * (s.clump ? 0.5 : 1),
        tone: r(), turn: r() * 6.283, shade: 0.7 + 0.3 * r(), death: r.range(0.7, 0.84), hang: 0,
      })
    }
  }
}

/** (Young leaves come only once their twig has reached them, and stay close to it.) */
function youngLeaves(s: Shape, r: Rng, h: number, nodes: Node[], out: Leaf[]) {
  for (const n of nodes) {
    if (!n.kids.length || n.path < h * 0.1 || r() < 0.15) continue
    for (let k = 0; k < 3; k++) {
      const d = norm([r() * 2 - 1, r() * 1.4 - 0.4, r() * 2 - 1])
      out.push({
        p: add(n.p, mul(d, s.spread * 0.8 * Math.sqrt(r()))), birth: Math.max(0.12 + r() * 0.03, n.birth + 0.01 + r() * 0.03), n: norm(add(d, [n.p[0] * 0.5, 0.5, n.p[2] * 0.5])), size: s.card * r.range(0.7, 1.0) * (s.clump ? 0.45 : 1),
        tone: r(), turn: r() * 6.283, shade: 0.75 + 0.25 * r(), death: n.p[1] > h * 0.35 ? Math.min(0.97, Math.max(n.birth + r.range(0.17, 0.3), r.range(0.76, 0.9))) : Math.min(0.99, n.birth + r.range(0.17, 0.3)), hang: 0, // up in the crown they stay until it has come; on the stem they fall once it is wood
      })
    }
  }
}

/** A conifer is easier said directly: a straight stem and whorls that shorten toward the top. */
function spire(r: Rng, h: number, nodes: Node[], push: (p: V3, parent: number) => number) {
  let tip = 0
  const step = 0.24
  const stem: number[] = []
  for (let y = step * 0.5; y < h; y += step) stem.push((tip = push([Math.sin(y * 0.6) * 0.03, y, Math.cos(y * 0.5) * 0.03], tip)))
  let turn = r() * 6.283
  for (const s of stem) {
    const y = nodes[s].p[1] / h
    if (y < 0.1 || y > 0.97) continue
    const long = h * 0.27 * Math.pow(1 - y, 0.82) * (1 - 0.55 * Math.exp(-(y - 0.08) * 12)) + 0.1
    const n = y > 0.85 ? 3 : 5
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * 6.283 + r.range(-0.2, 0.2)
      const l = long * r.range(0.78, 1.12)
      let at = s
      const steps = Math.max(1, Math.round(l / 0.34))
      for (let k = 1; k <= steps; k++) {
        const t = k / steps
        at = push([nodes[s].p[0] + Math.cos(a) * l * t, nodes[s].p[1] + l * (0.16 * t - 0.5 * t * t) + 0.02, nodes[s].p[2] + Math.sin(a) * l * t], at)
      }
    }
    turn += 2.4
  }
  return tip
}

function spireLeaves(r: Rng, h: number, nodes: Node[], out: Leaf[]) {
  for (const n of nodes) {
    const reach = Math.hypot(n.p[0], n.p[2])
    const y = n.p[1] / h
    const limit = h * 0.27 * Math.pow(Math.max(0, 1 - y), 0.82) + 0.1
    if (reach < 0.08 && y < 0.93) {
      // Wherever the stem ends while it grows, it ends in a green tip.
      for (let k = 0; k < 5; k++) {
        const b = k * 1.256 + r()
        out.push({
          p: add(n.p, [Math.cos(b) * 0.1, r.range(-0.12, 0.06), Math.sin(b) * 0.1]), birth: Math.max(0.02, n.birth - 0.07), n: norm([Math.cos(b), 0.6, Math.sin(b)]), size: 0.5, tone: r(), turn: r.range(-0.5, 0.5),
          shade: 0.9, death: Math.min(0.99, n.birth + 0.12 + r() * 0.06), hang: 0,
        })
      }
      continue
    }
    const a = Math.atan2(n.p[2], n.p[0])
    const depth = clamp(reach / limit)
    for (let k = 0; k < 2; k++) {
      const p = add(n.p, [r.range(-0.1, 0.1), r.range(-0.08, 0.06), r.range(-0.1, 0.1)])
      out.push({
        p, birth: Math.min(0.95, n.birth + 0.03 + r() * 0.06), n: norm([Math.cos(a) * 0.8, 0.5 + r() * 0.25, Math.sin(a) * 0.8]),
        size: r.range(0.42, 0.6) * lerp(0.7, 1.05, 1 - y), tone: r(), turn: r.range(-0.5, 0.5), shade: (0.35 + 0.65 * depth) * (0.7 + 0.3 * y), death: 2, hang: 0,
      })
    }
  }
}

/** A clump of bamboo: straight culms from one root, leaning a little away from each other. */
function bamboo(r: Rng, h: number, _nodes: Node[], push: (p: V3, parent: number) => number) {
  const culms = 9 + Math.floor(r() * 5)
  for (let c = 0; c < culms; c++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 0.55
    const base: V3 = [Math.cos(a) * d, -0.05, Math.sin(a) * d]
    const tall = h * r.range(0.7, 1.05), out = r.range(0.04, 0.16)
    let at = push(base, 0)
    for (let y = 0.3; y < tall; y += 0.3) {
      const t = y / tall, k = out * y + out * t * t * 1.6
      at = push([base[0] + Math.cos(a) * k, y, base[2] + Math.sin(a) * k], at)
    }
  }
}

function bambooLeaves(r: Rng, h: number, nodes: Node[], out: Leaf[]) {
  for (const n of nodes) {
    if (n.p[1] < h * 0.42 || r() < 0.3) continue
    const up = clamp((n.p[1] - h * 0.42) / (h * 0.58))
    for (let k = 0; k < 2; k++) {
      const a = r() * 6.283
      const d: V3 = [Math.cos(a), 0, Math.sin(a)]
      out.push({
        p: add(n.p, mul(d, r.range(0.18, 0.45))), birth: Math.min(0.95, n.birth + 0.04 + r() * 0.06), n: norm([d[0], 0.25, d[2]]), size: r.range(0.4, 0.56),
        tone: r(), turn: r.range(-0.3, 0.3), shade: 0.5 + 0.5 * up, death: 2, hang: 0.25 + up * 0.3,
      })
    }
  }
}

/** The first pairs of leaves up the stem. They drop once the real crown is there. */
function seedlingLeaves(r: Rng, nodes: Node[], out: Leaf[]) {
  let i = 0
  for (let pair = 0; pair < 9; pair++) {
    i = nodes[i].kids[0] ?? -1
    if (i < 0) break
    const n = nodes[i]
    const before = nodes[n.parent]
    const a = pair * 1.9 + r()
    for (const side of [0, Math.PI]) {
      const d: V3 = [Math.cos(a + side), 0.35, Math.sin(a + side)]
      out.push({
        p: add(lerp3(before.p, n.p, 0.6), mul(d, 0.012)), birth: Math.max(0, lerp(before.birth, n.birth, 0.5) - 0.04), n: norm([d[0] * 0.5, 1, d[2] * 0.5]),
        size: 0.5, tone: -1, turn: side ? Math.PI - 0.4 : 0.4, shade: 0.72, death: 0.2 + pair * 0.02, hang: 0,
      })
    }
  }
}

function barkMesh(nodes: Node[], r: Rng): { bark: Float32Array; index: Uint16Array } {
  const verts: number[] = []
  const index: number[] = []
  // Rings carry their orientation along the limb (parallel transport), so the bark never twists or kinks
  // where a branch turns past the vertical.
  let carried: V3 | null = null
  const ringAt = (c: Node, prev: Node, dir: V3, sides: number, phase: number) => {
    const u = carried ? norm(sub(carried, mul(dir, dot(carried, dir)))) : norm(cross(dir, Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]))
    carried = u
    const v = cross(dir, u)
    const start = verts.length / BARK_STRIDE
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * 6.28318 + phase
      const n = add(mul(u, Math.cos(a)), mul(v, Math.sin(a)))
      verts.push(...c.p, ...prev.p, ...n, c.r, c.birth, prev.birth, c.path)
    }
    return start
  }
  // Each chain follows its thickest child, so limbs run through forks without a seam.
  const starts: [number, number][] = nodes[0].kids.map((k) => [0, k] as [number, number])
  while (starts.length) {
    const [from, first] = starts.pop()!
    if (first === undefined) continue
    const sides = from === 0 ? 12 : nodes[first].r > 0.07 ? 12 : nodes[first].r > 0.03 ? 7 : 4 // the stem round, twigs light
    if ((verts.length / BARK_STRIDE) > 64000) break
    const phase = r() * 6.28
    const base = { ...nodes[from], r: Math.min(nodes[from].r, nodes[first].r * 1.15) }
    carried = null
    let before = ringAt(from === 0 ? nodes[0] : base, from === 0 ? nodes[0] : base, norm(sub(nodes[first].p, nodes[from].p)), sides, phase)
    let prev = from, at: number | undefined = first
    while (at !== undefined) {
      const n: Node = nodes[at]
      const kids = [...n.kids].sort((a, b) => nodes[b].r - nodes[a].r)
      const next: number | undefined = kids[0]
      const dir = norm(sub(next !== undefined ? nodes[next].p : n.p, nodes[prev].p))
      const now = ringAt(n, nodes[prev], dir, sides, phase)
      for (let k = 0; k < sides; k++) index.push(before + k, now + k, before + k + 1, before + k + 1, now + k, now + k + 1)
      for (const k of kids.slice(1)) starts.push([at, k])
      before = now
      prev = at
      at = next
    }
  }
  return { bark: new Float32Array(verts), index: new Uint16Array(index) }
}
