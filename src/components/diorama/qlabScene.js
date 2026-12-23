// Q-LAB — The Birth of a Quantum Computer
// Ported from the standalone quantum-computer-diorama (Vite project).
// Reworked into a stateless scene factory: no own renderer/camera/controls/DOM;
// all time-dependent state is a function of the master timeline t (0..60) so the
// diorama stays scrub-safe. Sun-driven lighting is applied by worldQLab.ts.
import * as THREE from 'three';

const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = THREE.MathUtils.lerp;

export function buildQLabScene() {
  const root = new THREE.Group();
  const scene = root; // legacy name inside the ported construction code
  // Local rig lights (sun tint applied by the wrapper).
  const backRim = new THREE.PointLight(0x4a9fbf, 1387, 163, 2); backRim.position.set(-2, 8, -8); root.add(backRim);
  const warmPractical = new THREE.PointLight(0xd58d4c, 814, 86, 2); warmPractical.position.set(6, 6, 4); root.add(warmPractical);
  const coldCoreLight = new THREE.PointLight(0x47c9ef, 0, 43, 2); coldCoreLight.position.set(2.1, 1.0, -0.25); root.add(coldCoreLight);
  const coolFill = new THREE.DirectionalLight(0x6bbbe1, 1.65); coolFill.position.set(13, 11, -9); root.add(coolFill);
const M = {
  dark: 0x111a22, black: 0x080e14, floor: 0x27323a, slab: 0x202a33,
  steel: 0x95a3aa, silver: 0xb9c4c7, chrome: 0xd4dadd, gunmetal: 0x46545d,
  copper: 0xb77a4a, copper2: 0xd59a5e, brass: 0xe3bd80, glass: 0x7db8c6,
  white: 0xd9e1df, panel: 0x75848b, blue: 0x58c9ee, blue2: 0x1d7d9e,
  green: 0x7ad8b7, amber: 0xe4aa67, magenta: 0xb28ced
};
/* Geometry/material caches: identical primitives recur hundreds of times
   (bolts, LEDs, panels). Geometries are immutable once built, so sharing is
   safe. Materials are shared only for opaque, non-emissive ones: emissive
   materials are rewritten per mesh in update() (glowObjects, rings,
   readout) and by the worldQLab emissive haircut, so sharing those would
   make every mesh pulse in unison / be scaled repeatedly. */
const geometryCache = new Map();
function cachedGeometry(key, make) {
  let g = geometryCache.get(key);
  if (!g) { g = make(); geometryCache.set(key, g); }
  return g;
}
function boxGeometry(size) { return cachedGeometry(`box:${size.join(',')}`, () => new THREE.BoxGeometry(...size)); }
function cylGeometry(rt, rb, h, segments = 40, open = false) {
  return cachedGeometry(`cyl:${rt},${rb},${h},${segments},${open}`, () => new THREE.CylinderGeometry(rt, rb, h, segments, 1, open));
}
function sphereGeometry(r, widthSegments = 20, heightSegments = 14) {
  return cachedGeometry(`sphere:${r},${widthSegments},${heightSegments}`, () => new THREE.SphereGeometry(r, widthSegments, heightSegments));
}
function torusGeometry(r, tube) { return cachedGeometry(`torus:${r},${tube}`, () => new THREE.TorusGeometry(r, tube, 8, 64)); }
const materialCache = new Map();
function material(color, opts = {}) {
  const params = {
    color, metalness: opts.metalness ?? 0.55, roughness: opts.roughness ?? 0.36,
    transparent: opts.transparent ?? false, opacity: opts.opacity ?? 1, emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0, side: opts.side ?? THREE.FrontSide,
    depthWrite: opts.depthWrite ?? true,
  };
  if (params.transparent || params.opacity < 1 || params.emissive !== 0x000000 || params.emissiveIntensity !== 0) {
    return new THREE.MeshStandardMaterial(params);
  }
  const key = `${params.color}|${params.metalness}|${params.roughness}|${params.side}|${params.depthWrite}`;
  let mat = materialCache.get(key);
  if (!mat) { mat = new THREE.MeshStandardMaterial(params); materialCache.set(key, mat); }
  return mat;
}
function basic(color, opacity = 1) { return new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 }); }
function addMesh(parent, geometry, mat, pos = [0,0,0], rot = [0,0,0], cast = true, receive = true) {
  const mesh = new THREE.Mesh(geometry, mat); mesh.position.set(...pos); mesh.rotation.set(...rot); mesh.castShadow = cast; mesh.receiveShadow = receive; parent.add(mesh); return mesh;
}
function box(parent, size, pos, color, opts = {}) {
  const mat = opts.mat || material(color, opts);
  return addMesh(parent, boxGeometry(size), mat, pos, opts.rot || [0,0,0], opts.cast ?? true, opts.receive ?? true);
}
function cyl(parent, rt, rb, h, pos, color, opts = {}) {
  const mat = opts.mat || material(color, opts);
  return addMesh(parent, cylGeometry(rt, rb, h, opts.segments || 40, opts.open || false), mat, pos, opts.rot || [0,0,0], opts.cast ?? true, opts.receive ?? true);
}
function sphere(parent, r, pos, color, opts = {}) {
  return addMesh(parent, sphereGeometry(r, opts.widthSegments || 20, opts.heightSegments || 14), opts.mat || material(color, opts), pos, opts.rot || [0,0,0], opts.cast ?? true, opts.receive ?? true);
}
function torus(parent, r, tube, pos, color, opts = {}) {
  return addMesh(parent, torusGeometry(r, tube), opts.mat || material(color, opts), pos, opts.rot || [Math.PI/2,0,0], opts.cast ?? true, opts.receive ?? true);
}
function lineTube(parent, points, radius, color, opts = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const mesh = addMesh(parent, new THREE.TubeGeometry(curve, opts.segments || 32, radius, 6, false), opts.mat || material(color, { metalness: opts.metalness ?? .35, roughness: opts.roughness ?? .38, emissive: opts.emissive ?? 0, emissiveIntensity: opts.emissiveIntensity ?? 0 }), [0,0,0], [0,0,0], opts.cast ?? true, true);
  return { mesh, curve };
}
function rodBetween(parent, a, b, radius, color, opts = {}) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va);
  const mesh = cyl(parent, radius, radius, d.length(), va.clone().add(vb).multiplyScalar(.5).toArray(), color, { ...opts, segments: 12 });
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), d.normalize()); return mesh;
}
function revealGroup(start, end, position = [0,0,0]) {
  const group = new THREE.Group(); group.position.set(...position); root.add(group);
  group.userData.reveal = { start, end }; group.userData.baseScale = 1; return group;
}
function instanceMesh(parent, geometry, mat, positions, opts = {}) {
  const mesh = new THREE.InstancedMesh(geometry, mat, positions.length);
  const dummy = new THREE.Object3D();
  positions.forEach((p,i)=>{ dummy.position.set(p[0],p[1],p[2]); dummy.rotation.set(0,0,0); dummy.scale.setScalar(p[3] ?? 1); dummy.updateMatrix(); mesh.setMatrixAt(i,dummy.matrix); });
  mesh.instanceMatrix.needsUpdate = true; mesh.castShadow = opts.cast ?? false; mesh.receiveShadow = opts.receive ?? false; parent.add(mesh); return mesh;
}
function instanceSpheres(parent, geometry, mat, positions, opts) {
  return instanceMesh(parent, geometry, mat, positions, opts);
}
function addPulse(parent, curve, color, speed = 1, phase = 0, count = 2, size = .045) {
  const beadMat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  for (let i=0;i<count;i++) {
    const bead = new THREE.Mesh(new THREE.SphereGeometry(size, 10, 8), beadMat);
    parent.add(bead); pulseObjects.push({ mesh: bead, curve, speed, phase: phase + i/count, start: 0, end: 60 });
  }
}
const pulseObjects = [], spinObjects = [], glowObjects = [], revealObjects = [];

