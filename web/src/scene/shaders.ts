import * as self from "./shaders.ts"

// All GLSL. The scene is drawn in linear light into an HDR buffer, then graded.
const GLOBALS = /* glsl */ `
layout(std140) uniform G {
  mat4 VP; mat4 SM;
  vec4 eye;     // xyz, time
  vec4 sun;     // direction, night
  vec4 sunCol;  // rgb, wind
  vec4 ambT; vec4 ambB; // w of both: where a world may draw a bed around the growing tree (x z); no bed is drawn any more,
                        // so it lies far outside the land. fogSun.w: above 0 while seated (how far the seat reaches)
  vec4 fog;     // rgb, density
  vec4 fogSun;  // rgb, unused
  vec4 pulse;   // xyz, age in seconds (negative: none)
  vec4 misc;    // lamp count, shadow texel, width, height
  vec4 seat;    // the growing tree one sits at (or the zen seat): x z, reach (0 when walking), 1 on the zen seat
  vec4 lamp[16];
};
`
/** Must match land.ts. */
const LAND = /* glsl */ `
/*@LAND*/
vec3 landN(vec2 p){ float e=0.12; float h=land(p); return normalize(vec3(h-land(p+vec2(e,0.0)), e, h-land(p+vec2(0.0,e)))); }
`
const NOISE = /* glsl */ `
/** An integer hash on the bits of the two coordinates: lowbias32 by Chris Wellons (hash-prospector, Unlicense). */
uint lb32(uint x){ x^=x>>16; x*=0x7feb352du; x^=x>>15; x*=0x846ca68bu; x^=x>>16; return x; }
float hash(vec2 p){ uvec2 u=floatBitsToUint(p+0.0); return float(lb32(u.x^lb32(u.y+0x9e3779b9u))>>8)*(1.0/16777216.0); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
/** Voronoi pebbles: distance to the pebble centre, width of the gap to the next, and the pebble's own number. */
vec3 pebbles(vec2 p){ vec2 i=floor(p),f=fract(p); float d1=8.0,d2=8.0; float id=0.0;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y); vec2 h=vec2(hash(i+o),hash(i+o+17.0)); vec2 r=o+0.15+0.7*h-f; float d=dot(r,r);
    if(d<d1){ d2=d1; d1=d; id=hash(i+o+5.0); } else if(d<d2) d2=d; }
  return vec3(sqrt(d1),sqrt(d2)-sqrt(d1),id); }
float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=0.5; } return s; }
`
const LIGHT = /* glsl */ `
uniform highp sampler2DShadow uShadow;
/** The sky (with the world's far land) as drawn this frame, when the world draws it on its own (World.skyScale). */
uniform sampler2D uSky;
vec3 skyBehind(vec3 p){ vec4 q=VP*vec4(p,1.0); return texture(uSky,clamp(q.xy/q.w*0.5+0.5,0.0,1.0)).rgb; }
float shade(vec3 p, float bias){
  vec4 s = SM*vec4(p,1.0); vec3 q = s.xyz*0.5+0.5;
  vec2 e = abs(s.xy); float edge = 1.0-smoothstep(0.82,0.98,max(e.x,e.y));
  if(edge<=0.0||q.z>=1.0) return 1.0;
  float t = misc.y*1.4; float v=0.0;
  if(fogSun.w>0.0&&seat.w<0.5){ // seated close in focus every edge is large on screen: twelve taps on a turning disc instead of four, no stairs (not on the zen seat, which looks into the distance: seat.w 1)
    float ang=fract(sin(dot(p.xz,vec2(12.9898,78.233)))*43758.5453)*6.2832; mat2 R=mat2(cos(ang),sin(ang),-sin(ang),cos(ang));
    vec2 D[12]=vec2[12](vec2(-0.326,-0.406),vec2(-0.840,-0.074),vec2(-0.696,0.457),vec2(-0.203,0.621),vec2(0.962,-0.195),vec2(0.473,-0.480),
      vec2(0.519,0.767),vec2(0.185,-0.893),vec2(0.507,0.064),vec2(0.896,0.412),vec2(-0.322,-0.933),vec2(-0.792,-0.598));
    for(int i=0;i<12;i++) v+=texture(uShadow,vec3(q.xy+R*D[i]*t*1.6,q.z-bias));
    return mix(1.0, v/12.0, edge);
  }
  v+=texture(uShadow,vec3(q.xy+vec2(-0.6,-0.9)*t,q.z-bias)); v+=texture(uShadow,vec3(q.xy+vec2(0.9,-0.5)*t,q.z-bias));
  v+=texture(uShadow,vec3(q.xy+vec2(-0.9,0.5)*t,q.z-bias)); v+=texture(uShadow,vec3(q.xy+vec2(0.5,0.9)*t,q.z-bias));
  return mix(1.0, v*0.25, edge);
}
vec3 lamps(vec3 p){
  vec3 c=vec3(0.0); int n=int(misc.x);
  for(int i=0;i<n;i++){ vec3 d=p-lamp[i].xyz; float q=dot(d,d); c+=lamp[i].w/(0.35+q*1.15)*exp(-q*0.05); }
  return c*vec3(1.0,0.56,0.2);
}
float clearing(vec2 p){ return fogSun.w<=0.0?0.0:1.0-smoothstep(0.55,1.25,distance(p,vec2(ambT.w,ambB.w))/fogSun.w); } // a world's bed: none any more
/** Seated, the grass around the young tree only lies lower, fading out without an edge: no bed, no ring on the ground. */
float lowered(vec2 p){ return seat.z<=0.0?0.0:0.7*(1.0-smoothstep(0.2,1.0,distance(p,seat.xy)/(seat.z*0.95))); }
vec3 ambient(vec3 n){ return mix(ambB.rgb,ambT.rgb,n.y*0.5+0.5); }
/*@VEIL*/
vec3 haze(vec3 c, vec3 p){
  vec3 v=p-eye.xyz; float d=length(v); v/=d;
  float f=1.0-exp(-pow(d*fog.w,1.7)); f*=mix(1.0,0.72,smoothstep(0.0,7.0,p.y-fogFloor(p)));
  float s=pow(max(dot(v,sun.xyz),0.0),5.0);
  return veil(mix(c, mix(fog.rgb,fogSun.rgb,s*0.7), clamp(f,0.0,0.985)), p);
}
float ringAt(vec3 p){
  if(pulse.w<0.0) return 0.0;
  float d=distance(p.xz,pulse.xz); float r=pulse.w*6.5;
  return exp(-pow((d-r)*0.75,2.0))*exp(-pulse.w*0.42)*smoothstep(0.0,0.25,pulse.w);
}
`
const WIND = /* glsl */ `
vec2 gust(vec3 p){
  float t=eye.w; float w=sunCol.w;
  float a=sin(dot(p.xz,vec2(0.31,0.17))-t*0.85)+0.6*sin(dot(p.xz,vec2(-0.13,0.43))-t*1.25+1.7);
  float b=sin(p.x*1.9+p.z*1.3+t*2.3)*0.35;
  return vec2(0.55+a*0.45+b, 0.16+a*0.16-b*0.5)*w;
}
`
const HEAD = `#version 300 es
precision highp float; precision highp int;
`

export const groundVS = HEAD + GLOBALS + LAND + /* glsl */ `
layout(location=0) in vec2 a; uniform vec2 uCentre; out vec3 vP;
void main(){ vec2 p=a+uCentre; vP=vec3(p.x,land(p),p.y); gl_Position=VP*vec4(vP,1.0); }`
const SURFACE = /* glsl */ `
/*@SURFACE*/
`
export const GROUND_COLOUR = /* glsl */ `
/*@GROUND*/
`
export const groundFS = HEAD + GLOBALS + LAND + NOISE + LIGHT + GROUND_COLOUR + SURFACE + /* glsl */ `
in vec3 vP; out vec4 o;
void main(){
  vec3 n=landN(vP.xz); vec3 bump; float occ;
  vec3 c=surface(vP,n,bump,occ);
  float s=shade(vP+n*0.03,0.0012);
  float d=max(dot(bump,sun.xyz),0.0)*0.85+0.15;
  vec3 l=sunCol.rgb*d*s+ambient(bump)*(0.7+0.3*s)*occ+lamps(vP+vec3(0.0,0.1,0.0))*1.0;
  c*=l; c+=vec3(1.0,0.86,0.5)*ringAt(vP)*0.28;
  o=vec4(haze(c,vP),1.0);
}`

