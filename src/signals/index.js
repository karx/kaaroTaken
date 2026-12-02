/**
 * The signal registry. Every module exports an array of signals with the
 * common interface:
 *
 *   {
 *     id:       'group.name',          // stable key, used in the JSON report
 *     label:    'Human label',
 *     group:    'graphics' | ...,      // see groups.js
 *     collect:  async () => Reading | undefined,
 *     explain:  'What this enables, in one plain sentence',
 *     weight:   bits | (reading) => bits,   // prior uniqueness estimate
 *     enables?: ['tracking' | 'inference' | 'profiling'],
 *     stable?:  false,                 // excluded from the combined hash
 *     absentWeight?: bits,             // when the API is missing
 *     how?:     'API called',          // present = the card offers "Re-measure"
 *     rerun?:   async () => Reading,   // defaults to collect(); override to reset probe state
 *   }
 *
 * Re-probeable means: local, prompt-free and repeatable. One-shot facts
 * (referrer, tab history), network probes (net.latency) and IP-like or
 * host-provided values (net.webrtc) have no `how`, so the card stays static.
 *
 *   Reading = { value, display?, note?, raw? }
 *     value   — what gets hashed and exported
 *     display — the short string shown on the card
 *     note    — a sentence about *your* value specifically
 *     raw     — optional detail for the JSON report
 *
 * A collect() that throws or returns undefined means "not exposed" and the
 * card says so. Nothing here performs network requests except
 * net.latency, which only fetches this site's own assets/probe.txt.
 */
import canvas from './canvas.js';
import webgl from './webgl.js';
import audio from './audio.js';
import fonts from './fonts.js';
import screen from './screen.js';
import hardware from './hardware.js';
import platform from './platform.js';
import network from './network.js';
import storage from './storage.js';
import tells from './tells.js';
import arrival from './arrival.js';

export { GROUPS, GROUP_BY_ID } from './groups.js';

export const SIGNALS = [
  ...canvas, ...webgl, ...audio, ...fonts, ...screen, ...hardware,
  ...platform, ...network, ...storage, ...tells, ...arrival,
];

// A re-probe is the same probe run again, not a second implementation of it.
for (const s of SIGNALS) if (s.how && !s.rerun) s.rerun = () => s.collect();
