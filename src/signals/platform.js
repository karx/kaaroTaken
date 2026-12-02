/**
 * 06 · Identity: User-Agent, Client Hints, language, time.
 */
import { withTimeout, attempt } from '../lib/util.js';

export default [
  {
    id: 'ua.string',
    label: 'User-Agent',
    group: 'identity',
    weight: 6,
    enables: ['tracking', 'inference'],
    explain: 'Sent with every request to every server. Browser, version, OS family. Chrome now freezes parts of it; the rest still splits the crowd.',
    how: 'navigator.userAgent',
    async collect() {
      return { value: navigator.userAgent, display: navigator.userAgent, note: `Platform: ${navigator.platform || '—'}. Vendor: ${navigator.vendor || '—'}.` };
    },
  },
  {
    id: 'ua.hints',
    label: 'High-entropy Client Hints',
    group: 'identity',
    weight: 4,
    enables: ['tracking', 'inference', 'profiling'],
    explain: 'The replacement for the User-Agent hands over exact versions, CPU architecture and phone model on request — no prompt involved.',
    how: 'navigator.userAgentData.getHighEntropyValues() for 7 hints',
    async collect() {
      const d = navigator.userAgentData;
      if (!d?.getHighEntropyValues) return undefined;
      const v = await withTimeout(d.getHighEntropyValues(['architecture', 'bitness', 'model', 'platformVersion', 'fullVersionList', 'wow64', 'formFactors']), 1500, null);
      if (!v) return undefined;
      const full = (v.fullVersionList || []).filter((b) => !/Not.?A.?Brand/i.test(b.brand)).map((b) => `${b.brand} ${b.version}`);
      return {
        value: v,
        display: `${v.platform} ${v.platformVersion || ''} · ${v.architecture || '?'}${v.bitness ? `/${v.bitness}` : ''}${v.model ? ` · ${v.model}` : ''}`,
        note: full.join(', ') + (v.formFactors?.length ? `. Form factor: ${v.formFactors.join(', ')}.` : '.'),
      };
    },
  },
  {
    id: 'locale.languages',
    label: 'Languages',
    group: 'identity',
    weight: 4,
    enables: ['tracking', 'inference', 'profiling'],
    explain: 'Your ordered language list. A second or third language is a strong signal of where you live, where you are from, or both.',
    how: 'navigator.languages',
    async collect() {
      const langs = navigator.languages?.length ? [...navigator.languages] : [navigator.language];
      return { value: langs, display: langs.join(', '), note: langs.length > 1 ? `${langs.length} languages, in your order of preference.` : 'One language. Common, which is good.' };
    },
  },
  {
    id: 'locale.timezone',
    label: 'Time zone',
    group: 'identity',
    weight: 3,
    enables: ['tracking', 'inference'],
    explain: 'Your IANA zone and UTC offset. Narrows location to a region without asking for it; mismatched with your IP it flags a VPN.',
    how: 'Intl.DateTimeFormat().resolvedOptions().timeZone and Date.getTimezoneOffset()',
    async collect() {
      const tz = attempt(() => Intl.DateTimeFormat().resolvedOptions().timeZone, 'unknown');
      const off = -new Date().getTimezoneOffset();
      const sign = off >= 0 ? '+' : '−';
      const hhmm = `${String(Math.floor(Math.abs(off) / 60)).padStart(2, '0')}:${String(Math.abs(off) % 60).padStart(2, '0')}`;
      const jan = -new Date(new Date().getFullYear(), 0, 1).getTimezoneOffset();
      const jul = -new Date(new Date().getFullYear(), 6, 1).getTimezoneOffset();
      return { value: { tz, off, dst: jan !== jul }, display: `${tz} (UTC${sign}${hhmm})`, note: jan !== jul ? 'Your zone observes daylight saving.' : 'No daylight saving in your zone.' };
    },
  },
  {
    id: 'locale.intl',
    label: 'Locale formatting',
    group: 'identity',
    weight: 2,
    enables: ['tracking', 'inference'],
    explain: 'Calendar, numbering system, hour cycle and how dates and numbers are written. Customised regional settings stand out.',
    how: 'Intl.DateTimeFormat, NumberFormat and RelativeTimeFormat, resolvedOptions and sample output',
    async collect() {
      const o = attempt(() => Intl.DateTimeFormat().resolvedOptions(), {});
      const sample = new Date(Date.UTC(2026, 10, 9, 21, 7, 5));
      const v = {
        locale: o.locale, calendar: o.calendar, numberingSystem: o.numberingSystem,
        hourCycle: attempt(() => new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hourCycle, null),
        date: sample.toLocaleString(undefined, { timeZone: 'UTC' }),
        number: (1234567.891).toLocaleString(),
        currency: attempt(() => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(-1234.5), null),
        relative: attempt(() => new Intl.RelativeTimeFormat(undefined).format(-1, 'day'), null),
      };
      return { value: v, display: `${v.locale} · ${v.calendar} · ${v.hourCycle || ''}`, note: `You write 9 Nov 2026, 21:07 as “${v.date}” and a big number as “${v.number}”.` };
    },
  },
];