export const grassVS = HEAD + GLOBALS + LAND + NOISE + LIGHT + WIND + GROUND_COLOUR + /* glsl */ `
/*@GRASS*/
layout(location=0) in vec2 a; layout(location=1) in vec4 r;
uniform vec4 uPatch; // centre xz, size, blade scale
out vec3 vC; 
void main(){
  vec2 p=uPatch.xy+(fract(r.xy-uPatch.xy/uPatch.z)-0.5)*uPatch.z;
  vec3 b=vec3(p.x,land(p),p.y);
  float m=trail(p); float clump=noise(p*0.9+3.0);
  float edge=1.0-smoothstep(0.36,0.5,max(abs(p.x-uPatch.x),abs(p.y-uPatch.y))/uPatch.z);
  float isl=drift(p);
  float h=(0.14+0.3*r.z*r.z+0.24*clump*clump)*mix(1.0,1.25,isl)*uPatch.w*(1.0-smoothstep(0.02,0.4,m))*edge*(1.0-lowered(p)); // as dense as the original meadow, a little taller in the drifts
  vec3 base=mix(meadow(p),vec3(0.15,0.22,0.045),isl); vec3 tip=mix(base*1.4,vec3(0.31,0.34,0.15),isl*(0.3+0.4*r.w)+0.1*step(0.82,r.z));
  blade(p,isl,r.z,h,base,tip); // each world may grow its own grass
  if(fogSun.w>0.0) h*=mix(0.3,1.0,smoothstep(3.0,16.0,distance(p,eye.xz))); // seated low, the near grass stays short so the view stays open
  float ang=r.w*6.283; vec2 side=vec2(cos(ang),sin(ang));
  float t=a.y; vec2 w=gust(b); float ring=ringAt(b);
  vec2 out2=ring>0.001?normalize(p-pulse.xz+0.001):vec2(0.0);
  vec2 arch=normalize(vec2(0.6,0.8)+side*0.9)*(0.22+0.15*r.z)*isl; // the grass falls over to one side, like Hakone grass
  vec2 bend=side.yx*vec2(-1.0,1.0)*(0.16+0.22*r.z)*(1.0-isl)+arch+w*0.42+out2*ring*1.1;
  float wide=0.021*uPatch.w*(1.0-t*t*0.92)*clamp(h*4.0,0.3,1.0);
  vec3 q=b; q.xz+=side*a.x*wide+bend*h*t*t; q.y+=h*t*(1.0-0.22*dot(bend,bend)*t);
  if(h<0.012) q=b-vec3(0.0,0.1,0.0);
  float s=shade(b+vec3(0.0,0.1,0.0),0.002);
  vec3 n=normalize(landN(p)+vec3(side.y,0.0,-side.x)*0.25);
  vec3 c=mix(base*0.86,tip,t);
  vec3 v=normalize(q-eye.xyz); float through=pow(max(dot(v,sun.xyz),0.0),3.0);
  float d=max(dot(n,sun.xyz),0.0)*0.75+0.25;
  vec3 l=sunCol.rgb*s*(d+through*t*1.1)+ambient(n)*mix(0.55,1.0,t)*(0.8+0.2*s)+lamps(q)*0.95;
  c*=l; c+=vec3(1.0,0.85,0.45)*ring*(0.08+t*0.6);
  vC=haze(c,q); gl_Position=VP*vec4(q,1.0);
}`
export const flatFS = HEAD + `in vec3 vC; out vec4 o; void main(){ o=vec4(vC,1.0); }`

const GROW = /* glsl */ `
uniform vec4 uPlace; // xyz, turn
uniform vec4 uTree;  // growth, size, phase, shimmer
vec3 place(vec3 p){ float c=cos(uPlace.w),s=sin(uPlace.w); return uPlace.xyz+vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z)*uTree.y*mix(0.5,1.0,smoothstep(0.0,1.0,uTree.x)); } // a young tree is a small whole tree, see sized() in engine.ts
vec3 spin(vec3 n){ float c=cos(uPlace.w),s=sin(uPlace.w); return vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z); }
vec3 sway(vec3 q, float y, float hang){
  vec2 w=gust(uPlace.xyz+vec3(uTree.z)); float k=y*y*0.0042+hang*0.10;
  q.xz+=w*k; q.xz+=0.5*hang*0.14*sin(eye.w*1.1+q.xz*1.6+uTree.z)*sunCol.w; return q;
}
`
const BARK_IN = /* glsl */ `
layout(location=0) in vec3 aC; layout(location=1) in vec3 aQ; layout(location=2) in vec3 aN; layout(location=3) in vec4 aB;
vec3 bark(out float y){
  float g=uTree.x; float k=clamp((g-aB.z)/max(aB.y-aB.z,0.0001),0.0,1.0);
  float r=aB.x*k*pow(clamp((g-aB.z)/max(1.0-aB.z,0.001),0.0,1.0),0.8);
  vec3 p=mix(aQ,aC,k); y=p.y; return sway(place(p+aN*r),p.y,0.0);
}
`
export const barkVS = HEAD + GLOBALS + LAND + LIGHT + WIND + GROW + BARK_IN + /* glsl */ `
out vec3 vP; out vec3 vN; out vec2 vT;
void main(){ float y; vP=bark(y); vN=spin(aN); vT=vec2(atan(aN.z,aN.x),aB.w); gl_Position=VP*vec4(vP,1.0); }`
export const barkFS = HEAD + GLOBALS + LAND + NOISE + LIGHT + /* glsl */ `
in vec3 vP; in vec3 vN; in vec2 vT; uniform vec3 uBarkA,uBarkB; uniform float uPaper,uFade; uniform vec4 uTree; out vec4 o;
void main(){
  vec3 n=normalize(vN);
  // Bark by kind (uPaper): 0 furrowed, 2 bamboo, 3 cherry with lenticels, 4 pine in plates, 5 birch.
  float a=vT.x, y=vT.y;
  float fur=noise(vec2(a*4.5,y*0.8))*0.55+noise(vec2(a*10.0,y*2.1))*0.3+noise(vec2(a*24.0,y*5.0))*0.15;
  float ridge=smoothstep(0.32,0.62,fur);
  vec3 c=mix(uBarkA,uBarkB,ridge)*(0.82+0.3*noise(vec2(a*40.0,y*18.0)));
  c*=mix(0.55,1.0,smoothstep(0.18,0.34,fur)); // dark crevices between the ridges
  if(uPaper>5.5){ // Scots pine (forest only): grey furrowed plates low down, thin rust-orange bark higher up
    float up=smoothstep(2.0,8.0,vP.y-land(vP.xz)-0.6*noise(vec2(a*2.0,y*0.5)));
    float plate=noise(vec2(a*3.0+y*0.4,y*1.7))*0.65+noise(vec2(a*9.0,y*5.0))*0.35;
    vec3 low=mix(vec3(0.06,0.05,0.042),vec3(0.22,0.19,0.16),smoothstep(0.35,0.7,plate));
    vec3 high=mix(vec3(0.16,0.07,0.032),vec3(0.38,0.18,0.08),noise(vec2(a*6.0,y*3.0)));
    c=mix(low,high,up);
  } else if(uPaper>4.5){ // birch: white, with dark horizontal lenticels and black rough patches toward the foot
    c=uBarkB*(0.88+0.18*noise(vec2(a*3.0,y*2.0)));
    float len=smoothstep(0.62,0.72,noise(vec2(a*2.2,y*11.0)))*smoothstep(0.35,0.6,noise(vec2(a*6.0,y*1.3)+4.0));
    float blot=smoothstep(0.55,0.75,noise(vec2(a*1.4,y*1.1)+9.0)+0.45*(1.0-smoothstep(0.2,2.2,y)));
    c=mix(c,uBarkA,max(len*0.85,blot*0.92));
  } else if(uPaper>3.5){ // pine: rust plates split by dark seams
    vec2 q=vec2(a*5.5,y*4.2+noise(vec2(a*3.0,y))*0.8); q.x+=floor(q.y)*0.5+noise(vec2(floor(q.y),3.0))*0.6; vec2 f=fract(q)-0.5; float plate=noise(floor(q)+3.0);
    float seam=smoothstep(0.4,0.49,max(abs(f.x)*0.9,abs(f.y)));
    c=mix(uBarkB*mix(0.8,1.15,plate),uBarkA*0.6,seam);
  } else if(uPaper>2.5){ // cherry: smooth, dark, with pale horizontal lenticels
    c=mix(uBarkA,uBarkB,noise(vec2(a*2.0,y*1.5)))*(0.9+0.15*noise(vec2(a*30.0,y*4.0)));
    float len=smoothstep(0.72,0.8,noise(vec2(a*1.6,y*15.0)))*smoothstep(0.3,0.6,noise(vec2(a*7.0,y*2.0)));
    c=mix(c,uBarkB*1.7,len*0.7);
  } else if(uPaper>1.5){ // bamboo: smooth culm, ringed nodes
    c=mix(uBarkA,uBarkB,0.5+0.5*noise(vec2(a*2.0,y*6.0)));
    float k=abs(fract(y*2.9)-0.5); c*=1.0-0.5*(1.0-smoothstep(0.0,0.045,k))+0.12*smoothstep(0.1,0.5,k);
  }
  if(uPaper<1.5||uPaper>2.5){ // moss on the upper side of limbs and around the foot
    float foot=1.0-smoothstep(0.1,0.9,vP.y-land(vP.xz));
    float m=clamp(smoothstep(0.35,0.9,n.y)*0.8+foot,0.0,1.0)*smoothstep(0.45,0.7,noise(vec2(a*6.0,y*3.0)+7.0));
    c=mix(c,vec3(0.10,0.19,0.04)*(0.8+0.4*noise(vec2(a*30.0,y*20.0))),m*0.85);
  }
  // A shoot is green before it is wood.
  c=mix(vec3(0.30,0.46,0.14),c,smoothstep(0.12,0.45,uTree.x));
  float s=shade(vP+n*0.05,0.0018);
  float d=smoothstep(-0.25,0.9,dot(n,sun.xyz));
  vec3 v=normalize(eye.xyz-vP); float rim=pow(1.0-max(dot(n,v),0.0),3.0)*max(dot(-v,sun.xyz)*0.5+0.5,0.0);
  vec3 l=sunCol.rgb*s*(d+rim*0.5)+ambient(n)*0.9+lamps(vP)*(0.75);
  if(uPaper>5.5){ float e=pow(1.0-abs(dot(n,v)),3.0)*max(dot(-v,sun.xyz),0.0); l=sunCol.rgb*s*d+ambient(n)*0.5+sunCol.rgb*e*1.6+lamps(vP)*0.75; } // against the low sun: dark, a bright seam along the edge
  float al=uFade>=1.0?1.0:clamp(uFade*1.25-fract(52.9829*fract(dot(floor(gl_FragCoord.xy),vec2(0.06711,0.00584))))*0.25,0.0,1.0); if(al<0.04) discard;
  o=vec4(haze(c*l,vP),al);
}`
const LEAF_IN = /* glsl */ `
layout(location=0) in vec2 a; layout(location=1) in vec4 aP; layout(location=2) in vec4 aN; layout(location=3) in vec4 aT; layout(location=4) in float aH;
uniform vec4 uLeaf; // cell, seedling cell, thin scale, card tilt
uniform vec4 uCrown; // crown centre in the world, radius
uniform vec3 uRight,uUp;
out vec2 vUV;
vec3 leafAt(out float k){
  float g=uTree.x;
  k=smoothstep(aP.w,aP.w+0.11,g)*(1.0-smoothstep(aT.w-0.08,aT.w,g));
  k*=1.0+0.14*sin(3.1416*clamp((g-aP.w)/0.11,0.0,1.0));
  vec3 c=sway(place(aP.xyz),aP.y,aH);
  float t=aT.y+sin(eye.w*(1.3+aT.x)+aP.x*7.0+aP.z*5.0)*0.10*sunCol.w;
  float seedling=step(aT.x,-0.5), young=1.0-seedling;
  // A new leaf unfolds: it opens from a narrow, folded bud to its full width while it grows.
  float age=clamp((g-aP.w)/0.2,0.0,1.0);
  vec2 q0=a*2.0-1.0; q0.x*=mix(1.0,mix(0.22,1.0,smoothstep(0.0,0.8,age)),young);
  vec2 q=mat2(cos(t),sin(t),-sin(t),cos(t))*q0;
  float s=aN.w*0.5*k*uTree.y*mix(0.68,1.0,smoothstep(0.0,0.75,g))*mix(uLeaf.z,1.0,seedling);
  float cell=mix(uLeaf.x,uLeaf.y,seedling);
  vUV=(vec2(mod(cell,4.0),floor(cell/4.0))+vec2(a.x,1.0-a.y))/4.0;
  // Each card half turns to the camera and half keeps its own place in the crown, so leaves are seen
  // at an angle, foreshortened and overlapping, rather than as stickers all facing the lens.
  vec3 n=spin(aN.xyz); vec3 side=normalize(cross(n,abs(n.y)>0.92?vec3(1.0,0.0,0.0):vec3(0.0,1.0,0.0))); vec3 lift=cross(side,n);
  vec3 R=normalize(mix(uRight,side,mix(0.6,0.3,young))), U=normalize(mix(uUp,lift,mix(0.6,0.3,young)));
  return c+(R*q.x+U*q.y)*s;
}
`
export const leafVS = HEAD + GLOBALS + LAND + LIGHT + WIND + GROW + LEAF_IN + /* glsl */ `
out vec3 vP; out vec3 vN; out vec3 vT; out float vS; out float vO; out float vH; out float vF;
void main(){ float k; vP=leafAt(k); vec3 vol=vP-uCrown.xyz; float young=step(-0.5,aT.x);
  vN=normalize(mix(spin(aN.xyz),normalize(vol+vec3(0.0,0.001,0.0)),0.15*young)); vO=mix(1.0,clamp(length(vol)/max(uCrown.w,0.1),0.0,1.0),young); vF=young*(1.0-smoothstep(0.5,0.86,uTree.x));
  vH=mix(0.7,clamp(vol.y/max(uCrown.w,0.1)*0.6+0.5,0.0,1.0),young); vT=vec3(aT.x,aT.z,k);
  // (vF: the whole young tree is fresh green, then turns into its colour all at once) 
  vS=shade(vP+vN*0.35+sun.xyz*0.25,0.002); gl_Position=k<0.01?vec4(2.0,2.0,2.0,1.0):VP*vec4(vP,1.0); }`
