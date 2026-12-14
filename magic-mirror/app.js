/* Fast Eyes, magic window test page: head-coupled 3D with a webcam (Johnny Lee's Wii Remote demo, 2007, with a face
   model in place of the Wii Remote).
   Frame: the screen's plane in metres, origin at the webcam, x to the viewer's right, y up, z towards the viewer.
   The 3D camera sits at the viewer's eye point and looks straight into the screen through an off-axis frustum whose
   edges are the 3D view's edges on the physical screen (Kooima's generalized perspective projection, with the screen
   axis-aligned). Display only; nothing leaves the tab. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const $ = id => document.getElementById(id);
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35';
const IPD = 0.063;                   // m, between the iris centres (adult mean, about 63 mm)
const HEAD_BACK = 0.08;              // m, the head centre behind the eyes (turning the head moves the eyes about this much)
const DEFAULT_EYE_Z = 0.55;          // m, the view with nobody tracked: 55 cm in front of the window's middle
const RAW = 'https://raw.githubusercontent.com';
const SCENES = {
  bunny: { url: `${RAW}/mrdoob/three.js/r180/examples/models/draco/bunny.drc`, kind: 'drc', h: 0.6 },
  helmet: { url: `${RAW}/KhronosGroup/glTF-Sample-Assets/main/Models/DamagedHelmet/glTF-Binary/DamagedHelmet.glb`, kind: 'glb', h: 0.62 },
  duck: { url: `${RAW}/KhronosGroup/glTF-Sample-Assets/main/Models/Duck/glTF-Binary/Duck.glb`, kind: 'glb', h: 0.55 },
  toycar: { url: `${RAW}/KhronosGroup/glTF-Sample-Assets/main/Models/ToyCar/glTF-Binary/ToyCar.glb`, kind: 'glb', w: 0.8 },
  tokyo: { url: `${RAW}/mrdoob/three.js/r180/examples/models/gltf/LittlestTokyo.glb`, kind: 'glb', w: 0.8, anim: true },
  room: { url: '../scans/sample-room.splat', kind: 'splat' },
};

/* ---------- settings ---------- */
// the picture's width for recent MacBooks, from the screen's width in points (default scaling): 13.6" and 15.3" Air,
// 14.2" and 16.2" Pro; anything else: 34.5 cm until set by hand
const MAC_W = { 1470: 28.96, 1710: 32.63, 1512: 30.25, 1728: 34.56 };
const st = {
  scrCm: +(localStorage.getItem('mw.scrCm') || MAC_W[screen.width] || 34.5),
  hfov: +(localStorage.getItem('mw.hfov') || 76), camUp: +(localStorage.getItem('mw.camUp') || 0.6),
  gain: 1, smooth: 0.5, track: 'head',
};
$('scrCm').value = st.scrCm; $('hfov').value = st.hfov; $('camUp').value = st.camUp;
function setupSum() { $('setupSum').textContent = `${st.scrCm.toFixed(1)} cm wide${MAC_W[screen.width] && !localStorage.getItem('mw.scrCm') ? ' (a MacBook guess)' : ''}, camera ${st.hfov}° wide, ${st.camUp} cm above the picture`; }
setupSum();
for (const [id, k] of [['scrCm', 'scrCm'], ['hfov', 'hfov'], ['camUp', 'camUp']]) $(id).addEventListener('change', () => {
  const v = parseFloat($(id).value); if (!isFinite(v) || v <= 0) return; st[k] = v; localStorage.setItem(`mw.${k}`, String(v)); setupSum(); layoutDirty = true;
});
$('gain').addEventListener('input', () => { st.gain = +$('gain').value; $('gainV').textContent = st.gain.toFixed(2); });
$('smooth').addEventListener('input', () => { st.smooth = +$('smooth').value; filt = null; });
$('track').addEventListener('change', () => { st.track = $('track').value; filt = null; });
$('pipOn').addEventListener('change', () => { $('pip').hidden = !$('pipOn').checked || !lm; });

