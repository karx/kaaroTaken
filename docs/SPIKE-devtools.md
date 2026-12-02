# Spike: "Cheater", detecting that DevTools was opened

Status: **spike, nothing here is a product promise.** The detector landed on `main` via PR #7 (re-land of #5). Motion polish lives on `feat/cheater-motion`.
Everything runs in the visitor's tab. Nothing is sent, nothing is stored (AGENTS.md rules 1 and 2 hold).

## What was built

| Piece | Where |
| --- | --- |
| Six heuristics + noisy-OR combiner (`createDetector`) | `src/devtools/detect.js`, `src/devtools/debugger-worker.js` |
| Full-page "Cheater" overlay, CSS-only motion (fly + reduced smooth motion) | `src/ui/cheater.js`, `styles/cheater.css`, tokens in `styles/tokens.css` |
| `[kaaroTaken]` structured logger, ring buffer, `?debug=1` | `src/lib/log.js` |
| Copyable JSON report, `window.kaaroTaken.report()` | `src/lib/diagnostics.js`, `src/main.js` |
| Unit tests (22) · smoke (overlay both motion modes, simulated detection) · axe with the overlay open | `tests/devtools.test.mjs`, `tests/smoke.mjs` |

The overlay: dark editorial, "We noticed you looking back." The whole viewport takes part. In full motion the dossier recedes, a veil dims the page, a red-black band sweeps the screen, and a unicorn glides in on a curved path with a soft trail; the card and its type then resolve in. Dismiss reverses the sequence. Under `prefers-reduced-motion: reduce` the same scene appears as a **reduced smooth motion** path: slow crossfades and tint only — no flight, scale, parallax or loops — and the preference is honoured live if it changes while the overlay is open (`data-motion="calm"`). It is a modal dialog (`role=dialog`, `aria-modal`, page behind made `inert`, focus trapped, Esc or the button dismisses after a leave fade). It shows **once per page load**, tracked in memory only, so a reload can show it again; no storage.

## Motion

All motion is CSS (`styles/cheater.css`). JS only toggles `data-motion`, `data-leaving`, `data-settled`, `data-retune`, and the `has-cheater*` / `cheater-animating` classes on `<html>`. Properties animated are **transform and opacity only** (no layout, no `filter`, no `background-position`). `will-change: transform, opacity` is applied for the enter (~2.3 s) and the leave, then removed. Durations and easings are custom properties on `:root` in `styles/tokens.css`:

