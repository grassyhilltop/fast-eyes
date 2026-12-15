/* Fast Eyes: the magic window (head-coupled 3D), shared by the main page and magic-mirror/ (the test page with every dial).
   Frame: the screen's plane in metres, origin at the webcam, x to the viewer's right, y up, z towards the viewer.
   One camera and one Face Landmarker per page (head); any number of windows (MagicWindow), each a canvas whose rectangle
   on the physical screen is the window: its 3D camera sits at the viewer's eye and looks straight into the screen
   through an off-axis frustum on that rectangle (Kooima, "Generalized perspective projection"). Sketchfab models
   (SketchfabView) run in Sketchfab's own viewer; the page moves its camera with the head through the Viewer API.
   Display only: nothing here is read by the robot, and no picture leaves the tab. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35';
const FACE_MODEL = new URL('models/face_landmarker.task', import.meta.url).href;
const SAMPLE_ROOM = new URL('scans/sample-room.splat', import.meta.url).href;
const IPD = 0.063;                   // m between the iris centres (adult mean)
const HEAD_BACK = 0.08;              // m: the head's centre behind the eyes
export const VIEW_Z = 0.55;          // m: the eye with nobody tracked, in front of the window's middle
// the picture's width (cm) of recent MacBooks from the screen's width in points: 13.6" and 15.3" Air, 14.2" and 16.2" Pro
export const MAC_W = { 1470: 28.96, 1710: 32.63, 1512: 30.25, 1728: 34.56 };
const RAW = 'https://raw.githubusercontent.com';
export const SCENES = {
  tube: { label: 'Tube with targets (Johnny Lee)' },
  bunny: { label: 'Stanford bunny', url: `${RAW}/mrdoob/three.js/r180/examples/models/draco/bunny.drc`, kind: 'drc', h: 0.6 },
  helmet: { label: 'Damaged helmet (glTF sample)', url: `${RAW}/KhronosGroup/glTF-Sample-Assets/main/Models/DamagedHelmet/glTF-Binary/DamagedHelmet.glb`, kind: 'glb', h: 0.62 },
  duck: { label: 'Duck (glTF sample)', url: `${RAW}/KhronosGroup/glTF-Sample-Assets/main/Models/Duck/glTF-Binary/Duck.glb`, kind: 'glb', h: 0.55 },
  toycar: { label: 'Toy car (glTF sample)', url: `${RAW}/KhronosGroup/glTF-Sample-Assets/main/Models/ToyCar/glTF-Binary/ToyCar.glb`, kind: 'glb', w: 0.8 },
  tokyo: { label: 'Littlest Tokyo (a diorama)', url: `${RAW}/mrdoob/three.js/r180/examples/models/gltf/LittlestTokyo.glb`, kind: 'glb', w: 0.8, anim: true },
  room: { label: 'A room, quarter scale (our sample scan)', url: SAMPLE_ROOM, kind: 'splat' },
};
/* The versions tried, as presets (the test page's experiment log can switch back to any of them):
   v1 (14 Dec, main page's 3D view): a virtual window sized to the webcam's view at the camera, the eyes, distance from the
      iris spacing with no correction for a turned head, parallax 1.35, light smoothing.
   v2 (14 Dec, test page): the window is the 3D view's real place on the screen; head centre; iris distance corrected
      for the turn; parallax 1.
   v3 (15 Dec): distance from the whole face's fit (scaled by the iris distance, so steadier), a little of the head's
      turn in the view (0.25), parallax 0.5.
   v4 (15 Dec, the tester's tuning): as v3 with parallax 0.25 and strafe 0.2. */
