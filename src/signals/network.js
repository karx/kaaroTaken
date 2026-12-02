/**
 * 07 · Network. The only requests this page makes after loading are the
 * latency probes below, and they go to this site's own origin
 * (assets/probe.txt). WebRTC is created with NO ICE servers, so no packet
 * leaves for a STUN server or any third party.
 */
import { median, withTimeout } from '../lib/util.js';

async function probe(n = 5) {
  const url = new URL('assets/probe.txt', document.baseURI);
  const times = [];
  for (let i = 0; i < n; i++) {
    url.searchParams.set('t', `${Date.now()}${i}`);
    const t0 = performance.now();
    try { await fetch(url, { cache: 'no-store', method: 'GET', credentials: 'omit' }); } catch { return undefined; }
    times.push(performance.now() - t0);
  }
  return times;
}

function webrtc() {
  if (!window.RTCPeerConnection) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const found = [];
    let pc;
    const done = () => { try { pc?.close(); } catch { /* closed */ } resolve(found); };
    try {
      pc = new RTCPeerConnection({ iceServers: [] });
      pc.createDataChannel('kaarotaken');
      pc.onicecandidate = (e) => {
        if (!e.candidate) return done();
        const c = e.candidate.candidate;
        if (!c) return;
        const parts = c.split(' ');
        found.push({ address: parts[4], type: parts[7], protocol: parts[2] });
      };
      pc.createOffer().then((o) => pc.setLocalDescription(o)).catch(done);
      setTimeout(done, 2000);
    } catch { done(); }
  });
}

function classify(addr = '') {
  if (addr.endsWith('.local')) return 'mDNS (hidden)';
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(addr)) return 'private IPv4';
  if (/^\d+\.\d+\.\d+\.\d+$/.test(addr)) return 'public IPv4';
  if (addr.includes(':')) return 'IPv6';
  return 'other';
}

export default [
  {
    id: 'net.connection',
    label: 'Connection class',
    group: 'network',
    weight: 1.5,
    stable: false,
    enables: ['inference', 'profiling'],
    explain: 'The Network Information API estimates your bandwidth and round-trip time and whether Data Saver is on — a hint at mobile data plans and rural links.',
    how: 'navigator.connection (effectiveType, downlink, rtt, saveData)',
    async collect() {
      const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      if (!c) return undefined;
      const v = { effectiveType: c.effectiveType, downlink: c.downlink, rtt: c.rtt, saveData: c.saveData, type: c.type };
      return { value: v, display: `${v.effectiveType || '?'} · ~${v.downlink ?? '?'} Mbps · ${v.rtt ?? '?'} ms`, note: v.saveData ? 'Data Saver is on. That says something about your data plan.' : `Connection type: ${v.type || 'not disclosed'}.` };
    },
  },
  {
    id: 'net.latency',
    label: 'Round-trip to this site',
    group: 'network',
    weight: 1,
    stable: false,
    enables: ['inference'],
    explain: 'Five tiny requests to this site’s own server, timed. Latency maps roughly to distance and network type; across several servers it triangulates.',
    async collect() {
      const t = await withTimeout(probe(5), 4000, undefined);
      if (!t) return undefined;
      const m = median(t);
      return { value: Math.round(m), display: `${m.toFixed(0)} ms median`, note: `Samples: ${t.map((x) => x.toFixed(0)).join(', ')} ms. Requests went only to ${location.host || 'this origin'}.`, raw: t };
    },
  },
  {
    id: 'net.webrtc',
    label: 'WebRTC local candidates',
    group: 'network',
    weight: (r) => (r.value?.some((c) => /IPv|private/.test(c.kind)) ? 3 : 0.5),
    enables: ['tracking'],
    explain: 'WebRTC used to leak your local IP to any page. Browsers now swap it for a random “.local” mDNS name. We used no STUN server, so your public IP was never asked for.',
    async collect() {
      const found = await webrtc();
      if (!found) return undefined;
      const list = found.map((c) => ({ kind: classify(c.address), type: c.type, protocol: c.protocol }));
      const leaked = list.filter((c) => /IPv|private/.test(c.kind));
      return {
        value: list,
        display: list.length ? `${list.length} host candidate${list.length > 1 ? 's' : ''} · ${[...new Set(list.map((c) => c.kind))].join(', ')}` : 'No candidates exposed',
        note: leaked.length ? 'A real local address was exposed. Your browser predates or disabled mDNS obfuscation.' : 'Your local address is hidden behind mDNS (or no candidate at all). Good. We do not display the random name.',
      };
    },
  },
];
