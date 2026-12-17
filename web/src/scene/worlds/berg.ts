// Der Berg: today sits on a rounded summit, every older day lies a little lower on a ridge that runs
// down in wide bends toward a sea of clouds. About the last two weeks stand above the clouds; older days
// lie in the mist. Far peaks rise out of the cloud sea. The ridge falls away steeply on both sides, so
// the clouds are always close, while the path itself descends gently and the view stays steady.
import type { Species } from "../../grove.ts"
import { stop, type Stop } from "../light.ts"
import { rng, type V3 } from "../math.ts"
import type { World } from "../world.ts"

const DAY = 4.6
const dayZ = (offset: number) => -offset * DAY

/** Height of the top of the cloud sea. The summit is at 0; day 15 or so reaches the clouds. */
export const CLOUD = -11.5

// ---- the land (land() in GLSL below is the same, number for number)

/** A soft ramp: 0 well before t = 0, t well after it, rounded over r. */
const ramp = (t: number, r: number) => (t + Math.sqrt(t * t + r * r)) / 2
/** GLSL smoothstep(0, 1, x). */
const smooth01 = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t) }
const SLOPE = 0.16
const TOP = ramp(-5, 6)

const pathX = (z: number) => 6.4 * Math.sin(z * 0.075 + 0.3) + 1.2 * Math.sin(z * 0.16 + 1.2) - 2.97

function height(x: number, z: number): number {
  const a = x - pathX(z), aa = Math.abs(a)
  const down = SLOPE * (ramp(-5 - z, 6) - TOP) // a level summit around today; beyond it the ridge descends evenly with the days
  const back = 0.35 * ramp(z - 18, 5) // and falls away behind it
  const k = Math.max(0, aa - 2.6)
  const kup = 0.45 + 0.55 * smooth01((Math.abs(z + 2) - 6) / 10) // around today the top is a broad, almost level dome
  const flank = kup * (a > 0 ? 0.85 : 1.2) * 0.032 * k * k / (1 + 0.012 * k) // steep on both sides, a little gentler on the right
  const roll = 0.3 * Math.sin(x * 0.19 + z * 0.13) + 0.22 * Math.sin(z * 0.23 - x * 0.1)
  return -down - back - flank + roll - 0.08 * Math.exp(-aa * aa * 0.9)
}
const onGround = (x: number, z: number): V3 => [x, height(x, z), z]

function treeSpot(offset: number, index: number, seed: number): V3 {
  const r = rng(seed ^ 0x51ed)
  // On small shelves of the ridge, mostly to the right; the left stays open for the sky and the words.
  const right = index % 3 !== 1
  const lane = Math.floor(index / 2)
  const z = dayZ(offset) - 1.3 + r.range(-0.9, 0.9) - (index % 2) * 0.9
  const open = Math.max(0, 3 - offset) * 1.1 // the last days stand back further, so the summit is a free place with the view open
  const out = (right ? 3.6 + lane * 2.6 + r.range(0, 0.8) : 5.5 + lane * 2.5 + r.range(0, 0.9)) + open // off the path: the summit and the view down the ridge stay open
  return onGround(pathX(z) + (right ? out : -out), z)
}

function lampSpot(offset: number): V3 {
  const z = dayZ(offset) + 0.8 // just behind the day's trees, so it never stands between the seat and the view
  return onGround(pathX(z) + 1.55, z) // always on the right, so the seat looks past them over the open left flank
}

/** Mountain pines and firs on the shoulders, lower and fewer on the left. */
const WILD: Species[] = ["Kiefer", "Sicheltanne", "Kiefer", "Kiefer", "Sicheltanne", "Kiefer"]
function wildSpot(i: number, r: () => number) {
  const rr = (a: number, b: number) => a + (b - a) * r()
  const right = i % 3 !== 0
  return {
    species: WILD[i % WILD.length], seed: 41 + (i % 6),
    x: (right ? 1 : -1) * rr(right ? 8.5 : 11, right ? 14 : 16), z: -(i / 30) * 84 + rr(-2, 2), size: rr(0.6, 0.95),
  }
}

// ---- light: thin, clear air; deep blue by day, alpenglow at dusk, a bright cloud sea under the moon

const STOPS: Stop[] = [
  stop(-20, "050c26", "101e44", "2c405e", "a4c0e8", 0.6, "5470b4", "22304a", 0.42, "4a5f86", 0.7),
  stop(-9, "101c4a", "35407a", "b87a78", "a6bce0", 0.6, "7286cc", "50586e", 0.7, "c88f8a", 0.55),
  stop(-2, "1a3478", "5a6aa6", "f2967a", "ff8a5a", 1.5, "8c98d0", "6c6660", 0.76, "ffa684", 0.5),
  stop(10, "3466ac", "c0aec4", "f6be8c", "ffaa5c", 2.7, "98a8d8", "806c58", 0.64, "ffcf9c", 0.34),
  stop(16, "2462b4", "74a8dc", "cadceb", "ffdca0", 2.8, "98c0ea", "7c8a62", 0.72, "fff2dc", 0.34),
  stop(42, "1450b0", "5a98dc", "b0d2ee", "fff2d6", 2.85, "98c4f0", "788e5e", 0.74, "ffffff", 0.26),
]

// ---- GLSL

const n = (v: number) => v.toFixed(5)

const LAND = /* glsl */ `
float bgRamp(float t,float r){ return (t+sqrt(t*t+r*r))*0.5; }
float pathX(float z){ return 6.4*sin(z*0.075+0.3)+1.2*sin(z*0.16+1.2)-2.97; }
float land(vec2 p){
  float a=p.x-pathX(p.y); float aa=abs(a);
  float down=${n(SLOPE)}*(bgRamp(-5.0-p.y,6.0)-${n(TOP)}); float back=0.35*bgRamp(p.y-18.0,5.0);
  float k=max(0.0,aa-2.6); float kup=0.45+0.55*smoothstep(0.0,1.0,(abs(p.y+2.0)-6.0)/10.0); float flank=kup*(a>0.0?0.85:1.2)*0.032*k*k/(1.0+0.012*k);
  float roll=0.3*sin(p.x*0.19+p.y*0.13)+0.22*sin(p.y*0.23-p.x*0.1);
  return -down-back-flank+roll-0.08*exp(-aa*aa*0.9);
}
`

