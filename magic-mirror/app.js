/* Fast Eyes, magic window test page: every dial of the shared magic window (../magicwin.js). */
import { settings, setSetting, useVersion, head, headLive, startHead, calibrate50, screenGuessed, MagicWindow, SketchfabView, SCENES, wireStage } from '../magicwin.js?v=2026-12-15b';

const $ = id => document.getElementById(id);
const status = (t, bad) => { $('status').textContent = t; $('status').style.color = bad ? 'var(--accent)' : ''; };

/* the window */
for (const [k, s] of Object.entries(SCENES)) { const o = document.createElement('option'); o.value = k; o.textContent = s.label; $('scene').appendChild(o); }
const win = new MagicWindow({ stage: $('stage'), canvas: $('c3'), targets: true, onStatus: t => status(t) });
$('scene').addEventListener('change', () => win.setScene($('scene').value));

/* starting: the button, or a click on the window */
function started() {
  $('msg').hidden = true; $('go').textContent = 'Webcam on'; $('go').disabled = true;
  $('pipv').srcObject = head.video.srcObject; $('pipv').play().catch(() => {}); $('pip').hidden = !$('pipOn').checked;
  status(`Tracking your eyes (Face Landmarker on ${head.delegate === 'GPU' ? 'the GPU' : 'the CPU'}). Slide your head left and right.`);
}
const failed = e => { $('msg').hidden = false; status(`Could not start: ${e && e.name === 'NotAllowedError' ? 'the camera was not allowed' : (e && e.message) || e}`, true); };
wireStage($('stage'), { onStart: started, onError: failed });
$('go').addEventListener('click', () => { $('msg').querySelector('span').innerHTML = 'Loading the face model (3.8 MB) and asking for the camera…'; startHead().then(started, failed); });
$('stage').addEventListener('click', () => { if (!head.on) $('msg').querySelector('span').innerHTML = 'Loading the face model (3.8 MB) and asking for the camera…'; });
$('pipOn').addEventListener('change', () => { $('pip').hidden = !$('pipOn').checked || !head.on; });

/* the dials: each one a setting of the shared module */
const DIALS = [['gain', 2], ['turn', 2], ['strafe', 2], ['smooth', 2], ['skStrafe', 2], ['skGlass', 2]];
function showDials() {
  for (const [k, d] of DIALS) { $(k).value = settings[k]; $(`${k}V`).textContent = (+settings[k]).toFixed(d); }
  $('dist').value = settings.dist; $('zMode').value = settings.zMode; $('version').value = settings.version;
  $('scrCm').value = settings.scrCm; $('hfov').value = settings.hfov; $('camUp').value = settings.camUp;
  $('setupSum').textContent = `${(+settings.scrCm).toFixed(1)} cm wide${screenGuessed() ? ' (a MacBook guess)' : ''}, camera ${settings.hfov}° wide, ${settings.camUp} cm above the picture`;
}
for (const [k, d] of DIALS) $(k).addEventListener('input', () => { setSetting(k, +$(k).value); $(`${k}V`).textContent = (+$(k).value).toFixed(d); $('version').value = settings.version = 'custom'; });
for (const k of ['dist', 'zMode']) $(k).addEventListener('change', () => { setSetting(k, $(k).value); settings.version = 'custom'; });
for (const k of ['scrCm', 'hfov', 'camUp']) $(k).addEventListener('change', () => { const v = parseFloat($(k).value); if (isFinite(v) && v > 0) setSetting(k, v); showDials(); });
$('version').addEventListener('change', () => { if ($('version').value !== 'custom') { useVersion($('version').value); win.key = ''; showDials(); status(`Version ${settings.version}: its settings are on the dials.`); } });
{ const o = document.createElement('option'); o.value = 'custom'; o.textContent = 'custom (dials moved)'; $('version').appendChild(o); }
$('cal').addEventListener('click', () => { const v = calibrate50(); if (v == null) status('No face in view yet: start the webcam and look at the screen.', true); else { showDials(); status(`Calibrated: the camera's field of view is ${v}° (from your eye spacing at 50 cm).`); } });
showDials();

/* the readout */
const pctx = $('pipc').getContext('2d');
setInterval(() => {
  const E = win.lastE, R = win.lastR; if (!E || !R) return;
  const cx = (R.L + R.R) / 2, cy = (R.T + R.B) / 2, cm = v => (v * 100).toFixed(1);
  $('hud').textContent = (head.on && head.eye ? `eye    x ${cm(E[0] - cx)}  y ${cm(E[1] - cy)}  z ${cm(E[2])} cm from the window's middle · turn ${(head.yaw * 180 / Math.PI).toFixed(0)}°\n` +
    `dist   face fit ${cm(head.zFace)} · irises ${cm(head.zIris)} cm (using ${settings.dist})\n` +
    `face   ${head.ms.toFixed(1)} ms · ${head.frames.length} fps · ${headLive() ? head.delegate : 'LOST'}\n` : 'eye    not tracked: 55 cm in front of the middle\n') +
    `window ${((R.R - R.L) * 100).toFixed(1)} × ${((R.T - R.B) * 100).toFixed(1)} cm, ${document.fullscreenElement ? 'fullscreen' : 'in the page'} · ${settings.version}`;
  // the camera picture's eye dots
  const c = $('pipc'), v = head.video; if (!v || !v.videoWidth || $('pip').hidden) return;
  if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; }
  pctx.clearRect(0, 0, c.width, c.height);
  if (!head.last || !headLive()) return;
  const { ax, ay, bx, by } = head.last, s = c.width / 640;
  pctx.fillStyle = '#22d3ee'; for (const [x, y] of [[ax, ay], [bx, by]]) { pctx.beginPath(); pctx.arc(x, y, 5 * s, 0, 7); pctx.fill(); }
}, 120);

/* Sketchfab */
const sk = new SketchfabView({ box: $('skBox'), msg: $('skMsg'), follow: () => $('skFollow').checked, guides: true });
sk.setGuides($('skGuides').checked);
$('skGuides').addEventListener('change', () => sk.setGuides($('skGuides').checked));
$('skUrl').value = $('skPick').value;
$('skLoad').addEventListener('click', () => sk.load($('skUrl').value));
$('skUrl').addEventListener('keydown', e => { if (e.key === 'Enter') sk.load($('skUrl').value); });
$('skPick').addEventListener('change', () => { const v = $('skPick').value; if (v) { $('skUrl').value = v; sk.load(v); } else { $('skUrl').select(); $('skUrl').focus(); } });

window.mw = { settings, head, win, sk };   // tests
