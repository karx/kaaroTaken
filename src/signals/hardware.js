/**
 * 05 · Hardware and power.
 */
import { withTimeout } from '../lib/util.js';

export default [
  {
    id: 'hw.cores',
    label: 'CPU threads',
    group: 'hardware',
    weight: 2,
    enables: ['tracking', 'inference', 'profiling'],
    explain: 'navigator.hardwareConcurrency. 4 is a budget phone; 24 is a workstation. Device class correlates with income in ad models.',
    how: 'navigator.hardwareConcurrency',
    async collect() {
      const n = navigator.hardwareConcurrency;
      if (!n) return undefined;
      return { value: n, display: `${n} logical cores`, note: n >= 16 ? 'High-end. Ad systems price that.' : n <= 4 ? 'Entry-level, or a browser rounding down on purpose.' : 'Mid-range.' };
    },
  },
  {
    id: 'hw.memory',
    label: 'Device memory class',
    group: 'hardware',
    weight: 1.5,
    enables: ['inference', 'profiling'],
    explain: 'navigator.deviceMemory, rounded and capped by the browser (0.25–8 GB). Still a strong device-tier hint.',
    how: 'navigator.deviceMemory',
    async collect() {
      const m = navigator.deviceMemory;
      if (m === undefined) return undefined;
      return { value: m, display: `≥ ${m} GB`, note: m >= 8 ? 'The cap is 8, so this is “8 or more”.' : 'Below the 8 GB cap: a lighter device.' };
    },
  },
  {
    id: 'hw.touch',
    label: 'Touch points',
    group: 'hardware',
    weight: 1,
    enables: ['inference'],
    explain: 'How many fingers your screen tracks. A laptop that reports 10 is a touchscreen laptop; an iPad pretending to be a Mac gives itself away here.',
    how: 'navigator.maxTouchPoints',
    async collect() {
      const n = navigator.maxTouchPoints ?? 0;
      return { value: n, display: n ? `${n} simultaneous touches` : 'No touch', note: /Mac/.test(navigator.platform) && n > 1 ? 'Claims to be a Mac but has a touchscreen: an iPad.' : '' };
    },
  },
  {
    id: 'hw.battery',
    label: 'Battery',
    group: 'hardware',
    weight: 1.5,
    stable: false,
    enables: ['tracking'],
    explain: 'Level, charging state and time estimates. In 2015 researchers showed this alone could re-link visitors across sites for minutes at a time.',
    how: 'navigator.getBattery(). It reads the level and never asks',
    async collect() {
      if (!navigator.getBattery) return undefined;
      const b = await withTimeout(navigator.getBattery(), 1500, null);
      if (!b) return undefined;
      const v = { level: b.level, charging: b.charging, chargingTime: b.chargingTime, dischargingTime: b.dischargingTime };
      const t = (s) => (Number.isFinite(s) ? `${Math.round(s / 60)} min` : '∞');
      return { value: v, display: `${Math.round(b.level * 100)}% · ${b.charging ? 'charging' : 'on battery'}`, note: b.charging ? `Full in ${t(b.chargingTime)}.` : `Empty in ${t(b.dischargingTime)}.` };
    },
  },
];