export const leafFS = HEAD + GLOBALS + LIGHT + /* glsl */ `
in vec2 vUV; in vec3 vP; in vec3 vN; in vec3 vT; in float vS; in float vO; in float vH; in float vF; uniform sampler2D uAtlas; uniform vec3 uA,uB,uC,uHeart; uniform float uFade; uniform vec4 uTree; uniform vec4 uCrown; out vec4 o;
void main(){
  vec4 t=texture(uAtlas,vUV);
  float lod=max(0.0,log2(length(fwidth(vUV))*2048.0)); float al=t.a*(1.0+lod*0.2);
  al=clamp((al-(0.45-0.05*min(lod,3.0)))/max(fwidth(al)*1.8,0.0001)+0.5,0.0,1.0)*(uFade>=1.0?1.0:clamp(uFade*1.25-fract(52.9829*fract(dot(floor(gl_FragCoord.xy),vec2(0.06711,0.00584))))*0.25,0.0,1.0)); if(al<0.04) discard;
  float tone=t.r/max(t.a,0.35);
  vec3 n=normalize(vN); vec3 v=normalize(eye.xyz-vP);
  // Lit per pixel as one body, not card by card: a normal from the crown's centre, its height and how deep in it a pixel lies.
  float young=step(-0.5,vT.x); vec3 vol=(vP-uCrown.xyz)*vec3(1.0,1.3,1.0); float R=max(uCrown.w,0.1);
  n=normalize(mix(n,normalize(vol+vec3(0.0,0.001,0.0)),0.65*young));
  float hP=mix(vH,clamp(vol.y/R*0.5+0.5,0.0,1.0),young), inP=mix(1.0,clamp(length(vol)/R,0.0,1.0),young);
  // Painted in three tones: deep, body and light, with some cards leaning to the accent.
  float d=dot(n,sun.xyz); float lit=(0.2+0.8*smoothstep(-0.75,0.8,d))*mix(0.68,1.0,vS);
  vec3 body=vT.x<-0.5?vec3(0.24,0.42,0.11):mix(uB,uC,smoothstep(0.85,1.0,vT.x)*0.25);
  vec3 deep=vT.x<-0.5?vec3(0.08,0.20,0.06):mix(uA,vec3(dot(uA,vec3(0.3,0.5,0.2)))*vec3(0.85,0.92,1.3),0.4); deep=mix(deep,body*0.5,0.3); // shade leans cool, not to olive, and keeps some colour
  // A young tree wears its own colour from the start, only lighter, so it never changes hue.
  body=mix(body,min(body*1.3+0.04,vec3(1.0)),vF*0.7); deep=mix(deep,mix(deep,body,0.3),vF*0.7);
  body=mix(body,uC,smoothstep(0.45,1.0,hP)*0.55*step(0.0,vT.x)); // the top of the crown leans to the accent, warm in the light
  vec3 c=mix(deep,body,clamp(0.22+lit*0.95+(tone-0.75)*0.5,0.0,1.0));
  c*=0.84+0.24*tone; // the light painted into each leaf: darker stalk, lit tip, a folded half
  c*=mix(0.55,1.05,smoothstep(0.35,0.95,inP))*mix(0.7,1.12,hP)*(vT.x<-0.5?1.0:(0.6+0.52*vT.y)*(1.0+0.22*pow(1.0-abs(dot(n,v)),2.0))); // each cloud lit on top, dark below, its rim catching light // and the crown as one body: dim inside and below, lit at its shell and on top
  c=mix(c,uHeart,t.g/max(t.a,0.3)*step(0.0,vT.x)*0.85);
  float through=pow(max(dot(-v,sun.xyz),0.0),2.5)*(0.35+0.65*vS);
  c=mix(c,body*(0.85+0.3*tone),clamp(through*0.75,0.0,0.75)); // against the light a leaf glows in its own colour instead of going brown
  float rim=pow(1.0-abs(dot(n,v)),2.0);
  vec3 l=sunCol.rgb*(lit*0.86+through*(0.3+0.42*rim)*smoothstep(0.2,0.9,vT.y))+ambient(n)*(0.56+0.6*vT.y)+lamps(vP)*(0.8);
  c=c*l+body*uTree.w*vec3(1.0,0.82,0.5)*(0.5+tone)*(1.0-0.8*vF)*(vT.x<-0.5?0.2:1.0); // the young green does not glow
  c+=ambT.rgb*smoothstep(0.62,1.0,hP)*0.12*step(0.0,vT.x); // the sky's own light on the top of the crown
  float m=max(c.r,max(c.g,c.b)); c*=1.0/(1.0+0.13*max(0.0,m-0.6)*m); // pale blossom keeps its shape against the sun
  o=vec4(haze(c,vP),al);
}`
export const barkShadowVS = HEAD + GLOBALS + WIND + GROW + BARK_IN + `void main(){ float y; gl_Position=SM*vec4(bark(y),1.0); }`
export const leafShadowVS = HEAD + GLOBALS + WIND + GROW + LEAF_IN + `void main(){ float k; vec3 p=leafAt(k); gl_Position=k<0.01?vec4(2.0,2.0,2.0,1.0):SM*vec4(p,1.0); }`
// three.js gives every target a colour buffer, so even depth-only passes must write a colour.
export const emptyFS = HEAD + `out vec4 o; void main(){ o=vec4(0.0); }`
export const leafShadowFS = HEAD + `in vec2 vUV; uniform sampler2D uAtlas; out vec4 o; void main(){ if(texture(uAtlas,vUV).a<0.4) discard; o=vec4(0.0); }`