export const VERSIONS = {
  v1: { window: 'camera', dist: 'iris-raw', turn: 1, gain: 1.35, strafe: 0, smooth: 0.2, zMode: 'live' },
  v2: { window: 'screen', dist: 'iris', turn: 0, gain: 1, strafe: 0, smooth: 0.5, zMode: 'live' },
  v3: { window: 'screen', dist: 'face', turn: 0.25, gain: 0.5, strafe: 0, smooth: 0.5, zMode: 'live' },
  v4: { window: 'screen', dist: 'face', turn: 0.25, gain: 0.25, strafe: 0.2, smooth: 0.5, zMode: 'live' },
};
const lsNum = (k, d) => { const v = parseFloat(localStorage.getItem(`mw.${k}`)); return isFinite(v) && v > 0 ? v : d; };
export const settings = {
  scrCm: lsNum('scrCm', MAC_W[screen.width] || 34.5), hfov: lsNum('hfov', 76), camUp: lsNum('camUp', 0.6),
  ...VERSIONS.v4, version: 'v4',
  skStrafe: 0.5, skGlass: 0.6,       // Sketchfab: 0 turns round a point between the camera and the model, 1 slides; where that point is
};
export const screenGuessed = () => !localStorage.getItem('mw.scrCm') && !!MAC_W[screen.width];
export function setSetting(k, v) {
  settings[k] = v;
  if (['scrCm', 'hfov', 'camUp'].includes(k)) localStorage.setItem(`mw.${k}`, String(v));
  if (['hfov', 'dist', 'smooth', 'turn', 'zMode'].includes(k)) resetHead();
}
export function useVersion(name) { const v = VERSIONS[name]; if (!v) return; Object.assign(settings, v, { version: name }); resetHead(); }

