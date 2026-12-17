// The forest: a clear brook winds away through a light pine wood with a few birches. There is no path:
// you go along the brook, and the days lie along it into the depth. Golden grass and moss on a rolling floor,
// long shadows of the stems, the low sun shining in between them in the morning and the evening.
import { DAY, dayZ, onGround } from "../land.ts"
import { stop } from "../light.ts"
import { rng, type V3 } from "../math.ts"
import type { World } from "../world.ts"


const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** Middle of the brook. */
export const pathX = (z: number) => 1.7 * Math.sin(z * 0.105 + 0.4) + 2.6 * Math.sin(z * 0.043 + 0.9) + 0.45 * Math.sin(z * 0.21 + 2.0)
/** Half the width of the brook's bed: it narrows to a run between the banks and widens to a pool. */
export const brook = (z: number) => 0.8 + 0.26 * Math.sin(z * 0.13 + 1.3) + 0.12 * Math.sin(z * 0.47 + 0.6) + 0.06 * Math.sin(z * 1.3 + 2.0)

/** The stone of cell k along the brook (one cell every 1.25): centre x, z, radius, 0 where there is none. */
function stoneCell(k: number): [number, number, number, number] {
  const cz = k * 1.25 + 0.35 * Math.sin(k * 3.1)
  const cx = pathX(cz) + brook(cz) * 0.55 * Math.sin(k * 2.39 + 1.1)
  return [cx, cz, 0.34 + 0.1 * Math.sin(k * 5.3), Math.sin(k * 1.73 + 0.5) > -0.1 ? 1 : 0]
}
/** The foot of a stone in the bed: a mound that keeps just under the water. Its round top out of the water is drawn by the water itself. */
function stone(x: number, z: number): number {
  const [cx, cz, r, on] = stoneCell(Math.floor(z / 1.25 + 0.5))
  const d2 = ((x - cx) * (x - cx) + (z - cz) * (z - cz)) / (r * r * 1.6)
  return on * 0.3 * Math.sqrt(Math.max(0, 1 - d2))
}

/** The banks do not run parallel: each one bulges and gives way on its own. */
const ragged = (z: number, side: number) => 0.1 * Math.sin(z * 1.9 + side * 1.7) + 0.05 * Math.sin(z * 4.1 + side * 2.9)

export function height(x: number, z: number): number {
  const a = Math.abs(x - pathX(z)), w = brook(z) + ragged(z, x > pathX(z) ? 1 : -1)
  const q = Math.min(1, a / w)
  const bed = -0.4 + 0.15 * q * q
  const far = Math.max(0, a - 5)
  const floor = 0.36 + 0.13 * Math.sin(x * 0.55 + z * 0.31) + 0.1 * Math.sin(z * 0.47 - x * 0.29) + 0.05 * Math.sin(x * 1.3 - z * 0.9) + (far * far * 0.009) / (1 + far * 0.06)
  const berm = 0.08 * (1 - sstep(w + 0.4, w + 2.2, a)) // the turf stands a little higher right at the brook
  const t = sstep(w * 0.7, w + 0.4, a)
  return bed + (floor + berm - bed) * t + stone(x, z) * (1 - t)
}

