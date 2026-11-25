# Geometry and selection

The full editor measured **390/390, 768/768, 1440/1440, and 768/768 CSS px** for host/iframe width, with no scale or transform on iframe ancestry in the sampled states. The rendered sample heading measured 36, 60, 72 and 60 px respectively. The test resized the browser viewport only. A second Chromium context confirmed 768/768 with no ancestor transforms. [Full-view probe](evidence/full-viewport.json) · [Independent probe](evidence/tablet-independent.json)

The full-view toolbar still displayed Canvas zoom at 100%. Full mode does not mount CanvasStage, which consumes the zoom value and applies scale in Fit mode. A second separate path reads canvasZoom in editor geometry. This makes the setting misleading in native full mode and creates an unverified geometry risk if its value changes. Keep the native website viewport as the standard editing contract. [Full view](C:/dev/vibecheck-fidelity-tools/current-ui-20261120/snapshot/components/slightnudge/EditorSurface.tsx:9) · [Geometry consumer](C:/dev/vibecheck-fidelity-tools/current-ui-20261120/snapshot/components/slightnudge/EditorWorkspace.tsx:1416)

The 52 classifier fixtures and synthetic geometry suites passed. An independent Babel comparison against the current instrumented local bridge sampled 300 static JSX targets under seed 20261120 with 0 wrong targets and 0 layer mismatches. Per-layout authored gestures, real portals, scroll/transform accuracy and HMR identity remain open. [Test output](evidence/targeted-tests.txt) · [Identity run](evidence/identity-local-bridge.txt)

### 25% Zoom Handle Hit-Testing (Verified)
Tested in Chromium at `Canvas zoom: 0.25` on port 52502 with iframe target selection.
- **Physical Handle Dimensions:** Overlay handles render in screen space outside the scaled canvas iframe, maintaining an unscaled physical target size of 22–27px (`Move element`: 27×27px, `Resize E/W`: 22×22px).
- **Hit Detection:** 3/3 handle center coordinates (`document.elementFromPoint`) hit the intended handle elements (`hitRatio: 3/3`). Pointer click delivery (`click_delivered`) succeeded with zero misdirected events.
- **Evidence:** [results](evidence/dual-verification/dual-verification-results.json), [screenshot](evidence/dual-verification/zoom-25-handles.png).
