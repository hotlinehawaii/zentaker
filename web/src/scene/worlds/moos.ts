// The moss garden: a gravel path with stepping stones through moss and drifts of ornamental grass,
// slim stone lanterns, wooded hills and far peaks in the haze. The first world, and the pattern for the others.
import { dayZ, onGround } from "../land.ts"
import { stop } from "../light.ts"
import { rng, type V3 } from "../math.ts"
import type { World } from "../world.ts"
import type { Species } from "../../grove.ts"

const pathX = (z: number) => 1.5 * Math.sin(z * 0.125 + 0.4) + 4.4 * Math.sin(z * 0.053 + 0.5)

function height(x: number, z: number): number {
  const away = Math.abs(x - pathX(z))
  const bank = Math.max(0, away - 3)
  return (
    0.34 * Math.sin(x * 0.21 + z * 0.13) + 0.26 * Math.sin(z * 0.19 - x * 0.09) + (bank * bank * 0.016) / (1 + bank * 0.07) - 0.1 * Math.exp(-away * away * 0.9)
  )
}

const WILD: { species: Species; seed: number }[] = [
  { species: "Kiefer", seed: 11 }, { species: "Bambus", seed: 12 }, { species: "Sicheltanne", seed: 13 }, { species: "Kiefer", seed: 15 }, { species: "Bambus", seed: 16 }, { species: "Kiefer", seed: 17 },
]

