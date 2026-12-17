// Die Welt am Meer: ein Bohlenweg über die Dünen, rechts fällt die Düne zum Strand ab, dahinter
// das offene Meer bis zum Horizont. Keine Hügel, nur Dünen, Strandhafer, Sand und Licht.
// Every land formula exists twice, here in TypeScript and below in GLSL, and both must agree
// (test/meer.test.ts compares them at many points).
import type { Species } from "../../grove.ts"
import { hex, stop } from "../light.ts"
import { rng, smooth, type V3 } from "../math.ts"
import type { World } from "../world.ts"

/** Distance along the path between two days, as in land.ts. */
const DAY = 4.6
const dayZ = (offset: number) => -offset * DAY

/** Height of the boardwalk on the crest of the dunes. */
export const CREST = 1.65

export const pathX = (z: number) => 1.3 * Math.sin(z * 0.09 + 0.3) + 2.6 * Math.sin(z * 0.037 + 0.9)
/** Slope of the path, dx/dz. */
export const pathDX = (z: number) => 1.3 * 0.09 * Math.cos(z * 0.09 + 0.3) + 2.6 * 0.037 * Math.cos(z * 0.037 + 0.9)
/** How far from the boardwalk the water line runs. */
export const shoreOf = (z: number) => 10.5 + 1.4 * Math.sin(z * 0.043 + 1.3) + 0.6 * Math.sin(z * 0.13 + 0.4) + 0.35 * Math.sin(z * 0.29 + 2.1)

export function height(x: number, z: number): number {
  const s = x - pathX(z)
  const r = Math.max(s, 0), l = Math.max(-s, 0)
  const t = r / shoreOf(z)
  // Small dunes everywhere above the beach, quiet on the boardwalk itself.
  const bumps = (0.26 * Math.sin(x * 0.31 + z * 0.21) * Math.sin(z * 0.17 - x * 0.13) + 0.12 * Math.sin(x * 0.7 - z * 0.5)) * smooth(0.7, 2.4, Math.abs(s)) * (1 - smooth(0.5, 0.8, t))
  // Right: the dune falls to a wide beach and on under the water.
  const right = 1.2 * (1 - smooth(0.3, 0.85, t)) + 0.45 * (1 - t) - Math.max(0, r - shoreOf(z)) * 0.05
  // Left: the dunes roll on and rise a little.
  const left = CREST + 3.2 * (1 - Math.exp(-l * l * 0.004)) + 0.9 * Math.sin(x * 0.19 + z * 0.11) * Math.sin(z * 0.07 + x * 0.05) * smooth(1.5, 6, l) + 1.3 * Math.pow(Math.max(0, Math.sin(x * 0.11 + z * 0.045 + 1.0)), 2) * smooth(7, 15, l)
  return (s >= 0 ? right : left) + bumps
}

export function treeSpot(offset: number, index: number, seed: number): V3 {
  const r = rng(seed ^ 0x51ed)
  const lane = Math.floor(index / 2)
  // Between boardwalk and beach, with more air between them than in the garden; the rest in the dunes on the left.
  const right = index % 2 === 0 && lane < 1 // fewer on the sea side: the line of beach and surf stays open
  const z = dayZ(offset) - 1.3 + r.range(-0.9, 0.9) - (index % 2) * 0.9
  const out = right ? Math.min(2.7 + lane * 1.6 + r.range(0, 0.4), 0.45 * shoreOf(z)) : 3.4 + lane * 2.9 + r.range(0, 1.1)
  const x = pathX(z) + (right ? out : -out)
  return [x, height(x, z), z]
}

export function lampSpot(offset: number): V3 {
  const z = dayZ(offset) - 2.2
  const x = pathX(z) - 1.05 // always on the dune side: toward the sea the view stays open
  return [x, height(x, z), z]
}

const WILD: Species[] = ["Kiefer", "Kiefer", "Sicheltanne", "Kiefer", "Kiefer", "Sicheltanne"]

const GLSL_LAND = /* glsl */ `
float pathX(float z){ return 1.3*sin(z*0.09+0.3)+2.6*sin(z*0.037+0.9); }
float pathDX(float z){ return 1.3*0.09*cos(z*0.09+0.3)+2.6*0.037*cos(z*0.037+0.9); }
float shoreOf(float z){ return 10.5+1.4*sin(z*0.043+1.3)+0.6*sin(z*0.13+0.4)+0.35*sin(z*0.29+2.1); }
float land(vec2 p){
  float s=p.x-pathX(p.y); float r=max(s,0.0), l=max(-s,0.0); float sh=shoreOf(p.y); float t=r/sh;
  float bumps=(0.26*sin(p.x*0.31+p.y*0.21)*sin(p.y*0.17-p.x*0.13)+0.12*sin(p.x*0.7-p.y*0.5))*smoothstep(0.7,2.4,abs(s))*(1.0-smoothstep(0.5,0.8,t));
  float right=1.2*(1.0-smoothstep(0.3,0.85,t))+0.45*(1.0-t)-max(0.0,r-sh)*0.05;
  float left=${CREST.toFixed(2)}+3.2*(1.0-exp(-l*l*0.004))+0.9*sin(p.x*0.19+p.y*0.11)*sin(p.y*0.07+p.x*0.05)*smoothstep(1.5,6.0,l)+1.3*pow(max(0.0,sin(p.x*0.11+p.y*0.045+1.0)),2.0)*smoothstep(7.0,15.0,l);
  return (s>=0.0?right:left)+bumps;
}
`

