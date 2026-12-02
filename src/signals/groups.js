/**
 * Exhibit groups — the chapters of the dossier, in reading order.
 * `hue` is a data-encoding colour (used only in the proportional strip and
 * the exhibit index), never chrome. See AGENTS.md › "Colour is grammar".
 */
export const GROUPS = [
  { id: 'graphics', no: '01', title: 'How your machine draws', hue: '#ff8a3d',
    intro: 'Ask a browser to draw the same picture and every GPU, driver and font rasteriser answers a little differently. The differences are invisible to you and perfectly legible to a script.' },
  { id: 'audio', no: '02', title: 'How it hears', hue: '#d9b100',
    intro: 'A silent sound is synthesised and never played. The floating-point residue of your audio stack is read back as a number.' },
  { id: 'type', no: '03', title: 'What it can say', hue: '#c7d84a',
    intro: 'Installed fonts and speech voices leak the operating system, its language packs and the software you installed after it.' },
  { id: 'display', no: '04', title: 'What it shows you', hue: '#5fd18b',
    intro: 'Your screen, its zoom, its colours and the accessibility preferences you set once and forgot about.' },
  { id: 'hardware', no: '05', title: 'What it is made of', hue: '#38c6c6',
    intro: 'Core counts, memory class, touch support and, on some browsers, the state of your battery.' },
  { id: 'identity', no: '06', title: 'Who it says it is', hue: '#6aa8ff',
    intro: 'The browser introduces itself on every request. Then it answers follow-up questions about its exact build, your languages and your clock.' },
  { id: 'network', no: '07', title: 'How it connects', hue: '#9b8cff',
    intro: 'Connection class, round-trip time to this page, and what WebRTC is willing to reveal about your local network.' },
  { id: 'storage', no: '08', title: 'What it allows', hue: '#d77bff',
    intro: 'Storage quota, the permissions you already granted or refused, and how many cameras and microphones are plugged in. Nothing here prompted you.' },
  { id: 'tells', no: '09', title: 'Settings and tells', hue: '#ff6f9f',
    intro: 'Privacy flags, plugins, engine quirks and blockers. Some of the settings meant to protect you make you easier to pick out.' },
  { id: 'arrival', no: '10', title: 'How you got here', hue: '#ff5555',
    intro: 'Where you came from and how deep this tab’s history already is.' },
];

export const GROUP_BY_ID = Object.fromEntries(GROUPS.map((g) => [g.id, g]));