// Floating cutaway foundation and the dark survey site.
const foundation = new THREE.Group(); root.add(foundation);
box(foundation, [21.5,.9,13.3], [0,-.53,0], M.slab, { roughness: .48, metalness: .48 });
box(foundation, [21.15,.12,12.95], [0,-.015,0], 0x303b43, { roughness: .62, metalness: .25 });
box(foundation, [21.25,.035,.075], [0,-.04,6.58], M.copper, { metalness: .8, roughness: .25 });
box(foundation, [21.25,.035,.075], [0,-.04,-6.58], M.copper, { metalness: .8, roughness: .25 });
box(foundation, [.075,.035,13.1], [10.62,-.04,0], M.copper, { metalness: .8, roughness: .25 });
box(foundation, [.075,.035,13.1], [-10.62,-.04,0], M.copper, { metalness: .8, roughness: .25 });
for (let i=0;i<5;i++) {
  box(foundation, [1.5,.09,.16], [-7.8+i*3.9,-1.03,0], 0x46545c, { metalness:.6, roughness:.5 });
  box(foundation, [1.5,.09,.16], [-7.8+i*3.9,-1.03,4.8], 0x46545c, { metalness:.6, roughness:.5 });
}
// Floating shadow catcher and restrained surveying grid.
const ground = new THREE.Mesh(new THREE.PlaneGeometry(30,20), new THREE.ShadowMaterial({ opacity: .22 }));
ground.rotation.x = -Math.PI/2; ground.position.y = -1.08; ground.receiveShadow = true; root.add(ground);
const site = revealGroup(0, 1.2);
const surveyDots=[];
for (let x=-9.5;x<=9.5;x+=1.9) for (let z=-5.5;z<=5.5;z+=1.8) surveyDots.push([x,.075,z,1]);
const surveyDotMat=material(0x738a95,{metalness:.2,roughness:.4,emissive:0x253d4a,emissiveIntensity:.3});
instanceSpheres(site,new THREE.SphereGeometry(.025,8,6),surveyDotMat,surveyDots);
for (const x of [-9,-6,-3,0,3,6,9]) lineTube(site, [[x,.065,-5.7],[x,.065,5.7]], .006, 0x51616a, { metalness:.2, cast:false });
for (const z of [-5,-2.5,0,2.5,5]) lineTube(site, [[-10,.066,z],[10,.066,z]], .006, 0x51616a, { metalness:.2, cast:false });
for (const [x,z] of [[-8.6,-4.8],[-1.8,-4.8],[8.4,4.8],[7.8,-4.8]]) {
  box(site,[.08,.38,.08],[x,.22,z],M.amber,{metalness:.3,roughness:.5}); sphere(site,.07,[x,.43,z],M.amber,{emissive:0x9b4d13,emissiveIntensity:.3});
}