/** Breakers: one wave every few seconds rolls in parallel to the beach. u is the distance seaward of the water line.
 *  Returns the wave's phase: 0 where a crest is, rising to 1 behind it; and in .y which wave it is, so each one breaks a little differently. */
const GLSL_BREAK = /* glsl */ `
#ifndef MEER_BREAK
#define MEER_BREAK
vec2 breaker(vec2 p){
  float u=p.x-pathX(p.y)-shoreOf(p.y);
  float w=(u+eye.w*1.5)/5.5+0.16*sin(p.y*0.045+1.0)+0.08*sin(p.y*0.13+eye.w*0.03)+0.1*sin(u*0.23+p.y*0.02);
  return vec2(fract(w),floor(w));
}
/** How high the last wave runs up the sand: quick up, slow back. */
float runUp(vec2 p){
  vec2 b=breaker(vec2(p.x-(p.x-pathX(p.y)-shoreOf(p.y)),p.y)); // the phase at the water line
  float f=b.x; float k=0.75+0.5*hash(vec2(b.y,3.0))*noise(vec2(p.y*0.06,b.y));
  return (0.03+0.17*k*smoothstep(0.0,0.08,f)*(1.0-smoothstep(0.08,0.85,f)));
}
#endif
`
const GLSL_GROUND = /* glsl */ `
/** The bare sand around a growing seed: twice the size of the shared clearing, so the rings reach into the picture. */
float sandBed(vec2 p){ return fogSun.w<=0.0?0.0:1.0-smoothstep(0.6,1.25,distance(p,vec2(ambT.w,ambB.w))/(fogSun.w*2.6)); }
float sideOf(vec2 p){ return p.x-pathX(p.y); }
/** 1 on the boards of the walk. */
float boards(vec2 p){ return 1.0-smoothstep(0.74,0.8,abs(sideOf(p))); }
/** 1 on bare sand: the beach, blowouts in the dunes, and everything under the water. */
float bare(vec2 p){
  float s=sideOf(p); float t=max(s,0.0)/shoreOf(p.y);
  float beach=smoothstep(0.66,0.8,t+(noise(p*0.27)-0.5)*0.14);
  float blow=smoothstep(0.66,0.82,noise(p*0.16+9.0)+0.15*noise(p*0.9))*smoothstep(1.4,3.0,abs(s));
  float strip=(1.0-smoothstep(0.8,1.25,abs(s)))*(1.0-boards(p)); // a band of sand beside the boards
  float bed=sandBed(p);
  return max(max(max(beach,blow),max(strip,step(land(p),0.05))),bed);
}
// Under the marram: pale dry sand with a grey-green cast where the grass is thick.
vec3 meadow(vec2 p){
  float a=noise(p*0.23), b=noise(p*0.61+7.0);
  vec3 c=mix(vec3(0.30,0.27,0.17),vec3(0.36,0.33,0.21),a);
  return mix(c,vec3(0.22,0.24,0.13),smoothstep(0.5,0.85,b)*0.55);
}
float cushion(vec2 p){ return noise(p*0.9+4.0)*0.6+noise(p*3.1)*0.4; }
/** Marram grows in tufts with sand showing between. */
float drift(vec2 p){ return smoothstep(0.38,0.66,noise(p*0.42+17.0)+0.18*noise(p*1.7)); }
float trail(vec2 p){ return max(boards(p),bare(p)); }
`