// Stones, lamp bodies: instanced solids. aI = place + turn, aS = scale + kind, aG = glow
const SOLID_IN = /* glsl */ `
layout(location=0) in vec3 a; layout(location=1) in vec3 aN; layout(location=2) in float aM; layout(location=3) in vec4 aI; layout(location=4) in vec4 aS;
vec3 solid(){ float c=cos(aI.w),s=sin(aI.w); vec3 p=a*aS.xyz; return aI.xyz+vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z); }
`
export const solidVS = HEAD + GLOBALS + NOISE + SOLID_IN + /* glsl */ `
out vec3 vP; out vec3 vN; out vec3 vM; out vec3 vG; uniform vec4 uTint;
void main(){ vP=solid(); vG=vec3(a.x*aS.x,a.z,hash(aI.xz));
  if(uTint.w>1.5&&aM>1.5&&aS.y>2.0){ // living stems: thinner toward the top, leaning a little each its own way
    float u=a.y+0.5, h=hash(aI.xz); vec2 off=(vP.xz-aI.xz)*(-0.5*u); vP.xz+=off+vec2(h-0.5,fract(h*7.3)-0.5)*u*u*aS.y*0.035; } float c=cos(aI.w),s=sin(aI.w); vec3 n=normalize(aN/aS.xyz); vN=vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z); vM=vec3(aM,(aS.y<0.08&&aM<0.5)?-1.0:aS.w,a.y); gl_Position=VP*vec4(vP,1.0); }`
export const solidFS = HEAD + GLOBALS + NOISE + LIGHT + /* glsl */ `
in vec3 vP; in vec3 vN; in vec3 vM; in vec3 vG; out vec4 o; uniform vec4 uTint;
void main(){
  vec3 n=normalize(vN); float g=noise(vP.xz*6.0+vP.y*9.0)*0.6+noise(vP.xy*17.0)*0.4;
  vec3 stone=mix(vec3(0.21,0.22,0.21),vec3(0.43,0.42,0.39),g)*(0.85+0.3*noise(vP.xz*31.0+vP.y*23.0)); // weathered granite
  stone=mix(stone,vec3(0.12,0.22,0.05),smoothstep(0.45,0.7,noise(vP.xz*2.6+5.0))*smoothstep(0.2,0.9,n.y)*(vM.y<-0.5?0.15:0.9)); // moss on boulders, hardly any on the slabs
  float s=shade(vP+n*0.04,0.0016); float d=smoothstep(-0.15,0.95,dot(n,sun.xyz));
  bool wood=vM.x>1.5;
  if(wood){ float gr=noise(vec2((vP.x+vP.z)*38.0,vP.y*2.5))*0.6+noise(vec2((vP.x-vP.z)*90.0,vP.y*7.0))*0.4; // weathered wood, grain along the post
    stone=mix(vec3(0.10,0.075,0.055),vec3(0.30,0.25,0.19),gr)*mix(0.7,1.0,smoothstep(0.0,0.4,vM.z));
    if(uTint.w>1.5){ // living pine stems (the forest): grey furrowed plates low down, rust-orange thin bark higher up
      float up=smoothstep(1.2,7.0,vP.y-0.3*noise(vP.xz*3.0));
      float plate=noise(vec2(atan(n.z,n.x)*3.0+vP.y*0.4,vP.y*1.7))*0.65+noise(vec2(atan(n.z,n.x)*9.0,vP.y*5.0))*0.35;
      vec3 low=mix(vec3(0.07,0.055,0.045),vec3(0.24,0.2,0.16),smoothstep(0.35,0.7,plate));
      vec3 high=mix(vec3(0.15,0.065,0.03),vec3(0.36,0.17,0.075),gr);
      stone=mix(low,high,up)*mix(0.85,1.1,noise(vP.xz*0.7));
    } else stone=mix(stone,uTint.rgb*(0.55+0.6*gr),uTint.w); // a world may bleach its own driftwood and posts
    if(vM.y<-1.5){ // the round planks of a zen seat's jetty (kind -2), seen close: grain along each plank, each its own tone
      float k=vG.z, k2=fract(k*7.13), x=vG.x, u=vG.y; // x: along the plank, u: around it (-1..1)
      float drift=noise(vec2(x*1.4+k*40.0,k*3.0)), wav=noise(vec2(x*2.4,k*7.0+u*0.6))*1.6+noise(vec2(x*9.0,k))*0.35;
      float lines=0.5+0.5*sin((u*4.0+wav)*6.2832); // wavy lines of late wood along the plank, a few across its round
      float streak=noise(vec2(x*14.0,u*7.0+k*5.0)); // the weather's fine grey furrows
      float knot=smoothstep(0.8,0.88,noise(vec2(x*3.5+k*13.0,u*1.3+k)));
      float crack=smoothstep(0.05,0.0,abs(u-0.35+0.25*noise(vec2(x*1.3,k*5.0))))*smoothstep(0.5,0.65,noise(vec2(x*0.8,k*9.0)));
      float b=clamp(0.22+0.42*drift+0.42*(lines-0.5)+0.3*(streak-0.5),0.0,1.0);
      vec3 dark=vec3(0.075,0.055,0.04), lite=mix(vec3(0.29,0.225,0.16),vec3(0.31,0.29,0.26),step(0.7,k2)*0.8); // the jetty's wood; a few planks silvered
      stone=mix(dark,lite,b)*(1.0-0.5*knot)*(1.0-0.65*crack)*(0.78+0.4*k)*mix(0.65,1.0,smoothstep(0.0,0.4,vM.z)); } }
  vec3 amb=ambient(n); if(wood&&uTint.w<1.5) amb=mix(amb,vec3(dot(amb,vec3(0.3,0.45,0.25)))*vec3(1.04,1.0,0.94),0.65*uTint.w); // bleached wood keeps its own grey in the shade instead of turning sky blue
  vec3 l=sunCol.rgb*s*d+amb+lamps(vP)*0.4*(step(vM.x,0.5)+(wood?1.0:0.0));
  if(wood&&vM.y<-1.5){ vec3 v=normalize(eye.xyz-vP); l+=amb*(0.18+1.0*sun.w)+(sunCol.rgb+vec3(0.05,0.06,0.08))*0.35*pow(1.0-abs(dot(n,v)),3.0); } // the seat's planks take up the sky's light (and the moon's at night), and catch it along their round edges
  if(wood&&uTint.w>1.5){ vec3 v=normalize(eye.xyz-vP); l=sunCol.rgb*s*d*0.5+amb*0.42; l+=sunCol.rgb*pow(1.0-abs(dot(n,v)),2.5)*max(dot(-v,sun.xyz),0.0)*2.0; } // backlit stems: a bright seam along their edge
  vec3 c=stone*l;
  if(vM.x>0.5&&!wood){ // the paper drum of a lamp
    vec3 paper=vec3(0.62,0.56,0.45)*(0.9+0.1*sin(vM.z*70.0)); vec3 cold=paper*l;
    vec3 v=normalize(eye.xyz-vP); float core=pow(max(dot(n,v),0.0),1.3);
    vec3 warm=mix(vec3(1.0,0.36,0.08),vec3(1.0,0.78,0.40),core)*(1.1+2.0*core);
    c=mix(cold,warm*mix(0.72,1.0,sun.w)+cold*0.35,vM.y);
  }
  vec3 hz=haze(c,vP);
  if(wood&&uTint.w>1.5){ // far living stems: their upper part goes into the bright haze, where the crowns would be, instead of standing bare
    float far=smoothstep(14.0,40.0,distance(vP.xz,eye.xz))*smoothstep(7.0,16.0,vP.y);
    hz=mix(hz,textureSize(uSky,0).x>2?skyBehind(vP):fog.rgb,far*0.92); }
  o=vec4(hz,1.0);
}`
export const solidShadowVS = HEAD + GLOBALS + SOLID_IN + `void main(){ gl_Position=SM*vec4(solid(),1.0); }`