/* ---------- the head: one camera, one Face Landmarker ---------- */
class OneEuro {                      // Casiez et al. 2012; t in seconds
  constructor(minCut, beta, dCut = 1) { this.minCut = minCut; this.beta = beta; this.dCut = dCut; this.x = null; this.dx = 0; this.t = 0; }
  f(x, t) {
    if (this.x === null) { this.x = x; this.t = t; return x; }
    const dt = Math.max(1e-3, t - this.t), al = c => 1 / (1 + 1 / (2 * Math.PI * c * dt));
    this.dx += al(this.dCut) * ((x - this.x) / dt - this.dx); this.x += al(this.minCut + this.beta * Math.abs(this.dx)) * (x - this.x); this.t = t; return this.x;
  }
}
const median = a => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// eye: the point the views are drawn from (screen frame, m, filtered); zIris, zFace: the two distance estimates (m)
export const head = { on: false, eye: null, raw: null, seen: -1e9, ms: NaN, frames: [], yaw: 0, ipdPx: 0, zIris: NaN, zFace: NaN, delegate: '', err: '', last: null, video: null, listeners: new Set() };
let lm = null, startP = null, filt = null, ratios = [], zSlow = null, lastTs = 0;
export function resetHead() { filt = null; ratios = []; zSlow = null; }
export const headLive = () => head.on && performance.now() - head.seen < 400;
export function startHead() {
  if (startP) return startP;
  return startP = (async () => {
    const video = document.createElement('video'); video.muted = true; video.playsInline = true;
    const [stream, mp] = await Promise.all([
      navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } }, audio: false }),
      import(`${MP}/vision_bundle.mjs`)]);
    video.srcObject = stream; await video.play(); head.video = video;
    const fs = await mp.FilesetResolver.forVisionTasks(`${MP}/wasm`);
    for (const delegate of ['GPU', 'CPU']) {
      try {
        lm = await mp.FaceLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: FACE_MODEL, delegate }, runningMode: 'VIDEO', numFaces: 1,
          outputFacialTransformationMatrixes: true, outputFaceBlendshapes: false, minFaceDetectionConfidence: 0.5, minFacePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
        head.delegate = delegate; break;
      } catch (e) { head.err = e.message || String(e); }
    }
    if (!lm) throw new Error(`the face model did not start: ${head.err}`);
    head.on = true;
    const loop = () => { try { onFrame(); } catch (e) { head.err = e.message || String(e); } video.requestVideoFrameCallback ? video.requestVideoFrameCallback(loop) : requestAnimationFrame(loop); };
    loop();
    for (const fn of head.listeners) fn();
  })().catch(e => { startP = null; throw e; });
}
const anyVisible = () => [...windows].some(w => w.visible && !w.guide) || [...skViews].some(x => x.visible && x.api);
function onFrame() {
  const v = head.video; if (!lm || !v || !v.videoWidth) return;
  if (!anyVisible() && !document.fullscreenElement) { head.last = null; return; }   // nothing on screen uses it: the GPU rests
  if (head.pause && head.pause()) { head.last = null; return; }                    // the page asks it to rest (the main page: while the arm is armed)
  let ts = performance.now(); if (ts <= lastTs) ts = lastTs + 1; lastTs = ts;
  const t0 = performance.now(), r = lm.detectForVideo(v, ts);
  head.ms = performance.now() - t0; head.frames.push(t0); while (head.frames.length && t0 - head.frames[0] > 1000) head.frames.shift();
  const L = r.faceLandmarks && r.faceLandmarks[0];
  if (!L || L.length < 478) { head.last = null; return; }
  const W = v.videoWidth, H = v.videoHeight, a = L[468], b = L[473];
  const ax = a.x * W, ay = a.y * H, bx = b.x * W, by = b.y * H, ipdPx = Math.hypot(ax - bx, ay - by);
  // the face's pose (fitted to all 478 points): its forward axis and its distance. MediaPipe's camera frame is x right,
  // y up, z towards the viewer, the canonical face looking along +z; column- or row-major is told by where the
  // translation (tens of cm) sits.
  let fwd = [0, 0, -1], tz = NaN;    // fwd in the webcam's frame (x right, y down, z away from it): straight at the camera
  const M = r.facialTransformationMatrixes && r.facialTransformationMatrixes[0];
  if (M && M.data && M.data.length === 16) {
    const d = M.data, col = Math.abs(d[14]) > Math.abs(d[11]);
    const z = col ? [d[8], d[9], d[10]] : [d[2], d[6], d[10]], n = Math.hypot(...z) || 1;
    fwd = [z[0] / n, -z[1] / n, -z[2] / n]; if (fwd[2] > 0) fwd = fwd.map(x => -x);   // a face in view looks at the camera
    tz = Math.abs(col ? d[14] : d[11]);
  }
  const yaw = Math.atan2(fwd[0], -fwd[2]), f = (W / 2) / Math.tan(settings.hfov * Math.PI / 360);
  const zRaw = f * IPD / ipdPx, zIris = f * IPD * Math.max(0.5, Math.cos(yaw)) / ipdPx;
  // the face fit's distance in metres: its own units scaled by the iris distance (the median ratio over the last 150
  // frames seen nearly head-on), so it keeps the iris distance's scale with the whole face's steadiness
  if (isFinite(tz) && tz > 0 && Math.abs(yaw) < 0.35) { ratios.push(zIris / tz); if (ratios.length > 150) ratios.shift(); }
  const zFace = ratios.length >= 10 && isFinite(tz) ? median(ratios) * tz : zIris;
  head.zIris = zIris; head.zFace = zFace;
  const s = settings, zc = s.dist === 'face' ? zFace : s.dist === 'iris-raw' ? zRaw : zIris;
  const mx = (ax + bx) / 2, my = (ay + by) / 2, back = HEAD_BACK * (1 - Math.max(0, Math.min(1, s.turn)));
  const P = [(mx - W / 2) * zc / f - fwd[0] * back, (my - H / 2) * zc / f - fwd[1] * back, zc - fwd[2] * back];
  const E = [-P[0], -P[1], P[2]];    // the camera faces you: its x and y turn round in the screen's frame
  const tS = ts / 1000;
  if (!filt) { const k = 1 - s.smooth, mc = 0.3 + 2.7 * k, be = 1.5 + 6 * k; filt = [new OneEuro(mc, be), new OneEuro(mc, be), new OneEuro(mc * 0.5, be * 0.5)]; }
  const e = E.map((x, i) => filt[i].f(x, tS));
  if (s.zMode === 'slow') { zSlow = zSlow == null ? e[2] : zSlow + (e[2] - zSlow) * Math.min(1, 1 / (2 * Math.max(1, head.frames.length))); e[2] = zSlow; }
  else if (s.zMode === 'fixed') e[2] = VIEW_Z;
  head.raw = E; head.eye = e; head.seen = performance.now(); head.yaw = yaw; head.ipdPx = ipdPx;
  head.last = { ax, ay, bx, by, W, H };
}
// the camera's field of view from the eye spacing with the eyes 50 cm from the screen
export function calibrate50() {
  if (!headLive() || !(head.ipdPx > 0)) return null;
  const W = head.video.videoWidth, f = 0.5 * head.ipdPx / (IPD * Math.max(0.5, Math.cos(head.yaw)));
  setSetting('hfov', +(2 * Math.atan(W / 2 / f) * 180 / Math.PI).toFixed(1));
  return settings.hfov;
}