// Main precision laboratory: cutaway shell, cleanroom envelope and service floor.
const lab = revealGroup(4.5, 11.0, [-4.7,0,-.15]);
box(lab,[9.55,.18,7.15],[0,.12,0],0x56636a,{metalness:.55,roughness:.48});
box(lab,[9.15,.08,6.78],[0,.245,0],0x202c34,{metalness:.25,roughness:.7});
// Back and side walls with glazing; front is deliberately cut away for the miniature-documentary view.
box(lab,[9.35,2.55,.18],[0,1.52,-3.43],0x6d7a80,{metalness:.45,roughness:.34});
box(lab,[.18,2.55,6.8],[-4.62,1.52,0],0x64737a,{metalness:.48,roughness:.34});
box(lab,[.18,2.55,6.8],[4.62,1.52,0],0x64737a,{metalness:.48,roughness:.34});
const glassMat = material(0x8cc1ca,{metalness:.12,roughness:.12,transparent:true,opacity:.13,depthWrite:false,side:THREE.DoubleSide});
for (let x=-3.6;x<=3.61;x+=1.2) {
  box(lab,[.055,2.42,.09],[x,1.55,-3.32],M.steel,{metalness:.8,roughness:.26});
}
box(lab,[9.3,.12,.12],[0,2.8,-3.42],M.brass,{metalness:.72,roughness:.3});
// Glass side panels and roof beams.
for (const side of [-1,1]) {
  const x=side*4.5;
  for (let z=-2.5;z<=2.6;z+=1.7) {
    const pane=box(lab,[.035,1.95,1.55],[x,1.5,z],0x7cb6c2,{mat:glassMat,cast:false,receive:false});
    box(lab,[.08,2.45,.08],[x,1.52,z-.82],M.steel,{metalness:.75,roughness:.3});
    box(lab,[.08,2.45,.08],[x,1.52,z+.82],M.steel,{metalness:.75,roughness:.3});
  }
}
for (let x=-4.4;x<=4.41;x+=2.2) {
  box(lab,[.13,.14,6.8],[x,2.86,0],M.gunmetal,{metalness:.7,roughness:.32});
  box(lab,[.12,.14,.12],[x,2.83,-3.2],M.brass,{metalness:.8,roughness:.24});
}
// Cleanroom pod, raised floor grates and air handling.
box(lab,[4.35,2.05,3.15],[-2.2,1.3,-1.45],0xd4dcda,{metalness:.15,roughness:.4});
box(lab,[4.4,.08,3.2],[-2.2,.35,-1.45],0x9ca9aa,{metalness:.45,roughness:.42});
const cleanGlass=material(0x9bd5de,{metalness:.1,roughness:.12,transparent:true,opacity:.16,side:THREE.DoubleSide,depthWrite:false});
for (const [x,z,w,d] of [[-4.34,-1.45,.06,3.1],[-.04,-1.45,.06,3.1],[-2.2,-3.0,4.3,.06],[-2.2,.1,4.3,.06]]) {
  box(lab,[w,1.85,d],[x,1.37,z],0x86c3ca,{mat:cleanGlass,cast:false,receive:false});
}
for (const x of [-4.3,-.1]) for(const z of [-2.9,.05]) box(lab,[.09,2,.09],[x,1.4,z],M.white,{metalness:.35,roughness:.4});
for (let i=0;i<8;i++) {
  box(lab,[.38,.025,.38],[-3.85+(i%4)*1.03,.43,-2.7+Math.floor(i/4)*2.45],M.steel,{metalness:.62,roughness:.32});
}
// Internal partition for the control room.
box(lab,[.09,2.3,3.0],[1.35,1.45,1.55],M.steel,{metalness:.5,roughness:.38});
box(lab,[.07,1.8,2.25],[1.4,1.55,1.45],0x6f9ca8,{mat:glassMat,cast:false,receive:false});
for (let i=0;i<3;i++) {
  box(lab,[.7,.07,.45],[2.5,.58,.35+i*.85],M.gunmetal,{metalness:.68,roughness:.3});
  box(lab,[.62,.36,.025],[2.5,.82,.16+i*.85],0x142932,{metalness:.25,roughness:.18});
  for(let j=0;j<4;j++) sphere(lab,.025,[2.28+j*.14,1.05,.14+i*.85],M.blue,{emissive:0x168db9,emissiveIntensity:.8,cast:false});
}
// Ceiling luminaires (dialed back for the engine's bloom pass).
for (let i=0;i<5;i++) {
  const l=box(lab,[1.15,.045,.12],[-3.5+i*1.7,2.68,-2.55],0xc6e8ed,{emissive:0x85c7d7,emissiveIntensity:.45,metalness:.1,roughness:.25});
  l.material.emissiveIntensity=.5;
}

// Wafer fabrication zone and robotic assembly.
const fab = revealGroup(10.7,17.1,[-6.3,0,2.35]);
box(fab,[3.55,.22,2.35],[0,.33,0],0x39464d,{metalness:.55,roughness:.42});
box(fab,[.16,1.48,.16],[-1.45,1.12,-.86],M.steel); box(fab,[.16,1.48,.16],[1.45,1.12,-.86],M.steel);
box(fab,[3.0,.13,.22],[0,1.84,-.86],M.gunmetal,{metalness:.8,roughness:.27});
// Wafer carrier and silicon wafer.
cyl(fab,.9,.9,.13,[-.5,.53,.15],0x53636a,{metalness:.7,roughness:.28});
cyl(fab,.77,.77,.025,[-.5,.61,.15],0x9daeb1,{metalness:.55,roughness:.24});
cyl(fab,.65,.65,.018,[-.5,.63,.15],0x2a667b,{metalness:.3,roughness:.18});
for (let r=0;r<6;r++) for(let c=0;c<6;c++) {
  box(fab,[.16,.008,.16],[-.5-.42+(c*.168),.646,.15-.42+r*.168],0x6c9eac,{metalness:.4,roughness:.21});
}
for(let r=0;r<3;r++) for(let c=0;c<3;c++) {
  box(fab,[.05,.012,.05],[-.5-.28+c*.28,.66,.15-.28+r*.28],M.brass,{metalness:.8,roughness:.22});
}
// Process chamber.
cyl(fab,.62,.62,1.15,[.95,1.06,-.2],M.steel,{metalness:.76,roughness:.28});
cyl(fab,.66,.66,.13,[.95,1.65,-.2],M.copper,{metalness:.86,roughness:.23});
cyl(fab,.62,.62,.09,[.95,.48,-.2],M.gunmetal,{metalness:.7,roughness:.3});
const chamberGlass=material(0x72b5c3,{metalness:.12,roughness:.12,transparent:true,opacity:.18,depthWrite:false});
cyl(fab,.56,.56,.8,[.95,1.08,-.2],0x79c4d2,{mat:chamberGlass,cast:false,receive:false});
for(let i=0;i<4;i++) box(fab,[.18,.15,.25],[.95+Math.cos(i*Math.PI/2)*.7,.9,-.2+Math.sin(i*Math.PI/2)*.7],M.gunmetal,{metalness:.7});
// Two articulated robotic arms.
const robotArms=[];
function makeRobotArm(parent, points, color = M.steel) {
  const pivot=new THREE.Group();pivot.position.set(...points[0]);parent.add(pivot);
  const local=points.map(p=>[p[0]-points[0][0],p[1]-points[0][1],p[2]-points[0][2]]);
  for(let i=0;i<local.length-1;i++) {
    rodBetween(pivot,local[i],local[i+1],i===0?.105:.07,color,{metalness:.78,roughness:.25});
    sphere(pivot,i===0?.15:.12,local[i+1],M.copper,{metalness:.83,roughness:.22});
  }
  sphere(pivot,.19,[0,0,0],M.gunmetal,{metalness:.75,roughness:.28});
  const end=local[local.length-1]; rodBetween(pivot,end,[end[0],end[1]-.23,end[2]],.025,M.brass,{metalness:.9,roughness:.2});
  robotArms.push({g:pivot,phase:robotArms.length*1.65});
  return pivot;
}
makeRobotArm(fab,[[-1.45,.55,.88],[-1.2,1.3,.8],[-.65,1.55,.38],[-.25,1.0,.25]],M.silver);
makeRobotArm(fab,[[1.25,.55,.9],[1.2,1.25,.7],[.55,1.5,.15],[.1,1.02,.12]],M.steel);
for(let i=0;i<5;i++) {
  const led=sphere(fab,.028,[1.55,.45+i*.07,-.65],M.green,{emissive:0x1d986f,emissiveIntensity:1});
  glowObjects.push({mesh:led,phase:i*.7,intensity:.8});
}
// Tiny lab technician silhouettes in cleanroom.
function technician(parent,x,z,scale=1) {
  const g=new THREE.Group(); g.position.set(x,0,z); parent.add(g);
  cyl(g,.12*scale,.14*scale,.48*scale,[0,.78*scale,0],0xced8d9,{metalness:.08,roughness:.62,segments:16});
  sphere(g,.12*scale,[0,1.08*scale,0],0xd7e2e4,{metalness:.08,roughness:.35});
  sphere(g,.125*scale,[0,1.1*scale,0],0x8fc2ce,{metalness:.1,roughness:.2,transparent:true,opacity:.45});
  rodBetween(g,[-.1*scale,.9*scale,0],[-.23*scale,.67*scale,.02],.035*scale,0xb5c4c8);
  rodBetween(g,[.1*scale,.9*scale,0],[.22*scale,.68*scale,-.03],.035*scale,0xb5c4c8);
  rodBetween(g,[-.06*scale,.55*scale,0],[-.08*scale,.16*scale,.02],.045*scale,0x87989f);
  rodBetween(g,[.06*scale,.55*scale,0],[.08*scale,.16*scale,-.02],.045*scale,0x87989f);
  return g;
}
const tech1=technician(lab,-3.7,.8,.72), tech2=technician(lab,.5,2.25,.7), tech3=technician(fab,.3,.85,.67);