/* ---------- head tracking ---------- */
class OneEuro {                      // Casiez et al. 2012; t in seconds
  constructor(minCut, beta, dCut = 1) { this.minCut = minCut; this.beta = beta; this.dCut = dCut; this.x = null; this.dx = 0; this.t = 0; }
  f(x, t) {
    if (this.x === null) { this.x = x; this.t = t; return x; }
    const dt = Math.max(1e-3, t - this.t), al = c => 1 / (1 + 1 / (2 * Math.PI * c * dt));
    this.dx += al(this.dCut) * ((x - this.x) / dt - this.dx); this.x += al(this.minCut + this.beta * Math.abs(this.dx)) * (x - this.x); this.t = t; return this.x;
  }
}
let lm = null, filt = null, layoutDirty = true;
const H = { eye: null, raw: null, seen: -1e9, ms: NaN, yaw: 0, ipdPx: 0, frames: [], last: null, layout: '' };
const vid = $('vid');
async function startTracking() {
  $('go').disabled = true; $('msg').innerHTML = 'Loading the face model (MediaPipe, 3.8 MB) and asking for the camera…';
  try {
    const [stream, mp] = await Promise.all([
      navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } }, audio: false }),
      import(`${MP}/vision_bundle.mjs`)]);
    vid.srcObject = stream; await vid.play();
    const fs = await mp.FilesetResolver.forVisionTasks(`${MP}/wasm`);
    for (const delegate of ['GPU', 'CPU']) {
      try {
        lm = await mp.FaceLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: '../models/face_landmarker.task', delegate }, runningMode: 'VIDEO',
          numFaces: 1, outputFacialTransformationMatrixes: true, outputFaceBlendshapes: false,
          minFaceDetectionConfidence: 0.5, minFacePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
        H.delegate = delegate; break;
      } catch (e) { H.err = e.message || String(e); }
    }
    if (!lm) throw new Error(`the face model did not start: ${H.err}`);
    $('msg').hidden = true; $('go').textContent = 'Webcam on'; $('pip').hidden = !$('pipOn').checked; status(`Tracking your eyes (Face Landmarker on ${H.delegate === 'GPU' ? 'the GPU' : 'the CPU'}). Slide your head left and right.`);
    const loop = () => { onFrame(); vid.requestVideoFrameCallback ? vid.requestVideoFrameCallback(loop) : requestAnimationFrame(loop); };
    loop();
  } catch (e) {
    $('go').disabled = false; $('msg').hidden = false;
    $('msg').textContent = `Could not start: ${e.name === 'NotAllowedError' ? 'the camera was not allowed' : e.message || e}`;
  }
}
$('go').addEventListener('click', startTracking);
let lastTs = 0;
function onFrame() {
  if (!lm || !vid.videoWidth) return;
  let ts = performance.now(); if (ts <= lastTs) ts = lastTs + 1; lastTs = ts;
  const t0 = performance.now(), r = lm.detectForVideo(vid, ts);
  H.ms = performance.now() - t0; H.frames.push(t0); while (H.frames.length && t0 - H.frames[0] > 1000) H.frames.shift();
  const L = r.faceLandmarks && r.faceLandmarks[0];
  if (!L || L.length < 478) { H.last = null; return; }
  const W = vid.videoWidth, Hh = vid.videoHeight, a = L[468], b = L[473];
  const ax = a.x * W, ay = a.y * Hh, bx = b.x * W, by = b.y * Hh, ipdPx = Math.hypot(ax - bx, ay - by);
  // the face's forward axis from its pose matrix (MediaPipe's camera frame: x right, y up, z towards the viewer; the
  // canonical face looks along +z). Column- or row-major is told by where the translation (tens of cm away) sits.
  let fwd = [0, 0, -1];            // in the webcam's frame (x right, y down, z away from it): straight at the camera
  const M = r.facialTransformationMatrixes && r.facialTransformationMatrixes[0];
  if (M && M.data && M.data.length === 16) {
    const d = M.data, colMajor = Math.abs(d[14]) > Math.abs(d[11]);
    const z = colMajor ? [d[8], d[9], d[10]] : [d[2], d[6], d[10]], n = Math.hypot(...z) || 1;
    fwd = [z[0] / n, -z[1] / n, -z[2] / n];
    if (fwd[2] > 0) fwd = fwd.map(v => -v);                     // a face in view looks towards the camera (-z here), whatever the matrix's convention
  }
  const yaw = Math.atan2(fwd[0], -fwd[2]);
  const f = (W / 2) / Math.tan(st.hfov * Math.PI / 360);
  const zc = f * IPD * Math.max(0.5, Math.cos(yaw)) / ipdPx;    // the eye spacing shrinks as the head turns
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  let P = [(mx - W / 2) * zc / f, (my - Hh / 2) * zc / f, zc];  // between the eyes, in the webcam's frame
  if (st.track === 'head') P = [P[0] - fwd[0] * HEAD_BACK, P[1] - fwd[1] * HEAD_BACK, P[2] - fwd[2] * HEAD_BACK];
  const E = [-P[0], -P[1], P[2]];                                // the screen's frame: the camera faces you, so x and y turn round
  const tS = ts / 1000;
  if (!filt) { const s = st.smooth, mc = 0.3 + 2.7 * (1 - s), be = 1.5 + 6 * (1 - s); filt = [new OneEuro(mc, be), new OneEuro(mc, be), new OneEuro(mc * 0.6, be * 0.6)]; }
  H.raw = E; H.eye = E.map((v, i) => filt[i].f(v, tS)); H.seen = performance.now(); H.yaw = yaw; H.ipdPx = ipdPx;
  H.last = { L, W, H: Hh, ax, ay, bx, by };
}
$('cal').addEventListener('click', () => {
  if (!H.last || !(H.ipdPx > 0)) { status('No face in view yet: start the webcam and look at the screen.', true); return; }
  const W = vid.videoWidth, f = 0.5 * H.ipdPx / (IPD * Math.max(0.5, Math.cos(H.yaw)));
  st.hfov = +(2 * Math.atan(W / 2 / f) * 180 / Math.PI).toFixed(1); $('hfov').value = st.hfov; localStorage.setItem('mw.hfov', String(st.hfov)); setupSum();
  status(`Calibrated: the camera's field of view is ${st.hfov}° (from your eye spacing at 50 cm).`);
});
function status(t, bad) { $('status').textContent = t; $('status').style.color = bad ? 'var(--accent)' : ''; }