const GROUND = /* glsl */ `
// Alpine turf: short grey-green grass with straw-coloured drifts and patches of heather.
vec3 meadow(vec2 p){
  float a=noise(p*0.19), b=noise(p*0.6+7.0), k=noise(p*0.31+31.0);
  vec3 c=mix(vec3(0.08,0.16,0.045),vec3(0.14,0.23,0.06),a);
  c=mix(c,vec3(0.25,0.23,0.10),smoothstep(0.55,0.85,b)*0.7);
  return mix(c,vec3(0.15,0.085,0.085),smoothstep(0.6,0.88,k)*0.45);
}
float cushion(vec2 p){ return noise(p*1.15+4.0)*0.55+noise(p*4.2)*0.3+noise(p*11.0+2.0)*0.15; }
float drift(vec2 p){ return smoothstep(0.45,0.75,noise(p*0.27+17.0)+0.1*noise(p*1.1)); }
/** Bare rock breaking through the turf, more of it away from the path where the ridge falls off. */
float bgRock(vec2 p){ float a=abs(p.x-pathX(p.y));
  return smoothstep(0.7,0.8,noise(p*0.13+3.0)*0.62+noise(p*0.41+9.0)*0.28+noise(p*1.3)*0.1-0.22*(1.0-smoothstep(3.0,9.0,a))); } // outcrops away from the path
float bgPath(vec2 p){ float d=abs(p.x-pathX(p.y)); return (1.0-smoothstep(0.95,1.18,d+(noise(p*2.4)-0.5)*0.24))*(1.0-smoothstep(-1.5,2.0,p.y+(noise(p*1.7)-0.5)*1.2)); } // the path ends at today: beyond it the summit is untrodden
float trail(vec2 p){ return max(bgPath(p),bgRock(p)); }
`

const SURFACE = /* glsl */ `
vec3 surface(vec3 p, vec3 n, out vec3 bump, out float occ){
  vec2 q=p.xz; occ=1.0;
  float path=bgPath(q), rock=bgRock(q), bedK=max(clearing(q+(noise(q*7.0)-0.5)*0.05),fogSun.w>0.0?1.0-smoothstep(1.3,1.9,distance(q,vec2(ambT.w,ambB.w))+(noise(q*6.0)-0.5)*0.15):0.0);
  // Turf in small cushions, each with a lit top and a dark seam, as in the moss garden.
  float cush=cushion(q); float e=0.035;
  vec2 grad=vec2(cushion(q+vec2(e,0.0))-cush,cushion(q+vec2(0.0,e))-cush)/e;
  float soft=(1.0-path)*(1.0-rock)*(1.0-bedK);
  vec3 c=meadow(q)*mix(0.72,1.08,smoothstep(0.18,0.78,cush));
  c=mix(c,c*vec3(1.25,1.2,0.75),smoothstep(0.62,0.9,cush)*0.5);
  c*=0.95+0.08*noise(q*23.0);
  // Beyond the travelling grass the turf takes the grass's own colour, so no edge shows where blades end.
  float far=smoothstep(24.0,42.0,distance(q,eye.xz)); c=mix(c,meadow(q)*1.35+vec3(0.02,0.022,0.0),far*0.7*soft);
  // Each material is only worked out where it shows: rock, path and its edge are small parts of the picture.
  vec2 rgrad=vec2(0.0);
  if(rock>0.002){
    // Granite: grey, layered, cracked into big blocks, with pale lichen.
    float layers=noise(vec2(q.x*0.35+q.y*0.2,p.y*3.2))*0.6+noise(vec2(q.x*1.3,p.y*9.0+q.y*0.4))*0.4;
    float n0=noise(q*1.7);
    vec3 granite=mix(vec3(0.20,0.195,0.185),vec3(0.40,0.39,0.365),n0*0.6+layers*0.4);
    vec3 cr=pebbles(q*2.6); granite*=mix(0.45,1.0,smoothstep(0.015,0.09,cr.y))*(0.85+0.25*cr.z);
    vec3 blocks=pebbles(q*0.7+vec2(p.y*0.3,0.0)); granite*=mix(0.35,1.0,smoothstep(0.02,0.14,blocks.y))*(0.7+0.5*blocks.z);
    granite=mix(granite,vec3(0.43,0.44,0.31),smoothstep(0.6,0.8,noise(q*3.7+9.0))*0.45);
    rgrad=vec2(noise(q*1.7+vec2(0.05,0.0))-n0,noise(q*1.7+vec2(0.0,0.05))-n0)/0.05;
    c=mix(c,granite,rock);
  }
  float edge=smoothstep(0.05,0.25,path)*(1.0-smoothstep(0.55,0.8,path))*(1.0-rock);
  if(path>0.5){
    // The path: trodden earth and grit with stones set into it.
    vec3 peb=pebbles(q*34.0); float top=1.0-smoothstep(0.0,0.55,peb.x);
    vec3 earth=mix(vec3(0.22,0.18,0.14),vec3(0.38,0.33,0.26),noise(q*2.6))*(0.85+0.25*noise(q*17.0));
    vec3 grit=mix(vec3(0.27,0.26,0.24),vec3(0.46,0.44,0.40),peb.z)*(0.75+0.3*top)*mix(0.6,1.0,smoothstep(0.02,0.12,peb.y));
    earth=mix(earth,grit,smoothstep(0.35,0.7,noise(q*5.0+3.0))*0.75);
    c=mix(c,earth,smoothstep(0.5,0.75,path));
  }
  if(edge>0.002){
    // small stones along its edge
    vec3 cob=pebbles(q*8.0); vec3 stones=mix(vec3(0.18,0.18,0.17),vec3(0.36,0.355,0.33),cob.z)*(0.7+0.45*(1.0-smoothstep(0.0,0.6,cob.x)))*mix(0.35,1.0,smoothstep(0.03,0.15,cob.y));
    c=mix(c,stones,edge*0.85);
  }
  // Around a growing seed: a ring of moss and cushion flowers that widens with the time.
  if(bedK>0.0){
    // A widening ring of round moss cushions, each a little dome with a dark seam around it; moss campion, gentian
    // and white stars flower on some of them.
    // heaps of moss from layered noise: round, of every size, no cells
    float hA=noise(q*6.5+vec2(3.1,7.7)), hB=noise(q*13.0+1.3), hC=noise(q*27.0+5.0);
    float heap=hA*0.55+hB*0.3+hC*0.15;
    float dome=smoothstep(0.35,0.75,heap);
    float seam=smoothstep(0.25,0.45,heap);
    vec3 cell=vec3(0.0,0.0,hash(floor(q*6.5+vec2(3.1,7.7))));
    vec2 dg=vec2(noise((q+vec2(0.02,0.0))*6.5+vec2(3.1,7.7))-hA,noise((q+vec2(0.0,0.02))*6.5+vec2(3.1,7.7))-hA)/0.02*0.5;
    float m=cushion(q*9.0);
    vec3 moss=mix(vec3(0.035,0.085,0.02),vec3(0.16,0.27,0.055),dome*0.65+m*0.35)*(0.88+0.2*noise(q*60.0));
    moss=mix(moss,moss*vec3(1.15,1.1,0.7),smoothstep(0.75,1.0,dome)*0.5); // sunlit tops
    float bloom=step(0.38,cell.z); // flowers only on some cushions
    vec3 f=pebbles(q*19.0); float star=(1.0-smoothstep(0.16,0.32,f.x))*bloom*smoothstep(0.15,0.55,dome);
    vec3 petal=cell.z<0.72?mix(vec3(0.8,0.16,0.46),vec3(0.95,0.42,0.66),f.z):cell.z<0.88?vec3(0.1,0.22,0.85):vec3(0.95,0.95,0.92);
    moss=mix(moss,petal*(0.85+0.3*(1.0-smoothstep(0.0,0.2,f.x))),star*0.9);
    moss*=mix(0.5,1.0,seam)*mix(0.75,1.05,dome); // dark seams between bright cushions
    c=mix(c,moss,bedK);
    grad=mix(grad,dg*0.9*seam,bedK); soft=max(soft,bedK);
    occ=mix(occ,mix(0.6,1.0,seam*dome),bedK);
  }
  bump=normalize(n+vec3(-grad.x,0.0,-grad.y)*0.8*soft+vec3(-rgrad.x,0.0,-rgrad.y)*0.35*rock*(1.0-path));
    return c;
}
`