// Chip transport: small package travels from the fab line to the refrigerator cold stage.
const chipCarrier = new THREE.Group(); root.add(chipCarrier);
box(chipCarrier,[.85,.13,.72],[0,0,0],0x343d43,{metalness:.68,roughness:.3});
box(chipCarrier,[.48,.06,.42],[0,.095,0],0x101b23,{metalness:.54,roughness:.22});
box(chipCarrier,[.31,.025,.27],[0,.14,0],0x2d8195,{metalness:.45,roughness:.25});
for(let i=0;i<6;i++) for(let j=0;j<6;j++) {
  box(chipCarrier,[.025,.012,.025],[-.12+j*.048,.16,-.1+i*.04],M.brass,{metalness:.9,roughness:.19});
}
for(let k=0;k<4;k++) box(chipCarrier,[.07,.02,.025],[-.32+k*.21,.19,-.24],M.silver,{metalness:.85,roughness:.23});
chipCarrier.visible=false;

// A raised cryogenic service bay frames the refrigerator as the laboratory centerpiece.
const cryoBay = revealGroup(19.2,29.3,[2.5,0,-.15]);
box(cryoBay,[4.7,.16,5.0],[0,.1,0],0x38454d,{metalness:.62,roughness:.42});
box(cryoBay,[4.45,.045,4.75],[0,.205,0],0x202c34,{metalness:.28,roughness:.6});
for(const x of [-2.05,2.05]) for(const z of [-2.15,2.15]) {
  box(cryoBay,[.12,3.7,.12],[x,2.05,z],M.steel,{metalness:.8,roughness:.28});
  box(cryoBay,[.2,.12,.2],[x,3.9,z],M.brass,{metalness:.85,roughness:.22});
}
for(const z of [-2.15,2.15]) box(cryoBay,[4.15,.12,.12],[0,3.9,z],M.gunmetal,{metalness:.82,roughness:.28});
for(const x of [-2.05,2.05]) box(cryoBay,[.12,.12,4.25],[x,3.9,0],M.gunmetal,{metalness:.82,roughness:.28});
for(let i=0;i<5;i++) {
  box(cryoBay,[.045,.04,4.1],[-1.45+i*.72,3.78,0],M.copper,{metalness:.84,roughness:.23});
}
for(let i=0;i<6;i++) {
  const a=i/6*Math.PI*2;
  rodBetween(cryoBay,[Math.cos(a)*1.8,.26,Math.sin(a)*1.8],[Math.cos(a)*1.8,.52,Math.sin(a)*1.8],.023,M.brass,{metalness:.9,roughness:.22});
}

