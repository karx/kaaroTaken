# Spike: "Cheater", detecting that DevTools was opened

Status: **spike, nothing here is a product promise.** The detector landed on `main` via PR #7 (re-land of #5). Motion polish lives on `feat/cheater-motion`.
Everything runs in the visitor's tab. Nothing is sent, nothing is stored (AGENTS.md rules 1 and 2 hold).

## What was built

| Piece | Where |
| --- | --- |
| Six heuristics + noisy-OR combiner (`createDetector`) | `src/devtools/detect.js`, `src/devtools/debugger-worker.js` |
| Full-page "Cheater" overlay with two CSS-only reveals (`redact`, `flip`), each with a full-motion and a reduced-smooth-motion version | `src/ui/cheater.js`, `src/ui/reveal-plan.js`, `styles/cheater.css`, tokens in `styles/tokens.css` |
| `[kaaroTaken]` structured logger, ring buffer, `?debug=1` | `src/lib/log.js` |
| Copyable JSON report, `window.kaaroTaken.report()` | `src/lib/diagnostics.js`, `src/main.js` |
| Unit tests (65, incl. the reveal plan) · smoke (both reveals × both motion modes, `?reveal=` fallback, simulated detection) · axe with each overlay open | `tests/devtools.test.mjs`, `tests/reveal.test.mjs`, `tests/smoke.mjs` |

The overlay is a modal dialog (`role=dialog`, `aria-modal`, page behind made `inert`, focus trapped, Esc or the button dismisses after the leave animation, a polite `aria-live` line announces the reveal). It shows **once per page load**, tracked in memory only, so a reload can show it again; no storage. The whole viewport takes part, and the page never gets a generated mascot: both reveals are made of things the site already uses.

### Choosing a reveal: random, or `?reveal=redact|flip`

| | `redact` · Concept 2, "Redaction reversed" | `flip` · Concept 3, "The file flips to your side" |
| --- | --- | --- |
| What happens | Every redaction bar on the page slides off at once, so for a moment you see what is under them. They then re-cover and **reconverge into ONE bar** across the centre, stamped **SUBJECT IS INSPECTING THE FILE.** The card (signal line, *Copy diagnostics*, dismiss) resolves under it. | The dossier turns 180° about a vertical axis (`perspective`, `rotateY`, `backface-visibility`) like a folder handed back across a desk. The back is **Exhibit 0: "You, looking."**, styled like the other exhibit cards, listing every DevTools signal that fired with its raw measurement, plus *Copy diagnostics*. *Flip it back* reverses the turn. |
| Built from | The site's own marker-bar language (`.ink`, `k-unredact`): bars in the text's own colour, peeling right-edge first. Measured once from the live page (Range line boxes of headlines, facts and card values that are on screen, max 56 bars) | A static, inert, id-free copy of the dossier on the front of a viewport-sized leaf (same width, same scroll offset, sticky bars still work), and an Exhibit card on the back |
| Cost | ~20–30 ms of main-thread work once at mount (measure + build). Nothing is cloned. | ~50–65 ms once at mount (clone of the page). 3D compositing for 1.5 s |
| Failure mode | If nothing redactable is on screen there are no bars; the stamp still arrives | A very long page makes the clone heavier; custom properties set through the CSSOM are re-applied to the clone because CSP forbids `style=""` |
| Unknown / missing `?reveal=` | **picks one of the two at random** (50/50, `crypto.getRandomValues`, in memory only). `?reveal=redact|flip` still forces that one. |

**Default: pick one at random each time the overlay opens.** Both reveals stay in play, so a reload can show the other one. The choice is in memory only (no storage) and is logged (`[kaaroTaken] cheater shown { reveal, forced }`) and included in `kaaroTaken.report().cheater`. `?reveal=redact|flip` still forces one, for tests and for anyone who wants a specific one. Reduced motion uses the matching calm variant of whichever was picked. Redact is the cheaper build (no DOM clone, no 3D); flip's back face is the more useful one (raw measurements as an exhibit). To pin a single default later, change `pickReveal` in `src/ui/reveal-plan.js`.

Renders: `docs/spike-devtools/*.jpg` (contact sheets of the stills from the headless run, 1440×900).

![Redact, full motion](spike-devtools/redact-full.jpg)
![Redact, reduced smooth motion](spike-devtools/redact-reduced.jpg)
![Flip, full motion](spike-devtools/flip-full.jpg)
![Flip, reduced smooth motion](spike-devtools/flip-reduced.jpg)

