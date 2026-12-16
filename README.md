# Lomo Wide Companion

Mobile-first, offline-capable field aid for the original Lomo’Instant Wide. Traditional Chinese and English. No backend, AI, analytics or third-party application runtime. Only application assets are cached. Video and photos stay in memory. Stopping the camera restores the demo.

## Run

Serve this directory over HTTPS or run `python3 -m http.server 8000 --bind 127.0.0.1` and open http://127.0.0.1:8000 on the same computer. For GitHub Pages use main, root directory. Bump the cache version in sw.js with each release. Close old tabs after updating. On iPhone use Safari → Share → Add to Home Screen → Open as Web App. Allow camera access, then select the phone lens and equivalent focal length in settings. Landscape is preferable.

## Model and sources

[Lomography body and attachment manual](https://cdn.downloads.lomography.com/downloads/lomo-instant-wide-manual.pdf) English specs and Lens Kit. [Fujifilm picture size](https://www.instax.com/wide400/en/spec/). [Camera enumeration limits](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/enumerateDevices).

- Standard 90 mm (35 mm equivalent), 0.6 m / 1–2 m / infinity. Auto f/8 or f/22, 8 s to 1/250 s. Built-in automatic flash GN 13 m, enabled at startup. ISO 800, image 99 × 62 mm.
- Attachment 21 mm equivalent, specified 90° field, minimum 0.3 m. English manual says closest 0.6 m ring for 0.3 m, otherwise infinity. Traditional Chinese text lists 0.5 m. Use closest physical mark. Swap finder.
- Manual source focal length is an approximation. Crop uses equivalent focal ratio and orientation. Partial view warning when the source is too narrow. No reconstruction or lens detection. Avoid digital zoom. The demo uses a virtual 21 mm source.
- Ring thresholds 0.9/2 m and 0.4 m, dioptric blur coefficients, central guide, radial warp and edge falloff are heuristics. Distance input is the subject plane. The point selected by tapping represents the subject, edges represent a distant background. There is no depth map.
- Source luma and subject/surround contrast drive recommendations. After gain, the histogram and clipping indicators describe the preview. Gamma 2.2, one-stop multipliers, illustrative radial fill with inverse-square distance. 0.9 and 3 m are warning thresholds, not rated flash limits. No exposure metadata, film density curve or physical metering. HDR can mask clipping. Do not infer exact shutter speed or sharpness.

## Extension boundaries

model.js holds independent lens profiles and pure recommendation functions. Add per-body and per-lens correction values here after matched-film testing. app.js handles source, rendering, controls and session state. Extend sources with distance providers (manual/AR) and capture modes (Auto/Bulb/multiple exposure), profiles with close-up. Future storage can pair versioned prediction snapshots with scans via a local repository and a separately consented Firebase adapter. No records or sync implemented.

## Tests

Run `node tests/model.cjs`. With Python Playwright and Chromium installed, start the server above then run `python tests/browser.py http://127.0.0.1:8000/`. Set CHROMIUM to a custom binary if required. The browser test uses an injected Canvas MediaStream and simulates denial and a missing device. Validate Safari on hardware separately, including orientation, lens labels, permissions, offline launch and flash comparisons.