// Dilution refrigerator: stacked thermal stages, central cold plate, suspension and wiring.
const fridge = revealGroup(21.7,29.3,[2.5,0,-.15]);
// Heavy base, feet and outer support frame.
cyl(fridge,1.14,1.24,.3,[0,.25,0],M.gunmetal,{metalness:.83,roughness:.25});
cyl(fridge,1.06,1.12,.1,[0,.44,0],M.copper,{metalness:.9,roughness:.22});
for(let i=0;i<4;i++) {
  const a=i*Math.PI/2+Math.PI/4, x=Math.cos(a)*.95,z=Math.sin(a)*.95;
  rodBetween(fridge,[x,.4,z],[x*1.04,4.5,z*1.04],.045,M.steel,{metalness:.88,roughness:.22});
  cyl(fridge,.09,.09,.16,[x,.22,z],M.brass,{metalness:.85,roughness:.24});
}
// Vacuum-can shell is translucent so the thermal architecture remains visible.
const vacuumMat=material(0x8bbdc5,{metalness:.25,roughness:.14,transparent:true,opacity:.105,side:THREE.DoubleSide,depthWrite:false});
cyl(fridge,.91,.91,3.92,[0,2.47,0],0x82b9c3,{mat:vacuumMat,cast:false,receive:false,segments:64});
const fridgeBoltPositions=[];
for(const y of [.57,4.39]) {
  cyl(fridge,1.03,1.03,.16,[0,y,0],M.copper,{metalness:.9,roughness:.21});
  torus(fridge,1.02,.045,[0,y+.085,0],M.brass,{metalness:.93,roughness:.2});
  for(let i=0;i<16;i++) { const a=i*Math.PI/8; fridgeBoltPositions.push([Math.cos(a)*.91,y+.09,Math.sin(a)*.91]); }
}
instanceMesh(fridge, sphereGeometry(.035), material(M.chrome,{metalness:.9,roughness:.18}), fridgeBoltPositions, { cast: true, receive: true });
// Central suspension and thermal plates from room temperature to millikelvin.
cyl(fridge,.075,.075,4.05,[0,2.48,0],M.chrome,{metalness:.9,roughness:.18,segments:24});
const thermalStages=[
  {y:3.72,r:.7,c:M.brass},{y:3.02,r:.59,c:M.copper2},{y:2.33,r:.49,c:M.silver},
  {y:1.67,r:.38,c:M.copper},{y:1.1,r:.29,c:M.chrome},{y:.72,r:.22,c:M.brass}
];
thermalStages.forEach((s,i)=>{
  cyl(fridge,s.r,s.r,.09,[0,s.y,0],s.c,{metalness:.91,roughness:.2,segments:48});
  torus(fridge,s.r-.015,.025,[0,s.y+.05,0],i>2?M.blue:M.brass,{metalness:.84,roughness:.21});
  for(let j=0;j<4;j++) {
    const a=j*Math.PI/2+Math.PI/4, r=s.r*.76;
    rodBetween(fridge,[Math.cos(a)*r,s.y+.05,Math.sin(a)*r],[Math.cos(a)*r*.96,s.y+.24,Math.sin(a)*r*.96],.018,M.steel,{metalness:.86,roughness:.24});
  }
});
// Processor package bolted to the lowest stage.
box(fridge,[.48,.055,.42],[0,.56,0],0x121b23,{metalness:.68,roughness:.25});
box(fridge,[.31,.025,.27],[0,.603,0],0x2a8299,{metalness:.5,roughness:.22});
const processorBoltPositions=[];
for(let i=0;i<7;i++) for(let j=0;j<7;j++) processorBoltPositions.push([-.11+j*.036,.62,-.09+i*.03]);
instanceMesh(fridge, boxGeometry([.024,.012,.024]), material(M.brass,{metalness:.92,roughness:.17}), processorBoltPositions, { cast: true, receive: true });
for(const side of [-1,1]) {
  lineTube(fridge,[[side*.28,4.2,.18],[side*.48,3.7,.35],[side*.57,3.0,.4],[side*.4,2.4,.25],[side*.24,.8,.08]],.025,0xd18d59,{metalness:.78,roughness:.24});
  lineTube(fridge,[[side*.35,4.1,-.25],[side*.68,3.6,-.4],[side*.66,2.4,-.36],[side*.35,1.4,-.2]],.018,0x78949d,{metalness:.78,roughness:.24});
}
// Top vacuum cap, service ports and cold-head assembly.
cyl(fridge,.38,.48,.34,[0,4.62,0],M.gunmetal,{metalness:.82,roughness:.25});
cyl(fridge,.25,.25,.48,[0,4.98,0],M.steel,{metalness:.85,roughness:.2});
cyl(fridge,.16,.2,.3,[0,5.34,0],M.copper,{metalness:.9,roughness:.2});
for(let i=0;i<6;i++) {
  const a=i*Math.PI/3;
  cyl(fridge,.045,.045,.44,[Math.cos(a)*.36,4.8,Math.sin(a)*.36],M.brass,{metalness:.92,roughness:.22});
}
// Side service manifold and vacuum pump canisters.
for(let side of [-1,1]) {
  cyl(fridge,.18,.18,.62,[side*1.02,1.1,0],M.steel,{metalness:.85,roughness:.22});
  torus(fridge,.18,.025,[side*1.02,.83,0],M.copper,{metalness:.9,roughness:.2});
  lineTube(fridge,[[side*.83,1.35,0],[side*1.25,1.35,.2],[side*1.3,1.75,.28],[side*.85,2.0,.2]],.035,M.copper,{metalness:.82,roughness:.22});
}
for(let i=0;i<5;i++) {
  const x=-.68+i*.34;
  lineTube(fridge,[[x,4.2,.72],[x*1.1,4.45,1.05],[x*1.15,4.8,1.15]],.018,i%2?0x9dbac0:0xc38d5e,{metalness:.82,roughness:.24});
}
// Cooling-status lamps around the base.
const coolingRing=torus(fridge,1.16,.022,[0,.47,0],0x53c9ed,{emissive:0x38b9e8,emissiveIntensity:0,metalness:.3,roughness:.25});
for(let i=0;i<16;i++) {
  const a=i*Math.PI/8, led=sphere(fridge,.03,[Math.cos(a)*1.17,.48,Math.sin(a)*1.17],M.blue,{emissive:0x43bce4,emissiveIntensity:0,metalness:.1,roughness:.2}); glowObjects.push({mesh:led,phase:i*.34,intensity:1.1});
}