/** The cloud sea, shared by the sky (horizon) and the land (veil). Every name carries "bg" (Berg) so nothing clashes,
 *  and it brings its own noise: some shaders that use the veil have no NOISE of their own. Only the shared light (G) is read,
 *  so sky and land agree on every colour. */
const CLOUDS = /* glsl */ `
const float bgCloudTop=${n(CLOUD)};
// Integer hash "lowbias32" by Chris Wellons (hash-prospector, Unlicense), on the bits of the two coordinates.
uint bgLb(uint x){ x^=x>>16; x*=0x7feb352du; x^=x>>15; x*=0x846ca68bu; x^=x>>16; return x; }
float bgH(vec2 p){ uvec2 u=floatBitsToUint(p+0.0); return float(bgLb(u.x^bgLb(u.y+0x9e3779b9u))>>8)*(1.0/16777216.0); }
float bgN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(bgH(i),bgH(i+vec2(1,0)),f.x),mix(bgH(i+vec2(0,1)),bgH(i+vec2(1,1)),f.x),f.y); }
float bgF(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ s+=a*bgN(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=0.5; } return s; }
/** The ground under the path, for the haze to count height from. */
float bgFloor(float z){ float t=-5.0-z; return -${n(SLOPE)}*((t+sqrt(t*t+36.0))*0.5-${n(TOP)}); }
/** The shape of the cloud tops, cheap: rounded billows 0..1, the sea's surface lies at bgBase+bgLift*this. */
const float bgBase=bgCloudTop-8.0; const float bgLift=17.0;
/** Round domes: the tallest of the cells' puffs around a place, each a half sphere of its own size. */
float bgDomes(vec2 q){
  vec2 i=floor(q), f=fract(q); float h=0.0;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec2 o=vec2(x,y); vec2 c=o+0.2+0.6*vec2(bgH(i+o),bgH(i+o+19.0))-f; float r=0.55+0.5*bgH(i+o+7.0);
    float d=dot(c,c)/(r*r); h=max(h,sqrt(max(1.0-d,0.0))*r);
  }
  return h;
}
float bgHump(vec2 P){
  vec2 q=P*0.016+vec2(eye.w*0.0012,eye.w*0.0004);
  float swell=bgN(q*0.35+2.0); // wide swells carry the heaps
  float h=bgDomes(q)*0.5+bgDomes(q*2.7+5.3)*0.22+bgDomes(q*0.32+9.1)*0.3+swell*0.18;
  return clamp(h*0.95-0.08,0.0,1.0);
}
/** The same without the small heaps, for finding where a ray meets the sea (the small heaps only shade). */
float bgHumpLo(vec2 P){
  // rounded heaps from folded noise: the creases are the gaps between the clouds, the rest swells up round
  vec2 q=P*0.016+vec2(eye.w*0.0012,eye.w*0.0004);
  float a=1.0-abs(bgN(q)*2.0-1.0), b=1.0-abs(bgN(q*0.32+9.1)*2.0-1.0), s=bgN(q*2.6+4.0);
  return clamp(sqrt(a)*0.42+sqrt(b)*0.45+s*0.13,0.0,1.0); // broad swells carry the heaps: relief even far out
}
/** Billows of the cloud tops: their height (0..1) at a place on the sea. */
float bgBillow(vec2 P){
  vec2 w=vec2(eye.w*0.06,eye.w*0.015);
  vec2 q=P*0.022+w*0.02; vec2 warp=vec2(bgF(q*0.7+5.0),bgF(q*0.7+11.0));
  float big=bgF(q+warp*0.9); float small=bgF(P*0.085+warp*2.0+w*0.03);
  return clamp(big*0.7+small*0.12+bgHump(P)*0.35-0.1,0.0,1.0);
}
vec3 bgCloudCol(vec2 P, vec3 d){
  float far=smoothstep(120.0,700.0,distance(P,eye.xz));
  vec2 toSun=normalize(sun.xz+vec2(0.0001));
  float fine=mix(bgF(P*0.07+vec2(eye.w*0.02,0.0)),0.5,far); // soft texture on the heaps, gone in the distance
  float h=bgHumpLo(P)+(fine-0.5)*0.1, h2=bgHumpLo(P+toSun*6.0);
  float lit=clamp(0.62+(h-h2)*2.6+(h-0.5)*0.55,0.0,1.0); // the sides turned to the sun are bright, the far sides in shade
  float day=clamp(sun.y*2.5+0.3,0.0,1.0);
  vec3 shade=mix(ambB.rgb*0.6+ambT.rgb*0.55,ambT.rgb*0.95,0.5)*mix(0.82,1.0,h);
  vec3 bright=ambT.rgb*0.6+sunCol.rgb*0.27*day; // kept below white, so the tone curve leaves the shading of the heaps visible
  vec3 c=mix(shade,bright,smoothstep(0.15,0.95,lit));
  float s=pow(max(dot(d,sun.xyz),0.0),8.0);
  return c+fogSun.rgb*s*0.45*(0.5+0.5*lit)+sunCol.rgb*vec3(1.0,0.75,0.6)*pow(lit,6.0)*0.12*day;
}
vec3 bgSeaCol(vec3 P, vec3 d, float t);
/** Mornings up here are clear and cold: blue in everything that does not face the sun, gold only toward it.
 *  The shared light is the same for morning and evening at one height of the sun; this sets them apart. */
vec3 bgEvening(vec3 c, vec3 d){
  float m=smoothstep(0.25,0.5,sun.x)*smoothstep(0.42,0.1,sun.y)*smoothstep(-0.02,0.06,sun.y)*(1.0-sun.w); // only while the sun is still up: dusk stays cool
  if(m<=0.0) return c;
  float l=dot(c,vec3(0.3,0.59,0.11));
  float g=pow(max(dot(d,sun.xyz),0.0),3.0);
  vec3 warm=c*vec3(1.22,0.96,0.74)*(1.0+0.15*g); // gold toward the sun
  warm=mix(warm,mix(vec3(l),warm,1.25),0.6); // and richer colour
  return mix(c,max(warm,vec3(0.0)),m*0.6);
}
vec3 bgMorning(vec3 c, vec3 d){
  float m=smoothstep(0.24,0.06,sun.x)*smoothstep(0.5,0.08,sun.y)*(1.0-sun.w);
  if(m<=0.0) return c;
  float g=pow(max(dot(d,sun.xyz),0.0),60.0);
  float l=dot(c,vec3(0.3,0.59,0.11));
  vec3 cold=mix(vec3(l),c,0.7)*vec3(0.68,0.88,1.28);
  cold=mix(cold,cold*cold/max(l,0.05)*1.1,0.4); // clearer air: a little more contrast
  return mix(c,cold,m*0.85*(1.0-g))+sunCol.rgb*vec3(1.0,0.8,0.5)*g*m*0.05;
}
/** The sea as seen along a ray from the eye: marched from where the ray reaches the tops of the billows to where it
 *  reaches their feet. The sky and the land both ask this, so where land sinks into the sea no edge shows. */
vec3 bgSeaT(vec3 d, out float tHit);
vec3 bgSea(vec3 d){ float t; return bgSeaT(d,t); }
vec3 bgSeaT(vec3 d, out float tHit){
  float y=min(d.y,-0.0004);
  float t0=max(0.0,(eye.y-bgBase-bgLift)/(-y)), t1=min((eye.y-bgBase)/(-y),2600.0);
  float ta=t0, tb=t1; bool hit=false;
  for(int k=1;k<=11;k++){ float t=mix(t0,t1,pow(float(k)/11.0,1.6)); vec3 P=eye.xyz+d*t; if(P.y<bgBase+bgLift*bgHumpLo(P.xz)){ tb=t; hit=true; break; } ta=t; }
  for(int k=0;k<3;k++){ float t=(ta+tb)*0.5; vec3 P=eye.xyz+d*t; if(P.y<bgBase+bgLift*bgHumpLo(P.xz)) tb=t; else ta=t; }
  float t=hit?tb:t1; vec3 P=eye.xyz+d*t; tHit=hit?t:1e5;
  vec3 cc=bgSeaCol(P,d,t);
  float sd=max(dot(d,sun.xyz),0.0); float warm=smoothstep(-0.16,0.06,sun.y);
  float f=1.0-exp(-pow(t*fog.w*0.36,1.7)); return mix(cc,mix(fog.rgb,fogSun.rgb,pow(sd,5.0)*0.7*warm),clamp(f,0.0,0.9));
}
/** The sea at a point on its surface, with the billow's own slope: lit toward the sun, shaded away, rims catching the light. */
vec3 bgSeaCol(vec3 P, vec3 d, float t){
  float e=0.9+t*0.012; float h0=bgHumpLo(P.xz); // wider steps far away: no shimmer of fine stripes
  vec3 nb=normalize(vec3((h0-bgHumpLo(P.xz+vec2(e,0.0)))*bgLift/e,1.0,(h0-bgHumpLo(P.xz+vec2(0.0,e)))*bgLift/e));
  nb=normalize(mix(nb,vec3(0.0,1.0,0.0),smoothstep(600.0,2000.0,t)*0.3)); // the heaps keep some shape far out
  float day=clamp(sun.y*2.5+0.3,0.0,1.0);
  // does a higher heap stand between this point and the sun? then it lies in that heap's shadow
  vec3 Ls=normalize(sun.xyz+vec3(0.0,0.08,0.0)); float shadowed=0.0;
  for(int k=1;k<=2;k++){ vec3 Q=P+Ls*(float(k)*12.0+t*0.005*float(k)); shadowed=max(shadowed,smoothstep(0.0,2.5,bgBase+bgLift*bgHumpLo(Q.xz)-Q.y)); }
  shadowed*=1.0-smoothstep(400.0,1400.0,t);
  float face=clamp(dot(nb,Ls)*1.1+0.25,0.0,1.0)*(1.0-0.6*shadowed);
  vec3 cc=bgCloudCol(P.xz,d)*mix(0.38,1.22,face)*mix(0.52,1.1,smoothstep(0.0,0.9,h0)); // deep shade between the heaps, whatever the sun
  cc=mix(cc,cc*vec3(0.78,0.86,1.06),(1.0-h0)*0.7); // cool blue in the hollows
  float rimv=pow(1.0-clamp(abs(dot(nb,-d)),0.0,1.0),3.0)*(1.0-smoothstep(400.0,1600.0,t));
  float back=0.35+0.65*pow(max(dot(normalize(d.xz+0.0001),normalize(sun.xz+0.0001)),0.0),2.0); // brightest looking toward the light
  cc+=sunCol.rgb*mix(0.25,0.08,sun.w)*rimv*back; // silver linings on the heaps
  cc=mix(cc,cc*vec3(0.85,0.95,1.2)+vec3(0.03,0.04,0.06)*smoothstep(0.45,1.0,h0),sun.w*0.6); // by night grey-blue heaps with moonlit tops, never a dark mirror
  float morn=smoothstep(0.24,0.06,sun.x)*smoothstep(0.45,0.05,sun.y); // low sun on the left: morning

  return cc+sunCol.rgb*(0.14+0.22*morn)*day*pow(1.0-max(nb.y,0.0),1.5)*(0.4+0.6*max(dot(normalize(nb.xz+0.0001),normalize(sun.xz+0.0001)),0.0));
}
`

