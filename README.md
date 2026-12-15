# fast-eyes

Fast Eyes is an educational library for the foundations of fast, local AI perception, as a robot or other physical AI
needs it with no internet: webcam (or a video, or a shared screen) to people, heads, hands, things and depth in 3D, live,
on the laptop's GPU through WebGPU, with a simulated (or real) SO-101 arm that stops for people. No install, nothing
uploaded.

## Measured speed

On the live page, Apple M5 Max, Chrome (version not recorded), 14 Dec 2026, one person at a desk, webcam:

| Where | Body + head (YOLO26n-pose) | Objects (YOLOE-26n) | Depth (Depth Pro 2 S, 4 frames, every 2nd frame) | Hands (MediaPipe) | Whole frame | Rate |
|---|---|---|---|---|---|---|
| Section 1 readout (medians per run; frame median, 200 frames) | 8.6 ms | 9.5 ms | 31 ms | 2.6 ms a frame on average | 43 ms median, 37.0 ms mean | 24 fps |
| Section 2 HUD (with the simulated arm) | 9.3 ms | 9.8 ms (masks) | 31.0 ms | | | 23.8 fps |

Earlier (Dec 2026, same machine): body and head pose 9.8 ms, 28 fps without the arm. Inference times include the GPU work
and reading the result back. Machines without WebGPU fall back to WebAssembly on the CPU, which is far slower (a cloud
VM with no GPU: about 450-700 ms a frame).

**Live page:** https://grassyhilltop.github.io/fast-eyes/

This repository started as a copy of Fast Eyes 15.1
(https://grassyhilltop.github.io/redbuttonbench/fast-eyes/, mirrored with notes and research in
`grassyhilltop/tiny-cua`, branch `rlvr-transfer-eval`, folder `demo/fast-eyes/`). That page stays where it is.

## Layout

| Path | What |
|---|---|
| `index.html` | the page (HTML, CSS and the main script) |
| `world.js` | the 3D world view: depth, people, hands, objects, the arm, the camera |
| `arm.js`, `tof.js` | the SO-101 arm (Web Serial) and its wrist 8x8 depth sensor |
| `hands.js`, `hmr.js`, `ocr.js`, `objmem.js`, `tsdf.js`, `map*.js`, `picosam.js`, `scan.js` | the other modules |
| `magicwin.js` | the magic window (head-coupled 3D): one face tracker per page, windows with an off-axis projection on their real place on the screen, Sketchfab's camera moved with the head; used by `index.html` (section 1 and section 3) and `magic-mirror/` |
| `magic-mirror/` | the magic window's test page: every dial, the versions tried (v1-v3) as presets, lessons learned |
| `models/` | the model files the page loads (parts under 50 MB for Pages), licences, `models/index.html` |
| `media/` | recordings and posters |
| `arm/so101/` | the SO-101 URDF and meshes (Apache-2.0, TheRobotStudio) |
| `scans/`, `sample/`, `testset/`, `src/` | the sample room splat, a sample image, the small UI test set, training source |

Two optional, large downloads are not copied here and load from the old site instead: the MobileCLIP2-B text encoder
(127 MB, text prompts) and InstantHMR medium (body mesh, about 100 MB per variant, research-only licence).

## Working on it

Serve the folder (`python3 -m http.server`) and open it in Chrome with WebGPU. Bump the `?v=` cache-buster of a module
in `index.html` when you change it.

## Changes from 15.1 (14 Dec 2026)

* **Landing:** the demo recording (a Loom embed) is the first thing on the page; the Timed Up and Go room recording moved
  to the end (section 6, Figure 7).
* **Section 1:** your webcam is source 1 (one click), YouTube 2 (a plain link box, prefilled, with the lineup as a
  picker that fills the box), your screen 3. Small switches above the views: Magic mirror, Mirror, Depth, Hands,
  Objects (YOLO), Text (OCR). On the webcam OCR is off by default; hands, the everyday YOLO and depth are on. Under the
  views: body + head, objects, depth and whole-frame times (medians per run) with frames per second, and a bar of the
  average time per frame by stage.
* **3D view mirror:** when the webcam is shown mirrored, the 3D view is mirrored too (both sections). Done in the
  projection only (`world.js` `view3`, `setMirror`): no object's matrix changes, so the arm's kinematics and its stops
  are untouched. Labels are flipped back to read the right way; drags follow the hand.
* **Magic mirror:** first tried in section 1's 3D view (`world.js` `magicPose`, off on the main page since round 2); it
  now lives on its own test page, `magic-mirror/` (below). A drag takes the 3D view; double-click gives it back.
* **Section 2:** the 3D view starts "from behind and above" (unless picked by hand), so the person and the simulated
  arm are both in view; with the mirror the arm is on the left, as in the webcam.

## Round 2 (14 Dec 2026)

* Section 1: no magic mirror switch; the switches are Depth, Hands, Objects (YOLO), Mirror, Text (OCR). YouTube: the
  bookmarked lineup (Harlem Shake, Stretch 3, industrial arms, WARPED, LeKiwi, UMI on a Budget, the Harlem Shake
  compilation) beside the link box, and a confidence slider.
* One confidence: section 1's slider is a view of the Detector card's. A value set by hand stays when the model reloads.
  The everyday YOLOE's default is now 0.60. People (YOLO26n-pose) take the same value in section 1, never below 0.40;
  in section 2 they stay at 0.40, because the arm's people stop reads them. Why 0.60: on YouTube thumbnail frames
  (480x360) the pose model scored bottles and a basket in the LeKiwi clips as people at 0.41, 0.56 and 0.59, and the
  everyday YOLOE at up to 0.52; Harlem Shake's dancers mostly score 0.63 or more (0.5 and 0.6 keep the same dancers
  but one).
* Header: what Fast Eyes is for (teaching fast local perception for physical AI; the SO-101 stop-for-people project).
* Section 2: the depth points are on by default; the 3D view is head-on from behind the webcam, pulled back so the
  person and the arm are both in view.
* `magic-mirror/`: the head-coupled 3D test page (a Johnny Lee style tube with targets behind the screen, objects, a
  room, and Sketchfab models).

## Round 3 (15 Dec 2026)

* Landing: the title, the two paragraphs and the demo in one centred column as wide as the video (50vh tall), so section
  1's heading shows above the fold on a laptop (784 px of 860 on a 1512 × 860 window). Both Loom embeds start at 0 (`t=0`).
* Section 1: pressing play on the YouTube player starts source 2 (the capture and the 3D view) in that click; the magic
  window (Fig. 2c, Johnny Lee's tube) with a recording of it beside (Fig. 2d).
* New section 3, magic window objects: glTF and scanned objects and the sample room behind the glass (Fig. 5a), and any
  Sketchfab model (Fig. 5b) with its camera moved by the head. Section 2's settings cards follow it. Screens, Speed,
  Models and More are now sections 4 to 7; figures 5 to 7 are now 6 to 8.
* Magic window v3 (`magicwin.js`): parallax 0.5 by default (dial 0 to 2.5); distance from the whole face's fit scaled by
  the iris distance (steadier than the irises alone); a quarter of the eyes' motion for head turns; a strafe dial (0 is
  a real window); fullscreen button in the lower right; a click on a window starts the camera. Sketchfab: the camera
  slides and turns about a point in front of the model (a turn-to-slide dial on the test page) instead of orbiting the
  model's centre.