// Meadow flowers. aR: random place (or world place when w<0), aF: cell, size, colour index, seed
export const flowerVS = HEAD + GLOBALS + LAND + NOISE + LIGHT + WIND + GROUND_COLOUR + /* glsl */ `
layout(location=0) in vec2 a; layout(location=1) in vec4 aR; layout(location=2) in vec4 aF;
uniform vec3 uRight,uUp; uniform vec4 uPatch; out vec2 vUV; out vec3 vC; out vec3 vH; out float vF; out vec3 vP;
void main(){
  bool fixedSpot=aR.w<0.0; vec2 p=fixedSpot?aR.xy:uPatch.xy+(fract(aR.xy-uPatch.xy/uPatch.z)-0.5)*uPatch.z;
  float drift=noise(p*0.23+aF.x*9.0+11.0);
  float k=fixedSpot?aR.z:smoothstep(0.5,0.72,drift)*(1.0-smoothstep(0.02,0.3,trail(p)))*(1.0-smoothstep(0.36,0.5,max(abs(p.x-uPatch.x),abs(p.y-uPatch.y))/uPatch.z));
  k*=1.0-lowered(p);
  if(fogSun.w>0.0) k*=smoothstep(1.2,2.6,distance(p,eye.xz));
  float h=0.2+0.26*aF.w; vec3 b=vec3(p.x,land(p),p.y); vec2 w=gust(b); float ring=ringAt(b);
  float s=aF.y*k*(1.0+ring*0.7); vec2 q=a*2.0-1.0; vec3 c;
  if(aF.x>9.5){ // a fallen leaf lies flat on the moss
    float an=aF.w*6.283; vec3 ax=vec3(cos(an),0.0,sin(an)), ay=vec3(-sin(an),0.0,cos(an)); c=b+vec3(0.0,0.035,0.0);
    vP=c+(ax*q.x+ay*q.y)*s*0.5;
  } else if(aF.x>7.5){ // hosta and fern stand up from the ground
    c=b+vec3(w.x*0.1*s,s*0.5,w.y*0.1*s); vP=c+(uRight*q.x+vec3(0.0,1.0,0.0)*q.y)*s*0.5+vec3(w.x,0.0,w.y)*0.12*s*max(q.y,0.0);
  } else {
    c=b+vec3(w.x*0.16*h,h*0.45,w.y*0.16*h);
    vec3 face=normalize(uUp*0.4+normalize(cross(uRight,vec3(0.0,1.0,0.0)))*-0.4+vec3(0.0,0.6,0.0));
    vP=c+(uRight*q.x+face*q.y)*s*0.5;
  }
  vUV=(vec2(mod(aF.x,4.0),floor(aF.x/4.0))+vec2(a.x,1.0-a.y))/4.0;
  vec3 col=aF.z<0.5?vec3(0.93,0.92,0.86):aF.z<1.5?vec3(0.15,0.27,0.19):aF.z<2.5?vec3(0.11,0.24,0.07):aF.z<3.5?vec3(0.60,0.08,0.045):aF.z<4.5?vec3(0.86,0.63,0.12):aF.z<5.5?vec3(0.62,0.62,0.85):vec3(0.86,0.50,0.62);
  float sh=shade(b+vec3(0.0,0.25,0.0),0.002);
  vec3 l=sunCol.rgb*sh*0.75+ambient(vec3(0.0,1.0,0.0))*0.95+lamps(c);
  vC=col*l+col*ring*0.5; vH=vec3(0.85,0.55,0.1)*l; vF=k; gl_Position=k<0.02?vec4(2.0,2.0,2.0,1.0):VP*vec4(vP,1.0);
}`
export const flowerFS = HEAD + GLOBALS + LIGHT + /* glsl */ `
in vec2 vUV; in vec3 vC; in vec3 vH; in float vF; in vec3 vP; uniform sampler2D uAtlas; out vec4 o;
void main(){ vec4 t=texture(uAtlas,vUV); float al=clamp((t.a-0.45)/max(fwidth(t.a),0.0001)+0.5,0.0,1.0); if(al<0.05) discard;
  vec3 c=vC*(0.6+0.45*t.r/max(t.a,0.35)); c=mix(c,vH,t.g/max(t.a,0.3)); o=vec4(haze(c,vP),al); }`

// Things in the air. mode 0 halo, 1 mote or firefly, 2 drifting petal, 3 rising burst, 4 water, 5 firefly rising from a finished tree
export const airVS = HEAD + GLOBALS + LAND + WIND + /* glsl */ `
layout(location=0) in vec2 a; layout(location=1) in vec4 aP; layout(location=2) in vec4 aC; layout(location=3) in vec4 aE;
uniform vec3 uRight,uUp; uniform vec3 uBox; out vec2 vQ; out vec4 vC; out float vH; flat out float vK;
void main(){
  float mode=aE.x, size=aP.w, t=eye.w; vec3 p=aP.xyz; vec4 c=aC; vec2 q=a*2.0-1.0; vK=0.0;
  if(mode<0.5){ c.rgb*=aC.a; }
  else if(mode>4.5){
    // floats up from crown or foot, drifts aside, flickers softly and goes out after its life (aE.z); stronger at night
    float age=t-aE.w, life=aE.z, r1=fract(aE.y*57.3), r2=fract(aE.y*91.7), r3=fract(aE.y*13.1);
    if(age<0.0||age>life){ gl_Position=vec4(2.0,2.0,2.0,1.0); return; }
    p+=vec3(sin(age*0.9+r1*6.3)*0.22+age*0.12*(r2-0.5),age*(0.3+0.25*r3),cos(age*0.7+r2*6.3)*0.22);
    float flick=0.6+0.4*sin(age*6.5+r1*20.0)*sin(age*2.9+r3*9.0);
    float env=smoothstep(0.0,0.6,age)*(1.0-smoothstep(life*0.55,life,age));
    c.rgb=vec3(1.0,0.78,0.3)*mix(0.9,2.2,smoothstep(0.05,0.6,sun.w))*flick*env*smoothstep(0.6,1.6,distance(p,eye.xyz));
    size*=mix(0.75,1.2,sun.w);
  }
  else if(mode<1.5){
    vec3 b=vec3(26.0,5.0,26.0); vec3 drift=vec3(sin(t*0.21+aE.y*40.0),sin(t*0.33+aE.y*70.0)*0.5,cos(t*0.17+aE.y*55.0))*0.9+vec3(t*0.10*sunCol.w,t*0.03,0.0);
    p=uBox+(fract(aP.xyz+(drift-uBox)/b)-0.5)*b; p.y=land(p.xz)+0.25+fract(aP.y+drift.y*0.05)*mix(4.2,1.9,sun.w);
    float blink=mix(0.55+0.45*sin(t*0.9+aE.y*90.0),pow(max(sin(t*0.8+aE.y*80.0),0.0),5.0),sun.w);
    float d=distance(p,eye.xyz); c.rgb=mix(sunCol.rgb*0.16,vec3(1.25,1.05,0.30)*1.5,sun.w)*blink*smoothstep(1.2,3.0,d)*(1.0-smoothstep(11.0,15.0,d));
    size*=mix(0.6,1.35,sun.w);
  } else {
    float life=aE.z, age=mode<2.5?mod(t+aE.y*life,life):t-aE.w-aE.y*(mode<3.5?0.7:0.55); float k=age/life;
    if(age<0.0||k>1.0){ gl_Position=vec4(2.0,2.0,2.0,1.0); return; }
    float r1=fract(aE.y*57.3), r2=fract(aE.y*91.7); float an=r1*6.283; vec3 dir=vec3(cos(an),0.0,sin(an));
    vec2 w=gust(p);
    if(mode<2.5){ p+=dir*(0.4+r2)*aC.a; float floorY=land(p.xz); p.y=mix(p.y,floorY,k); p.xz+=w*age*0.28+vec2(sin(age*1.3+an),cos(age*1.1+an))*0.35; }
    else if(mode<3.5){ p+=dir*aC.a*(0.25+r2*1.5)*(1.0-exp(-age*1.5)); p.y+=(1.0-exp(-age*1.1))*(0.6+r1*2.4)-0.14*age*age; p.xz+=w*age*0.35; p.y=max(p.y,land(p.xz)+0.03); }
    else { p+=dir*0.9*sqrt(r2)*aC.a; p.y-=age*age*4.4; }
    float spinA=age*(1.2+r1*2.2)+an; q.x*=mix(1.0,abs(cos(age*(1.6+r2))),step(mode,3.5)); q=mat2(cos(spinA),sin(spinA),-sin(spinA),cos(spinA))*q;
    if(mode>3.5) q=(a*2.0-1.0)*vec2(0.5,2.2);
    vec3 l=mix(sunCol.rgb*0.55+ambT.rgb*0.9,vec3(1.0),mode<2.5?0.0:0.25); c.rgb*=l; c.a=smoothstep(0.0,0.06,k)*(1.0-smoothstep(0.8,1.0,k)); vK=mode>3.5?2.0:1.0;
  }
  if(mode>1.5) c.a*=smoothstep(1.2,3.2,distance(p,eye.xyz)); // petals right at the lens would be large blank discs
  vec3 at=p+(uRight*q.x+uUp*q.y)*size; vH=mode<0.5?(at.y-land(p.xz))/size:1.0;
  vQ=a*2.0-1.0; vC=c; gl_Position=VP*vec4(at,1.0);
}`
export const airFS = HEAD + /* glsl */ `
in vec2 vQ; in vec4 vC; in float vH; flat in float vK; out vec4 o;
void main(){ float d=length(vQ);
  if(vK<0.5){ float g=max(0.0,1.0-d); o=vec4(vC.rgb*(g*g*g*0.75+smoothstep(0.24,0.0,d))*smoothstep(0.0,0.45,vH),0.0); } // fades before it meets the ground
  else if(vK<1.5){ float m=1.0-smoothstep(0.80,0.98,length(vec2(vQ.x*1.5,vQ.y)+vec2(0.0,0.1*vQ.x*vQ.x))); o=vec4(vC.rgb*(0.82+0.18*vQ.y),1.0)*m*vC.a; }
  else { float m=1.0-smoothstep(0.4,1.0,d); o=vec4(vC.rgb,0.5)*m*vC.a; } }`