const GLSL_SURFACE = /* glsl */ `
/** Dry sand in rgb and its grain in a: computed once per pixel and reused below. */
vec4 sandDry(vec2 p){
  float g=noise(p*1.7)*0.6+mix(0.5,noise(p*7.0),1.0-smoothstep(0.08,0.3,fwidth(p.x*7.0)))*0.4;
  vec3 dry=mix(vec3(0.45,0.37,0.24),vec3(0.53,0.44,0.29),g);
  dry=mix(dry,vec3(0.47,0.42,0.33),smoothstep(0.6,0.9,noise(p*0.31+3.0))*0.5); // greyer drifts of shell grit
  return vec4(dry,g);
}
vec3 wetSand(vec4 sd, float wet){ return mix(sd.rgb,vec3(0.20,0.165,0.115)*(0.9+0.2*sd.a),wet); }
vec3 surface(vec3 p, vec3 n, out vec3 bump, out float occ){
  vec2 q=p.xz; float s=sideOf(q); float far=smoothstep(20.0,45.0,distance(q,eye.xz));
  float b=boards(q), sand=bare(q), tuft=drift(q);
  // Wind ripples in the sand, lying across the wind from the sea; they fade before they could shimmer.
  float wob=far<1.0?noise(q*0.6)*2.2:0.0;
  float ph=(q.x*0.8+q.y*0.35)*7.5+wob; float rip=sin(ph); float ripFade=(1.0-far)*(1.0-smoothstep(0.0,0.4,max(0.0,0.05-p.y)));
  vec2 rg=vec2(cos(ph)*7.5*0.8,cos(ph)*7.5*0.35)*0.012*ripFade;
  // The surf runs up the beach and back. Above it the sand is dry, below it dark and shining.
  float wash=p.y<0.75?runUp(q):0.0; // only the low beach can get wet: higher up the breaker clock is not needed
  float wet=1.0-smoothstep(wash,wash+0.32,p.y); // dark and shining where the last wave reached
  float tide=0.3+0.05*sin(q.y*0.07); float wrack=0.0; if(abs(p.y-tide)<0.08) wrack=(1.0-smoothstep(0.0,0.035,abs(p.y-tide-0.03*noise(q*0.8))))*smoothstep(0.45,0.7,noise(q*vec2(0.35,1.4)))*(1.0-far); // only near the high-water mark
  vec4 sd=sandDry(q); float cush=cushion(q);
  vec3 c=wetSand(sd,wet*0.85);
  c=mix(c,vec3(0.11,0.09,0.05)*(0.8+0.4*noise(q*9.0)),wrack*0.8); // dried weed and shells along the high-water mark
  c*=1.0-0.12*(smoothstep(0.0,0.03,wet)-smoothstep(0.03,0.2,wet)); // the line where the sand turns wet
  { vec3 v=normalize(p-eye.xyz); float fr=pow(1.0-max(dot(-v,n),0.0),4.0); c=mix(c,mix(fog.rgb,fogSun.rgb,0.4)*0.9,wet*fr*0.55); } // wet sand mirrors the sky
  c*=0.93+0.11*smoothstep(-0.9,0.9,rip)*ripFade;
  // Dunes with marram: sand between the tufts, grey-green below them.
  vec3 dune=mix(c,meadow(q)*(0.85+0.3*cush),tuft*(1.0-sand)*0.85);
  c=mix(dune,c,sand);
  // Under the raised boardwalk (World.deck): sand in its shade, with a little drifted sand between the posts.
  float under=b*(1.0-smoothstep(0.55,0.8,abs(s)));
  c=mix(c,sd.rgb*0.62,under);
  // Around a growing seed the wind draws rings in the sand, and they spread as the time runs.
  float bed=sandBed(q+(noise(q*7.0)-0.5)*0.04)*(1.0-b)*smoothstep(0.95,1.7,abs(s));
  vec2 groove=vec2(0.0); float inGroove=0.0;
  float grainAA=1.0-smoothstep(0.1,0.4,fwidth(q.x*38.0)); // outside the branch: derivatives need every pixel of the quad
  float ringD=length(q-vec2(ambT.w,ambB.w)); float ringW=ringD*15.0+(fogSun.w>0.0?noise(q*0.9)*3.0:0.0)+0.9*sin(ringD*2.7); /* the noise only while a seed grows */ float ringAA=1.0-smoothstep(0.6,1.6,fwidth(ringW)); // rings finer than a few pixels fade instead of shimmering
  if(bed>0.0){ vec2 o=q-vec2(ambT.w,ambB.w); float d=ringD; float w=ringW;
    float line=smoothstep(0.82,0.97,0.5+0.5*cos(w))*ringAA; // a narrow groove every ring
    float ridge=smoothstep(0.7,0.95,0.5+0.5*cos(w+1.3))*ringAA; // and a light ridge beside it
    inGroove=line*bed;
    float grain=0.92+0.16*noise(q*38.0)*grainAA; // fine grain, so it reads as sand and not as wood
    vec3 drawn=sd.rgb*vec3(1.2,1.12,1.0)*grain*(1.14-0.62*line+0.45*ridge); c=mix(c,drawn,bed);
    groove=o/max(d,0.001)*sin(w)*0.6*bed*ringAA; } // the grooves catch the light on one flank, also against the light
  bump=normalize(n+vec3(-rg.x,0.0,-rg.y)*(1.0-b)*(1.0-tuft*(1.0-sand))+vec3(groove.x,0.0,groove.y));
  occ=mix(mix(1.0,0.78+0.3*cush,tuft*(1.0-sand)*(1.0-b)),0.45,under);
  occ*=1.0-0.35*inGroove; // the grooves stay dark in any light, so the rings read at noon too
  return c;
}
`

const DEEP = hex("06202f")
const SHALLOW = hex("33a8a4")
const vec = (c: V3) => `vec3(${c.map((x) => x.toFixed(5)).join(",")})`

