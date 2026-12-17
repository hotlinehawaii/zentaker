// The lake: the path runs along the shore with the water on the right, trees stand on the strip between
// path and water, lanterns on wooden posts in the shallows. Across the water a wooded shore and hills.
import { dayZ, onGround } from "../land.ts"
import { stop } from "../light.ts"
import { rng, type V3 } from "../math.ts"
import type { World } from "../world.ts"
import type { Species } from "../../grove.ts"

const LEVEL = -0.3
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const pathX = (z: number) => 2.2 * Math.sin(z * 0.07 + 0.3) + 1.2 * Math.sin(z * 0.13 + 1.1)
/** How far right of the path the water begins. */
const shore = (z: number) => 5.2 + 0.9 * Math.sin(z * 0.11 + 0.7) + 0.5 * Math.sin(z * 0.29)

function height(x: number, z: number): number {
  const s = x - pathX(z), sh = shore(z)
  const l = Math.max(0, -s - 2.5)
  const base = 0.32 + 0.18 * Math.sin(x * 0.2 + z * 0.13) + 0.12 * Math.sin(z * 0.21 - x * 0.07) + (l * l * 0.02) / (1 + l * 0.05) - 0.08 * Math.exp(-s * s * 0.9)
  const bank = base + (LEVEL - 0.02 - base) * sstep(sh - 0.6, sh + 0.2, s) // the meadow falls to the water's edge
  const u = Math.max(0, s - sh)
  return bank - 2.6 * sstep(0, 10, u) - 0.04 * u + island(x, z)
}
/** A small wooded island out in the lake, once every 84 units along the shore. */
function island(x: number, z: number): number {
  const iz = ((((z + 72) % 84) + 84) % 84) - 42, ix = x - pathX(z) - 21
  const d2 = ix * ix * 0.7 + iz * iz
  return 4.6 * Math.exp(-d2 / 40)
}

const WILD: Species[] = ["Kiefer", "Sicheltanne", "Kiefer", "Ahorn", "Sicheltanne", "Kiefer"]