/* ---------- the screen and the window ---------- */
// the 3D view's rectangle on the physical screen, in metres, in the screen's frame (camera at the origin)
function windowRect() {
  const r = $('c3').getBoundingClientRect(), pxCm = screen.width / st.scrCm;
  const fsOn = document.fullscreenElement === $('stage');
  const vpLeft = fsOn ? 0 : (window.screenX - (screen.availLeft || 0)) + Math.max(0, (window.outerWidth - window.innerWidth) / 2);
  const vpTop = fsOn ? 0 : (window.screenY - (screen.availTop || 0)) + Math.max(0, window.outerHeight - window.innerHeight);
  const camX = screen.width / 2 - vpLeft, camY = -st.camUp * pxCm - vpTop;     // the camera in the page's CSS pixels
  const m = px => px / pxCm / 100;
  return { L: m(r.left - camX), R: m(r.right - camX), T: -m(r.top - camY), B: -m(r.bottom - camY), wPx: r.width, hPx: r.height };
}

/* ---------- three.js ---------- */
const canvas = $('c3');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x000000);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.9;
scene.add(new THREE.HemisphereLight(0xffffff, 0x222233, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(0.4, 1, 1); scene.add(sun);
const cam = new THREE.PerspectiveCamera(); cam.matrixAutoUpdate = true;
const tube = new THREE.Group(); scene.add(tube);
const objs = new THREE.Group(); scene.add(objs);
let rect = null, tubeKey = '', mixer = null, sceneName = 'tube', splat = null;
const clock = new THREE.Clock();

// Johnny Lee's box: the window's opening, white grid lines on black walls, D deep; targets (red and white rings) at
// several depths, a few in front of the glass, each with a thin line back to the far wall
function buildTube(R, targets) {
  tube.clear();
  const w = R.R - R.L, h = R.T - R.B, cx = (R.L + R.R) / 2, cy = (R.T + R.B) / 2, D = 1.1 * w, n = 10, step = w / n, pts = [];
  const L = R.L, Rr = R.R, T = R.T, B = R.B;
  for (let z = 0; z >= -D - 1e-6; z -= step) pts.push(L, B, z, Rr, B, z, Rr, B, z, Rr, T, z, Rr, T, z, L, T, z, L, T, z, L, B, z);   // rings
  for (let x = L; x <= Rr + 1e-6; x += step) pts.push(x, B, 0, x, B, -D, x, T, 0, x, T, -D, x, B, -D, x, T, -D);                    // floor, ceiling, back
  for (let y = B; y <= T + 1e-6; y += step) pts.push(L, y, 0, L, y, -D, Rr, y, 0, Rr, y, -D, L, y, -D, Rr, y, -D);                  // walls, back
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  tube.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xdfe6ee, transparent: true, opacity: 0.85 })));
  if (!targets) return;
  // the targets: places as fractions of the window (x, y in -0.5..0.5, z in widths; positive z is in front of the glass)
  const T9 = [[-0.30, 0.18, -0.85], [0.28, -0.20, -0.60], [-0.05, -0.05, -0.30], [0.32, 0.22, -0.95], [-0.32, -0.22, -0.45],
              [0.10, 0.25, 0.10], [-0.18, 0.05, 0.16], [0.18, -0.06, -0.15], [0.00, 0.30, -0.70]];
  const rad = 0.032 * w, ringM = [new THREE.MeshBasicMaterial({ color: 0xdc2626, side: THREE.DoubleSide }), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })];
  const lp = [];
  for (const [fx, fy, fz] of T9) {
    const x = cx + fx * w, y = cy + fy * h, z = fz * w, tg = new THREE.Group(); tg.position.set(x, y, z);
    for (let k = 0; k < 5; k++) { const r0 = rad * k / 5, r1 = rad * (k + 1) / 5;
      const m = new THREE.Mesh(k ? new THREE.RingGeometry(r0, r1, 40) : new THREE.CircleGeometry(r1, 40), ringM[(4 - k) % 2]); m.position.z = 0.0005 * (5 - k); tg.add(m); }
    tube.add(tg); lp.push(x, y, z, x, y, -D);
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  tube.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xffffff })));
}

