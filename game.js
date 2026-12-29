// Table Skirmish: soldiers fight across real desks rebuilt from the player's own photo and video.
// Units: 1 = about 5 cm. x right, y up, z toward the viewer.
// Files: table/ = wooden table (photo relief), desk/ = office desk (3D from video), soldier/ = the rigged figure.
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

const $=i=>document.getElementById(i), rnd=(a=1,b)=>b===undefined?Math.random()*a:a+Math.random()*(b-a), pick=a=>a[rnd(a.length)|0];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), hyp=Math.hypot;
// Size of the stage. An iPhone app from the Home Screen reports a height without the status bar, so use the real screen there.
// `rot` turns the whole stage a quarter turn, which gives a sideways game even when the phone's rotation is locked.
let SW=innerWidth,SH=innerHeight,rot=false;
function measure(want){let w=innerWidth,h=innerHeight;if(navigator.standalone)h=Math.max(h,w<h?Math.max(screen.width,screen.height):Math.min(screen.width,screen.height));rot=!!want&&w<h;const s=$('stage').style,b=document.body.classList,rh=document.documentElement.style;rh.height=document.body.style.height=h+'px';
  SW=rot?h:w;SH=rot?w:h;s.width=SW+'px';s.height=SH+'px';s.transform=rot?`translateX(${w}px) rotate(90deg)`:'';b.toggle('rot',rot);b.toggle('tall',SH>SW);b.toggle('short',SH<520)}
const ex=e=>rot?e.clientY:e.clientX, ey=e=>rot?innerWidth-e.clientX:e.clientY;
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
if(matchMedia('(pointer:coarse)').matches)document.body.classList.add('touch');

/* ---------- tuning ---------- */
const MODES={
  team:{name:'Team battle',text:'First to 15 or the lead after 75 seconds. Best of three.',time:75,goal:15,wins:2},
  flag:{name:'Capture the flag',text:'Take the red flag back to your own base. First to 3.',time:180,goal:3,wins:1},
  wave:{name:'Survival',text:'Hold out against growing waves. A tank joins every third one.',time:0,goal:0,wins:1},
  tank:{name:'Tank hunt',text:'Destroy the tank in three minutes. Rockets and barrels hurt it most.',time:180,goal:0,wins:1}};
const RESPAWN=3.5, REDS=8;
const LEVEL=[{spread:.17,react:.8,pause:1.5},{spread:.115,react:.45,pause:1.05},{spread:.075,react:.25,pause:.7}], ALLY={spread:.11,react:.42,pause:1};
const TEAM=[{css:'#3d9bff'},{css:'#ff4a3d'}];
const SKINS=[{name:'Blue',xp:0,c:[0x2f5f9e,0x1f4f94]},{name:'Forest',xp:300,c:[0x4f6b35,0x3d5a28]},{name:'Desert',xp:800,c:[0xa58a58,0x8f7340]},{name:'Night ops',xp:1500,c:[0x2b3038,0x1c2026,0x15181c]},{name:'Gold guard',xp:3000,c:[0x2a4a86,0xd9a01e,0x6b5212]}];
let SAVE={xp:0,best:{},skin:0,side:false,map:'desk',mode:'team',level:1};try{const o=JSON.parse(localStorage.getItem('ts-save')||'{}');SAVE={...SAVE,...o,best:{...o.best}}}catch{}
const store=()=>{try{localStorage.setItem('ts-save',JSON.stringify(SAVE))}catch{}};

/* ---------- renderer and lights ---------- */
let R;try{R=new T.WebGLRenderer({canvas:$('view'),antialias:true,powerPreference:'high-performance'})}
catch(e){$('sub').textContent='This browser can’t draw 3D right now. Open the game in Chrome or Safari, and check that hardware acceleration is on.';throw e}
R.shadowMap.enabled=true;R.shadowMap.type=T.PCFShadowMap;R.setClearColor(0x120b07);
const scene=new T.Scene(), cam=new T.PerspectiveCamera(40,1,.5,90);
const hemi=new T.HemisphereLight(0xdfe6ff,0x6a4526,.9);scene.add(hemi);
const sun=new T.DirectionalLight(0xffe2bd,2);sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-12,right:12,top:12,bottom:-12,near:1,far:40});sun.shadow.mapSize.set(2048,2048);sun.shadow.radius=3;sun.shadow.bias=-.0006;sun.shadow.normalBias=.02;scene.add(sun,sun.target);
const flashLight=new T.PointLight(0xff9a40,0,9,1.5);scene.add(flashLight);
const lampLight=new T.SpotLight(0xffd9a0,48,24,1,1,1.7);scene.add(lampLight,lampLight.target);
{const p=new T.PMREMGenerator(R);scene.environment=p.fromScene(new RoomEnvironment(),.04).texture;p.dispose()}
// LIGHTS[0] and [1] belong to the map (lamp, screen); the rest are muzzle flashes and blasts. Map surfaces read them in their shader.
const LIGHTS=[...Array(8)].map(()=>({p:new T.Vector4(0,0,0,1),c:[0,0,0],t:0,l:1})),moodC=LIGHTS.map(()=>new T.Color(0,0,0)),ambient={value:new T.Vector3(.37,.38,.44)};
const lit=(m,photo)=>{m.onBeforeCompile=s=>{s.uniforms.uL={value:LIGHTS.map(l=>l.p)};s.uniforms.uC={value:moodC};s.uniforms.uA=ambient;
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>','#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;');
  const sum='for(int i=0;i<8;i++){vec3 d=vW-uL[i].xyz;float k=max(0.,1.-dot(d,d)/(uL[i].w*uL[i].w));glow+=uC[i]*k*k;}';
  s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vW;uniform vec3 uA;uniform vec4 uL[8];uniform vec3 uC[8];');
  s.fragmentShader=photo?s.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\nvec3 glow=uA;'+sum+'diffuseColor.rgb*=glow;'):s.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\nvec3 glow=vec3(0.);'+sum+'totalEmissiveRadiance+=diffuseColor.rgb*glow;')};return m};

/* ---------- geometry helpers ---------- */
const inside=(q,x,z)=>{let c=false;for(let i=0,j=q.length-1;i<q.length;j=i++){const[a,b]=q[i],[d,e]=q[j];if((b>z)!=(e>z)&&x<(d-a)*(z-b)/(e-b)+a)c=!c}return c};
const segDist=(x,z,a,b)=>{const ex=b[0]-a[0],ez=b[1]-a[1],t=clamp(((x-a[0])*ex+(z-a[1])*ez)/(ex*ex+ez*ez),0,1);return hyp(x-a[0]-ex*t,z-a[1]-ez*t)};
const polyDist=(q,x,z)=>{if(inside(q,x,z))return 0;let m=1e9;for(let i=0;i<q.length;i++)m=Math.min(m,segDist(x,z,q[i],q[(i+1)%q.length]));return m};
const hitPoly=(q,x,z,dx,dz)=>{let m=1e9;for(let i=0;i<q.length;i++){const a=q[i],b=q[(i+1)%q.length],ex=b[0]-a[0],ez=b[1]-a[1],k=dx*ez-dz*ex;if(Math.abs(k)<1e-9)continue;
  const t=((a[0]-x)*ez-(a[1]-z)*ex)/k,u=((a[0]-x)*dz-(a[1]-z)*dx)/k;if(t>0&&u>=0&&u<=1&&t<m)m=t}return m};

/* ---------- soldier model: "Polish soldier" by buh, CC BY 4.0 (see credits in the menu) ---------- */
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),Qn=()=>new T.Quaternion(),AX=V(1,0,0),AY=V(0,1,0),AZ=V(0,0,1);
const bin=(s,A)=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return new A(u.buffer)};
function meshGeo(d){const g=new T.BufferGeometry(),p=bin(d.pos,Int16Array),f=new Float32Array(p.length);for(let i=0;i<p.length;i++)f[i]=p[i]/20000;
  g.setAttribute('position',new T.BufferAttribute(f,3));g.setAttribute('normal',new T.BufferAttribute(bin(d.nor,Int8Array),3,true));g.setAttribute('uv',new T.BufferAttribute(bin(d.uv,Uint16Array),2,true));g.setIndex(new T.BufferAttribute(bin(d.idx,Uint16Array),1));
  if(d.j){g.setAttribute('skinIndex',new T.BufferAttribute(bin(d.j,Uint8Array),4));g.setAttribute('skinWeight',new T.BufferAttribute(bin(d.w,Uint8Array),4,true))}return g}