// Classical microwave control and readout racks.
const racks = revealGroup(33.7,40.5,[7.0,0,.2]);
const rackLedGreen=[], rackLedBlue=[];
for(let n=0;n<3;n++) {
  const x=(n-1)*1.12;
  box(racks,[.88,2.65,.78],[x,1.42,-1.45],0x222e37,{metalness:.7,roughness:.3});
  box(racks,[.78,2.52,.045],[x,1.43,-1.03],0x111b23,{metalness:.35,roughness:.26});
  for(let k=0;k<6;k++) {
    box(racks,[.65,.055,.05],[x, .48+k*.35,-.985],0x56656d,{metalness:.78,roughness:.28});
    for(let j=0;j<5;j++) ((j+k)%3===0?rackLedGreen:rackLedBlue).push([x-.26+j*.13,.54+k*.35,-.947]);
  }
  box(racks,[.12,.12,.1],[x-.29,2.7,-.94],M.amber,{emissive:0x894314,emissiveIntensity:.35});
}
instanceMesh(racks, sphereGeometry(.022), material(M.green,{emissive:0x1c8b68,emissiveIntensity:.7}), rackLedGreen, { cast: false, receive: true });
instanceMesh(racks, sphereGeometry(.022), material(M.blue,{emissive:0x188bb8,emissiveIntensity:.7}), rackLedBlue, { cast: false, receive: true });
// Signal generator bench and oscilloscopes.
box(racks,[3.65,.16,1.15],[0,.5,1.15],M.gunmetal,{metalness:.72,roughness:.32});
const scopeLedGreen=[], scopeLedBlue=[];
for(let i=0;i<4;i++) {
  box(racks,[.72,.52,.46],[-1.32+i*.88,.87,1.15],0x35424b,{metalness:.7,roughness:.28});
  box(racks,[.62,.32,.025],[-1.32+i*.88,1.06,.91],0x0b1c25,{metalness:.2,roughness:.2});
  for(let j=0;j<5;j++) (j%2?scopeLedGreen:scopeLedBlue).push([-1.53+i*.88+j*.1,.85,.89]);
  cyl(racks,.045,.045,.08,[-1.55+i*.88,.75,.9],M.brass,{metalness:.9,roughness:.2,rot:[Math.PI/2,0,0]});
}
instanceMesh(racks, sphereGeometry(.025), material(M.green,{emissive:0x177ca0,emissiveIntensity:.65}), scopeLedGreen, { cast: false, receive: true });
instanceMesh(racks, sphereGeometry(.025), material(M.blue,{emissive:0x177ca0,emissiveIntensity:.65}), scopeLedBlue, { cast: false, receive: true });
// Microwave and readout lines leave the dilution fridge and return to the racks.
const controlCables = revealGroup(33.8,41.2);
const cableColors=[0xd9a66c,0x80b9c6,0x708eaa,0xc9d2d3,0x69cbe8,0xa77b5d,0x87979b];
const cableCurves=[];
for(let i=0;i<12;i++) {
  const side=i%2?1:-1, z=-.7+(i%6)*.28, endZ=-.7+Math.floor(i/2)*.23;
  const pts=[[2.7+side*.22,4.1-(i%4)*.3,z],[3.3+side*.55,4.35-(i%3)*.25,z+.15],[4.1+side*.45,3.9-(i%4)*.25,1.2],[5.1,3.2-(i%3)*.22,1.0],[5.8,2.4-(i%4)*.22,endZ],[6.1,1.9-(i%3)*.24,endZ]];
  const c=lineTube(controlCables,pts,.014+(i%3)*.003,cableColors[i% cableColors.length],{metalness:.78,roughness:.24,segments:36}); cableCurves.push(c.curve);
}
for(let i=0;i<5;i++) {
  const pts=[[6.0,1.3+i*.12,1.45],[5.2,1.6+i*.11,2.15],[4.2,1.7+i*.1,2.65],[3.0,1.35+i*.12,2.8],[2.3,.9+i*.1,1.1]];
  const c=lineTube(controlCables,pts,.022,i%2?M.copper:M.blue,{metalness:.72,roughness:.23}); cableCurves.push(c.curve);
}

// Hybrid HPC rack and classical orchestration station.
const hpc = revealGroup(50.7,56.5,[7.15,0,3.65]);
box(hpc,[3.25,.2,2.05],[0,.26,0],0x303d45,{metalness:.68,roughness:.4});
const hpcLedGreen=[], hpcLedBlue=[];
for(let i=0;i<3;i++) {
  const x=-1.05+i*1.05;
  box(hpc,[.9,2.25,1.1],[x,1.48,-.18],0x17232b,{metalness:.78,roughness:.25});
  box(hpc,[.8,2.05,.08],[x,1.5,.39],0x2c3d47,{metalness:.62,roughness:.3});
  for(let k=0;k<9;k++) {
    box(hpc,[.64,.055,.035],[x,.58+k*.2,.445],0x65777e,{metalness:.75,roughness:.27});
    for(let j=0;j<6;j++) (j%3===0?hpcLedGreen:hpcLedBlue).push([x-.22+j*.09,.62+k*.2,.47]);
  }
  box(hpc,[.22,.12,.04],[x,2.4,.45],M.blue,{emissive:0x168eae,emissiveIntensity:.7});
}
instanceMesh(hpc, sphereGeometry(.018), material(M.green,{emissive:0x167da0,emissiveIntensity:.8}), hpcLedGreen, { cast: false, receive: true });
instanceMesh(hpc, sphereGeometry(.018), material(M.blue,{emissive:0x167da0,emissiveIntensity:.8}), hpcLedBlue, { cast: false, receive: true });
box(hpc,[2.9,.08,.72],[0,.44,1.25],M.gunmetal,{metalness:.65,roughness:.35});
for(let i=0;i<3;i++) {
  box(hpc,[.74,.44,.05],[-.78+i*.78,.72,.93],0x0d1b25,{metalness:.18,roughness:.2});
  box(hpc,[.66,.35,.01],[-.78+i*.78,.73,.895],0x1a5870,{emissive:0x0a3b50,emissiveIntensity:.7,metalness:.22,roughness:.18});
}
const hybridCable = revealGroup(50.8,56.8);
const hybridLine = lineTube(hybridCable,[[7.0,2.1,2.0],[7.7,2.6,3.1],[6.5,3.7,4.0],[4.6,3.2,3.0],[3.5,2.7,1.0],[2.8,2.0,.2]],.032,0x53c6e7,{metalness:.7,roughness:.2,emissive:0x208fb2,emissiveIntensity:.2});