export const see: World = {
  id: "see",
  name: "See",
  pathX,
  height,
  treeSpot(offset, index, seed): V3 {
    const r = rng(seed ^ 0x5ee)
    const z = dayZ(offset) - 0.5 + r.range(-0.5, 0.5) - Math.min(index, 3) * 1.15
    const sh = shore(z)
    // The first trees of a day stand on the strip by the water, the first of them with its roots at the edge.
    // The rest go up the meadow on the left, behind the words.
    if (index < 4 && index !== 1) {
      const out = index === 0 ? sh - 0.3 : 1.8 + r.range(0, Math.max(0.2, sh - 3.0))
      return onGround(pathX(z) + out, z)
    }
    const lane = Math.floor(index / 2)
    return onGround(pathX(z) - (3.4 + lane * 2.6 + r.range(0, 1.1)), z)
  },
  lampSpot(offset): V3 {
    const z = dayZ(offset) - 4.1 // in the gap after the day's trees
    return onGround(pathX(z) + shore(z) + 2.0, z) // a post in the shallows, far enough out to stand beside the view
  },
  props() {
    const out: { kind: "log" | "post"; x: number; z: number; turn: number; length: number; radius: number; y?: number }[] = []
    const r = rng(717)
    for (let z = -11; z > -300; z -= 34 + r() * 14) {
      // A small wooden jetty from the bank out into the lake: pairs of posts, planks across.
      const x0 = pathX(z) + shore(z) - 0.6, len = 5 + r() * 2.5
      for (let d = 0; d <= len; d += 1.25) { for (const side of [-0.45, 0.45]) { const g = height(x0 + d, z + side); out.push({ kind: "post", x: x0 + d, z: z + side, turn: 0, length: LEVEL + 0.42 - g + 0.25, radius: 0.07 }) } }
      for (const side of [-0.38, 0.38]) out.push({ kind: "log", x: x0 + len / 2, z: z + side, turn: 0, length: len + 0.3, radius: 0.06, y: LEVEL + 0.33 })
      for (let d = 0.1; d <= len + 0.2; d += 0.2) out.push({ kind: "log", x: x0 + d, z, turn: Math.PI / 2 + (r() - 0.5) * 0.04, length: 1.05, radius: 0.045, y: LEVEL + 0.42 })
      // a few leaning mooring posts further out
      for (let k = 0; k < 3; k++) out.push({ kind: "post", x: x0 + len + 2 + r() * 6, z: z - 3 + r() * 6, turn: r() * 6, length: 1.4 + r() * 0.6, radius: 0.06 })
    }
    return out
  },
  wildSpot(i, r) {
    const size = r.range(0.95, 1.5)
    if (i % 10 === 3) { const k = (i - 3) / 10; return { species: (["Kiefer", "Ahorn", "Sicheltanne"] as Species[])[k], seed: 60 + k, x: 20 + k * 1.6 + r.range(-0.4, 0.4), z: -30 + (k - 1) * 2.2 + r.range(-0.5, 0.5), size: size * 0.9 } }
    const x = -r.range(13, 32)
    const z = -(i / 30) * 84 + r.range(-2, 2)
    return { species: WILD[i % WILD.length], seed: 40 + (i % 6), x, z, size }
  },
  // The lake keeps the moss garden's night and noon; its low sun is warmer and more golden over the water.
  stops: [
  stop(-20, "081430", "15294a", "34506a", "a4c0e8", 0.6, "5a7ab8", "26384c", 0.4, "3c5478", 0.95),
  stop(-9, "122450", "3a4c80", "c48a68", "a6bce0", 0.6, "7890d0", "56627a", 0.7, "a8826e", 0.76),
  stop(-2, "1f3c80", "6274a6", "f8a052", "ff8f40", 1.7, "96a2d0", "6e6c52", 0.74, "f49a5c", 0.66),
  stop(6, "4a7cb8", "c8bfa8", "f6c47c", "ffb35a", 2.6, "a8b6d4", "86784e", 0.64, "ffd49a", 0.62),
  stop(12, "3f7cc0", "a8c2c8", "eed6a2", "ffd08a", 2.7, "a2bcdc", "7f8452", 0.68, "ffe8c4", 0.56),
  stop(22, "3a80c4", "86c0dc", "cde4d6", "ffe4b0", 2.7, "a0c6ea", "7f9258", 0.72, "fff4e2", 0.50),
  stop(42, "2c74c4", "74b6e2", "bfe0ea", "fff0d0", 2.75, "a0ccf0", "7a9a5a", 0.74, "ffffff", 0.40),
],
  view: { up: 4.6, back: 10.6, look: 3.5, side: 6.5 },
  focusTurn: -0.95,
  skyScale: 0.5, // sky and its mirror image from one half-size picture
  focus: { pitch: -0.13, side: 0.08, lift: 0.55 }, // seated a little higher on the bank, so the rings on the water show // more water in the picture, the young tree a little right of the time
  // Zen: at the end of the jetty, just above the planks (over water, so a fixed height), looking out to the island.
  // Zen: at the end of the jetty, just above the planks (over water, so a fixed height), looking out to the island.
  zen: { x: 8.6, z: -11, y: 0.82, yaw: 36, pitch: -2, fov: 0.85 },
  // While one sits there, the jetty's end widens to the left into a small head of the same round planks, posts and beams
  // (seatProps), so its corner comes into the bottom right of the picture, clear of the time and the way up.
  seatProps() {
    const all = see.props!(), out: ReturnType<NonNullable<World["props"]>> = []
    // The planks of the jetty at z -11 (the seat's), and where it ends.
    const planks = all.filter((p) => p.kind === "log" && p.z === -11 && p.length === 1.05)
    const end = Math.max(...planks.map((p) => p.x)), y = planks[0].y!
    const edge = -12.0, head = 0.62 // the head's far side, and how far beyond the jetty's end it reaches
    // Each plank of the last stretch goes on across the head (a slightly thicker piece, so the two never flicker together).
    for (const p of planks) if (p.x > 8.0) out.push({ ...p, z: (edge - 11.45) / 2, length: -11.45 - edge, radius: 0.0455 })
    for (let x = end + 0.2; x <= end + head; x += 0.2) out.push({ kind: "log", x, z: (edge - 10.45) / 2, turn: Math.PI / 2 + (x * 7.1 % 1 - 0.5) * 0.04, length: -10.45 - edge, radius: 0.045, y })
    // A round edge beam lies over the planks' ends along the head's far side, so its edge is one clean line.
    out.push({ kind: "log", x: (8.0 + end + head) / 2, z: edge + 0.03, turn: 0, length: end + head - 8.0 + 0.1, radius: 0.05, y: y + 0.02 })
    // Beams under the head's edges, as under the jetty.
    out.push({ kind: "log", x: (7.9 + end + head) / 2, z: edge + 0.1, turn: 0, length: end + head - 7.9, radius: 0.06, y: LEVEL + 0.33 })
    out.push({ kind: "log", x: end + head - 0.08, z: (edge - 10.45) / 2, turn: Math.PI / 2, length: -10.45 - edge, radius: 0.06, y: LEVEL + 0.33 })
    // Posts along its edge (one where the jetty's own side would have ended, clear of the quote) and at its far corner, standing
    // a little above the planks like the jetty's own.
    for (const [x, z] of [[end, edge + 0.1], [end + head - 0.05, -10.55]]) {
      const g = height(x, z)
      out.push({ kind: "post", x, z, turn: 0, length: LEVEL + 0.42 - g + 0.25, radius: 0.07 })
    }
    return out
  },
  stones: { slabs: false, boulders: false },
  water: { level: LEVEL, waves: 0, deep: [0.006, 0.03, 0.035], shallow: [0.07, 0.10, 0.06] },
  sign: {
    // A wooden post with a small lantern on top, standing in the shallows.
    profile: [
      [0.0001, -0.4, 2], [0.065, -0.4, 2], [0.06, 1.28, 2], [0.11, 1.3, 2], [0.11, 1.34, 2], [0.085, 1.35, 1], [0.085, 1.53, 1],
      [0.11, 1.545, 2], [0.15, 1.575, 2], [0.13, 1.61, 2], [0.04, 1.68, 2], [0.025, 1.72, 2], [0.0001, 1.74, 2],
    ],
    sides: 6, wobble: 0.01, light: 1.8,
  },
  sound: { day: "see", night: "see-nacht" },
  glsl: {
    land: /* glsl */ `
const float LEVEL=-0.3;
float pathX(float z){ return 2.2*sin(z*0.07+0.3)+1.2*sin(z*0.13+1.1); }
float shore(float z){ return 5.2+0.9*sin(z*0.11+0.7)+0.5*sin(z*0.29); }
float island(vec2 p){ float iz=mod(p.y+72.0,84.0)-42.0, ix=p.x-pathX(p.y)-21.0; return 4.6*exp(-(ix*ix*0.7+iz*iz)/40.0); }
float land(vec2 p){
  float s=p.x-pathX(p.y), sh=shore(p.y);
  float l=max(0.0,-s-2.5);
  float base=0.32+0.18*sin(p.x*0.2+p.y*0.13)+0.12*sin(p.y*0.21-p.x*0.07)+l*l*0.02/(1.0+l*0.05)-0.08*exp(-s*s*0.9);
  float bank=base+(LEVEL-0.02-base)*smoothstep(sh-0.6,sh+0.2,s);
  float u=max(0.0,s-sh);
  return bank-2.6*smoothstep(0.0,10.0,u)-0.04*u+island(p);
}`,
    ground: /* glsl */ `
// A lush lakeside meadow, greener and softer than the moss.
vec3 meadow(vec2 p){
  float a=noise(p*0.19), b=noise(p*0.6+7.0);
  vec3 c=mix(vec3(0.10,0.20,0.045),vec3(0.17,0.27,0.06),a);
  return mix(c,vec3(0.23,0.30,0.07),smoothstep(0.6,0.85,b)*0.6);
}
float cushion(vec2 p){ return noise(p*1.15+4.0)*0.55+noise(p*4.2)*0.3+noise(p*11.0+2.0)*0.15; }
float drift(vec2 p){ return smoothstep(0.42,0.72,noise(p*0.24+17.0)+0.1*noise(p*1.1)); }
/** The path, the pebbles at the shore and the lake floor: nothing grows there. */
float trail(vec2 p){
  float d=abs(p.x-pathX(p.y)); float path=1.0-smoothstep(0.78,0.95,d+(noise(p*2.4)-0.5)*0.18);
  float wet=1.0-smoothstep(LEVEL+0.06,LEVEL+0.2,land(p)+(noise(p*1.7)-0.5)*0.08);
  return max(path,wet);
}`,
    surface: /* glsl */ `
vec3 surface(vec3 P, vec3 n, out vec3 bump, out float occ){
  float h=land(P.xz); float s=P.x-pathX(P.z);
  float d=abs(s); float path=1.0-smoothstep(0.78,0.95,d+(noise(P.xz*2.4)-0.5)*0.18);
  float cush=cushion(P.xz); float e=0.035;
  vec2 grad=vec2(cushion(P.xz+vec2(e,0.0))-cush,cushion(P.xz+vec2(0.0,e))-cush)/e;
  float green=(1.0-path)*(1.0-clearing(P.xz))*smoothstep(LEVEL+0.08,LEVEL+0.3,h);
  bump=normalize(n+vec3(-grad.x,0.0,-grad.y)*0.6*green);
  vec3 c=meadow(P.xz)*mix(0.75,1.08,smoothstep(0.18,0.78,cush));
  float far=smoothstep(24.0,42.0,distance(P.xz,eye.xz)); c=mix(c,meadow(P.xz)*1.35+vec3(0.02,0.025,0.0),far*0.7);
  // Trodden earth with a few stones pressed into it.
  vec3 peb=pebbles(P.xz*11.0);
  vec3 earth=mix(vec3(0.20,0.16,0.11),vec3(0.30,0.25,0.18),noise(P.xz*3.1))*(0.9+0.15*noise(P.xz*19.0));
  vec3 stone=mix(vec3(0.30,0.29,0.27),vec3(0.46,0.44,0.40),peb.z)*(0.8+0.3*(1.0-smoothstep(0.0,0.5,peb.x)));
  earth=mix(earth,stone,step(0.62,peb.z)*(1.0-smoothstep(0.25,0.38,peb.x))*0.9);
  c=mix(c,earth,path);
  // Rounded pebbles where the meadow meets the water, darker where they are wet, then the dark lake floor.
  vec3 sp=pebbles(P.xz*26.0);
  vec3 shingle=mix(vec3(0.27,0.26,0.23),vec3(0.50,0.48,0.43),sp.z)*(0.75+0.35*(1.0-smoothstep(0.0,0.55,sp.x)))*mix(0.5,1.0,smoothstep(0.02,0.12,sp.y));
  float wet=1.0-smoothstep(LEVEL-0.02,LEVEL+0.08,h);
  shingle*=mix(1.0,0.55,wet);
  float beach=1.0-smoothstep(LEVEL+0.14,LEVEL+0.34,h+(noise(P.xz*1.7)-0.5)*0.1);
  // a dark wet seam right at the water
  c*=mix(1.0,0.6,(1.0-smoothstep(LEVEL+0.0,LEVEL+0.08,h))*smoothstep(LEVEL-0.2,LEVEL,h));
  c=mix(c,shingle,beach);
  vec3 floorC=mix(vec3(0.09,0.08,0.05),vec3(0.05,0.06,0.04),smoothstep(LEVEL-0.1,LEVEL-1.5,h));
  c=mix(c,floorC,smoothstep(LEVEL-0.05,LEVEL-0.5,h));
  // Around a growing seed, a round bed of pebbles.
  float bed=clearing(P.xz+(noise(P.xz*7.0)-0.5)*0.05);
  if(bed>0.0){ // a soft bank of moss with a few round stones in it
    vec3 bp=pebbles(P.xz*9.0); float stone=(1.0-smoothstep(0.18,0.3,bp.x))*step(0.72,bp.z);
    vec3 moss=mix(vec3(0.09,0.16,0.04),vec3(0.18,0.26,0.07),noise(P.xz*3.0))*(0.85+0.3*noise(P.xz*17.0));
    vec3 st=mix(vec3(0.34,0.33,0.30),vec3(0.52,0.50,0.46),hash(floor(P.xz*9.0)))*(0.7+0.4*(1.0-smoothstep(0.0,0.25,bp.x)));
    c=mix(c,mix(moss,st,stone),bed); }
  occ=mix(1.0,0.75+0.35*cush,green);
  return c;
}`,
    water: /* glsl */ `
void waterSlope(vec3 p, float depth, inout vec2 g){}
/** The island mirrored in the lake: where the mirrored view ray meets it, the water shows its dark green instead of sky. */
void waterColour(vec3 p, float depth, float lit, inout vec3 body, inout float foam, inout float fres){
  float cz=p.z-(mod(p.z+72.0,84.0)-42.0); vec3 c=vec3(pathX(cz)+21.0,LEVEL,cz);
  vec3 v=normalize(p-eye.xyz); vec3 r=normalize(vec3(v.x,-v.y,v.z)+vec3(noise(p.xz*1.7+eye.w*0.2)-0.5,0.0,noise(p.xz*1.3-eye.w*0.15)-0.5)*0.05);
  // The island stands like a card facing you: the mirrored ray meets that card, and what the last picture showed
  // at that point is its mirror image. Vertical trunks stay vertical in the water.
  vec3 nrm=normalize(vec3(eye.x-c.x,0.0,eye.z-c.z)); float dn=dot(r,nrm); if(abs(dn)<1e-3) return;
  float t=dot(c-p,nrm)/dn; if(t<=0.0) return;
  vec3 h=p+r*t; vec3 side=vec3(-nrm.z,0.0,nrm.x);
  float lat=dot(h-c,side)/4.6, up=(h.y-LEVEL)/6.0;
  if(up<0.0||up>1.0) return;
  float edge=1.0-smoothstep(0.75,1.0,length(vec2(lat,up*0.9)));
  if(edge<=0.0) return;
  vec3 seen=sceneAt(h)*0.85;
  // Only where the picture shows island, not sky behind it: the sky there is brighter and bluer than leaves and grass.
  float sky=smoothstep(0.05,0.2,dot(seen,vec3(0.2,0.3,0.5))-dot(seen,vec3(0.5,0.4,0.1))*0.6);
  edge*=1.0-sky;
  body=mix(body,seen,edge); fres=mix(fres,0.04,edge*0.95);
}`,
    veil: /* glsl */ `float fogFloor(vec3 p){ return -0.3; }
/** Morning mist: low over the water while the sun is still low in the east, thinning as it climbs. */
float morningMist(){ return (1.0-smoothstep(-0.35,0.05,sun.x))*(1.0-smoothstep(0.18,0.5,sun.y))*(1.0-sun.w); }
vec3 veil(vec3 c, vec3 p){
  float k=morningMist(); if(k<=0.0) return c;
  float d=distance(p.xz,eye.xz);
  // (the veil also runs in the tree shaders, which have no noise functions: the wisps are slow sines)
  float low=1.0-smoothstep(-0.32,0.45+0.2*sin(p.x*0.11+p.z*0.07+eye.w*0.03)+0.15*sin(p.z*0.23-p.x*0.05),p.y);
  float wisp=0.6+0.25*sin(p.x*0.27+p.z*0.13+eye.w*0.05)+0.15*sin(p.z*0.41-p.x*0.19-eye.w*0.04);
  float m=k*low*smoothstep(3.0,22.0,d)*wisp*1.3;
  return mix(c,mix(fog.rgb,vec3(1.0,0.97,0.9)*length(fog.rgb)*0.9,0.35),clamp(m*0.6,0.0,0.55));
}`,
    grass: /* glsl */ `
/** Reeds in clumps along the water's edge, standing in the shallows. */
void blade(vec2 p, float isl, float rz, inout float h, inout vec3 base, inout vec3 tip){
  float g=land(p); float band=smoothstep(LEVEL-0.28,LEVEL-0.12,g)*(1.0-smoothstep(LEVEL+0.02,LEVEL+0.12,g));
  float clump=smoothstep(0.55,0.75,noise(p*0.45+3.0));
  if(band*clump>0.05){ h=max(h,(1.1+0.9*rz)*band*clump*(1.0-clearing(p))); base=vec3(0.05,0.08,0.03); tip=mix(vec3(0.24,0.26,0.10),vec3(0.38,0.27,0.12),step(0.7,rz)); }
  else { // on the meadow the tall drifts stay soft and light, so they do not read as rushes
    h*=mix(1.0,0.78,isl); tip=mix(tip,meadow(p)*1.6+vec3(0.04,0.05,0.0),isl*0.6); base=mix(base,meadow(p),isl*0.5); }
  // Seated by the water, the bank around the young tree is short turf, so the rings on the water stay in view.
  if(fogSun.w>0.0){ float dd=distance(p,vec2(ambT.w,ambB.w)); h*=mix(0.55,1.0,smoothstep(fogSun.w*1.2,fogSun.w*3.6,dd)); }
}`,
    horizon: /* glsl */ `
float peak(float b,float fi){ float k=1.0-abs(noise(vec2(b*(2.2+fi)+fi*9.0,fi+2.0))*2.0-1.0); float k2=1.0-abs(noise(vec2(b*(5.5+fi*2.0)+3.0,fi+6.0))*2.0-1.0); return (0.085-fi*0.03)*pow(k,2.2)+0.018*pow(k2,2.0); }
float ridge(float a,float f,float s){ return noise(vec2(a*f+s,s))*0.55+noise(vec2(a*f*2.3+s,s+4.0))*0.28+noise(vec2(a*f*5.1+s,s+9.0))*0.12; }
vec3 hills(vec3 c, vec3 d, float sd, float night, float warm){
  float y=d.y;
  // hills behind hills, the last two wooded
  float a=atan(d.x,-d.z); vec3 far=mix(uLow,uMid,0.62); vec3 nearC=ambB.rgb*vec3(0.10,0.26,0.17)+uMid*0.05+sunCol.rgb*vec3(0.012,0.022,0.008);
  for(int i=0;i<5;i++){
    float fi=float(i); float b=a+eye.x*0.0012*fi; float w=1.0-fi*0.17;
    float h=0.006+0.118*w*ridge(b,1.35+fi*0.9,fi*17.3+5.0)-0.004*fi;
    if(i<2) h+=peak(b,fi); // far peaks
    float trees=0.0; float hb=h;
    if(i>1){ float f=fi-1.0; float x=b*(95.0+70.0*f)*(1.0+0.02*f); for(int k=0;k<2;k++){ float id=floor(x); float t=hash(vec2(id,fi+float(k)*7.0)); float u=abs(fract(x)-0.5)*2.0; trees=max(trees,(1.0-u*mix(1.25,1.0,t))*(0.35+0.65*t)*step(0.18,t)); x=x*1.0+0.47; } h+=max(trees,0.0)*0.0105/f*mix(1.0,1.5,noise(vec2(b*9.0,fi))); }
    float m=smoothstep(-0.0009,0.0009,h-y);
    float slope=i<2?(peak(b+0.004,fi)-peak(b-0.004,fi))/0.008:0.0; // the far peaks get a lit and a shaded flank
    float depth=pow((fi+0.45)/4.7,1.15); vec3 hc=mix(far,nearC,depth);
    hc*=1.0+0.16*(fbm(vec2(b*26.0,y*90.0+fi*5.0))-0.5)*(0.5+depth);
    if(i<2){ hc*=1.0+clamp(-slope*sign(uSunDir.x+0.001)*0.12,-0.2,0.2)*(1.0-night*0.7); hc=mix(hc,hc*vec3(0.92,0.98,1.1),0.5); } hc=mix(hc,hc*vec3(1.16,1.10,0.86),smoothstep(0.4,0.8,noise(vec2(b*5.0+fi*3.0,y*18.0)))*0.5);
    float mist=smoothstep(hb+0.004,hb-0.045,y)*(0.82-fi*0.09)*(0.75+0.5*(noise(vec2(b*6.0-eye.w*0.01,fi*3.0+y*20.0))-0.3));
    hc=mix(hc,mix(fog.rgb,fogSun.rgb,pow(sd,5.0)*0.7*warm),clamp(mist,0.0,0.95)); c=mix(c,hc,m);
  }
  return c;
}

vec3 horizon(vec3 c, vec3 d, float sd, float night, float warm){
  if(d.y>=0.0) return hills(c,d,sd,night,warm);
  // Below the horizon, past the end of the water mesh: the lake goes on and mirrors the far shore.
  vec3 m=vec3(d.x,-d.y,d.z); vec3 sky=mix(uLow,uMid,0.5);
  vec3 refl=hills(sky,m,sd,night,warm)*0.82;
  float morn=(1.0-smoothstep(-0.35,0.05,sun.x))*(1.0-smoothstep(0.18,0.5,sun.y))*(1.0-sun.w);
  return mix(refl,mix(fog.rgb,fogSun.rgb,pow(sd,5.0)*0.7*warm),0.35+0.5*morn);
}
`,
  },
}