export const birdVS = HEAD + GLOBALS + /* glsl */ `
layout(location=0) in vec3 a; uniform vec4 uBird; uniform vec4 uWay; out vec3 vC;
void main(){ vec3 p=a; float f=uWay.z; p.y+=abs(a.x)*f*0.9-abs(a.x)*abs(a.x)*f*0.35; p.x*=1.0-abs(f)*0.22; p*=uBird.w;
  vec3 fwd=normalize(vec3(uWay.x,0.04,uWay.y)); vec3 r=normalize(cross(fwd,vec3(0.0,1.0,0.0))); vec3 q=uBird.xyz+r*p.x+vec3(0.0,1.0,0.0)*p.y+fwd*p.z;
  vC=mix(ambB.rgb*0.16+vec3(0.02,0.022,0.03),fog.rgb,0.3); gl_Position=VP*vec4(q,1.0); }`

const SCREEN_VS = HEAD + `out vec2 vUV; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); vUV=p; gl_Position=vec4(p*2.0-1.0,0.9999,1.0); }`
export const screenVS = SCREEN_VS
/** Catmull-Rom from nine bilinear taps (uTex, uIn = 1/size). Sky picture and enlargement share it. */
const CR = /* glsl */ `
vec3 cr(vec2 uv){
  vec2 p=uv/uIn; vec2 t=floor(p-0.5)+0.5; vec2 f=p-t;
  vec2 w0=f*(-0.5+f*(1.0-0.5*f)), w1=1.0+f*f*(-2.5+1.5*f), w2=f*(0.5+f*(2.0-1.5*f)), w3=f*f*(-0.5+0.5*f);
  vec2 w12=w1+w2, o12=w2/w12;
  vec2 a=(t-1.0)*uIn, b=(t+o12)*uIn, d=(t+2.0)*uIn;
  vec3 c=texture(uTex,vec2(a.x,a.y)).rgb*w0.x*w0.y+texture(uTex,vec2(b.x,a.y)).rgb*w12.x*w0.y+texture(uTex,vec2(d.x,a.y)).rgb*w3.x*w0.y
        +texture(uTex,vec2(a.x,b.y)).rgb*w0.x*w12.y+texture(uTex,b).rgb*w12.x*w12.y+texture(uTex,vec2(d.x,b.y)).rgb*w3.x*w12.y
        +texture(uTex,vec2(a.x,d.y)).rgb*w0.x*w3.y+texture(uTex,vec2(b.x,d.y)).rgb*w12.x*w3.y+texture(uTex,vec2(d.x,d.y)).rgb*w3.x*w3.y;
  return max(c,0.0);
}
`
/**
 * Enlarges a picture drawn smaller than the screen: Catmull-Rom from nine bilinear taps, then a contrast-adaptive
 * sharpening in the manner of AMD's RCAS (FSR 1, MIT), limited so that it never rings at edges.
 */
export const upscaleFS = HEAD + /* glsl */ `
in vec2 vUV; uniform sampler2D uTex; uniform vec2 uIn, uOut; uniform float uSharp; out vec4 o;
` + CR + /* glsl */ `
void main(){
  vec3 c=cr(vUV);
  vec3 n=texture(uTex,vUV+vec2(0.0,uOut.y)).rgb, s=texture(uTex,vUV-vec2(0.0,uOut.y)).rgb, e=texture(uTex,vUV+vec2(uOut.x,0.0)).rgb, w=texture(uTex,vUV-vec2(uOut.x,0.0)).rgb;
  vec3 mn=min(min(min(n,s),min(e,w)),c), mx=max(max(max(n,s),max(e,w)),c);
  vec3 hitMin=mn/(4.0*mx+1e-4), hitMax=(1.0-mx)/(4.0*mn-4.0-1e-4);
  vec3 l=max(-hitMin,hitMax); float lobe=max(-0.1875,min(max(l.r,max(l.g,l.b)),0.0))*uSharp;
  o=vec4(clamp((lobe*(n+s+e+w)+c)/(4.0*lobe+1.0),0.0,1.0),1.0);
}`
/** The sky drawn at its own, lower resolution, laid in behind everything. */
export const skyCopyFS = HEAD + `in vec2 vUV; uniform sampler2D uTex; uniform vec2 uIn; out vec4 o;
` + CR + `void main(){ o=vec4(cr(vUV),1.0); }` // bicubic, so ridges and peaks stay smooth

/** The whole sky for one direction: colour, sun, moon and stars, clouds, and the world's far land. The water reflects it too. */
const SKY = /* glsl */ `
uniform vec3 uTop,uMid,uLow,uCloud,uSunDir,uMoonDir;
uniform float uCover; // how cloudy, 0 nearly clear .. 1 dense; 0.5 the sky as it always was
/** Slope of the open sea's swell at p: a few long waves rolling in from +x. Shared by the water and by a horizon that paints the far sea. */
vec2 swell(vec2 p, float t){
  vec4 K[4]=vec4[4](vec4(-0.96,0.28,0.32,0.55),vec4(-0.80,-0.60,0.51,0.75),vec4(-0.99,0.12,0.83,1.05),vec4(-0.60,0.80,1.37,1.4));
  vec2 g=vec2(0.0);
  for(int i=0;i<4;i++){ vec2 k=K[i].xy; float f=K[i].z, sp=K[i].w; g+=k*0.11*cos(dot(k,p)*f+t*sp); }
  return g;
}
/*@HORIZON*/
vec3 skyAt(vec3 d){
  float y=d.y;
  float sd=max(dot(d,uSunDir),0.0); float night=sun.w;
  vec3 c=mix(uLow,uMid,smoothstep(-0.02,0.20,y)); c=mix(c,uTop,smoothstep(0.14,0.66,y));
  float warm=smoothstep(-0.16,0.06,uSunDir.y);
  c+=fogSun.rgb*(pow(sd,7.0)*0.30+pow(sd,60.0)*0.35)*warm;
  // stars and moon
  if(night>0.02){
    vec2 sp=d.xz/(y+0.55)*52.0; vec2 id=floor(sp); float h=hash(id); vec2 f=fract(sp)-0.5-(vec2(hash(id+3.0),hash(id+8.0))-0.5)*0.7;
    float tw=0.6+0.4*sin(eye.w*(0.6+h*1.6)+h*60.0); c+=vec3(0.85,0.9,1.0)*step(0.84,h)*smoothstep(0.10*(0.4+0.6*fract(h*37.0)),0.0,length(f))*tw*night*smoothstep(0.05,0.35,y)*0.95;
    float md=dot(d,uMoonDir); float disc=smoothstep(0.999785,0.999825,md);
    
    float mf=MOON_FROM>0.0?smoothstep(MOON_FROM,MOON_FROM+0.15,night):1.0; // a world may keep the disc away until night has come
    c=mix(c,vec3(1.0,0.96,0.86)*(1.5-0.85*smoothstep(0.42,0.66,noise(d.xy*150.0+3.0)*0.6+noise(d.xy*330.0)*0.4)),disc*night*mf);
    c+=vec3(0.45,0.55,0.75)*(pow(max(md,0.0),2600.0)*0.35+pow(max(md,0.0),40.0)*0.16)*night*mf;
  }
  c+=vec3(1.0,0.86,0.6)*smoothstep(0.99925,0.9997,sd)*6.0*smoothstep(-0.06,0.03,uSunDir.y);
  // clouds, long and low, brushed by a slow wind
  if(y>0.0){
    vec2 p=d.xz/(y+0.30)*vec2(1.25,1.9)+vec2(eye.w*0.006,0.0); vec2 wq=vec2(fbm(p*1.1+2.0),fbm(p*1.1+9.0));
    float n=fbm(p*1.15+wq*0.95); float n2=fbm(p*1.15+wq*0.95+vec2(uSunDir.x,-0.4)*0.14);
    float th=0.50+(0.5-uCover)*0.24;
    float m=smoothstep(th,th+0.13,n)*smoothstep(0.005,0.09,y)*(1.0-smoothstep(0.55,0.95,y));
    float lit=clamp(0.50+(n-n2)*4.2+(y-0.1)*0.5,0.0,1.0); vec3 cc=mix(mix(uMid,uTop,0.35)*0.92+uCloud*0.10,uCloud*mix(1.65,1.05,max(night,1.0-warm)),lit);
    cc+=fogSun.rgb*pow(sd,6.0)*0.4*warm; c=mix(c,cc,m*mix(0.86,0.5,night));
  }
  return horizon(c,d,sd,night,warm);
}
`
export const skyFS = HEAD + GLOBALS + NOISE + SKY + /* glsl */ `
in vec2 vUV; out vec4 o;
uniform vec3 uRight,uUp,uFwd; uniform vec2 uTan;
void main(){
  vec2 q=(vUV*2.0-1.0)*uTan; vec3 d=normalize(uFwd+uRight*q.x+uUp*q.y);
  o=vec4(skyAt(d),1.0);
}`

