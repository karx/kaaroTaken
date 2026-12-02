# kaaroTaken

**What your browser gives away before you click anything.**

kaaroTaken is a static, client-only page that reads your browser the way ad-tech and anti-fraud scripts do — 41 fingerprinting signals plus live behaviour — and shows you every answer as a case file being assembled in real time. Then it forgets all of it.

- Live preview: <https://karx.github.io/kaaroTaken/> (GitHub Pages, `feat/v1` branch while the PR is open)
- No build step, no dependencies at runtime, no trackers, no cookies, no server.
- `noindex,nofollow` on every page; `robots.txt` disallows everything.

## What it shows

| Section | What's in it |
|---|---|
| **Hero** | A live "you arrived N seconds ago" counter, a running count of questions your browser has answered, and the first three findings (GPU, local time and zone, screen) declassifying in place. |
| **Topbar meter** | Signals read / total, running bits of identifying information, "one in N", time on page, and a proportional strip of bits per exhibit. |
| **The file** | Ten exhibits of signal cards. Each card has the raw value, a sentence about *your* value, what the signal enables (tracking / inference / profiling), an estimated weight in bits with a high / medium / low marker, and an expandable raw value. Cards start redacted and declassify as they scroll into view. |
| **Exhibit 11 — How you move** | Live behaviour: time on page, idle time, cursor speed and jitter, scroll rhythm and reversals, tab attention, typing cadence (timing only) in an optional test box, and opt-in device motion (tremor and tilt). Sparklines update four times a second. |
| **Verdict** | Combined SHA-256 fingerprint of the stable answers, estimated bits, "one in N" with the full method and caveats, a per-exhibit breakdown, the five most identifying answers, and what you can do about it. |
| **Transparency** | Exactly what is computed, sent (nothing), stored (nothing), third parties (none), what the host still sees, how to check it yourself in DevTools, and a JSON download of your own file built in the browser. |
| **Pass it on** | One composer. **"They'll get their own file, not yours."** is a single subline, not a section header. The snapshot preview is the centrepiece; **Attach my snapshot** (on by default), **sign it** and **choose what shows** (only browser + OS on to start) sit beside it. One action row: **Share** (link always, plus the snapshot PNG when Attach is on and the browser can share files), **Copy link**, **Save PNG**, **QR**. The *link preview* is the generic OG image; *your snapshot* is the PNG you compose. See *The snapshot*. |

## Every signal

Weights are prior estimates in bits (see *The uniqueness model*). "varies" means the weight depends on the value (e.g. more fonts → more bits).

| Exhibit | id | Signal | Bits |
|---|---|---|---|
| graphics | `canvas.hash` | Canvas render hash | 7 |
| graphics | `canvas.textMetrics` | Text metrics | 3 |
| graphics | `canvas.emoji` | Emoji rendering | 3 |
| graphics | `webgl.renderer` | Graphics card (unmasked) | 5 |
| graphics | `webgl.extensions` | WebGL extensions | 3 |
| graphics | `webgl.params` | WebGL limits | 3 |
| graphics | `webgl.render` | WebGL render hash | 5 |
| graphics | `webgpu.adapter` | WebGPU adapter | 2 |
| audio | `audio.offline` | Audio stack fingerprint | 4 |
| audio | `audio.codecs` | Media codec support | 2 |
| type | `fonts.installed` | Installed fonts | varies |
| type | `speech.voices` | Speech synthesis voices | varies |
| display | `screen.size` | Screen resolution | 4 |
| display | `screen.density` | Pixel density and colour depth | 2.5 |
| display | `screen.window` | Window and orientation | 2 |
| display | `screen.multi` | Extra displays | 1 |
| display | `media.prefs` | Media query preferences | 3 |
| hardware | `hw.cores` | CPU threads | 2 |
| hardware | `hw.memory` | Device memory class | 1.5 |
| hardware | `hw.touch` | Touch points | 1 |
| hardware | `hw.battery` | Battery | 1.5 |
| identity | `ua.string` | User-Agent | 6 |
| identity | `ua.hints` | High-entropy Client Hints | 4 |
| identity | `locale.languages` | Languages | 4 |
| identity | `locale.timezone` | Time zone | 3 |
| identity | `locale.intl` | Locale formatting | 2 |
| network | `net.connection` | Connection class | 1.5 |
| network | `net.latency` | Round-trip to this site | 1 |
| network | `net.webrtc` | WebRTC local candidates | varies |
| storage | `storage.quota` | Storage quota | 2 |
| storage | `storage.apis` | Storage APIs and private mode | 1 |
| storage | `perm.states` | Permission decisions | 2 |
| storage | `media.devices` | Cameras, mics and speakers | 2 |
| tells | `tells.plugins` | Plugins and MIME types | varies |
| tells | `tells.privacy` | Do Not Track and Global Privacy Control | 1 |
| tells | `tells.automation` | Automation tells | 0.5 |
| tells | `tells.math` | Math and engine quirks | 1.5 |
| tells | `tells.timer` | Timer resolution | 1 |
| tells | `tells.adblock` | Content blocker | 1 |
| arrival | `arrival.referrer` | Referrer | 0.5 |
| arrival | `arrival.history` | Tab history and navigation | 0.5 |

