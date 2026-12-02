# AGENTS.md — kaaroTaken

Guidance for AI agents (and humans) changing this repo.

## What this is

A static, client-only fingerprinting dossier. One page (`index.html`), plain ES modules, no build step, no runtime dependencies except the vendored `vendor/qrcode.mjs`. The page's promise is **nothing leaves the tab** — every change must keep that true.

## Hard rules

1. **No network calls** except this site's own assets and `assets/probe.txt`. No analytics, CDNs, web fonts from other origins, STUN/TURN servers or third-party APIs. The CSP (`index.html` meta + `_headers`) enforces `connect-src 'self'`; don't loosen it.
2. **No storage writes.** No cookies, localStorage, sessionStorage, IndexedDB, Cache API or service worker. Read availability only.
3. **No prompts** except the explicit opt-in motion button. Use `permissions.query`, never `request*`/`getUserMedia`/`getCurrentPosition`/`getScreenDetails`/`queryLocalFonts`.
4. **Never put visitor data in a share URL, OG tag or share text.** Sharing is generic: the link is the site URL with no query string, and there is **one** share flow ("Pass it on", `src/ui/share-card.js`). The optional signature name is printed on the PNG only (`cleanSignature()`), never in a URL, request or storage. The one exception is the visitor-built **snapshot** PNG (the generic image link chat apps show is the **link preview**; keep those two names apart in copy) (`src/ui/share-card.js`): it may contain visitor data only because the visitor sees the exact PNG, every line is a switch they control and only the verdict and browser/OS start on, and it is generated locally and never uploaded. New snapshot fields must be added to `FIELDS` in `src/share/card-fields.js` (so they get a switch, a hint and a test); never draw visitor data on the snapshot outside `FIELDS`, and never put the full fingerprint, a full UA string, a font list or a precise location on it.
5. **Text, not HTML.** Build DOM with `h()`/`s()` from `src/lib/util.js` (text nodes only). Never `innerHTML` a browser-reported value — UA strings, voice names and referrers are attacker-controllable.
6. **Typing is timing only.** Don't read `e.key`, the textarea value, or anything that could reconstruct text.
7. **noindex stays.** `<meta name="robots" content="noindex,nofollow">` on every HTML page, `robots.txt` disallows all, `X-Robots-Tag` in `_headers`.
8. **Branch + PR, never merge.** Kartik merges. Work on a branch, open a PR, report the link.

## Adding a signal

Add an object to the relevant `src/signals/*.js` module (or a new module registered in `src/signals/index.js`):

```js
{ id, label, group, async collect(), explain, weight, enables?, stable?, absentWeight? }
```

- `collect()` returns `{ value, display?, note?, raw? }` or `undefined` (= not exposed). It must not throw for missing APIs — feature-detect.
- Long synchronous work: yield (`await new Promise(r => setTimeout(r, 0))`) every ~10 ms of work.
- `weight` is a *prior* in bits. Cite the source in a comment if you pick a big number, and keep `src/lib/entropy.js` calibration in mind (typical desktop ≈ 20–28 bits).
- Mark volatile values `stable: false` so they don't change the combined hash.
- If it can produce console warnings in common browsers, find another way.

## Design rules (kaaro)

- Tokens only (`styles/tokens.css`). Colour is grammar: `--k-accent` orange = action only; `--k-label` amber = labels; `--k-data` yellow = disclosed values; `--k-select` cyan = focus/selected; `--k-geo` green = live; `--k-err` red = high exposure. Exhibit hues in `groups.js` are data encoding, used only in strips and swatches.
- Radius 0, 1px lines, no shadows or glass. One filled accent button per surface. 44px minimum tap targets. 2px cyan `:focus-visible` outline.
- Type: display headings in the system sans (800, tight tracking); data, labels and controls in IBM Plex Mono; eyebrows 11px caps, 0.12em.
- Motion: 150ms colour transitions; reveal animations (`src/ui/reveal.js` redaction swipe, verdict countdown, stamp) must check `reducedMotion()` and the CSS `prefers-reduced-motion` block. New motion ships with an instant, final-state fallback. Exception: the Cheater overlay (`styles/cheater.css`) has two reveals (`?reveal=redact|flip`, or one picked at random when the param is missing), each with a designed *reduced smooth motion* path — slow opacity/tint crossfades, no translation, scale or rotation — and honours the preference live. Animate transform and opacity only; durations and easings are tokens (`--k-cheater-*`, `--k-ease-*`); no inline `style=""` (set custom properties through the CSSOM). See `docs/SPIKE-devtools.md` § Motion.
- Don't use `--k-dim` for text (contrast fails); use `--k-dim-text`.

## Diagnostics (spike)

- Log through `src/lib/log.js` (`log(ns, msg, data)` / `timer()`), never `console.warn/error` (the smoke test requires a clean console). Quiet by default; `?debug=1` prints everything. Never log a visitor-typed value (the snapshot signature is logged as a boolean only).
- `window.kaaroTaken.report()` is built on request, in the tab; it must stay free of the signature and of full fingerprints. Nothing is posted anywhere.
- The Cheater overlay (`src/ui/cheater.js`) and detector (`src/devtools/detect.js`) are a spike: see `docs/SPIKE-devtools.md` before changing weights or adding a heuristic, and add a unit test with injected measurements.

## Checks before a PR

```sh
cd tools && npm install && cd ..
node --test tests/card.test.mjs tests/devtools.test.mjs                           # snapshot builder + filtering + DevTools heuristics unit tests (no browser)
python3 -m http.server 8765 &
BASE=http://localhost:8765/ node tests/smoke.mjs          # must print "all checks passed"
REDUCED=1 BASE=http://localhost:8765/ node tests/smoke.mjs
SHOTS=/tmp/shots node tests/smoke.mjs                     # attach desktop + mobile screenshots
```

Lighthouse accessibility and best practices should stay at 100. SEO scores low by design (noindex).

## Drift code (`src/lib/drift.js`, `src/ui/drift.js`)

"Copy fingerprint" produces `KT1.<registry>.<overall>.<per-signal hashes>.<check>`: hashes only, never a raw value, label or id. Comparing happens in the tab. Don't put the code in a URL, storage or a request. If you add or reorder signals the registry digest changes and old codes are refused on purpose. Tests: `node --test tests/drift.test.mjs` and `node tests/drift.smoke.mjs` (needs the local server).

## Re-measure (`how` / `rerun` on a signal, cards in `src/ui/cards.js`)

A signal with a `how` string ("navigator.hardwareConcurrency") gets a Re-measure button on its card; `rerun()` defaults to the signal's own `collect()`, so there is one probe, not two. Only add `how` when the probe is local, repeatable and never prompts. Network probes (`net.latency`), one-shot facts (`arrival.*`) and IP-like values (`net.webrtc`) stay static. Raw values stay visible in the UI; only the drift *code* is hash-only. Tests: `node --test tests/reprobe.test.mjs` and `node tests/reprobe.smoke.mjs` (also with `REDUCED=1`).