// The open sea beyond the shared water. It continues the far end of waterFS (shaders.ts): the same long swell (swell()),
// body colour, glitter and haze, so the hand-over at the edge of the water's grid shows no seam.
const GLSL_HORIZON = /* glsl */ `
vec3 horizonSea(vec3 c, vec3 d, float sd, float night, float warm){
  float y=d.y; float a=atan(d.x,-d.z-1e-6);
  vec3 fogC=mix(fog.rgb,fogSun.rgb,pow(sd,5.0)*0.7*warm);
  vec3 pearl=mix(fogC,vec3(0.80,0.77,0.84)*(ambT.rgb+sunCol.rgb*0.25),0.5);
  float dip=-0.0035; // the sea's edge lies a hair below eye level
  float yy=y-dip;
  // A thin sea mist over the horizon, and on mornings a pearly bank of it lying flat on the water.
  c=mix(c,fogC,(1.0-smoothstep(dip,dip+0.035,y))*0.4);
  c=mix(c,pearl,seaMist()*0.7*exp(-pow(yy/0.018,2.0)));
  // The coast runs on ahead to the left of the sea, low dunes fading into the haze.
  vec3 lc=mix(fogC,vec3(0.50,0.43,0.30)*(ambT.rgb*0.8+sunCol.rgb*0.22)*(0.85+0.3*noise(vec2(a*60.0,y*300.0))),0.4); // far dunes, sand catching the light
  float px=max(fwidth(y),1e-5);
  float top=dip+(0.004+0.004*noise(vec2(a*14.0,3.0)))*smoothstep(-0.04,-0.3,a);
  float dunes=(1.0-smoothstep(top-px,top+px,y))*smoothstep(-0.03,-0.05,a);
  float coastA=max(-y,0.0)*2.4*(1.0+0.15*noise(vec2(a*30.0,1.0)))+0.02*noise(vec2(y*400.0,a*8.0));
  float coast=(1.0-smoothstep(coastA-0.004,coastA+0.004,a))*step(y,0.0);
  if(yy>0.0) return mix(c,lc,max(dunes,coast));
  // The open sea.
  float dist=eye.y/max(-yy,0.0004);
  vec2 sp=eye.xz+d.xz*dist;
  vec2 g=(swell(sp,eye.w)*0.4+crossSea(sp))*(1.0-smoothstep(60.0,260.0,dist))*(0.15+1.1*smoothstep(0.25,0.75,noise(sp*0.011+vec2(3.0,0.0))));
  vec3 nrm=normalize(vec3(-g.x,1.0,-g.y));
  vec3 r=reflect(d,nrm); r.y=max(r.y,0.004); r=normalize(r);
  vec3 sky=mix(uLow,uMid,smoothstep(0.0,0.2,r.y)); sky=mix(sky,uTop,smoothstep(0.14,0.66,r.y));
  sky+=fogSun.rgb*pow(max(dot(r,uSunDir),0.0),7.0)*0.3*warm;
  sky+=vec3(0.45,0.55,0.75)*pow(max(dot(r,uMoonDir),0.0),40.0)*0.16*night; // the moon's glow, as in the sky
  sky=mix(sky,fogC,(1.0-smoothstep(dip,dip+0.035,r.y))*0.4); // the same thin mist over the horizon the near water mirrors
  float fres=0.02+0.98*pow(1.0-clamp(dot(-d,nrm),0.0,1.0),5.0);
  fres*=1.0-0.35*smoothstep(0.3,0.6,sun.y); // as on the near water far out
  vec3 body=${vec(DEEP)}*(ambT.rgb*0.9+sunCol.rgb*0.18);
  vec3 sea=mix(body,sky,fres);
  sea=mix(sea,sea*vec3(1.12,0.98,0.86)+fogSun.rgb*0.04,warm*(1.0-smoothstep(0.1,0.3,uSunDir.y))*0.6); // evening gold on the water
  // Sun and moon lay a path of light on the water, as on the near water.
  float sr=max(dot(r,sun.xyz),0.0);
  vec3 shine=sunCol.rgb*(pow(sr,260.0)*mix(1.6,1.0,sun.w)+(pow(sr,40.0)*0.22+pow(sr,8.0)*0.05)*smoothstep(0.02,0.25,sun.y+0.15));
  shine+=vec3(0.55,0.62,0.78)*pow(max(dot(r,uMoonDir),0.0),220.0)*2.5*smoothstep(0.6,0.95,night);
  { vec3 rf=reflect(d,vec3(0.0,1.0,0.0)); shine+=vec3(0.55,0.63,0.82)*pow(max(dot(rf,uMoonDir),0.0),260.0)*1.8*smoothstep(0.6,0.95,night)*smoothstep(0.35,0.75,noise(sp*vec2(0.8,3.2)+vec2(eye.w*0.4,0.0))); } // the broad moon path, as on the near water
  // The same haze as on every surface (haze() in shaders.ts).
  float hf=clamp(1.0-exp(-pow(dist*fog.w,1.7)),0.0,0.985);
  sea=mix(sea+shine,mix(fog.rgb,fogSun.rgb,pow(sd,5.0)*0.7),hf);
  sea+=shine*0.4*hf; // the path of light reaches through the haze to the horizon
  sea=mix(sea,pearl,seaMist()*0.8*exp(-pow(yy/0.03,2.0)));
  // At night the near water reads darker than this simple mirror; meet it at the edge of its grid (measured on screen).
  sea*=1.0-night*0.45*smoothstep(0.004,0.03,-yy);
  // The lighthouse and its rock mirrored, broken up by the swell.
  float lm=exp(-pow((a-0.4+g.x*0.004)/0.003,2.0))*(1.0-smoothstep(0.0,0.03,-yy))*(0.6+0.4*noise(vec2(a*140.0,yy*70.0+eye.w*0.5)));
  sea=mix(sea,sea*0.82+vec3(0.06,0.05,0.04)*(ambT.rgb+sunCol.rgb*0.3),lm*0.5*(1.0-night*0.8));
  sea+=vec3(1.0,0.86,0.55)*lm*night*0.25;
  return mix(sea,lc,coast);
}
`
// The lighthouse stands above the horizon, so it is drawn in the sky part of horizon too; kept separate for clarity.
const GLSL_LIGHTHOUSE = /* glsl */ `
/** 1 in the morning while the sun is low on the left: a pearly mist lies flat on the sea. */
float seaMist(){ return (1.0-smoothstep(-0.05,0.1,uSunDir.x))*smoothstep(-0.12,0.02,uSunDir.y)*(1.0-smoothstep(0.12,0.32,uSunDir.y)); }
vec3 lighthouse(vec3 c, vec3 d, float night){
  float a=(atan(d.x,-d.z-1e-6)-0.4)/0.9; float y=(d.y+0.0035)/0.9; // drawn at three quarters: it stands far out
  float px=0.0008; // about a pixel (in the scaled units), for soft edges
  vec3 lit=ambT.rgb*0.8+sunCol.rgb*0.35; vec3 fogC=fog.rgb;
  // The beam sweeps round every six seconds: a long ray to one side, a flash when it faces you.
  float ph=eye.w*1.05; float side=sin(ph), face=max(cos(ph),0.0);
  float ly=0.042;
  if(night>0.01){ // only at night: by day the sky does not pay for the beam
    float reach=abs(a)/(0.14*abs(side)+0.004); float ray=exp(-abs(y-ly)/(0.0015+abs(a)*0.06))*exp(-reach)*0.8*step(0.0,a*side);
    c+=vec3(1.0,0.88,0.62)*(ray*0.9+exp(-length(vec2(a,y-ly))/0.02)*pow(face,8.0)*1.2)*night;
  }
  if(abs(a)>0.06||y<-0.002||y>0.06) return c;
  // A low rock under the tower.
  float rock=0.009*max(0.0,1.0-pow(a/0.014,2.0))*(0.75+0.5*noise(vec2(a*420.0,2.0)))+0.003*max(0.0,1.0-pow((a-0.013)/0.008,2.0));
  c=mix(c,mix(vec3(0.16,0.15,0.13)*lit,fogC,0.28),(1.0-smoothstep(rock-px,rock+px,y))*smoothstep(0.0,0.0008,rock));
  float w=0.0032*(1.0-(y-rock)*6.0);
  float body=(1.0-smoothstep(w-px,w+px,abs(a)))*smoothstep(rock-px,rock,y)*(1.0-smoothstep(0.037-px,0.037+px,y));
  float band=smoothstep(0.016,0.0165,y)*(1.0-smoothstep(0.022,0.0225,y));
  vec3 tower=mix(vec3(0.75,0.74,0.70),vec3(0.42,0.08,0.06),band)*lit*mix(1.0,0.72,smoothstep(-0.0005,0.0005,a*sign(uSunDir.x+1e-4)));
  c=mix(c,mix(tower,fogC,0.16),body);
  float cap=(1.0-smoothstep(w*1.35-px,w*1.35+px,abs(a)))*smoothstep(0.037,0.0375,y)*(1.0-smoothstep(0.045,0.0455,y));
  c=mix(c,vec3(0.08,0.09,0.1)*lit+fogC*0.3,cap);
  c+=vec3(1.0,0.86,0.55)*exp(-pow(length(vec2(a,y-ly))/0.0028,2.0))*(0.5+3.0*face)*night;
  return c;
}
`