/** The last picture's depth as distance along the view, half size: for mirror images on water in the next picture. */
export const depthCopyFS = HEAD + `in vec2 vUV; uniform sampler2D uDepth; uniform vec2 uNF; out vec4 o;
void main(){ float d=texture(uDepth,vUV).r*2.0-1.0; float z=2.0*uNF.x*uNF.y/(uNF.y+uNF.x-d*(uNF.y-uNF.x)); o=vec4(z,0.0,0.0,1.0); }`
export const blurFS = HEAD + /* glsl */ `
in vec2 vUV; out vec4 o; uniform sampler2D uTex; uniform vec2 uStep; uniform float uCut;
void main(){ vec3 c=vec3(0.0);
  // 13-tap tent: soft, and steady when the camera moves
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec3 t=texture(uTex,vUV+vec2(x,y)*uStep*1.35).rgb; c+=t*(2.0-abs(float(x)))*(2.0-abs(float(y)))/16.0; }
  if(uCut>0.0){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(uCut,uCut*2.2,l); c=min(c,vec3(6.0)); }
  o=vec4(c,1.0); }`

export const raysFS = HEAD + /* glsl */ `
in vec2 vUV; out vec4 o; uniform sampler2D uTex; uniform highp sampler2D uDepth; uniform vec3 uAt;
void main(){ vec2 s=(uAt.xy-vUV)/30.0; vec2 p=vUV; float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(0.067,0.0058)))); p+=s*j; vec3 c=vec3(0.0); float w=1.0;
  for(int i=0;i<30;i++){ float sky=step(0.99999,texture(uDepth,p).r); c+=min(texture(uTex,p).rgb,vec3(1.6))*sky*w; w*=0.955; p+=s; }
  float r=length((vUV-uAt.xy)*vec2(1.6,1.0)); o=vec4(c/30.0*uAt.z*exp(-r*1.5),1.0); }`

export const gradeFS = HEAD + /* glsl */ `
in vec2 vUV; out vec4 o; uniform sampler2D uScene,uSoft,uBloom,uBloom2,uRays; uniform highp sampler2D uDepth;
uniform vec4 uLens; // focus distance, blur amount, near, far
uniform vec4 uMood; // exposure, time, quiet, night
uniform vec2 uPx;
float dist(vec2 p){ float z=texture(uDepth,p).r*2.0-1.0; return 2.0*uLens.z*uLens.w/(uLens.w+uLens.z-z*(uLens.w-uLens.z)); }
void main(){
  vec3 c=texture(uScene,vUV).rgb;
  if(uLens.y>0.001){ float d=dist(vUV); float k=smoothstep(2.0,9.0,d/uLens.x)*uLens.y*0.45; k=max(k,(1.0-smoothstep(0.25,0.6,d/uLens.x))*uLens.y*0.9);
    // (the distance stays soft but readable: the view is the point)
    vec3 s=vec3(0.0); for(int i=0;i<8;i++){ float a=float(i)*0.785; s+=texture(uSoft,vUV+vec2(cos(a),sin(a))*uPx*5.0*k).rgb; } c=mix(c,s/8.0,k); }
  c+=texture(uBloom,vUV).rgb*0.34+texture(uBloom2,vUV).rgb*0.42+texture(uRays,vUV).rgb;
  c*=uMood.x; c=1.0-exp(-c*1.34); c=pow(c,vec3(1.0/2.2));
  float l=dot(c,vec3(0.3,0.59,0.11)); c=mix(vec3(l),c,1.14); c=mix(c,c*c*(3.0-2.0*c),0.34);
  vec2 q=vUV-0.5; float v=1.0-dot(q,q)*mix(0.34,0.72,uMood.z); c*=v;
  float g=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5); c+=(g-0.5)*0.011;
  o=vec4(c,1.0); }`


