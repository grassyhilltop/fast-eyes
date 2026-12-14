# fast-eyes

Fast computer vision in the browser: webcam (or a video, or a shared screen) to people, hands, things and depth in 3D,
live, on the laptop's GPU through WebGPU. No install, nothing uploaded.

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
* **Magic mirror (section 1, webcam):** the drawn camera follows the viewer's head (the nearest person's eyes from
  YOLO26n-pose) with an off-axis projection through a virtual window in the webcam's screen plane, from the head's
  mirror image behind it (`world.js` `magicPose`). Nobody in view for 1.2 s, or the switch off: the slow orbit as before.
  A drag takes the view; double-click gives it back. Tune it from the console: `world.mod.magicTune({ gain: 2, d0: 0.65 })`.
* **Section 2:** the 3D view starts "from behind and above" (unless picked by hand), so the person and the simulated
  arm are both in view; with the mirror the arm is on the left, as in the webcam.