// a model fitted behind the glass: its height (or width) a fraction of the window's, its front a few cm behind the screen
const gltf = new GLTFLoader(), draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/libs/draco/');
gltf.setDRACOLoader(draco);
let objFit = null;
async function loadScene(name) {
  sceneName = name; objs.clear(); mixer = null; objFit = null; tubeKey = '';
  if (splat) { scene.remove(splat.mesh); try { splat.mesh.dispose(); } catch (_) { /* gone */ } splat = null; }
  if (name === 'tube') { status(H.eye ? 'The tube with targets.' : 'The tube with targets. Start the webcam to look round it.'); return; }
  const S = SCENES[name]; status(`Loading ${$('scene').selectedOptions[0].textContent}…`);
  try {
    let root;
    if (S.kind === 'drc') {
      const geo = await new Promise((res, rej) => draco.load(S.url, res, undefined, rej)); geo.computeVertexNormals();
      root = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.55, metalness: 0.0 }));
    } else if (S.kind === 'glb') {
      const g = await gltf.loadAsync(S.url); root = g.scene;
      if (S.anim && g.animations.length) { mixer = new THREE.AnimationMixer(root); mixer.clipAction(g.animations[0]).play(); }
    } else if (S.kind === 'splat') {
      const { SparkRenderer, SplatMesh } = await import('@sparkjsdev/spark');
      if (!splatRenderer) { splatRenderer = new SparkRenderer({ renderer }); scene.add(splatRenderer); }
      const mesh = new SplatMesh({ url: S.url }); await mesh.initialized; scene.add(mesh); splat = { mesh };
      if (sceneName !== name) { scene.remove(mesh); return; }
      status('A room at quarter scale (1 m wide, 1 m deep): its open side just behind the screen. Move your head to see round the walls.');
      return;
    }
    if (sceneName !== name) return;                                // another scene was picked meanwhile
    const holder = new THREE.Group(); holder.add(root); objs.add(holder);
    const box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
    root.position.sub(ctr); objFit = { size, S, holder };
    status(`${$('scene').selectedOptions[0].textContent}: behind the glass, in the box.`);
  } catch (e) { status(`Could not load it: ${e.message || e}`, true); }
}
let splatRenderer = null;
$('scene').addEventListener('change', () => loadScene($('scene').value));