/* ---------- where a page element is on the physical screen ---------- */
// the element's rectangle in metres in the screen's frame (camera at the origin); exact in fullscreen
export function screenRect(el) {
  const r = el.getBoundingClientRect(), pxCm = screen.width / settings.scrCm;
  const fsOn = !!document.fullscreenElement;
  const vpLeft = fsOn ? 0 : (window.screenX - (screen.availLeft || 0)) + Math.max(0, (window.outerWidth - window.innerWidth) / 2);
  const vpTop = fsOn ? 0 : (window.screenY - (screen.availTop || 0)) + Math.max(0, window.outerHeight - window.innerHeight);
  const camX = screen.width / 2 - vpLeft, camY = -settings.camUp * pxCm - vpTop, m = px => px / pxCm / 100;
  return { L: m(r.left - camX), R: m(r.right - camX), T: -m(r.top - camY), B: -m(r.bottom - camY), w: r.width, h: r.height };
}

/* ---------- a window ---------- */
const windows = new Set();
const gltf = new GLTFLoader(), draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/libs/draco/');
gltf.setDRACOLoader(draco);
export class MagicWindow {
  /* stage: the element that goes fullscreen; canvas: drawn in; targets: Johnny Lee's targets in the tube; onStatus(text) */
  constructor({ stage, canvas, targets = true, onStatus = () => {}, pip = false, guide = false }) {
    this.stage = stage; this.canvas = canvas; this.targets = targets; this.onStatus = onStatus; this.visible = false; this.guide = guide; this.renderer = null;
    const S = this.scene = new THREE.Scene(); S.background = new THREE.Color(0x000000);
    this.envDone = false;
    S.add(new THREE.HemisphereLight(0xffffff, 0x222233, 1.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(0.4, 1, 1); S.add(sun);
    this.cam = new THREE.PerspectiveCamera();
    this.tube = new THREE.Group(); S.add(this.tube); this.objs = new THREE.Group(); S.add(this.objs);
    this.name = 'tube'; this.key = ''; this.fit = null; this.mixer = null; this.splat = null; this.spark = null; this.e = null;
    this.clock = new THREE.Clock();
    this.io = new IntersectionObserver(es => { for (const x of es) this.visible = x.isIntersecting; }); this.io.observe(canvas);
    if (pip) this.pip = makePip(stage);
    windows.add(this); loopStart();
  }
  gl() {
    if (this.renderer) return this.renderer;
    const R = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(2, devicePixelRatio)); R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping;
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; this.onStatus('The 3D view lost its graphics context (too many 3D views at once?); it comes back when the browser allows.'); });
    this.canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.key = ''; this.onStatus(''); });
    return R;
  }
  // after fullscreen (or anything that moves the page), measure again: an observer can miss the change back
  remeasure() { this.io.unobserve(this.canvas); this.visible = true; this.io.observe(this.canvas); this.key = ''; }
  // the window's rectangle: the canvas on the screen, or (v1) a virtual window the size of the webcam's view at the camera
  rect() {
    const r = screenRect(this.canvas);
    if (settings.window !== 'camera') return r;
    const ww = 2 * 0.65 * Math.tan(settings.hfov * Math.PI / 360), wh = ww * r.h / Math.max(1, r.w);
    return { L: -ww / 2, R: ww / 2, T: wh / 2, B: -wh / 2, w: r.w, h: r.h };
  }
  async setScene(name) {
    this.name = name; this.objs.clear(); this.mixer = null; this.fit = null; this.key = '';
    if (this.splat) { this.scene.remove(this.splat); try { this.splat.dispose(); } catch (_) { /* gone */ } this.splat = null; }
    const S = SCENES[name]; if (!S || name === 'tube') { this.onStatus(''); return; }
    if (!this.envDone) { this.scene.environment = new THREE.PMREMGenerator(this.gl()).fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.9; this.envDone = true; }
    this.onStatus(`Loading ${S.label}…`);
    try {
      let root;
      if (S.kind === 'drc') {
        const geo = await new Promise((res, rej) => draco.load(S.url, res, undefined, rej)); geo.computeVertexNormals();
        root = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.55 }));
      } else if (S.kind === 'glb') {
        const g = await gltf.loadAsync(S.url); root = g.scene;
        if (S.anim && g.animations.length) { this.mixer = new THREE.AnimationMixer(root); this.mixer.clipAction(g.animations[0]).play(); }
      } else if (S.kind === 'splat') {
        const { SparkRenderer, SplatMesh } = await import('@sparkjsdev/spark');
        if (!this.spark) { this.spark = new SparkRenderer({ renderer: this.gl() }); this.scene.add(this.spark); }
        const mesh = new SplatMesh({ url: S.url }); await mesh.initialized;
        if (this.name !== name) { try { mesh.dispose(); } catch (_) { /* gone */ } return; }
        this.scene.add(mesh); this.splat = mesh; this.onStatus('A room at quarter scale (1 m wide and deep), its open side just behind the screen.');
        return;
      }
      if (this.name !== name) return;                              // another scene was picked meanwhile
      const holder = new THREE.Group(); holder.add(root); this.objs.add(holder);
      const box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
      root.position.sub(ctr); this.fit = { size, S, holder };
      this.onStatus(`${S.label}: just behind the glass.`);
    } catch (e) { this.onStatus(`Could not load it: ${e.message || e}`); }
  }
  // Johnny Lee's box: the window's opening, white grid lines on black, 1.1 widths deep; targets (red and white rings) at
  // several depths, two in front of the glass, each with a line back to the far wall
  buildTube(R) {
    const tube = this.tube; tube.clear();
    const w = R.R - R.L, h = R.T - R.B, cx = (R.L + R.R) / 2, cy = (R.T + R.B) / 2, D = 1.1 * w, step = w / 10, p = [];
    const { L, T, B } = R, Rr = R.R;
    for (let z = 0; z >= -D - 1e-6; z -= step) p.push(L, B, z, Rr, B, z, Rr, B, z, Rr, T, z, Rr, T, z, L, T, z, L, T, z, L, B, z);
    for (let x = L; x <= Rr + 1e-6; x += step) p.push(x, B, 0, x, B, -D, x, T, 0, x, T, -D, x, B, -D, x, T, -D);
    for (let y = B; y <= T + 1e-6; y += step) p.push(L, y, 0, L, y, -D, Rr, y, 0, Rr, y, -D, L, y, -D, Rr, y, -D);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    tube.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xdfe6ee, transparent: true, opacity: 0.85 })));
    if (!this.targets || this.name !== 'tube') return;
    const T9 = [[-0.30, 0.18, -0.85], [0.28, -0.20, -0.60], [-0.05, -0.05, -0.30], [0.32, 0.22, -0.95], [-0.32, -0.22, -0.45],
                [0.10, 0.25, 0.10], [-0.18, 0.05, 0.16], [0.18, -0.06, -0.15], [0.00, 0.30, -0.70]];
    const rad = 0.032 * w, mats = [new THREE.MeshBasicMaterial({ color: 0xdc2626, side: THREE.DoubleSide }), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })], lp = [];
    for (const [fx, fy, fz] of T9) {
      const x = cx + fx * w, y = cy + fy * h, z = fz * w, tg = new THREE.Group(); tg.position.set(x, y, z);
      for (let k = 0; k < 5; k++) { const r0 = rad * k / 5, r1 = rad * (k + 1) / 5;
        const m = new THREE.Mesh(k ? new THREE.RingGeometry(r0, r1, 40) : new THREE.CircleGeometry(r1, 40), mats[(4 - k) % 2]); m.position.z = 0.0005 * (5 - k); tg.add(m); }
      tube.add(tg); lp.push(x, y, z, x, y, -D);
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    tube.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xffffff })));
  }
  place(R) {
    const key = [R.L, R.R, R.T, R.B].map(v => v.toFixed(4)).join(',') + this.name + settings.window;
    if (key !== this.key) { this.key = key; this.buildTube(R); this.tube.visible = this.name !== 'room' && this.name !== 'tokyo'; }
    const w = R.R - R.L, h = R.T - R.B, cx = (R.L + R.R) / 2, cy = (R.T + R.B) / 2;
    if (this.fit) { const { size, S, holder } = this.fit, k = S.w ? S.w * w / size.x : S.h * h / size.y; holder.scale.setScalar(k); holder.position.set(cx, cy, -size.z * k / 2 - 0.03); }
    // the room (4 × 2.6 × 4 m, open at its z −0.5) at quarter scale, its open side 3 cm behind the glass, its floor 30 cm
    // below the window's middle
    if (this.splat) { const k = 0.25; this.splat.scale.setScalar(k); this.splat.position.set(cx, cy - 0.30, 0.5 * k - 0.03); }
  }
  // the eye this frame: tracked (parallax about the window's middle), else 55 cm in front of the middle, eased back
  eye(R) {
    const cx = (R.L + R.R) / 2, cy = (R.T + R.B) / 2, g = settings.gain, live = headLive() && head.eye;
    const want = live ? [cx + g * (head.eye[0] - cx), cy + g * (head.eye[1] - cy), Math.max(0.15, head.eye[2])] : [cx, cy, VIEW_Z];
    if (!this.e) this.e = want.slice();
    const k = live ? 1 : 0.08; for (let i = 0; i < 3; i++) this.e[i] += (want[i] - this.e[i]) * k;
    return this.e;
  }
  render() {
    const c = this.canvas, r = c.getBoundingClientRect(); if (!(r.width > 0) || !this.visible || document.hidden || this.lost) return;
    this.gl(); if (this.pip) pipDraw(this.pip);
    const dpr = Math.min(2, devicePixelRatio);
    if (c.width !== Math.round(r.width * dpr) || c.height !== Math.round(r.height * dpr)) this.renderer.setSize(r.width, r.height, false);
    const R = this.rect(); this.place(R);
    const E = this.eye(R), n = 0.01, far = 60, cx = (R.L + R.R) / 2, cy = (R.T + R.B) / 2;
    // strafe: the window itself slides with the eye by that share (0: a real window, the glass fixed; 1: a camera that slides)
    const s = settings.strafe, ox = s * (E[0] - cx), oy = s * (E[1] - cy);
    this.cam.position.set(E[0], E[1], E[2]); this.cam.quaternion.identity(); this.cam.updateMatrixWorld();
    this.cam.projectionMatrix.makePerspective((R.L + ox - E[0]) * n / E[2], (R.R + ox - E[0]) * n / E[2], (R.T + oy - E[1]) * n / E[2], (R.B + oy - E[1]) * n / E[2], n, far);
    this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();
    if (this.mixer) this.mixer.update(Math.min(0.1, this.clock.getDelta())); else this.clock.getDelta();
    this.renderer.render(this.scene, this.cam);
    this.lastE = E; this.lastR = R;
  }
}
function makePip(stage) {
  const d = document.createElement('div'); d.className = 'mwpip'; d.hidden = true;
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; const c = document.createElement('canvas');
  d.append(v, c); stage.appendChild(d); return { d, v, c, ctx: c.getContext('2d') };
}
function pipDraw(p) {
  const hv = head.video; if (!hv || !hv.srcObject) { p.d.hidden = true; return; }
  if (p.v.srcObject !== hv.srcObject) { p.v.srcObject = hv.srcObject; p.v.play().catch(() => {}); }
  p.d.hidden = false;
  if (p.c.width !== hv.videoWidth && hv.videoWidth) { p.c.width = hv.videoWidth; p.c.height = hv.videoHeight; }
  p.ctx.clearRect(0, 0, p.c.width, p.c.height);
  if (!head.last || !headLive()) return;
  const { ax, ay, bx, by } = head.last, k = p.c.width / 640;
  p.ctx.fillStyle = '#22d3ee'; for (const [x, y] of [[ax, ay], [bx, by]]) { p.ctx.beginPath(); p.ctx.arc(x, y, 6 * k, 0, 7); p.ctx.fill(); }
}
document.addEventListener('fullscreenchange', () => { setTimeout(() => { for (const w of windows) w.remeasure(); }, 50); });
let looping = false;
function loopStart() {
  if (looping) return; looping = true;
  const tick = () => { requestAnimationFrame(tick); for (const w of windows) w.render(); for (const v of skViews) v.follow(); };
  requestAnimationFrame(tick);
}
// a fullscreen button with the usual four-corner icon, in the stage's lower right; a click on the stage starts the camera
const FS_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
export function wireStage(stage, { onStart = () => {}, onError = () => {} } = {}) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'mwfs'; b.innerHTML = FS_ICON; b.title = 'Fullscreen (the effect is best full screen)'; b.setAttribute('aria-label', 'Fullscreen');
  b.addEventListener('click', e => { e.stopPropagation(); if (document.fullscreenElement) document.exitFullscreen(); else stage.requestFullscreen().catch(() => {}); });
  stage.appendChild(b);
  stage.addEventListener('click', () => { if (!head.on) startHead().then(onStart, onError); });
}

