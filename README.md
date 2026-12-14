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