function place(R) {
  const key = [R.L, R.R, R.T, R.B].map(v => v.toFixed(4)).join(',') + sceneName;
  if (key !== tubeKey) { tubeKey = key; buildTube(R, sceneName === 'tube'); tube.visible = sceneName !== 'room' && sceneName !== 'tokyo'; }
  const w = R.R - R.L, h = R.T - R.B, cx = (R.L + R.R) / 2, cy = (R.T + R.B) / 2;
  if (objFit) {
    const { size, S, holder } = objFit, k = S.w ? S.w * w / size.x : S.h * h / size.y, d = size.z * k;
    holder.scale.setScalar(k); holder.position.set(cx, cy, -d / 2 - 0.03);
  }
  // the room (4 × 2.6 × 4 m, open at its z −0.5) at quarter scale: 1 m wide and deep, its open side 3 cm behind the glass,
  // its floor 30 cm below the window's middle (a 1.2 m eye height at that scale)
  if (splat) { const k = 0.25; splat.mesh.scale.setScalar(k); splat.mesh.position.set(cx, cy - 0.30, 0.5 * k - 0.03); }
}

/* ---------- the off-axis camera, every frame ---------- */
function frame() {
  requestAnimationFrame(frame);
  const r = canvas.getBoundingClientRect(); if (!(r.width > 0)) return;
  const dpr = Math.min(2, devicePixelRatio), pw = Math.round(r.width * dpr), ph = Math.round(r.height * dpr);
  if (canvas.width !== pw || canvas.height !== ph) renderer.setSize(r.width, r.height, false);
  rect = windowRect(); place(rect);
  const cx = (rect.L + rect.R) / 2, cy = (rect.T + rect.B) / 2;
  // the eye: tracked (with the parallax gain about the window's middle), else 55 cm in front of the middle; a lost face
  // eases back over half a second
  const lost = performance.now() - H.seen > 400, want = H.eye && !lost ? [cx + st.gain * (H.eye[0] - cx), cy + st.gain * (H.eye[1] - cy), Math.max(0.15, H.eye[2])] : [cx, cy, DEFAULT_EYE_Z];
  if (!frame.e) frame.e = want.slice();
  const k = H.eye && !lost ? 1 : 0.08; for (let i = 0; i < 3; i++) frame.e[i] += (want[i] - frame.e[i]) * k;
  const E = frame.e, n = 0.01, far = 60;
  cam.position.set(E[0], E[1], E[2]); cam.quaternion.identity(); cam.updateMatrixWorld();
  cam.projectionMatrix.makePerspective((rect.L - E[0]) * n / E[2], (rect.R - E[0]) * n / E[2], (rect.T - E[1]) * n / E[2], (rect.B - E[1]) * n / E[2], n, far);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  if (mixer) mixer.update(clock.getDelta()); else clock.getDelta();
  renderer.render(scene, cam);
  hud(E);
  pip();
  skFollow(E, cx, cy);
}
function hud(E) {
  const now = performance.now(); if (now - (hud.t || 0) < 150) return; hud.t = now;
  const w = (rect.R - rect.L) * 100, h = (rect.T - rect.B) * 100, cm = v => (v * 100).toFixed(1);
  const cx = (rect.L + rect.R) / 2, cy = (rect.T + rect.B) / 2;
  $('hud').textContent = (H.eye ? `eye   x ${cm(E[0] - cx)}  y ${cm(E[1] - cy)}  z ${cm(E[2])} cm (from the window's middle) · turn ${(H.yaw * 180 / Math.PI).toFixed(0)}°\n` +
    `face  ${H.ms.toFixed(1)} ms · ${H.frames.length} fps · ${performance.now() - H.seen > 400 ? 'LOST' : H.delegate}\n` : 'eye   not tracked: 55 cm in front of the middle\n') +
    `window ${w.toFixed(1)} × ${h.toFixed(1)} cm, ${document.fullscreenElement ? 'fullscreen' : 'in the page'}`;
}
const pctx = $('pipc').getContext('2d');
function pip() {
  if (!$('pipOn').checked || !vid.videoWidth) return;
  const c = $('pipc'); if (c.width !== vid.videoWidth) { c.width = vid.videoWidth; c.height = vid.videoHeight; }
  pctx.clearRect(0, 0, c.width, c.height);
  if (!H.last || performance.now() - H.seen > 400) return;
  const { ax, ay, bx, by } = H.last, s = c.width / 640;
  pctx.fillStyle = '#22d3ee'; for (const [x, y] of [[ax, ay], [bx, by]]) { pctx.beginPath(); pctx.arc(x, y, 5 * s, 0, 7); pctx.fill(); }
}
$('fs').addEventListener('click', () => { const s = $('stage'); if (document.fullscreenElement) document.exitFullscreen(); else s.requestFullscreen().catch(() => {}); });
addEventListener('resize', () => { layoutDirty = true; });
buildTube(windowRect(), true);
requestAnimationFrame(frame);