## Motion

All motion is CSS (`styles/cheater.css`). JS measures the page once, builds the nodes, and toggles `data-reveal`, `data-motion` (`full` | `calm`), `data-leaving`, `data-settled`, `data-retune`, plus `has-cheater` / `cheater-animating` on `<html>`. The only inline values are custom properties set through the CSSOM (`--x --y --w --h --dx --dy --gs --gy --c` on each bar, `--n` on each line, `--cheater-w`), because CSP forbids `style=""` attributes. Properties animated are **transform and opacity only** (no layout, no `filter`, no `background-position`; the test asserts it by reading every keyframe). `will-change` is applied during the enter and the leave and then removed (never `opacity` on the 3D leaf: it would flatten `preserve-3d`). Durations and easings are custom properties on `:root` in `styles/tokens.css`:

| Token | Value | Used for |
| --- | --- | --- |
| `--k-ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | re-cover, card rise |
| `--k-ease-in-out` | `cubic-bezier(0.45, 0.05, 0.2, 1)` | peel, gather, the flip |
| `--k-ease` | `cubic-bezier(0.2, 0.7, 0.1, 1)` | fades |
| `--k-cheater-redact` / `--k-cheater-redact-calm` | `2300ms` / `2100ms` | the bars' whole timeline (phases below are % of it) |
| `--k-cheater-veil` | `480ms` | veil tint-in |
| `--k-cheater-stamp` / `--k-cheater-stamp-at` | `300ms` / `1900ms` | the stamp bar fades in |
| `--k-cheater-card` / `--k-cheater-card-at` | `520ms` / `2200ms` | redact card rise + fade |
| `--k-cheater-flip` / `--k-cheater-flip-at` | `1400ms` / `120ms` | the leaf turns 0 → 180° |
| `--k-cheater-flip-back` | `900ms` | dismiss turns it back |
| `--k-cheater-desk` | `500ms` | the desk behind the leaf fades in/out |
| `--k-cheater-resolve` | `420ms` | one line fading in (full motion) |
| `--k-cheater-leave` | `520ms` | redact leave |
| `--k-cheater-calm-in` / `--k-cheater-calm-leave` | `900ms` / `640ms` | reduced smooth motion |

### Redact, full motion (`data-reveal="redact" data-motion="full"`), ms from mount

| Phase | Start | End | Properties | Easing |
| --- | --- | --- | --- | --- |
| Veil tints in | 0 | 480 | `opacity` (→ 0.45) | `--k-ease` |
| Bars fade in exactly over the text | 0 | 140 | `opacity` | linear |
| **Peel**: every bar `scaleX(1 → 0)` about its right edge, all at once (the site's own redaction swipe) | 220 | 820 | `transform` | `--k-ease-in-out` |
| Hold: the page underneath is readable | 820 | 1300 | – | – |
| Re-cover: bars `scaleX(0 → 1)` | 1300 | 1540 | `transform` | `--k-ease-out` |
| Veil deepens (→ 0.94) | 1300 | 1800 | `opacity` | `--k-ease` |
| **Gather**: bars translate to the centre and shrink to ≤ 70 % of the stamp bar's width, tall bars become thin strips; fade out from 1930 | 1540 | 2300 | `transform`, `opacity` | `--k-ease-in-out` |
| **Stamp bar** "Subject is inspecting the file." fades in | 1900 | 2200 | `opacity` | `--k-ease` |
| Card rises 10 px and fades in; its lines follow 70 ms apart (420 ms each) | 2200 (lines 2280+) | ≈ 3000 | `transform`, `opacity` | `--k-ease-out` |
| Leave: everything fades, page is untouched underneath | 0 (of leave) | 520 | `opacity` | `--k-ease` |

### Redact, reduced smooth motion (`data-motion="calm"`)

Nothing moves. Bars appear in place and crossfade into the stamp bar.

| Phase | Start | End | Properties | Easing |
| --- | --- | --- | --- | --- |
| Veil tints in, then deepens to 0.94 by the end | 0 | 2100 | `opacity` | linear |
| Bars fade in in place | 0 | 700 | `opacity` | linear |
| Hold | 700 | 1300 | – | – |
| Bars fade out in place | 1300 | 2100 | `opacity` | linear |
| Stamp bar fades in (while the bars fade out) | 1300 | 2200 | `opacity` | `ease` |
| Card fades in; lines follow 100 ms apart (600 ms each) | 1700 | ≈ 2800 | `opacity` | `ease` |
| Leave: crossfade out | 0 (of leave) | 640 | `opacity` | `ease` |

### Flip, full motion (`data-reveal="flip" data-motion="full"`), ms from mount

| Phase | Start | End | Properties | Easing |
| --- | --- | --- | --- | --- |
| Desk (dark, warm, behind the leaf) fades in | 0 | 500 | `opacity` | `--k-ease` |
| **The leaf turns**: `rotateY 0 → 180°`, lifting away to `translateZ(-140px)` at 90° and settling back; `perspective: 2400px` (1600 on phones) | 120 | 1520 | `transform` | `--k-ease-in-out` |
| Face shading (a black layer to 0.5 at edge-on, off again) gives depth | 120 | 1520 | `opacity` | linear |
| Which face shows swaps exactly at 90° (`backface-visibility: hidden` plus a stepped opacity, so nothing shows through) | 820 | 820 | `opacity` | step |
| Back-face lines fade in 70 ms apart (420 ms each) | 820 | ≈ 1650 | `opacity` | `--k-ease` |
| Dismiss turns it back: `rotateY 180 → 0`, `translateZ(-120px)` mid-way; the desk fades out over the last 500 ms | 0 (of leave) | 900 | `transform`, `opacity` | `--k-ease-in-out` |

### Flip, reduced smooth motion

No rotation, no depth. The page and its copy are identical at the start, so the front, lying on top, simply fades away over the opaque back; lines fade in as it goes.

| Phase | Start | End | Properties | Easing |
| --- | --- | --- | --- | --- |
| Front fades out over the back | 0 | 900 | `opacity` | `ease` |
| Back-face lines fade in, 100 ms apart (600 ms each) | 150 | ≈ 1500 | `opacity` | `ease` |
| Leave: the front fades back in over the back | 0 (of leave) | 640 | `opacity` | `ease` |

### Honouring the preference live

`data-motion` comes from `matchMedia('(prefers-reduced-motion: reduce)')` at mount and is updated if it changes while the overlay is open: the overlay fades out for 200 ms (`data-retune`), the motion set is switched, and the new set plays from its start. `styles/dossier.css` still snaps every *other* animation to its final state under `prefers-reduced-motion: reduce`; that rule is scoped to `body > :not(.cheater)` so the overlay's fades can run.

### Frame timing (headless Chrome, software compositing, 1440×900; rAF deltas over 3.6 s around the mount)

| | longest frame | frames > 20 ms | fps |
| --- | --- | --- | --- |
| Before (first motion pass, PR #8 at 00540db), at load, full / reduced | 66.7 ms / 33.4 ms | 4 / 3 | 58.3 / 59.2 |
| `redact`, populated page, full / reduced | 16.8 ms / 16.8 ms | 0 / 0 | 60 / 60 |
| `flip`, populated page, full / reduced | 33.3 ms / 100 ms (first run; 3 repeats: 16.8 ms, 0 frames) | 1 / 3 | 59.7 / 58.1 |
| `redact`, at load (`?cheater=1`), full / reduced | 83.3 ms / 33.4 ms | 4 / 3 | 58.0 / 59.2 |
| `flip`, at load (`?cheater=1`), full / reduced | 33.3 ms / 50 ms | 2 / 4 | 59.4 / 58.6 |

"At load" is the first pass's own method (the overlay opens 700 ms into the page's boot, which is itself busy), so it is the like-for-like row; "populated page" is the realistic case (DevTools opened by someone reading the exhibits). Repeats of the populated case (3 each) never dropped a frame once the animation was running; the one-off cost is the synchronous mount (measure + build: ≈ 20–33 ms for `redact`, ≈ 50–65 ms for `flip`), which costs one to three frames at the start. Numbers are noisy at this granularity (software rendering, other jobs on the box); raw data: `frametime-reveals.json` next to the renders.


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
- **`kaaroTaken.report()`** returns the JSON report (an object; `JSON.stringify(kaaroTaken.report(), null, 2)` to paste). It includes `cheater: { reveal, forced, motion }` once the overlay has been shown (or `null` before that). **`await kaaroTaken.copyReport()`** copies it to the clipboard. The overlay has a *Copy diagnostics* button that does the same. Other helpers: `kaaroTaken.log()` (recent events), `kaaroTaken.devtools.snapshot()` (heuristics right now), `kaaroTaken.devtools.simulate('forced')`.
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