/** Where the trees of the days may stand (treeSpot, up to eight a day): the wood's own stems keep out of those places. */
/** The seat for zen: a small mossy clearing on the left bank, upstream of today, looking down the brook into the light. */
export const SEAT = { x: 1.6, z: 26 }
function free(x: number, z: number): boolean {
  if (Math.hypot((x - SEAT.x) * 1.0, (z - SEAT.z + 3) * 0.6) < 4.2) return false // the clearing of the seat stays open
  if (z > 11.5) return true // well upstream of today (behind the view) no day's trees will ever stand
  const a = x - pathX(z), w = brook(z)
  for (const n of [Math.floor(-z / DAY), Math.floor(-z / DAY) + 1]) {
    const d = z - dayZ(n)
    if (d < -3.9 || d > 0.4) continue
    for (let k = 0; k < 4; k++) {
      const lo = a > 0 ? w + 1.5 + k * 2.7 : w + 2.0 + k * 2.7, hi = lo + (a > 0 ? 0.8 : 1.0)
      if (Math.abs(a) > lo - 1.1 && Math.abs(a) < hi + 1.1) return false
    }
  }
  return true
}
export const wald: World = {
  id: "wald",
  name: "Wald",
  pathX,
  height,
  treeSpot(offset, index, seed): V3 {
    const r = rng(seed ^ 0x3a1d)
    // On both banks of the brook, more often on the right, the left a little further back for the words.
    const right = index % 3 !== 1
    const lane = Math.floor(index / 2)
    const z = dayZ(offset) - 1.3 + r.range(-0.8, 0.8) - (index % 2) * 0.9
    const w = brook(z)
    const out = right ? w + 1.5 + lane * 2.7 + r.range(0, 0.8) : w + 2.0 + lane * 2.7 + r.range(0, 1.0)
    return onGround(pathX(z) + (right ? out : -out), z)
  },
  lampSpot(offset): V3 {
    // A small toadstool somewhere in the moss near the day's trees: now this bank, now that, near the water or further out,
    // never in a row. On the right it keeps close to the brook, out of the words in the lower right of the picture.
    const r = rng(offset * 7919 + 13)
    const z = dayZ(offset) - r.range(0.4, 4.6)
    const right = r() < 0.45
    const out = right ? r.range(0.5, 1.4) : r.range(0.6, 4.2)
    return onGround(pathX(z) + (right ? 1 : -1) * (brook(z) + out), z)
  },
  wildCount: 38,
  wildVary: 0.7,
  wildSized: true,
  wildSpot(i, r) {
    // The old wood with crowns. Tall pines and birches stand on the right bank and close along the left one, where their
    // crowns are above the picture while they are near and in the middle of it when far. Further out on the left only young
    // spruces stay below the words (upper left of the picture). Spruces of every size on the right.
    const z = -(i / 38) * 84 + r.range(-0.6, 0.6)
    const k = i % 8
    if (k === 0 || k === 3) return { species: "Waldkiefer", seed: 71 + (i % 6), x: r.range(4.2, 7), z, size: r.range(0.9, 1.2) }
    if (k === 5) return { species: "Sicheltanne", seed: 79 + (i % 4) * 3, x: r.range(9, 14), z, size: r.range(0.6, 0.9) }
    if (k === 1) return { species: "Waldkiefer", seed: 71 + (i % 6), x: r.range(4.6, 7.5), z, size: r.range(0.9, 1.2) }
    if (k === 4) return { species: "Waldkiefer", seed: 90 + (i % 5), x: -r.range(10, 13), z, size: r.range(0.85, 1.1) } // far enough left that its stem stays out of the words
    if (k === 7) return { species: "Sicheltanne", seed: 73 + (i % 7) * 3, x: -r.range(12, 22), z, size: r.range(0.32, 0.44) }
    if (k === 6) return { species: "Sicheltanne", seed: 76 + (i % 5) * 3, x: -r.range(3, 7), z, size: r.range(0.24, 0.33) }
    return { species: "Sicheltanne", seed: 73 + (i % 7) * 3, x: r.range(2.2, 11), z, size: r.range(0.55, 1.3) }
  },
  props() {
    const out: { kind: "log" | "post"; x: number; z: number; turn: number; length: number; radius: number }[] = []
    const r = rng(2024)
    for (let z = -6; z > -300; z -= 7 + r() * 9) {
      const side = r() < 0.5 ? -1 : 1, x = pathX(z) + side * r.range(3.2, 14)
      if (r() < 0.55) out.push({ kind: "log", x, z, turn: r() * 6.28, length: r.range(2.5, 5), radius: r.range(0.12, 0.2) }) // a fallen stem
      else out.push({ kind: "post", x, z, turn: r() * 6.28, length: r.range(0.35, 0.7), radius: r.range(0.18, 0.28) }) // a stump
    }
    // Living stems without a crown in the picture (it is above it): the mass of the wood, cheap in one draw. Only right of the
    // brook, where they pass behind the symbols at the top at worst; on the left they would stand in the words.
    for (let z = 44; z > -330; z -= 0.55 + r() * 0.9) {
      const a = r() < 0.25 ? r.range(1.5, 2.4) : r.range(2.4, 13), x = pathX(z) + a
      if (!free(x, z)) continue
      const thick = a > 3.5 && r() < 0.22
      out.push({ kind: "post", x, z, turn: r() * 6.28, length: r.range(24, 32), radius: thick ? r.range(0.42, 0.58) : r.range(0.17, 0.32) })
    }
    // The left bank has its own stems, close to the water and thinner set, so the wood stands on both sides of the brook
    // while the open slope further left keeps the sky calm behind the words.
    for (let z = 40; z > -330; z -= 1.6 + r() * 2.4) {
      const a = r.range(2.6, 4.6), x = pathX(z) - a
      if (!free(x, z)) continue
      out.push({ kind: "post", x, z, turn: r() * 6.28, length: r.range(24, 32), radius: r() < 0.15 ? r.range(0.32, 0.42) : r.range(0.14, 0.26) })
    }
    // Further back on the left a thin second row, lost in the haze, so the left reads as wood in depth too.
    for (let z = 40; z > -330; z -= 2.2 + r() * 3) {
      const a = r.range(5.5, 11), x = pathX(z) - a
      if (!free(x, z)) continue
      out.push({ kind: "post", x, z, turn: r() * 6.28, length: r.range(24, 32), radius: r.range(0.12, 0.22) })
    }
    return out
  },
  propTint: [0.13, 0.1, 0.075],
  pineProps: true,
  // Golden low sun in the morning and evening; a quiet, natural noon; blue dusk; a deep night.
  stops: [
    stop(-20, "060f22", "10203a", "28384e", "9fb8e0", 0.5, "4a62a0", "1a2632", 0.36, "2c3e5c", 0.95),
    stop(-9, "10204a", "34446e", "b07a5c", "a6bce0", 0.6, "6e84c0", "4c5468", 0.62, "9a7462", 0.8),
    stop(-2, "1c3672", "5a6a9a", "f09850", "ff8a3c", 1.6, "8e98c8", "6a6250", 0.68, "f0985a", 0.74),
    // morning (2): a cooler gold with mist (dawnTint); evening (9): deep gold, a warm haze also overhead
    stop(3, "4a72a4", "c4b490", "f6c070", "ffa848", 3.0, "9aa4c0", "6e6040", 0.46, "ffc878", 0.5),
    stop(11, "7a88a0", "d8b47c", "f2c070", "ffb054", 3.2, "a8a0a4", "6a5a30", 0.44, "ffcc80", 0.5),
    stop(22, "4a7cb2", "a2bcc4", "d6d8c4", "ffe4b4", 2.6, "9ab6cc", "6a7848", 0.56, "f2efe6", 0.42),
    stop(42, "3f78b8", "88b0cc", "c8d8d0", "fff0d6", 2.7, "98b4cc", "647a48", 0.56, "f4f2ee", 0.36),
  ],
  view: { up: 2.7, back: 10.4, look: 2.6 },
  sunSwing: 0.45,
  sunShift: -0.4,
  rays: 2.4,
  sunLift: 0.4,
  dawnTint: 0.45,
  skyScale: 0.5,
  focusTurn: 0,
  focus: { level: true },
  // Zen: on the small clearing of SEAT, upstream of today, looking down the brook into the light.
  zen: { x: 1.5, z: 27.2, lift: 1.08, yaw: 12.2, pitch: -8.0, fov: 0.9 },
  stones: { slabs: false, boulders: true },
  water: { level: 0, waves: 0, deep: [0.02, 0.03, 0.02], shallow: [0.07, 0.06, 0.035], clear: 0.5, mirror: 0, mirrorStrength: 0.25 },
  flowers: { star: 0.06, fern: 0.2, fallen: 0.14, hosta: 0, size: 0.9 },
  sign: {
    // No lantern in the wood: a pale toadstool at the bank, its cap glowing softly once it gets dark.
    profile: [
      [0.0001, -0.045, 1], [0.0293, -0.045, 1], [0.0338, 0, 1], [0.0261, 0.063, 1], [0.0225, 0.126, 1], [0.0293, 0.144, 1],
      [0.0765, 0.1508, 1], [0.099, 0.162, 1], [0.0945, 0.1845, 1], [0.072, 0.207, 1], [0.036, 0.225, 1], [0.0001, 0.2408, 1],
    ],
    sides: 12, wobble: 0.012, light: 0.19,
  },
  sound: { day: "wald", night: "wald-nacht" },
  glsl: {
    land: /* glsl */ `
float pathX(float z){ return 1.7*sin(z*0.105+0.4)+2.6*sin(z*0.043+0.9)+0.45*sin(z*0.21+2.0); }
float brook(float z){ return 0.8+0.26*sin(z*0.13+1.3)+0.12*sin(z*0.47+0.6)+0.06*sin(z*1.3+2.0); }
vec4 stoneCell(float k){
  float cz=k*1.25+0.35*sin(k*3.1);
  float cx=pathX(cz)+brook(cz)*0.55*sin(k*2.39+1.1);
  return vec4(cx,cz,0.34+0.1*sin(k*5.3),sin(k*1.73+0.5)>-0.1?1.0:0.0);
}
float stone(float x, float z){
  vec4 s=stoneCell(floor(z/1.25+0.5));
  float d2=((x-s.x)*(x-s.x)+(z-s.y)*(z-s.y))/(s.z*s.z*1.6);
  return s.w*0.3*sqrt(max(0.0,1.0-d2));
}
float ragged(float z, float side){ return 0.1*sin(z*1.9+side*1.7)+0.05*sin(z*4.1+side*2.9); }
float land(vec2 p){
  float a=abs(p.x-pathX(p.y)); float w=brook(p.y)+ragged(p.y,p.x>pathX(p.y)?1.0:-1.0);
  float q=min(1.0,a/w);
  float bed=-0.4+0.15*q*q;
  float far=max(0.0,a-5.0);
  float floor_=0.36+0.13*sin(p.x*0.55+p.y*0.31)+0.1*sin(p.y*0.47-p.x*0.29)+0.05*sin(p.x*1.3-p.y*0.9)+far*far*0.009/(1.0+far*0.06);
  float berm=0.08*(1.0-smoothstep(w+0.4,w+2.2,a));
  float t=smoothstep(w*0.7,w+0.4,a);
  return bed+(floor_+berm-bed)*t+stone(p.x,p.y)*(1.0-t);
}`,
    ground: /* glsl */ `
// The forest floor: moss and golden grass, with brown needle litter where the pines stand thick.
vec3 meadow(vec2 p){
  float a=noise(p*0.17), b=noise(p*0.5+7.0), k=noise(p*0.31+23.0);
  vec3 moss=mix(vec3(0.06,0.11,0.025),vec3(0.13,0.19,0.04),a);
  vec3 gold=vec3(0.25,0.2,0.07);
  vec3 c=mix(moss,gold,smoothstep(0.5,0.82,b)*0.7);
  // needle litter, rust-brown, in wide patches under the pines; darker hollows between the cushions
  c=mix(c,vec3(0.13,0.075,0.035)*mix(0.8,1.15,noise(p*2.3)),smoothstep(0.5,0.78,k)*0.7);
  return c*mix(0.75,1.05,noise(p*0.9+31.0));
}
/** Long shadows of stems that stand out of the picture, laid across the floor toward you while the sun is low (1 lit, less in shadow). */
float gobo(vec2 p){
  float low=(1.0-smoothstep(0.22,0.45,sun.y))*(1.0-sun.w);
  if(low<=0.0) return 1.0;
  vec2 sd=normalize(sun.xz+vec2(1e-4)); vec2 q=vec2(dot(p,vec2(-sd.y,sd.x)),dot(p,sd));
  float on=smoothstep(0.55,0.63,noise(vec2(q.x*1.1,q.y*0.025+7.0)));
  return 1.0-on*0.8*low;
}
float cushion(vec2 p){ return noise(p*1.15+4.0)*0.55+noise(p*4.2)*0.3+noise(p*11.0+2.0)*0.15; }
float drift(vec2 p){ return smoothstep(0.38,0.68,noise(p*0.26+17.0)+0.1*noise(p*1.1)); }
/** The brook: nothing grows in it. The grass of the bank stands right down to the water in ragged tufts and hangs over it. */
float trail(vec2 p){ return 1.0-smoothstep(-0.1,-0.02,land(p)+(noise(p*1.7)-0.5)*0.24); }
`,
    surface: /* glsl */ `
vec3 surface(vec3 P, vec3 n, out vec3 bump, out float occ){
  float h=land(P.xz);
  float cush=cushion(P.xz); float e=0.035;
  vec2 grad=vec2(cushion(P.xz+vec2(e,0.0))-cush,cushion(P.xz+vec2(0.0,e))-cush)/e;
  float green=smoothstep(0.06,0.2,h);
  bump=normalize(n+vec3(-grad.x,0.0,-grad.y)*0.7*green);
  vec3 c=meadow(P.xz)*mix(0.72,1.1,smoothstep(0.18,0.78,cush))*gobo(P.xz);
  c=mix(c,c*vec3(1.25,1.18,0.75),smoothstep(0.62,0.9,cush)*0.5); // lit tips of the moss turn yellow
  // needles: fine dark streaks in the litter
  float nd=noise(P.xz*vec2(31.0,9.0))*noise(P.xz*vec2(8.0,29.0)+3.0); c*=1.0-0.25*smoothstep(0.25,0.45,nd);
  float far=smoothstep(24.0,42.0,distance(P.xz,eye.xz)); c=mix(c,meadow(P.xz)*mix(0.85,1.25,noise(P.xz*0.11+3.0))+vec3(0.015,0.012,0.0),far*0.6); // far off: still patchy moss and litter, no lawn
  // The bed of the brook: rounded cobbles, brown and olive under a film of algae, darker in the deep middle.
  vec3 cb=pebbles(P.xz*5.5); vec3 fine=pebbles(P.xz*17.0);
  vec3 cobble=mix(vec3(0.16,0.13,0.085),vec3(0.33,0.29,0.21),cb.z)*(0.7+0.4*(1.0-smoothstep(0.0,0.55,cb.x)))*mix(0.45,1.0,smoothstep(0.02,0.12,cb.y));
  vec3 grit=mix(vec3(0.12,0.10,0.065),vec3(0.22,0.19,0.13),fine.z)*mix(0.6,1.0,smoothstep(0.02,0.1,fine.y));
  vec3 bedC=mix(grit,cobble,step(0.35,cb.z)*(1.0-smoothstep(0.3,0.42,cb.x)));
  bedC=mix(bedC,bedC*vec3(0.62,0.78,0.42),0.3+noise(P.xz*1.3)*0.5); // a film of algae
  bedC*=mix(0.85,0.45,smoothstep(-0.08,-0.36,h));
  // the feet of the stones under water: lighter, rounded, with a green beard
  float st=stone(P.x,P.z);
  vec3 rock=mix(vec3(0.24,0.22,0.18),vec3(0.36,0.34,0.29),noise(P.xz*7.0))*(0.85+0.2*noise(P.xz*23.0));
  bedC=mix(bedC,mix(rock,vec3(0.09,0.13,0.04),0.35*noise(P.xz*4.0)),smoothstep(0.03,0.15,st));
  // the bank: soft dark wet moss and earth, a ragged band that runs out under the grass
  float edge=h+(noise(P.xz*2.3)-0.5)*0.1+(cush-0.5)*0.05;
  vec3 wetMoss=mix(vec3(0.035,0.045,0.015),vec3(0.075,0.095,0.03),cush);
  wetMoss=mix(wetMoss,vec3(0.06,0.045,0.03),smoothstep(0.08,-0.02,edge)*0.6); // bare wet earth right at the water
  vec3 bank=mix(wetMoss,c,smoothstep(0.1,0.3,edge));
  c=mix(bank,bedC,smoothstep(0.01,-0.06,h));
  occ=mix(1.0,0.75+0.35*cush,green);
  return c;
}`,
    water: /* glsl */ `
/** The brook runs toward you: small ripples carried down along its bed, rougher over the stones. */
void waterSlope(vec3 p, float depth, inout vec2 g){
  float t=eye.w*0.5; float s=p.x-pathX(p.z); // the brook runs slowly
  vec2 q=vec2(s*2.6,(p.z-t*0.75)*1.1), q2=vec2(s*5.5+1.7,(p.z-t*1.1)*2.4);
  float e=0.05; float a0=noise(q), b0=noise(q2);
  vec2 ga=vec2(noise(q+vec2(e,0.0))-a0,noise(q+vec2(0.0,e))-a0)/e, gb=vec2(noise(q2+vec2(e,0.0))-b0,noise(q2+vec2(0.0,e))-b0)/e;
  float riffle=1.0+1.6*(1.0-smoothstep(0.05,0.3,depth));
  g+=(vec2(ga.x*2.6,ga.y*1.1)*0.07+vec2(gb.x*5.5,gb.y*2.4)*0.03)*riffle;
}
/** Clear water: only how much it covers the bed, fading in over a hand's breadth at the edge. Its face is drawn in waterAfter. */
void waterColour(vec3 p, float depth, float lit, inout vec3 body, inout float foam, inout float fres){
  fres=0.9*smoothstep(0.0,0.12,depth);
}
/** The round stones that stand out of the water, with a wreath of foam where the current runs around them; and the glitter
 *  of the low sun on the riffles, which shows in the shade of the stems too, since the water mirrors the bright sky past them. */
void waterAfter(vec3 p, float depth, float lit, vec3 v, vec3 r, inout vec3 c, inout float alpha){
  float t=eye.w*0.5; float s=p.x-pathX(p.z); // the brook runs slowly
  float dw=length(p-eye.xyz);
  float k0=floor(p.z/1.25+0.5);
  float hitT=1e9; vec3 hn=vec3(0.0); vec4 hs=vec4(0.0); float ring=0.0, wake=0.0;
  for(int i=-1;i<=1;i++){
    vec4 st=stoneCell(k0+float(i)); if(st.w<0.5) continue;
    float ry=0.2+0.07*sin(st.x*7.0+st.y*3.0); // flat river stones, each its own length and width
    vec3 R=vec3(st.z*(0.85+0.35*fract(sin(st.y*12.9)*43.7)),ry,st.z*(0.7+0.4*fract(sin(st.x*7.3)*91.1)));
    vec3 ce=vec3(st.x,-0.1,st.y);
    vec3 o=(eye.xyz-ce)/R, d=v/R;
    float A=dot(d,d), B=dot(o,d), C=dot(o,o)-1.0, D=B*B-A*C;
    if(D>0.0){ float th=(-B-sqrt(D))/A; if(th>0.0&&th<hitT&&th<dw){ hitT=th; vec3 hp=eye.xyz+v*th; hn=normalize((hp-ce)/(R*R)); hs=vec4(hp,ry); } }
    // foam: a wreath at the waterline, and a tail drawn downstream (toward you)
    vec2 dq=(p.xz-ce.xz)/R.xz; float wl=sqrt(max(0.0,1.0-0.01/(ry*ry)));
    float dd=length(dq)-wl;
    ring=max(ring,exp(-pow(dd/0.3,2.0))*(0.7+0.3*sin(atan(dq.y,dq.x)*5.0+t*2.0)));
    float down=p.z-ce.z;
    wake=max(wake,smoothstep(0.0,0.4,down)*(1.0-smoothstep(0.5,2.2,down))*exp(-pow((p.x-ce.x)/(R.x*(0.6+0.3*down)),2.0))*(0.5+0.5*sin((p.z-t*1.2)*9.0+(p.x-ce.x)*14.0)));
  }
  // The brook's own face, seen low from the bank: each riffle tilted up mirrors the bright sky over the glade, tilted down
  // the dark bank and the stems; toward the low sun it burns. Light and dark streaks drawn out by the current.
  float day=1.0-smoothstep(0.3,0.8,sun.w);
  float streak=noise(vec2(s*2.2,(p.z-t*0.8)*5.0))*0.6+noise(vec2(s*5.0+5.0,(p.z-t*1.1)*11.0))*0.4; // ripples lie across the current
  float sr=max(dot(r,uSunDir),0.0);
  float lowSun=(1.0-smoothstep(0.2,0.45,sun.y))*(1.0-smoothstep(0.25,0.55,sun.w)); // only while the sun stands low, not once it is gone
  float lowArc=1.0-smoothstep(0.2,0.45,sun.y); // the light's own height: the shown disc is lowered (sunLift)
  vec3 skyC=mix(mix(uLow,uMid,smoothstep(0.05,0.9,r.y)*0.7),mix(uMid,uTop,smoothstep(0.1,0.8,r.y)*0.6),(1.0-lowArc)*day); // by day it mirrors the blue higher up
  // against the low sun the whole brook takes the gold of the haze around it
  vec3 gold=vec3(1.6,0.95,0.32)*clamp(dot(fogSun.rgb,vec3(0.3,0.5,0.2))*2.5,1.0,1.8);
  skyC*=mix(0.62,1.0,lowSun); // high sun: the brook mirrors the sky under the trees, not the open glare
  skyC=mix(skyC,gold*0.42,0.45*lowSun*day);
  skyC+=gold*pow(sr,16.0)*0.25*day; // the path of light toward the sun
  vec3 bankC=ambient(vec3(0.0,1.0,0.0))*vec3(0.2,0.25,0.11)+sunCol.rgb*vec3(0.04,0.035,0.012)*day;
  float edgeD=brook(p.z)+ragged(p.z,s>0.0?1.0:-1.0)-abs(s);
  float open=smoothstep(mix(0.6,0.16,lowSun*day),mix(0.76,0.5,lowSun*day),streak+r.y*mix(0.1,0.6,lowSun*day))*mix(0.4,1.0,smoothstep(0.0,0.3,edgeD+0.12*noise(p.xz*3.0)));
  vec3 bodyC=mix(vec3(0.05,0.055,0.03),vec3(0.11,0.07,0.025),lowSun*day)*(ambient(vec3(0.0,1.0,0.0))+sunCol.rgb*lit*0.3);
  vec3 face=mix(bodyC,mix(bankC,skyC,open),mix(0.6,0.95,open));
  // glitter: the sun caught by each riffle, little stars drifting down, thickest in the path of light toward the sun
  float tw=noise(vec2(s*26.0,(p.z-t*1.3)*13.0))*noise(vec2(s*17.0+9.0,(p.z-t*0.9)*7.0));
  face+=mix(vec3(1.0),gold,lowSun*0.6)*mix(0.5,1.0,lit)*smoothstep(mix(0.42,0.5,lowSun),mix(0.56,0.64,lowSun),tw)*(1.2+3.5*pow(sr,6.0))*open*day;
  c=mix(c,face,smoothstep(0.0,0.05,depth));
  alpha=max(alpha,smoothstep(0.0,0.1,depth)*mix(0.82,0.97,open)); // the bed shows through only at the very edge and in the dark streaks
  vec3 foamC=mix(face*1.5,vec3(dot(face,vec3(0.3,0.5,0.2))*1.7),0.45)+ambient(vec3(0.0,1.0,0.0))*0.15; // foam: the water's own light, whiter
  c=mix(c,foamC,clamp(ring*0.85+wake*0.35,0.0,0.9)); alpha=max(alpha,ring*0.85);
  // Whatever this pass leaves transparent lets the sky drawn behind the picture through (grey, like a concrete gutter):
  // the bed seen through the shallow edge is put in here instead, and the water is drawn whole.
  vec3 bedC=vec3(0.075,0.062,0.034)*(ambient(vec3(0.0,1.0,0.0))+sunCol.rgb*lit*0.6);
  c=mix(bedC,c,alpha); alpha=1.0;
  // the stone itself: grey granite, a cap of moss, dark and wet just above the water, a fine seam of light against the sun
  if(hitT<1e8){
    vec3 hp=hs.xyz;
    // a rough, matt face: the round shape broken up by lumps and facets
    vec2 e2=vec2(0.04,0.0); float b0=noise(hp.xz*7.0+hp.y*5.0);
    hn=normalize(hn+vec3(noise(hp.xz*7.0+e2+hp.y*5.0)-b0,0.0,noise(hp.xz*7.0+e2.yx+hp.y*5.0)-b0)*9.0+vec3(noise(hp.xz*2.3)-0.5,0.0,noise(hp.zx*2.3)-0.5)*0.7);
    float g=noise(hp.xz*6.0+hp.y*3.0);
    vec3 rock=mix(vec3(0.2,0.19,0.16),vec3(0.36,0.34,0.29),g)*(0.75+0.4*noise(hp.xz*19.0))*(0.85+0.3*noise(hp.xz*47.0)); // lichen and grain
    float mossK=smoothstep(0.6,0.9,hn.y+0.35*noise(hp.xz*4.0+3.0)-0.15);
    rock=mix(rock,mix(vec3(0.09,0.14,0.03),vec3(0.2,0.24,0.06),noise(hp.xz*11.0)),mossK*0.55);
    rock*=mix(0.6,1.0,smoothstep(0.0,0.06,hp.y));
    float sh=shade(hp+hn*0.03,0.0015);
    vec3 l=ambient(hn)*mix(0.7,1.4,hn.y*0.5+0.5)+fog.rgb*0.25*max(hn.y,0.0)*day+sunCol.rgb*max(dot(hn,sun.xyz),0.0)*sh+lamps(hp);
    vec3 sc=rock*l;
    float rim=pow(1.0-max(dot(hn,-v),0.0),4.0)*pow(max(dot(v,sun.xyz),0.0),2.0)*day;
    sc+=fogSun.rgb*rim*0.35*(0.4+0.6*lowSun); // only a faint edge against the low sun; dry stone does not shine
    float foot=1.0-smoothstep(0.0,0.07+0.03*noise(hp.xz*9.0+t),hp.y);
    c=mix(sc,foamC,foot*0.8); alpha=1.0;
  }
}
#define BANK_MIRROR 0.0
#define WATER_CLEAR 0.16
#define LAMP_MIRROR 2.5
#define WATER_AFTER`,
    veil: /* glsl */ `float fogFloor(vec3 p){ return 0.0; }
/** Morning haze between the stems while the sun is low, thinning as it climbs. */
float morningMist(){ return (1.0-smoothstep(-0.35,0.05,sun.x))*(1.0-smoothstep(0.18,0.5,sun.y))*(1.0-sun.w); }
vec3 veil(vec3 c, vec3 p){
  float k=morningMist(); if(k<=0.0) return c;
  float d=distance(p.xz,eye.xz);
  float low=1.0-smoothstep(-0.1,1.6+0.5*sin(p.x*0.11+p.z*0.07+eye.w*0.03)+0.3*sin(p.z*0.23-p.x*0.05),p.y);
  float wisp=0.6+0.25*sin(p.x*0.27+p.z*0.13+eye.w*0.05)+0.15*sin(p.z*0.41-p.x*0.19-eye.w*0.04);
  float m=k*low*smoothstep(4.0,26.0,d)*wisp*1.2;
  return mix(c,mix(fog.rgb,fogSun.rgb,0.5),clamp(m*0.6,0.0,0.5));
}`,
    grass: /* glsl */ `
/** Grass in the wood: green at the foot, straw-gold at the tips, tallest in the sunny drifts; greener by the water. */
void blade(vec2 p, float isl, float rz, inout float h, inout vec3 base, inout vec3 tip){
  float g=land(p);
  h*=mix(0.22,1.0,smoothstep(1.6,4.0,length((p-vec2(1.6,23.0))*vec2(1.0,0.6)))); // the seat's clearing: short grass and moss
  float wetBank=1.0-smoothstep(0.12,0.45,g);
  float litter=smoothstep(0.5,0.78,noise(p*0.31+23.0));
  float moss=smoothstep(0.5,0.72,noise(p*0.6+41.0))*(1.0-isl); // low cushions of moss where no drift of grass is
  h*=mix(1.0,1.35,isl)*mix(1.0,0.3,litter)*mix(1.0,0.45,moss);
  vec3 gold=mix(vec3(0.42,0.32,0.10),vec3(0.55,0.44,0.16),rz);
  tip=mix(tip,gold,isl*0.85+(1.0-isl)*0.35);
  base=mix(base,vec3(0.07,0.1,0.03),0.5);
  tip=mix(tip,vec3(0.20,0.30,0.07),wetBank*0.6);
  float lit=gobo(p); base*=lit; tip*=lit;
}`,
    horizon: /* glsl */ `
/** One row of the far wood: dense stems standing in the haze, lost in the bright air further up. Returns coverage. */
float woodRow(float b, float y, float fi, float base, float aa){
  float dens=95.0-fi*18.0; float x=b*dens; float cov=0.0;
  for(int k=-1;k<=1;k++){
    float id=floor(x)+float(k); float h1=hash(vec2(id,fi*3.1)), h2=hash(vec2(id+7.0,fi));
    if(h2<0.3) continue;
    float cx=id+0.5+(h1-0.5)*0.8; float u=abs(x-cx);
    float w=(0.05+0.09*h1)*(1.0+fi*0.15);
    float up=y-base;
    float top=0.035+0.035*h2;
    float stem=smoothstep(w+aa,w-aa,u)*step(-0.02,up)*step(up,top);
    // a green crown on every stem: a narrow cone of spruce or a loose cloud of pine, ragged at the edge
    float cy=up-top; float ch=0.025+0.02*h1;
    float cw=w*(h1<0.6?mix(3.2,0.6,clamp((cy+ch*0.4)/(ch*1.4),0.0,1.0)):3.0*sqrt(max(0.0,1.0-pow(cy/ch,2.0))))*(0.85+0.3*noise(vec2(up*300.0,id)));
    float crown=smoothstep(cw+aa,cw-aa,u)*step(-ch*0.4,cy)*step(cy,ch);
    cov=max(cov,max(stem,crown)*(0.75+0.25*h1));
  }
  return cov;
}
/** The roof of the wood: needle clouds of the pine crowns on a layer high above, open toward the sun, lit through at their edges. */
vec3 canopy(vec3 c, vec3 d, float sd, float warm){
  if(d.y<0.02) return c;
  float open=pow(sd,30.0)*0.95; // the sun breaks through
  vec3 dark=ambB.rgb*vec3(0.05,0.07,0.04)+sunCol.rgb*vec3(0.003,0.004,0.002);
  vec3 rim=fogSun.rgb*vec3(1.0,0.85,0.45)*0.5*warm;
  for(int i=0;i<2;i++){
    float H=14.0+9.0*float(i);
    vec2 q=d.xz*(H/d.y)+eye.xz;
    // crowns: clumps of a few metres, each a tuft of needle sprays with ragged edges
    float clump=noise(q*0.16+float(i)*13.0)*0.7+noise(q*0.45+5.0)*0.3;
    float tuft=noise(q*1.7+float(i)*7.0)*0.6+noise(q*5.0)*0.4;
    float k=smoothstep(0.1,0.3,d.y)*(1.0-open)*(i==0?1.0:0.85);
    float v=clump+0.22*tuft+0.35*k-0.35;
    float cov=smoothstep(0.42,0.45,v)*k;
    float edge=1.0-smoothstep(0.45,0.56,v);
    c=mix(c,dark+rim*edge*pow(sd,3.0),cov);
  }
  return c;
}
vec3 horizon(vec3 c, vec3 d, float sd, float night, float warm){
  float y=d.y; if(y>0.2||y<-0.06) return c;
  float a=atan(d.x,-d.z);
  // backlit haze: bright and warm toward the sun, the wood dark against it
  vec3 glow=mix(fog.rgb,fogSun.rgb,pow(sd,3.0)*0.85*warm)+fogSun.rgb*pow(sd,14.0)*0.7*warm; // a warm bright zone around the low sun
  vec3 dark=ambB.rgb*vec3(0.13,0.19,0.11)+sunCol.rgb*vec3(0.010,0.012,0.006);
  for(int i=0;i<4;i++){
    float fi=float(i);
    float b=a+eye.x*0.0012*(fi+1.0);
    float base=-0.02-0.006*fi+0.012*noise(vec2(b*3.0,fi*7.0));
    float aa=fwidth(b)*(95.0-fi*18.0)*0.75+0.002;
    if(y>base+0.18) continue;
    float m=woodRow(b,y,fi,base,aa);
    float depth=0.28+0.19*fi;
    vec3 wc=mix(glow,dark,depth*(1.0-pow(sd,6.0)*0.45));
    // mist at the foot of each row
    float mist=smoothstep(base+0.05,base-0.01,y)*(0.55-fi*0.1);
    wc=mix(wc,glow,clamp(mist,0.0,0.8));
    c=mix(c,wc,m);
  }
  return c;
}
`,
  },
}
