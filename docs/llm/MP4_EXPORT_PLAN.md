# MP4 rotation export: scope (2026-12-03), plan and build (2026-12-04)

The camera's Rotation (GIF) is capped by the format: 256 colors, delays in 1/100 s (no 60 fps), and size grows fast
with pixels (720 px wide, 25 fps, 12 s is already 7.6–9.2 MB; DEV_PLAN phase 11). An MP4 (H.264) has none of these
limits: full color, 30 or 60 fps, 1080p or 4K at a similar or smaller file size. This scopes making one in the
browser, on GitHub Pages, without a server.

## What exists to build on

`src/ui/rotationGif.ts` (89 lines) already does the hard part, and none of it is GIF-specific except the last step:

1. the page around the globes drawn once, as a layer under them and one over them (html-to-image);
2. per frame: turn the globes with the stage's `setview`, redraw and copy the canvas with `draw`, composite the three
   layers into an OffscreenCanvas;
3. quantize and LZW-encode (gifenc). Only this step changes.

Progress, Cancel, the page cover and restoring the view afterwards are already in `App.svelte`.

## Options for encoding

| | WebCodecs `VideoEncoder` + MP4 muxer | `MediaRecorder` on `canvas.captureStream()` | ffmpeg.wasm |
|---|---|---|---|
| How | Encode each composited frame as fast as it is made, mux into MP4 in memory | Play the turn live for 12 s and record it | Encode frames with a WASM ffmpeg |
| Frame timing | Exact (timestamps set per frame) | Real time: a slow frame is dropped or stretched | Exact |
| Resolution | Any even size up to 3840 × 2160 (H.264 level 5.2) | What the machine can draw live; 4K likely drops frames | Any |
| Output | H.264 MP4 with an index (plays in QuickTime, PowerPoint, browsers, phones) | Chrome 126+ writes MP4/H.264 (fragmented); Firefox only WebM | Any |
| Size on the page | Muxer loaded on click (below) | Nothing | ~30 MB core; single-threaded on Pages (no COOP/COEP, so no SharedArrayBuffer): very slow |
| Verdict | **Recommended** | Simpler but lower quality and nondeterministic | Ruled out (rule 1, rule 2) |

## Measured here (2026-12-03, headless Chromium 156, this VM, no GPU)

- `VideoEncoder` is only available in a secure context: not at `http://web:5173` (the browser tool's address), yes
  at `http://localhost` and on Pages (https). Testing needs a localhost forwarder in the browser tool (done once for
  this scope; a 10-line `net` pipe in the script).
- `isConfigSupported`: H.264 1080p and 4K, VP9 4K and AV1 4K all supported (software OpenH264 here; Chrome, Edge and
  Safari use hardware encoders where present). `MediaRecorder.isTypeSupported('video/mp4;codecs=avc1')`: true.
- Software H.264 encode of 1080p frames: about 200 ms per frame on this VM (60 frames in 12.3 s). A laptop's hardware
  encoder is typically 5–20 ms. Rendering and compositing come on top (GIF here: 81 s for 300 frames at 720 px with
  software graphics).
- Muxers, bundled for the MP4 path only and minified:
  - **mp4-muxer 5.2.2** (MIT): 31 kB, 9 kB gzipped. Deprecated by its author in favour of Mediabunny; the API is frozen
    and MP4 boxes do not change, so it is usable as is.
  - **Mediabunny 1.66.x** (MPL-2.0, maintained, releases weekly): 211 kB, 54 kB gzipped (does not tree-shake much).
    Also handles encoder back-pressure and codec strings (`CanvasSource`), so less of our own code.
  - Our own muxer: one video track, constant frame rate, in memory (`ftyp`, `moov` with `avcC` from the encoder's
    `decoderConfig.description`, `stts`/`stss`/`stsz`/`stsc`/`stco`, `mdat`): about 150–200 lines with no dependency,
    but player compatibility (QuickTime, PowerPoint) is easy to get subtly wrong and hard to test here.

## Expected output

12 s, one turn, north up (as the GIF). 1080p at 30 fps around 6–8 Mbit/s: about 9–12 MB; at 60 fps a little more
(frames differ less). 4K: 3–4 times that. Time to make: seconds to tens of seconds with a hardware encoder, a few
minutes on a slow machine without one (the cover shows progress, Cancel works).

## Trade-off against the GIF

An MP4 is sharper, smoother and smaller per pixel, but it does not play by itself everywhere a GIF does: in slides it
needs "loop" set, in chat apps and READMEs a GIF animates inline and an MP4 may not. Recommended: add MP4 next to the
GIF (the camera is already a menu), not instead of it.


## Decisions (2026-12-04)

- **Beside the GIF**: a third entry in the camera menu, Rotation (MP4); the GIF stays as it is.
- **Muxer: mp4-muxer 5.2.2** (MIT, ~9 kB gzipped, loaded on click like gifenc). Deprecated, but MP4 boxes do not
  change and we use one video track at a constant frame rate.
- **Fixed 1080p, 30 fps**: no size or frame-rate choice. 12 s, one turn eastward, north up, as the GIF: 360 frames
  1° apart, the last turning into the first. **Raised to 60 fps the same day** (720 frames 0.5° apart, H.264 level
  4.2, 12 Mbit/s) on a wrong guess about the user's stutter (below); 30 or 60 is open again.
- **No H.264 encoder: the entry is hidden** (no VP9 fallback). Where `VideoEncoder` is missing (Firefox before 130,
  any page not in a secure context) or the 1080p H.264 config is not supported, only the PNG and GIF show.

## Implementation plan

Branch `mp4-export`. One new dependency (mp4-muxer), no change to saved views, links, data or the GIF's output.

1. **The frame size.** "1080p" means the picture fitted inside 1920 × 1080, keeping the crop's shape (globes,
   labels, legend, timeline under the heading, as the GIF frames it), both sides rounded down to even (H.264 4:2:0).
   No letterbox: the shape is the page's, as in the PNG and GIF. A wide window gives about 1920 × 1150 → fitted to
   ~1800 × 1080; a narrow or phone window a portrait video. A pure function `videoSize(width, height)` in
   `rotationVideo.ts`, with a short test in `tests/` (fits the box, keeps the ratio within a pixel, even sides).