/** A second, weaker swell from the south-west, in patches, so the sea does not repeat in even stripes. Near and far water both add it. */
const GLSL_CROSS = /* glsl */ `
#ifndef MEER_CROSS
#define MEER_CROSS
vec2 crossSea(vec2 p){
  float t=eye.w; vec2 k1=normalize(vec2(-0.45,0.89)), k2=normalize(vec2(-0.2,-0.98));
  float patches=0.55+0.5*noise(p*0.03+vec2(t*0.01,0.0));
  return (k1*cos(dot(k1,p)*0.62+t*0.8)*0.03+k2*cos(dot(k2,p)*1.6+t*1.3+noise(p*0.08)*2.0)*0.025)*patches;
}
#endif
`
/** The surf band: each breaker rises as the water shoals, its face steep toward the beach and its back long, then
 *  collapses into the foam the water chunk draws. Uses the same clock as the foam, so crest and foam line up. */
const GLSL_SURF = /* glsl */ `
float surfShore(float z){ return pathX(z)+shoreOf(z); }
float surfHeight(vec2 p){
  float depth=-land(p);
  vec2 b=breaker(p); float f=b.x; float id=b.y+step(0.5,f); // counted from the crest, so a wave's face and back share one height
  float sets=(0.45+0.55*smoothstep(-0.3,0.6,sin(id*1.37)))*(0.35+0.65*step(0.3,hash(vec2(id,9.0))));
  float along=0.55+0.6*noise(vec2(p.y*0.06,id*1.7)); // a wave is higher in some stretches of the beach than in others
  float grow=(1.0-smoothstep(0.45,0.8,depth))*smoothstep(0.05,0.3,depth); // builds over the bar, spent at the water line
  float face=smoothstep(0.8,0.995,f), back=1.0-smoothstep(0.0,0.6,f);
  return 0.3*max(face*face,back*back)*grow*sets*along;
}
`
const GLSL_WATER = /* glsl */ `
void waterSlope(vec3 p, float depth, inout vec2 g){
  // Each breaker steepens as the water shoals, then collapses into foam.
  vec2 b=breaker(p.xz); float f=b.x;
  float shoal=(1.0-smoothstep(0.5,2.6,depth))*smoothstep(-0.02,0.15,depth);
  float face=sin(6.2832*f)*exp(-f*2.2)*0.15*shoal*(0.7+0.6*hash(vec2(b.y,5.0)));
  g.x+=face; g.y+=face*0.25*pathDX(p.z);
  g+=crossSea(p.xz)*smoothstep(0.3,1.5,depth);
  float far=smoothstep(25.0,90.0,distance(p.xz,eye.xz));
  vec2 rq=p.xz*vec2(0.9,2.2)+vec2(eye.w*0.25,eye.w*0.05); float r0=noise(rq);
  g+=vec2(noise(rq+vec2(0.08,0.0))-r0,noise(rq+vec2(0.0,0.08))-r0)/0.08*0.035*(1.0-far)*smoothstep(0.3,1.2,depth); // cat's paws of wind
}
void waterColour(vec3 p, float depth, float lit, inout vec3 body, inout float foam, inout float fres){
  // Turquoise over the sand: the shallows show more of the water and mirror less of the sky.
  float shallow=1.0-smoothstep(0.1,1.6,depth);
  body=mix(body,body*vec3(0.82,1.22,1.16)+vec3(0.0,0.03,0.028)*(0.4+0.6*lit),shallow*0.8);
  fres*=mix(1.0,0.55,shallow);
  fres*=1.0-0.45*smoothstep(0.3,0.6,sun.y)*(1.0-smoothstep(2.0,14.0,depth));
  fres*=1.0-0.35*smoothstep(0.3,0.6,sun.y)*smoothstep(25.0,90.0,distance(p.xz,eye.xz)); // far out by day: more of the sea's own blue, less of the pale haze
  { vec3 v=normalize(p-eye.xyz); vec3 rr=reflect(v,vec3(0.0,1.0,0.0)); float sh=pow(max(dot(rr,uSunDir),0.0),12.0)*smoothstep(0.3,0.6,sun.y); body+=sunCol.rgb*sh*0.05*lit; } // the broad noon sheen on the water toward the sun // by day the near sea shows its own colour more than mirrored cloud
  // At night a broad, broken path of moonlight runs across the water toward you, under the moon.
  if(sun.w>0.05){ vec3 v=normalize(p-eye.xyz); vec3 rr=reflect(v,vec3(0.0,1.0,0.0));
    float path=pow(max(dot(rr,uMoonDir),0.0),260.0)*2.2*smoothstep(0.35,0.75,noise(p.xz*vec2(0.8,3.2)+vec2(eye.w*0.4,0.0)));
    float mn=smoothstep(0.6,0.95,sun.w); body+=vec3(0.55,0.63,0.82)*path*mn*1.6; fres*=1.0-0.6*min(path,1.0)*mn; } // only once the sun is well gone
  // Foam: a line along each breaking crest, whitewater spreading behind it, and the run-up at the edge.
  vec2 b=breaker(p.xz); float f=b.x; float id=b.y;
  float set=(0.45+0.55*smoothstep(-0.3,0.6,sin(id*1.37)))*step(0.3,hash(vec2(id,9.0))); // waves come in sets: a few strong, then quieter ones
  float breaking=(1.0-smoothstep(0.45,1.25,depth))*smoothstep(-0.02,0.1,depth)*smoothstep(0.22,0.5,noise(vec2(p.z*0.045,id*3.1))*0.7+noise(vec2(p.z*0.17,id))*0.3)*(0.6+0.5*noise(vec2(p.z*0.05,id)))*set; // each wave breaks in stretches, not all along the beach
  float lace=0.55+0.45*noise(p.xz*vec2(5.0,1.6)+vec2(id*7.0,eye.w*0.25));
  // How much of a wave one pixel spans, from the phase before fract() so the jump at each crest does not count.
  float fw=fwidth(b.x+b.y)*1.5; float keep=1.0-smoothstep(0.08,0.25,fw);
  // The crest line, and white water tumbling over the top of the face; gone where it would only flicker.
  float crest=max(1.0-smoothstep(0.0,0.04+0.1*noise(vec2(p.z*0.15,id*2.3))+fw,f),smoothstep(0.9,0.99,f)*0.9)*keep;
  float white=exp(-f*2.2)*smoothstep(0.2,0.6,noise(p.xz*vec2(1.6,0.6)+id*3.1+vec2(f*2.0,0.0))+0.25*noise(p.xz*5.0))*0.95; // the broken wave leaves a mass of foam behind it
  float edge=1.0-smoothstep(0.0,0.11+0.07*noise(p.xz*2.0+eye.w*0.2)+fwidth(depth)*2.0,depth);
  float carpet=(1.0-smoothstep(0.08,0.6,depth))*smoothstep(0.42,0.75,noise(p.xz*vec2(0.9,0.35)+vec2(eye.w*0.06,id)))*0.55; // the spent foam lying in the shallows
  vec2 ride=foamTex(p.xz+vec2(eye.w*1.5,id*3.0)); // moves landward with the crest
  vec2 drift=foamTex(p.xz*0.7+vec2(eye.w*0.15,0.0)); // the spent foam drifts slowly
  float tumble=crest*mix(0.6,1.0,ride.x)+white*mix(ride.y,ride.x,0.4);
  foam=clamp(max(max(tumble*breaking*2.3,carpet*mix(0.3,1.0,drift.x)*1.8),edge*(0.5+0.5*max(drift.x,lace-0.4))),0.0,1.0);
  body*=1.0-0.4*smoothstep(0.78,0.97,f)*breaking*keep; // the steep dark face of the wave just before it tumbles
  fres*=1.0-0.35*smoothstep(0.78,0.97,f)*breaking;
}
`