/* ---------- Sketchfab: its own viewer in a frame, its camera moved with the head ---------- */
const skViews = new Set();
let skScript = null;
const skLib = () => skScript = skScript || new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://static.sketchfab.com/api/sketchfab-viewer-1.12.1.js';
  s.onload = () => res(window.Sketchfab); s.onerror = () => rej(new Error('the Sketchfab viewer script did not load')); document.head.appendChild(s); });
export const skUid = u => { const m = String(u || '').match(/([0-9a-f]{32})(?:[/?#]|$)/i); return m ? m[1].toLowerCase() : ''; };
export class SketchfabView {
  /* box: holds the frame (and, with guides, a canvas behind it with Johnny Lee's lines round the model); msg: a message element */
  constructor({ box, msg, follow = () => true, guides = false }) {
    this.box = box; this.msg = msg; this.wantFollow = follow; this.api = null; this.base = null; this.t = 0; this.guides = null;
    if (guides) {
      const c = document.createElement('canvas'); c.className = 'skguides'; box.prepend(c);
      this.guides = new MagicWindow({ stage: box, canvas: c, targets: false, guide: true });
    }
    this.visible = false; new IntersectionObserver(es => { for (const x of es) this.visible = x.isIntersecting; }).observe(box);
    skViews.add(this); loopStart();
  }
  setGuides(on) { this.box.classList.toggle('guided', !!on); if (this.guides) this.guides.canvas.hidden = !on; }
  async load(url) {
    const uid = skUid(url), say = t => { this.msg.hidden = !t; this.msg.textContent = t; };
    if (!uid) { say('That is not a Sketchfab model link (it ends in a 32-character id).'); return; }
    this.api = null; this.base = null; this.box.querySelectorAll('iframe').forEach(f => f.remove());
    const fr = document.createElement('iframe'); fr.title = 'Sketchfab viewer'; fr.allow = 'autoplay; fullscreen; xr-spatial-tracking'; fr.allowFullscreen = true; this.box.appendChild(fr);
    say('Loading the Sketchfab viewer…');
    try {
      const Sketchfab = await skLib(), client = new Sketchfab('1.12.1', fr);
      client.init(uid, { autostart: 1, preload: 1, ui_infos: 0, ui_watermark_link: 0, ui_hint: 0, ui_help: 0, ui_settings: 0, ui_vr: 0, ui_ar: 0, camera: 0,
        success: api => { api.start(); api.addEventListener('viewerready', () => { say(''); this.api = api;
          api.getCameraLookAt((err, c) => { if (!err && c) this.base = { p: c.position.slice(), t: c.target.slice() }; }); }); },
        error: err => say(`Sketchfab could not open it: ${typeof err === 'string' ? err : 'the model may be private or not embeddable'}.`) });
    } catch (e) { say(`Could not load: ${e.message || e}`); }
  }
  // the head's offset from the frame's middle moves Sketchfab's camera sideways and up and down (and nearer as you lean
  // in), turning it to keep a point between it and the model still (the glass, skGlass of the way to the model): skStrafe
  // 0 turns round that point (a window), 1 slides the camera and that point together (a camera on a rail); 30 times a second
  follow() {
    if (!this.api || !this.base || !this.wantFollow() || !headLive()) return;
    const now = performance.now(); if (now - this.t < 33) return; this.t = now;
    const R = screenRect(this.box), cx = (R.L + R.R) / 2, cy = (R.T + R.B) / 2, e = head.eye, s = settings;
    const p = this.base.p, t = this.base.t, d = [t[0] - p[0], t[1] - p[1], t[2] - p[2]], r0 = Math.hypot(...d) || 1, fw = d.map(x => x / r0);
    let rt = [fw[1] * 1 - fw[2] * 0, fw[2] * 0 - fw[0] * 1, 0]; const rn = Math.hypot(...rt) || 1; rt = rt.map(x => x / rn);   // right = fw × z-up
    const up = [rt[1] * fw[2] - rt[2] * fw[1], rt[2] * fw[0] - rt[0] * fw[2], rt[0] * fw[1] - rt[1] * fw[0]];
    const dg = r0 * s.skGlass, u = s.gain * (e[0] - cx) / VIEW_Z * dg, v = s.gain * (e[1] - cy) / VIEW_Z * dg, w = (e[2] - VIEW_Z) / VIEW_Z * dg;
    const T = [0, 1, 2].map(i => rt[i] * u + up[i] * v), G = [0, 1, 2].map(i => p[i] + fw[i] * dg);
    const pos = [0, 1, 2].map(i => p[i] + T[i] - fw[i] * w), look = [0, 1, 2].map(i => G[i] + T[i] * s.skStrafe);
    this.api.setCameraLookAt(pos, look, 0);
  }
}