// Water: a surface at one height over the same grid as the ground. It reflects the whole sky (clouds, sun, moon,
// the world's far land), the day's lights, and lets you see into the shallows. uWater: level, waves (0 lake, 1 sea).
export const waterVS = HEAD + GLOBALS + LAND + NOISE + /* glsl */ `
layout(location=0) in vec2 a; uniform vec2 uCentre; uniform vec4 uWater; uniform vec4 uBand; out vec3 vP;
/*@SURF*/
float bandHeight(vec2 p){ float off=p.x-surfShore(p.y); return surfHeight(p)*smoothstep(-uBand.z,-uBand.z+1.0,off)*(1.0-smoothstep(uBand.w-1.0,uBand.w,off)); }
void main(){
  // The open water lies flat over the grid of the ground. The surf band follows the world's shore line in a finer grid
  // and is lifted by its breaking waves.
  vec2 p; float h=0.0;
  if(uBand.x>0.5){ float z=uBand.y+a.y; p=vec2(surfShore(z)+a.x,z); h=bandHeight(p); }
  else p=a+uCentre;
  vP=vec3(p.x,uWater.x+h,p.y); gl_Position=VP*vec4(vP,1.0);
}`
export const waterFS = HEAD + GLOBALS + LAND + NOISE + LIGHT + SKY + /* glsl */ `
in vec3 vP; out vec4 o;
uniform vec4 uWater; uniform vec3 uDeep,uShallow; uniform vec4 uBand;
/*@SURF*/
float bandHeight(vec2 p){ float off=p.x-surfShore(p.y); return surfHeight(p)*smoothstep(-uBand.z,-uBand.z+1.0,off)*(1.0-smoothstep(uBand.w-1.0,uBand.w,off)); }
/** The last picture, softened and at half size, as it was before this one: what stands at q on screen. For mirror images. */
uniform sampler2D uPrev; uniform sampler2D uPrevDepth; uniform vec4 uMirror; // steps, strength, far
/** Painted foam that tiles (about 8 units across at scale 1): x the lace of rings and bubbles, y a softer veil. */
uniform sampler2D uFoam;
vec2 foamTex(vec2 p){ return texture(uFoam,p*0.125).rg; }
vec3 sceneAt(vec3 q){ vec4 c=VP*vec4(q,1.0); vec2 uv=clamp(c.xy/c.w*0.5+0.5,0.001,0.999); return texture(uPrev,uv).rgb; }
/*@WATER*/
/** Slope of the water at p: a long swell from the open side, and small ripples that drift with the wind. */
vec2 slope(vec2 p, float far){
  float t=eye.w; float W=uWater.y; vec2 g=vec2(0.0);
  g+=swell(p,t)*W*(1.0-far*0.6);
  // ripples: two layers of drifting noise, weaker far away where they would only shimmer
  float e=0.06; float fade=1.0-far;
  vec2 q=p*1.6+vec2(t*0.11,-t*0.07), r=p*4.3+vec2(-t*0.19,t*0.13);
  float a0=noise(q), b0=noise(r);
  g+=vec2(noise(q+vec2(e,0.0))-a0,noise(q+vec2(0.0,e))-a0)/e*0.05*mix(0.6,1.0,W)*fade;
  g+=vec2(noise(r+vec2(e,0.0))-b0,noise(r+vec2(0.0,e))-b0)/e*0.022*fade*fade;
  return g;
}
void main(){
  float lvl=uWater.x;
  // inside the surf band the band draws the water; the flat water leaves it out
  // flat water and band share every pixel exactly once: the same test decides for both, so nothing is blended twice at the seam
  if(uBand.w>0.0){ float off=vP.x-surfShore(vP.z); bool inBand=off>=-uBand.z&&off<uBand.w; if((uBand.x<0.5)==inBand) discard; }
  float depth=lvl-land(vP.xz); if(depth<-0.02-(vP.y-lvl)) discard;
  float dist=distance(vP.xz,eye.xz); float far=smoothstep(8.0,70.0,dist);
  vec2 g=slope(vP.xz,far);
  if(uBand.x>0.5){ // the breaking wave's own slope, faded at the band's edges exactly as its height is
    float e=0.08, h0=bandHeight(vP.xz); g+=vec2(bandHeight(vP.xz+vec2(e,0.0))-h0,bandHeight(vP.xz+vec2(0.0,e))-h0)/e; }
  // On still water, rings travel out from the growing seed by the shore and reach further as the time runs.
  float bed=99.0; // no rings around the young tree any more (they travelled out from the seat while seated)
  float reach=1.5+seat.z*4.0;
  if(bed<reach+2.0){ float k=(1.0-uWater.y)*(1.0-smoothstep(reach-1.5,reach+2.0,bed))*smoothstep(0.0,1.0,bed);
    g+=normalize(vP.xz-seat.xy+0.001)*sin(bed*3.2-eye.w*1.1)*0.16*k*exp(-max(bed-1.0,0.0)*0.15)*(0.6+0.4*cos(bed*1.3-eye.w*0.4)); }
  // the crests of those rings catch the light as thin bright lines
  vec2 rd=vP.xz-seat.xy; float ang=atan(rd.y,rd.x);
  float wob=bed+0.06*sin(ang*7.0+eye.w*0.7)+0.04*sin(ang*13.0-eye.w*0.5); // rings bend a little, as real ones do
  float crest=bed<reach+2.0?(1.0-uWater.y)*(1.0-smoothstep(reach-1.5,reach+2.0,bed))*smoothstep(0.3,1.2,bed)*pow(max(sin(wob*3.2-eye.w*1.1),0.0),9.0)*exp(-max(bed-1.0,0.0)*0.12)*(0.45+0.55*noise(vec2(ang*5.0,bed*0.7))):0.0;
  waterSlope(vP,depth,g); // the world may add its own waves
  vec3 n=normalize(vec3(-g.x,1.0,-g.y));
  vec3 v=normalize(vP-eye.xyz);
  vec3 r=reflect(v,n); r.y=max(r.y,0.004); r=normalize(r);
  float fres=0.02+0.98*pow(1.0-clamp(dot(-v,n),0.0,1.0),5.0);
  float s=shade(vP+vec3(0.0,0.02,0.0),0.0015);
  // Where the mirrored ray leaves through the picture, read the sky already drawn this frame instead of computing it again.
  vec3 sky;
  vec4 rq=VP*vec4(eye.xyz+r*400.0,1.0); vec2 ruv=rq.xy/rq.w*0.5+0.5;
  if(textureSize(uSky,0).x>2&&rq.w>0.0&&ruv.x>0.002&&ruv.x<0.998&&ruv.y>0.002&&ruv.y<0.998) sky=texture(uSky,ruv).rgb; else sky=skyAt(r);
  sky*=mix(0.75,1.0,s); // water takes only a soft shadow
  // The shore, dunes and trees mirrored: follow the mirrored ray through the last picture and take what stands where it
  // passes behind something (its depth from the last picture). Off the picture or into open sky, the sky stays.
  if(uMirror.x>0.0){
    float jit=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); // a different start per pixel: no stripes
    float t=0.25, t0=0.0, hitK=0.0; vec2 huv=vec2(0.0); jit*=0.0;
    for(int i=0;i<16;i++){ if(float(i)>=uMirror.x) break;
      vec3 q=vP+r*t; vec4 c=VP*vec4(q,1.0); if(c.w<=0.05) break;
      vec2 uv=c.xy/c.w*0.5+0.5; if(uv.x<0.0||uv.x>1.0||uv.y<0.0||uv.y>1.0) break;
      float z=texture(uPrevDepth,uv).r;
      vec3 hp=eye.xyz+(q-eye.xyz)*(z/c.w); // the surface the last picture showed there
      if(z<c.w-0.08&&z>c.w-(1.2+0.12*c.w)&&z<uMirror.z&&hp.y>uWater.x+0.04){ // only things standing above the water, never its own floor
        // narrow down where between the last two steps the ray went behind the surface
        float a=t0, b=t;
        for(int k=0;k<5;k++){ float m=(a+b)*0.5; vec4 cm=VP*vec4(vP+r*m,1.0); vec2 um=cm.xy/cm.w*0.5+0.5; if(texture(uPrevDepth,um).r<cm.w-0.08){ b=m; uv=um; } else a=m; }
        hitK=1.0; huv=uv; break; }
      t0=t; t*=1.3; }
    if(hitK>0.0){ vec2 e=min(huv,1.0-huv); float fadeE=smoothstep(0.0,0.08,min(e.x,e.y));
      sky=mix(sky,texture(uPrev,huv).rgb*0.92,uMirror.y*fadeE); }
  }
  // the water itself, seen through its surface: clear at the shore, deep green-blue further out
  vec3 body=mix(uShallow,uDeep,smoothstep(0.0,uWater.w,depth))*(ambient(vec3(0.0,1.0,0.0))*0.9+sunCol.rgb*s*0.18);
  // a little foam where the swell runs into the shallows
  float foam=uWater.y*(1.0-smoothstep(0.0,0.16+0.06*sin(dot(vP.xz,vec2(-0.9,0.3))*0.4+eye.w*0.7),depth))*(0.6+0.4*noise(vP.xz*6.0+eye.w*0.3));
  waterColour(vP,depth,s,body,foam,fres); // ... and its own colour, surf and how much it mirrors
  // Near the shore the water mirrors the dark bank and what grows on it rather than open sky.
#ifndef BANK_MIRROR
#define BANK_MIRROR 0.5
#endif
  float bank=(1.0-smoothstep(0.0,0.8,depth))*BANK_MIRROR*(1.0-uWater.y*0.6);
  sky=mix(sky,ambient(vec3(0.0,1.0,0.0))*vec3(0.30,0.42,0.22)*0.5,bank);
  vec3 c=mix(body,sky,fres);
  // glitter: the sun or moon caught by each ripple, inside a broader sheen that lays a path of light toward you
  // by night the glitter follows the moon's disc, not the higher light that models the grove
  vec3 sh=normalize(mix(uSunDir,uMoonDir,smoothstep(0.3,0.8,sun.w))); // the sun and moon as the sky shows them
  float sr=max(dot(r,sh),0.0);
  float glint=pow(sr,mix(900.0,260.0,far));
  float sheen=pow(sr,40.0)*0.22+pow(sr,8.0)*0.05;
  c+=sunCol.rgb*(glint*mix(3.5,1.6,sun.w)+sheen*smoothstep(0.02,0.25,sun.y+0.15))*s;
  // the day's lights mirrored as narrow streaks right under each lantern, stretched by the ripples
  int nl=int(uWater.z);
  for(int i=0;i<nl;i++){ vec3 m=vec3(lamp[i].x,2.0*uWater.x-lamp[i].y,lamp[i].z)-eye.xyz; vec3 q=vP-eye.xyz;
    float am=atan(m.x,-m.z), aq=atan(q.x,-q.z); float dh=abs(am-aq);
    float vm=m.y/length(m.xz), vq=q.y/length(q.xz); float dv=vq-vm;
    float k=exp(-pow(dh/(0.006+0.006*length(g)),2.0))*exp(-pow(dv/(0.03+0.45*length(g)),2.0))*(0.55+0.45*noise(vP.xz*vec2(2.0,9.0)+eye.w*0.6));
#ifndef LAMP_MIRROR
#define LAMP_MIRROR 12.0
#endif
    c+=vec3(1.0,0.62,0.26)*lamp[i].w*k*LAMP_MIRROR; }
  c=mix(c,(ambient(vec3(0.0,1.0,0.0))+sunCol.rgb*s)*0.8,foam*0.8);
  c=mix(c,sky*1.3+sunCol.rgb*mix(0.08,0.35,sun.w),crest*mix(0.7,0.9,sun.w)); // a fine edge of light on each crest // a crest tilts toward the brighter sky and shows it; by night it catches the moon
#ifndef WATER_CLEAR
#define WATER_CLEAR 0.5
#endif
  float alpha=clamp(mix(smoothstep(-0.02,WATER_CLEAR,depth)*0.92,1.0,fres)+foam,0.0,1.0);
#ifdef WATER_AFTER
  waterAfter(vP,depth,s,v,r,c,alpha); // the world's last word: stones standing out of the water, its own sparkle
#endif
  // Toward the end of the water's grid, hand over to the world's own far water as the sky pass paints it, so no edge shows.
  float edgeK=smoothstep(52.0,74.0,max(abs(vP.x-eye.x),abs(vP.z-eye.z)));
  vec3 hz=haze(c,vP);
  if(edgeK>0.0){ float esd=max(dot(v,uSunDir),0.0); float ew=smoothstep(-0.16,0.06,uSunDir.y);
    // where the sky is drawn as its own picture, take exactly that, so the horizon line cannot step at the hand-over
  vec3 far=textureSize(uSky,0).x>2?skyBehind(vP):horizon(mix(uLow,uMid,smoothstep(-0.02,0.20,v.y)),v,esd,sun.w,ew);
  hz=mix(hz,far,edgeK); alpha=mix(alpha,1.0,edgeK); }
  o=vec4(hz,alpha);
}`

const NO_SURF = /* glsl */ `float surfShore(float z){ return 0.0; }
float surfHeight(vec2 p){ return 0.0; }`
const NO_WATER = /* glsl */ `void waterSlope(vec3 p, float depth, inout vec2 g){}
void waterColour(vec3 p, float depth, float lit, inout vec3 body, inout float foam, inout float fres){}`

/** The shaders of one world: its GLSL chunks pasted where the shared shaders leave room for them. */
export function forWorld(glsl: { land: string; ground: string; surface: string; horizon: string; grass: string; veil: string; water?: string; surf?: string }, moonFrom = 0): Shaders {
  const fill = (src: string) =>
    src.replace("/*@LAND*/", glsl.land).replace("/*@GROUND*/", glsl.ground).replace("/*@SURFACE*/", glsl.surface).replace("/*@HORIZON*/", glsl.horizon).replace("/*@GRASS*/", glsl.grass).replace("/*@VEIL*/", glsl.veil).replaceAll("/*@SURF*/", glsl.surf ?? NO_SURF).replace("/*@WATER*/", glsl.water ?? NO_WATER).replaceAll("MOON_FROM", moonFrom.toFixed(3))
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(self)) if (typeof v === "string") out[k] = fill(v)
  return out as Shaders
}
export type Shaders = { [K in keyof typeof self as (typeof self)[K] extends string ? K : never]: string }