Plus, live and **never counted in the fingerprint**: `behaviour.time`, `behaviour.idle`, `behaviour.pointer` (speed, path, jitter, clicks), `behaviour.scroll` (rhythm, reversals, first-scroll delay), `behaviour.focus` (blurs, hidden time), `behaviour.typing` (key hold and gap times in the test box — never which key, never the text), `behaviour.motion` (opt-in accelerometer magnitude and tilt).

Notable details:

- **Canvas and audio** are rendered twice. If the two reads differ, the browser is adding noise (Brave, Firefox with resistFingerprinting, Safari's advanced protection) and the card says so.
- **WebGL** uses `WEBGL_debug_renderer_info` where it still exists, falls back to the masked strings, and releases the context afterwards. **WebGPU** reads `adapter.info`, features and a few limits — no device is created.
- **Fonts** are detected by measuring text in ~66 candidate families against generic fallbacks, in small batches to keep the page responsive. No local-font permission is requested.
- **Permissions** are only *queried* (never requested), so no prompt appears. **enumerateDevices** results are reduced to counts per kind; labels are never displayed.
- **WebRTC** is created with `iceServers: []`: no STUN server, no third party, no public IP. Modern browsers hand out a random `.local` mDNS name instead of your LAN IP; the card explains this and never shows the name.
- **Latency** is five `no-store` fetches of this site's own `assets/probe.txt`.
- **Storage** is inspected, never written. The private-mode result is a labelled heuristic from quota size.
- **Ad-block detection** uses a bait element with ad-like class names and checks whether a blocker hid it.

## Diagnostics and the DevTools "Cheater" (spike)

Open the console and you'll find a quiet `[kaaroTaken]` line. `?debug=1` (or `kaaroTaken.debug(true)`) prints every event: signal timings and failures, the estimate's computation, snapshot render timings, and the DevTools detector's raw measurements. `kaaroTaken.report()` returns a JSON report you can paste into an issue or to an agent; it never includes the snapshot signature. Nothing is sent or stored.

If a few independent heuristics agree that DevTools is open, a one-per-load full-page **Cheater** overlay takes over the viewport, in pure CSS. Two reveals, one of which shows up at random each time (50/50, in memory only; `?reveal=redact|flip` forces one): **redact** slides every redaction bar off the page at once, then gathers them into one bar stamped “Subject is inspecting the file.”; **flip** turns the dossier over to its back, “Exhibit 0: You, looking.”, which lists the signals that caught you. Each has a designed reduced-smooth-motion version (crossfades only, no travel or rotation) and the preference is honoured live. `?cheater=1` forces it for testing. How it detects, the motion timelines, frame timing and the false positives: **[docs/SPIKE-devtools.md](docs/SPIKE-devtools.md)**.

## The snapshot (share)

**Names.** Two different things get shared, and the copy keeps them apart: the **link preview** is the static, generic image (`assets/og/`) that chat apps show when the link is pasted, the same for everyone; **your snapshot** is the PNG of *your own* results, made in the tab. (Signal cards in the file are a third thing and keep "card".) In code the snapshot lives in files still called `card-*` for history.

**Page order.** … → Verdict (ends with *What you can do about it* and one orange **Show someone their file** button) → **Pass it on** → **Transparency** (`#transparency`, linked from Pass it on as "How this stays private"; the anchor is unchanged).

Once the file closes, **Pass it on** offers a snapshot: a 1200 × 630 case-file image of your own results — the "one in N" headline, a verdict line, the bits estimate and up to 12 detail lines. It is built in the tab and never uploaded.

**Signature.** An optional name field (max 22 characters) prints "SIGNED — name" on the snapshot. `cleanSignature()` removes control, zero-width and bidi-override characters and angle brackets, collapses spaces and caps the length; the SVG builder escapes it again and caps it again. The name lives only in the input and the PNG: it is not in the link, not in any request, not stored (smoke test checks all three). There is no `?from=` link any more (it used to put a name in the URL); inbound `?from=` is ignored.

**One composer.** There is one heading and one panel — no second title, no rule splitting the link from the snapshot. The preview is the centrepiece; **Attach my snapshot** (on by default; field defaults stay conservative: only the verdict and browser/OS start on), an optional signature and the line switches sit beside it (under it on a narrow screen). One action row: **Share**, **Copy link**, **Save PNG**, **QR**. The link always goes. Share attaches the snapshot PNG when Attach is on and the browser can share files, and sends the link alone otherwise (or if Attach is off). The Share button is hidden where there is no Web Share. On a narrow screen the action row sits directly under the preview, then the options, so it still reads as one flow.

**Per-field opt-out.** Every detail line is a switch (a real `<input type="checkbox">` in a `<label>`, so Space, Tab, label-click and screen readers work). **Safe defaults:** the verdict is always on the snapshot (it isn't a switch), and *Browser and OS* is the only line that starts on; every other line starts **off** and you switch it on to add it. Switch a line off and it is removed from the image, not blurred; the preview and the PNG are rebuilt from what's left. Lines: city, time zone, language, graphics card, fonts, screen, viewport, hardware, browser, connection, battery, and the first 16 characters of the combined fingerprint. Fields your browser doesn't expose (battery in Safari and Firefox, for one) aren't offered. "Show all" and "Hide all" are there for speed. The snapshot shows how many details are withheld, never which, and draws one redaction bar so the gap reads as a choice.

What each line contains is deliberately coarse: *City* is the last part of the time-zone name (no location is requested), *Time zone* is only the UTC offset (the city is its own switch), *Fonts* is a count, *Browser* is "Chrome 156 on Windows", not the User-Agent, *Fingerprint* is 16 of 64 characters.

**"One in N" when fields are hidden.** It does **not** change. The snapshot always carries the estimate computed from every signal the page read, and says so ("the estimate covers everything this page read, including the 3 details withheld"). Recomputing it from only the visible lines would turn the number into a gauge of what you hid (hide the GPU, watch the figure drop by about the GPU's weight). Keeping it fixed leaks nothing about which lines are off.

**The SVG → PNG path.** There is no packaged kaaroShare library, so this follows the one real implementation in karx's repos, `karx/kaaroSessions` `experience/client-core.mjs` (`svgToPNG`, `downloadCard`, `shareCard`, introduced in commit `2f3f477` and described in that repo's `RFC-share-cards.md`): *pure assembler → pure SVG renderer → SVG string → `data:` URL → `Image` → `canvas.drawImage` → `canvas.toBlob('image/png')` → Web Share with the file, or `<a download>`*. kaaroTaken's port (`src/share/svg-to-png.js`) adds a size parameter, devicePixelRatio scaling and a font-decode guard; the differences are listed at the top of that file. No `html2canvas`, no screenshots, no libraries.

```
src/lib/log.js              [kaaroTaken] logger + ring buffer; src/lib/diagnostics.js builds report()
src/devtools/detect.js      DevTools heuristics + combiner; src/ui/cheater.js is the overlay (styles/cheater.css)
src/share/card-fields.js   FIELDS (the switchable lines), selectFields(), verdict(): pure
src/share/card-svg.js      buildCardSvg(): pure; Register A tokens, esc() on every browser string
src/share/fonts.js         reads IBM Plex Mono from /assets/fonts, inlines it as data: @font-face
src/share/svg-to-png.js    svgToPNG(), downloadBlob(), shareBlob(): browser-only
src/ui/share-card.js       the whole "Pass it on" composer: attach, name, switches, live preview, Share / Copy link / Save PNG / QR
tests/card.test.mjs        unit tests: filtering, escaping, layout fit, token drift, verdict wording
```

- **Fonts.** An SVG drawn through an `<img>` can't load anything, not even same-origin fonts, so the 400/600/700 IBM Plex Mono weights are fetched from this site (allowed by the CSP), base64-encoded and put in the SVG's own `<style>`. If that fails the card falls back to Courier New, which has the same character width, so the layout doesn't break.
- **Resolution.** The PNG is `max(2, ceil(devicePixelRatio))`× (capped at 3×): 2400 × 1260 on most screens. The SVG is vector, so this is a true render at that size.
- **Preview = export.** The preview `<img>` is the PNG blob that Save and Share hand over. Regenerating takes roughly 20–30 ms on a desktop (measured in headless Chrome) and is debounced by 90 ms.
- **Static and private.** CSP unchanged (`img-src 'self' data: blob:`). The share text and the link stay generic; visitor data (and your signature) exist only in the PNG you build and send yourself.
- **Not covered.** Safari is untested (the warm-up draw in `svgToPNG` is a precaution for a known data-URL-font quirk). The `CARD_W`/`CARD_H` size is fixed.

## Privacy stance

- Everything is computed in the tab. Nothing is sent, nothing is stored. No cookies, no localStorage, no IndexedDB, no service worker.
- The only network requests are the site's own files (HTML, CSS, JS modules, fonts, icons, the share image, the lazily loaded QR module) and the five `probe.txt` timing requests.
- A Content-Security-Policy (`default-src 'none'`, `connect-src 'self'`, …) is set as a `<meta>` tag (works on GitHub Pages) and as a header in `_headers` (Netlify), so the page *cannot* talk to another origin.
- The host still logs your IP, User-Agent and request time like any web server. That's stated on the page.
- `tests/smoke.mjs` checks the claims in headless Chrome: same-origin requests only, no cookies, empty storage, clean console.

## The uniqueness model

There is no server and no comparison population, so "one in N" is an estimate with a stated method, not a measurement:

1. Each signal has a prior weight in bits from published studies — Eckersley's Panopticlick (2010), Laperdrix et al.'s AmIUnique (2016) and Gómez-Boix et al.'s "Hiding in the Crowd" (2018) — lowered for 2026 changes (UA reduction, standardised plugin lists, mDNS WebRTC).
2. Within an exhibit: strongest signal + 25% of the rest (signals in a group predict each other).
3. Across exhibits: sum × 0.5 (your OS shapes fonts, voices, emoji, codecs and the UA).
4. Capped at log₂(5.5 billion internet users) ≈ 32.4 bits. One in N = 2^bits.

Constants live in `src/lib/entropy.js`. On a typical desktop this lands around 20–28 bits.

## Project layout

```
index.html              single page; CSP, noindex, OG/Twitter meta, icon sprite
404.html                GitHub Pages not-found page
robots.txt              Disallow: /
manifest.webmanifest    PWA manifest (no service worker)
_headers, netlify.toml  Netlify headers (CSP, Permissions-Policy, X-Robots-Tag) and config
styles/
  tokens.css            kaaro tokens: Register A colour, 4px rhythm, type scale, IBM Plex Mono
  base.css              reset, focus, buttons, tags
  dossier.css           layout and components
src/
  main.js               orchestrator: build dossier → collect → pace reveals → close the file
  signals/              one module per signal group, common interface (below)
    groups.js           the ten exhibits: titles, intros, data-encoding hues
    index.js            registry
  behaviour/tracker.js  live behaviour (in-memory only)
  lib/                  util (DOM helpers, text-only), hash (cyrb53, SHA-256), entropy model
  ui/                   cards, meter, hero, live panel, verdict, transparency, share (link + QR helpers), share-card (the Pass it on flow), reveal (redaction swipe), rail
  share/                share card: fields + filtering, SVG builder, font inlining, SVG → PNG (see The share card)
vendor/qrcode.mjs       qrcode-generator 2.0.4 by Kazuhiko Arase (MIT), unmodified
assets/                 fonts (IBM Plex Mono, OFL), icons, OG image, probe.txt
tools/                  OG/icon sources and the render script (dev-only)
tests/smoke.mjs         headless Chrome checks + screenshots (incl. real PNG export and toggles)
tests/card.test.mjs     node --test unit tests for the share card
tests/devtools.test.mjs node --test unit tests for the DevTools heuristics, logger and report
```

### Signal interface

```js
{
  id: 'canvas.hash',             // stable key, used in the JSON report
  label: 'Canvas render hash',
  group: 'graphics',             // see src/signals/groups.js
  async collect() { return { value, display, note, raw } }, // or undefined = not exposed
  explain: 'What this enables, in one plain sentence.',
  weight: 7,                     // bits, or (reading) => bits
  enables: ['tracking'],         // tracking | inference | profiling
  stable: false,                 // optional: exclude volatile values from the combined hash
}
```

Adding a signal = add an object to the right module (or a new module imported in `src/signals/index.js`). The card, meter, verdict, transparency list and JSON report pick it up automatically.

## Run locally

```sh
python3 -m http.server 8000
# open http://localhost:8000/
```

ES modules need a server; `file://` won't work. WebCrypto SHA-256 needs a secure context — `localhost` counts; on plain-http LAN addresses the page falls back to a non-cryptographic hash.

### Tests and assets (dev-only)

```sh
cd tools && npm install                 # playwright-core only
node --test ../tests/card.test.mjs ../tests/devtools.test.mjs   # unit tests, no browser
python3 -m http.server 8765 &           # from the repo root
BASE=http://localhost:8765/ node ../tests/smoke.mjs
SHOTS=/tmp/shots node ../tests/smoke.mjs   # also save screenshots
node render-assets.mjs                  # re-render OG card + icons with local Chrome
python3 -c "from PIL import Image; Image.open('../assets/og/kaarotaken-og.png').convert('RGB').save('../assets/og/kaarotaken-og.jpg', quality=86, optimize=True, progressive=True)"
```

Set `CHROME=/path/to/chrome` if Chrome isn't at `/usr/bin/google-chrome`.

## Deploy

**GitHub Pages:** Settings → Pages → Deploy from a branch → `main` (or `feat/v1` for the preview) / root. `.nojekyll` is included. Pages can't set headers, so the CSP comes from the `<meta>` tag; `404.html` uses `/kaaroTaken/` absolute paths. If you move to a custom domain, update `og:url`, `og:image` and `twitter:image` in `index.html` and the paths in `404.html`.

**Netlify:** New site from Git, no build command, publish directory `.`. `netlify.toml` and `_headers` set the strict CSP, Permissions-Policy, `X-Robots-Tag: noindex, nofollow`, and `no-store` on the probe. Update the absolute OG URLs to the Netlify domain.

The Permissions-Policy keeps the features this page *queries* (camera, microphone, geolocation, sensors, …) at `self`, because blocking them would make the permission and device cards report the policy instead of your browser. Features it never touches (payment, USB, serial, HID, Bluetooth, Topics, …) are off.

## Design and share conventions

There is no packaged kaaroDesign or kaaroShare library; kaaroTaken follows the conventions in karx's repos:

- **Colour:** kaaro "Register A" tokens from `kaaroSessions/experience/design-tokens.mjs` — black canvas, warm panels, 1px lines; colour is grammar: orange = action, amber = labels, yellow = data, cyan = focus/selected, green = live, red = high exposure. One addition: `--k-dim-text` (#7d8a76), because Register A's `--k-dim` fails contrast as text.
- **Shape, rhythm, focus:** kaaro UI 2026 from `kaaroFireworks/css/hud.css` and the `kaaro-design-vfx` skill — radius 0 everywhere, 4px spacing scale, 11px caps eyebrows with 0.12em tracking, one filled accent action per surface, 44px tap targets, 150ms colour transitions, 2px focus outline.
- **Data viz:** the proportional-strip pattern from `kaaroSessions/notes/skills/proportional-strip-ui.md` (width = weight, colour = category, minimum width).
- **Sharing:** the kaaroShare patterns from `kaaroFireworks/SHARING_FEATURES.md` (Web Share, copy link, QR, personalised URL params cleaned and rendered as text) and `kaaroSessions/RFC-share-cards.md` plus its `svgToPNG` implementation (1200×630 card, pure assembler and renderer, SVG → canvas → PNG, no fabricated per-visitor URLs). Unlike kaaroFireworks, the QR is generated locally instead of via a third-party QR API.

## Credits

- Inspired by [**taken.**](https://sinceyouarrived.world/taken), Vol. IV of *Since You Arrived* by Matt at Rise Up Labs. kaaroTaken goes deeper on signals, explains each one, and adds live behaviour and a transparent uniqueness model.
- Research: Eckersley (Panopticlick, 2010); Mowery & Shacham, "Pixel Perfect" (2012); Acar et al., "The Web Never Forgets" (2014); Olejnik et al., "The Leaking Battery" (2015); Laperdrix et al., AmIUnique (2016); Englehardt & Narayanan, "Online Tracking: A 1-million-site Measurement" (2016); Gómez-Boix et al., "Hiding in the Crowd" (2018).
- Tools worth your time: EFF [Cover Your Tracks](https://coveryourtracks.eff.org/), [AmIUnique](https://amiunique.org/).
- IBM Plex Mono (SIL OFL 1.1), qrcode-generator by Kazuhiko Arase (MIT).