/* ---------- Sketchfab: its own viewer in a frame; with Follow my head its camera turns round the model ---------- */
const SK = { api: null, base: null, t: 0, uid: '' };
const skUid = u => { const m = String(u || '').match(/([0-9a-f]{32})(?:[/?#]|$)/i); return m ? m[1].toLowerCase() : ''; };
let skScript = null;
function skLib() {
  return skScript = skScript || new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://static.sketchfab.com/api/sketchfab-viewer-1.12.1.js';
    s.onload = () => res(window.Sketchfab); s.onerror = () => rej(new Error('the Sketchfab viewer script did not load')); document.head.appendChild(s); });
}
async function skLoad() {
  const uid = skUid($('skUrl').value);
  if (!uid) { $('skMsg').hidden = false; $('skMsg').textContent = 'That is not a Sketchfab model link (it ends in a 32-character id).'; return; }
  SK.api = null; SK.base = null; SK.uid = uid;
  const box = $('skBox'); box.querySelectorAll('iframe').forEach(f => f.remove());
  const fr = document.createElement('iframe'); fr.title = 'Sketchfab viewer'; fr.allow = 'autoplay; fullscreen; xr-spatial-tracking'; fr.allowFullscreen = true; box.appendChild(fr);
  $('skMsg').hidden = false; $('skMsg').textContent = 'Loading the Sketchfab viewer…';
  try {
    const Sketchfab = await skLib(), client = new Sketchfab('1.12.1', fr);
    client.init(uid, { autostart: 1, preload: 1, ui_infos: 0, ui_watermark_link: 0, ui_hint: 0, ui_help: 0, ui_settings: 0, ui_vr: 0, ui_ar: 0, camera: 0,
      success: api => { api.start(); api.addEventListener('viewerready', () => { $('skMsg').hidden = true; SK.api = api;
        api.getCameraLookAt((err, c) => { if (!err && c) SK.base = { p: c.position.slice(), t: c.target.slice() }; }); }); },
      error: err => { $('skMsg').hidden = false; $('skMsg').textContent = `Sketchfab could not open it: ${typeof err === 'string' ? err : 'the model may be private or not embeddable'}.`; } });
  } catch (e) { $('skMsg').textContent = `Could not load: ${e.message || e}`; }
}
// the head's direction from the window's middle turns Sketchfab's camera round its target (about Sketchfab's up, +z), and
// the head's distance scales the camera's distance; at most 30 times a second
function skFollow(E, cx, cy) {
  if (!SK.api || !SK.base || !$('skFollow').checked || !H.eye || performance.now() - H.seen > 400) return;
  const now = performance.now(); if (now - SK.t < 33) return; SK.t = now;
  const [px, py, pz] = SK.base.p, [tx, ty, tz] = SK.base.t, ox = px - tx, oy = py - ty, oz = pz - tz;
  const r0 = Math.hypot(ox, oy, oz), az0 = Math.atan2(oy, ox), el0 = Math.asin(Math.max(-1, Math.min(1, oz / (r0 || 1))));
  const az = az0 + st.gain * Math.atan2(E[0] - cx, E[2]), el = Math.max(-1.4, Math.min(1.4, el0 + st.gain * Math.atan2(E[1] - cy, E[2])));
  const r = r0 * Math.max(0.5, Math.min(2, E[2] / DEFAULT_EYE_Z));
  SK.api.setCameraLookAt([tx + r * Math.cos(el) * Math.cos(az), ty + r * Math.cos(el) * Math.sin(az), tz + r * Math.sin(el)], [tx, ty, tz], 0);
}
$('skLoad').addEventListener('click', skLoad);
$('skUrl').addEventListener('keydown', e => { if (e.key === 'Enter') skLoad(); });
$('skPick').addEventListener('change', () => { const v = $('skPick').value; if (v) { $('skUrl').value = v; skLoad(); } else { $('skUrl').select(); $('skUrl').focus(); } });

// tests: the state
window.mw = { st, H, windowRect, loadScene, eye: () => frame.e && frame.e.slice(), proj: () => cam.projectionMatrix.elements.slice() };