2. **Sharper globes for the export** (`globeStage.ts`, ~15 lines). Today the canvas is drawn at
   `min(devicePixelRatio, 2)`, so on a 1× screen 1080p frames would be upscaled. A `pixelratio` event on the canvas
   (detail: a ratio, or 0 for the default) calls `renderer.setPixelRatio()` and redraws; cells and viewports are in CSS
   px, so nothing else moves. The export sets it to `k` (output pixels per CSS px) for its duration and restores it in
   `finally`. The GIF keeps today's ratio (its `k` is below 1). Check: stipple dots and columns are sized on the
   surface, so they look the same; coastlines are 1 px WebGL lines and get thinner relative to the picture (as on a
   retina screen today), accepted unless they look wrong.
3. **Share the frame pipeline** (moved code). Out of `rotationGif.ts` into one function, e.g.
   `rotationFrames(root, keep, heading, width, maxHeight)` → `{ width, height, frame(turn): OffscreenCanvas, done() }`:
   the view read, the crop, the two html-to-image layers (at `pixelRatio: max(1, k)`, so text stays sharp at 1080p),
   the background with the heading, `setview` + `draw` per frame, and `done()` restoring the view and pixel ratio.
   `rotationGif()` then only samples the palette, quantizes and writes frames; its output must stay identical (check
   one GIF before and after).
4. **`src/ui/rotationVideo.ts`** (~70 lines).
   - `VIDEO = { width: 1920, height: 1080, fps: 30, seconds: 12 }` and
     `config = { codec: 'avc1.640028' (H.264 High, level 4.0, enough for 1080p30), width, height, bitrate: 8e6,
     framerate: 30 }`.
   - `canEncodeVideo()`: `'VideoEncoder' in window` and `VideoEncoder.isConfigSupported(config)` at 1920 × 1080, cached
     (any fitted size is smaller, so the same level holds).
   - `rotationVideo(root, keep, heading, onProgress, signal)`: mp4-muxer `Muxer` with `ArrayBufferTarget`,
     `fastStart: 'in-memory'` (index at the front, so it plays while downloading and in QuickTime); a `VideoEncoder`
     whose output goes to `muxer.addVideoChunk`; per frame a `VideoFrame` of the composited canvas, timestamp
     `i * 1e6 / 30` µs, a key frame every 2 s, `close()`d after `encode()`; wait (on `dequeue`) while
     `encodeQueueSize` is above a few frames, so slow software encoders do not pile up 8 MB frames; progress and Cancel
     between frames as for the GIF; then `flush()`, `finalize()`, a `video/mp4` Blob. On cancel or error the encoder
     is closed.
5. **Camera menu and App.**
   - `CameraMenu.svelte`: a third entry "Rotation (MP4)", "One full turn, 12 s, 1080p, for slides and video", shown
     when an `mp4` prop is true. `App.svelte` sets it once from `canEncodeVideo()` on mount; the same entry in
     `compactActions` (smaller screens).
   - The GIF's cover and state become one recording state with its kind (`{ kind: 'GIF' | 'MP4', done, total, abort }`),
     so the cover says "Making the MP4… n / 360", Cancel works, the orientation symbol hides, and `shooting` disables the
     camera as now. File name `hydroviewer-<metric>-<year>.mp4`.
   - Like the GIF: no notes under the timeline (open question for both, phase 17).