const VEIL = /* glsl */ `
float fogFloor(vec3 p){ return bgFloor(p.z); }
/** Whatever lies below the top of the cloud sea sinks into it, by the length of the ray inside the cloud. */
vec3 bgEvening(vec3 c, vec3 d); vec3 bgMorning(vec3 c, vec3 d);
vec3 bgVeil(vec3 c, vec3 p){
  vec3 e=eye.xyz;
  float top=bgBase+bgLift*bgHumpLo(p.xz);
  float lo=min(e.y,p.y), hi=max(e.y,p.y);
  if(lo>=top) return c;
  float under=clamp((top-lo)/max(hi-lo,0.001),0.0,1.0);
  float len=distance(e,p)*under; float deep=clamp(top-lo,0.0,10.0);
  float k=1.0-exp(-len*(0.05+0.014*deep));
  vec3 d=normalize(p-e);
  vec3 at=e.y>top&&p.y<e.y?e+(p-e)*((e.y-top)/(e.y-p.y)):p; // where the ray enters the cloud, seen from above
  c=bgEvening(bgMorning(c,d),d);
  if(e.y>bgBase+bgLift){ // seen from above: the land under the sea is gone, and there the sea is exactly the sky drawn behind it
    k=max(k,smoothstep(0.4,3.0,top-p.y));
    return mix(c,skyBehind(p),clamp(k,0.0,1.0));
  }
  return mix(c,bgEvening(bgMorning(bgSeaCol(at,d,distance(e,at)),d),d),clamp(k,0.0,1.0));
}
vec3 veil(vec3 c, vec3 p){
  if(p.y>bgBase+bgLift+0.5&&eye.y>bgBase+bgLift) { vec3 d=normalize(p-eye.xyz); float near=smoothstep(6.0,40.0,distance(p,eye.xyz)); return mix(bgEvening(c,d),bgEvening(bgMorning(c,d),d),0.35+0.65*near); }
  return bgVeil(c,p);
}
`