// Qubit visualization is an abstract probability/state visualization around the processor.
const quantum = revealGroup(39.8,45.4,[2.5,.84,-.15]);
const qubitPositions=[];
for(let i=0;i<7;i++) {
  const a=i/7*Math.PI*2, r=i===0?0:.57, x=Math.cos(a)*r,z=Math.sin(a)*r;
  qubitPositions.push([x, .02+(i%3)*.04,z]);
}
// Layered translucent probability envelopes, never atomic-orbit icons.
for(let i=0;i<5;i++) {
  const a=i*Math.PI*.4;
  const cloud=sphere(quantum,.27,[Math.cos(a)*.32,.08,Math.sin(a)*.32],0x52cbe9,{transparent:true,opacity:.14,depthWrite:false,metalness:.05,roughness:.18,emissive:0x17789f,emissiveIntensity:.32,widthSegments:24,heightSegments:16});
  cloud.scale.set(1.0,.72,1.55); spinObjects.push({mesh:cloud,axis:'y',speed:(i%2?.28:-.2),phase:i*.7,scale:true});
}
for(let i=0;i<qubitPositions.length;i++) {
  const p=qubitPositions[i];
  const halo=torus(quantum,.115,.009,[p[0],p[1],p[2]],0x77ddf3,{emissive:0x39bade,emissiveIntensity:.45,metalness:.2,roughness:.2});
  halo.rotation.set(Math.PI/2 + .4, i*.4, .25);
  const node=sphere(quantum,.075,[p[0],p[1],p[2]],0xafd9e1,{metalness:.34,roughness:.18,emissive:0x2ea8cb,emissiveIntensity:.55});
  glowObjects.push({mesh:node,phase:i*.8,intensity:.9});
  const probability=sphere(quantum,.19,[p[0],p[1]+.02,p[2]],0x69d7f0,{transparent:true,opacity:.12,depthWrite:false,metalness:.05,roughness:.2,emissive:0x227eae,emissiveIntensity:.25});
  probability.scale.set(.7,.55,1.25); spinObjects.push({mesh:probability,axis:'y',speed:.35+(i%3)*.07,phase:i*.5,scale:true});
}
// Correlation web between the abstract qubit nodes.
const entanglePairs=[[0,1],[0,2],[0,4],[1,3],[2,5],[3,6],[4,5],[5,6],[1,6]];
const entangleCurves=[];
const shaderClouds=[];
const probabilityShader = new THREE.ShaderMaterial({
  transparent:true, depthWrite:false, side:THREE.DoubleSide,
  uniforms:{uTime:{value:0},uColor:{value:new THREE.Color(0x62cdeb)},uOpacity:{value:.24}},
  vertexShader:`varying vec3 vN; varying vec3 vP; void main(){ vN=normalize(normalMatrix*normal); vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader:`uniform float uTime; uniform vec3 uColor; uniform float uOpacity; varying vec3 vN; varying vec3 vP; void main(){ float wave=0.5+0.5*sin(vP.x*13.0+vP.z*9.0+uTime*1.6); float edge=pow(1.0-abs(normalize(vN).z),1.6); float alpha=uOpacity*(0.38+0.42*wave+0.55*edge); gl_FragColor=vec4(uColor,alpha); }`
});
const shaderEnvelope=addMesh(quantum,new THREE.SphereGeometry(.62,32,24),probabilityShader,[0,.08,0],[0,0,0],false,false);
shaderEnvelope.scale.set(1.18,.78,.9); shaderClouds.push(probabilityShader);
for(let i=0;i<entanglePairs.length;i++) {
  const [a,b]=entanglePairs[i], p=qubitPositions[a], q=qubitPositions[b];
  const curve=new THREE.QuadraticBezierCurve3(new THREE.Vector3(...p),new THREE.Vector3((p[0]+q[0])*.5,.34+(i%3)*.08,(p[2]+q[2])*.5),new THREE.Vector3(...q));
  addMesh(quantum,new THREE.TubeGeometry(curve,24,.009,5,false),material(0x54b8d5,{transparent:true,opacity:.35,emissive:0x195d7c,emissiveIntensity:.55,depthWrite:false}),[0,0,0],[0,0,0],false,false);
  entangleCurves.push(curve);
  addPulse(quantum,curve,0xa5edfa,.15+i*.014,i*.13,2,.025);
}
// Gate pulses and interference rings are visible only in the operations chapter.
const operations = revealGroup(44.8,52.3,[2.5,.86,-.15]);
const gateRings=[];
for(let i=0;i<4;i++) {
  const r=.26+i*.17;
  const ring=torus(operations,r,.012,[0,.06+i*.025,0],i%2?0x8eddee:0xd9a36c,{emissive:i%2?0x278cac:0x83521d,emissiveIntensity:.75,transparent:true,opacity:.75,depthWrite:false});
  ring.rotation.set(Math.PI/2 + i*.38,0,i*.22); gateRings.push(ring);
  spinObjects.push({mesh:ring,axis:'y',speed:(i%2?-.4:.35),phase:i*.8});
}
const interference=[];
for(let i=0;i<7;i++) {
  const ring=torus(operations,.3+i*.11,.007,[0,.02,0],0x71d2e8,{emissive:0x267c9d,emissiveIntensity:.8,transparent:true,opacity:.3,depthWrite:false});
  ring.scale.set(1,1,.62); interference.push(ring);
}
// Readout pulses: tiny signal traces and a bank of recorded outcomes.
const readout = revealGroup(46.0,55.8,[2.7,.18,-.15]);
for(let i=0;i<7;i++) {
  const z=-.58+i*.19;
  const pts=[[-.5,.07,z],[-.3,.07,z],[ -.22,.15,z],[ -.12,.15,z],[ -.06,.03,z],[.02,.03,z],[.12,.13,z],[.2,.13,z],[.28,.07,z],[.48,.07,z]];
  const c=lineTube(readout,pts,.009,i%2?0x6ed9e7:0xd4a16d,{metalness:.2,roughness:.3,emissive:i%2?0x1e9ab8:0x8c4c19,emissiveIntensity:.55});
  addPulse(readout,c.curve,i%2?0x75e3f4:0xf0c18c,.35,i*.1,2,.018);
}
for(let i=0;i<7;i++) {
  const bar=box(readout,[.09,.05,.09],[.66,.05,-.55+i*.18],0x58d3e8,{emissive:0x207e9a,emissiveIntensity:.2,metalness:.22,roughness:.3});
  bar.userData.readout=i;
}

// Supporting architectural details: ducts, floor slots, service trunks and exterior steps.
const services = revealGroup(6.5,14.0,[-4.7,0,-.15]);
for(let i=0;i<4;i++) {
  box(services,[.22,.22,5.4],[-3.9+i*.45,2.95,-.2],M.gunmetal,{metalness:.8,roughness:.32});
  for(let z=-2.5;z<2.8;z+=.55) box(services,[.26,.035,.08],[-3.9+i*.45,3.08,z],M.brass,{metalness:.8,roughness:.25});
}
for(let i=0;i<8;i++) {
  box(services,[.055,.035,1.3],[-1.2+i*.33,.32,2.6],M.steel,{metalness:.78,roughness:.3});
}
// External power / cooling utility units near the rear edge.
const utilities = revealGroup(5.2,14.5,[-8.75,0,-4.0]);
for(let i=0;i<3;i++) {
  box(utilities,[.8,1.1,.72],[i*1.0,.7,0],0x45535b,{metalness:.72,roughness:.34});
  box(utilities,[.66,.08,.58],[i*1.0,1.29,0],M.steel,{metalness:.84,roughness:.24});
  for(let j=0;j<5;j++) box(utilities,[.045,.65,.06],[i*1.0-.25+j*.12,.68,.38],0x202d35,{metalness:.42,roughness:.42});
  sphere(utilities,.045,[i*1.0,.95,.42],M.green,{emissive:0x167d5c,emissiveIntensity:.9});
}

// Connecting luminous data flows between cryostat, control racks and HPC station.
const dataFlow = revealGroup(44.6,56.8);
const dataCurves=[];
for(let i=0;i<5;i++) {
  const z=-.35+i*.22;
  const c=lineTube(dataFlow,[[3.1,1.1,z],[4.1,1.25,z+.35],[4.8,1.15,1.3],[5.7,1.4,2.0],[6.5,1.2,2.9],[7.0,1.3,3.45]],.016,i%2?0x4dc9e8:0xd5a36d,{metalness:.45,roughness:.22,emissive:i%2?0x218cb2:0x78501f,emissiveIntensity:.22});
  dataCurves.push(c.curve); addPulse(dataFlow,c.curve,i%2?0x66e0f6:0xf0bb7a,.2,i*.17,3,.026);
}

// Tiny walking motion in the lab, procedural and intentionally subtle.
const techMotion=[{g:tech1,x:-3.7,z:.8,phase:0},{g:tech2,x:.5,z:2.25,phase:2.1},{g:tech3,x:.3,z:.85,phase:4.2}];

// Add a few cleanroom work lights and a subtle perimeter beacon on the diorama.
const beacons=[];

  // Master-timeline update: everything is a pure function of t (seconds, 0..60).
  function update(t){
  const reset=1; // loop-tail dissolve is owned by the master engine
  for(const g of [site,lab,fab,cryoBay,fridge,racks,controlCables,hpc,quantum,operations,readout,services,utilities,hybridCable,dataFlow]) {
    const {start,end}=g.userData.reveal;let p=g===site?1:smooth(start,end,t);
    if(g!==site)p*=reset;
    /* Grow from the floor only (Y): uniform scaling would lift/shrink the
       footprint and distort the floor-aligned groups mid-reveal. */
    g.scale.set(1, Math.max(.0001,p), 1);
    g.visible=p>.001;
  }
  // Processor carrier moves from wafer bench to the cold-stage mount.
  const chipP=smooth(17,21.5,t),chipEnd=smooth(23.5,25,t);
  chipCarrier.visible=t>16.5&&t<59.3;
  chipCarrier.position.set(lerp(-6.3,2.5,chipP),lerp(.72,.72,chipP)+Math.sin(chipP*Math.PI)*.65,lerp(2.5,-.15,chipP));
  chipCarrier.scale.setScalar((1-chipEnd)*reset+.0001);
  // Thermal stages cool sequentially; the core's blue light intensifies toward the base temperature.
  const cooling=smooth(28.8,34,t), operation=smooth(44.8,49,t);
  coldCoreLight.intensity= cooling*101.7*reset;
  coldCoreLight.position.set(2.5,.92,-.15);
  // key lighting follows the master sun (worldQLab apply)
  warmPractical.intensity=lerp(814,1036,.5+.5*Math.sin(t/60*Math.PI*2+1.1));
  // The engine sun already key-lights this world — the cool fill only accents.
  coolFill.intensity=1.2;
  
  if(coolingRing){coolingRing.material.emissiveIntensity=.05+cooling*.95;coolingRing.material.color.setHex(cooling>0.5?0x62dafa:0x947b64);}
  // State envelopes breathe, then pulse through the gate and measurement chapters.
  shaderClouds.forEach(m=>{m.uniforms.uTime.value=t;m.uniforms.uOpacity.value=.08+smooth(39.8,42,t)*.21;});
  spinObjects.forEach((o)=>{o.mesh.rotation[o.axis]=o.phase+t*o.speed*.006; if(o.scale){const v=1+.1*Math.sin(t*1.8+o.phase); if(o.mesh.userData.baseScale===undefined)o.mesh.userData.baseScale=o.mesh.scale.clone();o.mesh.scale.set(o.mesh.userData.baseScale.x*v,o.mesh.userData.baseScale.y*(2-v),o.mesh.userData.baseScale.z*v);}});
  glowObjects.forEach(o=>{const pulse=.45+.55*(.5+.5*Math.sin(t*3+o.phase));o.mesh.material.emissiveIntensity=o.intensity*pulse*(.35+cooling*.65);});
  pulseObjects.forEach(o=>{const local=clamp((t-o.start)/Math.max(.001,o.end-o.start),0,1);const p=(local*o.speed*5+o.phase+t*.11)%1;o.mesh.position.copy(o.curve.getPointAt(p));o.mesh.visible=t>39.8&&t<59.2&&reset>.05;});
  gateRings.forEach((r,i)=>{r.material.opacity=operation*(.45+.35*Math.sin(t*4+i));r.scale.setScalar(1+operation*.12*Math.sin(t*3+i));});
  interference.forEach((r,i)=>{r.material.opacity=operation*(.12+.32*(.5+.5*Math.sin(t*2+i*.8)));r.scale.set(1+operation*.22*Math.sin(t*2+i),1,0.62+operation*.13);});
  // Readout bars gradually resolve into recorded classical outcomes.
  readout.children.forEach(ch=>{if(ch.userData.readout!==undefined){const active=smooth(48.5,50.2,t);ch.scale.y=.25+active*(.45+.5*Math.abs(Math.sin(ch.userData.readout*5.7)));ch.material.emissiveIntensity=.15+active*.7;}});
  // Simulated technician movement and blinking status indicators.
  techMotion.forEach((o,i)=>{o.g.position.x=o.x+Math.sin(t*.42+o.phase)*.11*smooth(10,18,t);o.g.position.y=Math.sin(t*1.9+o.phase)*.012;o.g.rotation.y=Math.sin(t*.5+o.phase)*.08;});
  robotArms.forEach(a=>{a.g.rotation.y=Math.sin(t*.75+a.phase)*.105;a.g.rotation.z=Math.sin(t*1.1+a.phase)*.035;});
  beacons.forEach((b,i)=>b.material.emissiveIntensity=.15+.5*(.5+.5*Math.sin(t*2+i)));
  // Gentle warm-to-cool day/night shifts and subtle signal activity.
  dataFlow.visible=t>44.5&&t<59.2;





  }

  return { root, update, parts: { site, lab, fab, fridge, racks, hpc, quantum, operations, dataFlow } };
}