/** 1 in the evening light: the sun on the sea side, low but up, and not yet dusk. Morning stays pale. */
const GLSL_EVENING = /* glsl */ `
#ifndef MEER_EVENING
#define MEER_EVENING
float evening(){ return smoothstep(0.3,0.6,sun.x)*(1.0-smoothstep(0.3,0.55,sun.y))*(1.0-smoothstep(0.05,0.3,sun.w)); }
vec3 eveningGrade(vec3 c){
  float e=evening(); if(e<=0.0) return c;
  float l=dot(c,vec3(0.3,0.59,0.11));
  vec3 g=c*vec3(1.16,1.0,0.80); // warmer
  g=mix(vec3(l),g,1.18); // a little richer
  g=mix(g,g*g*1.75,0.42)*0.95; // and the haze lifted, so the light has depth
  g/=1.0+max(l-0.5,0.0)*2.4; // the glare off the water stays golden instead of burning out
  return mix(c,max(g,vec3(0.0)),e*0.85); // the saturation boost must not push a channel below zero
}
#endif
`

/** Driftwood on the dry beach, and a sand fence of stakes on the dune side of the boards. Fixed by place, so nothing moves. */
function driftAndFence() {
  const out: { kind: "log" | "post"; x: number; z: number; turn: number; length: number; radius: number }[] = []
  const r = rng(808)
  for (let z = 20; z > -300; z -= r.range(5, 19)) { // in loose groups with long empty stretches between
    // a log where the high tide left it, mostly lying along the beach
    const x = pathX(z) + shoreOf(z) * r.range(0.6, 0.8) // on the dry sand above the high-water mark
    out.push({ kind: "log", x, z, turn: r.range(-0.5, 0.5) + (r() < 0.3 ? 1.2 : 0), length: r.range(1.8, 4.2), radius: r.range(0.11, 0.24) }) // big enough to read from the boards
    for (let k = 0; k < 2; k++) if (r() < 0.5) out.push({ kind: "log", x: x + r.range(-1.2, 1.2), z: z + r.range(-1.5, 1.5), turn: r() * 6.28, length: r.range(0.3, 0.7), radius: r.range(0.02, 0.04) }) // twigs and splinters
    if (r() < 0.35) out.push({ kind: "log", x: x + r.range(-0.6, 0.6), z: z + r.range(-0.8, 0.8), turn: r.range(-1.5, 1.5), length: r.range(0.5, 1.1), radius: r.range(0.04, 0.08) })
  }
  for (let z = 22; z > -300; ) {
    // stretches of fence with gaps where the sand has buried it
    const run = r.range(4, 10)
    for (let k = 0; k < run; k += r.range(0.55, 0.75)) {
      const zz = z - k, x = pathX(zz) - 2.6 - Math.sin(zz * 0.21) * 0.25
      out.push({ kind: "post", x: x + r.range(-0.04, 0.04), z: zz, turn: r() * 6.28, length: r.range(0.55, 0.85), radius: r.range(0.025, 0.04) })
    }
    z -= run + r.range(3, 9)
  }
  return out
}