| Token | Value | Role |
| --- | --- | --- |
| `--k-ease` | `cubic-bezier(0.2, 0.7, 0.1, 1)` | general decelerate (existing) |
| `--k-ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | recede / card settle |
| `--k-ease-in` | `cubic-bezier(0.55, 0.05, 1, 0.45)` | leave |
| `--k-ease-in-out` | `cubic-bezier(0.45, 0.05, 0.2, 1)` | sweep |
| `--k-ease-fly` | `cubic-bezier(0.22, 0.82, 0.16, 1)` | unicorn path |
| `--k-cheater-recede` | `640ms` | page scale + fade |
| `--k-cheater-veil` | `700ms` | backdrop dim |
| `--k-cheater-sweep` | `1100ms` | full-bleed band |
| `--k-cheater-fly` / `--k-cheater-fly-delay` | `2000ms` / `120ms` | unicorn glide |
| `--k-cheater-trail` | `2000ms` | soft trail |
| `--k-cheater-card` / `--k-cheater-card-delay` | `620ms` / `1320ms` | card appear |
| `--k-cheater-resolve` | `480ms` | type stagger |
| `--k-cheater-leave` | `520ms` | full-motion exit |
| `--k-cheater-calm-in` / `--k-cheater-calm-leave` | `900ms` / `640ms` | reduced smooth motion |

t = 0 is the moment the overlay node is appended.

### Full motion (`data-motion="fly"`)

| Phase | Start | Duration | Property | Easing |
| --- | ---: | ---: | --- | --- |
| Page recedes (dossier scales to 0.975, opacity 0.4) | 0 | 640ms | `transform`, `opacity` | `--k-ease-out` |
| Veil dims | 0 | 700ms | `opacity` | `--k-ease` |
| Scan lines fade in | 0 | 700ms | `opacity` | `--k-ease` |
| Full-bleed sweep | 80ms | 1100ms | `transform` (`translate3d`), `opacity` | `--k-ease-in-out` |
| Unicorn glide (curved keyframed path) | 120ms | 2000ms | `transform`, `opacity` | `--k-ease-fly` |
| Trail stretches and shimmers out | 120ms | 2000ms | `transform` (`scaleX`), `opacity` | `--k-ease` |
| Wing flap / tail (finite, during the flight only) | 120ms | ~2s | `transform` (`rotate`) | `ease-in-out` |
| Card settles | 1320ms | 620ms | `opacity`, `transform` (`scale(0.98)` → none) | `--k-ease-out` |
| Type resolves (eyebrow → title → lede → signal → why → actions) | 1400–1900ms | 480ms each | `opacity` | `--k-ease` |
| Landing gleam (two pulses, then still; no loops) | 2050ms | 1400ms × 2 | `opacity`, `transform` (`scale`) | `--k-ease-in-out` |
| Leave: flyer eases off, card + veil fade, page restores | 0 (of leave) | 520ms (card 400ms) | `transform`, `opacity` | `--k-ease-in` |

There is no infinite bob or sparkle loop after landing.

### Reduced smooth motion (`prefers-reduced-motion: reduce` or `data-motion="calm"`)

A designed gentle version, **not a hard cut**. The unicorn appears in place. The page does not recede.

| Phase | Start | Duration | Property | Easing |
| --- | ---: | ---: | ---: | --- |
| Veil tint | 0 | 900ms | `opacity` | `ease` |
| Scan fade | 0 | 900ms | `opacity` | `ease` |
| Unicorn fades in at rest | 180ms | 900ms | `opacity` only | `ease` |
| Card fades in | 240ms | 900ms | `opacity` only | `ease` |
| Static trail remnant fades | 280ms | 900ms | `opacity` only | `ease` |
| Type resolves (same order, slower) | 320–760ms | 800ms each | `opacity` only | `ease` |
| Leave: veil, flyer and card crossfade out | 0 (of leave) | 640ms | `opacity` only | `ease` |

No translation, scale, parallax, flying, flapping, sweeping or gleams. A live change of the media query while the overlay is open sets `data-motion`. If the unicorn is still mid-flight, it fades out for 200ms (`data-retune`) and then parks in place, so the path is not snapped.

`styles/dossier.css` still snaps every *other* animation to its final state under `prefers-reduced-motion: reduce`. That rule is scoped to `body > :not(.cheater)` so these overlay fades are allowed to run.


The subtle line under the title names the strongest signal and its confidence, e.g. `Signal: window size delta 420 px (width) · confidence medium · +1 more`. "How we know" lists every fired heuristic with its raw measurement.

## How DevTools can be detected (and why nothing is certain)

No browser exposes "DevTools is open" to a page, on purpose. Every technique is an inference from a side effect, so none is trusted alone. Each heuristic reports `{ fired, weight, confidence, measure }` separately; the combiner is a noisy-OR, `score = 1 − Π(1 − weightᵢ)`, and the overlay opens at `score ≥ 0.55`. By construction no single weak signal (shortcut 0.25, "gap already large at load" 0.4) can open it alone.

### Heuristics, with what was actually measured

Measured in **Chrome 156 on Linux, headful, under Xvfb, DevTools docked right** (`--auto-open-devtools-for-tabs`, and F12 pressed by `xdotool`), served by a throwaway lab page that beacons detector state, on plain Chrome with no CDP automation attached. Firefox, Safari, Edge, Windows/macOS and phones were **not** tested; their rows are expectations, labelled as such.

| # | Heuristic | Default | Weight | What it looks at | Chrome 156 result (lab) | Main false positives | Main false negatives |
| - | --- | --- | --- | --- | --- | --- | --- |
| 1 | **Window size delta** `window-delta` | on | 0.6 grew ≥ 120 px since load · 0.4 already large at load · 0.2 if zoom changed | `outerWidth − innerWidth` (and height) vs a baseline taken at load, with the zoom change since load divided out | Docked right: gap went 0 → 555 px, fired. Quiet when closed. | Browser sidebars/split view, dragging the window edge, OS zoom changes, vertical tab bars, a window dragged between monitors of different DPI | **Undocked/detached DevTools (gap stays 0)**, DevTools already open before load with no baseline, mobile/touch (skipped), kiosk/fullscreen |
| 2 | **Resize jump** `resize-jump` | on | 0.5 | Viewport shrank ≥ 150 px while the outer window kept its size (what docking does) | Fired together with #1 in the same event. Dragging the window resets it. | Pinch zoom, on-screen keyboards, collapsing a toolbar | Same as #1: undocked, or DevTools open before load |
| 3 | **Console getter** `console-getter` | on | 0.7 (0 under automation) | We `console.debug` an `Error` whose `name` is a counting getter. A closed console reads it once per call; an open DevTools reads it again to render the entry. Fires when reads > calls. | **Best single signal in Chrome 156.** Closed: reads = calls (5/5). DevTools open at load: 10 reads / 5 calls, fired at ~416 ms. Opened later with F12: fired ~330 ms after the keypress. **Undocked: this was the only heuristic that fired** (score 0.70). | Any attached tool that renders console output: Playwright/Puppeteer (CDP `Runtime.enable`), some extensions (React/Vue devtools, Sentry-style wrappers), browsers that proxy console to a remote inspector. Hence the `navigator.webdriver` guard | Firefox (renders objects lazily, so the getter is probably never read until expanded; **untested**); Safari (untested); Chrome with the console filtered or with DevTools closed but the *remote* inspector off |
| 4 | **console.table timing** `console.table` | **off** (`?detect=table`) | 0.6 | `console.table` of 2,000 cells: ~0 ms with no console, several ms when DevTools renders it | Closed ≈ 0 ms; open ≈ 3.5 to 11 ms (lab). | Slow/throttled CPUs, background tabs, GC pauses | Fast machines with a fast DevTools; Firefox differs. Off by default because it prints a table into the visitor's console |
| 5 | **Keyboard shortcut** `shortcut` | on | 0.25 | `keydown` of F12, Ctrl+Shift+I/J/C/K/E/M, ⌘⌥I/J/C/K | F12 seen at the exact keypress. The overlay did not open on it alone, by design; #1, #2, #3 followed ~330 ms later. | Anyone pressing F12 who then cancels, other apps' hotkeys, a page that remaps the key | Right-click → Inspect, the browser menu, `--auto-open-devtools`, remote debugging: no key event at all; some OS/browser shortcuts are swallowed before the page sees them |
| 6 | **Debugger timing** `debugger-timing` | **off** (`?detect=debugger`) | 0.85 | A Web Worker runs `debugger;` and times how long it takes; > 150 ms means a paused debugger | Not enabled in the lab; behaviour as documented by others, not verified here | Slow worker start-up, heavy CPU load | DevTools open with breakpoints deactivated or "never pause here" set. **Off by default because it freezes the worker of the person who has DevTools open and can leave a "Paused in debugger" banner**, which is hostile |
| – | `?cheater=1` / `kaaroTaken.devtools.simulate('forced')` | test only | 1 | A forced trigger for tests and demos | – | – | – |

Things tried and **removed** because they did not discriminate in Chrome 156 (they are still cited in older write-ups, which is exactly why this section exists):

- `toString` getters on a function or RegExp passed to `console.log`: fired **even with DevTools closed** (false positive).
- `Error.stack` getter and an element's `id` getter: **never fired** even with the console panel open (false negative; browsers stopped reading them).

### Honest limits

- **DevTools open before the page loads.** The size baseline already includes it, so only the weak "gap is large" rule applies (0.4, below the threshold on its own). In Chrome the console getter still catches it (shown above). Firefox would likely be missed.
- **Undocked DevTools** defeats both size heuristics; only the console getter (Chrome) catches it.
- **Zoom** changes `innerWidth`; we divide the change since load out, and halve the weight if it changed. A zoom change made *while* DevTools opens is approximate.
- **Mobile/touch**: no meaningful chrome to compare, size heuristics are skipped. Remote debugging from a desktop is not visible to the page.
- **Automation (Playwright, Puppeteer, Selenium)** attaches over CDP, which makes Chrome render console objects, so the console getter would always fire. It is counted as `ambiguous` and weighted 0 when `navigator.webdriver` is true. That is why tests and smoke runs don't trigger the overlay by accident; it also means a headless scraper is never accused.
- **Anyone can defeat all of it**: disable JavaScript, block the script, spoof `outerWidth`, or just read the source on GitHub. This is a cheeky tell for the curious, not protection.
- **Browsers change.** The console-getter behaviour in particular is an implementation detail of Chrome's console; the three probes that used to work have already stopped. Expect this to need re-checking every few Chrome releases (the unit tests only cover the logic, not the browser behaviour).
- Polling is 1 Hz, paused while the tab is hidden. A check also runs on `resize`, `keydown` and a getter read.

## Recommendation

1. **Ship it as an easter egg, not as a feature.** It is on-brand (the site is about being watched, and now the watcher is watched), its cost is a few small reads once a second (paused in hidden tabs) and it sends nothing. Do not use it for gating, anti-cheat, analytics, or anything that needs it to be right.
2. **Keep the default set: window-delta + resize-jump + console-getter (+ shortcut as a nudge).** Together they caught docked, undocked and opened-later in Chrome. Keep console.table and debugger timing opt-in only; do not turn the debugger probe on by default.
3. **Never show it without two agreeing signals or one strong one** (the 0.55 threshold already does this). If a false positive annoys someone, the overlay is dismissible, shown once, stores nothing.
4. **Next steps if this is kept:** test in Firefox, Safari and Edge on real desktops (the lab only covers Chrome 156/Linux); try undocked-at-load; measure false-positive rate on a few hundred real sessions *locally* via `?debug=1` reports that people choose to paste; decide whether `window.kaaroTaken` should be exposed in production or only behind `?debug=1` (today it is always there, frozen, read-only).

## Console diagnostics (for developers and agents)

Everything is namespaced `[kaaroTaken] <namespace> <message> {data}` and stays in the tab.

- **Quiet by default**: one banner line on load. All events are still kept in an in-memory ring buffer (last 1,000).
- **Verbose**: load with `?debug=1`, or run `kaaroTaken.debug(true)` in the console.
- **`kaaroTaken.report()`** returns the JSON report (an object; `JSON.stringify(kaaroTaken.report(), null, 2)` to paste). **`await kaaroTaken.copyReport()`** copies it to the clipboard. The overlay has a *Copy diagnostics* button that does the same. Other helpers: `kaaroTaken.log()` (recent events), `kaaroTaken.devtools.snapshot()` (heuristics right now), `kaaroTaken.devtools.simulate('forced')`.
- **Namespaces**: `boot`, `signals` (each signal: status, ms, error if it failed), `score` (estimate computation at file close, per exhibit), `share` (snapshot render timings: fonts / SVG / PNG ms, size, rows, withheld, `signed` as a boolean, never the name), `devtools` (raw measurements on every state change, samples every 5 s), `cheater`, `diagnostics`, `log`.
- **Privacy of the report**: it contains readings from the visitor's own browser (that's the point), a 16-character fingerprint prefix, never the full hash and **never the snapshot signature name**. The notice inside the report says so. Nothing is posted anywhere; there is no endpoint.
- The logger uses `console.log/info/debug` only, never `warn`/`error`, so the smoke test can still assert a clean console.

Sample `report()` (abridged; Chrome 156 headless, so `webdriver: true`):

```json
{
  "generator": "kaaroTaken v1 — https://github.com/karx/kaaroTaken",
  "generatedAt": "2026-12-02T16:21:00.437Z",
  "notice": "Built in your browser on request. Nothing was sent or stored. …The snapshot signature is never included.",
  "msSincePageStart": 9210,
  "debug": true,
  "env": { "url": "http://localhost:8772/", "dpr": 1, "inner": [1440, 900], "outer": [1440, 900], "reducedMotion": false, "touch": 0, "webdriver": true },
  "summary": {
    "signals": 41, "status": { "ok": 40, "absent": 1 },
    "slowest": [ { "id": "fonts.installed", "ms": 355, "status": "ok" }, { "id": "net.webrtc", "ms": 126.7, "status": "ok" } ],
    "fileClosedAtMs": 6388, "fingerprintPrefix": "8bd50f9040ced2a0",
    "estimate": { "bits": 24.75, "oneIn": 28118182, "capped": false, "byExhibit": { "graphics": 12.63, "audio": 4.5, "type": 5.49 } }
  },
  "signals": [ { "id": "canvas.hash", "group": "graphics", "status": "ok", "ms": 33, "bits": 7, "display": "7182f44506c176" } ],
  "snapshot": [ { "fontsMs": 4.9, "svgMs": 0.5, "pngMs": 64.9, "svgChars": 63999, "pngBytes": 227273, "scale": 2, "rows": 1, "withheld": 11, "signed": false } ],
  "devtools": {
    "score": 0, "opened": false, "fired": [],
    "results": [
      { "id": "window-delta", "fired": false, "weight": 0, "measure": { "outerW": 1440, "innerW": 1440, "dw": 0, "baseDw": 0, "growth": 0 } },
      { "id": "console-getter", "fired": false, "weight": 0, "ambiguous": "fired, but navigator.webdriver is true: automation tools (CDP Runtime.enable) render console objects too, so it is not counted", "measure": { "calls": 4, "reads": 8, "excess": 4, "firstAtMs": 211 } }
    ]
  },
  "events": [ { "t": 162, "ns": "boot", "msg": "page start", "data": { "version": "v1", "debug": true, "cheaterForced": false } } ]
}
```

## Reproducing the lab numbers

Not part of the repo (it needs a display). Recipe: serve a page that runs `createDetector({ read })` and `navigator.sendBeacon`s `detector.snapshot()` to a local logger every second; launch plain `google-chrome --no-sandbox --user-data-dir=<tmp>` under `xvfb-run` at 1500×950 (a) alone, (b) with `--auto-open-devtools-for-tabs`, (c) alone then `xdotool key F12`, (d) with `--auto-open-devtools-for-tabs` and `devtools.preferences.currentDockState = "undocked"` in the profile's `Preferences`. Do **not** use Playwright for this: CDP changes the console behaviour that heuristic 3 measures.

| Case | Fired | Score | Notes |
| --- | --- | --- | --- |
| Closed | none | 0 | getter reads = calls |
| Docked right, open at load | window-delta, resize-jump, console-getter | 0.94 | getter ~416 ms after load |
| Closed → F12 | shortcut (0.25, at the key), then window-delta + resize-jump + console-getter ~330 ms later | 0.955 | opened, as expected |
| Undocked, open at load | console-getter only | 0.70 | size heuristics blind; still ≥ 0.55 |
