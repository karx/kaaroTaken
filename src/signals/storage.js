/**
 * 08 · Storage, permissions and media devices.
 * Nothing is written: storage is inspected, never used. Permissions are
 * queried (which never prompts). enumerateDevices is read without labels.
 */
import { attempt, bytes, withTimeout } from '../lib/util.js';

const PERMS = [
  'geolocation', 'notifications', 'camera', 'microphone', 'clipboard-read', 'clipboard-write',
  'persistent-storage', 'midi', 'accelerometer', 'gyroscope', 'magnetometer', 'background-sync',
  'local-fonts', 'screen-wake-lock', 'storage-access', 'window-management', 'idle-detection', 'payment-handler',
];

export default [
  {
    id: 'storage.quota',
    label: 'Storage quota',
    group: 'storage',
    weight: 2,
    enables: ['tracking', 'inference'],
    explain: 'How much disk this site may use. It scales with your free disk space, and private windows get a smaller, tell-tale quota.',
    how: 'navigator.storage.estimate() and persisted()',
    async collect() {
      if (!navigator.storage?.estimate) return undefined;
      const e = await withTimeout(navigator.storage.estimate(), 1500, null);
      if (!e) return undefined;
      const persisted = await withTimeout(navigator.storage.persisted?.(), 800, null);
      const quotaGB = e.quota / 2 ** 30;
      return {
        value: { quotaBucket: Math.round(quotaGB), persisted },
        display: `${bytes(e.quota)} available · ${bytes(e.usage)} used`,
        note: `${persisted ? 'Persistent storage granted.' : 'Storage is best-effort (not persisted).'} Rounded quota is what fingerprinters keep.`,
        raw: { quota: e.quota, usage: e.usage, persisted },
      };
    },
  },
  {
    id: 'storage.apis',
    label: 'Storage APIs and private mode',
    group: 'storage',
    weight: 1,
    enables: ['tracking'],
    explain: 'Which storage mechanisms are open to this page, and whether the shape of the quota looks like a private window. We read them; we write nothing.',
    how: 'Feature checks on localStorage, sessionStorage, indexedDB and caches, plus storage.estimate(). Nothing is written',
    async collect() {
      const ls = attempt(() => !!window.localStorage && typeof localStorage.length === 'number', false);
      const ss = attempt(() => !!window.sessionStorage && typeof sessionStorage.length === 'number', false);
      const idb = attempt(() => !!window.indexedDB, false);
      const est = navigator.storage?.estimate ? await withTimeout(navigator.storage.estimate(), 1000, null) : null;
      const memMB = (performance.memory?.jsHeapSizeLimit || 0) / 2 ** 20;
      let privateGuess = 'unknown';
      if (est) {
        const q = est.quota / 2 ** 20;
        if (q < 120 || (memMB && q < memMB * 2.2 && q < 6000)) privateGuess = 'likely private';
        else privateGuess = 'likely normal window';
      }
      const v = { cookieEnabled: navigator.cookieEnabled, localStorage: ls, sessionStorage: ss, indexedDB: idb, caches: 'caches' in window, privateGuess };
      return {
        value: v,
        display: `cookies ${v.cookieEnabled ? 'on' : 'off'} · local ${ls ? 'open' : 'blocked'} · IndexedDB ${idb ? 'open' : 'blocked'}`,
        note: `Private-mode heuristic: ${privateGuess}. It is a guess from the quota, and browsers keep making it harder.`,
      };
    },
  },
  {
    id: 'perm.states',
    label: 'Permission decisions',
    group: 'storage',
    weight: 2,
    enables: ['tracking', 'profiling'],
    explain: 'Whether you have already allowed or blocked location, camera, notifications and more for this site — plus which permissions your browser even knows about.',
    how: `navigator.permissions.query for ${PERMS.length} names. A query never prompts`,
    async collect() {
      if (!navigator.permissions?.query) return undefined;
      const out = {};
      await Promise.all(PERMS.map(async (name) => {
        try { out[name] = (await withTimeout(navigator.permissions.query({ name }), 800, { state: 'timeout' })).state; }
        catch { out[name] = 'unsupported'; }
      }));
      const counts = {};
      for (const s of Object.values(out)) counts[s] = (counts[s] || 0) + 1;
      return {
        value: out,
        display: Object.entries(counts).map(([k, n]) => `${n} ${k}`).join(' · '),
        note: `Not one of these queries showed you a prompt. Notification.permission reads “${attempt(() => Notification.permission, 'n/a')}”.`,
        raw: out,
      };
    },
  },
  {
    id: 'media.devices',
    label: 'Cameras, mics and speakers',
    group: 'storage',
    weight: 2,
    enables: ['tracking', 'inference', 'profiling'],
    explain: 'How many cameras, microphones and audio outputs you have, readable without permission. A podcast mic and a capture card make you rare.',
    how: 'navigator.mediaDevices.enumerateDevices(). Counts need no permission; names do',
    async collect() {
      if (!navigator.mediaDevices?.enumerateDevices) return undefined;
      const list = await withTimeout(navigator.mediaDevices.enumerateDevices(), 1500, null);
      if (!list) return undefined;
      const kinds = { audioinput: 0, videoinput: 0, audiooutput: 0 };
      for (const d of list) kinds[d.kind] = (kinds[d.kind] || 0) + 1;
      const labelled = list.some((d) => d.label);
      return {
        value: kinds,
        display: `${kinds.videoinput} camera · ${kinds.audioinput} mic · ${kinds.audiooutput} output`,
        note: labelled ? 'You granted media permission to this site before, so device names are exposed. We are not displaying them.' : 'Names withheld until you grant permission; counts were not.',
      };
    },
  },
];
