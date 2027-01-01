const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/FilmStudio-BUHAMdJx.js","assets/src-B7RQ5Ivb.js","assets/DepthOfFieldPass-DjZyUE_P.js","assets/src-IqS0yKKo.css"])))=>i.map(i=>d[i]);
import{An as e,B as t,Bt as n,C as r,Dt as i,F as a,G as o,Gt as s,H as c,Jt as l,L as u,Mn as d,Mt as f,Nn as p,On as m,P as h,Qt as g,S as _,Sn as ee,St as v,T as y,Tn as b,Tt as x,U as S,Ut as C,Vt as te,Wt as ne,X as re,Y as ie,Yt as ae,Z as oe,Zt as se,_ as ce,_n as le,a as ue,an as de,c as fe,cn as pe,ct as me,et as w,f as he,g as ge,gn as _e,h as ve,i as ye,in as be,k as T,kn as E,mt as xe,n as Se,nn as Ce,nt as we,o as D,on as O,p as Te,pn as Ee,pt as k,r as De,rn as Oe,s as A,sn as j,t as ke,tt as Ae,u as je,w as Me,wn as Ne,wt as M,xn as Pe,z as Fe,zt as Ie}from"./DepthOfFieldPass-DjZyUE_P.js";var N={position:[0,-2.72,10.6],target:[0,-2.1,2.6],fov:50},Le=.42;function P(e){let t=e>>>0;return()=>{t=t+0x6d2b79f5>>>0;let e=t;return e=Math.imul(e^e>>>15,e|1),e^=e+Math.imul(e^e>>>7,e|61),((e^e>>>14)>>>0)/4294967296}}var Re=(e,t,n)=>{let r=Math.min(1,Math.max(0,(n-e)/(t-e)));return r*r*(3-2*r)},F=(()=>{let e=[],t=0,n=.75;for(let r=0;r<11;r++){let i=.285+r*.011;e.push({y:t,front:n,half:.92+r*.105,rise:i}),t-=i,n+=.39+r*.006}return e})(),I=F[F.length-1],ze=I.y-I.rise;function Be(e){for(let t of F)if(e<=t.front)return t.y;return ze-(e-I.front)*.05}function Ve(e){let t=Math.min(1,Math.max(0,(e-F[0].front)/(I.front-F[0].front)));return F[0].half+t*(I.half-F[0].half)}function L(e,t){let n=t<.6?-.12-Re(-2,-9,t)*.9:t<I.front?-.12+(ze+.12)*(t-.6)/(I.front-.6):ze-(t-I.front)*.05,r=Math.max(0,Math.abs(e)-Ve(t)),i=1.5*(1-Math.exp(-r*.55))*(t<0?1-Re(0,-5,t)*.7:1),a=Math.sin(e*1.7+t*.6)*Math.cos(t*1.3-e*.4)*.12;return n+i+a*Math.min(1,r)}function R(e,t){return t>-1.6&&Math.abs(e)<Ve(t)?Math.max(Be(t),L(e,t)):L(e,t)}var He={x:5.5,back:-4.5,front:13.5,top:7},Ue=.35;function We(e){let t=Math.min(He.x,Math.max(-He.x,e[0])),n=Math.min(He.front,Math.max(He.back,e[2]));return[t,Math.min(He.top,Math.max(R(t,n)+Ue,e[1])),n]}function Ge(e){let t=Math.max(Math.tan(N.fov*Math.PI/360),.27/e);return Math.atan(t)*360/Math.PI}function Ke(e,t,n){let[r,i,a]=N.position,o=N.target[1]-i,s=N.target[2]-a,c=Math.hypot(o,s),l=o/c,u=s/c,d=2*Math.tan(N.fov*Math.PI/360),f=e*d*n,p=(.5-t)*d*n;return[r+f,i+l*n-u*p,a+u*n+l*p]}function qe(e,t,n){for(let r=3;r<16;r+=.04){let i=Ke(e,t,r);if(i[1]<R(i[0],i[2])+n)return i}return null}var Je=.42,Ye={lanterns:!0,mist:!0,mistiness:.5,clouds:!0,rain:!1,drops:!0,blue:!0,blueness:.7};function Xe(e,t){let n=e&&typeof e==`object`?e:{},r=e=>typeof n[e]==`boolean`?n[e]:t[e],i=e=>{let r=n[e];return typeof r==`number`&&Number.isFinite(r)?Math.min(1,Math.max(0,r)):t[e]};return{lanterns:r(`lanterns`),mist:r(`mist`),mistiness:i(`mistiness`),clouds:r(`clouds`),rain:r(`rain`),drops:r(`drops`),blue:r(`blue`),blueness:i(`blueness`)}}var Ze=[[F[2],.84,.36,-.2],[F[6],.94,.38,-.2],[I,1.1,.42,.45]].flatMap(([e,t,n,r])=>[-1,1].map(i=>[i*(e.half+n),e.front+r,t])),Qe=.735,$e=(e,t,n)=>Ze.some(([r,i,a])=>Math.hypot(e-r,t-i)<n*a),z={uLamps:{value:Ze.map(()=>new e)},uLampPower:{value:0},uClouds:{value:0},uSky:{value:new e},uWet:{value:0},uBlue:{value:0}};function et(e,[t,n,r]){z.uLamps.value[e].set(t,n,r,e*2.4)}var tt=`
uniform vec4 uLamps[${Ze.length}];
uniform float uLampPower;
uniform float uClouds;
uniform vec4 uSky;
uniform float uWet;
uniform float uBlue;
/** The blue filter: shade turns towards one hue (of brightness 1), what the sun touches keeps its colour. */
vec3 blueShade(vec3 c, vec3 hue, float keep) {
  float bright = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float shade = 1.0 - smoothstep(keep * 0.25, keep, bright);
  return mix(c, hue * (bright * 1.05 + 0.006), min(1.0, uBlue * 1.25) * shade);
}
/** Sun or moon behind passing clouds: 0.1 in their shade, a little over 1 in a gap. */
float sunThrough(vec3 p) {
  if (uClouds < 0.5) return 1.0;
  vec2 q = (p - uSunDir * (p.y / uSunDir.y)).xz;
  if (uSky.x > 0.5) {
    // The edge of the cloud sweeps over from the left.
    float place = clamp(0.5 + q.x * 0.09 - q.y * 0.03, 0.0, 1.0);
    return mix(0.1, 1.2, mix(uSky.y, uSky.z, smoothstep(0.0, 1.0, uSky.w * 1.7 - place * 0.7)));
  }
  // A gap comes over about every 22 s, from the left.
  float t = uTime * 0.2856 - q.x * 0.2 + q.y * 0.07;
  float open = 0.5 + 0.5 * sin(t) + 0.2 * sin(t * 1.618 + 1.0 + q.y * 0.16);
  return mix(0.1, 1.2, smoothstep(0.12, 0.85, open));
}
float flicker(float phase) {
  return 0.88 + 0.07 * sin(uTime * 7.3 + phase * 3.0) * sin(uTime * 3.1 + phase) + 0.06 * sin(uTime * 1.7 + phase * 5.0);
}
/** Light of the lanterns that reaches a place; n is the way it faces, 0 for air. */
vec3 lampLight(vec3 p, vec3 n) {
  float sum = 0.0;
  if (uLampPower > 0.0) {
    for (int i = 0; i < ${Ze.length}; i++) {
      vec3 d = uLamps[i].xyz - p;
      float r2 = dot(d, d);
      float edge = max(0.0, 1.0 - r2 / 12.0);
      float facing = dot(n, n) > 0.1 ? max(0.0, dot(n, d) / sqrt(r2 + 1e-4) * 0.75 + 0.25) : 1.0;
      sum += facing * edge * edge / (r2 + 0.09) * flicker(uLamps[i].w);
    }
  }
  return vec3(1.0, 0.43, 0.13) * sum * uLampPower;
}
`,B={uTime:{value:0},uSunDir:{value:new E(0,1,0)},uCookie:{value:null},uAir:{value:new m},uAirLow:{value:new E},uAirHigh:{value:new E},uAirGlow:{value:new E}};function nt(e){B.uSunDir.value.set(...e.sun).normalize(),B.uAir.value.set(e.air.from,e.air.density),B.uAirLow.value.set(...e.air.low),B.uAirHigh.value.set(...e.air.high),B.uAirGlow.value.set(...e.air.glow)}var rt=`
varying vec3 vWorldP;
varying vec3 vWorldN;
`,it=`
#include <project_vertex>
{
  vec4 wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
  #endif
  vWorldP = (modelMatrix * wp).xyz;
}
`,at=`
uniform float uTime;
uniform vec3 uSunDir;
uniform sampler2D uCookie;
uniform vec2 uAir;
uniform vec3 uAirLow;
uniform vec3 uAirHigh;
uniform vec3 uAirGlow;
varying vec3 vWorldP;
varying vec3 vWorldN;
${tt}
/** 0..1: sunlight that finds a hole between the leaves above, trembling as they move. */
float sunFleck(vec3 p) {
  vec2 q = (p - uSunDir * (p.y / uSunDir.y)).xz;
  vec2 sway = vec2(sin(uTime * 0.6 + q.y * 0.3), cos(uTime * 0.43 + q.x * 0.3));
  float a = texture2D(uCookie, q * 0.115 + 0.0035 * sway).r;
  float b = texture2D(uCookie, q.yx * 0.083 + 0.37 - 0.0045 * sway.yx).r;
  float light = min(1.0, a * 1.5 + b * 0.8);
  return light * light * (1.6 - 0.6 * light);
}

/** Moist air: farther things sink into the glow of the forest, most around the opening. */
vec3 moistAir(vec3 colour) {
  vec3 ray = vWorldP - cameraPosition;
  float d = length(ray);
  ray /= d;
  float amount = 1.0 - exp(-max(0.0, d - uAir.x) * uAir.y);
  float glow = pow(max(0.0, dot(ray, normalize(vec3(0.0, ${Le}, -1.0)))), 14.0);
  vec3 tint = mix(uAirLow, uAirHigh, smoothstep(-0.1, 0.5, ray.y));
  tint = blueShade(tint, vec3(0.34, 1.02, 2.3), 2.0) * (1.0 - 0.2 * uBlue);
  tint += blueShade(uAirGlow, vec3(0.5, 0.96, 2.4), 6.0) * glow * mix(0.55, 1.0, sunThrough(vec3(0.0, 0.0, -4.0)));
  return mix(colour, tint, amount);
}
`,ot=ge.lights_fragment_begin.replace(`getDirectionalLightInfo( directionalLight, directLight );`,`getDirectionalLightInfo( directionalLight, directLight );
    directLight.color *= sunThrough(vWorldP);
    float fleck = sunFleck(vWorldP);
    #ifdef LEAF
      // Looking up into the light one sees the undersides: lit through, not lit from above.
      float below = smoothstep(0.42, 0.9, dot(normalize(vWorldP - cameraPosition), uSunDir));
      // High leaves are the ones that catch the sun; what is left reaches the ground as flecks.
      float crown = texture2D(uCookie, vWorldP.zx * 0.19 + vWorldP.y * 0.23).b;
      fleck = max(fleck * 0.8, mix(0.02, 0.85, crown * crown) * smoothstep(4.5, 9.0, vWorldP.y));
      fleck = max(fleck, vOwn);
      vec3 through = directLight.color * fleck;
    #endif
    directLight.color *= fleck;
    #ifdef LEAF
      directLight.color *= 1.0 - 0.85 * below;
    #endif`).replace(/(directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^\n]*\n)/,`$1
    #ifdef LEAF
      // Seen against the sun, a leaf lets warm green light through.
      through = mix(directLight.color, through, max(vOwn, below));
      float against = 0.35 + 0.65 * saturate(-dot(geometryNormal, directLight.direction) * 0.6 + 0.4) + 0.55 * below;
      reflectedLight.directDiffuse += through * against * diffuseColor.rgb * vec3(0.17, 0.19, 0.06);
    #endif
    `),st=`
{
  vec3 lamp = lampLight(vWorldP, inverseTransformDirection(geometryNormal, viewMatrix));
  reflectedLight.directDiffuse += lamp * diffuseColor.rgb;
}
`;if(!ot.includes(`sunFleck`)||!ot.includes(`against`))throw Error(`shrine: three.js changed its light shader`);function ct(e,t,n,r=[`0.72`,`0.55`]){return e.onBeforeCompile=e=>{Object.assign(e.uniforms,B,z),e.vertexShader=rt+e.vertexShader.replace(`#include <project_vertex>`,it).replace(`#include <defaultnormal_vertex>`,`#include <defaultnormal_vertex>
 vWorldN = inverseTransformDirection(transformedNormal, viewMatrix);`),e.fragmentShader=e.fragmentShader.replace(`void main() {`,`${at}\nvoid main() {`).replace(`#include <lights_physical_fragment>`,`diffuseColor.rgb *= mix(1.0, ${r[0]}, uWet);\nroughnessFactor *= mix(1.0, ${r[1]}, uWet);\n#include <lights_physical_fragment>`).replace(`#include <lights_fragment_begin>`,ot+st).replace(`#include <fog_fragment>`,`gl_FragColor.rgb *= mix(0.74, 1.0, min(1.0, sunThrough(vWorldP)));
        #ifdef LEAF
          // From teal to blue, patch by patch.
          float deep = 0.5 + 0.5 * sin(vWorldP.x * 1.7 + vWorldP.z * 1.1 + sin(vWorldP.y * 2.3));
          gl_FragColor.rgb = blueShade(gl_FragColor.rgb, mix(vec3(0.16, 1.17, 1.05), vec3(0.2, 1.03, 2.0), deep), 0.44);
          gl_FragColor.rgb *= 1.0 - 0.22 * uBlue;
        #else
          // The shrine keeps the brown of its wood.
          vec3 cool = blueShade(gl_FragColor.rgb, vec3(0.75, 0.99, 1.8), 1.0) * (1.0 - 0.3 * uBlue);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, cool, ${[`wood`,`copper`,`iron`].includes(t)?`0.3`:`1.0`});
        #endif
        gl_FragColor.rgb = moistAir(gl_FragColor.rgb);`),n?.(e)},e.customProgramCacheKey=()=>`shrine-${t}`,e}var lt=e=>{e.vertexShader=`attribute float aAo;\nvarying float vAo;\n${e.vertexShader}`.replace(`#include <begin_vertex>`,`#include <begin_vertex>
 vAo = aAo;`),e.fragmentShader=`varying float vAo;\n${e.fragmentShader}`.replace(`#include <aomap_fragment>`,`reflectedLight.indirectDiffuse *= vAo;
     reflectedLight.indirectSpecular *= vAo * vAo;
     reflectedLight.directDiffuse *= mix(1.0, vAo, 0.4);`)};function ut(e,t){let n=t===`stone`;return ct(new f({vertexColors:!0,roughness:1}),t,t=>{lt(t),Object.assign(t.uniforms,{uSurface:{value:e.map},uRelief:{value:e.normalMap}}),t.fragmentShader=`uniform sampler2D uSurface;\nuniform sampler2D uRelief;\n${t.fragmentShader}`.replace(`#include <map_fragment>`,`
        vec3 gn = normalize(vWorldN);
        vec3 side = pow(abs(gn), vec3(5.0));
        side /= side.x + side.y + side.z;
        vec3 tp = vWorldP * ${n?`0.72`:`0.62`};
        vec4 s = texture2D(uSurface, tp.zy) * side.x + texture2D(uSurface, tp.xz + 0.31) * side.y + texture2D(uSurface, tp.xy + 0.67) * side.z;
        vec3 rx = texture2D(uRelief, tp.zy).xyz, ry = texture2D(uRelief, tp.xz + 0.31).xyz, rz = texture2D(uRelief, tp.xy + 0.67).xyz;
        float surfaceRough = rx.z * side.x + ry.z * side.y + rz.z * side.z;
        rx.xy = rx.xy * 2.0 - 1.0; ry.xy = ry.xy * 2.0 - 1.0; rz.xy = rz.xy * 2.0 - 1.0;
        vec3 relief = vec3(0.0, rx.y, rx.x) * side.x + vec3(ry.x, 0.0, ry.y) * side.y + vec3(rz.x, rz.y, 0.0) * side.z;
        diffuseColor.rgb = s.rgb;
        // Moss: on what faces up, in hollows and joints, ragged at its rim.
        vec3 mp = vWorldP * 0.37;
        float patchy = texture2D(uSurface, mp.xz + mp.y * 0.6).a * 0.65 + texture2D(uSurface, vWorldP.xz * 1.9 + vWorldP.y).a * 0.35;
        float moss = smoothstep(0.0, 0.13, patchy - ${n?`0.60`:`0.44`} + 0.12 * gn.y + 0.34 * (1.0 - vAo));
        float tuft = texture2D(uSurface, vWorldP.xz * 5.3 + vWorldP.y * 3.1).a * 0.6 + texture2D(uSurface, vWorldP.xz * 13.0 + vWorldP.y * 7.0).a * 0.4;
        vec3 mossColour = mix(vec3(0.012, 0.022, 0.006), vec3(0.105, 0.150, 0.026), smoothstep(0.25, 0.68, tuft));
        diffuseColor.rgb = mix(diffuseColor.rgb, mossColour, moss * 0.93);
        `).replace(`#include <roughnessmap_fragment>`,`float damp = smoothstep(0.42, 0.6, texture2D(uSurface, vWorldP.xz * 0.21 + 0.4).a) * (1.0 - moss);
         float roughnessFactor = mix(surfaceRough, ${n?`0.42`:`0.7`}, damp);
         roughnessFactor = mix(roughnessFactor, 1.0, moss);
         diffuseColor.rgb *= mix(1.0, 0.66, damp);`).replace(`#include <normal_fragment_maps>`,`normal = normalize(mat3(viewMatrix) * (gn + relief * mix(1.0, 0.55, moss) + moss * 0.5 * (tuft - 0.45) * vec3(0.7, 0.4, 0.7)));
         // Rain stands in the hollows of whatever lies flat.
         float pool = uWet * smoothstep(0.86, 0.97, gn.y) * smoothstep(0.41, 0.48, texture2D(uSurface, vWorldP.xz * 0.33 + 0.17).a) * (1.0 - 0.8 * moss);
         normal = normalize(mix(normal, mat3(viewMatrix) * vec3(0.0, 1.0, 0.0), pool * 0.96));
         diffuseColor.rgb *= 1.0 - 0.5 * pool;
         roughnessFactor = mix(roughnessFactor, 0.08, pool);`)},[`0.42`,`mix(0.34, 0.8, moss)`])}function dt(e,t){return ct(new f({vertexColors:!0,map:e.map,normalMap:e.normalMap,normalScale:new m(1,1).multiplyScalar(t===`copper`?.25:1.3),metalness:t===`copper`?.35:0}),t,e=>{t===`bark`&&lt(e),e.fragmentShader=e.fragmentShader.replace(`#include <map_fragment>`,`vec4 s = texture2D(map, vMapUv);
        ${t===`copper`?`float age = texture2D(map, vWorldP.xz * vec2(0.9, 0.35)).a + texture2D(map, vWorldP.zx * 0.31).a;
               diffuseColor.rgb = mix(vec3(0.085, 0.07, 0.055), vec3(0.115, 0.165, 0.14), smoothstep(0.55, 1.05, age)) * (0.75 + 0.6 * s.a);`:`diffuseColor.rgb = s.rgb * ${t===`bark`?`2.1`:`1.75`};`}
        ${t===`bark`?`float moss = smoothstep(0.35, 0.62, texture2D(map, vWorldP.xy * vec2(0.6, 0.21) + vWorldP.z * 0.3).a * 0.7 + 0.5 * exp(-max(0.0, vWorldP.y + 1.0) * 0.55) - 0.1);
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.115, 0.03) * (0.4 + 1.5 * s.a), moss * 0.75);`:``}`).replace(`#include <normal_fragment_maps>`,`vec3 mapN = vec3(texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0, 0.0);
         mapN.z = sqrt(max(0.05, 1.0 - dot(mapN.xy, mapN.xy)));
         mapN.xy *= normalScale;
         normal = normalize(tbn * mapN);`).replace(`#include <roughnessmap_fragment>`,`float roughnessFactor = ${t===`copper`?`0.52`:t===`wood`?`0.78`:`0.95`};`)})}function ft(){return ct(new f({vertexColors:!0,metalness:.75,roughness:.5}),`iron`)}function pt(){return ct(new f({roughness:.7,side:2}),`fallen`)}var mt=`
uniform float uTime;
const float GUST_EVERY = 16.0;
float gust(vec3 at) {
  // It comes from the left and takes a moment to reach the right.
  float t = mod(uTime - at.x * 0.12 - 1.0, GUST_EVERY);
  return smoothstep(0.0, 1.6, t) * (1.0 - smoothstep(2.4, 6.0, t));
}
`,ht=`
attribute vec4 aLanding;  // where it lands, when in each round it lets go (0..1)
attribute vec4 aNature;   // size, seconds in the air, phase, character
mat3 turn(vec3 a, float r) {
  float c = cos(r), s = sin(r);
  return mat3(c + a.x * a.x * (1.0 - c), a.x * a.y * (1.0 - c) + a.z * s, a.x * a.z * (1.0 - c) - a.y * s,
    a.y * a.x * (1.0 - c) - a.z * s, c + a.y * a.y * (1.0 - c), a.y * a.z * (1.0 - c) + a.x * s,
    a.z * a.x * (1.0 - c) + a.y * s, a.z * a.y * (1.0 - c) - a.x * s, c + a.z * a.z * (1.0 - c));
}
/** Sets where the leaf is and how it is turned. */
void flutter(out vec3 at, out mat3 facing) {
  float t = mod(uTime / GUST_EVERY - aLanding.w, 1.0) * GUST_EVERY;
  float left = max(0.0, 1.0 - t / aNature.y);       // of the way down
  float air = smoothstep(0.0, 0.07, left);
  float fall = aNature.y - t;
  at = aLanding.xyz;
  at.y += left * aNature.y * (0.75 + 0.25 * aNature.w);
  // Carried along by the wind that shook it loose, less and less as it comes down.
  at.x -= (0.35 + 1.5 * left) * left * aNature.y * 0.33;
  at.z -= left * left * (aNature.w - 0.5) * 3.0;
  // Slides from side to side like a pendulum and rises a little at each turn.
  float pace = 2.2 + 1.5 * aNature.w;
  float swing = fall * pace + aNature.z;
  float reach = (0.16 + 0.16 * fract(aNature.w * 7.0)) * air;
  vec2 way = vec2(cos(aNature.z), sin(aNature.z));
  at.xz += way * sin(swing) * reach;
  at.y += (0.5 + 0.5 * cos(swing * 2.0)) * reach * 0.42;
  // It leans into each slide; some spin or tumble as they go.
  float heading = aNature.z + fall * (aNature.w > 0.6 ? 3.4 : 0.5) * step(0.001, left);
  facing = turn(vec3(-way.y, 0.0, way.x), cos(swing) * 0.95 * air) * turn(vec3(0.0, 1.0, 0.0), heading);
  if (aNature.w < 0.3) facing = facing * turn(vec3(1.0, 0.0, 0.0), fall * 4.2 * air);
  // Lies there for a while, then makes room for the next one.
  float size = aNature.x * (1.0 - smoothstep(GUST_EVERY - 1.2, GUST_EVERY - 0.1, t)) * smoothstep(0.0, 0.25, t);
  facing *= size;
}
`;function gt(){let e=new f({roughness:.6,side:2});return e.defines={STANDARD:``,LEAF:``},ct(e,`falling`,e=>{e.vertexShader=`${mt}${ht}\nvarying float vOwn;\n${e.vertexShader}`.replace(`#include <beginnormal_vertex>`,`vec3 leafAt; mat3 leafFacing; flutter(leafAt, leafFacing); vOwn = 0.35; vec3 objectNormal = normalize(leafFacing * normal + vec3(0.0, 1e-5, 0.0));`).replace(`#include <begin_vertex>`,`vec3 transformed = leafFacing * position + leafAt;`),e.fragmentShader=`varying float vOwn;\n${e.fragmentShader}`})}var _t=`
${mt}
attribute vec4 aLeaf;   // which plant, own sunlight, clump normal x, z
varying float vOwn;
vec3 sway(vec3 at, float tip) {
  float breeze = sin(uTime * 0.9 + at.x * 0.7 + at.z * 0.5) * 0.6 + sin(uTime * 2.3 + at.x * 2.3 + at.y * 1.7) * 0.4;
  float strong = gust(at);
  float shake = strong * (0.7 + 0.5 * sin(uTime * 7.0 + at.x * 5.0 + at.z * 3.0));
  return (vec3(0.028, 0.012, 0.016) * breeze * (1.0 + strong) + vec3(0.05, -0.012, 0.012) * shake) * tip;
}
`,vt=`
vMapUv = (vec2(uv.x, 1.0 - uv.y) + vec2(mod(aLeaf.x, 2.0), floor(aLeaf.x / 2.0))) * 0.5;
vOwn = aLeaf.y;
`,yt=`
vec4 sampledDiffuseColor = texture2D(map, vMapUv);
// Smaller mip levels lose thin leaves; give them back.
vec2 texel = vMapUv * vec2(textureSize(map, 0));
float level = max(0.0, 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))));
sampledDiffuseColor.a *= 1.0 + level * 0.16;
`;function bt(e,t=!1){let n=new f({map:e,alphaTest:.5,alphaToCoverage:!0,side:2,roughness:t?.62:.58});n.defines={STANDARD:``,LEAF:``},ct(n,t?`blade`:`leaf`,e=>{e.vertexShader=_t+e.vertexShader.replace(`#include <uv_vertex>`,vt).replace(`#include <defaultnormal_vertex>`,`vec3 cardN = normalize(mat3(instanceMatrix) * objectNormal);
         vec3 clumpN = vec3(aLeaf.z, sqrt(max(0.0, 1.0 - dot(aLeaf.zw, aLeaf.zw))), aLeaf.w);
         cardN *= sign(dot(cardN, clumpN) + 0.0001);
         vec3 transformedNormal = normalize(mat3(viewMatrix) * mix(clumpN, cardN, ${t?`0.8`:`0.45`}));`).replace(`#include <project_vertex>`,`#include <project_vertex>
         mvPosition.xyz += mat3(viewMatrix) * sway((instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, position.y);
         gl_Position = projectionMatrix * mvPosition;`),e.fragmentShader=`varying float vOwn;\n${e.fragmentShader}`.replace(`#include <map_fragment>`,`${yt}\ndiffuseColor *= sampledDiffuseColor;`).replace(`#include <normal_fragment_begin>`,`vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;
        if (uWet > 0.5) {
          // Drops left on the leaf, each with its own small light.
          vec2 cell = floor(vMapUv * 85.0);
          vec2 r = fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3))) + floor(vWorldP.xz * 9.0).x) * 43758.5);
          float drop = step(0.8, r.x) * (1.0 - smoothstep(0.1, 0.3, length(fract(vMapUv * 85.0) - 0.3 - 0.4 * r)));
          totalEmissiveRadiance += drop * (uAirHigh * 1.6 + 0.05) * (1.0 - smoothstep(3.0, 8.0, distance(cameraPosition, vWorldP)));
        }`)},[`0.8`,`0.52`]);let r=new i({depthPacking:se,map:e,alphaTest:.5,side:2});return r.onBeforeCompile=e=>{e.uniforms.uTime=B.uTime,e.vertexShader=_t+e.vertexShader.replace(`#include <uv_vertex>`,vt)},{material:n,depth:r}}function xt(e,t){let n=document.createElement(`canvas`);n.width=e,n.height=t;let r=n.getContext(`2d`,{willReadFrequently:!0});if(!r)throw Error(`2D canvas is not available`);return[n,r]}var V=([e,t,n],r=1)=>`rgb(${Math.round(e*r)},${Math.round(t*r)},${Math.round(n*r)})`;function St(e,t,n,r,i,a,o,s){e.save(),e.translate(t,n),e.rotate(r);let c=t=>{e.beginPath(),e.moveTo(0,0),e.bezierCurveTo(i*.18,t*a*1.05,i*.66,t*a*1.02,i,0),e.closePath()};for(let t of[-1,1]){let n=e.createLinearGradient(0,0,0,t*a*.8),r=t<0?1.1:.78;n.addColorStop(0,V(o,r*.86)),n.addColorStop(.45,V(o,r*1.08)),n.addColorStop(1,V(o,r*.82)),c(t),e.fillStyle=n,e.fill(),e.strokeStyle=V([o[0]*1.2+14,o[1]*1.15+14,o[2]*1.1+8],r),e.lineWidth=Math.max(.6,i*.007),e.globalAlpha=.5;for(let n=1;n<=s;n++){let r=n/(s+1.5),o=a*.68*Math.sin(Math.PI*Math.min(1,r*1.05+.08));e.beginPath(),e.moveTo(i*r,0),e.quadraticCurveTo(i*(r+.05),t*o*.6,i*Math.min(.97,r+.14),t*o),e.stroke()}e.globalAlpha=1}e.strokeStyle=V([o[0]*1.25+26,o[1]*1.15+24,o[2]*1.2+14]),e.lineWidth=Math.max(1,i*.017),e.beginPath(),e.moveTo(-i*.08,0),e.lineTo(i*.95,0),e.stroke(),e.restore()}var H={blades:0,shrub:1,fern:2,canopy:3},U={oval:0,toothed:1,long:2,small:3};function Ct(e,t,n,r,i){let a=t*.46,o=r===U.long,s=e=>{let t=r===U.small?Math.sin(Math.PI*e**1.05)**.62:o?Math.min(1,Math.sin(Math.PI*Math.min(1,e*1.6+.08))+(e>.27?9:0))*(1-e**3.2)**.8:Math.sin(Math.PI*e**.82)**.85,n=r===U.toothed&&e>.22?.075*(1-e*15%1):0;return a*(t*(1-n)+(r===U.toothed?.02:0))},c=n=>{e.beginPath(),e.moveTo(0,0);for(let r=0;r<=90;r++)e.lineTo(n*s(r/90),-t*r/90);e.lineTo(0,-t),e.closePath()};for(let s of[-1,1]){e.save(),c(s),e.clip();let l=s<0?1.06:.9,u=e.createLinearGradient(0,0,s*a,0);u.addColorStop(0,V(n,l*1.05)),u.addColorStop(.5,V(n,l)),u.addColorStop(1,V(n,l*.8)),e.fillStyle=u,e.fillRect(-a,-t,a*2,t);for(let r=0;r<90;r++)e.globalAlpha=.1,e.fillStyle=i()<.5?V(n,1.35):V(n,.55),e.beginPath(),e.ellipse(s*i()*a,-i()*t,t*(.01+i()*.05),t*(.01+i()*.03),i()*3,0,6.3),e.fill();let d=o?9:r===U.small?6:10;for(let r=0;r<d;r++){let i=n=>{if(e.beginPath(),o){let i=s*a*(r+.5)/d;e.moveTo(i*.5+n,0),e.quadraticCurveTo(i*1.25+n,-t*.45,i*.2+n,-t)}else{let i=-t*(.05+.82*r/d);e.moveTo(0,i+n),e.quadraticCurveTo(s*a*.55,i-t*.05+n,s*a,i-t*.2+n)}e.stroke()};e.lineWidth=t*(o?.012:.03),e.globalAlpha=.28,e.strokeStyle=V(n,.6),i(t*.016),e.lineWidth=t*(o?.004:.007),e.globalAlpha=.6,e.strokeStyle=V([n[0]*1.3+24,n[1]*1.2+22,n[2]*1.2+12]),i(0)}e.globalAlpha=1,e.restore(),c(s),e.strokeStyle=V([n[0]*1.15+12,n[1]*.98,n[2]*.8]),e.lineWidth=t*.007,e.globalAlpha=.7,e.stroke(),e.globalAlpha=1}e.strokeStyle=V([n[0]*1.35+36,n[1]*1.2+32,n[2]*1.3+18]);for(let[n,r]of[[.024,.45],[.013,.93]])e.lineWidth=t*n*(o?1.6:1),e.beginPath(),e.moveTo(0,t*.01),e.lineTo(0,-t*r),e.stroke()}function wt(e){let t=e*2,[,n]=xt(t,t),r=P(7),i=e/1024,o=e=>{let t=1+(r()-.5)*e;return r()<.05?[150*t,146*t,52*t]:[92*t+r()*22,128*t,50*t+r()*12]},s=(t,r)=>{n.save(),n.beginPath(),n.rect(t%2*e,Math.floor(t/2)*e,e,e),n.clip(),n.translate((t%2+.5)*e,(Math.floor(t/2)+1)*e),n.scale(i,i),n.lineCap=`round`,r(),n.restore()},c=(e,t,i,a,s)=>{let c=(r()-.5)*.5,l=n=>{let r=i+c*n;return[e+Math.cos(i+c*n*.5)*a*n,t+Math.sin(i+c*n*.5)*a*n,r]};n.strokeStyle=s.twig,n.lineWidth=Math.max(2.5,s.len*.045),n.beginPath(),n.moveTo(e,t);for(let e=1;e<=10;e++)n.lineTo(l(e/10)[0],l(e/10)[1]);n.stroke();let u=Math.max(2,Math.round(a/s.gap));for(let e=0;e<=u;e++){let[t,i,a]=l(.15+.85*e/u),c=e===u,d=e%2?1:-1,f=s.len*(.72+r()*.45)*(c?1:.95);St(n,t,i,c?a:a+d*(.65+r()*.65),f,s.wide*(.6+r()*.5),o(s.spread),s.veins)}},l=[[U.oval,[66,98,44]],[U.toothed,[92,128,52]],[U.long,[104,132,58]],[U.small,[98,124,54]]];s(H.blades,()=>{for(let[e,t]of l)n.save(),n.translate(e%2*512-256,-Math.floor(e/2)*512-12),Ct(n,488,t,e,r),n.restore()}),s(H.shrub,()=>{let e={len:98,wide:30,gap:27,spread:.55,veins:4,twig:`#51442f`};for(let t=0;t<9;t++){let n=-Math.PI/2+(t-4)*.27+(r()-.5)*.12,i=760-Math.abs(t-4)*62;for(let[t,r]of[[.35,.6],[.5,-.6],[.68,.5]])c(Math.cos(n)*i*t,-20+Math.sin(n)*i*t,n+r,i*.34,e);c(0,-20,n,i,e)}}),s(H.fern,()=>{n.scale(1/Je,1);let e=512*Je*.95,t=(e,t,i,a,o)=>{let s=.86+r()*.28,c=[94*s+r()*12,132*s,48*s];n.save(),n.translate(e,t),n.rotate(i);let l=Math.max(4,Math.round(a/11));for(let e=0;e<=l;e++){let t=e/(l+.4),r=o*.6*(1-t**1.7)**.8+1.5,i=a*t;for(let e of[-1,1]){let t=()=>{n.beginPath(),n.moveTo(i-5.6,0),n.quadraticCurveTo(i-4.6,e*r*1.05,i+3.4,e*r),n.quadraticCurveTo(i+8.4,e*r*.72,i+5.8,0),n.closePath()},a=n.createLinearGradient(0,0,0,e*r);a.addColorStop(0,V(c,.74)),a.addColorStop(.5,V(c,e<0?1.14:.98)),a.addColorStop(1,V(c,.9)),t(),n.fillStyle=a,n.fill(),n.strokeStyle=V(c,.6),n.globalAlpha=.6,n.lineWidth=.8,n.stroke(),n.globalAlpha=1}}n.strokeStyle=V([134,150,74]),n.lineWidth=1.7,n.beginPath(),n.moveTo(0,0),n.lineTo(a*.96,0),n.stroke(),n.restore()};for(let n=0;n<25;n++){let i=.13+.86*n/25,a=-1e3*i,o=e*Math.min(1,.5+(i-.13)*2.6)*(1-i**2.1)**.75;for(let e of[-1,1])t(0,a-e*5,-Math.PI/2+e*(1.32-i*.35),Math.max(9,o/Math.sin(1.32-i*.35))*(.94+r()*.08),37*(1-i*.35))}n.strokeStyle=`#7c6f3a`,n.lineWidth=7;for(let[e,t,r]of[[0,.35,7],[.3,.7,4.5],[.65,.97,2.6]])n.lineWidth=r,n.beginPath(),n.moveTo(0,-1e3*e),n.lineTo(0,-1e3*t),n.stroke()}),s(H.canopy,()=>{let e={len:122,wide:42,gap:56,spread:.35,veins:5,twig:`#3f3a2a`};n.strokeStyle=e.twig,n.lineWidth=11,n.beginPath(),n.moveTo(0,0),n.quadraticCurveTo(30,-500,0,-860),n.stroke();for(let t=0;t<15;t++){let n=-110-t*50;c(18,n,t%2?-.5-r()*.3:-Math.PI+.5+r()*.3,390-t*15,e)}c(0,-800,-1.57,170,e)});let u=n.getImageData(0,0,t,t).data;for(let e=0;e<u.length;e+=4)u[e+3]<8&&(u[e]=84,u[e+1]=112,u[e+2]=46);let d=new a(new Uint8Array(u.buffer),t,t);return d.colorSpace=be,d.minFilter=xe,d.magFilter=k,d.generateMipmaps=!0,d.anisotropy=4,d.needsUpdate=!0,d}function Tt(e,t,n,r,i){let a=e;for(let e=0;e<i*2;e++){let i=new Float32Array(a.length),o=e%2==1,s=o?t:n,c=o?n:t,l=o?t:1;for(let e=0;e<s;e++){let n=o?e:e*t,s=0;for(let e=-r;e<=r;e++)s+=a[n+Math.min(c-1,Math.max(0,e))*l];for(let e=0;e<c;e++)i[n+e*l]=s/(r*2+1),s+=a[n+Math.min(c-1,e+r+1)*l]-a[n+Math.max(0,e-r)*l]}a=i}return a}function Et(){let[e,t]=xt(160,160),n=P(21);t.translate(80,80);for(let e=0;e<7;e++){let r=.4+(e%2?.8:-.7)+n()*.5;St(t,-42+e*11,-14+e*5,r,40+n()*16,13,[255,255,255],0)}let r=t.getImageData(0,0,160,160),i=new Float32Array(25600);for(let e=0;e<i.length;e++)i[e]=r.data[e*4+3];let a=Tt(i,160,160,6,3);for(let e=0;e<a.length;e++)r.data[e*4]=r.data[e*4+1]=r.data[e*4+2]=255,r.data[e*4+3]=a[e];return t.putImageData(r,0,0),new y(e)}function Dt(){let e=1536,[,t]=xt(e,768),n=P(99),r=t.createLinearGradient(0,0,0,768);r.addColorStop(0,`#a9c58c`),r.addColorStop(.3,`#84a878`),r.addColorStop(.44,`#628a72`),r.addColorStop(.505,`#48695c`),r.addColorStop(.56,`#22332a`),r.addColorStop(1,`#0d130e`),t.fillStyle=r,t.fillRect(0,0,e,768);let i=(e,t)=>Math.hypot((e-771)/24,(t-360.96)/44),o=(e,r,i,a,o)=>{t.fillStyle=a,t.globalAlpha=o;for(let a=0;a<30;a++){let a=n()*6.283,o=i*Math.sqrt(n()),s=i*(.06+n()*.12);t.beginPath(),t.ellipse(e+Math.cos(a)*o,r+Math.sin(a)*o*.6,s*1.4,s*.8,n()*3,0,6.283),t.fill()}},s=[[`#d4e3a8`,`#b6cf8c`,`#9dbd84`,`#c3d9ac`],[`#7da06a`,`#6a9268`,`#5b8468`,`#8aab70`],[`#3f6250`,`#375848`,`#4a6b4e`,`#33504a`]];for(let t=0;t<1900;t++){let t=n()*e,r=768*(.05+.48*n()**.7);if(i(t,r)<1.2)continue;let a=1-r/414.72,c=s[n()<a+.1?0:n()<.55?1:2];o(t,r,8+n()*18,c[Math.floor(n()*4)],.25+n()*.4)}t.lineCap=`round`;for(let r=0;r<210;r++){let r=n()*e;if(Math.abs(r-771)<22)continue;t.globalAlpha=.2+n()*.4,t.strokeStyle=n()<.5?`#36463d`:`#4a5a4c`,t.lineWidth=1+n()*3.5;let i=(n()-.5)*22;t.beginPath(),t.moveTo(r,768*.56),t.lineTo(r+i,768*(.1+n()*.2)),t.stroke()}let c=t.getImageData(0,0,e,768).data,l=new Float32Array(e*768*4).fill(1);for(let t=0;t<3;t++){let n=new Float32Array(e*768);for(let e=0;e<n.length;e++)n[e]=(c[e*4+t]/255)**2.2;let r=Tt(n,e,768,1,2);for(let e=0;e<r.length;e++)l[e*4+t]=r[e]}let d=[.52,.76,1.05];for(let t=0;t<768;t++)for(let n=0;n<e;n++){let r=Math.exp(-(i(n,t)**2)*.55)*1.35+Math.exp(-i(n,t)*.62)*.4,a=Math.max(0,1-t/345.6)*.35;for(let i=0;i<3;i++)l[(t*e+n)*4+i]+=d[i]*(r+a*.6)}let f=new Uint16Array(l.length);for(let t=0;t<768;t++)for(let n=0;n<e*4;n++)f[(767-t)*e*4+n]=u.toHalfFloat(l[t*e*4+n]);let p=new a(f,e,768,g,re);return p.wrapS=Oe,p.minFilter=p.magFilter=k,p.needsUpdate=!0,p}var Ot=class{constructor(){this.object=new ie,this.surroundings=new de,this.uniforms={uMap:{value:Dt()},uColour:{value:1},uTint:{value:new E},uGlow:{value:new E},uRise:{value:Math.atan(Le)/Math.PI-.03},uOpening:{value:Le}},this.overhead={value:new E};let e=new Ee(45,48,32).rotateY(Math.PI/2),t=e=>new O({uniforms:{...B,...z,...this.uniforms,uOverhead:e},side:1,depthWrite:!1,vertexShader:`varying vec2 vUv; varying vec3 vDir;
          void main() { vUv = uv; vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,fragmentShader:`
          uniform sampler2D uMap;
          uniform float uColour;
          uniform vec3 uTint;
          uniform vec3 uGlow;
          uniform vec3 uOverhead;
          uniform float uRise;
          uniform float uOpening;
          uniform float uTime;
          uniform vec3 uSunDir;
          ${tt}
          varying vec2 vUv;
          varying vec3 vDir;
          void main() {
            vec3 dir = normalize(vDir);
            // The hill rises behind the shrine, and the opening in the trees with it.
            float ahead = max(0.0, -dir.z / max(0.001, length(dir.xz)));
            vec2 uv = vUv - vec2(0.0, uRise * ahead * ahead);
            vec3 c = texture2D(uMap, uv).rgb;
            float grey = dot(c, vec3(0.3, 0.6, 0.1));
            c = mix(vec3(grey), c, uColour) * uTint;
            c = blueShade(c, mix(vec3(0.3, 1.12, 1.35), vec3(0.5, 0.98, 2.2), smoothstep(0.1, 0.8, grey)), 6.0) * (1.0 - 0.15 * uBlue);
            // Low light spills around the opening, through the leaves that frame it.
            float near = max(0.0, dot(dir, normalize(vec3(0.0, uOpening, -1.0))));
            c += uGlow * (pow(near, 60.0) * 0.8 + pow(near, 9.0) * 0.25) * (0.45 + 0.9 * min(1.0, grey));
            float open = sunThrough(vec3(dir.x * 6.0, 0.0, -4.0));
            c *= mix(0.62, 1.06, open);
            c *= 1.0 + uOverhead * smoothstep(0.42, 0.8, dir.y);
            gl_FragColor = vec4(c, 1.0);
          }`}),n=new x(e,t(this.overhead));n.renderOrder=-2,this.surroundings.add(new x(e,t({value:new E}))),this.moon=new x(new C(12,12),new O({uniforms:{...B,...z},transparent:!0,depthWrite:!1,blending:2,vertexShader:`varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,fragmentShader:`
          varying vec2 vP;
          uniform float uTime;
          uniform vec3 uSunDir;
          ${tt}
          float spot(vec2 at, float r) { return 1.0 - smoothstep(r * 0.3, r, length(vP - at)); }
          void main() {
            float r = length(vP);
            float disc = 1.0 - smoothstep(0.86, 0.95, r);
            float seas = spot(vec2(-0.3, 0.32), 0.46) + 0.8 * spot(vec2(0.24, 0.3), 0.34) + 0.7 * spot(vec2(0.44, -0.02), 0.3) + 0.6 * spot(vec2(-0.45, -0.1), 0.42);
            float halo = exp(-r * 0.95) * 0.2 + exp(-r * r * 0.09) * 0.05;
            float edge = 1.0 - smoothstep(4.0, 6.0, r);
            vec3 c = vec3(0.92, 0.95, 1.0) * disc * (0.72 - 0.34 * min(1.0, seas)) + vec3(0.42, 0.6, 1.0) * halo * edge;
            gl_FragColor = vec4(c * mix(0.25, 1.05, sunThrough(vec3(vP.x * 0.8, 0.0, -4.0))), 1.0);
          }`})),this.moon.position.set(...Ke(.006,.2,48)),this.moon.lookAt(...N.position),this.moon.renderOrder=-1,this.object.add(n,this.moon)}setMood(e){this.uniforms.uColour.value=e.far.colour,this.uniforms.uTint.value.set(...e.far.tint),this.uniforms.uGlow.value.set(...e.far.glow),this.overhead.value.set(...e.far.overhead),this.moon.visible=e.moon}};function kt(){let e=P(12),t=new Float32Array(480);for(let n=0;n<160;n++)t.set([(e()-.5)*8,-2+e()*5,-1+e()*10],n*3);let n=new Me;n.setAttribute(`position`,new r(t,3));let i={value:1},a={value:new E},o={value:0},c=new s(n,new O({uniforms:{...B,uScale:i,uColour:a,uFireflies:o},transparent:!0,depthWrite:!1,blending:2,vertexShader:`
        uniform float uTime;
        uniform float uScale;
        uniform float uFireflies;
        varying float vA;
        void main() {
          vec3 p = position;
          float s = dot(position, vec3(3.1, 7.7, 5.3));
          p += 0.35 * vec3(sin(uTime * 0.21 + s), sin(uTime * 0.17 + s * 1.7), cos(uTime * 0.19 + s));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vA = (0.35 + 0.35 * sin(uTime * 0.8 + s * 2.0)) * smoothstep(0.6, 2.0, -mv.z);
          float size = 0.018 + 0.014 * fract(s);
          if (uFireflies > 0.5) {
            // Low over the ferns, each slowly glowing up and fading at its own pace.
            p.y = position.y * 0.45 - p.z * 0.24 + 0.3 * sin(uTime * 0.31 + s);
            p.x *= 1.15;
            mv = modelViewMatrix * vec4(p, 1.0);
            float pulse = max(0.0, sin(uTime * (0.7 + 0.5 * fract(s * 1.7)) + s * 5.0));
            vA = step(0.45, fract(s * 3.3)) * (0.06 + 1.6 * pulse * pulse) * smoothstep(0.5, 1.5, -mv.z);
            size = 0.12;
          }
          gl_PointSize = uScale * size / max(0.5, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,fragmentShader:`
        uniform vec3 uColour;
        uniform float uFireflies;
        varying float vA;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float light = smoothstep(1.0, 0.0, r);
          // A firefly is a small bright point inside a wide faint glow.
          if (uFireflies > 0.5) light = 2.6 * smoothstep(0.24, 0.05, r) + 0.22 * light * light;
          gl_FragColor = vec4(uColour * vA * light, 1.0);
        }`})),l=new m;return c.onBeforeRender=e=>{i.value=e.getDrawingBufferSize(l).y},c.frustumCulled=!1,c.renderOrder=3,{object:c,setMood:e=>{a.value.set(...e.motes.colour),o.value=Number(e.motes.fireflies)}}}var At=class{constructor(){this.object=new ie,this.sprites=[],this.texture=Et(),this.colours=[`#22381a`,`#2c4a1c`,`#182a14`,`#6f8f45`],this.materials=this.colours.map(e=>new le({map:this.texture,color:e,transparent:!0,depthWrite:!1,depthTest:!1})),this.home=new E(...N.position),this.object.renderOrder=5}layout(e,t){this.object.clear(),this.sprites.length=0;let n=P(31),r=e*t/2,i=(e,r,i,a)=>{let o=new _e(this.materials[a?3:Math.floor(n()*3)]);o.position.set(...Ke(e,.5+(r-.5)*t,1.6+n()*.4)),o.scale.setScalar(i),o.scale.x*=n()<.5?-1:1,o.userData.sway=n()*6,o.renderOrder=5,this.object.add(o),this.sprites.push(o)};for(let a of[-1,1])for(let o=0;o<40;o++){let s=o/39,c=(a<0?.05+.13*s**3:.09+.05*Math.sin(s*9))*Math.min(1,e*t*1.4);i(a*(r-n()**1.4*c+.02),s+(n()-.5)*.05,.13+n()*.13,n()<.08)}for(let e=0;e<18;e++)i(-r+n()*.36,.9+n()*.13,.15+n()*.12,n()<.08);for(let e=0;e<10;e++)i(-.06+(n()-.5)*.1,-.01+n()*.04,.1+n()*.08,!1)}setMood(e){let t=new T(e.nearLeaves);this.materials.forEach((e,n)=>e.color.set(this.colours[n]).multiply(t))}update(e,t){let n=v.smoothstep(1.5-e.distanceTo(this.home),0,1);this.object.visible=n>0;for(let e of this.materials)e.opacity=n*.9;for(let e of this.sprites)e.center.set(.5+.03*Math.sin(t*.7+e.userData.sway),.5)}},jt=class extends A{constructor(e,t,n=null,r=null,i=null){super(),this.scene=e,this.camera=t,this.overrideMaterial=n,this.clearColor=r,this.clearAlpha=i,this.clear=!0,this.clearDepth=!1,this.needsSwap=!1,this.isRenderPass=!0,this._oldClearColor=new T}render(e,t,n){let r=e.autoClear;e.autoClear=!1;let i,a;this.overrideMaterial!==null&&(a=this.scene.overrideMaterial,this.scene.overrideMaterial=this.overrideMaterial),this.clearColor!==null&&(e.getClearColor(this._oldClearColor),e.setClearColor(this.clearColor,e.getClearAlpha())),this.clearAlpha!==null&&(i=e.getClearAlpha(),e.setClearAlpha(this.clearAlpha)),this.clearDepth==1&&e.clearDepth(),e.setRenderTarget(this.renderToScreen?null:n),this.clear===!0&&e.clear(e.autoClearColor,e.autoClearDepth,e.autoClearStencil),e.render(this.scene,this.camera),this.clearColor!==null&&e.setClearColor(this._oldClearColor),this.clearAlpha!==null&&e.setClearAlpha(i),this.overrideMaterial!==null&&(this.scene.overrideMaterial=a),e.autoClear=r}},Mt=new E;function W(e,t,n,r,i,a){let o=2*Math.PI*i/4,s=Math.max(a-2*i,0),c=Math.PI/4;Mt.copy(t),Mt[r]=0,Mt.normalize();let l=.5*o/(o+s),u=1-Mt.angleTo(e)/c;return Math.sign(Mt[n])===1?u*l:s/(o+s)+l+l*(1-u)}var Nt=class e extends _{constructor(e=1,t=1,n=1,r=2,i=.1){let a=r*2+1;if(i=Math.min(e/2,t/2,n/2,i),super(1,1,1,a,a,a),this.type=`RoundedBoxGeometry`,this.parameters={width:e,height:t,depth:n,segments:r,radius:i},a===1)return;let o=this.toNonIndexed();this.index=null,this.attributes.position=o.attributes.position,this.attributes.normal=o.attributes.normal,this.attributes.uv=o.attributes.uv;let s=new E,c=new E,l=new E(e,t,n).divideScalar(2).subScalar(i),u=this.attributes.position.array,d=this.attributes.normal.array,f=this.attributes.uv.array,p=u.length/6,m=new E,h=.5/a;for(let r=0,a=0;r<u.length;r+=3,a+=2)switch(s.fromArray(u,r),c.copy(s),c.x-=Math.sign(c.x)*h,c.y-=Math.sign(c.y)*h,c.z-=Math.sign(c.z)*h,c.normalize(),u[r+0]=l.x*Math.sign(s.x)+c.x*i,u[r+1]=l.y*Math.sign(s.y)+c.y*i,u[r+2]=l.z*Math.sign(s.z)+c.z*i,d[r+0]=c.x,d[r+1]=c.y,d[r+2]=c.z,Math.floor(r/p)){case 0:m.set(1,0,0),f[a+0]=W(m,c,`z`,`y`,i,n),f[a+1]=1-W(m,c,`y`,`z`,i,t);break;case 1:m.set(-1,0,0),f[a+0]=1-W(m,c,`z`,`y`,i,n),f[a+1]=1-W(m,c,`y`,`z`,i,t);break;case 2:m.set(0,1,0),f[a+0]=1-W(m,c,`x`,`z`,i,e),f[a+1]=W(m,c,`z`,`x`,i,n);break;case 3:m.set(0,-1,0),f[a+0]=1-W(m,c,`x`,`z`,i,e),f[a+1]=1-W(m,c,`z`,`x`,i,n);break;case 4:m.set(0,0,1),f[a+0]=1-W(m,c,`x`,`y`,i,e),f[a+1]=1-W(m,c,`y`,`x`,i,t);break;case 5:m.set(0,0,-1),f[a+0]=W(m,c,`x`,`y`,i,e),f[a+1]=1-W(m,c,`y`,`x`,i,t)}}static fromJSON(t){return new e(t.width,t.height,t.depth,t.segments,t.radius)}};function G(e,t){let n=e.index?e.toNonIndexed():e;n.clearGroups();let i=new T(t),a=n.attributes.position.count,o=new Float32Array(a*3);for(let e=0;e<a;e++)i.toArray(o,e*3);return n.setAttribute(`color`,new r(o,3)),n}function K(e){let t=he(e);if(!t)throw Error(`shrine: parts with different attributes`);for(let t of e)t.dispose();return t}var Pt=0;function q(e,t){let n=e.attributes.position,i=e.attributes.normal,a=++Pt*.6180339%1,o=new Float32Array(n.count*2),s=[0,1,2].filter(e=>e!==t);for(let e=0;e<n.count;e++){let[r,c]=s,l=Math.abs(i.getComponent(e,r))>Math.abs(i.getComponent(e,c))?c:r;o[e*2]=n.getComponent(e,l)*1.6+a,o[e*2+1]=n.getComponent(e,t)*.9+a*3}return e.setAttribute(`uv`,new r(o,2)),e}function J(e,t,n,r,i,a,o){let s=t>=e&&t>=n?1:e>=n?0:2;return G(q(new Nt(e,t,n,2,Math.min(e,t,n)*.16).translate(r,i,a),s),o)}function Ft(e,t,n,r){let i=new _(2,2,2,22,9,16);i.deleteAttribute(`uv`),i.deleteAttribute(`normal`);let a=Te(i,1e-4),o=a.attributes.position,s=new E,c=new E(e/2,t/2,n/2),l=Array.from({length:13},()=>{let e=new E(r()*2-1,(r()*2-1)*.7,r()*2-1).normalize();return{n:e,d:(Math.abs(e.x)*c.x+Math.abs(e.y)*c.y+Math.abs(e.z)*c.z)*(.74+r()*.18)}}),u=Array.from({length:8},()=>r()*20),d=(e,t,n,r,i)=>Math.sin(e*r+u[i])*Math.sin(t*r*1.3+u[i+1])+Math.sin(n*r*1.1+u[i+2]+e*r*.6),f=(r()-.5)*.07;for(let e=0;e<o.count;e++){s.fromBufferAttribute(o,e);let t=(Math.abs(s.x)**7+Math.abs(s.y)**7+Math.abs(s.z)**7)**(-1/7);s.multiplyScalar(t).multiply(c);for(let e of l){let t=s.dot(e.n)-e.d;t>0&&s.addScaledVector(e.n,-t*.92)}let n=d(s.x,s.y,s.z,3.1,0)*.02+d(s.x,s.y,s.z,8.3,3)*.009+d(s.z,s.x,s.y,19,5)*.003,r=Math.max(.001,s.length());s.addScaledVector(s,n*1.2/r),s.y+=s.x*f,o.setXYZ(e,s.x,s.y,s.z)}return a.computeVertexNormals(),a}var It=class{constructor(e,t,n,r,i){this.x0=e,this.z0=t,this.cell=.05,this.nx=Math.ceil((n-e)/this.cell),this.nz=Math.ceil((r-t)/this.cell),this.h=new Float32Array(this.nx*this.nz);for(let n=0;n<this.nz;n++)for(let r=0;r<this.nx;r++)this.h[n*this.nx+r]=i(e+(r+.5)*this.cell,t+(n+.5)*this.cell)}index(e,t){let n=Math.floor((e-this.x0)/this.cell),r=Math.floor((t-this.z0)/this.cell);return n<0||r<0||n>=this.nx||r>=this.nz?-1:r*this.nx+n}add(e){let t=e.attributes.position,n=e.index,[r,i,a,o]=[0,1,2,3].map(()=>new E);for(let e=0;e<n.count;e+=3){r.fromBufferAttribute(t,n.getX(e)),i.fromBufferAttribute(t,n.getX(e+1)),a.fromBufferAttribute(t,n.getX(e+2));let s=Math.ceil(Math.max(r.distanceTo(i),i.distanceTo(a),a.distanceTo(r))/(this.cell*.7));for(let e=0;e<=s;e++)for(let t=0;t<=s-e;t++){o.copy(r).multiplyScalar((s-e-t)/s).addScaledVector(i,e/s).addScaledVector(a,t/s);let n=this.index(o.x,o.z);n>=0&&this.h[n]<o.y&&(this.h[n]=o.y)}}}height(e,t){let n=this.index(e,t);return n<0?0:this.h[n]}openness(e,t){let n=0,r=0;for(let i=0;i<12;i++){let a=i/12*Math.PI*2,o=Math.cos(a),s=Math.sin(a),c=Math.max(0,t.x*o+t.z*s)*.8+Math.max(0,t.y)+.05,l=0;for(let n=.06;n<1;n*=1.45){let r=this.index(e.x+t.x*.04+o*n,e.z+t.z*.04+s*n);r>=0&&(l=Math.max(l,(this.h[r]-e.y-t.y*.03)/n))}let u=l/Math.sqrt(1+l*l);n+=c*(1-u),r+=c}return n/r}bake(e){let t=e.attributes.position,n=new Float32Array(t.count),i=new E,a=new E;for(let r=0;r<t.count;r++)n[r]=this.openness(i.fromBufferAttribute(t,r),a.fromBufferAttribute(e.attributes.normal,r))**1.25;return e.setAttribute(`aAo`,new r(n,1)),e}},Lt=new E(0,1,0);function Rt(){let e=new C(1,1,2,3).translate(0,.5,0),t=e.attributes.position;for(let e=0;e<t.count;e++)t.setZ(e,.16*t.getY(e)**2-.35*t.getX(e)**2);return e.computeVertexNormals(),e}var zt=class{constructor(){this.matrices=[],this.colours=[],this.leaf=[]}add(e,t,n,r,i,a,o,s){let c=t.clone().normalize(),l=new E(s()-.5,(s()-.5)*.5,s()-.5).cross(c).normalize(),u=l.clone().cross(c),d=new M().makeBasis(l,c,u).scale(new E(n,n,n)).setPosition(e);this.matrices.push(d),this.colours.push(o.clone()),this.leaf.push(r,i,a.x,a.z)}frond(e,t,n,r,i,a){let o=new ae().setFromEuler(new c(n,t,0,`YXZ`));this.matrices.push(new M().compose(e,o,new E(r,r,r))),this.colours.push(a.clone()),this.leaf.push(i,0,Math.sin(t)*.3,Math.cos(t)*.3)}spray(e,t,n,r,i,a){let o=t.clone().normalize(),s=new E((a()-.5)*.9,1,(a()-.5)*.9),c=o.clone().cross(s).normalize(),l=c.clone().cross(o);this.matrices.push(new M().makeBasis(c,o,l).scale(new E(n,n,n)).setPosition(e)),this.colours.push(i.clone()),this.leaf.push(r,0,s.normalize().x,s.z)}clump(e,t,n,r,i,a,o){let s=new E,c=new T;for(let l=0;l<n;l++){if(s.set(o()*2-1,o()*1.75-.6,o()*2-1),s.lengthSq()<.02)continue;s.normalize();let n=o(),l=s.clone().multiply(t).multiplyScalar(.35+n*.55).add(e),u=s.clone().addScaledVector(Lt,.25+o()*.5);u.x+=(o()-.5)*.7,u.z+=(o()-.5)*.7;let d=(.35+.65*n)*(.62+.38*Math.max(0,s.y+.35));c.copy(a).multiplyScalar(d*(.82+o()*.36)),s.y=Math.max(0,s.y)+.25,this.add(l,u,r*(.75+o()*.5),i,0,s.normalize(),c,o)}}build(e,t=Rt()){let n=new we(t,e.material,this.matrices.length);return this.matrices.forEach((e,t)=>n.setMatrixAt(t,e)),this.colours.forEach((e,t)=>n.setColorAt(t,e)),t.setAttribute(`aLeaf`,new w(new Float32Array(this.leaf),4)),n.customDepthMaterial=e.depth,n.frustumCulled=!1,n}},Bt=`#f2dccb`,Vt=[`#cfc3b8`,`#b9afa8`,`#dcd0c2`],Ht=`#4a4644`,Y=`#8e8078`,Ut=`#c9a78f`,Wt=.86,Gt=1.3;function Kt(e){let t=Math.min(1,Math.abs(e)/Wt);return Gt-.34*(.5*t+.5*t*t*(3-2*t))+.96*Math.max(0,t-.75)**2}function qt(e,t,n,r,i,a,o,s=0){let c=new j,l=Math.max(2,Math.ceil((r-n)/.05)),u=e=>Kt(e)+s*(Math.abs(e)-Math.min(Math.abs(n),Math.abs(r)))/Math.abs(r-n);for(let t=0;t<=l;t++){let i=n+(r-n)*t/l;t===0?c.moveTo(i,u(i)-e):c.lineTo(i,u(i)-e)}for(let e=l;e>=0;e--){let i=n+(r-n)*e/l;c.lineTo(i,u(i)-t)}return G(q(new S(c,{depth:a-i,bevelEnabled:!1}).translate(0,0,i),0),o)}function Jt(e,t,n,r,i,a){return G(q(new h(e,e,t,24).rotateX(Math.PI/2).translate(n,r,i),1),a)}function Yt(e){let t=e.attributes.position,n=e.attributes.color;for(let e=0;e<t.count;e++){let r=v.smoothstep(t.getY(e),.35,1)*v.smoothstep(.52-t.getZ(e),0,.25),i=.6+.4*v.smoothstep(t.getY(e),.02,.25),a=(1-.62*r)*i;n.setXYZ(e,n.getX(e)*a,n.getY(e)*a,n.getZ(e)*a)}return e}function Xt(e){let t=[],r=[],i=[],a=.3,o=-.62;t.push(J(1.18,.07,1.16,0,.035,-.1,Y)),t.push(J(.92,.95,.03,0,.5,o,Ht));for(let e of[-1,1]){for(let n=0;n<5;n++)t.push(J(.03,.95,.172,e*.445,.5,-.49+n*.176,Vt[n%3]));t.push(J(.1,.92,.1,e*.46,.52,a,Bt)),t.push(J(.09,.92,.09,e*.46,.52,o,Y)),t.push(J(.03,.2,1.16,e*.69,.87,-.12,Ht)),t.push(J(.34,.06,.08,e*.6,.92,.27999999999999997,Y)),t.push(J(.34,.06,.08,e*.6,.92,o,Y))}t.push(J(.84,.82,.03,0,.47,.25,`#2c2826`));for(let e of[-1,1]){for(let n=0;n<3;n++)t.push(J(.12,.72,.03,e*(.068+n*.124),.45,.27499999999999997,Vt[(n+ +(e>0))%3]));t.push(J(.372,.045,.022,e*.192,.25,.298,Y)),t.push(J(.372,.04,.022,e*.192,.72,.298,Y)),i.push(Jt(.03,.014,e*.056,.425,.296,`#3b3430`)),i.push(G(q(new Pe(.04,.0075,10,32).rotateX(-.12).translate(e*.056,.388,.308),1),`#4a423c`));for(let t of[.25,.72])for(let n of[.07,.19,.31])i.push(Jt(.0085,.008,e*n,t,.312,`#3b3430`))}t.push(J(.82,.05,.1,0,.09,a,Bt)),t.push(J(1.12,.08,.12,0,.855,a,Bt)),t.push(J(1.26,.065,.14,0,.965,.31,Y)),t.push(Zt(qt(.09,.42,-.6,.6,.24,.27999999999999997,Ht))),t.push(J(.075,.24,.05,0,1.09,a,Y)),t.push(J(1,.07,.1,0,.95,o,Y)),t.push(Zt(qt(.07,.36,-.6,.6,-.63,-.59,Vt[0]))),t.push(qt(.03,.075,-.83,.83,-.8200000000000001,.52,Y)),t.push(qt(.05,.14,-.86+.05,.8099999999999999,.5,.5349999999999999,Ut));for(let e=0;e<9;e++)for(let n of[-1,1]){let r=-.72+e*.13;t.push(n<0?qt(.075,.115,-.79,-.45,r,r+.04,Y):qt(.075,.115,.45,.79,r,r+.04,Y))}let s=-.85;for(let e=0;e<9;e++){let t=Wt*e/9,n=Wt*(e+1)/9+.012,i=[s];for(let t=s+(e%2?.14:.28);t<.52;t+=.28)i.push(t);i.push(.5700000000000001);for(let e=0;e+1<i.length;e++)for(let a of[-1,1]){let o=a<0?-n:t,s=a<0?-t:n;r.push(qt(-.004,.03,o,s,i[e],i[e+1]-.0025,`#ffffff`,.011))}}let c=new j;c.moveTo(0,1.19),c.lineTo(-.17,1.1),c.bezierCurveTo(-.21,1.05,-.13,.985,0,.985),c.bezierCurveTo(.13,.985,.21,1.05,.17,1.1),c.lineTo(0,1.19);for(let[e,r,i,a,o]of[[-.086,1.062,.027,.046,-.8],[0,1.066,.024,.038,0],[.086,1.062,.027,.046,.8]]){c.holes.push(new n().absellipse(e,r,i,a,0,Math.PI*2,!0,o));let s=new pe(new j().absellipse(e,r,i+.004,a+.004,0,Math.PI*2,!1,o),24).toNonIndexed();t.push(G(q(s.translate(0,0,.503),0),`#1c1917`))}let l=new S(c,{depth:.022,bevelEnabled:!0,bevelSize:.004,bevelThickness:.004,bevelSegments:2,curveSegments:24});t.push(G(q(l.translate(0,0,.5),0),`#a88c78`)),r.push(J(.13,.075,1.3599999999999999,0,1.33,-.16,`#dddddd`)),r.push(J(.17,.02,1.39,0,1.375,-.16,`#ffffff`));let u=new j,d=[[.165,1.33,.038],[.128,1.38,.038],[.088,1.425,.038],[.045,1.46,.036],[0,1.5,.042]];u.moveTo(.2,1.29);for(let[e,t,n]of d)u.absarc(e,t,n,e===0?-.2:-.6,e===0?Math.PI+.2:1.9,!1);for(let[e,t,n]of d.slice(0,-1).reverse())u.absarc(-e,t,n,Math.PI-1.9,Math.PI+.6,!1);u.lineTo(-.2,1.29),u.quadraticCurveTo(0,1.35,.2,1.29);let f=[G(q(new S(u,{depth:.05,bevelEnabled:!0,bevelSize:.006,bevelThickness:.008,bevelSegments:3,curveSegments:10}).translate(0,0,.5),1),`#b0a89c`),Jt(.045,.03,0,1.395,.56,`#d8d0c0`),G(q(new Pe(.052,.007,8,28).translate(0,1.395,.575),1),`#d8d0c0`)];for(let e of f)r.push(e.translate(0,-1.3,0).scale(.8,.8,1).translate(0,1.315,0));let p=new ie;return p.add(new x(Yt(K(t)),e.wood)),p.add(new x(K(r),e.copper)),p.add(new x(K(i),e.iron)),p.position.set(0,0,-.1),p}function Zt(e){let t=e.attributes.color;for(let e=0;e<t.count;e++)t.setXYZ(e,t.getX(e)*.5,t.getY(e)*.5,t.getZ(e)*.5);return e}function Qt(e){let t=P(404),n=new Float32Array(600),r=new Float32Array(300);for(let i=0;i<150;i++){let a=(t()-.5)*2*(I.half+.5),o=.4+t()*10;n.set([a,Math.max(e(a,o),R(a,o))+.012,o,t()],i*4),r.set([2.2+t()*3.4,t()],i*2)}let i=(e,t,i)=>{let a=new Ae;a.index=e.index,a.setAttribute(`position`,e.attributes.position),a.setAttribute(`uv`,e.attributes.uv),a.setAttribute(`aLand`,new w(n,4)),a.setAttribute(`aNature`,new w(r,2)),a.instanceCount=150;let o=new x(a,new O({uniforms:B,transparent:!0,depthWrite:!1,blending:2,side:2,vertexShader:`
    attribute vec4 aLand; attribute vec2 aNature;
    uniform float uTime;
    const float FALL = 0.85;
    float since() { return mod(uTime + aLand.w * aNature.x, aNature.x); }`+t,fragmentShader:i}));return o.frustumCulled=!1,o.renderOrder=3,o},a=new ie;return a.add(i(new C(1,1),`
      varying vec2 vUv; varying float vSeen;
      void main() {
        vUv = uv;
        float left = FALL - since();
        vSeen = step(0.0, left);
        // Falls 4 m, faster and faster, drawn out as a camera sees it.
        float t = 1.0 - left / FALL;
        vec3 at = aLand.xyz + vec3(0.0, 4.0 * (1.0 - t * t), 0.0);
        vec3 side = normalize(cross(cameraPosition - at, vec3(0.0, 1.0, 0.0)));
        at += side * position.x * 0.007 + vec3(0.0, (position.y + 0.5) * (0.03 + 0.2 * t), 0.0);
        vSeen *= smoothstep(0.5, 1.5, distance(cameraPosition, at));
        gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
      }`,`
      uniform vec3 uAirHigh; varying vec2 vUv; varying float vSeen;
      void main() {
        float a = (1.0 - abs(vUv.x - 0.5) * 2.0) * (1.0 - vUv.y) * vSeen;
        gl_FragColor = vec4((uAirHigh * 2.0 + 0.03) * a, 1.0);
      }`),i(new C(1,1).rotateX(-Math.PI/2),`
      varying vec2 vP; varying float vAge;
      void main() {
        vAge = (since() - FALL) / 0.9;
        vP = uv * 2.0 - 1.0;
        float size = vAge < 0.0 || vAge > 1.0 ? 0.0 : 0.05 + 0.17 * sqrt(vAge) * (0.6 + 0.6 * aNature.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(aLand.xyz + position * size, 1.0);
      }`,`
      uniform vec3 uAirHigh; varying vec2 vP; varying float vAge;
      void main() {
        float r = length(vP);
        float ring = smoothstep(0.7, 0.85, r) * (1.0 - smoothstep(0.88, 1.0, r)) + 0.45 * smoothstep(0.35, 0.45, r) * (1.0 - smoothstep(0.47, 0.58, r));
        gl_FragColor = vec4((uAirHigh * 1.4 + 0.015) * ring * (1.0 - vAge) * (1.0 - vAge), 1.0);
      }`)),a}var $t=[[0,-.35],[.25,-.35],[.25,.05],[.2,.09],[.12,.13],[0,.13]],en=[[0,.1],[.088,.1],[.078,.2],[.08,.34],[.098,.35],[.098,.38],[.08,.39],[.078,.54],[0,.54]],tn=[[0,.52],[.1,.52],[.19,.58],[.195,.625],[0,.625]],nn=[[0,.845],[.21,.835],[.265,.865],[.262,.895],[.18,.935],[.1,.99],[.06,1.02],[0,1.02]],rn=[[0,1.01],[.055,1.015],[.045,1.04],[.062,1.075],[.04,1.115],[0,1.145]];function an(e,t,n){let r=[];e.forEach(([t,n],i)=>{if(i>0){let[a,o]=e[i-1],s=Math.ceil(Math.hypot(t-a,n-o)/.04);for(let e=1;e<s;e++)r.push(new m(a+(t-a)*e/s,o+(n-o)*e/s))}r.push(new m(t,n))});let i=new me(r,36);i.deleteAttribute(`uv`);let a=i.attributes.position,o=[n()*9,n()*9,n()*9];for(let e=0;e<a.count;e++){let[n,r,i]=[a.getX(e),a.getY(e),a.getZ(e)],s=Math.atan2(i,n),c=Math.PI/t,l=t<12?Math.cos(c)/Math.cos((s%(2*c)+2*c)%(2*c)-c):1,u=1+.022*Math.sin(n*31+o[0])*Math.sin(r*27+o[1])+.02*Math.sin(i*23+o[2]+r*11);a.setXYZ(e,n*(l*.94+.06)*u,r+.004*Math.sin(n*40+i*31+o[1]),i*(l*.94+.06)*u)}return i.computeVertexNormals(),G(i,`#ffffff`)}function on(e,t){let n=P(77),i=[],a=[],l=[];Ze.forEach(([e,o,s],u)=>{let d=t(e,o)+.03,f=new M().makeRotationFromEuler(new c((n()-.5)*.07,n()*1.05,(n()-.5)*.07)).scale(new E(s,s,s)).setPosition(e,d,o),p=[an($t,6,n),an(en,36,n),an(tn,6,n),an(nn,6,n),an(rn,36,n)];for(let e=0;e<6;e++){let t=e*Math.PI/3,r=Ft(.036,.24,.036,n).rotateY(-t);p.push(G(r.translate(Math.cos(t)*.125,.735,Math.sin(t)*.125),`#ffffff`))}i.push(...p.map(e=>e.applyMatrix4(f)));let m=new h(.112,.112,.225,6,6,!0).rotateY(Math.PI/6).translate(0,.735,0).toNonIndexed(),g=new Float32Array(m.attributes.position.count).fill(u*2.4);m.setAttribute(`aPhase`,new r(g,1)),a.push(m.applyMatrix4(f));let _=new E(0,Qe,0).applyMatrix4(f);et(u,_.toArray()),l.push(..._.toArray())});let u=K(i),d=u.attributes.position,f=u.attributes.normal,p=new Float32Array(d.count);for(let e=0;e<d.count;e++){let n=d.getY(e)-t(d.getX(e),d.getZ(e));p[e]=(.45+.55*v.smoothstep(n,-.05,.35))*(.72+.28*f.getY(e))}u.setAttribute(`aAo`,new r(p,1));let g=new x(u,e);g.castShadow=g.receiveShadow=!0;let _={...B,...z},ee=new x(K(a),new O({uniforms:_,vertexShader:`
        attribute float aPhase;
        varying float vPhase; varying vec2 vUv; varying vec3 vN; varying vec3 vP;
        void main() { vPhase = aPhase; vUv = uv; vN = normal; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,fragmentShader:`
        uniform float uTime; uniform vec3 uSunDir; uniform vec3 uAirHigh;
        varying float vPhase; varying vec2 vUv; varying vec3 vN; varying vec3 vP;
        ${tt}
        void main() {
          // Brightest at the flame itself, which leans a little as it burns.
          vec3 look = normalize(cameraPosition - vP);
          float face = max(0.0, dot(normalize(vN), look));
          float across = fract(vUv.x * 6.0) - 0.5 + 0.05 * sin(uTime * 2.3 + vPhase);
          float flame = exp(-(across * across * 9.0 + pow(vUv.y - 0.42, 2.0) * 7.0));
          float wood = smoothstep(0.02, 0.035, abs(vUv.y - 0.5)) * smoothstep(0.02, 0.035, abs(fract(vUv.x * 6.0) - 0.5));
          vec3 glow = mix(vec3(0.85, 0.2, 0.03), vec3(1.7, 0.95, 0.4), flame) * (0.35 + 1.5 * flame) * (0.55 + 0.45 * face);
          vec3 c = uAirHigh * 0.35 + glow * flicker(vPhase) * min(1.0, uLampPower * 1.2);
          gl_FragColor = vec4(c * (0.25 + 0.75 * wood), 1.0);
        }`})),y=new Me;y.setAttribute(`position`,new o(l,3));let b={value:1},S=new s(y,new O({uniforms:{..._,uScale:b},transparent:!0,depthWrite:!1,blending:2,vertexShader:`
        uniform float uScale;
        varying float vPhase;
        void main() {
          vPhase = position.x * 5.0;
          vec4 mv = viewMatrix * vec4(position, 1.0);
          mv.xyz *= 1.0 - 0.32 / max(0.6, length(mv.xyz));
          gl_PointSize = uScale * 1.5 / max(0.5, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,fragmentShader:`
        uniform float uTime; uniform vec3 uSunDir;
        varying float vPhase;
        ${tt}
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float light = pow(max(0.0, 1.0 - r), 2.6);
          gl_FragColor = vec4(vec3(1.0, 0.42, 0.12) * light * 0.34 * uLampPower * flicker(vPhase), 1.0);
        }`})),C=new m;S.onBeforeRender=e=>{b.value=e.getDrawingBufferSize(C).y},S.frustumCulled=!1,S.renderOrder=3;let te=new ie;return te.add(g,ee,S),te}var sn=class{constructor(){this.p=[],this.uv=[],this.ix=[]}strip(e,t,n,r){let i=this.p.length/3,a=e.length,o=new E;for(let i=0;i<a;i++)for(let s of[-1,0,1])o.copy(e[i]).addScaledVector(t[i],s).addScaledVector(n[i],Math.abs(s)),this.p.push(o.x,o.y,o.z),this.uv.push(...r(.5+s*.5,i/(a-1)));for(let e=0;e<a-1;e++)for(let t of[0,1]){let n=i+e*3+t;this.ix.push(n,n+1,n+4,n,n+4,n+3)}}blade(e,t,n,r,i,a,o,s,c=4){let l=new E(Math.cos(t),0,Math.sin(t)),u=new E(-Math.sin(t),0,Math.cos(t)),d=new E(0,1,0),f=[],p=[],m=[],h=e.clone();for(let e=0;e<c;e++){let t=n-a*(e/(c-1)),s=l.clone().multiplyScalar(Math.cos(t)).addScaledVector(d,Math.sin(t)),g=l.clone().multiplyScalar(-Math.sin(t)).addScaledVector(d,Math.cos(t));e>0&&h.addScaledVector(s,r/(c-1)),f.push(h.clone());let _=u.clone().applyAxisAngle(s,o);g.applyAxisAngle(s,o),p.push(_.multiplyScalar(i/2)),m.push(g.multiplyScalar(i*.14))}this.strip(f,p,m,(e,t)=>[(s%2+e)/2,(Math.floor(s/2)+t)/2])}stalk(e,t,n){let r=()=>[(n%2+.5)/2,(Math.floor(n/2)+.3)/2],i=e.map(()=>new E),a=new E(.8,0,.6);this.strip(e,e.map((n,r)=>a.clone().multiplyScalar(t*(1-.6*r/e.length))),i,r)}build(){let e=new Me;return e.setAttribute(`position`,new o(this.p,3)),e.setAttribute(`uv`,new o(this.uv,2)),e.setIndex(this.ix),e.computeVertexNormals(),e}},cn=2.4;function ln(e,t){let n=(e()-.5)*.3,r=(e()-.5)*.3;return e=>new E(n*e*e,t*e,r*e*e)}var un=e=>[0,.5,1].map(e);function dn(e){let t=new sn,n=ln(e,.85);t.stalk(un(n),.011,U.oval);for(let r=0;r<11;r++){let i=.2+.8*r/10,a=.3+e()*.12-i*.05;t.blade(n(i),r*cn+e()*.5,.35+i*.6+e()*.3,a,a*.46,.5+e()*.6,(e()-.5)*.7,U.oval,3)}return t.build()}function fn(e){let t=new sn,n=ln(e,.62);t.stalk(un(n),.014,U.toothed);for(let r=0;r<9;r++){let i=r<3?.5+r*.1:.8+(r-3)*.04,a=(r<3?.5:.52-(r-3)*.05)*(.85+e()*.3);t.blade(n(i),r*cn+e()*.4,(r<3?.25:.4+(r-3)*.13)+e()*.15,a,a*.42,.75+e()*.6,(e()-.5)*.5,U.toothed)}return t.build()}function pn(e){let t=new sn,n=ln(e,.6);t.stalk(un(n),.008,U.long);for(let r=0;r<8;r++){let i=.45+.55*r/7,a=.5+e()*.22;t.blade(n(i),r*cn+e(),.5+e()*.5,a,a*.19,.9+e()*.8,(e()-.5)*.9,U.long,4)}return t.build()}function mn(e){let t=new sn,n=ln(e,.9);t.stalk(un(n),.008,U.small);for(let r=0;r<15;r++){let i=.18+.82*r/14,a=n(i),o=r*cn,s=r%3==0?.03:.1*(1.2-i);a.x+=Math.cos(o)*s,a.z+=Math.sin(o)*s;let c=.19+e()*.08;t.blade(a,o+e()*.8,.3+e()*.7,c,c*.56,.5+e()*.4,(e()-.5)*.8,U.small,3)}return t.build()}var hn={evergreen:()=>dn(P(3)),wheel:()=>fn(P(5)),sasa:()=>pn(P(8)),fine:()=>mn(P(13))};function gn(){let e=new sn,t=new E,n=[],r=[],i=[];for(let e=0;e<10;e++){let a=e/9,o=1.2-1.75*a**1.25;e>0&&t.add(new E(0,Math.sin(o),Math.cos(o)).divideScalar(9)),n.push(t.clone()),r.push(new E(Je/2,0,0)),i.push(new E(0,-Math.cos(o),Math.sin(o)).multiplyScalar(Je*(.07+.08*a)))}return e.strip(n,r,i,(e,t)=>[e,t]),e.build()}var X=(e,t)=>e[Math.floor(t()*e.length)];function _n(e){let t=[];F.forEach((n,r)=>{let i=r===0?1:r<3?2:r<7?2+r%2:3,a=[0];for(let t=1;t<i;t++)a.push((t+(e()-.5)*.55)/i);a.push(1);let o=r===0?2.3:1.1;for(let s=0;s<i;s++){let i=-n.half+a[s]*2*n.half,c=-n.half+a[s+1]*2*n.half,l=n.rise*1.9,u=r===0?0:e()*.05,d=Ft(c-i+.03,l,o,e);r>0&&d.rotateY((e()-.5)*.09),t.push(d.translate((i+c)/2,n.y-l/2-u,n.front-o/2+(r>0?(e()-.5)*.2:0)))}for(let i of[-1,1]){let a=.42+r*.05+e()*.24,o=Ft(a*1.35,a,a*1.1,e).rotateZ((e()-.5)*.3).rotateY((e()-.5)*1.2);if(t.push(o.translate(i*(n.half+a*.32),n.y-a*.42+e()*.14,n.front-.3)),e()<.6){let r=.09+e()*.12,a=i*(.15+e()*.85)*n.half,o=Ft(r*1.8,r*.8,r*1.2,e).rotateZ((e()-.5)*.8).rotateY(e()*3);t.push(o.translate(a,n.y-n.rise+r*.1,n.front+.05+e()*.06))}}});for(let n=0;n<26;n++){let r=I.front+.35+Math.floor(n/4)*.85+e()*.3,i=(n%4-1.5)*1.05+(e()-.5)*.4,a=Ft(.85+e()*.5,.5,.85+e()*.3,e).rotateY((e()-.5)*.6);t.push(a.translate(i,R(0,r)-.22+e()*.1,r))}return t}function vn(e,t,n,r){let i=new C(e,e,t,t).rotateX(-Math.PI/2).translate(0,0,n);i.deleteAttribute(`uv`);let a=i.attributes.position;for(let e=0;e<a.count;e++)a.setY(e,L(a.getX(e),a.getZ(e))-r);return i.computeVertexNormals(),i}var yn={from:5,to:16.5};function bn(e,t,n){let r=e.through.clone().sub(e.base).divideScalar(Math.max(.5,e.through.y-e.base.y)),i=new E((t()-.5)*.35,0,(t()-.5)*.35),a=t=>e.base.clone().addScaledVector(r,t).addScaledVector(i,Math.sin(t/19*Math.PI*2)*.5),o=new h(1,1,19,e.old?48:20,44,!0).translate(0,9.5,0),s=e.radius*2,c=Math.max(0,e.base.y-Math.min(...[0,1,2,3].map(t=>L(e.base.x+s*[1,-1,0,0][t],e.base.z+s*[0,0,1,-1][t])))+.15),u=o.attributes.position,d=t()*6;for(let t=0;t<u.count;t++){let n=u.getY(t),r=n<.001?0:n,i=Math.atan2(u.getZ(t),u.getX(t)),o=e.old?1+.7*Math.exp(-r*1.5)*(.55+.45*Math.sin(i*6+d+Math.sin(i*2+d)))+.05*Math.exp(-r*.25)*Math.sin(i*9+d):1+.75*Math.exp(-r*2.4)*(1+.45*Math.sin(i*5+d)),s=1+.035*Math.sin(i*3+d+r*.8)+.025*Math.sin(i*7-r*1.7+d),l=e.radius*(1-r/19*.35-.63*(r/19)**5)*o*s,f=a(r===0?-c:r);u.setXYZ(t,f.x+Math.cos(i)*l,f.y,f.z+Math.sin(i)*l)}o.computeVertexNormals();let f=(e,t,n)=>{let r=e.attributes.uv,i=Math.max(1,Math.round(t*6));for(let e=0;e<r.count;e++)r.setXY(e,r.getX(e)*i+d,r.getY(e)*n*.55+d);return e},p=[G(f(o,e.radius,19),e.colour)],m=[],g=(t,n,r,i,a)=>{let o=new l(t,t.clone().add(new E(Math.cos(n)*r*.5,r*i*.75,Math.sin(n)*r*.5)),t.clone().add(new E(Math.cos(n)*r,r*i,Math.sin(n)*r))),s=new ee(o,6,a,5),c=s.attributes.position,u=s.attributes.uv,d=new E,p=new E;for(let e=0;e<c.count;e++){let t=u.getX(e);o.getPointAt(t,d),p.fromBufferAttribute(c,e).sub(d).multiplyScalar(1-.82*t).add(d),c.setXYZ(e,p.x,p.y,p.z),u.setXY(e,u.getY(e),t)}return m.push(G(f(s,.1,r),e.colour)),o};for(let n=0;n<e.branches;n++)g(a(2.6+t()*4),t()*Math.PI*2,1+t()*1.4,.2+t()*.4,e.radius*(.12+t()*.1));let _=Math.round(8+e.radius*14),v=t()*6.3;for(let r=0;r<_;r++){let i=(r+t()*.6)/_,o=a(yn.from+i*(yn.to-yn.from)-e.base.y-1),s=v+r*2.4,c=(1.5+t()*1.3+e.radius*3.4)*(1-i*.45),l=g(o,s,c,.12+t()*.3,Math.min(e.old?.15:.07,e.radius*.2)*(1-.4*i));n.push(l);for(let e of[-1,1]){let r=l.getPoint(.35+t()*.3);n.push(g(r,s+e*(.55+t()*.4),c*(.4+t()*.25),.15+t()*.2,.017))}}return{trunk:p,limbs:m}}function xn(e){let t=e.attributes.position,n=new Float32Array(t.count);for(let e=0;e<t.count;e++)n[e]=.25+.75*v.smoothstep(t.getY(e)-L(t.getX(e),t.getZ(e)),0,1.6);return e.setAttribute(`aAo`,new r(n,1)),e}var Sn=[[225,375,165,9.5,0,`#8d8580`],[70,175,190,8.2,0,`#a39a94`],[478,482,58,16,5,`#c4c8b8`],[562,588,48,14,0,`#7e7f7c`],[604,611,22,15,0,`#8a8882`],[645,624,24,15,1,`#878480`],[790,757,34,14.6,0,`#83827e`],[798,811,17,16,0,`#94958c`],[872,822,20,15.5,1,`#8f908a`],[950,838,40,19,6,`#d4d6c6`],[1010,945,122,10.4,0,`#8f857f`],[1082,1078,40,13.5,0,`#a2a396`],[1185,1142,88,11.4,0,`#948c86`],[1300,1165,42,14,4,`#bcc0b0`],[1400,1285,262,8,0,`#9a8f8a`]],Cn=e=>(e-707)/2e3;function wn(){return Sn.map(([e,t,n,r,i,a])=>{let o=new E(...Ke(Cn(e),.33,r)),s=new E(...Ke(Cn(t),0,r)),c=s.clone().sub(o).divideScalar(s.y-o.y);c.z=0;let l=L(o.x,o.z)-.25,u=o.clone().addScaledVector(c,l-o.y),d=n/2e3*r*2*Math.tan(25*Math.PI/180)*.54;return{base:u,through:u.clone().addScaledVector(c,5),radius:d,colour:a,branches:i}})}var Tn=[[-3.5,3.4,.62,.12],[4.3,1.5,.75,-.1],[-4.4,-1.2,.8,.1],[4.9,6.6,.85,-.15],[-5.4,7.6,.9,.1],[3.1,-3.4,.66,0],[-7.6,2.6,.75,.2],[7.6,-.6,.95,-.2]];function En(){return Tn.map(([e,t,n,r],i)=>{let a=new E(e,L(e,t)-.35,t),o=[`#968c84`,`#8b827c`,`#a09a8c`][i%3];return{base:a,through:a.clone().add(new E(r,5,0)),radius:n,colour:o,branches:2,old:!0}})}function Dn(e,t){let n=[];for(let r=0;r<900&&n.length<95;r++){let r=(t()-.5)*44,i=25-t()*46;if(Math.abs(r)<(12-i)*.36+.5&&i<12||Math.abs(r)<3.3||Math.abs(r)<6&&i>9&&i<15)continue;let a=t()<.22,o=a?.42+t()*.4:.09+t()**2*.3;if([...e,...n].some(e=>Math.hypot(e.base.x-r,e.base.z-i)<1.1+(e.radius+o)*2))continue;let s=new E(r,L(r,i)-.25,i),c=s.clone().add(new E(-Math.sign(r)*t()*.5,5,(t()-.5)*.4));n.push({base:s,through:c,radius:o,colour:X([`#8f857f`,`#a2a396`,`#948c86`,`#bcc0b0`],t),branches:o<.2?4:2,old:a})}return n}var On=e=>N.position[1]+(N.position[2]-e)*-N.position[1]/(N.position[2]-F[0].front);function kn(e){let t=P(915),n=[];for(let r=0;r<600&&n.length<34;r++){let r=(t()-.5)*22,i=-2.6-t()*16;if(Math.abs(r)<.1*(N.position[2]-i))continue;let a=t()<.3,o=a?.36+t()*.3:.1+t()*.16;if([...e,...n].some(e=>Math.hypot(e.base.x-r,e.base.z-i)<.9+(e.radius+o)*1.6))continue;let s=new E(r,L(r,i)-.25,i),c=s.clone().add(new E((t()-.5)*.5,5,(t()-.5)*.4));n.push({base:s,through:c,radius:o,colour:X([`#8f857f`,`#a2a396`,`#948c86`],t),branches:2,old:a})}return n}function An({shrubs:e,ferns:t,far:n,dense:r},i){let a=P(2718),o=new T,s=new E,c=new E,l=()=>o.setRGB(.62+a()*.3,.8+a()*.2,.62+a()*.16),u=[`evergreen`,`fine`,`wheel`,`sasa`],d=(e,t)=>i.every(n=>Math.hypot(n.base.x-e,n.base.z-t)>n.radius+.12);for(let n=-1.75;n>-6.6;n-=.74)for(let i=-4.8;i<4.9;i+=.86){let[o,s]=[i+(a()-.5)*.5,n+(a()-.5)*.4],c=Math.min(.5+a()*.3,(On(s)-L(o,s))*.62);if(c<.2||!d(o,s))continue;let f=Math.sin(o*1.1+2)+Math.sin(s*1.4-o*.5)+a()*.8;Nn(e[u[Math.min(3,Math.max(0,Math.floor(f+1.6)))]],o,s,c,0,.52,Math.round((9+c*24)*r),l(),a),a()<.3&&Fn(t,o+.4,L(o+.4,s),s,.5+a()*.25,10,l(),a)}for(let e=0;e<230;e++){let e=(a()-.5)*26,t=-6.4-a()*13,i=L(e,t),o=On(t)-i,u=.6+a()*.6;s.set(e,i+u*.3+a()**1.6*Math.max(0,o-u*1.4),t),c.set(u*1.25,u*.85,u),n.clump(s,c,Math.round((16+u*20)*(r<1?.75:1)),.72,a()<.5?H.shrub:H.canopy,l().multiplyScalar(.78),a)}}var jn=[[385,555,62,.9,11],[455,580,34,1,11],[575,508,62,.35,11.6],[415,440,70,0,11],[470,768,52,.8],[605,838,34,1],[525,925,62,1],[400,1e3,60,.2],[430,1168,74,1],[250,1235,72,.1],[440,1420,88,0],[800,1240,84,.05],[840,712,62,.95],[900,695,42,1],[1e3,745,48,1],[957,810,26,1],[1045,442,56,1,10],[1115,482,48,1,10],[1090,585,32,1,10],[1225,525,24,1,10],[1150,695,32,.95,10],[1205,655,30,.95,10],[1010,885,66,.35],[960,960,44,.4],[1240,1240,118,.8],[560,1610,112,0],[1080,1640,88,0],[780,1765,92,.4],[905,1935,54,.7],[1040,1480,66,.05]];function Mn({shrubs:e,dense:t},n){let r=new E(0,.8,.6),i=new T;for(let[a,o,s,c,l]of jn){let u=Cn(a),d=l?Ke(u,o/2e3,l):qe(u,o/2e3,.05);if(!d)continue;let f=new E(...d),p=s/2e3*.9326*Math.max(3,12-f.z),m=Math.round((9+p*48)*t),h=X(l?[`evergreen`,`fine`]:[`wheel`,`fine`,`sasa`],n);for(let t=0;t<m;t++){let t=n()*Math.PI*2,a=Math.sqrt(n()),o=f.clone().add(new E(Math.cos(t)*a*p,(n()-.5)*p*(l?1.2:.3),Math.sin(t)*a*p*.7));l||(o.y=R(o.x,o.z)-.02),i.setRGB(.92,1,.8).multiplyScalar(.8+n()*.4);let s=new E((n()-.5)*1.6,.9,n()*1.1-.1),u=l?.24+n()*.16:.15+n()*.16;e[h].add(o,s,u,H.blades,c*(.45+n()*.55),r,i,n)}}}function Nn(e,t,n,r,i,a,o,s,c){let l=new E,u=new E,d=new E,f=new T,p=L(t,n)+i;for(let i=0;i<o;i++){let m=i*2.4+c(),h=Math.sqrt((i+c())/o),g=c()<.3?.55+c()*.3:1,_=r*(.35+.95*Math.sqrt(Math.max(0,1-h*h*.92)))*g;l.set(t+Math.cos(m)*h*r,p+_-a*.55,n+Math.sin(m)*h*r),$e(l.x,l.z,.42)||(u.set(Math.cos(m)*h*.95+(c()-.5)*.4,1.05-h*.45,Math.sin(m)*h*.95+(c()-.5)*.4),d.set(Math.cos(m)*h,.75,Math.sin(m)*h).normalize(),f.copy(s).multiplyScalar((g<1?.42:.72+.28*(1-h))*(.8+c()*.4)),e.add(l,u,a*(.8+c()*.4),H.blades,0,d,f,c))}}var Pn=(e,t)=>Tn.some(([n,r,i])=>Math.hypot(e-n,t-r)<i+.15);function Fn(e,t,n,r,i,a,o,s){if($e(t,r,.4))return;let c=new E,l=new T;for(let u=0;u<a;u++){let d=u/a,f=u*2.4+s()*.5;c.set(t+Math.sin(f)*.02,n-.02,r+Math.cos(f)*.02),l.copy(o).multiplyScalar(.72+d*.45+s()*.15);let p=u<2&&s()<.4;p&&l.setRGB(1.15,.62,.42).multiplyScalar(.6+s()*.3),e.frond(c,f,p?.75:.5-d*.75+s()*.15,i*(.75+s()*.35)*(1-d*.25),H.fern,l)}}function In({shrubs:e,ferns:t,far:n,dense:r},i){let a=new E,o=new E,s=new T,c=[[.72,.88,.76],[.62,.84,.8],[.84,.94,.66],[.58,.76,.66],[.92,1,.68]],l={evergreen:.34,wheel:.4,sasa:.46,fine:.32};for(let n of[-1,1])for(let a=-.6;a<8.6;a+=.46){let o=F.find(e=>a<=e.front)??I;for(let u=0;u<4;u++){let d=.3+u*.13+i()*.2,f=n*(o.half+.55+d*.5+u*.75+i()*.25),p=a+i()*.36,m=Math.sin(f*1.3+p*.9+n)+Math.sin(p*1.7-f*.6)+(i()-.5)*.9,h=m>.8?`wheel`:m>0?`fine`:m>-.8?`evergreen`:`sasa`;s.setRGB(...X(c,i));let g=Math.round((20+d*72)*r*(h===`sasa`?.75:1)*(u<2?1:.66));if(!Pn(f,p)&&(Nn(e[h],f,p,d,u*.08,l[h]*(r<1?1.2:1),g,s,i),u<3&&i()<.5)){let e=f-n*(d+.1);s.setRGB(.86,1,.72),Fn(t,e,Math.max(L(e,p),R(e,p)),p,.5+i()*.3,12,s,i)}}}for(let e=0;e<230;e++){let e=(i()-.5)*34,t=20-i()*36;if(Math.abs(e)<3.9&&t>-2.5)continue;let r=.5+i()*.7;a.set(e,L(e,t)+r*.3,t),o.set(r*1.15,r*.9,r),s.setRGB(...X(c,i)).multiplyScalar(.88),n.clump(a,o,Math.round(14+r*26),.62,H.shrub,s,i)}let u=(e,n)=>{s.setRGB(.88,1,.72).multiplyScalar(.8+i()*.3),Fn(t,e,L(e,n),n,.42+i()*.3,12,s,i)};for(let e=0;e<64*r;e++)u((e%2?1:-1)*(I.half+.08+i()**1.4*1.9),I.front-.2+i()*3.6);for(let[e,t,n]of Tn)for(let r=0;r<8;r++){let a=r*.785+i()*.5;u(e+Math.cos(a)*(n*1.5+.1),t+Math.sin(a)*(n*1.5+.1))}for(let e=0;e<120;e++){let e=X(F,i),n=i()<.5?-1:1,r=i()<.3,a=n*(e.half+(r?-i()*.5:.02+i()*.35)),o=e.front-(r?.42:i()*.35),c=Math.max(R(a,o),L(a,o));s.setRGB(.92,1.05,.72).multiplyScalar(.75+i()*.35),Fn(t,a,c,o,r?.17+i()*.12:.36+i()*.3,r?7:12,s,i)}}var Ln=new E(0,1,0);function Rn(e,t,n,r){let i=[[.8,1.05,.8],[.66,.95,.8],[.95,1.1,.72],[.55,.82,.72]],a=new E,o=new E,s=new T,c=new E;for(let o of t){let t=o.getLength(),l=Math.max(3,Math.round(t*3.1)),u=X(i,r);for(let t=0;t<=l;t++){let i=.22+.78*t/l;o.getPoint(i,a),o.getTangent(i,c),t<l&&c.applyAxisAngle(Ln,(t%2?1:-1)*(.6+r()*.6)),c.y+=(r()-.6)*.45,s.setRGB(...u).multiplyScalar(.42+r()*.6),e.spray(a,c,(.6+r()*.42)*n.size,H.canopy,s,r)}}for(let t=0;t<5200*n.count;t++){let t=r()*Math.PI*2,o=21*Math.sqrt(r());if(a.set(Math.cos(t)*o,11.5+r()*6-o*.12,3+Math.sin(t)*o),Math.sin(a.x*.9+1)*Math.sin(a.z*.8+2)+.5*Math.sin(a.x*2.1-a.z*1.7)>.22||Math.abs(a.x)<2.4&&a.z<-1&&a.y<15)continue;let l=r()*Math.PI*2;c.set(Math.cos(l),(r()-.6)*.5,Math.sin(l)),s.setRGB(...X(i,r)).multiplyScalar(.4+r()*.65),e.spray(a,c,(.95+r()*.55)*n.size,H.canopy,s,r)}for(let t=0;t<150;t++){let t=(r()-.5)*26,n=-4-r()*10,c=.2+r()*6;if(Math.abs(t-.15)<1.7)continue;let l=.5+r()*.8;a.set(t,c,n),o.set(l*1.4,l*.55,l),s.setRGB(...X(i,r)),e.clump(a,o,18,.8,H.canopy,s,r)}}function zn(){let e=new j;e.moveTo(0,-.5),e.bezierCurveTo(.32,-.2,.26,.24,0,.5),e.bezierCurveTo(-.26,.24,-.32,-.2,0,-.5);let t=new pe(e,5).rotateX(-Math.PI/2),n=t.attributes.position;for(let e=0;e<n.count;e++)n.setY(e,Math.abs(n.getX(e))*.45+n.getZ(e)**2*.3);return t.computeVertexNormals(),t}function Bn(e,t,n){let r=zn(),i=new we(r,n,900),a=new M,o=new T;for(let n=0;n<900;n++){let r=X(F,e),s=r.front-.5+e()**1.6*.5+(r===I?e()*2:0),l=(e()<.5?e()*2-1:(e()<.5?-1:1)*(1-e()**2*.4))*r.half*1.1,u=.035+e()*.05;a.makeRotationFromEuler(new c((e()-.5)*.7,e()*6.3,(e()-.5)*.7)),a.scale(new E(u,u,u*1.35)).setPosition(l,t.height(l,s)+.012,s),i.setMatrixAt(n,a),o.setHSL(.06+e()*.07,.35+e()*.3,.1+e()*.17),i.setColorAt(n,o)}return i.frustumCulled=!1,i}function Vn(e,t,n){let r=zn(),i=new we(r,gt(),n),a=new Float32Array(n*4),o=new Float32Array(n*4),s=new T;for(let r=0;r<n;r++){let n=e()<.7,c=(e()-.5)*(n?4.4:11),l=n?.6+e()*10:-3+e()*15,u=Math.max(Math.abs(c)<4.9&&l>-2.9&&l<13.9?t.height(c,l):-99,R(c,l))+.015;a.set([c,u,l,e()<.5?.02+e()*.16:e()],r*4),o.set([.075+e()*.055,5+e()*3.5,e()*6.283,e()],r*4);let d=e();d<.45?s.setHSL(.21+e()*.05,.55,.3+e()*.1):d<.85?s.setHSL(.11+e()*.04,.8,.4+e()*.12):s.setHSL(.03+e()*.03,.75,.3+e()*.1),i.setColorAt(r,s),i.setMatrixAt(r,new M)}return r.setAttribute(`aLanding`,new w(a,4)),r.setAttribute(`aNature`,new w(o,4)),i.frustumCulled=!1,i}function Hn(e,t,n){let r=new ie,i=P(20261231),a=(e,t=!0)=>{e.traverse(e=>{e.castShadow=t,e.receiveShadow=!0}),r.add(e)},o=_n(i),s=new It(-5,-3,5,14,(e,t)=>L(e,t)-.1);for(let e of o)s.add(e);let c=e=>G(e,`#ffffff`),l=ut(e.rock(),`stone`);a(new x(K(o.map(e=>c(s.bake(e)))),l));let u=ut(e.litter(),`floor`);a(new x(c(s.bake(vn(64,130,0,.13))),u)),a(Xt({wood:dt(e.wood(),`wood`),copper:dt(e.rock(),`copper`),iron:ft()}));let d=En(),f=[...wn().filter(e=>d.every(t=>Math.hypot(e.base.x-t.base.x,e.base.z-t.base.z)>t.radius+e.radius+.25)),...d],p=[...f,...Dn(f,i)],m=[...p,...kn(p)],h=[],g=m.map(e=>bn(e,i,h)),_=dt(e.bark(),`bark`);a(new x(xn(K(g.flatMap(e=>e.trunk))),_)),a(new x(xn(K(g.flatMap(e=>e.limbs))),_),!1);let ee=bt(t),v=bt(t,!0),y={shrubs:{evergreen:new zt,wheel:new zt,sasa:new zt,fine:new zt},ferns:new zt,far:new zt,dense:n?.5:1};In(y,i),Mn(y,i),An(y,m);for(let e of Object.keys(hn))a(y.shrubs[e].build(v,hn[e]()));a(y.ferns.build(v,gn())),a(y.far.build(ee));let b=new zt;Rn(b,h,n?{count:.6,size:1.25}:{count:1,size:1},i),a(b.build(ee),!1),a(Bn(i,s,pt()),!1),a(Vn(i,s,n?100:190),!1);let S=m.map(e=>({base:e.base.toArray(),through:e.through.toArray(),radius:e.radius})),C=(e,t)=>s.height(e,t),te=on(l,C),ne=Qt(C);return r.add(te,ne),{object:r,pillars:S,lanterns:te,drips:ne}}var Un=[0,.7,.2],Wn={x:.75,y:1.7,back:-.7,front:.55},Gn=16,Kn=Math.cos(13*Math.PI/180);function qn(e,t,n,r){let i=[t[0]-e[0],t[1]-e[1],t[2]-e[2]],a=Math.hypot(...i)||1,[o,s,c]=i.map(e=>e/a),l=Un.map((t,n)=>t-e[n]),u=Math.hypot(...l);if(!r&&u>.8&&u<18&&(l[0]*o+l[1]*s+l[2]*c)/u>Kn)return{distance:u,paper:!0};for(let t=.3;t<Gn;t+=.08){let r=e[0]+o*t,i=e[1]+s*t,a=e[2]+c*t,l=Math.abs(r)<Wn.x&&i>0&&i<Wn.y&&a>Wn.back&&a<Wn.front,u=n.some(({base:e,through:t,radius:n})=>{let o=(i-e[1])/(t[1]-e[1]);return Math.hypot(r-e[0]-(t[0]-e[0])*o,a-e[2]-(t[2]-e[2])*o)<n});if(l||u||i<R(r,a))return{distance:t,paper:!1}}return{distance:Gn,paper:!1}}var Jn={enabled:!0,blur:.5,glow:.25,grain:.3,focus:`auto`};function Yn(e,t){let n=e&&typeof e==`object`?e:{},r=e=>{let r=n[e];return typeof r==`number`&&Number.isFinite(r)?Math.min(1,Math.max(0,r)):t[e]};return{enabled:typeof n.enabled==`boolean`?n.enabled:t.enabled,blur:r(`blur`),glow:r(`glow`),grain:r(`grain`),focus:n.focus===`center`?`center`:`auto`}}var Xn=class extends A{constructor(e,t){super(),this.target=new d(1,1,{type:re,depthBuffer:!1}),this.copy=new D(new O({...fe,uniforms:Ne.clone(fe.uniforms),depthTest:!1,depthWrite:!1}));let n=new a(new Uint8Array(4),1,1);n.needsUpdate=!0,this.dof=new ke(e,t,{texture:n}),this.needsSwap=!1}set(e,t){this.dof.maxRadius=e*.045,this.dof.setFocus(t)}setSize(e,t){this.target.setSize(e,t),this.dof.setSize(e,t)}render(e,t,n){this.dof.render(e,this.target,n),this.copy.material.uniforms.tDiffuse.value=this.target.texture,e.setRenderTarget(n),this.copy.render(e)}},Zn=class extends ue{constructor(){super({uniforms:{tDiffuse:{value:null},uShade:{value:new E(1,1,1)},uLight:{value:new E(1,1,1)},uGrain:{value:0},uFrame:{value:0},uGrainSize:{value:1}},vertexShader:`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,fragmentShader:`
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform vec3 uShade;
        uniform vec3 uLight;
        uniform float uGrain;
        uniform float uFrame;
        uniform float uGrainSize;
        float noise(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * 0.1031);
          q += dot(q, q.yzx + 33.33);
          return fract((q.x + q.y) * q.z);
        }
        void main() {
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          // A gentle S: deeper shade, light that still rolls off softly.
          c = mix(c, c * c * (3.0 - 2.0 * c), 0.35);
          float tone = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c *= mix(uShade, uLight, smoothstep(0.05, 0.75, tone));
          vec2 p = (vUv - 0.5) * 2.0;
          c *= 1.0 - 0.34 * smoothstep(0.35, 2.0, dot(p, p));
          float n = noise(floor(gl_FragCoord.xy / uGrainSize) + uFrame * vec2(17.0, 31.0)) - 0.5;
          c += n * uGrain * (1.0 - tone * 0.6);
          gl_FragColor = vec4(c, 1.0);
        }`})}setMood(e){this.uniforms.uShade.value.set(...e.film.shade),this.uniforms.uLight.value.set(...e.film.light)}set(e,t,n){this.uniforms.uGrain.value=e*.11,this.uniforms.uFrame.value=Math.floor(t*24)%240,this.uniforms.uGrainSize.value=Math.max(1,n/1080)}},Qn={morning:{label:`朝`,sun:[-.62,.72,-.62],sunColour:`#ffb066`,sunPower:20,exposure:.95,ambient:.5,sky:[`#6fa6f2`,`#22365a`,1.7],bounce:[`#ffe6c8`,3],far:{colour:.55,tint:[.3,.45,.68],glow:[.75,.4,.14],overhead:[.7,.8,1.2]},air:{from:7.5,density:.085,low:[.075,.13,.215],high:[.15,.235,.34],glow:[.44,.25,.09]},shafts:[.2,.128,.052],mist:{shade:[.17,.25,.37],sunny:[.16,.1,.045]},lamps:.45,blue:.8,motes:{colour:[1,.94,.78],fireflies:!1},nearLeaves:`#dfe9e6`,film:{shade:[.88,.99,1.14],light:[1.05,1,.93]},bloom:.32,moon:!1},day:{label:`昼`,sun:[.3,1,-.55],sunColour:`#ffe2b0`,sunPower:20,exposure:1.02,ambient:.82,sky:[`#9cc6ee`,`#22343a`,.95],bounce:[`#fff0dc`,3.4],far:{colour:1,tint:[1,1,1],glow:[0,0,0],overhead:[.9,.95,1.5]},air:{from:12,density:.06,low:[.1,.165,.15],high:[.24,.36,.26],glow:[.17,.27,.36]},shafts:[.15,.135,.099],mist:{shade:[.24,.31,.29],sunny:[.13,.12,.085]},lamps:.2,blue:1,motes:{colour:[.95,1,.78],fireflies:!1},nearLeaves:`#ffffff`,film:{shade:[.92,1.01,1.04],light:[1.03,1.01,.95]},bloom:.28,moon:!1},evening:{label:`夕方`,sun:[.34,.52,-.84],sunColour:`#ff8a3c`,sunPower:22,exposure:.98,ambient:.42,sky:[`#7a7ed8`,`#2c2230`,1.25],bounce:[`#ffb27a`,3.2],far:{colour:.35,tint:[.62,.34,.27],glow:[1.25,.36,.06],overhead:[.7,.35,.35]},air:{from:8,density:.06,low:[.085,.055,.085],high:[.25,.115,.09],glow:[.6,.19,.03]},shafts:[.2,.082,.024],mist:{shade:[.15,.09,.12],sunny:[.24,.09,.025]},lamps:.85,blue:.4,motes:{colour:[1,.68,.35],fireflies:!1},nearLeaves:`#d8a888`,film:{shade:[.95,.92,1.12],light:[1.06,.99,.9]},bloom:.34,moon:!1},night:{label:`夜`,sun:[.26,1,-.6],sunColour:`#8fb4ff`,sunPower:4.2,exposure:1,ambient:.75,sky:[`#5a7ec8`,`#101a2c`,.6],bounce:[`#a9c0ff`,1.3],far:{colour:.25,tint:[.022,.04,.085],glow:[.075,.13,.26],overhead:[.6,.9,1.6]},air:{from:8,density:.06,low:[.007,.014,.03],high:[.018,.034,.068],glow:[.055,.1,.2]},shafts:[.02,.034,.066],mist:{shade:[.02,.036,.07],sunny:[.018,.03,.055]},lamps:.8,blue:.7,motes:{colour:[.85,1.25,.25],fireflies:!0},nearLeaves:`#26344e`,film:{shade:[.88,.97,1.16],light:[.98,1.01,1.03]},bloom:.5,moon:!0}},$n=[`morning`,`day`,`evening`,`night`];function er(e){return $n.find(t=>t===e)??null}function tr(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e;return{time:er(typeof t.time==`string`?t.time:null)??`day`,effects:Xe(t.effects,Ye),cinema:Yn(t.cinema,Jn)}}var nr=(e,t)=>JSON.stringify(tr(e))===JSON.stringify(tr(t)),rr=e=>e.look??null;function ir(e,t){let{look:n,...r}=e;return t?{...r,look:tr(t)}:r}function ar(){let e=P(5),t=new Float32Array(16384);for(let[n,r]of[[8,.55],[16,.3],[32,.15]]){let i=Float32Array.from({length:n*n},e),a=(e,t)=>i[t%n*n+e%n];for(let e=0;e<128;e++)for(let i=0;i<128;i++){let[o,s]=[i*n/128,e*n/128],[c,l]=[Math.floor(o),Math.floor(s)],[u,d]=[o-c,s-l].map(e=>e*e*(3-2*e)),f=a(c,l)*(1-u)+a(c+1,l)*u,p=a(c,l+1)*(1-u)+a(c+1,l+1)*u;t[e*128+i]+=r*(f*(1-d)+p*d)}}let n=new a(Uint8Array.from(t,e=>e*255),128,128,Ce);return n.wrapS=n.wrapT=Oe,n.magFilter=k,n.minFilter=k,n.unpackAlignment=1,n.needsUpdate=!0,n}var or=e=>e.toFixed(4),sr=L(0,.6),cr=L(0,I.front),lr=class extends A{constructor(e){super(),this.camera=e,this.target=new d(1,1,{type:re,depthBuffer:!1}),this.uniforms={...B,...z,uThick:{value:1},uDepth:{value:null},uNoise:{value:ar()},uToWorld:{value:new M},uEye:{value:new E},uColour:{value:new E},uSunny:{value:new E}},this.quad=new D(new O({uniforms:this.uniforms,depthTest:!1,depthWrite:!1,vertexShader:`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`,fragmentShader:`
        uniform float uTime; uniform vec3 uSunDir;
        uniform sampler2D uDepth; uniform sampler2D uNoise;
        uniform mat4 uToWorld; uniform vec3 uEye; uniform vec3 uColour; uniform vec3 uSunny; uniform float uThick;
        varying vec2 vUv;
        ${tt}
        // The hillside as in layout.ts, without its bumps.
        float ground(vec3 p) {
          float k = clamp((p.z - 0.6) / ${or(I.front-.6)}, 0.0, 1.0);
          float y = mix(${or(sr)}, ${or(cr)}, k) - 0.05 * max(0.0, p.z - ${or(I.front)}) - 0.9 * smoothstep(-2.0, -9.0, p.z);
          float half_ = mix(${or(F[0].half)}, ${or(I.half)}, k);
          return y + 1.5 * (1.0 - exp(-max(0.0, abs(p.x) - half_) * 0.55));
        }
        float density(vec3 p) {
          float h = p.y - ground(p);
          if (h > 2.2) return 0.0;
          vec2 q = vec2(p.x + 0.05 * uTime, p.z - 0.3 * uTime);
          float a = texture2D(uNoise, q * 0.05 + p.y * 0.05).r * 0.6 + texture2D(uNoise, q * 0.13 + vec2(0.3, uTime * 0.006) - p.y * 0.09).r * 0.4;
          // Wisps: thick in one place, nearly nothing next to it.
          float top = 0.18 + 0.85 * smoothstep(0.36, 0.68, a);
          return exp(-max(0.0, h) / (top * 0.55)) * smoothstep(0.3, 0.62, a) * (1.0 + 0.7 * smoothstep(3.0, 7.0, p.z));
        }
        void main() {
          vec4 w = uToWorld * vec4(vec3(vUv, texture2D(uDepth, vUv).r) * 2.0 - 1.0, 1.0);
          vec3 ray = w.xyz / w.w - uEye;
          float solid = length(ray);
          ray /= solid;
          float far = min(solid, 20.0);
          float shake = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          float clear = 1.0;
          vec3 light = vec3(0.0);
          float before = 0.0;
          float towards = pow(max(0.0, dot(ray, uSunDir)), 4.0);
          for (int i = 0; i < 18; i++) {
            float k = (float(i) + shake) / 18.0;
            float t = 0.25 + (far - 0.25) * k * (0.45 + 0.55 * k);
            float step_ = t - before;
            before = t;
            vec3 p = uEye + ray * t;
            float d = density(p) * smoothstep(0.3, 2.2, t);
            if (d < 0.002) continue;
            float a = 1.0 - exp(-d * step_ * 0.42 * uThick);
            vec3 c = blueShade(uColour, vec3(0.5, 1.0, 1.9), 2.0) + uSunny * sunThrough(p) * (0.5 + 1.5 * towards) + lampLight(p, vec3(0.0)) * 0.2;
            light += clear * a * c;
            clear *= 1.0 - a;
          }
          gl_FragColor = vec4(light, 1.0 - clear);
        }`})),this.over=new D(new O({uniforms:{uMist:{value:this.target.texture},uTexel:{value:new m}},transparent:!0,depthTest:!1,depthWrite:!1,blending:5,blendSrc:201,blendDst:205,vertexShader:`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`,fragmentShader:`
        uniform sampler2D uMist; uniform vec2 uTexel; varying vec2 vUv;
        void main() {
          vec4 c = texture2D(uMist, vUv) * 0.12;
          // Two rings smooth out the grain that the few steps leave, most seen in thick mist.
          for (int i = 0; i < 12; i++) {
            bool wide = i >= 4;
            float a = wide ? float(i) * 0.7854 + 0.2 : float(i) * 1.5708 + 0.5;
            c += texture2D(uMist, vUv + vec2(cos(a), sin(a)) * uTexel * (wide ? 3.1 : 1.5)) * (wide ? 0.06 : 0.1);
          }
          gl_FragColor = c;
        }`})),this.needsSwap=!1}setThickness(e){this.uniforms.uThick.value=(e*2)**1.8}setMood(e){this.uniforms.uColour.value.set(...e.mist.shade),this.uniforms.uSunny.value.set(...e.mist.sunny)}setSize(e,t){let[n,r]=[Math.ceil(e/2),Math.ceil(t/2)];this.target.setSize(n,r),this.over.material.uniforms.uTexel.value.set(1/n,1/r)}render(e,t,n){this.uniforms.uDepth.value=n.depthTexture,this.uniforms.uEye.value.setFromMatrixPosition(this.camera.matrixWorld),this.uniforms.uToWorld.value.multiplyMatrices(this.camera.matrixWorld,this.camera.projectionMatrixInverse),e.setRenderTarget(this.target),this.quad.render(e);let r=e.autoClear;e.autoClear=!1,e.setRenderTarget(n),this.over.render(e),e.autoClear=r}},ur=[[-1.5,.6],[1.5,-1.4],[-2.3,4.2],[2.6,2.4],[.5,4.6],[-4.6,1.2],[4.9,5.4],[-1.2,-4.5],[-5.2,6.5]],dr=3,fr=class extends A{constructor(t){super(),this.camera=t,this.depth=null;let n=P(8),r=ur.flatMap(([t,r])=>Array.from({length:dr},(i,a)=>{let o=a===0?.24+n()*.14:.07+n()*.12;return new e(t+(n()-.5)*1.3*a,r+(n()-.5)*1.1*a,o,n()*6.3)}));this.uniforms={...B,...z,uScene:{value:null},uDepth:{value:null},uToWorld:{value:new M},uEye:{value:new E},uShafts:{value:r},uColour:{value:new E}},this.quad=new D(new O({defines:{SHAFTS:r.length},uniforms:this.uniforms,depthTest:!1,depthWrite:!1,vertexShader:`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`,fragmentShader:`
          uniform float uTime;
          uniform vec3 uSunDir;
          uniform vec3 uEye;
          uniform mat4 uToWorld;
          uniform sampler2D uScene;
          uniform sampler2D uDepth;
          uniform vec4 uShafts[SHAFTS];
          uniform vec3 uColour;
          varying vec2 vUv;
          ${tt}
          void main() {
            vec4 w = uToWorld * vec4(vec3(vUv, texture2D(uDepth, vUv).r) * 2.0 - 1.0, 1.0);
            vec3 ray = w.xyz / w.w - uEye;
            float solid = length(ray);
            ray /= solid;
            float b = dot(ray, uSunDir);
            float apart = max(0.002, 1.0 - b * b);
            // Looking almost along them, they would add up without end.
            float deep = sqrt(max(0.12, apart));
            float sum = 0.0;
            for (int i = 0; i < SHAFTS; i++) {
              vec4 s = uShafts[i];
              vec3 from = uEye - vec3(s.x, 0.0, s.y);
              float d = dot(ray, from), e = dot(uSunDir, from);
              float t = (b * e - d) / apart;
              float up = (e - b * d) / apart;
              vec3 gap = from + ray * t - uSunDir * up;
              // Sharp where the light enters between the leaves, wider and softer below.
              float radius = s.z * max(0.4, 1.25 - 0.045 * up);
              float core = exp(-dot(gap, gap) / (radius * radius));
              // Coming towards the eye, a shaft fades slowly as it leaves the bank or a trunk.
              float thick = radius / deep;
              float y = up * uSunDir.y;
              float seen = smoothstep(0.6, 3.0, t) * smoothstep(-0.6 * thick, 2.0 * thick, solid - t) * (1.0 - smoothstep(5.5, 11.0, y)) * (1.0 - smoothstep(12.0, 26.0, up));
              float breath = 0.72 + 0.28 * sin(uTime * (0.21 + 0.03 * s.w) + s.w * 3.0);
              sum += core * seen * breath * sunThrough(vec3(s.x, 0.0, s.y)) * (0.45 + s.z) / deep;
            }
            // Seen against the sun the air shines most.
            vec3 light = blueShade(uColour, vec3(0.62, 1.0, 1.75), 6.0) * (1.0 - 0.35 * uBlue) * sum * (0.73 + max(0.0, b));
            gl_FragColor = vec4(texture2D(uScene, vUv).rgb + light, 1.0);
          }`}))}setMood(e){this.uniforms.uColour.value.set(...e.shafts)}render(e,t,n){this.uniforms.uScene.value=n.texture,this.depth=n.depthTexture,this.uniforms.uDepth.value=this.depth,this.uniforms.uEye.value.setFromMatrixPosition(this.camera.matrixWorld),this.uniforms.uToWorld.value.multiplyMatrices(this.camera.matrixWorld,this.camera.projectionMatrixInverse),e.setRenderTarget(this.renderToScreen?null:t),this.quad.render(e)}},pr=1.5,mr=2.4,hr=2.6,gr=1.5,_r={min:.8,max:4},vr={KeyW:`ahead`,ArrowUp:`ahead`,KeyS:`back`,ArrowDown:`back`,KeyA:`left`,ArrowLeft:`left`,KeyD:`right`,ArrowRight:`right`,KeyE:`up`,KeyQ:`down`,ShiftLeft:`fast`,ShiftRight:`fast`};function yr(e,t){let n=0;for(let r=-3;r<=3;r++)n+=R(e,t+r*.14);return n/7}var br=N.position[1]-yr(N.position[0],N.position[2]);function xr(e,t,n,r){for(let{base:i,through:a,radius:o}of r){let r=(n-i[1])/(a[1]-i[1]),s=e-i[0]-(a[0]-i[0])*r,c=t-i[2]-(a[2]-i[2])*r,l=Math.hypot(s,c),u=o+.25;l<u&&l>1e-6&&(e+=s/l*(u-l),t+=c/l*(u-l))}if(n<2&&Math.abs(e)<1.15&&t>-1.15&&t<.95){let n=[[1.15-Math.abs(e),Math.sign(e||1)*1.15,t],[.95-t,e,.95],[t+1.15,e,-1.15]];[,e,t]=n.reduce((e,t)=>t[0]<e[0]?t:e)}return[e,t]}var Sr=class e{constructor(e,t,n,r){this.element=e,this.camera=t,this.pillars=n,this.calm=r,this.onGrab=null,this.onChange=null,this.position=new E,this.flying=!1,this.zoom=1,this.yaw=0,this.pitch=0,this.held=new Set,this.velocity=new E,this.wanted=new E,this.stick={x:0,y:0},this.lift=0,this.climb=0,this.wantedZoom=1,this.glide=null,this.listenToKeys(),this.listenToPointers(),e.addEventListener(`contextmenu`,e=>e.preventDefault()),e.addEventListener(`wheel`,e=>{e.preventDefault(),this.grab();let t=v.clamp(e.deltaY*(e.deltaMode===1?33:1),-150,150);this.flying?this.climb=v.clamp(this.climb-t*.004,-3,3):this.zoomTo(this.wantedZoom*Math.exp(-t*.0016))},{passive:!1})}get locked(){return document.pointerLockElement===this.element}grab(){this.glide=null,this.onGrab?.()}setFlying(e){this.flying!==e&&(this.flying=e,this.climb=0,this.wantedZoom=1,this.onChange?.())}zoomTo(e){this.wantedZoom=v.clamp(e,_r.min,_r.max)}static angles(e,t){let n=t.clone().sub(e);return[Math.atan2(-n.x,-n.z),v.clamp(Math.atan2(n.y,Math.hypot(n.x,n.z)),-1.5,gr)]}place(t,n){this.position.copy(t),[this.yaw,this.pitch]=e.angles(t,n),this.velocity.set(0,0,0),this.glide=null,this.climb=0,this.zoom=this.wantedZoom=1;let r=t.y-yr(t.x,t.z);this.setFlying(r<br-.35||r>br+.35)}glideTo(t,n){let[r,i]=e.angles(t,n);this.setFlying(!1),this.zoomTo(1),this.glide={position:t.clone(),yaw:r,pitch:i}}direction(e=new E){let t=Math.cos(this.pitch);return e.set(-Math.sin(this.yaw)*t,Math.sin(this.pitch),-Math.cos(this.yaw)*t)}look(e,t,n){this.grab();let r=this.camera.fov*Math.PI/180/Math.max(1,this.element.clientHeight)*n;this.yaw+=e*r,this.pitch=v.clamp(this.pitch+t*r,-1.5,gr)}listenToKeys(){window.addEventListener(`keydown`,e=>{let t=vr[e.code];e.ctrlKey||e.metaKey||e.altKey||e.defaultPrevented||e.target instanceof HTMLElement&&e.target.closest(`input, select, textarea, [role=slider]`)||(e.code===`KeyF`&&!e.repeat&&this.setFlying(!this.flying),t&&(e.code.startsWith(`Arrow`)&&e.preventDefault(),this.held.add(e.code),t!==`fast`&&(this.flying||t!==`up`&&t!==`down`)&&this.grab()))}),window.addEventListener(`keyup`,e=>this.held.delete(e.code)),window.addEventListener(`blur`,()=>this.held.clear())}listenToPointers(){let{element:e}=this,t=new Map,n=0,r=0,i={at:-1e9,x:0,y:0},a=()=>{let[e,n]=[...t.values()];return Math.hypot(e.x-n.x,e.y-n.y)};e.addEventListener(`pointerdown`,i=>{e.focus({preventScroll:!0}),i.button===2&&i.pointerType===`mouse`?this.locked?document.exitPointerLock():Promise.resolve(e.requestPointerLock()).catch(()=>{}):i.button!==0||this.locked||(e.setPointerCapture(i.pointerId),t.set(i.pointerId,{x:i.clientX,y:i.clientY}),t.size===1&&(r=0),t.size===2&&(n=a()))}),e.addEventListener(`pointermove`,e=>{if(this.locked){Math.abs(e.movementX)<300&&Math.abs(e.movementY)<300&&this.look(-e.movementX,-e.movementY,1.1);return}let i=t.get(e.pointerId);if(!i)return;let[o,s]=[e.clientX-i.x,e.clientY-i.y];if(t.set(e.pointerId,{x:e.clientX,y:e.clientY}),r+=Math.hypot(o,s),t.size===1)r>3&&this.look(o,s,e.pointerType===`mouse`?1:1.3);else if(t.size===2){let e=a();n>0&&(this.grab(),this.zoomTo(this.wantedZoom*e/n)),n=e}});let o=e=>{!t.delete(e.pointerId)||e.type===`pointercancel`||r>8||t.size>0||(Math.hypot(e.clientX-i.x,e.clientY-i.y)<28&&e.timeStamp-i.at<400?(i.at=-1e9,this.approach(e.clientX,e.clientY)):i={at:e.timeStamp,x:e.clientX,y:e.clientY})};e.addEventListener(`pointerup`,o),e.addEventListener(`pointercancel`,o),e.addEventListener(`dblclick`,()=>{if(!this.locked)return;let t=e.getBoundingClientRect();this.approach(t.left+t.width/2,t.top+t.height/2)})}approach(e,t){this.grab();let n=this.element.getBoundingClientRect(),r=new E((e-n.left)/n.width*2-1,1-(t-n.top)/n.height*2,.5).unproject(this.camera).sub(this.camera.position).normalize(),i=this.camera.position,{distance:a}=qn(i.toArray(),i.clone().add(r).toArray(),this.pillars,!0),o=Math.max(0,Math.min(a,8)-1.4);this.glide={position:i.clone().addScaledVector(r,o)}}setStick(e,t){this.stick.x=e,this.stick.y=t,(e||t)&&this.grab()}setLift(e){this.lift=e,e!==0&&(this.setFlying(!0),this.grab())}pull(e){for(let t of this.held)if(vr[t]===e)return 1;return 0}update(e){let t=v.clamp(this.pull(`right`)-this.pull(`left`)+this.stick.x,-1,1),n=v.clamp(this.pull(`ahead`)-this.pull(`back`)+this.stick.y,-1,1),r=this.flying?v.clamp(this.pull(`up`)-this.pull(`down`)+this.lift,-1,1):0,i=(this.flying?mr:pr)*(this.pull(`fast`)?hr:1),[a,o]=[Math.sin(this.yaw),Math.cos(this.yaw)];this.wanted.set(o*t-a*n,0,-a*t-o*n),this.wanted.lengthSq()>1&&this.wanted.normalize(),this.wanted.y=r*.7,this.wanted.multiplyScalar(i),this.velocity.lerp(this.wanted,1-Math.exp(-8*e));let s=this.position,c=s.clone();s.addScaledVector(this.velocity,e);let l=this.climb*(1-Math.exp(-7*e));if(this.climb-=l,s.y+=l,this.glide){let t=this.calm()?1:1-Math.exp(-3.2*e),{position:n,yaw:r,pitch:i}=this.glide;s.lerp(n,t),r!==void 0&&i!==void 0&&(this.yaw+=Math.atan2(Math.sin(r-this.yaw),Math.cos(r-this.yaw))*t,this.pitch+=(i-this.pitch)*t);let a=r===void 0?0:Math.hypot(Math.sin(r-this.yaw),Math.cos(r-this.yaw)-1,(i??0)-this.pitch);(Math.hypot(n.x-s.x,n.z-s.z,this.flying?n.y-s.y:0,a)<.01||r===void 0&&c.distanceTo(s)<1e-4)&&(this.glide=null)}[s.x,s.z]=xr(s.x,s.z,s.y,this.pillars);let[u,d,f]=We(s.toArray());this.flying?s.set(u,d,f):s.set(u,c.y+(yr(u,f)+br-c.y)*(1-Math.exp(-9*e)),f),this.zoom+=(this.wantedZoom-this.zoom)*(1-Math.exp(-10*e))}apply(){this.camera.position.copy(this.position),this.camera.up.set(0,1,0),this.camera.rotation.set(this.pitch,this.yaw,0,`YXZ`)}};function Cr(e,t,n,r){let i=t.firstElementChild,a=null,o=(n,r)=>{e.setStick(n,-r);let a=t.clientWidth*.32;i.style.translate=`${n*a}px ${r*a}px`},s=e=>{if(e.pointerId!==a)return;let n=t.getBoundingClientRect(),r=(e.clientX-n.left)/n.width-.5,i=(e.clientY-n.top)/n.height-.5,s=1/Math.max(.32,Math.hypot(r,i));Math.hypot(r,i)<.05?o(0,0):o(r*s,i*s)};t.addEventListener(`pointerdown`,e=>{a===null&&(a=e.pointerId,t.setPointerCapture(e.pointerId),s(e))}),t.addEventListener(`pointermove`,s);let c=e=>{e.pointerId===a&&(a=null,o(0,0))};t.addEventListener(`pointerup`,c),t.addEventListener(`pointercancel`,c);for(let[t,i]of[[n,1],[r,-1]]){t.addEventListener(`pointerdown`,n=>{t.setPointerCapture(n.pointerId),e.setLift(i)});for(let n of[`pointerup`,`pointercancel`])t.addEventListener(n,()=>e.setLift(0))}for(let e of[t,n,r])e.addEventListener(`contextmenu`,e=>e.preventDefault())}var wr=`
vec2 hash2(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
float hash1(vec2 p) { return hash2(p + 17.0).x; }
// Value noise that repeats every 'per' cells.
float vn(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash1(mod(i, per)), b = hash1(mod(i + vec2(1, 0), per));
  float c = hash1(mod(i + vec2(0, 1), per)), d = hash1(mod(i + 1.0, per));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 uv, vec2 per, int octaves) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < octaves; i++) {
    s += a * vn(uv * per + float(i) * 7.0, per);
    per *= 2.0;
    a *= 0.5;
  }
  return s;
}
float ridged(vec2 uv, vec2 per, int octaves) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < octaves; i++) {
    s += a * (1.0 - abs(2.0 * vn(uv * per + float(i) * 3.0, per) - 1.0));
    per *= 2.0;
    a *= 0.5;
  }
  return s;
}
// Distance to the nearest and second nearest point.
vec2 cells(vec2 uv, vec2 per) {
  vec2 p = uv * per, i = floor(p), f = fract(p);
  vec2 best = vec2(9.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(x, y);
    float d = length(o + hash2(mod(i + o, per)) - f);
    if (d < best.x) best = vec2(d, best.x); else if (d < best.y) best.y = d;
  }
  return best;
}
`,Tr=`
vec4 surface(vec2 uv, out float rough) {
  vec2 w = uv + 0.035 * vec2(fbm(uv, vec2(5), 4), fbm(uv + 0.37, vec2(5), 4));
  float big = fbm(w, vec2(4), 7);
  float grain = fbm(uv, vec2(48), 4);
  float r = ridged(w, vec2(3), 6);
  vec2 c = cells(w, vec2(5));
  float crack = smoothstep(0.0, 0.035, c.y - c.x + 0.05 * (big - 0.4));
  crack = mix(1.0, crack, smoothstep(0.45, 0.6, fbm(uv, vec2(3), 3)));
  float pit = smoothstep(0.1, 0.3, cells(uv, vec2(34)).x + 0.25 * grain);
  float h = 0.5 * big + 0.28 * r + 0.13 * grain;
  h -= 0.12 * (1.0 - crack) + 0.045 * (1.0 - pit);
  vec3 col = mix(vec3(0.085, 0.088, 0.092), vec3(0.25, 0.245, 0.23), smoothstep(0.25, 0.75, big));
  col = mix(col, vec3(0.19, 0.16, 0.125), 0.5 * smoothstep(0.45, 0.7, fbm(uv + 0.6, vec2(3), 5)));
  col *= 0.72 + 0.6 * grain;
  col *= mix(0.4, 1.0, crack) * mix(0.72, 1.0, pit);
  // Lichen: pale crusts with ragged rims.
  float lichen = smoothstep(0.62, 0.66, fbm(w + 0.2, vec2(7), 6) + 0.1 * grain);
  col = mix(col, vec3(0.30, 0.33, 0.27) * (0.7 + 0.6 * grain), lichen * 0.6);
  rough = mix(0.72, 0.95, grain) + 0.1 * lichen;
  return vec4(col, h);
}`,Er=`
vec4 surface(vec2 uv, out float rough) {
  vec2 w = uv + vec2(0.035 * (fbm(uv, vec2(4, 3), 4) - 0.5), 0.0);
  float strips = ridged(w, vec2(11, 2), 3);
  float strands = ridged(w + 0.3, vec2(34, 4), 4);
  float fibre = fbm(w, vec2(130, 7), 3);
  float gap = smoothstep(0.3, 0.62, strips);
  float h = 0.55 * gap * strips + 0.27 * strands + 0.12 * fibre;
  vec3 col = mix(vec3(0.028, 0.02, 0.015), vec3(0.158, 0.128, 0.104), smoothstep(0.25, 0.75, h));
  col = mix(col, vec3(0.2, 0.18, 0.155), 0.6 * smoothstep(0.42, 0.7, fbm(uv, vec2(5, 5), 5)) * gap);
  col *= 0.65 + 0.7 * fibre;
  rough = 0.95;
  return vec4(col, h);
}`,Dr=`
vec4 surface(vec2 uv, out float rough) {
  float bend = fbm(uv, vec2(3, 2), 4);
  float x = uv.x + 0.06 * bend;
  float rings = 0.5 + 0.5 * sin(6.2831853 * (x * 26.0 + 1.1 * bend));
  float fibre = fbm(vec2(x, uv.y), vec2(110, 5), 4);
  float split = smoothstep(0.13, 0.24, vn(vec2(x, uv.y) * vec2(46, 3), vec2(46, 3)));
  float h = 0.2 * rings + 0.6 * fibre;
  h *= mix(0.35, 1.0, split);
  vec3 col = mix(vec3(0.105, 0.072, 0.048), vec3(0.27, 0.215, 0.165), 0.16 * rings + 0.95 * fibre);
  float grey = smoothstep(0.35, 0.65, fbm(uv + 0.4, vec2(4, 3), 5));
  col = mix(col, vec3(dot(col, vec3(0.34))) * vec3(1.03, 1.0, 0.95), 0.45 + 0.4 * grey);
  col *= mix(0.4, 1.0, split);
  rough = 0.86;
  return vec4(col, h);
}`,Or=`
vec4 surface(vec2 uv, out float rough) {
  float soil = fbm(uv, vec2(24), 5);
  vec4 o = vec4(vec3(0.035, 0.026, 0.018) * (0.5 + soil), 0.15 * soil);
  for (int layer = 0; layer < 5; layer++) {
    vec2 per = vec2(11.0 + float(layer) * 2.0);
    vec2 p = uv * per + float(layer) * 0.37;
    vec2 i = floor(p), f = fract(p);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 id = mod(i + vec2(x, y), per);
      vec2 r = hash2(id + float(layer) * 31.0), r2 = hash2(id + 91.0 + float(layer) * 13.0);
      vec2 d = vec2(x, y) + r - f;
      float a = r2.x * 6.2831853;
      d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d;
      d.y += 0.25 * d.x * d.x;
      float len = 0.42 + 0.25 * r2.y;
      float t = d.x / len;
      float half_ = 0.21 * (1.0 - t * t) * (1.0 + 0.3 * t);
      if (abs(t) < 1.0 && abs(d.y) < half_) {
        float rib = smoothstep(0.0, 0.02, abs(d.y));
        float vein = 0.85 + 0.15 * smoothstep(-0.2, 0.6, sin((abs(d.y) * 1.1 - d.x) * 70.0));
        vec3 c = mix(vec3(0.095, 0.052, 0.024), vec3(0.24, 0.15, 0.062), r2.y);
        c = mix(c, vec3(0.13, 0.115, 0.085), step(0.72, r.x));
        c *= (0.62 + 0.38 * rib) * vein * (0.55 + 0.12 * float(layer));
        o = vec4(c, 0.3 + 0.1 * float(layer) + 0.14 * abs(d.y) / half_ + 0.03 * rib);
      }
    }
  }
  rough = 0.8;
  return o;
}`,kr=`
vec4 surface(vec2 uv, out float rough) {
  float thin = smoothstep(0.36, 0.62, fbm(uv, vec2(4), 4));
  float light = 0.0;
  for (int layer = 0; layer < 4; layer++) {
    vec2 per = vec2(13.0 + float(layer) * 7.0);
    vec2 p = uv * per + float(layer) * 0.41;
    vec2 i = floor(p), f = fract(p);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 id = mod(i + vec2(x, y), per);
      vec2 r = hash2(id + float(layer) * 23.0), r2 = hash2(id + 57.0 + float(layer) * 11.0);
      float radius = 0.2 + 0.34 * r2.x;
      float d = length(vec2(x, y) + r - f);
      float here = step(r2.y, 0.16 + 0.62 * thin);
      light += here * (0.55 + 0.45 * r.x) * (1.0 - smoothstep(radius * 0.62, radius, d));
    }
  }
  rough = 1.0;
  return vec4(min(light, 1.25) / 1.25, 0.0, thin, 1.0);
}`,Ar=class{constructor(e,t){this.renderer=e,this.size=t,this.scene=new de,this.camera=new Ie(-1,1,1,-1,0,1),this.quad=new x(new C(2,2)),this.rock=()=>this.bake(Tr,13),this.bark=()=>this.bake(Er,9),this.wood=()=>this.bake(Dr,6),this.litter=()=>this.bake(Or,7),this.cookie=()=>this.bake(kr,1,512).map,this.scene.add(this.quad),this.anisotropy=Math.min(8,e.capabilities.getMaxAnisotropy())}draw(e,t,n,r){let i=new d(e,e,{type:t,depthBuffer:!1,generateMipmaps:!0,minFilter:xe,wrapS:Oe,wrapT:Oe,anisotropy:this.anisotropy}),a=new O({uniforms:r,depthTest:!1,vertexShader:`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,fragmentShader:n});return this.quad.material=a,this.renderer.setRenderTarget(i),this.renderer.render(this.scene,this.camera),this.renderer.setRenderTarget(null),a.dispose(),i.texture}bake(e,t,n=this.size){let r=this.draw(n,re,`varying vec2 vUv; ${wr} ${e} void main() { float r; gl_FragColor = surface(vUv, r); }`,{});return{map:r,normalMap:this.draw(n,b,`varying vec2 vUv; uniform sampler2D uMap; uniform float uStep; uniform float uRelief;
      ${wr} ${e}
      float h(vec2 o) { return texture2D(uMap, vUv + o * uStep, 0.0).a; }
      void main() {
        float r; surface(vUv, r);
        vec2 g = vec2(h(vec2(1, 0)) - h(vec2(-1, 0)), h(vec2(0, 1)) - h(vec2(0, -1)));
        vec3 n = normalize(vec3(-g * uRelief, 1.0));
        gl_FragColor = vec4(n.xy * 0.5 + 0.5, r, 1.0);
      }`,{uMap:{value:r},uStep:{value:1/n},uRelief:{value:n/1024*t}})}}dispose(){this.quad.geometry.dispose()}},Z=e=>document.getElementById(e),Q=Z(`view`),$=Z(`hint`),jr=96,Mr=`kofune-shrine-cinema`,Nr=[];function Pr(e,t){let n=n=>{if(n){for(let e of Nr)e();$.classList.add(`gone`)}t.hidden=!n,e.setAttribute(`aria-expanded`,String(n))};Nr.push(()=>n(!1)),e.addEventListener(`click`,()=>n(t.hidden===!0)),window.addEventListener(`keydown`,e=>e.key===`Escape`&&n(!1))}function Fr(e,t){let n={...Jn,enabled:!e},r=null;try{r=JSON.parse(window.localStorage.getItem(Mr)??`null`)}catch{}let i=Yn(r,n),a=Z(`cinema-panel`);Pr(Z(`cinema`),a);let o=[...a.querySelectorAll(`input`)],s=()=>{for(let e of o){let t=e.name;t===`enabled`?e.checked=i.enabled:t===`focus`?e.checked=i.focus===`center`:(e.value=String(Math.round(i[t]*100)),e.nextElementSibling.textContent=`${e.value}%`),t!==`enabled`&&(e.disabled=!i.enabled)}},c=e=>{Object.assign(i,e),s(),t();try{window.localStorage.setItem(Mr,JSON.stringify(i))}catch{}};return a.addEventListener(`input`,e=>{let t=e.target;c(t.name===`focus`?{focus:t.checked?`center`:`auto`}:{[t.name]:t.type===`checkbox`?t.checked:Number(t.value)/100})}),s(),{cinema:i,set:c}}var Ir=`kofune-shrine-effects`;function Lr(e,t){let n=null;try{n=JSON.parse(window.localStorage.getItem(Ir)??`null`)}catch{}let r=Xe(n,{...Ye,mist:!e}),i=Z(`effects-panel`);Pr(Z(`effects`),i);let a=[...i.querySelectorAll(`input`)],o=()=>{for(let e of a){let t=e.name,n=r[t];typeof n==`number`?(e.value=String(Math.round(n*100)),e.nextElementSibling.textContent=`${e.value}%`):e.checked=n,t===`drops`&&(e.disabled=!r.rain),t===`mistiness`&&(e.disabled=!r.mist),t===`blueness`&&(e.disabled=!r.blue)}},s=e=>{Object.assign(r,e),o(),t(r);try{window.localStorage.setItem(Ir,JSON.stringify(r))}catch{}};return i.addEventListener(`input`,e=>{let t=e.target;s({[t.name]:t.type===`checkbox`?t.checked:Number(t.value)/100})}),o(),{effects:r,set:s}}var Rr=`kofune-shrine-time`;function zr(){try{return er(window.localStorage.getItem(Rr))}catch{return null}}function Br(){let e=window.matchMedia(`(pointer: coarse)`).matches&&Math.min(window.screen.width,window.screen.height)<=820,n=new ce({antialias:!1,powerPreference:`high-performance`});n.toneMapping=4,n.shadowMap.enabled=!0,n.shadowMap.type=1,n.domElement.tabIndex=0,n.domElement.setAttribute(`aria-label`,`山奥の祠の3D表示`),Q.appendChild(n.domElement);let r=new de,i=new te(N.fov,1,.1,100),a=new At,o=new Ot,s=kt(),c=new Ar(n,e?512:1024);B.uCookie.value=c.cookie();let l=Hn(c,wt(e?512:1024),e);r.add(o.object,l.object,s.object,a.object),c.dispose();let u=new t;u.target.position.set(0,-1,4),u.castShadow=!0,u.shadow.mapSize.setScalar(e?2048:4096),Object.assign(u.shadow.camera,{left:-9,right:9,top:10,bottom:-10,near:1,far:45}),u.shadow.intensity=.62,u.shadow.bias=-4e-4,u.shadow.normalBias=.02,r.add(u,u.target);let f=new ne(`#fff`,1,6,1.6);f.position.set(.5,1,2.6);let h=new oe;r.add(f,h),n.shadowMap.autoUpdate=!1;let g=new d(1,1,{type:re,samples:4,depthTexture:new Fe(1,1)}),_=new ye(n,g);_.addPass(new jt(r,i));let ee=new lr(i);_.addPass(ee);let v=new fr(i);_.addPass(v);let y=new Xn(i,()=>v.depth);_.addPass(y);let b=new De(new m(1,1),.28,.7,1);_.addPass(b),_.addPass(new Se);let x=new Zn;_.addPass(x);let{cinema:S,set:C}=Fr(e,()=>{j.onLens?.(),j.onLook?.()}),ie=new je,ae=new ve(n),se=null,le=null,ue=e=>{l.lanterns.visible=e.lanterns,z.uLampPower.value=e.lanterns?Qn[w].lamps:0,ee.enabled=e.mist&&e.mistiness>0,ee.setThickness(e.mistiness),z.uClouds.value=Number(e.clouds),l.drips.visible=e.rain&&e.drops,z.uWet.value=Number(e.rain),z.uBlue.value=e.blue?e.blueness*Qn[w].blue:0,le!==e.lanterns&&(n.shadowMap.needsUpdate=!0),le=e.lanterns},{effects:fe,set:pe}=Lr(e,e=>{ue(e),j.onLook?.()}),me=e=>{let t=Qn[e];nt(t),o.setMood(t),s.setMood(t),a.setMood(t),v.setMood(t),ee.setMood(t),z.uLampPower.value=fe.lanterns?t.lamps:0,z.uBlue.value=fe.blue?fe.blueness*t.blue:0,n.toneMappingExposure=t.exposure,x.setMood(t),u.color.set(t.sunColour),u.intensity=t.sunPower,u.position.copy(B.uSunDir.value).multiplyScalar(22).add(u.target.position),f.color.set(t.bounce[0]),f.intensity=t.bounce[1],h.color.set(t.sky[0]),h.groundColor.set(t.sky[1]),h.intensity=t.sky[2];let i=se,c=z.uClouds.value,l=z.uBlue.value;z.uClouds.value=z.uBlue.value=0,se=ae.fromScene(o.surroundings,.03),z.uClouds.value=c,z.uBlue.value=l,r.environment=se.texture,r.environmentIntensity=t.ambient,i?.dispose(),n.shadowMap.needsUpdate=!0;for(let t of $n)ge[t].setAttribute(`aria-pressed`,String(t===e))},w=er(new URLSearchParams(window.location.search).get(`time`))??zr()??`day`,he=e=>{w=e;try{window.localStorage.setItem(Rr,e)}catch{}},ge={},_e=0;for(let e of $n){let t=document.createElement(`button`);t.type=`button`,t.textContent=Qn[e].label,t.addEventListener(`click`,()=>{e!==w&&(he(e),j.onLook?.(),Q.classList.add(`changing`),window.clearTimeout(_e),_e=window.setTimeout(()=>{me(e),Q.classList.remove(`changing`)},320))}),ge[e]=t,Z(`times`).appendChild(t)}me(w),ue(fe);let be=window.matchMedia(`(prefers-reduced-motion: reduce)`),T=new Sr(n.domElement,i,l.pillars,()=>be.matches);Cr(T,Z(`stick`),Z(`up`),Z(`down`));let xe={position:new E(...N.position),target:new E(...N.target)};T.place(xe.position,xe.target),T.apply();let Ce=new E,we=()=>{i.fov=Math.atan(Math.tan(Ge(i.aspect)*Math.PI/360)/T.zoom)*360/Math.PI,i.updateProjectionMatrix()},D=1,O=!1,Te=()=>{O||Ee(Math.max(1,Q.clientWidth),Math.max(1,Q.clientHeight),Math.min(window.devicePixelRatio,e?1.75:2)*D)},Ee=(e,t,r)=>{n.setPixelRatio(r),n.setSize(e,t,!1),_.setPixelRatio(r),_.setSize(e,t),b.setSize(900*e/t,900),i.aspect=e/t,we();let o=Math.tan(Ge(i.aspect)*Math.PI/360)/Math.tan(N.fov*Math.PI/360);a.layout(i.aspect,o)};new ResizeObserver(Te).observe(Q),Te();let k=window.location.hash.slice(1).split(`,`).map(Number);k.length===6&&k.every(Number.isFinite)&&T.place(new E(...k.slice(0,3)),new E(...k.slice(3))),T.onGrab=()=>{$.classList.add(`gone`),j.onGrab?.()},Z(`reset`).addEventListener(`click`,()=>{T.grab(),T.glideTo(xe.position,xe.target)});let Oe=Z(`fly`);Oe.addEventListener(`click`,()=>{T.grab(),T.setFlying(!T.flying)}),T.onChange=()=>Oe.setAttribute(`aria-pressed`,String(T.flying)),T.onChange(),document.addEventListener(`pointerlockchange`,()=>{$.textContent=T.locked?`マウスを動かして見回す（Esc で解除）`:``,$.classList.toggle(`gone`,!T.locked),T.locked&&window.setTimeout(()=>$.classList.add(`gone`),3e3)});let A=null,j={canvas:n.domElement,pose:()=>{let e=i.position.toArray();i.getWorldDirection(Ce);let{distance:t}=qn(e,Ce.clone().add(i.position).toArray(),l.pillars,!0);return{position:e,target:Ce.multiplyScalar(t).add(i.position).toArray(),fov:i.fov}},show:e=>{if(e){let{position:t,target:n,up:r,fov:a}=e.camera;i.position.set(...t),i.up.set(...r),i.lookAt(...n),i.fov=a,B.uTime.value=jr+e.time}else A&&(T.place(i.position,i.getWorldDirection(Ce).add(i.position)),T.apply(),we(),ie.reset());i.updateProjectionMatrix();let t=e?.sky;z.uSky.value.set(+!!t,t?.from??0,t?.to??0,t?.progress??0),A=e},readFocus:(e,t)=>qn(e,t,l.pillars,S.focus===`center`),shape:e=>{Q.classList.toggle(`framed`,e!==null),Q.style.setProperty(`--aspect`,String(e??1))},look:()=>tr({time:w,effects:fe,cinema:S}),setLook:e=>{e.time!==w&&(window.clearTimeout(_e),Q.classList.remove(`changing`),he(e.time),me(w)),pe(e.effects),C(e.cinema)},onLook:null,onFrame:null,onGrab:null,onLens:null,beginRecording:e=>{O=!0;let{width:t,height:r}=e(n.capabilities.maxTextureSize);Ee(t,r,1)},draw:()=>ke(0),endRecording:()=>{O=!1,Ae=performance.now(),Te()}},ke=e=>{let t=i.position;a.update(t,B.uTime.value);let r=S.enabled;y.enabled=r&&S.blur>.005,y.enabled&&y.set(S.blur,A?A.focus:ie.update(e,()=>j.readFocus(t.toArray(),i.getWorldDirection(Ce).add(t).toArray()))),b.strength=Qn[w].bloom+(r?S.glow*.3:0),b.threshold=r?1-S.glow*.1:1,x.enabled=r,x.set(S.grain,B.uTime.value,n.domElement.height),_.render()},Ae=performance.now();n.setAnimationLoop(e=>{if(O)return;Me++;let t=Math.min(.05,Math.max(.001,(e-Ae)/1e3));j.onFrame?.(Math.min(.25,Math.max(0,(e-Ae)/1e3))),Ae=e,A||(B.uTime.value+=t*(be.matches?.15:1),T.update(t),T.apply(),we()),ke(t)});let Me=0;window.setInterval(()=>{let e=Me/2;Me=0,O||document.hidden||e===0||e>32||D<.6||(D*=.82,Te())},2e3),Z(`save`).addEventListener(`click`,()=>{let e=D;D=1,Te(),ke(0),D=e,n.domElement.toBlob(e=>{if(Te(),!e)return;let t=document.createElement(`a`);t.href=URL.createObjectURL(e),t.download=`kofune-shrine-${w}.png`,t.click(),window.setTimeout(()=>URL.revokeObjectURL(t.href),1e3)},`image/png`)});let Ne=Z(`film`),M=null,Pe=async()=>{if(M)M(),M=null,document.body.classList.remove(`film`);else{Ne.disabled=!0;try{let{openFilmStudio:e}=await p(async()=>{let{openFilmStudio:e}=await import(`./FilmStudio-BUHAMdJx.js`);return{openFilmStudio:e}},__vite__mapDeps([0,1,2,3]));document.body.classList.add(`film`),M=e(Z(`studio`),j,()=>void Pe()),$.classList.add(`gone`)}catch(e){console.error(e),$.textContent=`カメラ動画を読み込めませんでした。ページを開き直してください。`,$.classList.remove(`gone`)}Ne.disabled=!1}Ne.setAttribute(`aria-pressed`,String(M!==null))};Ne.addEventListener(`click`,()=>void Pe());let Ie=window.matchMedia(`(pointer: coarse)`).matches;Pr(Z(`help`),Z(`help-panel`)),$.textContent=Ie?`スティックで移動・指でなぞって見回す・ダブルタップで近づく`:`W A S D で移動・ドラッグで見回す・ダブルクリックで近づく（くわしくは「操作方法」）`,window.setTimeout(()=>$.classList.add(`gone`),9e3)}try{Br()}catch(e){console.error(e),$.textContent=`3D表示を始められませんでした。ブラウザのWebGL（ハードウェア アクセラレーション）が有効か確かめてください。`}export{Qn as a,ir as i,rr as n,R as o,nr as r,tr as t};