const HORIZON = /* glsl */ `
/** A ridged crest line, 0..1: sharp summits, notches and cols. Fewer octaves give the broad shape for the light. */
float bgCrest(float b, float s, int oct){
  float sum=0.0, a=1.0, w=0.0, x=b;
  for(int o=0;o<5;o++){ if(o>=oct) break; float r=1.0-abs(bgN(vec2(x+s,s+float(o)*7.3))*2.0-1.0); sum+=a*r*r; w+=a; a*=0.48; x=x*2.2+1.7; }
  return sum/w;
}
/** Ridged noise for the far mountains: sharp crests and gullies. */
/** Value noise with a quintic blend: no square cells show through in the crests. */
float bgNq(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.0-15.0)+10.0);
  return mix(mix(bgH(i),bgH(i+vec2(1,0)),f.x),mix(bgH(i+vec2(0,1)),bgH(i+vec2(1,1)),f.x),f.y); }
float bgRidge(vec2 p, int oct){
  float s=0.0,a=0.5,w=0.0; p=mat2(0.8,0.6,-0.6,0.8)*p;
  for(int o=0;o<6;o++){ if(o>=oct) break; float r=1.0-abs(bgNq(p)*2.0-1.0); s+=a*r*r; w+=a; a*=0.42; p=mat2(1.7,1.1,-1.1,1.7)*p+2.3; }
  return s/w;
}
/** A great massif: a long, lopsided ridge with a main summit off its centre, sub-summits and gullies, its foot under the clouds. */
float bgMassif(vec2 p, vec2 c, float H, float R, float turn, float fine){
  vec2 q=p-c; q=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*q;
  q.x*=0.55; q.y+=max(q.y,0.0)*0.6; // stretched along its crest and steeper on one side
  float b=max(1.0-length(q)/R,0.0); b=b*b*(3.0-2.0*b);
  float top=exp(-dot(q-vec2(R*0.12,0.0),q-vec2(R*0.12,0.0))/(R*R*0.16)); // the main summit, off the middle
  return H*b*(0.45+0.55*fine+0.22*top)-75.0;
}
/** The mountains around, far beyond the land: a ring of ranges and three great peaks, their feet deep under the cloud sea. */
float bgMtn(vec2 p, int oct){
  float d=length(p-vec2(0.0,-60.0));
  float ring=smoothstep(480.0,820.0,d)*(1.0-smoothstep(2300.0,2900.0,d));
  vec2 w=p*0.0034; float wn=bgN(w*0.6+3.0); w+=vec2(wn,1.0-wn)*0.9-0.45; // bend the crests, so none runs dead straight
  float r=bgRidge(w,oct);
  float fine=bgRidge(p*0.011+7.0,max(oct-1,2)); // shoulders, notches and gullies on the faces
  float h=-80.0+ring*pow(smoothstep(0.18,1.0,r),1.15)*190.0*(0.68+0.45*fine); // ranges, not lone cones: low crests drop away entirely
  // the great massifs join the ranges with a soft seam, so no crease or step shows where one ends
  #define BG_SMAX(a,b) (max(a,b)+pow(max(60.0-abs((a)-(b)),0.0),2.0)/240.0)
  h=BG_SMAX(h,bgMassif(p,vec2(360.0,-880.0),200.0,340.0,0.5,fine)); // ahead to the right, leaving the moon free
  h=BG_SMAX(h,bgMassif(p,vec2(1050.0,-950.0),200.0,320.0,-0.9,fine)); // far right
  h=BG_SMAX(h,bgMassif(p,vec2(-560.0,-1100.0),170.0,430.0,1.4,fine)); // left, behind the words
  h=BG_SMAX(h,bgMassif(p,vec2(-120.0,-1450.0),150.0,520.0,0.2,fine*0.5+0.25)); // a broad pale ridge far ahead, closing the middle
  h=BG_SMAX(h,bgMassif(p,vec2(-1080.0,-260.0),265.0,380.0,2.2,fine)); // far to the left, out of the walking view: the great peak you face when you sit in focus
  return h;
}
/** Never lower than a massif (bgMassif) at distance rho from its centre: its stretch only ever makes it narrower. */
float bgMassifTop(float rho, float H, float R){ float b=clamp(1.0-0.55*rho/R,0.0,1.0); return 1.22*H*b*b*(3.0-2.0*b)-50.0; }
/** Along a ray, where could it meet this massif (from dA on), and how high would it have to look to clear it (reach)? */
#define BG_BOUND(cx,cz,H,R) { vec2 o=vec2(cx,cz)-eye.xz; float D0=dot(o,u), dl=abs(o.x*u.y-o.y*u.x), Rf=1.82*R; \
  if(dl<Rf){ float hw=sqrt(Rf*Rf-dl*dl), a=max(D0-hw,150.0), b=D0+hw; if(b>a){ dA=min(dA,a); top=max(top,bgMassifTop(dl,H,R)); \
    for(int i=0;i<6;i++){ float da=mix(a,b,float(i)/6.0), db=mix(a,b,float(i+1)/6.0); float r=D0<da?length(vec2(da-D0,dl)):D0>db?length(vec2(db-D0,dl)):dl; \
      float m=bgMassifTop(r,H,R)-eye.y; reach=max(reach,m/(m>0.0?da:db)); } } } }
vec3 horizon(vec3 c, vec3 d, float sd, float night, float warm){
  float a=atan(d.x,-d.z); float y=d.y;
  vec3 farC=mix(uLow,uMid,0.5);
  float sx=sign(uSunDir.x+0.0001);
  // The far mountains are a real landscape, marched like the sea: lit by the sun, shading themselves, snow on what faces up.
  float tm=1e5; vec3 mc=vec3(0.0);
  vec3 air=mix(mix(uLow,uMid,0.35),mix(fog.rgb,fogSun.rgb,pow(sd,5.0)*0.7*warm),0.5); // the air of the distance, the same for mountains and sea
  // Far behind everything, a last pale range all round, painted: it fills every gap between the near massifs.
  { float a=atan(d.x,-d.z); float hb=0.008+0.036*bgCrest(a*2.3+eye.x*0.0002,31.0,4);
    float far=smoothstep(hb+0.0015,hb-0.0015,y)*smoothstep(-0.03,-0.005,y);
    c=mix(c,mix(air,ambT.rgb*0.55+sunCol.rgb*0.05,0.22)*(0.94+0.1*bgN(vec2(a*40.0,y*300.0))),far*0.85); }
  float H=eye.y-bgCloudTop;
  // The sea first: where it is met before the mountains begin, they need not be looked for.
  float ts=1e5; vec3 cc=vec3(0.0); bool sea=y<0.0&&eye.y>bgBase;
  if(sea) cc=bgSeaT(d,ts);
  // How high could land rise in this direction at most? Above that the ray meets nothing, and the march is skipped.
  // The ranges all round reach so high; each massif is bounded along the ray itself (BG_BOUND), and the march only
  // runs where the ray could meet land at all: from the first place it could, to where it rises above every summit.
  vec2 u=normalize(d.xz+vec2(0.0,1e-6)); float hl=max(length(d.xz),0.001); float el=d.y/hl;
  float reach=0.19+max(0.0,-eye.y)/700.0;
  float dA=max(0.0,560.0-distance(eye.xz,vec2(0.0,-60.0))); // the ranges rise above the sea's floor only this far out
  float top=152.0; // and no range stands higher
  BG_BOUND(360.0,-880.0,200.0,340.0) BG_BOUND(1050.0,-950.0,200.0,320.0) BG_BOUND(-560.0,-1100.0,170.0,430.0) BG_BOUND(-120.0,-1450.0,150.0,520.0) BG_BOUND(-1080.0,-260.0,265.0,380.0)
  if(eye.y<bgBase+bgLift+1.0) dA=0.0; // down in the cloud: no shortcuts
  if(y>-0.07&&el<reach+0.01&&ts>300.0){
    float t=max(300.0,dA/hl), last=t; bool hit=false;
    float tEnd=min(3200.0,ts); if(d.y>0.0) tEnd=min(tEnd,(top-eye.y)/d.y); // above every summit and rising: nothing more to meet
    // Remember how close the ray came: a ray that just misses a crest still covers part of its pixel, so edges come out smooth.
    float near=1e9, tNear=0.0; const float PIX=0.0016; float fk=0.3, dh=1e9;
    // The faces are steep (crests rise several times faster than the ray falls), so the steps are a third of the height
    // above the land: longer ones step clean through a thin crest in one row of pixels and hit it in the next, which
    // draws a crest as loose slices and its flanks as saw teeth.
    for(int k=0;k<128;k++){
      if(t>tEnd) break;
      vec3 P=eye.xyz+d*t;
      dh=P.y-bgMtn(P.xz,2);
      if(dh<0.2+t*0.001){
        // Deep under the land at once: a steep face was stepped into. Step back and come again more carefully, so the
        // first face along the ray is found, not one somewhere inside the step.
        if(dh>-(4.0+t*0.004)||fk<0.1){ hit=true; break; }
        t=last+(t-last)*0.25; fk*=0.3; continue;
      }
      float q=dh/(t*PIX); if(q<near){ near=q; tNear=t; }
      last=t; t+=max(dh*fk,0.4+t*0.0015);
    }
    // Out of steps while skimming a long crest: go on in long strides for whatever stands behind it.
    for(int k=0;k<16;k++){ if(hit||t>tEnd) break; vec3 P=eye.xyz+d*t; dh=P.y-bgMtn(P.xz,2); if(dh<0.2+t*0.001){ hit=true; break; } last=t; t+=max(dh*0.5,t*0.01); }
    if(!hit&&near<1.5){ // the closest approach lies between two steps: look around it more finely, so the soft edge is smooth
      float st=max(2.0,tNear*0.012);
      for(int k=-3;k<=3;k++){ float tt=max(300.0,tNear+float(k)*st); vec3 Q=eye.xyz+d*tt; float q=(Q.y-bgMtn(Q.xz,2))/(tt*PIX); if(q<near){ near=q; } }
    }
    bool real=hit;
    float cov=hit?1.0:0.9*smoothstep(0.0,1.0,clamp(1.0-near,0.0,1.0)); // a soft outer edge, three pixels wide: far mountains in clear air still have no hard pixels // a ray that just misses a crest still covers part of its pixel
    if(!hit&&cov>0.0){ hit=true; last=tNear; t=tNear; }
    if(hit){
      float ta=last, tb=t;
      if(real) for(int k=0;k<5;k++){ float tt=(ta+tb)*0.5; vec3 P=eye.xyz+d*tt; if(P.y<bgMtn(P.xz,2)) tb=tt; else ta=tt; }
      tm=tb; vec3 P=eye.xyz+d*tm;

      float e=1.0+tm*0.0025; float h0=bgMtn(P.xz,4); P.y=clamp(h0,P.y-tm*PIX*1.5,P.y); // an edge pixel is shaded as the crest just below it, not as the air above or the slope behind
      vec3 n=normalize(vec3(h0-bgMtn(P.xz+vec2(e,0.0),4),e,h0-bgMtn(P.xz+vec2(0.0,e),4))); // the finest crests and gullies only in the light
      vec3 L=night>0.5?normalize(sun.xyz):normalize(vec3(uSunDir.x,max(uSunDir.y,0.04),uSunDir.z)); // the moon by night
      // does a ridge stand between this point and the sun?
      float lit=1.0; vec3 S=P+n*2.0;
      for(int k=1;k<=3;k++){ vec3 Q=S+L*(float(k*k)*22.0); lit=min(lit,smoothstep(-4.0,12.0,Q.y-bgMtn(Q.xz,2))); }
      float diff=max(dot(n,L),0.0)*lit;
      // Real mountains: dark rock in bands, forest on the lower slopes, snow only high up and only where it can lie.
      float alt=P.y+(bgN(P.xz*0.02)-0.5)*36.0;
      float lie=n.y+(bgN(P.xz*0.08+vec2(P.y*0.09,-P.y*0.05))-0.5)*0.3;
      float snow=smoothstep(0.58,0.76,lie)*smoothstep(45.0,80.0,alt)+smoothstep(0.76,0.9,lie)*smoothstep(25.0,55.0,alt)*0.6;
      snow=clamp(snow,0.0,1.0)*(real?1.0:0.25); // an edge pixel sits on the flat top of a crest; snow there would draw a white seam
      float band=bgN(vec2(P.y*0.22,(P.x+P.z)*0.012)); // strata
      vec3 rock=mix(vec3(0.03,0.028,0.027),vec3(0.095,0.086,0.076),band*0.55+bgN(P.xz*0.05)*0.25+bgN(P.xz*0.4)*0.2); // grainier rock, so faces are never smooth like plastic
      rock=mix(rock,rock*vec3(1.25,1.05,0.8),smoothstep(0.6,0.8,bgN(P.xz*0.03+5.0))*0.5); // rusty patches
      float wood=smoothstep(30.0,10.0,alt)*smoothstep(0.55,0.75,n.y)*(0.6+0.4*bgN(P.xz*0.15)); // dark firs below the tree line
      vec3 alb=mix(rock,vec3(0.018,0.034,0.026),wood);
      alb=mix(alb,vec3(0.5,0.53,0.58)*(0.85+0.25*bgN(P.xz*0.3)),snow); // matt, uneven snow
      vec3 sky=mix(ambB.rgb,ambT.rgb,n.y*0.5+0.5)*mix(0.42,0.75,snow)*mix(1.0,0.4,night); // by night the shaded flanks go almost black
      mc=alb*(sunCol.rgb*diff*mix(1.1,1.7,night)+sky*(0.65+0.35*lit)); // moonlit snow reads silver
      mc+=vec3(0.55,0.65,0.9)*night*pow(1.0-max(dot(n,-d),0.0),3.0)*(0.25+0.75*snow)*0.3*(0.3+0.7*lit); // by night a cold rim of moonlight on the crests
      float glow=smoothstep(0.38,0.04,uSunDir.y)*smoothstep(-0.12,0.0,uSunDir.y)*(1.0-night);
      mc+=sunCol.rgb*vec3(1.0,0.45,0.3)*0.35*glow*diff*snow; // alpenglow on the lit snow
      // the air between: far ranges sink into the haze, and the feet into the cloud sea's mist
      float f=1.0-exp(-tm*fog.w*mix(0.16,0.07,glow)); // the farther a range, the paler and bluer
      mc=mix(mc,air,clamp(f,0.0,0.72)); // even the farthest range keeps its outline, so no tip seems to float above a range lost in the haze
      float mist=smoothstep(bgCloudTop+30.0+(bgN(P.xz*0.008)-0.5)*40.0,bgCloudTop+2.0+(bgN(P.xz*0.012+3.0)-0.5)*14.0,P.y); // the clouds surge up some flanks and not others
      vec3 seaLike=bgCloudCol(P.xz,d); { float fs=1.0-exp(-pow(tm*fog.w*0.55,1.7)); seaLike=mix(seaLike,mix(fog.rgb,fogSun.rgb,pow(sd,5.0)*0.7),clamp(fs,0.0,0.9)); }
      seaLike=mix(seaLike,air,pow(smoothstep(-0.09,0.0,y),1.5)*0.75); // what the sea looks like right here, by the same rule as the sea itself
      float sunk=max(smoothstep(bgCloudTop+20.0,bgCloudTop-6.0,P.y),smoothstep(0.002,-0.012,y)); // the part under the top of the clouds belongs to the sea
      mc=mix(mc,mix(mix(air,bgCloudCol(P.xz,d),0.22),seaLike,sunk),mix(0.72*pow(mist,0.7),1.0,sunk)); // above it a summit keeps its foot // the feet sink into the mist above the sea, raggedly
      mc+=sunCol.rgb*vec3(1.0,0.48,0.28)*0.95*glow*smoothstep(55.0,150.0,P.y)*(0.25+0.75*diff); mc=mix(mc,dot(mc,vec3(0.33))*vec3(0.62,0.74,1.12)*1.1,glow*(1.0-diff)*0.8); // the tops glow at sunset, the shaded sides turn blue
      if(!real) mc=min(mc,c); // the soft edge only ever darkens the sky toward the mountain, never lights a seam
      c=mix(c,mc,cov);
    }
  }
  // The cloud sea in front of whatever lies behind it.
  if(sea){
    cc=mix(cc,air,pow(smoothstep(-0.09,0.0,y),1.5)*0.75); // far out the sea fades into the same air as the mountains
    if(ts<tm) c=mix(c,cc,smoothstep(0.004,-0.008,y));
    // mist rising a little above the sea, softening the feet of the peaks
    float mist=smoothstep(0.03,0.0,y)*smoothstep(-0.008,0.003,y)*(0.5+0.5*bgN(vec2(a*11.0-eye.w*0.01,y*90.0)));
    c=mix(c,mix(cc,fog.rgb,0.3),mist*0.5);
  } else if(y>=0.0&&y<0.03&&H>0.0){
    float mist=smoothstep(0.03,0.0,y)*(0.5+0.5*bgN(vec2(a*11.0-eye.w*0.01,y*90.0)));
    c=mix(c,mix(fog.rgb,uLow,0.5),mist*0.35);
  }
  // Walking down into the cloud: everything goes white.
  float inside=smoothstep(1.0,-2.0,H);
  if(inside>0.0) c=mix(c,bgCloudCol(eye.xz,d)*mix(0.95,1.15,smoothstep(-0.3,0.6,y)),inside*(1.0-0.25*smoothstep(0.2,0.9,y)));
  c=bgEvening(bgMorning(c,d),d);
  return c+(bgH(gl_FragCoord.xy)-0.5)*vec3(0.004); // a breath of noise against banding in the smooth sky and sea
}
`