export const meer: World = {
  id: "meer",
  name: "Meer",
  pathX,
  height,
  treeSpot,
  lampSpot,
  wildSpot(i, r) {
    // Wind-shaped pines on the dunes to the left; the right stays open to the sea.
    return { species: WILD[i % WILD.length], seed: 21 + i, x: -(11 + r() * 22), z: -(i / 30) * 84 + (r() - 0.5) * 4, size: 0.85 + r() * 0.5 }
  },
  // Brighter and airier than the moss garden: blue mornings, gold and rose over the water in the evening.
  stops: [
    stop(-20, "07142e", "13284a", "2e4a66", "a4c0e8", 0.6, "5a7ab8", "2a3a50", 0.42, "3a5278", 0.85),
    stop(-9, "13235a", "43508a", "c08a78", "a8bce0", 0.6, "7a90d0", "5a6478", 0.7, "a98476", 0.7),
    stop(-2, "22407e", "6a78ac", "f8a060", "ff9048", 1.5, "96a4d4", "7a7060", 0.76, "f4a070", 0.5),
    stop(6, "4a86c0", "a8c6d4", "f5d4a4", "ffc47e", 2.7, "a8c0e0", "7a7258", 0.56, "ffdcb4", 0.36),
    stop(18, "3484c8", "86c0e0", "c4dcea", "ffe8b8", 3.0, "a4cbee", "7e7c60", 0.52, "fff6ea", 0.2),
    stop(42, "2878c8", "72b6e2", "b6d4e8", "fff2d8", 3.1, "a4d0f4", "84826a", 0.52, "ffffff", 0.15),
  ],
  // Looking a little to the right of the path: more open sea in the picture, and the evening sun over it.
  view: { up: 5.6, back: 11.2, look: 3.4, side: 7 },
  // Sea pinks and pale stars in the sand, a few leaves blown from the trees, sea kale; no ferns.
  flowers: { star: 0.6, fern: 0, fallen: 0.28, hosta: 0.12, pink: 0.65, size: 2.3 },
  // The sun swings less far to the sides, so the evening sun stands over the sea in the picture.
  sunSwing: 0.45,
  // The whole path a little to the right: the noon sun stands over the sea and lays its path of light on the water.
  sunShift: 0.15,
  // The evening sun is drawn lower, just above the sea; the moon stands over the water to the right, so its path lies on the sea.
  sunLift: 0.38,
  // Sky, far sea and their mirror image at half size: they are soft anyway, and it keeps the sea as cheap as the moss garden.
  skyScale: 0.5,
  // Standing still or seated, the sky is drawn at full size every fourth frame instead.
  skyEvery: 4,
  moon: [0.27, 0.09, -0.958],
  focusTurn: -1.1,
  // The moon's disc only once the sun is well gone, so at dusk it does not stand beside the sun like a second one.
  moonFrom: 0.6,
  // Seated in the sand beside the boards: the horizon a little below the middle, the seedling right of it, the time on the left.
  focus: { pitch: -0.02, side: 0.62, offDeck: true, timer: "left" },
  // Zen: on the dune beside the driftwood, over beach and surf to the lighthouse and the evening sun.
  zen: { x: 5.4, z: -8.6, lift: 0.6, yaw: 33, pitch: -1 },
  props: driftAndFence,
  // Driftwood bleached silver by sun and salt.
  propTint: hex("d6cfc2"),
  stones: { slabs: false, boulders: false },
  // The boardwalk stands a hand above the sand, planks across, an edge beam and posts.
  deck: { width: 1.5, lift: 0.3, pitch: 0.27 },
  // A lantern on a weathered post beside the boards, like the posts in the lake but standing in the sand.
  sign: {
    // A square post with a plain glass lantern and a flat lid, as on a beach path.
    profile: [
      [0.0001, -0.1, 2], [0.075, -0.1, 2], [0.065, 1.0, 2], [0.1, 1.02, 2], [0.1, 1.05, 2], [0.085, 1.06, 1], [0.085, 1.24, 1],
      [0.11, 1.25, 2], [0.11, 1.29, 2], [0.04, 1.31, 2], [0.0001, 1.32, 2],
    ],
    sides: 4, wobble: 0.004, light: 1.44,
  },

  water: { level: 0, waves: 1, deep: DEEP, shallow: SHALLOW, clear: 1.35, surf: { inner: 3, outer: 9 }, mirror: 12 },
  sound: { day: "meer", night: "meer-nacht" },
  glsl: {
    land: GLSL_LAND,
    ground: GLSL_GROUND,
    surface: GLSL_BREAK + GLSL_SURFACE,
    water: GLSL_BREAK + GLSL_CROSS + GLSL_WATER,
    surf: GLSL_BREAK + GLSL_SURF,
    // The haze counts from the sea; nothing laid over it.
    veil: /* glsl */ `float fogFloor(vec3 p){ return 0.0; }
${GLSL_EVENING}
vec3 veil(vec3 c, vec3 p){
  // In the morning haze the near dune stays darker, so the pale distance has something to stand against.
  float morning=smoothstep(0.25,0.55,-sun.x)*(1.0-smoothstep(0.05,0.3,sun.w));
  float near=1.0-smoothstep(6.0,26.0,distance(p.xz,eye.xz));
  c*=1.0-0.22*morning*near;
  // By day the light gets a little more bite: deeper mid-tones, so the pale sand and sea do not wash out.
  float day=smoothstep(0.35,0.6,sun.y)*(1.0-sun.w);
  float lum=dot(c,vec3(0.3,0.59,0.11));
  c=mix(c,mix(vec3(lum),c,1.15)*mix(1.0,0.88,smoothstep(0.0,0.6,lum)),day*0.8);
  c/=1.0+max(lum-0.75,0.0)*0.8*day; // sun on the water glitters instead of burning a white patch
  return eveningGrade(c);
}`,
    // Marram: tall grey-green tufts with straw-coloured tips; between the tufts only a few short blades.
    grass: /* glsl */ `void blade(vec2 p, float isl, float rz, inout float h, inout vec3 base, inout vec3 tip){
  float tall=mix(0.32,1.0,isl)*(0.55+0.45*rz);
  h*=tall*mix(1.6,2.6,isl)*(1.0-0.6*(1.0-isl)*step(0.45,rz));
  if(fogSun.w>0.0) h*=mix(0.25,1.0,smoothstep(2.5,12.0,distance(p,eye.xz))); // seated in the dune, the near marram must not close the view
  base=mix(vec3(0.11,0.14,0.105),vec3(0.16,0.20,0.15),rz);
  tip=mix(vec3(0.24,0.30,0.20),vec3(0.44,0.41,0.26),smoothstep(0.45,0.95,rz)*0.8+0.2*noise(p*0.7));
}`,
    horizon: GLSL_EVENING + GLSL_CROSS + GLSL_LIGHTHOUSE + GLSL_HORIZON +
      /* glsl */ `vec3 horizon(vec3 c, vec3 d, float sd, float night, float warm){ vec3 h=lighthouse(horizonSea(c,d,sd,night,warm),d,night);
  // Evening gold low over the sea: the sky warms toward the horizon on the side of the sun.
  float e=evening(); float low=1.0-smoothstep(-0.05,0.45,d.y); float toSun=0.55+0.45*max(dot(normalize(d.xz+1e-5),normalize(uSunDir.xz+1e-5)),0.0);
  h=mix(h,h*vec3(1.22,0.97,0.70)+vec3(0.10,0.045,0.0)*low*toSun,e*low*toSun*0.85);
  h=mix(h,h*vec3(0.74,0.84,1.04),e*smoothstep(0.12,0.6,d.y)*0.7); // a deeper blue overhead frames the gold
  return eveningGrade(h); }`,
  },
}