6. **Checks.**
   - `npm run check`, `npm test` (the new size test, broken once on purpose), `npm run build`.
   - Browser tool, one-off script through a localhost forwarder (`VideoEncoder` needs a secure context): make an MP4
     with one and with three globes; load the Blob into a `<video>` and check its duration (12 s), size and that it
     decodes (a frame drawn to a canvas, screenshot read); time it here (software OpenH264, ~200 ms a frame: expect
     2–3 minutes). This replaces ffprobe, so no ffmpeg image on the tight Docker disk.
   - The menu without an encoder: the page at `http://web:5173` (not a secure context) shows only PNG and GIF.
   - On the user's machine (cannot be done here): play the file in a browser, QuickTime and PowerPoint (looped).
7. **Docs**: `DEV_PLAN.md` stack table (mp4-muxer row) and a phase 18 entry; `CLAUDE.md` camera paragraph; this plan
   marked built with measured sizes and times.

Order: 3 (moved code, GIF unchanged) → 2 → 1 and 4 → 5 → 6 → 7. Commits only when asked.

## Built (2026-12-04)

As planned, except:

- No unit test for `videoSize()`: tests import only modules whose own imports are types, and `rotationVideo.ts`
  imports the frame pipeline; a separate module for three lines was not worth it. The sizes were checked in the
  browser instead.
- The menu learns of the encoder once, on mount (`canEncodeVideo()`, cached).

Checked in the browser tool (1440 x 900 window, headless Chromium, software OpenH264, no GPU, through a localhost pipe
for a secure context):

- At `http://web:5173` (not secure) the camera menu lists PNG and GIF only; at `http://localhost:5173` also the MP4.
- One globe: 1460 x 1080, 12.0 s, 9.8 MB, 158 s to make. Three globes: 1460 x 1080, 12.0 s, 11.9 MB, 394 s. Both
  played in a `<video>` and a frame at 3 s decoded and looked right (heading, labels, globes, legend, timeline).
- Cancel after 5 s: no download, no notice, the cover gone, the canvas back at the screen's pixel ratio (1.22 during).
- The GIF from the shared pipeline: two runs of the new code differ from each other as much as from the old code's
  (palette noise inside the globes only), so its output is unchanged.
- To do on the user's machine: play the MP4 in QuickTime and PowerPoint (looped), and time it with a hardware encoder.

### The stutter (2026-12-04)

The user's videos stuttered at 30 and at 60 fps. Files made here were even (PyAV: every timestamp one frame step, the
globe's centre moving 6.8 ± 0.4 px a frame at 30 fps, 3.2 ± 0.1 at 60). The guess "30 fps judder" (and the switch to
60 fps) was wrong: the user's files held 96 of 360 and 186 of 720 frames, I and P only, at frames 0, 4, 8, …. Their
SEI names x264 (`bframes=3`, `rc_lookahead=40`): Firefox on Linux, whose WebCodecs encoder is the system's
ffmpeg/x264. Every B-frame was lost: mp4-muxer treats a chunk's timestamp as its decode time unless given a
composition offset and throws "Timestamps must be monotonically increasing" for a B-frame, which comes after the later
frame it depends on; the throw was inside the encoder's output callback, so nothing failed.

Fix: chunks are kept until `flush()`, then muxed in decode order with the k-th chunk decoding at the k-th smallest
timestamp and every presentation time moved later by the reordering delay (the largest amount a chunk's decode time
would run ahead of its own timestamp). mp4-muxer writes no edit list and only offsets of zero or more (`ctts` version
0), so the first frame shows after that delay (2 frames, 33 ms at 60 fps, for x264's defaults; 0 for Chrome, whose file
is unchanged). Fewer chunks than frames now fail the export with a notice instead of a broken file. Checked: real x264
packets with B-frames (made with PyAV, decode order 0, 1, 3, 2, 5, 4, …) returned by a stand-in `VideoEncoder` for the
app's own timestamps: 720 chunks muxed, decode times increasing, each at or before its presentation, all 720 numbered
frames decoded back in order; and a real Chrome export, 720 frames, delay 0.

Open: 30 or 60 fps (60: 16.2 MB for one globe, 375 s here; 30: 9.8 MB, 158 s). Kept at 60 when committed.

## 4K (2026-12-04, branch `mp4-4k`)

A choice of 1080p or 4K under the MP4 entry, for big screens and blowups. 4K is the box 3840 x 2160 (the picture fitted
in the page's shape, sides even), H.264 High level 5.2 (up to 4096 x 2304 at 60 fps), 40 Mbit/s. Each size is offered
where the browser says it can encode it. The pipeline needed nothing new: the stage draws the globes at the picture's
pixels per CSS px (about 2.7 for a 1440 px window) and html-to-image renders the page layers at that ratio. Measured
here, one globe at 1440 x 900: 2920 x 2160, 720 frames 1/60 s apart, 42.3 MB, 491 s with software encoding; a frame
at 3 s was sharp (heading, labels, legend, timeline, globe), the coastlines thin but visible. Not handled: a browser
that caps the WebGL drawing buffer below the requested size (Chrome's cap is far above it; the canvas is about
3900 x 2400 here).