/** Short alpine grass: olive and straw, never lime. */
const GRASS = /* glsl */ `
void blade(vec2 p, float isl, float rz, inout float h, inout vec3 base, inout vec3 tip){
  h*=mix(0.7,0.9,isl);
  if(fogSun.w>0.0) h*=mix(0.0,1.0,smoothstep(1.2,2.4,distance(p,vec2(ambT.w,ambB.w))));
  base=mix(vec3(0.06,0.12,0.035),vec3(0.13,0.15,0.05),isl)*(0.85+0.3*rz);
  tip=mix(vec3(0.16,0.27,0.07),vec3(0.38,0.33,0.15),isl*0.55+0.2*step(0.85,rz));
}
`

/** The day's sign: a cairn of flat stones with a small light on top, like a candle set into the last stone. */
const CAIRN: World["sign"] = {
  profile: [
    [0.0001, -0.0246, 0], [0.234, -0.0164, 0], [0.273, 0.0492, 0], [0.2418, 0.1148, 0], [0.1326, 0.1394, 0],
    [0.195, 0.1558, 0], [0.2184, 0.2132, 0], [0.1794, 0.2624, 0], [0.0936, 0.2829, 0],
    [0.1482, 0.2952, 0], [0.1599, 0.3444, 0], [0.1248, 0.3854, 0], [0.0624, 0.4018, 0],
    [0.0936, 0.41, 0], [0.1014, 0.451, 0], [0.0702, 0.4838, 0], [0.039, 0.492, 1], [0.0429, 0.5412, 1], [0.0234, 0.5658, 1], [0.0001, 0.574, 1],
  ],
  sides: 7, wobble: 0.17, light: 0.56,
}