// bones the game drives; everything else (fingers) keeps its grip
const JOINT={hips:'Bone',pelvis:'Bone.001',thL:'Bone.007',shL:'Bone.008',ftL:'Bone.009',thR:'Bone.010',shR:'Bone.011',ftR:'Bone.012',spine:'Bone.002',chest:'Bone.003',neck:'Bone.004',head:'Bone.005',clL:'Bone.006',upL:'Bone.013',foL:'Bone.014',haL:'Bone.015',clR:'Bone.035',upR:'Bone.036',foR:'Bone.037',haR:'Bone.038'};
const RIG={};
function setupRig(D,tex,nor){
  const M=D.bones.map(b=>new T.Matrix4().fromArray(b.m)),W=[];D.bones.forEach((b,i)=>W[i]=b.p<0?M[i]:W[b.p].clone().multiply(M[i]));
  RIG.D=D;RIG.inv=D.bones.map(b=>new T.Matrix4().fromArray(b.ib));RIG.local=M;RIG.geo=meshGeo(D.body);
  RIG.idx={};RIG.pos={};RIG.q={};RIG.par={};const by={};for(const[k,n]of Object.entries(JOINT)){const i=D.bones.findIndex(b=>b.n===n);RIG.idx[k]=i;by[i]=k;RIG.pos[k]=V().setFromMatrixPosition(W[i]);RIG.q[k]=Qn().setFromRotationMatrix(W[i])}
  for(const k in JOINT)RIG.par[k]=by[D.bones[RIG.idx[k]].p]||null;
  // gun space: origin at the right wrist, +z along the barrel, +y up
  const GR=new T.Matrix4().fromArray(D.gunRest),axes=new T.Matrix4().set(-1,0,0,0, 0,0,1,0, 0,1,0,0, 0,0,0,1);
  const o=RIG.pos.haR.clone().applyMatrix4(GR.clone().invert()).applyMatrix4(axes),C=new T.Matrix4().makeTranslation(-o.x,-o.y,-o.z).multiply(axes),gw=GR.clone().multiply(C.clone().invert()),gi=gw.clone().invert();
  RIG.gun=meshGeo(D.gun).applyMatrix4(C);RIG.gun.computeBoundingBox();RIG.gunLine=RIG.gun.boundingBox;
  for(const h of['haL','haR']){const m=gi.clone().multiply(new T.Matrix4().compose(RIG.pos[h],RIG.q[h],V(1,1,1)));RIG['g'+h]={p:V().setFromMatrixPosition(m),q:Qn().setFromRotationMatrix(m)}}
  RIG.tex=tex;RIG.nor=nor;for(const t of[tex,nor]){t.flipY=false;t.anisotropy=4}tex.colorSpace=T.SRGBColorSpace;
}
function uniform(cloth,helmet,vest){ // recolours cloth, vest and helmet by where they sit in the texture
  const m=new T.MeshStandardMaterial({map:RIG.tex,normalMap:RIG.nor,roughness:.82,metalness:0,envMapIntensity:.35});m.u={a:{value:new T.Color(cloth)},b:{value:new T.Color(helmet)},c:{value:new T.Color(vest||0x000000)},d:{value:vest?.7:0}};
  m.onBeforeCompile=s=>{Object.assign(s.uniforms,{uA:m.u.a,uB:m.u.b,uV:m.u.c,uK:m.u.d});s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform vec3 uA,uB,uV;uniform float uK;').replace('#include <map_fragment>',`#include <map_fragment>
    float L=dot(diffuseColor.rgb,vec3(.3,.6,.1));vec2 A=vMapUv*vec2(1024.,860.);
    if(A.y<344.&&A.x<700.)diffuseColor.rgb=mix(diffuseColor.rgb,uA*L*7.5,.78);else if(A.y<360.&&A.x<700.)diffuseColor.rgb=mix(diffuseColor.rgb,uA*L*7.5,.78);
    else if(A.y>360.&&A.y<618.&&A.x<256.)diffuseColor.rgb=mix(diffuseColor.rgb,uB*L*6.,.85);else if(A.x>700.&&A.y<326.)diffuseColor.rgb=mix(diffuseColor.rgb,uV*L*7.,uK);`)
    .replace('#include <opaque_fragment>','outgoingLight+=vec3(.5,.66,1.)*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.5)*.22;\n#include <opaque_fragment>')};return m}
/* ---------- weapons ---------- */
const box=(a,b,c,r=.008)=>new RoundedBoxGeometry(a,b,c,1,Math.min(r,a/2.1,b/2.1,c/2.1)),cyl=(a,b,h,n=12)=>new T.CylinderGeometry(a,b,h,n),ball=(r,...q)=>new T.SphereGeometry(r,14,10,...q);
function part(geo,color,x=0,y=0,z=0,rx=0,ry=0,rz=0){
  geo=geo.index?geo.toNonIndexed():geo.clone();geo.applyMatrix4(new T.Matrix4().compose(V(x,y,z),Qn().setFromEuler(new T.Euler(rx,ry,rz)),V(1,1,1)));
  const c=new T.Color(color),n=geo.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++)c.toArray(a,i*3);geo.setAttribute('color',new T.BufferAttribute(a,3));return geo}
const solid=new T.MeshStandardMaterial({vertexColors:true,roughness:.55,metalness:.15,envMapIntensity:.4});
const GUNS={
  rifle:{name:'Rifle',dmg:12,rate:.13,mag:24,reload:1.6,range:15,spread:1,speed:1,want:5.5,len:.72},
  shotgun:{name:'Shotgun',dmg:12,rate:.75,mag:6,reload:2,range:6.5,spread:1.6,pellets:7,speed:1.1,want:3,len:.62},
  mg:{name:'Machine gun',dmg:9,rate:.075,mag:70,reload:3.2,range:14,spread:1.5,speed:.85,want:6,len:.8},
  sniper:{name:'Sniper',dmg:78,rate:1.35,mag:5,reload:2.4,range:26,spread:.12,speed:.95,want:10.5,len:1.0},
  rocket:{name:'Rocket',dmg:115,rate:1,mag:1,reload:3.4,range:16,spread:.6,speed:.88,want:7.5,len:.62,launch:true}};
const SQUAD=['rifle','shotgun','mg','sniper','rocket','rifle'];
function buildGuns(mat){
  const b=RIG.gunLine,line=.095,blk=0x15171a,mt=0x3f4449,wood=0x5a3519,ol=0x3c4329,z=Math.PI/2; // line: height of the barrel over the wrist
  const G={};const add=(k,parts,model)=>{const g=()=>{const o=new T.Group();if(model){const m=new T.Mesh(RIG.gun,mat);m.castShadow=true;o.add(m)}if(parts.length){const m=new T.Mesh(G[k].x,solid);m.castShadow=true;o.add(m)}return o};G[k]={x:parts.length?mergeGeometries(parts):null,make:g}};
  add('rifle',[],true);
  add('sniper',[part(cyl(.013,.013,.42),mt,0,line,.8,z),part(cyl(.022,.022,.1),blk,0,line,1.0,z),part(cyl(.027,.027,.26,16),blk,0,line+.095,.16,z),part(cyl(.036,.03,.07,16),blk,0,line+.095,.31,z),part(cyl(.03,.03,.004,16),0x79b8ff,0,line+.095,.347,z),part(cyl(.008,.008,.2,6),mt,.05,line-.1,.62,0,0,.35),part(cyl(.008,.008,.2,6),mt,-.05,line-.1,.62,0,0,-.35)],true);
  add('mg',[part(cyl(.021,.021,.34),mt,0,line,.68,z),part(cyl(.03,.03,.07),blk,0,line,.84,z),part(box(.12,.15,.13,.02),ol,.0,line-.16,.2),part(cyl(.008,.008,.22,6),mt,.06,line-.11,.7,0,0,.4),part(cyl(.008,.008,.22,6),mt,-.06,line-.11,.7,0,0,-.4),...[0,1,2,3,4].map(i=>part(cyl(.006,.006,.05,6),0xc79a3a,-.045+i*.012,line-.07,.2+i*.004,z))],true);
  add('shotgun',[part(box(.05,.075,.26),mt,0,line-.01,.1),part(cyl(.018,.018,.46),blk,0,line+.012,.42,z),part(cyl(.016,.016,.38),mt,0,line-.026,.38,z),part(box(.055,.05,.17,.02),wood,0,line-.028,.36),part(box(.045,.09,.26,.02),wood,0,line-.05,-.17,-.12),part(box(.04,.1,.05,.015),wood,0,line-.08,.01,.3),part(box(.012,.014,.012,.002),0xd9b45a,0,line+.036,.64)]);
  add('rocket',[part(cyl(.055,.055,.86,18),ol,0,line+.05,.14,z),part(cyl(.075,.056,.1,18),0x272c1b,0,line+.05,-.32,z),part(cyl(.062,.062,.05,18),0x272c1b,0,line+.05,.56,z),part(new T.ConeGeometry(.05,.16,14),0xb8321f,0,line+.05,.66,z),part(box(.035,.11,.045),blk,0,line-.05,.03,.2),part(box(.03,.1,.04),blk,0,line-.05,.27),part(box(.03,.07,.12),blk,.07,line+.1,.12),part(box(.05,.045,.03),blk,.07,line+.135,.12)]);
  RIG.guns=G;
}
/* ---------- a posable figure ---------- */
const tq=Qn(),tq2=Qn(),tv=V(),tv2=V(),tv3=V(),ORD=Object.keys(JOINT);
const lerp=(a,b,k)=>a+(b-a)*k,ease=k=>k*k*(3-2*k);
class Figure{
  constructor(mat,gun){
    this.root=new T.Group();this.bones=RIG.D.bones.map((b,i)=>{const o=new T.Bone();RIG.local[i].decompose(o.position,o.quaternion,o.scale);return o});RIG.D.bones.forEach((b,i)=>(b.p<0?this.root:this.bones[b.p]).add(this.bones[i]));
    {const r=this.bones[0];r.position.set(0,0,0);r.quaternion.identity();r.scale.set(1,1,1)}
    this.skin=new T.SkinnedMesh(RIG.geo,mat);this.skin.castShadow=true;this.skin.frustumCulled=false;this.root.add(this.skin);this.skin.bind(new T.Skeleton(this.bones,RIG.inv),new T.Matrix4());
    this.P={};this.Dq={};this.R={};for(const k of ORD){this.P[k]=V();this.Dq[k]=Qn();this.R[k]=Qn()}
    this.hold=new T.Group();this.root.add(this.hold);this.gun=gun?this.arm(gun):null;this.s={};
  }
  arm(k){this.hold.clear();this.kind=k;this.hold.add(RIG.guns[k].make())}
  rot(k,x,y=0,z=0){this.R[k].setFromEuler(E3.set(x,y,z,'YXZ'))}
  // p: run 0..1, phase, crouch 0..1, aim 0..1, kick, reload 0..1 progress or -1, toss 0..1 or -1, dive 0..1, hit, pitch, loose (dead), breathe
  pose(p){
    const s=this,R=s.R,run=p.run*(1-p.crouch),c=p.crouch,dv=p.dive||0,ls=p.loose;
    for(const k of ORD)R[k].identity();
    const bob=Math.abs(Math.cos(p.phase));
    for(const[a,o,side]of[['L',0,1],['R',Math.PI,-1]]){const sn=Math.sin(p.phase+o),kn=Math.max(0,Math.cos(p.phase+o));
      let th=(-sn*.72-.16)*run-.03,sh=(kn*1.25+.18)*run+.04,sp=.05+.05*(1-run);
      const ck=o?[-1.52,1.5]:[-.12,1.62];th=lerp(th,ck[0],c);sh=lerp(sh,ck[1],c);if(dv){th=lerp(th,o?.15:-.25,dv);sh=lerp(sh,o?.35:.9,dv)}if(ls!==undefined){th=Math.sin(ls*2+o)*.6-.25;sh=.7+Math.sin(ls*1.7+o)*.4;sp=.25}
      s.rot('th'+a,th,0,side*sp);s.rot('sh'+a,sh);s.rot('ft'+a,-(th+sh)*.8+(c&&!o?.75*c:0)-(dv?dv*.5:0))}
    const rl=p.reload,ts=p.toss,aim=p.aim*(1-dv);
    const wind=ts>=0?(ts<.45?ease(ts/.45):1-ease((ts-.45)/.55)*1.7):0;
    s.rot('hips',run*.1+c*.06+dv*1.15,0,Math.sin(p.phase)*.04*run);s.rot('spine',run*.09+c*.1+p.breathe*.012-(p.hit||0)*.35,Math.sin(p.phase)*.1*run-.12*aim,(p.hit||0)*.2);
    s.rot('chest',.02+(p.kick||0)*-.05-wind*.12,-.44*aim-wind*.55+Math.sin(p.phase)*.06*run,0);
    s.rot('neck',-.02-dv*.4,.24*aim+wind*.3);s.rot('head',-.05-run*.06-dv*.4+(rl>=0?.22*Math.sin(rl*Math.PI):0),.26*aim+wind*.25,aim*-.1);
    if(ls!==undefined){s.rot('neck',.3);s.rot('head',.3,.4)}
    // forward pass, all in the figure's own space
    const drop=c*.42+run*.05-bob*.05*run+dv*.38;
    for(const k of ORD){const pk=RIG.par[k];if(!pk){s.Dq[k].copy(R[k]);s.P[k].copy(RIG.pos[k]);s.P[k].y-=drop;continue}
      s.Dq[k].copy(s.Dq[pk]).multiply(R[k]);s.P[k].copy(RIG.pos[k]).sub(RIG.pos[pk]).applyQuaternion(s.Dq[pk]).add(s.P[pk])}
    // the gun hangs from the chest: low ready, shouldered, or tilted for a reload
    const Cq=s.Dq.chest,big=s.kind==='rocket';const rlk=rl>=0?Math.min(1,Math.sin(rl*Math.PI)*2.2):0;
    tv.set(lerp(-.15,-.115,aim),lerp(1.25,big?1.45:1.385,aim)-rlk*.07,lerp(.17,big?.15:.215,aim)-(p.kick||0)*.045);let gx=lerp(.4,.0,aim)+rlk*-.35,gy=lerp(.75,.3,aim),gz=rlk*-.55+lerp(.25,0,aim);
    if(dv){gx=lerp(gx,-.5,dv)}
    if(wind){tv.y-=.12*Math.abs(wind);gx+=.5*Math.min(1,Math.abs(wind))}
    tv.sub(RIG.pos.chest).applyQuaternion(Cq).add(s.P.chest);
    tq.copy(aim>.5?s.Dq.hips:Cq).multiply(tq2.setFromEuler(E3.set(gx+(p.pitch||0)*aim,aim>.5?0:gy,gz,'YXZ')));if(aim>0&&aim<1){tq2.copy(Cq).multiply(new T.Quaternion().setFromEuler(E3.set(gx,gy,gz,'YXZ')));tq.slerp(tq2,1-aim)}
    if(dv>.01&&aim<.5)tq.copy(Cq).multiply(tq2.setFromEuler(E3.set(gx,gy,gz,'YXZ')));
    s.hold.position.copy(tv);s.hold.quaternion.copy(tq);
    // hands
    const hand=(a,off,far)=>{const g=RIG['gha'+a];tv2.copy(g.p);if(off)tv2.add(off);tv2.applyQuaternion(s.hold.quaternion).add(s.hold.position);return tv2};
    let rT=hand('R');RIG._q=Qn().copy(s.hold.quaternion).multiply(RIG.ghaR.q);
    if(wind){ // throwing arm
      const k=ts<.45?ease(ts/.45):1-ease((ts-.45)/.3);const up=tv3.set(lerp(-.05,-.34,Math.max(0,k)),lerp(1.35,1.78,Math.max(0,k)),ts<.45?lerp(.3,-.25,k):lerp(.62,-.25,Math.max(0,k))).sub(RIG.pos.chest).applyQuaternion(Cq).add(s.P.chest);rT=tv2.copy(up)}
    s.ik('R',rT,RIG._q,V(-.75,-.75,-.25));
    const lo=big?V(0,.0,-.06):s.kind==='shotgun'?V(0,.0,-.03):V(0,0,-.09);let lT=hand('L',lo),lq=Qn().copy(s.hold.quaternion).multiply(RIG.ghaL.q);
    if(rl>=0){const k=Math.min(1,Math.max(0,Math.sin(Math.min(1,rl*1.15)*Math.PI*2-Math.PI/2)*.5+.5));const pouch=tv3.set(.12,1.1,.2).sub(RIG.pos.chest).applyQuaternion(Cq).add(s.P.chest);lT=tv2.lerp(pouch,k)}
    if(ls!==undefined){s.ik('R',tv2.set(-.55+Math.sin(ls*2)*.1,1.55,.15).sub(RIG.pos.chest).applyQuaternion(Cq).add(s.P.chest),RIG._q,V(-1,0,-.3));lT=tv2.set(.55,1.45+Math.cos(ls*2)*.15,.1).sub(RIG.pos.chest).applyQuaternion(Cq).add(s.P.chest)}
    s.ik('L',lT,lq,V(.7,-.8,-.1));
    for(const k of ORD){const b=s.bones[RIG.idx[k]],pk=RIG.par[k];if(!pk){b.position.copy(s.P[k]);b.quaternion.copy(s.Dq[k]).multiply(RIG.q[k]);continue}
      tq2.copy(s.Dq[pk]).multiply(RIG.q[pk]).invert();b.quaternion.copy(tq2).multiply(tq.copy(s.Dq[k]).multiply(RIG.q[k]))}
  }
  ik(a,target,hq,pole){ // two-bone arm; pole says where the elbow points, in body space
    const s=this,U='up'+a,Fk='fo'+a,Hk='ha'+a,S=s.P[U],l1=RIG.pos[Fk].distanceTo(RIG.pos[U]),l2=RIG.pos[Hk].distanceTo(RIG.pos[Fk]),d=V().copy(target).sub(S);let L=Math.min(d.length(),(l1+l2)*.985);d.normalize();
    const pd=pole.applyQuaternion(s.Dq.chest);pd.addScaledVector(d,-pd.dot(d)).normalize();const x=(L*L+l1*l1-l2*l2)/(2*L),y=Math.sqrt(Math.max(0,l1*l1-x*x)),E=V().copy(S).addScaledVector(d,x).addScaledVector(pd,y),H=V().copy(S).addScaledVector(d,L);
    const sw=(from,to)=>Qn().setFromUnitVectors(V().copy(from).normalize(),V().copy(to).normalize());
    s.Dq[U].copy(s.Dq.chest);const r1=V().copy(RIG.pos[Fk]).sub(RIG.pos[U]).applyQuaternion(s.Dq.chest);s.Dq[U].premultiply(sw(r1,V().copy(E).sub(S)));
    const r2=V().copy(RIG.pos[Hk]).sub(RIG.pos[Fk]).applyQuaternion(s.Dq[U]);s.Dq[Fk].copy(s.Dq[U]).premultiply(sw(r2,V().copy(H).sub(E)));s.P[Fk].copy(E);s.P[Hk].copy(H);s.Dq[Hk].copy(hq).multiply(Qn().copy(RIG.q[Hk]).invert());
  }
}
const E3=new T.Euler();

/* ---------- effects ---------- */
// one draw call per cloud: camera-facing puffs, stretched along their speed when `k` is set
function puffTex(soft){ // lumpy smoke drawn from overlapping blobs
  const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
  const blob=(a,b,r,o)=>{const g=x.createRadialGradient(a,b,0,a,b,r);g.addColorStop(0,`rgba(255,255,255,${o})`);g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,128,128)};
  if(soft)blob(64,64,62,1);else for(let i=0;i<34;i++){const a=rnd(6.28),d=rnd(30);blob(64+Math.cos(a)*d,64+Math.sin(a)*d,rnd(12,30),.26)}
  return new T.CanvasTexture(c)}
class Cloud{
  constructor(n,tex,add,order,pull=0){this.n=n;this.p=[];const g=new T.InstancedBufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0],3));g.setIndex([0,1,2,0,2,3]);
    const at=(k,s)=>{const a=new T.InstancedBufferAttribute(new Float32Array(n*s),s);a.setUsage(T.DynamicDrawUsage);g.setAttribute(k,a);return a};this.A=at('iA',4);this.B=at('iB',4);this.V=at('iV',4);
    const m=new T.ShaderMaterial({uniforms:{t:{value:tex},pull:{value:pull}},transparent:true,depthWrite:false,blending:add?T.AdditiveBlending:T.NormalBlending,
      vertexShader:`uniform float pull;attribute vec4 iA,iB,iV;varying vec4 c;varying vec2 u;void main(){c=iB;u=position.xy+.5;vec3 m=(viewMatrix*vec4(iA.xyz,1.)).xyz;vec2 d=(viewMatrix*vec4(iV.xyz,0.)).xy;float l=length(d);
        if(l>.001){d/=l;m.xy+=d*position.y*(iA.w+l)+vec2(d.y,-d.x)*position.x*iA.w;}else{float s=sin(iV.w),k=cos(iV.w);m.xy+=mat2(k,s,-s,k)*position.xy*iA.w;}gl_Position=projectionMatrix*vec4(m,1.);
        vec4 q=projectionMatrix*vec4(m.xy,m.z+min(iA.w*.5,1.1)*pull,1.);gl_Position.z=q.z/q.w*gl_Position.w;}`,
      fragmentShader:`uniform sampler2D t;varying vec4 c;varying vec2 u;void main(){float a=texture2D(t,u).a*c.a;if(a<.004)discard;gl_FragColor=vec4(c.rgb,a);}`});
    this.m=new T.Mesh(g,m);this.m.frustumCulled=false;this.m.renderOrder=order;scene.add(this.m)}
  // o: x,y,z, vx,vy,vz, s0,s1 sizes, l life, a alpha, c list of colours over life, g gravity, d drag, k stretch
  add(o){if(this.p.length>=this.n)this.p.shift();o.t=0;o.r=rnd(6.28);o.w=rnd(-.8,.8);this.p.push(o)}
  step(dt){let j=0;const{A,B,V}=this;for(let i=0;i<this.p.length;i++){const o=this.p[i];o.t+=dt;const k=o.t/o.l;if(k>=1)continue;this.p[j]=o;if(o.t>0){
      const f=Math.exp(-(o.d||0)*dt);o.vx*=f;o.vz*=f;o.vy=o.vy*f-(o.g||0)*dt;o.x+=o.vx*dt;o.y+=o.vy*dt;o.z+=o.vz*dt;if(o.y<.03&&o.g){o.y=.03;o.vy*=-.35}}
      const e=1-(1-k)**2.2,q=k*(o.c.length-1),n=Math.min(o.c.length-2,q|0),h=q-n,a=o.c[n],b=o.c[n+1];
      A.setXYZW(j,o.x,o.y,o.z,o.s0+(o.s1-o.s0)*e);B.setXYZW(j,a[0]+(b[0]-a[0])*h,a[1]+(b[1]-a[1])*h,a[2]+(b[2]-a[2])*h,o.t<0?0:o.a*Math.min(1,k*10)*(1-k)**(o.p||1));
      o.k?V.setXYZW(j,o.vx*o.k,o.vy*o.k,o.vz*o.k,0):V.setXYZW(j,0,0,0,o.r+o.w*o.t);j++}
    this.p.length=j;this.m.geometry.instanceCount=j;A.needsUpdate=B.needsUpdate=V.needsUpdate=true}
}
const smoke=new Cloud(260,puffTex(),false,3,.7),fire=new Cloud(260,puffTex(),true,4,1),spark=new Cloud(320,puffTex(true),true,5);
const FIRE=[[1,.95,.75],[1,.68,.22],[.95,.32,.06],[.35,.08,.02]],HOT=[[1,1,.92],[1,.8,.4]],DUST=[[.72,.6,.46],[.6,.5,.4]],SOOT=[[.34,.2,.12],[.13,.11,.1],[.2,.18,.17]];
const dust=(x,y,z,s,l)=>smoke.add({x,y,z,vx:rnd(-.5,.5),vy:rnd(.2,.8),vz:rnd(-.5,.5),s0:s*.5,s1:s*1.9,l:l*rnd(.7,1.3),a:.5,c:DUST,d:2});
const sparks=(x,y,z,n,v,up=1)=>{for(let i=0;i<n;i++){const a=rnd(6.28),q=rnd(.3,1)*v;spark.add({x,y,z,vx:Math.cos(a)*q,vy:rnd(.3,1.2)*v*up,vz:Math.sin(a)*q,s0:.07,s1:.03,l:rnd(.25,.8),a:1,c:[[1,.95,.7],[1,.6,.15],[.9,.2,.02]],g:11,k:.05})}};
function muzzle(x,y,z,dx,dz,kind='rifle'){const b=kind==='sniper'||kind==='shotgun'||kind==='rocket'?1.7:1;fire.add({x:x+dx*.12,y,z:z+dz*.12,vx:0,vy:0,vz:0,s0:.5*b,s1:.7*b,l:.06,a:1,c:HOT});spark.add({x,y,z,vx:dx*9*b,vy:0,vz:dz*9*b,s0:.13,s1:.1,l:.05,a:1,c:HOT,k:.07});
  if(rnd()<.35)smoke.add({x,y,z,vx:dx*.8,vy:.3,vz:dz*.8,s0:.1,s1:.5,l:.6,a:.28,c:[[.8,.8,.8],[.7,.7,.7]],d:2});light(x,y,z,2.1*b,[1.5,.85,.35],.07);if(kind!=='rocket')chunk(x-dx*.45,y,z-dz*.45,dz*rnd(.8,1.6),rnd(1.5,2.4),-dx*rnd(.8,1.6),.022,2)}
function impact(x,y,z,hard){dust(x,y,z,.26,.5);if(hard)sparks(x,y,z,3,2.2);else dust(x,y,z,.2,.4)}
// moving lights, shared with the photo's own shader
function light(x,y,z,r,c,l){const s=LIGHTS.slice(2).reduce((a,b)=>a.t<b.t?a:b);Object.assign(s,{t:l,l,c});s.p.set(x,y,z,r)}
// solid bits: wood splinters, metal, brass cases
const CH=140,chunks=new T.InstancedMesh(new T.BoxGeometry(1,.6,1.5),new T.MeshStandardMaterial({roughness:.6,metalness:.2}),CH),bits=[];chunks.castShadow=true;chunks.frustumCulled=false;scene.add(chunks);
const tint=[0x4a2a12,0x141210,0xd9a441,0x6e150c].map(c=>new T.Color(c)),o3=new T.Object3D();for(let i=0;i<CH;i++)chunks.setColorAt(i,tint[0]);
function chunk(x,y,z,vx,vy,vz,s,c){const b={x,y,z,vx,vy,vz,s,rx:rnd(6),ry:rnd(6),w:rnd(-16,16),t:c===2?1.3:rnd(2,3.6)};if(bits.length<CH)bits.push(b);else{bits.shift();bits.push(b)}b.c=c}
const tracers=[],tGeo=new T.BoxGeometry(.03,.03,1).translate(0,0,.5),tMat=[0xcfe8ff,0xffd9a0].map(c=>new T.MeshBasicMaterial({color:c,transparent:true,opacity:.9,blending:T.AdditiveBlending,depthWrite:false}));
function tracer(ax,ay,az,bx,by,bz,team,fat){const m=new T.Mesh(tGeo,tMat[team]),d=V(bx-ax,by-ay,bz-az),l=d.length()||.1;d.divideScalar(l);m.position.set(ax,ay,az);m.quaternion.setFromUnitVectors(AZ,d);m.scale.set(fat?1.8:1,fat?1.8:1,Math.min(fat?4:1.9,l));scene.add(m);tracers.push({m,t:0,l,d,a:V(ax,ay,az),v:fat?95:62})}
const scorchTex=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');x.translate(64,64);const g=x.createRadialGradient(0,0,0,0,0,40);g.addColorStop(0,'#080403ee');g.addColorStop(.6,'#0a0503aa');g.addColorStop(1,'#0a050300');x.fillStyle=g;x.fillRect(-64,-64,128,128);x.strokeStyle='#0a050355';for(let i=0;i<46;i++){const a=rnd(6.28),r=rnd(34,62);x.lineWidth=rnd(1,4);x.beginPath();x.moveTo(Math.cos(a)*18,Math.sin(a)*18);x.lineTo(Math.cos(a)*r,Math.sin(a)*r);x.stroke()}return new T.CanvasTexture(c)})();
const scorches=[],flat=s=>new T.PlaneGeometry(s,s).rotateX(-Math.PI/2),scGeo=flat(1),waves=[],wvGeo=new T.RingGeometry(.93,1,64).rotateX(-Math.PI/2);
function scorch(x,z,s){const m=new T.Mesh(scGeo,new T.MeshBasicMaterial({map:scorchTex,transparent:true,depthWrite:false,opacity:.85}));m.position.set(x,ground(x,z)+.013,z);m.rotation.y=rnd(6);m.scale.setScalar(s);m.renderOrder=-1;scene.add(m);scorches.push(m);if(scorches.length>16){const o=scorches.shift();scene.remove(o);o.material.dispose()}}
// the big one. team: whose explosive it is (their side is safe); null hurts everyone
function explode(x,z,{by=null,team=null,r=2,dmg=120,size=1}={}){
  const q=size,g0=ground(x,z),y=.35+g0;light(x,1,z,6.5*q,[6,2.9,1],.55);flashLight.position.set(x,1.3,z);flashLight.intensity=110*q;
  fire.add({x,y:y+.2,z,vx:0,vy:0,vz:0,s0:2.2*q,s1:4.2*q,l:.13,a:1,c:HOT});
  for(let i=0;i<18*q;i++){const a=rnd(6.28),v=rnd(.5,3.6)*q;fire.add({x,y,z,vx:Math.cos(a)*v,vy:rnd(.6,4.2)*q,vz:Math.sin(a)*v,s0:rnd(.5,.9)*q,s1:rnd(1.3,2.1)*q,l:rnd(.35,.8),a:.85,c:FIRE,d:3.4})}
  for(let i=0;i<13*q;i++){const a=rnd(6.28),v=rnd(.3,1.7)*q;smoke.add({x:x+Math.cos(a)*.2,y:g0+rnd(.3,.9),z:z+Math.sin(a)*.2,vx:Math.cos(a)*v,vy:rnd(.7,2.5)*q,vz:Math.sin(a)*v,s0:.6*q,s1:rnd(1.6,2.7)*q,l:rnd(1.2,2.7),a:.62,c:SOOT,d:1.5,p:1.3})}
  for(let i=0;i<14;i++){const a=i/14*6.28+rnd(.3),v=rnd(4,5.6)*q;smoke.add({x,y:g0+.12,z,vx:Math.cos(a)*v,vy:.15,vz:Math.sin(a)*v,s0:.3,s1:1.3*q,l:rnd(.5,.9),a:.42,c:DUST,d:4})}
  sparks(x,y,z,26*q|0,6*q);for(let i=0;i<9*q;i++){const a=rnd(6.28),v=rnd(1,4.5);chunk(x,y,z,Math.cos(a)*v,rnd(3,7.5),Math.sin(a)*v,rnd(.04,.12),rnd()<.65?0:1)}
  const w=new T.Mesh(wvGeo,new T.MeshBasicMaterial({color:0xffd9a8,transparent:true,blending:T.AdditiveBlending,depthWrite:false}));w.position.set(x,g0+.05,z);scene.add(w);waves.push({w,t:0,s:3.6*q});
  scorch(x,z,rnd(2.2,2.9)*q);S.shake=calm?0:Math.max(S.shake,.26*q);S.last={x,z};snd('boom',{x,z,q});
  let n=0;for(const v of bodies())if(v.alive&&v.team!==team){const d=Math.max(0,hyp(v.x-x,v.z-z)-(v.tank?.7:0));if(d<r){v.hurt(dmg*(1-d/(r*1.25)),by,{x,z});if(!v.alive)n++}}
  for(const b of barrels)if(b.live&&hyp(b.x-x,b.z-z)<r)b.fuse=b.fuse||rnd(.1,.28),b.by=by; // chain reaction
  if(n>1&&S.mode==='play'){S.slow=.55;if(by&&by.team===0)say(n===2?'Double hit':'Direct hit, '+n+' down')}
}
/* fuel barrels: two hits and they go up */
const barGeo=mergeGeometries([part(cyl(.19,.19,.56,22),0x861a10,0,.29),...[.03,.2,.38,.55].map(y=>part(cyl(.2,.2,.03,22),0x7d1811,0,y)),part(cyl(.193,.193,.1,22),0xf0b429,0,.29),part(cyl(.17,.17,.01,22),0x4a100b,0,.572),part(cyl(.035,.035,.03,10),0x2a2d30,.09,.585)]);
class Barrel{constructor(x,z){const i=snap(x,z);this.x=cx(i);this.z=cz(i);this.m=new T.Mesh(barGeo,solid);this.m.castShadow=true;this.r=.2;this.m.position.set(this.x,ground(this.x,this.z),this.z);this.m.rotation.y=rnd(6);scene.add(this.m);this.reset()}
  reset(){this.live=true;this.hp=2;this.fuse=0;this.by=null;this.m.visible=true}
  hit(u){this.by=u;sparks(this.x,.5,this.z,5,2.5);if(--this.hp<=0&&!this.fuse)this.fuse=.12}
  step(dt){if(!this.live||!this.fuse)return;if(rnd()<.5)fire.add({x:this.x,y:.6,z:this.z,vx:0,vy:1.5,vz:0,s0:.3,s1:.6,l:.25,a:.8,c:FIRE});if((this.fuse-=dt)<=0){this.live=false;this.m.visible=false;for(let i=0;i<8;i++)chunk(this.x,.4,this.z,rnd(-4,4),rnd(4,9),rnd(-4,4),rnd(.07,.15),3);explode(this.x,this.z,{by:this.by,r:2.5,dmg:150,size:1.3})}}}
const nades=[],nGeo=mergeGeometries([part(ball(.075),0x3c4a2a),part(cyl(.03,.03,.05,10),0x6b6f73,0,.08),part(box(.02,.09,.03),0x6b6f73,.04,.06,0,0,0,-.4)]);
class Nade{
  constructor(u,x,z){Object.assign(this,{u,team:u.team,x,z,ax:u.x,az:u.z,t:-.3,warn:false});this.m=new T.Mesh(nGeo,solid);this.m.castShadow=true;this.m.visible=false;scene.add(this.m);snd('throw',u)}
  left(){return 1.15-this.t}
  step(dt){this.t+=dt;if(this.t<0){this.ax=this.u.x;this.az=this.u.z;return true}this.warn=this.t>.45;const k=Math.min(1,this.t/.75),g=ground(this.x,this.z);this.m.visible=true;this.m.position.set(this.ax+(this.x-this.ax)*k,1.3*(1-k)+g+.08+k*(1-k)*8,this.az+(this.z-this.az)*k);this.m.rotation.x+=dt*(k<1?14:0);
    if(k<1)smoke.add({x:this.m.position.x,y:this.m.position.y,z:this.m.position.z,vx:0,vy:0,vz:0,s0:.08,s1:.28,l:.4,a:.3,c:DUST});
    if(this.t<1.15)return true;scene.remove(this.m);explode(this.x,this.z,{by:this.u,team:this.team});return false}
  drop(){scene.remove(this.m)}
}
// a blast that is already on its way (tank shells, the tank breaking up)
class Boom{constructor(x,z,wait,team=null){Object.assign(this,{x,z,wait,team,t:0,warn:team!==null})}left(){return this.wait-this.t}step(dt){if((this.t+=dt)<this.wait)return true;explode(this.x,this.z,{by:tanks[0]||null,team:this.team,r:1.8,dmg:this.team===null?60:85,size:this.team===null?1.35:1});return false}drop(){}}
// a rocket from the launcher
class Shell{
  constructor(u,x,y,z,a){Object.assign(this,{u,team:u.team,x,y,z,dx:Math.sin(a),dz:Math.cos(a),t:0,go:0});this.m=new T.Mesh(rktGeo,solid);this.m.scale.setScalar(.75);this.m.rotation.set(-Math.PI/2,0,-a,'YXZ');this.m.quaternion.setFromUnitVectors(V(0,-1,0),V(this.dx,0,this.dz));scene.add(this.m)}
  left(){return 9}
  step(dt){const n=3;for(let i=0;i<n;i++){const s=13*dt/n;this.x+=this.dx*s;this.z+=this.dz*s;this.go+=s;this.y+=(ground(this.x,this.z)+.75-this.y)*Math.min(1,dt*3/n);
      const hit=this.go>this.u.gun.range||bodies().some(v=>v.alive&&v.team!==this.team&&hyp(v.x-this.x,v.z-this.z)<v.r+.12)||barrels.some(b=>b.live&&hyp(b.x-this.x,b.z-this.z)<.3)||props.some(p=>p.tall&&inside(p.poly,this.x,this.z));
      if(hit){scene.remove(this.m);explode(this.x,this.z,{by:this.u,team:this.team,r:1.75,dmg:this.u.gun.dmg,size:1.05});return false}}
    this.m.position.set(this.x,this.y,this.z);fire.add({x:this.x-this.dx*.3,y:this.y,z:this.z-this.dz*.3,vx:-this.dx*2,vy:0,vz:-this.dz*2,s0:.35,s1:.15,l:.12,a:1,c:FIRE});smoke.add({x:this.x-this.dx*.4,y:this.y,z:this.z-this.dz*.4,vx:0,vy:.3,vz:0,s0:.16,s1:.75,l:.9,a:.45,c:[[.85,.82,.78],[.6,.58,.56]]});return true}
  drop(){scene.remove(this.m)}
}
/* airstrike: rockets come down along a line */
const rktGeo=mergeGeometries([part(cyl(.07,.07,.42,12),0x5d6652,0,.1),part(new T.ConeGeometry(.07,.16,12),0xc23a22,0,-.19,0,Math.PI),...[0,1,2,3].map(i=>part(box(.012,.13,.12,.003),0x33382c,Math.cos(i*1.57)*.08,.27,Math.sin(i*1.57)*.08,0,-i*1.57+1.57))]);
class Rocket{
  constructor(u,x,z,wait){Object.assign(this,{u,team:0,x,z,t:-wait,warn:true});this.m=new T.Mesh(rktGeo,solid);this.m.castShadow=true;this.m.visible=false;this.m.rotation.set(-.35,0,-.3);scene.add(this.m)}
  left(){return .55-this.t}
  drop(){scene.remove(this.m)}
  step(dt){const was=this.t;this.t+=dt;if(this.t<0)return true;if(was<0)snd('whistle',this);const k=1-this.t/.55;this.m.visible=true;this.m.position.set(this.x+k*3.4,.2+k*10,this.z-k*3.8);const p=this.m.position;
    fire.add({x:p.x+.1,y:p.y+.4,z:p.z-.12,vx:0,vy:1,vz:0,s0:.35,s1:.2,l:.14,a:1,c:FIRE});smoke.add({x:p.x+.12,y:p.y+.5,z:p.z-.15,vx:rnd(-.2,.2),vy:.2,vz:0,s0:.2,s1:.9,l:1.1,a:.5,c:[[.85,.8,.75],[.55,.53,.52]]});
    if(k>0)return true;scene.remove(this.m);explode(this.x,this.z,{by:this.u,team:0,r:1.9,dmg:130,size:1.1});return false}
}
function strike(){
  if(S.mode!=='play'||S.charge<1)return;let p=mouse.on?onTable(mouse.x,mouse.y):null;if(!p){let b=-1;for(const u of foes(S.me)){const n=foes(S.me).filter(v=>hyp(v.x-u.x,v.z-u.z)<2.6).length;if(n>b){b=n;p=u}}}if(!p)p={x:map.flags[1][0],z:map.flags[1][1]};
  S.charge=0;say('Airstrike inbound');snd('radio');for(let i=0;i<7;i++)nades.push(new Rocket(S.me,clamp(p.x+(i-3)*.95+rnd(-.4,.4),map.area[0]+.4,map.area[1]-.4),clamp(p.z+rnd(-1.1,1.1),map.area[2]+.4,map.area[3]-.4),.55+i*.17));
}
function stepFx(dt){
  smoke.step(dt);fire.step(dt);spark.step(dt);for(const b of barrels)b.step(dt);for(let i=nades.length;i--;)if(!nades[i].step(dt))nades.splice(i,1);
  for(let i=0;i<LIGHTS.length;i++){const l=LIGHTS[i];if(i>1){l.t=Math.max(0,l.t-dt);const k=l.t/l.l;moodC[i].setRGB(l.c[0]*k*k,l.c[1]*k*k,l.c[2]*k*k)}}
  let j=0;for(const b of bits){if((b.t-=dt)<=0)continue;bits[j]=b;b.vy-=13*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;const gy=b.y<.7?ground(b.x,b.z)+b.s*.4:0;if(b.y<gy){b.y=gy;b.vy=b.vy<-1?-b.vy*.35:0;b.vx*=.55;b.vz*=.55;b.w*=.4}b.rx+=b.w*dt;b.ry+=b.w*.6*dt;
    o3.position.set(b.x,b.y,b.z);o3.rotation.set(b.rx,b.ry,0);o3.scale.setScalar(b.s*Math.min(1,b.t*3));o3.updateMatrix();chunks.setMatrixAt(j,o3.matrix);chunks.setColorAt(j,tint[b.c]);j++}
  bits.length=j;chunks.count=j;chunks.instanceMatrix.needsUpdate=true;chunks.instanceColor.needsUpdate=true;
  for(let i=waves.length;i--;){const w=waves[i],k=(w.t+=dt)/.4;if(k>=1){scene.remove(w.w);w.w.material.dispose();waves.splice(i,1);continue}w.w.scale.setScalar(.3+w.s*(1-(1-k)**2));w.w.material.opacity=.4*(1-k)**2}
  for(let i=tracers.length;i--;){const t=tracers[i];t.t+=t.v*dt;if(t.t+t.m.scale.z>=t.l&&t.t>0){scene.remove(t.m);tracers.splice(i,1);continue}t.m.position.copy(t.a).addScaledVector(t.d,t.t)}
  flashLight.intensity*=Math.exp(-dt*8);
}

function clearFx(){for(const n of nades.splice(0))n.drop();for(const m of scorches.splice(0)){scene.remove(m);m.material.dispose()}for(const c of[smoke,fire,spark])c.p.length=0;bits.length=0;for(const t of tracers.splice(0))scene.remove(t.m);for(const w of waves.splice(0))scene.remove(w.w)}

/* ---------- maps ---------- */
const TL=new T.TextureLoader(),tex=async u=>{const t=await TL.loadAsync(u);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t},json=u=>fetch(u).then(r=>{if(!r.ok)throw Error(u);return r.json()});
const oval=(x,z,a,L,B,n=16)=>[...Array(n)].map((_,i)=>{const t=i/n*6.2832,u=Math.cos(t)*B,v=Math.sin(t)*L;return[x+u*Math.cos(a)-v*Math.sin(a),z+u*Math.sin(a)+v*Math.cos(a)]});
const BUILD={
  // the wooden table: one photo, given depth, seen from close to where it was taken
  async table(g){
    const[M,a,b]=await Promise.all([json('map.json'),tex('table.jpg'),tex('props.webp')]),{W,H,f:F,tilt,camH}=M,CT=Math.cos(tilt),ST=Math.sin(tilt),Z0=-19.43;
    const ray=(px,py)=>{const x=(px-W/2)/F,y=-(py-H/2)/F;return[x,y*CT-ST,-(y*ST+CT)]},toPhoto=(x,y,z)=>{y-=camH;const d=-y*ST-z*CT;return[W/2+F*x/d,H/2-F*(y*CT-z*ST)/d]};
    const sheet=(x0,y0,nx,ny,step,depth,mat)=>{const p=[],uv=[],ix=[];for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const px=x0+i*step,py=y0+j*step,r=ray(px,py),d=depth(i,j,r);p.push(r[0]*d,camH+r[1]*d,r[2]*d);uv.push(px/W,1-py/H);if(i&&j){const a=j*nx+i;ix.push(a,a-nx,a-1,a-1,a-nx,a-nx-1)}}
      const q=new T.BufferGeometry();q.setAttribute('position',new T.Float32BufferAttribute(p,3));q.setAttribute('uv',new T.Float32BufferAttribute(uv,2));q.setIndex(ix);const m=new T.Mesh(q,mat);m.frustumCulled=false;g.add(m);return m};
    sheet(0,0,W/16+1,H/16+1,16,(i,j,r)=>Math.min(Z0/r[2],r[0]<-.01?-10/r[0]:1e9),lit(new T.MeshBasicMaterial({map:a,side:T.DoubleSide,depthWrite:false}),1)).renderOrder=-3;
    const q=new T.PlaneGeometry(20.06,16,80,64).rotateX(-Math.PI/2).translate(0,0,Z0+8),p=q.attributes.position,u=q.attributes.uv;for(let i=0;i<p.count;i++){const[x,y]=toPhoto(p.getX(i),0,p.getZ(i));u.setXY(i,x/W,1-y/H)}
    const m=new T.Mesh(q,lit(new T.MeshBasicMaterial({map:a,depthWrite:false}),1));m.renderOrder=-2;m.frustumCulled=false;g.add(m);
    const pm=lit(new T.MeshBasicMaterial({map:b,side:T.DoubleSide,alphaTest:.35,alphaToCoverage:true}),1);for(const o of M.relief)sheet(o.x,o.y,o.nx,o.ny,M.step,(i,j)=>o.d[j*o.nx+i],pm);
    const c=new T.Mesh(new T.PlaneGeometry(20,16).rotateX(-Math.PI/2),new T.ShadowMaterial({opacity:.55,color:0x0c0400,depthWrite:false}));c.position.set(0,.01,-12);c.receiveShadow=true;c.renderOrder=-1;g.add(c);
    const pr=ray(W/2,H/2),pk=-camH/pr[1];
    return{photo:{W,H,F,camH,toPhoto,pivot:new T.Vector3(0,0,pr[2]*pk)},fov:2*Math.atan(H/2/F)*180/Math.PI,center:[0,-12],plats:[],props:M.props.map(o=>({poly:o.poly,h:o.h})),area:[-10,10,-19.3,-5],
      stand:(x,z)=>{if(Math.abs(x)>9.55||z<-19||z>-5.4)return false;const[p,q]=toPhoto(x,0,z);return p>75&&p<W-75&&q<H-70},
      spawn:[(x,z)=>z>-7.4,(x,z)=>z<-16.8&&x>-2.6&&x<4.4],flags:[[-.6,-6],[2.4,-16.6]],face:[Math.PI,0],
      barrels:[[-2.6,-11.6],[2.6,-12.8],[-6.4,-9.2],[2,-8.4],[7.6,-14.2],[-.6,-16.2]],bags:[[-3.6,-13.3,.3],[3,-10.6,-.25],[-6,-6.9,.2],[5.6,-15.4,.5],[-.4,-9.2,1.4]],
      sun:[9,15,4],ambient:[.37,.38,.44],lamp:[3.35,6.9,-8.6,2.2,-10.8],glow:[[2.6,0,-10.4,9.5,.62,.5,.34],[3.35,6.9,-8.6,2.6,1.6,1.35,1]]}},
  // the office desk: real 3D, rebuilt from a walk-around video
  async desk(g){
    const[D,a,b]=await Promise.all([json('desk/desk.json'),tex('desk/desk.jpg'),tex('desk/objects.jpg')]),[X0,X1,Z0,Z1]=D.desk;
    const top=new T.Mesh(new T.PlaneGeometry(X1-X0,Z1-Z0).rotateX(-Math.PI/2).translate((X0+X1)/2,0,(Z0+Z1)/2),lit(new T.MeshStandardMaterial({map:a,color:0xb9b4b0,roughness:.95,envMapIntensity:.06})));top.receiveShadow=true;g.add(top);
    const slab=new T.Mesh(new T.BoxGeometry(X1-X0,.5,Z1-Z0),new T.MeshStandardMaterial({color:0x7a4a20,roughness:.7,envMapIntensity:.2}));slab.position.set((X0+X1)/2,-.255,(Z0+Z1)/2);g.add(slab);
    const floor=new T.Mesh(new T.CircleGeometry(42,48).rotateX(-Math.PI/2),new T.ShaderMaterial({vertexShader:'varying vec2 u;void main(){u=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 u;void main(){float r=length(u)*2.;gl_FragColor=vec4(mix(vec3(.17,.13,.11),vec3(.055,.04,.035),smoothstep(0.,.8,r)),1.);}'}));floor.position.y=-15;g.add(floor);
    const om=lit(new T.MeshStandardMaterial({map:b,color:0xc4c0bd,roughness:.85,envMapIntensity:.1})),glass=lit(new T.MeshStandardMaterial({map:b,emissiveMap:b,emissive:0xffffff,emissiveIntensity:.75,color:0x222222,roughness:.3}));
    for(const[k,ps]of Object.entries(D.objects))for(const[pn,o]of Object.entries(ps)){const n=o.n,q=new T.BufferGeometry(),uv=[],ix=[],[x,y,w,h]=o.uv;for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){uv.push((x+w*i/n)/D.W,1-(y+h*j/n)/D.H);if(i&&j){const a=j*(n+1)+i;ix.push(a,a-n-1,a-1,a-1,a-n-1,a-n-2)}}
      q.setAttribute('position',new T.Float32BufferAttribute(o.p,3));q.setAttribute('uv',new T.Float32BufferAttribute(uv,2));q.setIndex(ix);q.computeVertexNormals();
      const nr=q.attributes.normal,P=q.attributes.position,mid=k==='screen'?null:1;if(n===1){ /* make sure faces look outward */const c=[0,0,0];for(const f of Object.values(ps))for(let i=0;i<4;i++)for(let e=0;e<3;e++)c[e]+=f.p[i*3+e]/(4*Object.keys(ps).length);const o0=(P.getX(0)+P.getX(3))/2-c[0],o1=(P.getY(0)+P.getY(3))/2-c[1],o2=(P.getZ(0)+P.getZ(3))/2-c[2];if(o0*nr.getX(0)+o1*nr.getY(0)+o2*nr.getZ(0)<0){q.setIndex(ix.reverse());q.computeVertexNormals()}}
      const m=new T.Mesh(q,k==='screen'&&pn==='front'?glass:om);m.castShadow=true;m.receiveShadow=true;g.add(m)}
    // pens, standing in the box
    const pen=(x,z,c,tip,l,rx,rz)=>{const m=new T.Mesh(mergeGeometries([part(cyl(.075,.075,l,10),c,0,l/2,0),part(cyl(.08,.08,.5,10),tip,0,l-.2,0)]),solid);m.position.set(x,.3,z);m.rotation.set(rx,0,rz);m.castShadow=true;g.add(m)};
    pen(5.7,-.9,0xb9bcc4,0x8c9099,3,-.12,-.05);pen(6.1,-.8,0x7a5bd0,0x6a49c4,2.7,-.1,-.2);pen(6.35,-.55,0x6cc6bd,0x20262b,2.5,0,-.24);pen(6.2,-.35,0x8d6fe0,0xc4243c,2.8,.03,-.26);pen(6.5,-.75,0xe8e2d8,0xd98a7a,2.75,-.1,-.3);
    const ob=D.objects,gnd=k=>{const p=ob[k].top.p;return[[p[0],p[2]],[p[3],p[5]],[p[9],p[11]],[p[6],p[8]]]},lap=gnd('laptop');
    return{fov:36,center:[0,0],plats:[{poly:lap,h:.31},{poly:gnd('notebook'),h:.42}],area:[-9.1,10.05,-6.7,6.1],
      props:[{poly:[lap[0],lap[1],[-3,-6.75],[-9.3,-6.75]],h:4},{poly:gnd('penbox'),h:2},{poly:oval(1.36,2.86,.33,1.9,.76),h:1.5},{poly:oval(5.28,4.2,-.42,1.22,.7),h:.55}],
      stand:(x,z)=>x>-8.75&&x<9.65&&z>-6.3&&z<5.7,spawn:[(x,z)=>x<-3.2&&z>-.6,(x,z)=>x>7.1],flags:[[-6.6,4.5],[8.6,-.4]],face:[Math.PI/2,-Math.PI/2],
      barrels:[[-1,1.2],[3.6,1.3],[2.9,4.9],[-1.2,-4.6],[5.4,-4.6],[7.9,2.2]],bags:[[-1.1,4.2,1.4],[4,-.6,1.5],[3.3,3,1.3],[7.4,-3.2,.3],[-3.4,4.9,.1],[.2,-1.2-3.6,.4],[7.2,4.6,-.5]],
      sun:[7,15,6],ambient:[.4,.4,.45],lamp:[2,11,-3,1.5,.5],glow:[[2,0,0,11,.05,.035,.02],[-5.6,2,-1.2,6.5,.07,.1,.17]]}}
};
const MAPS={desk:'Office desk',table:'Wooden table'};
/* the loaded map, its cover and walking grid */
const C=.4;let map=null,props=[],barrels=[],grid,wide,nearCover,free,NX,NZ,OX,OZ;const loaded={};
const ground=(x,z)=>{if(map)for(const p of map.plats)if(inside(p.poly,x,z))return p.h;return 0};
const cx=i=>OX+(i%NX+.5)*C, cz=i=>OZ+((i/NX|0)+.5)*C, cellOf=(x,z)=>clamp((z-OZ)/C|0,0,NZ-1)*NX+clamp((x-OX)/C|0,0,NX-1);
const sees=(a,b)=>{const d=hyp(b.x-a.x,b.z-a.z)||1,ux=(b.x-a.x)/d,uz=(b.z-a.z)/d;return !props.some(p=>p.tall&&hitPoly(p.poly,a.x,a.z,ux,uz)<d)};
const snap=(x,z,g=grid)=>{const c=cellOf(x,z);if(g[c])return c;let b=free[0],m=1e9;for(let i=0;i<g.length;i++)if(g[i]){const d=hyp(cx(i)-x,cz(i)-z);if(d<m){m=d;b=i}}return b};
const clearWalk=(ax,az,bx,bz,g=grid)=>{const n=Math.ceil(hyp(bx-ax,bz-az)/.2);for(let k=1;k<n;k++)if(!g[cellOf(ax+(bx-ax)*k/n,az+(bz-az)*k/n)])return false;return true};
function path(x,z,goal,G=grid){
  const s=snap(x,z,G),N=NX*NZ,g=new Float32Array(N).fill(1e9),fr=new Int32Array(N).fill(-1),open=[[0,s]],h=i=>hyp(cx(i)-cx(goal),cz(i)-cz(goal))/C;g[s]=0;
  while(open.length){let b=0;for(let k=1;k<open.length;k++)if(open[k][0]<open[b][0])b=k;const c=open[b][1];open[b]=open[open.length-1];open.pop();if(c===goal)break;
    const i=c%NX;for(let dz=-1;dz<2;dz++)for(let dx=-1;dx<2;dx++){if(!dx&&!dz||i+dx<0||i+dx>=NX)continue;const n=c+dx+dz*NX;if(n<0||n>=N||!G[n]||dx&&dz&&(!G[c+dx]||!G[c+dz*NX]))continue;const w=g[c]+(dx&&dz?1.414:1);if(w<g[n]){g[n]=w;fr[n]=c;open.push([w+h(n),n])}}}
  if(goal!==s&&fr[goal]<0)return[];const r=[];for(let c=goal;c>=0&&c!==s;c=fr[c])r.unshift({x:cx(c),z:cz(c)});
  const out=[];let a={x,z};for(let i=0;i<r.length;){let j=r.length-1;while(j>i&&!clearWalk(a.x,a.z,r[j].x,r[j].z,G))j--;out.push(a=r[j]);i=j+1}return out}
const flood=(g,s)=>{const seen=new Uint8Array(g.length),q=[s];seen[s]=1;while(q.length){const c=q.pop();for(const d of[1,-1,NX,-NX]){const n=c+d;if(n>=0&&n<g.length&&g[n]&&!seen[n]){seen[n]=1;q.push(n)}}}for(let i=0;i<g.length;i++)g[i]&=seen[i]};
let bagGeo;
async function loadMap(name){
  if(!loaded[name]){const g=new T.Group(),m=await BUILD[name](g);loaded[name]={...m,g,name}}
  if(map)scene.remove(map.g);map=loaded[name];scene.add(map.g);clearFx();
  bagGeo||=mergeGeometries([...[-.56,0,.56].map((x,i)=>part(new RoundedBoxGeometry(.6,.2,.4,2,.09),i%2?0x9a8258:0x8b7550,x,.1,0,0,rnd(-.08,.08))),...[-.28,.28].map((x,i)=>part(new RoundedBoxGeometry(.6,.2,.38,2,.09),i?0xa58c61:0x937b52,x,.27,0,0,rnd(-.1,.1))),part(new RoundedBoxGeometry(.58,.19,.36,2,.09),0x9c8459,.02,.44,0,0,.1)]);
  if(!map.bagged){map.bagged=1;for(const[x,z,a]of map.bags){const m=new T.Mesh(bagGeo,solid),c=Math.cos(a),s=Math.sin(a);m.position.set(x,ground(x,z),z);m.rotation.y=a;m.castShadow=m.receiveShadow=true;map.g.add(m);map.props.push({poly:[[-.86,-.2],[.86,-.2],[.86,.2],[-.86,.2]].map(([u,v])=>[x+u*c+v*s,z-u*s+v*c]),h:.5,bag:1})}}
  props=map.props.map(p=>({...p,tall:p.h>=.65}));[OX,,OZ]=map.area;NX=Math.ceil((map.area[1]-OX)/C);NZ=Math.ceil((map.area[3]-OZ)/C);
  grid=new Uint8Array(NX*NZ);wide=new Uint8Array(NX*NZ);nearCover=new Uint8Array(NX*NZ);
  for(let i=0;i<NX*NZ;i++){const x=cx(i),z=cz(i),d=Math.min(...props.map(p=>polyDist(p.poly,x,z))),ok=map.stand(x,z);grid[i]=ok&&d>.36?1:0;nearCover[i]=d<1?1:0;wide[i]=ok&&props.every(p=>p.bag||polyDist(p.poly,x,z)>.85)&&map.stand(x-.6,z)&&map.stand(x+.6,z)&&map.stand(x,z-.6)&&map.stand(x,z+.6)&&map.plats.every(p=>polyDist(p.poly,x,z)>.8)?1:0}
  const mid=(g)=>{let b=0,m=1e9;for(let i=0;i<g.length;i++)if(g[i]){const d=hyp(cx(i)-map.center[0]-1.5,cz(i)-map.center[1]);if(d<m){m=d;b=i}}return b};
  flood(grid,mid(grid));flood(wide,mid(wide));free=[...grid.keys()].filter(i=>grid[i]);
  for(const b of barrels)scene.remove(b.m);barrels=map.barrels.map(([x,z])=>new Barrel(x,z));
  const[a,b]=map.center;sun.position.set(a+map.sun[0],map.sun[1],b+map.sun[2]);sun.target.position.set(a,0,b);ambient.value.set(...map.ambient);
  const L=map.lamp;lampLight.position.set(L[0],L[1],L[2]);lampLight.target.position.set(L[3],0,L[4]);lampLight.intensity=name==='desk'?16:48;hemi.intensity=name==='desk'?.42:.75;sun.intensity=name==='desk'?2.9:1.75;
  map.glow.forEach((q,i)=>{LIGHTS[i].p.set(q[0],q[1],q[2],q[3]);moodC[i].setRGB(q[4],q[5],q[6])});
  cam.fov=map.fov;cam.clearViewOffset();orb.yaw=orb.tyaw=map.photo?0:SH>SW?-1.15:-.35;look=null;
}

/* ---------- soldiers ---------- */
const SIZE=.76,matBlue=[],PIVOT=.95;let matRed;
const ringGeo=new T.RingGeometry(.33,.375,40).rotateX(-Math.PI/2);
let blobGeo,blobMat;const scorchSoft=()=>puffTex(true);
const units=[],tanks=[],bodies=()=>tanks.length&&tanks[0].alive?[...units,tanks[0]]:units;
class Soldier{
  constructor(team,n,kind){
    this.team=team;this.n=n;this.kind=kind;this.gun=GUNS[kind];this.r=.27;this.g=new T.Group();this.piv=new T.Group();this.piv.position.y=PIVOT;this.fig=new Figure(team?matRed:matBlue[SAVE.skin],kind);this.fig.root.position.y=-PIVOT;this.piv.add(this.fig.root);
    const s=new T.Group();s.scale.setScalar(SIZE);s.add(this.piv);this.g.add(s);
    this.ring=new T.Mesh(ringGeo,new T.MeshBasicMaterial({color:TEAM[team].css,transparent:true,opacity:.75,depthWrite:false}));this.ring.position.y=.02;const sh=new T.Mesh(blobGeo||=new T.PlaneGeometry(1.15,1.15).rotateX(-Math.PI/2),blobMat||=new T.MeshBasicMaterial({map:scorchSoft(),transparent:true,depthWrite:false,opacity:.6,color:0x000000}));sh.position.y=.016;this.g.add(this.ring,sh);this.p={run:0,phase:rnd(6),crouch:0,aim:0,kick:0,reload:-1,toss:-1,dive:0,hit:0,breathe:0};this.bench();scene.add(this.g)
  }
  bench(){Object.assign(this,{alive:false,dead:1e9,x:99,z:99,y:0,path:[],vx:0,vz:0,hp:0,crouch:0,flash:0,yaw:0});this.g.visible=false}
  spawn(){
    const ok=map.spawn[this.team],a=[];for(let k=0;k<400&&a.length<26;k++){const i=pick(free);if(ok(cx(i),cz(i)))a.push(i)}
    let best=null,bm=-1;for(const i of a){const m=Math.min(9,...units.filter(u=>u!==this&&u.alive).map(u=>hyp(u.x-cx(i),u.z-cz(i))));if(m>bm){bm=m;best=i}}if(best===null)best=pick(free);
    Object.assign(this,{x:cx(best),z:cz(best),yaw:map.face[this.team],hp:100,alive:true,ammo:this.gun.mag,reload:0,cool:0,path:[],think:rnd(.5),burst:0,pause:rnd(.3,1),lock:0,tgt:null,nade:rnd(3,9),vx:0,vz:0,kick:0,dead:0,shield:1.2,flash:0,crouch:0,fly:null,tossT:-1,dv:0,calmT:0,hitT:0,hot:0,want:null});
    this.y=ground(this.x,this.z);this.g.visible=true;this.g.rotation.set(0,this.yaw,0);this.g.position.set(this.x,this.y,this.z);this.piv.rotation.set(0,0,0);this.piv.position.y=PIVOT;
  }
  mine(){return this===S.me&&S.mode==='play'}
  get speed(){return(this.mine()?3.1:2.4)*this.gun.speed*(this.flag?.95:S.game==='flag'&&this.n<2?1.15:1)}
  slide(vx,vz,dt){const nx=this.x+vx*dt,nz=this.z+vz*dt,ox=this.x,oz=this.z;
    if(grid[cellOf(nx,nz)]){this.x=nx;this.z=nz}else if(grid[cellOf(nx,this.z)])this.x=nx;else if(grid[cellOf(this.x,nz)])this.z=nz;
    for(const b of[...barrels.filter(b=>b.live),...tanks.filter(t=>t.alive)]){const m0=b.r+.26,ax=this.x-b.x,az=this.z-b.z,m=hyp(ax,az);if(m<m0&&m>.001){const qx=b.x+ax/m*m0,qz=b.z+az/m*m0;if(grid[cellOf(qx,qz)]){this.x=qx;this.z=qz}}}
    if(dt>0){this.vx=(this.x-ox)/dt;this.vz=(this.z-oz)/dt}}
  move(dx,dz,dt){const l=hyp(dx,dz);this.vx=this.vz=0;if(this.dv>0||l<.05)return;const k=this.speed*Math.min(1,l)/l;this.slide(dx*k,dz*k,dt)}
  dive(dx,dz){if(this.dv>-.9&&this.dv!==0||!this.alive)return;const l=hyp(dx,dz);if(l<.1){dx=Math.sin(this.yaw);dz=Math.cos(this.yaw)}else{dx/=l;dz/=l}this.dv=.6;this.dx=dx;this.dz=dz;this.yaw=Math.atan2(dx,dz);dust(this.x,this.y+.1,this.z,.4,.5);snd('throw',this)}
  hurt(d,by,blast){ // blast: {x,z} when an explosion did it
    if(!this.alive||this.shield>0||S.mode==='over'||S.mode==='ready')return;if(this.mine()){if(S.level<2)d*=.7;S.pain=.35;buzz(20)}
    if(S.game==='flag')d*=(this.flag||this.n<2?.33:.7)*(map.photo&&!this.team?.8:1);if(S.game==='wave')d*=this.team?1.7-Math.min(.7,S.wave*.07):.5;
    if(!blast&&by&&this.y>ground(by.x,by.z)+.2)d*=.8; // high ground helps
    this.hp-=d;this.flash=.12;this.hitT=.28;this.calmT=0;this.hot=2.5;this.think=Math.min(this.think,.15);
    if(this.hp>0)return;this.alive=false;this.dead=RESPAWN;S.kills[1-this.team]++;S.last={x:this.x,z:this.z};
    if(S.mode==='play'){if(this.team===1){S.charge=Math.min(1,S.charge+.17);if(by===S.me){S.stats.kills++;say(blast?'Blown away':S.me.kind==='sniper'?'Clean shot':'Enemy down')}}if(this===S.me){say('Your soldier went down');buzz(60)}}
    const s=blast||by||{x:this.x,z:this.z+1};let ax=this.x-s.x,az=this.z-s.z;const l=hyp(ax,az)||1,big=by&&by.kind==='sniper'||by&&by.kind==='shotgun',p=blast?rnd(2.4,3.8):big?2.4:1;
    this.fly={vx:ax/l*p,vz:az/l*p,vy:blast?rnd(4.5,6.5):big?2.2:1.1,spin:blast?rnd(5,9)*(rnd()<.5?-1:1):0,twist:rnd(-2,2),y:0,a:0,rest:false};if(!blast)for(let i=0;i<4;i++)dust(this.x,this.y+.7,this.z,.3,.5);snd('down',this)}
  shoot(ang,spread){
    const G=this.gun;if(this.cool>0||this.reload>0||this.dv>0||this.tossT>=0)return false;if(this.ammo<=0){this.load();return false}
    this.ammo--;this.cool=G.rate;this.kick=1;this.hot=Math.max(this.hot,1);
    const my=this.y+(this.crouch>.5?.8:1.12),fx=Math.sin(ang),fz=Math.cos(ang),l=(.27+G.len)*SIZE,mx=this.x+fx*l-fz*.09,mz=this.z+fz*l+fx*.09;muzzle(mx,my,mz,fx,fz,this.kind);
    if(G.launch){nades.push(new Shell(this,mx,my,mz,ang+(rnd()-.5)*spread*G.spread));snd('launch',this)}
    else{let got=false;for(let i=0;i<(G.pellets||1);i++)got=this.bullet(ang+(rnd()+rnd()-1)*spread*G.spread+(G.pellets?(rnd()-.5)*.3:0),mx,my,mz)||got;if(this.mine()){S.stats.shots++;if(got)S.stats.hits++}snd('shot',this)}
    if(this.mine())S.shake=Math.max(S.shake,calm?0:this.kind==='sniper'||this.kind==='shotgun'?.07:.025);if(this.ammo<=0)this.load();return true}
  load(){if(this.reload>0)return;this.reload=this.gun.reload;snd('reload',this)}
  bullet(ang,mx,my,mz){
    const G=this.gun,dx=Math.sin(ang),dz=Math.cos(ang);let end=G.range,hit=null,wall=false,can=null;
    for(const p of props)if(p.tall){const t=hitPoly(p.poly,this.x,this.z,dx,dz);if(t<end){end=t;wall=true}}
    for(const b of barrels)if(b.live){const ox=b.x-this.x,oz=b.z-this.z,t=ox*dx+oz*dz;if(t>.4&&t<end&&Math.abs(ox*dz-oz*dx)<.24){end=t;can=b;wall=true}}
    for(const u of bodies())if(u.alive&&u.team!==this.team){const ox=u.x-this.x,oz=u.z-this.z,t=ox*dx+oz*dz;if(t>0&&t<end&&Math.abs(ox*dz-oz*dx)<(u.dv>0?.13:u.r)){end=t-(u.tank?.7:0);hit=u;wall=false;can=null}}
    if(hit&&!hit.tank)for(const p of props)if(!p.tall&&polyDist(p.poly,hit.x,hit.z)<1.1){const t=hitPoly(p.poly,this.x,this.z,dx,dz);if(t<end&&rnd()<(hit.crouch>.5?.72:.5)){end=t;hit=null;wall=true;break}} // low cover
    const ex=this.x+dx*end,ez=this.z+dz*end,gy=ground(ex,ez);tracer(mx,my,mz,ex,gy+(hit?.8:.35),ez,this.team,this.kind==='sniper');if(can)can.hit(this);
    if(hit){hit.hurt(G.dmg,this);if(hit.tank)sparks(ex,.6,ez,3,2);else dust(ex,gy+.8,ez,.28,.5)}else if(wall||end>=G.range)impact(ex,gy+(wall?.45:.08),ez,wall);return!!(hit||can)}
  throwAt(x,z){if(this.tossT>=0||this.dv>0)return;const d=hyp(x-this.x,z-this.z),k=Math.min(1,7.5/(d||1));this.nade=7;this.tossT=0;this.yaw=Math.atan2(x-this.x,z-this.z);nades.push(new Nade(this,this.x+(x-this.x)*k,this.z+(z-this.z)*k))}
  frame(dt){
    const p=this.p,PV=this.piv;
    if(!this.alive){if(this.dead>1e8)return;this.dead-=dt;this.ring.visible=false;const f=this.fly;
      if(f){if(!f.rest){f.vy-=15*dt;f.y+=f.vy*dt;const nx=this.x+f.vx*dt,nz=this.z+f.vz*dt;if(grid[cellOf(nx,nz)]||f.y>1.2){this.x=nx;this.z=nz}f.a+=dt*(f.spin||4.4);if(f.y<=0&&f.vy<0){f.y=0;if(f.vy<-3){f.vy*=-.28;f.vx*=.5;f.vz*=.5;f.spin*=.4;dust(this.x,this.y+.1,this.z,.5,.6)}else f.rest=true}PV.rotation.x=-(f.spin?f.a:Math.min(1.5,f.a));PV.rotation.z=f.a*.1*f.twist}
        else{const r=PV.rotation.x,flat=Math.round((r-Math.PI/2)/Math.PI)*Math.PI+Math.PI/2;PV.rotation.x+=(flat-r)*Math.min(1,dt*12);PV.rotation.z*=1-Math.min(1,dt*8)}
        const lie=Math.min(1,Math.abs(Math.sin(PV.rotation.x)));PV.position.y+=((f.rest?.2:lerp(PIVOT,.35,lie))-PV.position.y)*Math.min(1,dt*10);if(!f.rest){p.loose=f.a;this.fig.pose(p)}
        const sink=this.dead<.8?(.8-this.dead)*.5:0;this.g.position.set(this.x,this.y+f.y-sink,this.z)}
      if(this.dead<.1)this.g.visible=false;if(this.dead<=0){if(mayRespawn(this))this.spawn();else this.bench()}return}
    p.loose=undefined;if(this.dv>-1&&this.dv!==0){this.dv-=dt;if(this.dv>0)this.slide(this.dx*5.4,this.dz*5.4,dt);if(this.dv<=-1)this.dv=0}
    const sp=hyp(this.vx,this.vz),run=clamp(sp/2.1,0,1),to=(a,b,k)=>a+(b-a)*Math.min(1,dt*k);p.phase+=sp*dt*2.9;p.run=to(p.run,this.dv>0?0:run,12);
    const low=sp<.25&&nearCover[cellOf(this.x,this.z)]||this.dv<0&&this.dv>-.35;this.crouch=p.crouch=to(p.crouch,low?1:0,9);p.dive=to(p.dive,this.dv>.08?1:0,this.dv>0?16:9);
    this.kick=Math.max(0,this.kick-dt*9);p.kick=this.kick*(this.kind==='sniper'||this.kind==='shotgun'?2.2:1);p.aim=to(p.aim,this.tgt||this.hot>0||this.mine()&&S.fire?1:0,8);p.breathe=Math.sin(performance.now()*.002+this.n);
    p.reload=this.reload>0?1-this.reload/this.gun.reload:-1;if(this.tossT>=0){this.tossT+=dt/.7;if(this.tossT>=1)this.tossT=-1}p.toss=this.tossT;this.hitT=Math.max(0,this.hitT-dt);p.hit=this.hitT*3;
    this.y=to(this.y,ground(this.x,this.z),14);this.g.position.set(this.x,this.y,this.z);let a=this.yaw-this.g.rotation.y;a=Math.atan2(Math.sin(a),Math.cos(a));this.g.rotation.y+=a*Math.min(1,dt*13);PV.position.y=PIVOT;PV.rotation.set(0,0,0);
    if(!S.skipPose)this.fig.pose(p);const me=this.mine();this.ring.visible=true;this.ring.material.color.set(me?'#ffffff':TEAM[this.team].css);this.ring.scale.setScalar(me?1.15:1);
  }
  tick(dt){this.cool-=dt;this.nade-=dt;this.shield-=dt;this.flash-=dt;this.hot-=dt;this.calmT+=dt;if(this.calmT>4&&this.hp<100)this.hp=Math.min(100,this.hp+14*dt);if(this.reload>0&&(this.reload-=dt)<=0)this.ammo=this.gun.mag}
}

/* ---------- the toy tank ---------- */
let tankGeo;
class Tank{
  constructor(){
    if(!tankGeo){const ol=0x5b4a33,dk=0x33291c,mt=0x23211e,rd=0x9a2a1e;tankGeo={hull:mergeGeometries([part(box(1.25,.34,2.2,.08),ol,0,.5,0),part(box(1.05,.24,.5,.06),ol,0,.42,1.12,.35),part(box(1.1,.1,.8,.04),dk,0,.7,-.65),...[-1,1].flatMap(s=>[part(box(.34,.42,2.5,.18),mt,s*.72,.24,0),part(box(.4,.07,2.45,.03),dk,s*.72,.49,0),...[-.95,-.48,0,.48,.95].map(z=>part(cyl(.17,.17,.06,16),ol,s*.9,.21,z,0,0,Math.PI/2))]),...[-.4,.4].map(x=>part(cyl(.07,.07,.25,10),mt,x,.72,-1.12,Math.PI/2)),part(box(.3,.18,.02),rd,-.45,.6,1.02)]),
      tur:mergeGeometries([part(cyl(.5,.6,.36,20),ol,0,.18,0),part(box(.7,.26,.55,.08),ol,0,.18,-.5),part(box(.34,.26,.3,.06),dk,0,.18,.56),part(cyl(.2,.22,.12,16),dk,.18,.42,-.1),part(cyl(.012,.012,.8,6),mt,-.35,.7,-.5),part(box(.16,.14,.01),rd,-.35,1.02,-.42)]),
      gun:mergeGeometries([part(cyl(.065,.08,1.4,14),ol,0,0,.7,Math.PI/2),part(cyl(.1,.1,.2,14),dk,0,0,1.42,Math.PI/2)])}}
    this.g=new T.Group();this.hull=new T.Mesh(tankGeo.hull,solid);this.tur=new T.Mesh(tankGeo.tur,solid);this.tur.position.y=.68;this.bar=new T.Mesh(tankGeo.gun,solid);this.bar.position.set(0,.2,.6);this.tur.add(this.bar);this.g.add(this.hull,this.tur);for(const m of[this.hull,this.tur,this.bar])m.castShadow=m.receiveShadow=true;scene.add(this.g);
    let i=pick([...wide.keys()].filter(i=>wide[i])),bd=-1;const s=map.flags[0];for(let k=0;k<wide.length;k++)if(wide[k]){const d=hyp(cx(k)-s[0],cz(k)-s[1]);if(d>bd){bd=d;i=k}}
    Object.assign(this,{team:1,tank:true,r:.85,alive:true,x:cx(i),z:cz(i),y:0,yaw:map.face[1],ty:map.face[1],max:3600+S.level*900,path:[],think:0,shot:3,aim:null,mg:1,vx:0,vz:0,kick:0,flash:0,gone:0,crouch:0});this.hp=this.max;tanks[0]=this}
  hurt(d,by,blast){if(!this.alive||S.mode!=='play')return;this.hp-=blast?d*1.7:d*.28;this.flash=.12;if(this.hp>0)return;this.alive=false;this.gone=4;S.kills[0]++;S.charge=1;S.slow=1;
    for(let i=0;i<4;i++)nades.push(new Boom(this.x+rnd(-.6,.6),this.z+rnd(-.6,.6),i*.16));this.pop={y:0,v:9,a:0};say('Tank destroyed');S.tankDown=true}
  step(dt){
    const live=S.mode==='play';this.flash-=dt;this.kick=Math.max(0,this.kick-dt*3);this.bar.position.z=.6-this.kick*.28;
    if(!this.alive){if(this.pop){const p=this.pop;p.v-=14*dt;p.y=Math.max(0,p.y+p.v*dt);p.a+=dt*(p.y>0?4:0);this.tur.position.set(p.a*.25,.68+p.y,0);this.tur.rotation.set(p.a*.7,p.a,p.a*.3)}if(rnd()<dt*14)smoke.add({x:this.x,y:.7,z:this.z,vx:.2,vy:rnd(1.2,2),vz:0,s0:.5,s1:2,l:1.6,a:.6,c:SOOT,d:.5});if((this.gone-=dt)<=0){scene.remove(this.g);tanks.length=0}return}
    if(live){const e=units.filter(u=>u.alive&&u.team===0).sort((a,b)=>hyp(a.x-this.x,a.z-this.z)-hyp(b.x-this.x,b.z-this.z)),t=e.find(u=>sees(this,u))||e[0];
      if((this.think-=dt)<=0&&t){this.think=rnd(3,5.5);const a=[...Array(24)].map(()=>pick([...wide.keys()].filter(i=>wide[i])));let b=a[0],bs=-1e9;for(const i of a){const q={x:cx(i),z:cz(i)},s=-Math.abs(hyp(q.x-t.x,q.z-t.z)-6)-hyp(q.x-this.x,q.z-this.z)*.2+(sees(q,t)?3:0);if(s>bs){bs=s;b=i}}this.path=path(this.x,this.z,b,wide)}
      if(this.path.length){const p=this.path[0],dx=p.x-this.x,dz=p.z-this.z,l=hyp(dx,dz);if(l<.15)this.path.shift();else{let a=Math.atan2(dx,dz)-this.yaw;a=Math.atan2(Math.sin(a),Math.cos(a));this.yaw+=clamp(a,-dt*1.3,dt*1.3);if(Math.abs(a)<.35){this.x+=Math.sin(this.yaw)*dt*1.05;this.z+=Math.cos(this.yaw)*dt*1.05;if(rnd()<dt*9)dust(this.x-Math.sin(this.yaw)*1.2,.1,this.z-Math.cos(this.yaw)*1.2,.4,.8)}}}
      if(t){let a=Math.atan2(t.x-this.x,t.z-this.z)-this.ty;a=Math.atan2(Math.sin(a),Math.cos(a));this.ty+=clamp(a,-dt*1.5,dt*1.5);const on=Math.abs(a)<.08&&sees(this,t);this.shot-=dt;this.mg-=dt;
        if(on&&this.shot<0){this.shot=rnd(3.4,4.6)-S.level*.5;this.kick=1;const fx=Math.sin(this.ty),fz=Math.cos(this.ty),x=this.x+fx*2.1,z=this.z+fz*2.1;muzzle(x,.95,z,fx,fz,'sniper');snd('cannon',this);tracer(x,.95,z,t.x,.3,t.z,1,true);S.shake=Math.max(S.shake,calm?0:.12);nades.push(new Boom(t.x+t.vx*.15+rnd(-.5,.5),t.z+t.vz*.15+rnd(-.5,.5),.22,1))}
        else if(on&&this.mg<0){this.mg=rnd()<.25?rnd(1,2):.11;const q=this.ty+rnd(-.1,.1),fx=Math.sin(q),fz=Math.cos(q),d=hyp(t.x-this.x,t.z-this.z);tracer(this.x+fx*.9,.9,this.z+fz*.9,this.x+fx*d,.6,this.z+fz*d,1);snd('shot',this);if(Math.abs(fx*(t.z-this.z)-fz*(t.x-this.x))<.3&&rnd()<.55)t.hurt(7,this);else impact(this.x+fx*d,.1,this.z+fz*d)}}
      if(this.hp<this.max*.45&&rnd()<dt*8)smoke.add({x:this.x,y:.9,z:this.z,vx:.2,vy:1.4,vz:0,s0:.3,s1:1.3,l:1.2,a:.5,c:SOOT})}
    this.g.position.set(this.x,0,this.z);this.g.rotation.y=this.yaw;this.tur.rotation.y=this.ty-this.yaw}
}

/* ---------- flags ---------- */
class Flag{
  constructor(team){const[x,z]=map.flags[team],i=snap(x,z);Object.assign(this,{team,hx:cx(i),hz:cz(i),by:null,wait:0,t:rnd(9)});this.g=new T.Group();const pole=new T.Mesh(mergeGeometries([part(cyl(.025,.025,1.9,8),0xc9c2b4,0,.95,0),part(ball(.05),0xe0b040,0,1.92,0)]),solid);pole.castShadow=true;this.cl=new T.Mesh(new T.PlaneGeometry(.85,.5,10,1).translate(.45,1.6,0),new T.MeshStandardMaterial({color:TEAM[team].css,side:T.DoubleSide,roughness:.8}));this.cl.castShadow=true;this.g.add(pole,this.cl);scene.add(this.g);
    this.pad=new T.Mesh(new T.RingGeometry(.75,.9,48).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:TEAM[team].css,transparent:true,opacity:.6,depthWrite:false}));this.pad.position.set(this.hx,ground(this.hx,this.hz)+.025,this.hz);scene.add(this.pad);this.home()}
  home(){if(this.by)this.by.flag=null;this.by=null;this.x=this.hx;this.z=this.hz;this.at=true;this.wait=0}
  step(dt){this.t+=dt;const p=this.cl.geometry.attributes.position;for(let i=0;i<p.count;i++)p.setZ(i,Math.sin(this.t*6+p.getX(i)*7)*.07*p.getX(i));p.needsUpdate=true;
    if(S.mode==='play'){const own=TEAM[this.team]===TEAM[0]?'Your':'The red';
      if(this.by){if(!this.by.alive){this.by.flag=null;this.by=null;this.wait=9;say(own+' flag was dropped')}else{this.x=this.by.x;this.z=this.by.z;const f=flags[1-this.team];if(hyp(this.x-f.hx,this.z-f.hz)<.95){S.score[1-this.team]++;say(this.team?'Flag captured':'They captured your flag');snd('go');if(this.by===S.me)S.stats.caps++;this.home()}}}
      else{if(!this.at&&(this.wait-=dt)<=0){this.home();say(own+' flag is back')}for(const u of units)if(u.alive&&!this.by&&u.dv<=0&&hyp(u.x-this.x,u.z-this.z)<.65){if(u.team!==this.team){this.by=u;u.flag=this;this.at=false;say(this.team?(u===S.me?'You have the flag, run home':'Your squad has the flag'):'They took your flag');snd('radio')}else if(!this.at){this.home();say(own+' flag is back')}}}}
    const y=this.by?this.by.y+.35:ground(this.x,this.z);this.g.position.set(this.x-(this.by?Math.sin(this.by.yaw)*.25:0),y,this.z-(this.by?Math.cos(this.by.yaw)*.25:0));this.g.rotation.y=this.by?this.by.yaw+Math.PI:.3}
  drop(){scene.remove(this.g,this.pad)}
}
let flags=[];

/* ---------- soldier brains ---------- */
const foes=u=>bodies().filter(v=>v.alive&&v.team!==u.team),mates=u=>units.filter(v=>v!==u&&v.alive&&v.team===u.team);
// nearest visible enemy, leaning toward wounded ones so the squad finishes them together
function target(u,range=u.gun.range){let b=null,m=1e9;for(const v of foes(u)){const d=hyp(v.x-u.x,v.z-u.z);if(d>range||!sees(u,v))continue;const s=d+(v.tank?(u.kind==='rocket'?-6:3):(v.hp-100)*.02)-(v.flag?4:0);if(s<m){m=s;b=v}}return b}
function barrelBy(u,t){return t.tank&&u.kind==='rocket'?null:barrels.find(b=>b.live&&hyp(b.x-t.x,b.z-t.z)<1.8&&hyp(b.x-u.x,b.z-u.z)>3&&sees(u,b))}
function errand(u){ // jobs for capture the flag: two runners, two guards, two free
  if(S.game!=='flag')return null;const mine=flags[u.team],theirs=flags[1-u.team],job=u.n%6;if(u.flag)return{x:mine.hx,z:mine.hz,go:1};
  if(!mine.at&&(job===2||job===3||!mine.by&&hyp(mine.x-u.x,mine.z-u.z)<5))return{x:mine.x,z:mine.z,go:1};
  if(job<2&&!theirs.by)return{x:theirs.x,z:theirs.z,go:1};if(job<2&&theirs.by)return{x:theirs.by.x,z:theirs.by.z,r:2.5};if(job<4)return{x:mine.hx,z:mine.hz,r:3.2};return null}
function brain(u,dt){
  const L=u.team?LEVEL[S.level]:ALLY;
  // get out of the way of anything about to blow up
  if(u.dv===0){const d=nades.find(n=>n.warn&&n.team!==u.team&&n.left()<.75&&hyp(n.x-u.x,n.z-u.z)<2)||barrels.find(b=>b.live&&b.fuse>0&&hyp(b.x-u.x,b.z-u.z)<2.3);if(d&&rnd()<dt*(2.6-L.react*1.8)*2.4){let ax=u.x-d.x,az=u.z-d.z;const l=hyp(ax,az)||1;ax/=l;az/=l;if(!grid[cellOf(u.x+ax*1.6,u.z+az*1.6)])[ax,az]=[-az,ax];u.dive(ax,az);u.path=[];u.think=.7}}
  if((u.think-=dt)<=0){
    u.think=rnd(1.1,2.3);const e=foes(u),job=errand(u),order=u.team===0&&S.order,ms=mates(u);
    if(job&&job.go&&!order){u.path=path(u.x,u.z,snap(job.x,job.z));u.think=rnd(.6,1)}
    else if(e.length){
      e.sort((a,b)=>hyp(a.x-u.x,a.z-u.z)-hyp(b.x-u.x,b.z-u.z));const near=e[0],hurt=u.hp<40,contact=e.some(o=>sees(u,o)),moving=ms.filter(m=>m.path.length).length;
      if(contact&&moving>=3&&!hurt&&nearCover[cellOf(u.x,u.z)]&&rnd()<.7)u.think=.6; // hold and cover while others move
      else{
        const lines=ms.filter(m=>hyp(m.x-near.x,m.z-near.z)<9).map(m=>Math.atan2(m.x-near.x,m.z-near.z)),want=hurt?9:u.gun.want;let best=null,bs=-1e9;
        for(let k=0;k<26;k++){const i=pick(free),p={x:cx(i),z:cz(i)},go=hyp(p.x-u.x,p.z-u.z),d=hyp(p.x-near.x,p.z-near.z);if(go>8.5&&!order&&!job)continue;
          const v=e.reduce((n,o)=>n+(sees(p,o)?1:0),0);let s=-go*.33-Math.abs(d-want)*.6+(nearCover[i]?2.4:0)+(hurt?-v*1.6:v===0?-2:v===1?2:2-v*.7)+(ground(p.x,p.z)>.2?.9:0)+rnd(1.5);
          const a=Math.atan2(p.x-near.x,p.z-near.z),off=(x,y)=>Math.abs(Math.atan2(Math.sin(x-y),Math.cos(x-y)));if(!hurt&&d<9){if(lines.length&&Math.min(...lines.map(l=>off(l,a)))>.8)s+=1.7;if(near.yaw!==undefined&&off(near.tank?near.ty:near.yaw,a)>1.4)s+=1.5} // crossfire, then flanks
          for(const o of ms)if(hyp(o.x-p.x,o.z-p.z)<1.1||o.want&&hyp(o.want.x-p.x,o.want.z-p.z)<1.1)s-=3;for(const b of barrels)if(b.live&&hyp(b.x-p.x,b.z-p.z)<1.9)s-=1.6;
          if(order)s-=hyp(p.x-order.x,p.z-order.z)*2.2;else if(job)s-=Math.max(0,hyp(p.x-job.x,p.z-job.z)-job.r)*1.6;if(s>bs){bs=s;best=i}}
        if(best!==null){u.path=path(u.x,u.z,best);u.want={x:cx(best),z:cz(best)}}}}
  }
  let dx=0,dz=0;if(u.path.length){const p=u.path[0];dx=p.x-u.x;dz=p.z-u.z;if(hyp(dx,dz)<.14)u.path.shift();else{const l=hyp(dx,dz);dx/=l;dz/=l}}
  for(const o of units)if(o!==u&&o.alive){const ax=u.x-o.x,az=u.z-o.z,l=hyp(ax,az);if(l<.6&&l>.01){dx+=ax/l*.7;dz+=az/l*.7}}
  if(u.kind==='sniper'&&u.tgt&&!u.flag&&u.lock<.1&&u.hp>60)dx=dz=0;if(u.dv<=0)u.move(dx,dz,dt);
  const t=target(u);if(t!==u.tgt){u.tgt=t;u.lock=L.react*rnd(.7,1.4)*(u.kind==='sniper'?1.9:1)}
  if(u.dv>0)return;
  if(t){u.yaw=Math.atan2(t.x-u.x,t.z-u.z);if((u.lock-=dt)<0){const d=hyp(t.x-u.x,t.z-u.z);
      if(u.nade<0&&d<7&&d>2.4&&rnd()<dt*(t.tank?1.2:.5))u.throwAt(t.x+rnd(-.6,.6),t.z+rnd(-.6,.6));
      if((u.pause-=dt)<0){const G=u.gun,b1=u.kind==='rifle'?2+rnd(4)|0:u.kind==='mg'?8+rnd(9)|0:1;if(u.burst<=0)u.burst=b1;const bb=barrelBy(u,t);if(bb&&u.burst%2)u.yaw=Math.atan2(bb.x-u.x,bb.z-u.z);if(G.launch&&d<2.4)return;if(u.shoot(u.yaw,L.spread)&&--u.burst<=0)u.pause=rnd(.6,1.3)*L.pause}}}
  else if(hyp(u.vx,u.vz)>.3)u.yaw=Math.atan2(u.vx,u.vz);
  if(!t&&u.ammo<u.gun.mag*.35&&u.reload<=0)u.load();
}

/* ---------- sound: everything is synthesised ---------- */
let AC=null,out=null,wet=null,mute=false,noise,keep=null;try{mute=localStorage.getItem('ts-mute')==='1'}catch{}
const VOL=2.4;
function audio(){ // must run inside a tap; phones refuse sound otherwise
  try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{} // play even with the iPhone's silent switch on
  if(!keep){ // older iPhones: a silent looping clip moves the page to the media channel
    const n=800,b=new Uint8Array(44+n),v=new DataView(b.buffer),w=(o,s)=>[...s].forEach((c,i)=>b[o+i]=c.charCodeAt(0));w(0,'RIFF');v.setUint32(4,36+n,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,8000,true);v.setUint32(28,8000,true);v.setUint16(32,1,true);v.setUint16(34,8,true);w(36,'data');v.setUint32(40,n,true);b.fill(128,44);
    keep=new Audio('data:audio/wav;base64,'+btoa(String.fromCharCode(...b)));keep.loop=true;keep.setAttribute('playsinline','')}
  if(!mute&&keep.paused)keep.play().catch(()=>{});
  if(!AC){try{AC=new(window.AudioContext||window.webkitAudioContext)();out=AC.createGain();out.gain.value=mute?0:VOL;const c=AC.createDynamicsCompressor();c.threshold.value=-14;c.ratio.value=12;c.attack.value=.002;out.connect(c);c.connect(AC.destination);
      noise=AC.createBuffer(1,AC.sampleRate*2,AC.sampleRate);const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=rnd(-1,1);
      const L=AC.sampleRate*1.5|0,ir=AC.createBuffer(2,L,AC.sampleRate);for(const ch of[0,1]){const q=ir.getChannelData(ch);for(let i=0;i<L;i++)q[i]=rnd(-1,1)*(1-i/L)**3.2}const cv=AC.createConvolver();cv.buffer=ir;wet=AC.createGain();wet.gain.value=.35;wet.connect(cv);cv.connect(out);
    }catch{AC=null;return}}
  if(AC.state!=='running')AC.resume().catch(()=>{});
}
// phones only accept some events as a tap, so listen to all of them
for(const n of['touchend','click','keydown'])document.addEventListener(n,audio,{capture:true,passive:true});
let shots=0;
function snd(k,at,when=0,vol=1){
  if(!AC||mute||AC.state!=='running'||S.mode==='menu'&&k!=='go')return;const t=AC.currentTime+.012+when,bus=AC.createStereoPanner?AC.createStereoPanner():AC.createGain();if(bus.pan)bus.pan.value=clamp((at?.x||0)/10,-1,1)*.65;bus.connect(out);if(/boom|shot|drum|cannon|launch/.test(k))bus.connect(wet);
  const N=(dur,fq,v,type='bandpass',to,Q=1,dl=0)=>{const s=AC.createBufferSource(),fl=AC.createBiquadFilter(),g=AC.createGain(),a=t+dl;s.buffer=noise;s.playbackRate.value=rnd(.9,1.1);fl.type=type;fl.Q.value=Q;fl.frequency.setValueAtTime(fq,a);if(to)fl.frequency.exponentialRampToValueAtTime(to,a+dur);g.gain.setValueAtTime(v*vol,a);g.gain.exponentialRampToValueAtTime(.001,a+dur);s.connect(fl);fl.connect(g);g.connect(bus);s.start(a,rnd(.8),dur+.05)};
  const O=(f0,f1,dur,v,type='sine',dl=0,atk=.002)=>{const o=AC.createOscillator(),g=AC.createGain(),a=t+dl;o.type=type;o.frequency.setValueAtTime(f0,a);o.frequency.exponentialRampToValueAtTime(f1,a+dur);g.gain.setValueAtTime(.0001,a);g.gain.exponentialRampToValueAtTime(v*vol,a+atk);g.gain.exponentialRampToValueAtTime(.001,a+dur);o.connect(g);g.connect(bus);o.start(a);o.stop(a+dur+.02)};
  if(k==='shot'){if(shots>6)return;shots++;setTimeout(()=>shots--,60);const v=at===S.me?1:.4,g=at.kind;
    if(g==='sniper'){N(.05,4200,v*1.1,'highpass');N(.5,1500,v*1.8,'bandpass',260,.6);O(190,45,.22,v*1.1,'triangle')}
    else if(g==='shotgun'){N(.06,2600,v*1.5,'highpass');N(.3,900,v*3,'bandpass',200,.6);O(170,45,.16,v,'triangle');N(.05,2300,v*.5,'bandpass',0,5,.42)}
    else if(g==='mg'){N(.035,3200,v,'highpass');N(.1,rnd(800,1000),v*2,'bandpass',300,.8);O(180,60,.06,v*.7,'triangle')}
    else{N(.04,3800,v*1.3,'highpass');N(.15,rnd(1100,1500),v*2.4,'bandpass',420,.8);O(rnd(230,270),70,.08,v*.7,'triangle')}}
  if(k==='launch'){N(.7,1800,1.6,'bandpass',300,.7);O(220,60,.3,.6,'sawtooth')}
  if(k==='cannon'){N(.08,3000,1.2,'highpass');N(.8,1200,2,'lowpass',90);O(120,30,.5,1.2)}
  if(k==='boom'){const q=at.q||1;N(.07,3500,.8*q,'highpass');N(.5,2600,1.1*q,'lowpass',240);N(1.7,900,1.1*q,'lowpass',90,.7,.03);O(150,32,.75,.8*q);O(320,60,.22,.4*q,'square');for(let i=0;i<5;i++)N(.05,rnd(1500,4200),.18,'bandpass',0,3,rnd(.25,1.1))}
  if(k==='whistle')O(2300,520,.55,.22,'sine',0,.05);
  if(k==='reload'&&at===S.me){N(.04,2600,.5,'bandpass',0,5);N(.05,1700,.5,'bandpass',0,5,.5);N(.04,3100,.6,'bandpass',0,5,1.2)}
  if(k==='down')O(420,120,.24,.6,'triangle');if(k==='throw')N(.22,700,1.6,'bandpass',2200);if(k==='radio'){N(.3,1900,.4,'bandpass',0,4);O(1250,1250,.09,.2,'square',.05);O(950,950,.12,.2,'square',.17)}
  if(k==='drum'){O(at.f||120,46,.34,.95);N(.14,900,1.1,'lowpass',200)}if(k==='tick')N(.035,6000,.3,'highpass');if(k==='bass')O(at.f,at.f,.27,.32,'sawtooth');
  if(k==='pad')for(const m of[1,1.189,1.498])O(at.f*m,at.f*m*1.003,3.6,.07,'sawtooth',0,1.1);
  if(k==='beep')O(660,660,.14,.4,'triangle');if(k==='go'){O(880,880,.3,.4,'triangle');O(110,42,.5,.9);N(.4,900,.6,'lowpass',90)}
}
// score: a drum pattern that thickens as the round runs down
let beat=0,nextBeat=0;
setInterval(()=>{if(!AC||AC.state!=='running'||S.paused||S.mode==='menu'||S.slow>0){nextBeat=0;return}const now=AC.currentTime,late=S.mode==='play'&&(S.game==='wave'?S.wave%3===0:S.time<18),d=60/(late?124:104)/2;if(nextBeat<now)nextBeat=now+.05;
  while(nextBeat<now+.2){const b=beat%16,w=nextBeat-now;if([0,6,8].includes(b)||late&&[3,11,14].includes(b))snd('drum',{f:b?125:165},w,.75);if(S.mode==='play'){if(b%2===0||late)snd('tick',null,w,b%4===2?1:.5);const root=[110,110,87.3,98][(beat>>4)%4];if([0,3,6,10,12].includes(b))snd('bass',{f:root*(b===10?1.5:1)},w,1)}if(b===0)snd('pad',{f:[220,220,174.6,196][(beat>>4)%4]},w);beat++;nextBeat+=d}},60);
const buzz=n=>{try{navigator.vibrate?.(n)}catch{}};

/* ---------- match state ---------- */
const S={mode:'load',game:'team',level:1,score:[0,0],kills:[0,0],wins:[0,0],time:0,me:null,order:null,shake:0,slow:0,pain:0,charge:0,last:null,stats:{},wait:0,paused:false,wave:0,left:0,gap:0,tankDown:false};
const mayRespawn=u=>S.game==='wave'?u.team===1&&S.left>0&&(S.left--,true):!(u.team===1&&S.game==='tank'&&u.n>3);
const blues=()=>units.filter(u=>u.team===0),reds=()=>units.filter(u=>u.team===1);
const feed=[];const drawFeed=()=>{$('feed').textContent='';for(const f of feed){const d=document.createElement('div');d.textContent=f.t;$('feed').append(d)}};
function say(t){feed.push({t,l:2.6});if(feed.length>3)feed.shift();drawFeed()}
function msg(a,b=''){$('msg').textContent=a;if(b){const s=document.createElement('small');s.textContent=b;$('msg').append(s)}}
function pips(){for(const[i,e]of[$('wb'),$('wr')].entries()){e.textContent='';if(S.game==='team')for(let k=0;k<2;k++){const b=document.createElement('b');b.className=k<S.wins[i]?'on':'';e.append(b)}}}
function round(){
  const G=MODES[S.game];S.score=[0,0];S.kills=[0,0];S.time=G.time;S.order=null;S.last=null;S.slow=0;S.fire=false;S.left=0;S.gap=0;S.tankDown=false;clearFx();for(const b of barrels)b.reset();
  for(const f of flags)f.drop();flags=S.game==='flag'?[new Flag(0),new Flag(1)]:[];if(tanks[0]){scene.remove(tanks[0].g);tanks.length=0}
  for(const u of units){u.flag=null;u.bench()}for(const u of blues())u.spawn();if(S.game!=='wave')for(const u of reds())if(u.n<(S.game==='tank'?4:6))u.spawn();
  if(S.game==='tank')new Tank;if(S.game==='wave')S.wave=0;S.me=units[0];S.mode='ready';S.wait=3;S.beep=4;feed.length=0;drawFeed();pips()}
function nextWave(){S.wave++;S.left=3+S.wave*2;S.gap=0;for(const u of blues())if(!u.alive)u.spawn();else u.hp=100;for(const b of barrels)if(!b.live)b.reset();if(S.wave%3===0){new Tank;tanks[0].hp=tanks[0].max=1100+S.wave*150;say('A tank is coming')}msg('Wave '+S.wave);S.goT=1.4;snd('go')}
function match(){S.game=SAVE.mode;S.level=SAVE.level;S.wins=[0,0];S.charge=0;S.stats={kills:0,shots:0,hits:0,caps:0};S.paused=false;$('menu').hidden=true;$('hud').hidden=false;zoom=1;round();size()}
function endRound(won,title,sub){S.mode='over';S.wait=3;S.slow=1.3;S.fire=false;if(won!==null)S.wins[won?0:1]++;pips();msg(title,sub);snd('go')}
function menu(title,sub,go,quit){$('ttl').textContent=title;$('sub').textContent=sub;$('go').textContent=go;$('quit').hidden=!quit;$('opts').hidden=!!quit;$('menu').hidden=false;$('hud').hidden=true;$('ctl').hidden=false;drawMenu()}
function finish(){
  const s=S.stats,won=S.wins[0]>S.wins[1],b=SAVE.best,acc=s.shots?` You landed ${Math.round(100*s.hits/s.shots)}% of your shots.`:'';let t,line,xp=s.kills*10+(won?100:25);
  if(S.game==='wave'){const n=S.wave-1;xp+=n*40;t=n>(b.wave||0)?'New best':'Overrun';line=`You held ${n} wave${n===1?'':'s'} and took out ${s.kills} yourself.`;b.wave=Math.max(b.wave||0,n)}
  else if(S.game==='tank'){const u=180-Math.ceil(S.time);t=won?'Tank destroyed':'It got away';line=won?`Done in ${u} seconds.`:'The tank survived this time.';if(won){xp+=100;b.tank=Math.min(b.tank||999,u)}}
  else if(S.game==='flag'){t=won?'Flags are yours':'They took it';line=`${S.score[0]} to ${S.score[1]}. You carried ${s.caps} home and took out ${s.kills}.`;xp+=s.caps*50;if(won)b.flag=(b.flag||0)+1}
  else{t=won?'Desk held':'Desk lost';line=`${S.wins[0]} to ${S.wins[1]} in rounds. You took out ${s.kills} yourself.`;if(won)b.team=(b.team||0)+1}
  const had=SKINS.filter(k=>k.xp<=SAVE.xp).length;SAVE.xp+=xp;const now=SKINS.filter(k=>k.xp<=SAVE.xp).length;store();msg('');S.mode='menu';idle();menu(t,line+acc+` +${xp} points.`+(now>had?` New uniform unlocked: ${SKINS[now-1].name}.`:''),'Play again');size()}
// the battle that plays behind the menu
function idle(){S.game='team';for(const f of flags)f.drop();flags=[];if(tanks[0]){scene.remove(tanks[0].g);tanks.length=0}clearFx();for(const b of barrels)b.reset();for(const u of units){u.flag=null;u.bench();if(u.n<6)u.spawn()}S.me=units[0];S.order=null}
function pause(on){if(S.mode==='menu'||S.mode==='load')return;S.paused=on;if(on){S.fire=false;menu('Paused',MODES[S.game].name+' on the '+MAPS[map.name].toLowerCase()+'.','Resume',true)}else{$('menu').hidden=true;$('hud').hidden=false;last=0}}
function nextSoldier(to){const a=blues().filter(u=>u.alive);if(!a.length)return;const n=to||a[(a.indexOf(S.me)+1)%a.length];if(n!==S.me){n.path=[];S.me=n;say(n.gun.name)}}
function order(p){const i=snap(p.x,p.z);S.order={x:cx(i),z:cz(i),l:12};for(const u of blues())if(u!==S.me)u.think=rnd(.25);say('Squad moving up')}

/* ---------- menu choices ---------- */
const chips=(id,list,cur,set)=>{const e=$(id);e.textContent='';for(const[k,l]of list){const b=document.createElement('button');b.textContent=l;b.dataset.k=k;b.setAttribute('aria-pressed',String(k)===String(cur));b.onclick=()=>set(k);e.append(b)}};
function drawMenu(){
  chips('maps',Object.entries(MAPS),SAVE.map,async k=>{if(k===SAVE.map&&map?.name===k)return;SAVE.map=k;store();drawMenu();await openMap(k)});
  chips('modes',Object.entries(MODES).map(([k,m])=>[k,m.name]),SAVE.mode,k=>{SAVE.mode=k;store();drawMenu()});chips('lv',[[0,'Easy'],[1,'Normal'],[2,'Hard']],SAVE.level,k=>{SAVE.level=k;S.level=k;store();drawMenu()});
  const b=SAVE.best,m=SAVE.mode,rec=m==='wave'&&b.wave?` Best: ${b.wave} waves.`:m==='tank'&&b.tank?` Best: ${b.tank} seconds.`:m==='flag'&&b.flag?` Won ${b.flag}.`:m==='team'&&b.team?` Won ${b.team}.`:'';$('what').textContent=MODES[m].text+rec;
  const nx=SKINS.find(k=>k.xp>SAVE.xp);$('skin').textContent=`Uniform: ${SKINS[SAVE.skin].name}`;$('side').textContent=SAVE.side?'Play upright':'Play sideways';$('xp').textContent=`${SAVE.xp} points. `+(nx?`${nx.name} uniform at ${nx.xp}.`:'Every uniform unlocked.')}
$('skin').onclick=()=>{const n=SKINS.filter(k=>k.xp<=SAVE.xp).length;SAVE.skin=(SAVE.skin+1)%n;store();for(const u of blues()){u.fig.skin.material=matBlue[SAVE.skin]}drawMenu()};
async function openMap(k){$('go').disabled=true;$('go').textContent='Setting the desk…';S.hold=true;try{await loadMap(k)}catch(e){console.error(e);$('sub').textContent='That desk could not load. Check your connection and try again.'}S.hold=false;$('go').disabled=false;$('go').textContent='Play';idle()}

/* ---------- input ---------- */
const keys={},stick={id:null,x:0,y:0,dx:0,dy:0},mouse={x:0,y:0,on:false,turn:null},touches=new Map(),orb={yaw:0,tyaw:0,pitch:.86};let zoom=1,pinch=0,twist=0,turnId=null,VH=SH,look=null;
const view=$('view'),rc=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0),0);
const onTable=(x,y,h=0)=>{rc.setFromCamera(new T.Vector2(x/SW*2-1,1-y/VH*2),cam);let p=null;for(let i=0,g=0;i<2;i++){plane.constant=-(h+g);p=rc.ray.intersectPlane(plane,new T.Vector3());if(!p)return null;g=ground(p.x,p.z)}return p};
const turn=d=>{orb.tyaw=map.photo?0:clamp(orb.tyaw+d,-2.1,2.1)};
function tap(x,y){if(y>VH)return;const p=onTable(x,y);if(!p||S.mode!=='play')return;const q=onTable(x,y,.7),u=blues().find(u=>u.alive&&u!==S.me&&hyp(u.x-q.x,u.z-q.z)<.65);u?nextSoldier(u):order(p)}
view.addEventListener('pointerdown',e=>{audio();if(e.pointerType==='mouse'){mouse.on=true;mouse.x=ex(e);mouse.y=ey(e);if(e.button===2){mouse.turn={x:ex(e),sx:ex(e),sy:ey(e)};try{view.setPointerCapture(e.pointerId)}catch{}}else if(e.button===0)S.fire=true;return}
  document.body.classList.add('touch');mouse.on=false;touches.set(e.pointerId,{x:ex(e),y:ey(e),sx:ex(e),sy:ey(e),t:e.timeStamp});try{view.setPointerCapture(e.pointerId)}catch{}
  if(stick.id===null&&ex(e)<SW*.5)Object.assign(stick,{id:e.pointerId,x:ex(e),y:ey(e),dx:0,dy:0});else if(turnId===null)turnId=e.pointerId;
  if(touches.size===2&&stick.id===null||touches.size===2&&[...touches.values()].every(t=>e.timeStamp-t.t<140)){const[a,b]=[...touches.values()];pinch=hyp(a.x-b.x,a.y-b.y)/zoom;twist=Math.atan2(a.y-b.y,a.x-b.x);stick.id=null;stick.dx=stick.dy=0;turnId='two'}});
view.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'){mouse.on=true;if(mouse.turn){turn(-(ex(e)-mouse.turn.x)*.006);mouse.turn.x=ex(e)}mouse.x=ex(e);mouse.y=ey(e);return}const t=touches.get(e.pointerId);if(!t)return;const ox=t.x;t.x=ex(e);t.y=ey(e);
  if(turnId==='two'&&touches.size===2){const[a,b]=[...touches.values()];zoom=clamp(hyp(a.x-b.x,a.y-b.y)/pinch,1,2.2);const w=Math.atan2(a.y-b.y,a.x-b.x);let d=w-twist;d=Math.atan2(Math.sin(d),Math.cos(d));turn(d);twist=w;t.t=0}
  else if(e.pointerId===turnId&&hyp(t.x-t.sx,t.y-t.sy)>10)turn(-(ex(e)-ox)*.009);
  if(e.pointerId===stick.id){let x=ex(e)-stick.x,y=ey(e)-stick.y;const l=hyp(x,y),k=l>52?52/l:1;stick.dx=l<8?0:x*k/52;stick.dy=l<8?0:y*k/52}});
const up=e=>{if(e.pointerType==='mouse'){if(e.button===2||mouse.turn&&e.type!=='pointerup'){const m=mouse.turn;mouse.turn=null;if(m&&e.type==='pointerup'&&hyp(ex(e)-m.sx,ey(e)-m.sy)<6)tap(ex(e),ey(e))}else S.fire=false;return}
  const t=touches.get(e.pointerId);touches.delete(e.pointerId);if(e.pointerId===stick.id){stick.id=null;stick.dx=stick.dy=0}if(e.pointerId===turnId||turnId==='two'&&!touches.size)turnId=null;if(t&&e.type==='pointerup'&&e.timeStamp-t.t<280&&hyp(t.x-t.sx,t.y-t.sy)<12)tap(t.x,t.y)};
view.addEventListener('pointerup',up);view.addEventListener('pointercancel',up);view.addEventListener('contextmenu',e=>e.preventDefault());view.addEventListener('wheel',e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.0012),1,2.2)},{passive:false});
// screen directions turned into desk directions
const steer=()=>{let x=stick.dx+(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0),z=stick.dy+(keys.KeyS||keys.ArrowDown?1:0)-(keys.KeyW||keys.ArrowUp?1:0);const l=hyp(x,z);if(l>1){x/=l;z/=l}const c=Math.cos(orb.yaw),s=Math.sin(orb.yaw);return[x*c+z*s,-x*s+z*c]};
function throwNade(){const u=S.me;if(S.mode!=='play'||!u.alive||u.nade>0)return;const t=target(u,8);let p=mouse.on?onTable(mouse.x,mouse.y):null;if(!p)p=t||{x:u.x+Math.sin(u.yaw)*4.5,z:u.z+Math.cos(u.yaw)*4.5};u.throwAt(p.x,p.z)}
function dive(){const u=S.me;if(S.mode!=='play'||!u.alive||u.dv!==0)return;u.dive(...steer())}
addEventListener('keydown',e=>{if(e.repeat)return;keys[e.code]=1;if(S.mode==='menu'||S.mode==='load')return;if(e.code==='Escape'||e.code==='KeyP'){pause(!S.paused);return}if(S.paused)return;
  if(e.code==='KeyG')throwNade();if(e.code==='KeyF')strike();if(e.code==='Tab'){e.preventDefault();nextSoldier()}if(e.code==='KeyR'&&S.me.ammo<S.me.gun.mag)S.me.load();if(e.code==='Space')dive();if(/^Arrow|Space/.test(e.code))e.preventDefault()});
addEventListener('keyup',e=>keys[e.code]=0);addEventListener('blur',()=>{for(const k in keys)keys[k]=0;S.fire=false});document.addEventListener('visibilitychange',()=>{if(document.hidden&&S.mode!=='menu'&&!S.paused)pause(true)});
const hold=(b,dn,upf)=>{b.addEventListener('pointerdown',e=>{e.preventDefault();audio();try{b.setPointerCapture(e.pointerId)}catch{}b.classList.add('down');dn()});for(const n of['pointerup','pointercancel','lostpointercapture'])b.addEventListener(n,()=>{b.classList.remove('down');upf?.()})};
hold($('fire'),()=>{S.fire=true},()=>{S.fire=false});hold($('nade'),throwNade);hold($('strike'),strike);hold($('swap'),()=>nextSoldier());hold($('dive'),dive);
$('pause').onclick=()=>pause(true);$('turn').onclick=flip;$('side').onclick=flip;$('go').onclick=()=>{audio();if(S.paused)pause(false);else if(!S.hold)match()};
$('quit').onclick=()=>{S.paused=false;S.mode='menu';msg('');idle();menu('Table Skirmish',INTRO,'Play');size()};
const sl=()=>$('snd').textContent=mute?'Sound off':'Sound on';sl();$('snd').onclick=()=>{mute=!mute;audio();if(out)out.gain.value=mute?0:VOL;if(mute)keep?.pause();else setTimeout(()=>snd('go'),60);try{localStorage.setItem('ts-mute',mute?'1':'0')}catch{}sl()};
const INTRO='Your desk is the battlefield. Lead six blue soldiers, each with a different weapon.';

/* ---------- camera ---------- */
const over=$('over'),g2=over.getContext('2d');let dpr=1,slowT=0,maxRes=2;
// on an upright phone the controls get a strip of their own under the desk
function size(){measure(SAVE.side&&document.body.classList.contains('touch'));VH=SH-(document.body.classList.contains('touch')&&SH>SW&&S.mode!=='menu'&&S.mode!=='load'?Math.min(216,SH*.27):0);dpr=Math.min(maxRes,devicePixelRatio||1);R.setPixelRatio(dpr);R.setSize(SW,SH,false);over.width=SW*dpr;over.height=SH*dpr;R.setViewport(0,SH-VH,SW,VH);R.setScissor(0,SH-VH,SW,VH);R.setScissorTest(false)}
addEventListener('resize',size);addEventListener('orientationchange',()=>setTimeout(size,350));
function flip(){SAVE.side=!SAVE.side;store();size();look=null;if(map&&!map.photo)orb.tyaw=orb.yaw=SH>SW?-1.15:-.35;drawMenu()}
function aimCam(dt,now){
  if(!map)return;const me=S.me,play=S.mode!=='menu'&&me,film=!calm&&(S.mode==='ready'||S.mode==='over'&&S.last),shot=!film?1:S.mode==='over'?1.75:S.wait>1.7?1.8:1.3;S.cz=(S.cz||1)+(shot-(S.cz||1))*(1-Math.exp(-dt*(S.mode==='ready'&&S.wait>2.6?30:2.6)));
  const z=Math.max(1,zoom*S.cz),sh=S.shake;S.shake*=Math.exp(-dt*5.5);const enemy=map.flags[1],intro=S.mode==='ready'&&S.wait>1.7,jump=S.mode==='ready'&&S.wait>2.8;
  if(map.photo){ // stay near where the photo was taken
    const P=map.photo,{W,H}=P,a=SW/VH,pad=.955,h=Math.min(H*pad,W*pad/a)/z,w=h*a;let tx=W/2+(calm?0:Math.sin(now*.00016)*W*.2),ty=H*.58;
    if(play){const p=P.toPhoto(me.x,.5,me.z);tx=p[0]*.8+W*.1;ty=p[1]-h*.08;if(film){const q=S.mode==='over'?P.toPhoto(S.last.x,.5,S.last.z):intro?P.toPhoto(1.5-(3-S.wait)*2,.6,-17.6):p;tx=q[0];ty=q[1]}}
    look||={x:tx,y:ty};const k=1-Math.exp(-dt*(jump?40:3.4));look.x+=(tx-look.x)*k;look.y+=(ty-look.y)*k;const x=clamp(look.x-w/2,W*(1-pad)/2,W*(1+pad)/2-w),y=clamp(look.y-h/2,H*(1-pad)/2,H*(1+pad)/2-h);
    cam.position.set((calm?0:((x+w/2)/W-.5)*.6)+rnd(-sh,sh),P.camH+rnd(-sh,sh)*.6,0);cam.lookAt(P.pivot);cam.aspect=W/H;cam.setViewOffset(W,H,x,y,w,h)}
  else{ // free camera
    if(S.mode==='menu'&&!calm)orb.tyaw=Math.sin(now*.00011)*.9-.1;if(keys.KeyQ)turn(-dt*1.9);if(keys.KeyE)turn(dt*1.9);orb.yaw+=(orb.tyaw-orb.yaw)*(1-Math.exp(-dt*9));
    const tall=SW/VH<1;let f=play?[me.x*.78+map.center[0]*.22,me.z*.78+map.center[1]*.22]:[0,.3],D=(tall?15.5:14.5)/z,yaw=orb.yaw,pitch=orb.pitch;
    if(play&&!film){f[0]-=Math.sin(yaw)*1.4;f[1]-=Math.cos(yaw)*1.4}
    if(film){f=S.mode==='over'?[S.last.x,S.last.z]:intro?(S.game==='wave'?map.center:enemy):f;D=S.mode==='over'?8.5:intro?8:D;yaw+=(S.mode==='over'?(3-S.wait):(3-S.wait))*.14;pitch=S.mode==='over'?.5:intro?.42:pitch}else if(S.mode==='menu'){D=tall?19:16;pitch=.72}
    look||={x:f[0],y:f[1],D,pitch};if(look.D===undefined)look={x:f[0],y:f[1],D,pitch};const k=1-Math.exp(-dt*(jump?40:3.6));look.x+=(f[0]-look.x)*k;look.y+=(f[1]-look.y)*k;look.D+=(D-look.D)*k;look.pitch+=(pitch-look.pitch)*k;
    const c=Math.cos(look.pitch);cam.clearViewOffset();cam.aspect=SW/VH;cam.position.set(look.x+Math.sin(yaw)*c*look.D+rnd(-sh,sh),.5+Math.sin(look.pitch)*look.D+rnd(-sh,sh)*.6,look.y+Math.cos(yaw)*c*look.D);cam.lookAt(look.x,.5,look.y);cam.updateProjectionMatrix()}
  cam.updateMatrixWorld()}
const v3=new T.Vector3(),scr=(x,y,z)=>{v3.set(x,y,z).project(cam);return[(v3.x+1)/2*SW,(1-v3.y)/2*VH]};
const inView=(x,y)=>x>18&&x<SW-18&&y>70&&y<VH-14;
// arrow at the edge of the screen toward something off-screen
function arrow(x,y,css){const cxx=SW/2,cyy=VH/2,a=Math.atan2(y-cyy,x-cxx),k=Math.min((SW/2-20)/Math.abs(Math.cos(a)||1e-6),(VH/2-64)/Math.abs(Math.sin(a)||1e-6));g2.save();g2.translate(cxx+Math.cos(a)*k,cyy+Math.sin(a)*k);g2.rotate(a);g2.fillStyle=css;g2.strokeStyle='#000a';g2.lineWidth=2;g2.beginPath();g2.moveTo(11,0);g2.lineTo(-7,-9);g2.lineTo(-7,9);g2.closePath();g2.stroke();g2.fill();g2.restore()}
function overlay(now){
  g2.setTransform(dpr,0,0,dpr,0,0);g2.clearRect(0,0,SW,SH);document.body.classList.toggle('film',S.mode==='ready'||S.mode==='over');$('hurt').style.opacity=S.mode==='play'?Math.max(0,S.pain)*2:0;if(S.mode!=='play')return;
  const bar=(x,y,w,k,css)=>{g2.fillStyle='#0009';g2.fillRect(x-w/2-1,y-4,w+2,6);g2.fillStyle=css;g2.fillRect(x-w/2,y-3,w*clamp(k,0,1),4)};let red=null,rd=1e9,seen=false;
  for(const u of units)if(u.alive){const[x,y]=scr(u.x,u.y+1.62-u.crouch*.32,u.z),me=u===S.me;if(u.team){const d=hyp(u.x-S.me.x,u.z-S.me.z);if(inView(x,y))seen=true;if(d<rd){rd=d;red=u}}bar(x,y,me?34:24,u.hp/100,u.flash>0?'#fff':TEAM[u.team].css);
    if(me){const b=y-11+Math.sin(now*.006)*2;g2.fillStyle='#fff';g2.strokeStyle='#0008';g2.lineWidth=2;g2.beginPath();g2.moveTo(x-8,b-9);g2.lineTo(x+8,b-9);g2.lineTo(x,b);g2.closePath();g2.stroke();g2.fill()}}
  if(red&&!seen)arrow(...scr(red.x,.7,red.z),TEAM[1].css);if(tanks[0]?.alive){const t=tanks[0],[x,y]=scr(t.x,1.9,t.z);if(inView(x,y))bar(x,y,64,t.hp/t.max,t.flash>0?'#fff':'#ffb020');else arrow(x,y,'#ffb020')}
  for(const f of flags){const[x,y]=scr(f.x,1.5,f.z);if(!inView(x,y))arrow(x,y,'#fff')}
  if(S.order){const[x,y]=scr(S.order.x,ground(S.order.x,S.order.z),S.order.z);g2.strokeStyle='#fff';g2.fillStyle=TEAM[0].css;g2.lineWidth=2.5;g2.beginPath();g2.moveTo(x,y);g2.lineTo(x,y-30);g2.stroke();g2.beginPath();g2.moveTo(x,y-30);g2.lineTo(x+17,y-24);g2.lineTo(x,y-17);g2.fill()}
  const t=S.aim;if(t&&(t.alive||t.live)&&!mouse.on){const[x,y]=scr(t.x,(t.y||0)+.8,t.z),r=t.tank?40:24;g2.strokeStyle='#fff';g2.lineWidth=2.5;for(let i=0;i<4;i++){const a=i*Math.PI/2+.45;g2.beginPath();g2.arc(x,y,r,a,a+.68);g2.stroke()}}
  if(stick.id!==null){g2.fillStyle='#fff2';g2.strokeStyle='#fff8';g2.lineWidth=2;g2.beginPath();g2.arc(stick.x,stick.y,54,0,7);g2.fill();g2.stroke();g2.fillStyle='#fffc';g2.beginPath();g2.arc(stick.x+stick.dx*52,stick.y+stick.dy*52,23,0,7);g2.fill()}}

/* ---------- main loop ---------- */
let last=0;
function rules(dt){
  const G=S.game;if(G!=='wave')S.time-=dt;
  if(G==='team'){S.score=[...S.kills];if(S.time<=0||S.score.some(s=>s>=MODES.team.goal)){const[a,b]=S.score;endRound(a===b?null:a>b,a===b?'Draw':a>b?'Round won':'Round lost',a===b?'Play it again':`${a} to ${b}`)}}
  else if(G==='flag'){if(S.time<=0||S.score.some(s=>s>=3)){const[a,b]=S.score;endRound(a===b?S.kills[0]>=S.kills[1]:a>b,a===b?'Time':a>b?'You win':'You lose',a===b?'Level on flags, decided on kills':`${a} to ${b}`)}}
  else if(G==='tank'){if(S.tankDown)endRound(true,'Tank destroyed');else if(S.time<=0)endRound(false,'Out of time')}
  else{if(!blues().some(u=>u.alive))endRound(false,'Overrun',`You reached wave ${S.wave}`);else if(!S.wave)nextWave();else{const on=reds().filter(u=>u.alive||u.dead<1e8).length;if(S.left>0&&on<Math.min(REDS,2+S.wave)&&(S.gap-=dt)<=0){S.gap=.55;const u=reds().find(u=>!u.alive&&u.dead>1e8);if(u){S.left--;u.spawn()}}
      if(!S.left&&!reds().some(u=>u.alive)&&!tanks[0]?.alive){S.rest=(S.rest||0)+dt;if(S.rest>2){S.rest=0;nextWave()}}}}}
function step(dt){
  if(!map||S.hold)return;
  if(S.mode==='ready'){S.wait-=dt;const n=Math.ceil(S.wait);if(n!==S.beep){S.beep=n;if(n>0){msg(String(n),S.game==='team'?`Round ${S.wins[0]+S.wins[1]+1}`:MODES[S.game].name);snd('beep')}}if(S.wait<=0){S.mode='play';msg('Go');snd('go');S.goT=.7}}
  if(S.mode==='play'){if(S.goT>0&&(S.goT-=dt)<=0)msg('');rules(dt)}
  else if(S.mode==='over'&&(S.wait-=dt)<=0){msg('');if(S.game!=='team'||S.wins.some(w=>w>=2))finish();else round()}
  if(S.order&&(S.order.l-=dt)<=0)S.order=null;const live=S.mode==='play'||S.mode==='menu';
  for(const u of units){if(!u.alive&&u.dead>1e8)continue;u.tick(dt);if(!u.alive||!live){u.vx=u.vz=0;u.frame(dt);continue}
    if(u.mine()){const[dx,dz]=steer(),l=hyp(dx,dz);u.move(dx,dz,dt);const e=target(u),bb=e&&!mouse.on&&barrelBy(u,e),t=S.aim=bb||e;u.tgt=e;
      if(u.dv<=0){if(mouse.on){const p=onTable(mouse.x,mouse.y,.7);if(p)u.yaw=Math.atan2(p.x-u.x,p.z-u.z)}else if(t)u.yaw=Math.atan2(t.x-u.x,t.z-u.z);else if(l>.1)u.yaw=Math.atan2(dx,dz)}
      if(S.fire)u.shoot(u.yaw,.05+l*.03)}else brain(u,dt);
    u.frame(dt)}
  for(const t of[...tanks])t.step(dt);for(const f of flags)f.step(dt);
  if(S.mode==='play'&&!S.me.alive&&(S.me.dead<RESPAWN-.8||S.me.dead>1e8))nextSoldier();
  stepFx(dt);let ch=false;for(let i=feed.length;i--;)if((feed[i].l-=dt)<=0){feed.splice(i,1);ch=true}if(ch)drawFeed()}
const put=(e,v)=>{v=String(v);if(e._v!==v)e.textContent=e._v=v};
function hud(){if(S.mode==='menu'||S.mode==='load')return;const t=Math.max(0,Math.ceil(S.time)),u=S.me,G=S.game;
  put($('time'),G==='wave'?`Wave ${S.wave||1}`:`${t/60|0}:${String(t%60).padStart(2,'0')}`);put($('sb'),G==='wave'?blues().filter(u=>u.alive).length:G==='tank'?S.kills[0]:S.score[0]);put($('sr'),G==='wave'?S.left+reds().filter(u=>u.alive).length:G==='tank'?(tanks[0]?Math.max(0,Math.ceil(tanks[0].hp/tanks[0].max*100)):0)+'%':S.score[1]);
  put($('ammo'),!u.alive?'Down':`${u.gun.name}  `+(u.reload>0?'reloading':`${u.ammo} / ${u.gun.mag}`)+(mouse.on?u.nade>0?`   grenade in ${Math.ceil(u.nade)}s`:'   grenade ready':''));put($('nade'),u.nade>0?Math.ceil(u.nade):'Grenade');
  $('strike').style.setProperty('--c',S.charge);$('strike').classList.toggle('ready',S.charge>=1);if(S.charge>=1&&!S.told){S.told=1;say(mouse.on?'Airstrike ready, press F':'Airstrike ready')}if(S.charge<1)S.told=0}
// drop resolution if the phone can't keep up
function perf(dt){slowT=slowT*.97+dt*.03;if(slowT>.027&&maxRes>1&&S.mode!=='menu'){maxRes-=.25;slowT=.012;size()}if(slowT>.034&&maxRes<=1&&sun.castShadow&&S.mode==='play'){sun.shadow.mapSize.set(1024,1024);sun.shadow.map?.dispose();sun.shadow.map=null;slowT=-1}}
function frame(now){requestAnimationFrame(frame);const dt=Math.min(.05,(now-(last||now))/1000);last=now;if(!S.paused){perf(dt);S.pain-=dt;S.slow-=dt;step(S.slow>0&&!calm?dt*.28:dt);aimCam(dt||.016,now);hud()}overlay(now);R.render(scene,cam)}

/* ---------- start ---------- */
size();
try{
  const[D,a,b]=await Promise.all([json('soldier/soldier.json'),TL.loadAsync('soldier/color.jpg'),TL.loadAsync('soldier/normal.jpg'),MAPS[SAVE.map]?0:SAVE.map='desk']);
  setupRig(D,a,b);for(const k of SKINS)matBlue.push(uniform(...k.c));matRed=uniform(0x96301f,0x861d12);if(!SKINS[SAVE.skin]||SKINS[SAVE.skin].xp>SAVE.xp)SAVE.skin=0;
  const gm=new T.MeshStandardMaterial({map:RIG.tex,normalMap:RIG.nor,roughness:.5,metalness:.35,envMapIntensity:.6});buildGuns(gm);
  for(const t of[0,1])for(let i=0;i<(t?REDS:6);i++)units.push(new Soldier(t,i,SQUAD[i%6]));
  await loadMap(SAVE.map);idle();S.mode='menu';S.level=SAVE.level;menu('Table Skirmish',INTRO,'Play');requestAnimationFrame(frame);
}catch(e){console.error(e);$('sub').textContent='The desk could not load. Check your connection and reopen this page.'}
window.__game={S,snd,SAVE,units,tanks,flags:()=>flags,explode,strike,step,match,openMap,round,Tank,orb,cam,R,map:()=>map,grid:()=>({grid,wide,NX,NZ,free,cx,cz}),barrels:()=>barrels,audio:()=>({AC,out}),setZoom:z=>zoom=z}; // for testing in the console