export const moos: World = {
  id: "moos",
  name: "Moosgarten",
  pathX,
  height,
  treeSpot(offset, index, seed): V3 {
    const r = rng(seed ^ 0x51ed)
    // Mostly on the right bank, leaving the left open for sky and words.
    const right = index % 3 !== 1
    const lane = Math.floor(index / 2)
    const z = dayZ(offset) - 1.3 + r.range(-0.9, 0.9) - (index % 2) * 0.9
    const out = right ? 2.8 + lane * 2.9 + r.range(0, 0.9) : 3.5 + lane * 2.8 + r.range(0, 1.1)
    return onGround(pathX(z) + (right ? out : -out), z)
  },
  lampSpot(offset): V3 {
    const z = dayZ(offset) - 2.2 // a little ahead of the day, so the nearest lamp stands in the picture
    return onGround(pathX(z) + (offset % 2 === 0 ? 1.15 : -1.15), z)
  },
  wildSpot(i, r) {
    const w = WILD[i % WILD.length]
    const size = r.range(0.95, 1.5)
    const x = (i % 2 ? 1 : -1) * r.range(14, 30)
    const z = -(i / 30) * 84 + r.range(-2, 2)
    return { ...w, x, z, size }
  },
  // Cool jade by day, slate and copper at dusk, deep indigo at night.
  stops: [
  stop(-20, "081430", "15294a", "34506a", "a4c0e8", 0.6, "5a7ab8", "26384c", 0.4, "3c5478", 0.95),
  stop(-9, "122450", "3a4c80", "c48a68", "a6bce0", 0.6, "7890d0", "56627a", 0.7, "a8826e", 0.76),
  stop(-2, "1f3c80", "5d74a8", "f59c56", "ff9450", 1.5, "92a2d4", "68705a", 0.76, "f29a64", 0.68),
  stop(6, "4a84bc", "a6c4cc", "f3d09a", "ffc47e", 2.5, "a4bede", "7c7a56", 0.66, "ffdcb0", 0.72),
  stop(18, "3a80c4", "86c0dc", "cde4d6", "ffe4b0", 2.7, "a0c6ea", "7f9258", 0.72, "fff4e2", 0.52),
  stop(42, "2c74c4", "74b6e2", "bfe0ea", "fff0d0", 2.75, "a0ccf0", "7a9a5a", 0.74, "ffffff", 0.40),
],
  view: { up: 4.9, back: 10.6, look: 3.9 },
  focusTurn: 0,
  stones: { slabs: true, boulders: true },
  water: null,
  sound: { day: "blaetter", night: "grillen" },
  glsl: {
    land: /* glsl */ `
float pathX(float z){ return 1.5*sin(z*0.125+0.4)+4.4*sin(z*0.053+0.5); }
float land(vec2 p){
  float away = abs(p.x-pathX(p.y)); float bank = max(0.0, away-3.0);
  return 0.34*sin(p.x*0.21+p.y*0.13)+0.26*sin(p.y*0.19-p.x*0.09)+bank*bank*0.016/(1.0+bank*0.07)-0.1*exp(-away*away*0.9);
}
`,
    ground: /* glsl */ `
// Moss: deep and velvety, lighter where it catches more sun, with warmer worn patches.
vec3 meadow(vec2 p){
  // Three mosses side by side: deep star moss, cushion moss, and pale yellow-green carpet moss in drifts.
  float a=noise(p*0.21), b=noise(p*0.55+7.0), k=noise(p*0.33+31.0);
  vec3 c=mix(vec3(0.11,0.19,0.05),vec3(0.16,0.25,0.06),a);
  c=mix(c,vec3(0.21,0.29,0.055),smoothstep(0.58,0.82,b)*0.75);
  return mix(c,vec3(0.06,0.13,0.05),smoothstep(0.55,0.85,k)*0.3);
}
/** Where the ornamental grass grows in drifts above the moss. */
float cushion(vec2 p){ return noise(p*1.15+4.0)*0.55+noise(p*4.2)*0.3+noise(p*11.0+2.0)*0.15; }
float drift(vec2 p){ return smoothstep(0.42,0.72,noise(p*0.24+17.0)+0.1*noise(p*1.1)); }
float trail(vec2 p){ float d=abs(p.x-pathX(p.y)); return 1.0-smoothstep(0.86,1.02,d+(noise(p*2.4)-0.5)*0.16); }
`,
    surface: /* glsl */ `
vec3 surface(vec3 P, vec3 n, out vec3 bump, out float occ){
  float m=trail(P.xz);
  // Moss grows in soft cushions: lighter on their tops, darker in the seams between them.
  // Moss grows in soft cushions. Their height bends the light, so each one has a lit crown and a dark seam.
  float cush=cushion(P.xz); float e=0.035;
  vec2 grad=vec2(cushion(P.xz+vec2(e,0.0))-cush,cushion(P.xz+vec2(0.0,e))-cush)/e;
  float mossy=(1.0-m)*(1.0-clearing(P.xz));
  bump=normalize(n+vec3(-grad.x,0.0,-grad.y)*0.9*mossy);
  vec3 c=meadow(P.xz)*mix(0.72,1.08,smoothstep(0.18,0.78,cush));
  c=mix(c,c*vec3(1.3,1.25,0.7),smoothstep(0.62,0.9,cush)*0.55); // sunlit tips turn yellow-green
  c*=0.95+0.08*noise(P.xz*23.0); // no finer detail than the grass can hide: it would shimmer while you walk // fine fronds catching light
  float g=noise(P.xz*9.0)*0.5+noise(P.xz*23.0)*0.5;
  // Beyond the travelling grass the ground takes the grass's own colour, so no edge shows where blades end.
  float far=smoothstep(24.0,42.0,distance(P.xz,eye.xz)); c=mix(c,meadow(P.xz)*1.35+vec3(0.02,0.025,0.0),far*0.7*(1.0-m));
  // Gravel: single pebbles, each with its own tone and a little light on its top.
  vec3 peb=pebbles(P.xz*54.0); float grit=peb.z;
  float top=1.0-smoothstep(0.0,0.55,peb.x);
  vec3 stoneTone=mix(vec3(0.33,0.325,0.305),vec3(0.52,0.505,0.465),grit); stoneTone=mix(stoneTone,vec3(0.56,0.50,0.42),step(0.82,grit)*0.6);
  vec3 gravel=stoneTone*(0.78+0.3*top)*mix(0.55,1.0,smoothstep(0.02,0.12,peb.y))*(0.9+0.1*g);
  // Raked in long lines along the path, and in rings around every stepping stone.
  float across=P.x-pathX(P.z); float lines=sin(across*30.0);
  float i0=floor(-P.z/0.98+0.5), ring=9.0;
  for(int k=-1;k<=1;k++){ float i=i0+float(k); float cz=-i*0.98; vec2 cc=vec2(pathX(cz)+(mod(i,2.0)>0.5?0.16:-0.16),cz); ring=min(ring,distance(P.xz,cc)); }
  float rake=mix(cos(ring*32.0),lines,smoothstep(0.5,0.72,ring));
  gravel*=mix(0.72,1.08,smoothstep(-0.6,0.6,rake));
  // A border of dark cobbles where the gravel meets the moss.
  float edge=smoothstep(0.04,0.22,m)*(1.0-smoothstep(0.6,0.82,m));
  vec3 cob=pebbles(P.xz*9.0); vec3 cobble=mix(vec3(0.16,0.17,0.16),vec3(0.30,0.30,0.28),cob.z)*(0.7+0.45*(1.0-smoothstep(0.0,0.6,cob.x)))*mix(0.35,1.0,smoothstep(0.03,0.15,cob.y));
  cobble=mix(cobble,vec3(0.08,0.16,0.04),smoothstep(0.5,0.8,noise(P.xz*5.0))*0.6);
  c=mix(c,gravel,smoothstep(0.55,0.75,m)); c=mix(c,cobble,edge*0.95);
  // Around a growing seed the gravel is raked in rings, and the rings spread as the time runs.
  float bed=clearing(P.xz+(noise(P.xz*7.0)-0.5)*0.04);
  if(bed>0.0){ float d=distance(P.xz,vec2(ambT.w,ambB.w)); float rings=0.5+0.5*cos(d*22.0);
    vec3 raked=mix(vec3(0.40,0.395,0.37),vec3(0.60,0.585,0.54),grit)*(0.78+0.3*top)*mix(0.55,1.0,smoothstep(0.02,0.12,peb.y))*mix(0.68,1.1,smoothstep(0.15,0.85,rings));
    c=mix(c,raked,bed); }
  occ=mix(1.0,0.75+0.35*cush,mossy);
  return c;
}
`,
    veil: /* glsl */ `float fogFloor(vec3 p){ return 0.0; }
vec3 veil(vec3 c, vec3 p){ return c; }`,
    grass: /* glsl */ `void blade(vec2 p, float isl, float rz, inout float h, inout vec3 base, inout vec3 tip){}`,
    horizon: /* glsl */ `
float peak(float b,float fi){ float k=1.0-abs(noise(vec2(b*(2.2+fi)+fi*9.0,fi+2.0))*2.0-1.0); float k2=1.0-abs(noise(vec2(b*(5.5+fi*2.0)+3.0,fi+6.0))*2.0-1.0); return (0.085-fi*0.03)*pow(k,2.2)+0.018*pow(k2,2.0); }
float ridge(float a,float f,float s){ return noise(vec2(a*f+s,s))*0.55+noise(vec2(a*f*2.3+s,s+4.0))*0.28+noise(vec2(a*f*5.1+s,s+9.0))*0.12; }
vec3 horizon(vec3 c, vec3 d, float sd, float night, float warm){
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
`,
  },
}