export const berg: World = {
  id: "berg",
  name: "Berg",
  pathX,
  height,
  treeSpot,
  lampSpot,
  wildSpot,
  stops: STOPS,
  view: { up: 3.1, back: 9.0, look: 3.5 }, // eye height of someone standing on the ridge, looking a little down it
  focus: { level: true }, // the seat sits level with the seedling's foot, so the horizon does not tilt with the slope
  // Zen: on the knoll left of the path, looking over the cloud sea to the great peak (built for this view, see bgMtn).
  // Further out on the knoll than the proposal's spot, the old wood stepped back, the gaze a little up: the cloud sea and the
  // great peak with nothing growing through the picture or the quote, no stone path at the foot of it.
  zen: { x: -3.5, z: 1, lift: 1.6, yaw: -86, pitch: 2, clear: 22 },
  focusTurn: 0.4, // turn left, off the ridge toward the open flank: the drop, the cloud sea and the peaks; the trees stand on the right
  stones: { slabs: true, boulders: true },
  flowers: { star: 0.7, fern: 0.03, fallen: 0.27, hosta: 0, pink: 0.4 }, // edelweiss-white and pink cushion flowers, no hostas
  water: null,
  sound: { day: "wind-hoch", night: "wind-nacht" },
  glsl: { land: LAND, ground: GROUND, surface: SURFACE, horizon: CLOUDS + HORIZON, grass: GRASS, veil: CLOUDS + VEIL },
  sign: CAIRN,
  skyScale: 0.5, // the far mountains and the cloud sea are soft in the haze; half the pixels are enough
  skyEvery: 4, // standing still the far land is drawn in full size every fourth picture and kept between: sharp crests, no more cost
  skyColumns: true, // in strips of columns: the mountains lie in a few rows, and every picture carries a quarter of them
}

