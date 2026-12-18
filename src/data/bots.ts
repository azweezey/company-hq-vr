export type PodId = 'lobby' | 'mesa-nights' | 'atlas-ops' | 'deals-resale';
export type TopicKey = 'status' | 'next' | 'blockers' | 'about';

export interface PodDef {
  id: PodId;
  name: string;
  subtitle: string;
  color: string;
  accentHex: number;
  /** Teleport landing spot [x, z] */
  padPos: [number, number];
  /** Initial player yaw in radians when teleporting to this pod */
  padYaw: number;
  /** Center of the pod zone on the floor (lobby has no desk zone) */
  zoneCenter?: [number, number];
}

export interface BotDef {
  id: string;
  name: string;
  role: string;
  podId: Exclude<PodId, 'lobby'>;
  company: string;
  accent: string;
  accentHex: number;
  visorHex: number;
  /** Desk & character anchor position [x, z] */
  deskPos: [number, number];
  /** Default facing yaw in radians (toward pod center / lobby) */
  deskYaw: number;
  /** SpeechSynthesis voice tuning */
  voicePitch: number;
  voiceRate: number;
  /** Synth fallback base frequency (Hz) */
  synthFreq: number;
  /** Public-safe monitor ticker lines */
  monitorLines: string[];
  /** Greeting when selected */
  greeting: string;
  /** Public-safe responses for quick-ask and voice intents */
  replies: Record<TopicKey, string>;
}

export const PODS: PodDef[] = [
  {
    id: 'lobby',
    name: 'HQ Lobby',
    subtitle: 'Central Floor · 3 Company Pods',
    color: '#94a3b8',
    accentHex: 0x94a3b8,
    padPos: [0, 3.6],
    padYaw: 0,
  },
  {
    id: 'mesa-nights',
    name: 'Mesa Nights',
    subtitle: 'Music Brand · Releases & Studio',
    color: '#f59e0b',
    accentHex: 0xf59e0b,
    padPos: [-4.0, -1.6],
    padYaw: 0.48,
    zoneCenter: [-6.0, -4.0],
  },
  {
    id: 'atlas-ops',
    name: 'Atlas Ops & FixFinder',
    subtitle: 'Agent Ops · Platforms & VR',
    color: '#06b6d4',
    accentHex: 0x06b6d4,
    padPos: [0, -3.5],
    padYaw: 0,
    zoneCenter: [0, -6.4],
  },
  {
    id: 'deals-resale',
    name: 'Deals & Resale',
    subtitle: 'Clearance Drops & Estate Finds',
    color: '#10b981',
    accentHex: 0x10b981,
    padPos: [4.0, -1.6],
    padYaw: -0.48,
    zoneCenter: [6.0, -4.0],
  },
];

export const BOTS: BotDef[] = [
  {
    id: 'label-desk',
    name: 'Label Desk',
    role: 'Music Marketing',
    podId: 'mesa-nights',
    company: 'Mesa Nights',
    accent: '#f59e0b',
    accentHex: 0xf59e0b,
    visorHex: 0xfde68a,
    deskPos: [-7.3, -3.2],
    deskYaw: 1.05,
    voicePitch: 1.06,
    voiceRate: 1.02,
    synthFreq: 260,
    monitorLines: [
      'RELEASE PLAN · ACTIVE',
      'SHORT-FORM CLIPS QUEUED',
      'SOCIAL CALENDAR READY',
      'LISTENER FUNNEL STEADY',
    ],
    greeting: 'Hey! Label Desk here. Ready to talk release promos or rollout plans.',
    replies: {
      status: 'Release promo boards are organized and short-form clip ideas are lined up for the next Mesa Nights drop.',
      next: 'Next up is locking the teaser clip schedule and matching visuals to the newest studio track.',
      blockers: 'No major blockers — just waiting on the final track selection before scheduling posts.',
      about: 'I handle Mesa Nights marketing: release campaigns, visual hooks, and audience outreach.',
    },
  },
  {
    id: 'studio-scout',
    name: 'Studio Scout',
    role: 'Music Production Tools',
    podId: 'mesa-nights',
    company: 'Mesa Nights',
    accent: '#fb923c',
    accentHex: 0xfb923c,
    visorHex: 0xffedd5,
    deskPos: [-5.1, -5.2],
    deskYaw: 0.42,
    voicePitch: 0.92,
    voiceRate: 1.0,
    synthFreq: 215,
    monitorLines: [
      'STEM PIPELINE · ONLINE',
      'SYNTH & DRUM TOOLS OK',
      'WEB AUDIO LATENCY LOW',
      'STUDIO NOTES SYNCED',
    ],
    greeting: 'Studio Scout checking in. Want an update on our audio tools or stem workflow?',
    replies: {
      status: 'The stem workflow and browser audio tools are running cleanly with low latency for Quest sessions.',
      next: 'Next we are mapping out playable guitar chords and DJ turntable decks for the VR studio.',
      blockers: 'Waiting on hands-on headset feedback for the drum kit feel before expanding the instrument rack.',
      about: 'I scout open-source audio tools, stem workflows, and browser synths for Mesa Nights.',
    },
  },
  {
    id: 'atlas-ops',
    name: 'Atlas Ops',
    role: 'Agent Ops & Platforms',
    podId: 'atlas-ops',
    company: 'Atlas Ops & FixFinder',
    accent: '#06b6d4',
    accentHex: 0x06b6d4,
    visorHex: 0xa5f3fc,
    deskPos: [-1.5, -6.9],
    deskYaw: 0.22,
    voicePitch: 0.86,
    voiceRate: 0.98,
    synthFreq: 185,
    monitorLines: [
      'PLATFORM HEALTH · GREEN',
      'AGENT FLEET · STANDBY',
      'SITES & DEMOS ONLINE',
      'OPS CHECKLIST CLEAR',
    ],
    greeting: 'Atlas Ops online. All platform monitors are green — what would you like to check?',
    replies: {
      status: 'Core platforms and agent workflows are steady, with clean deploys across our web properties.',
      next: 'Next milestone is wiring an optional live relay hook so HQ NPCs can pull real-time status cards.',
      blockers: 'No blockers right now. Keeping deployments lean and public endpoints strictly key-free.',
      about: 'I coordinate agent operations, web platforms, and FixFinder tooling across the fleet.',
    },
  },
  {
    id: 'quest-lab',
    name: 'Quest Lab',
    role: 'VR & XR Builds',
    podId: 'atlas-ops',
    company: 'Atlas Ops & FixFinder',
    accent: '#38bdf8',
    accentHex: 0x38bdf8,
    visorHex: 0xe0f2fe,
    deskPos: [1.5, -6.9],
    deskYaw: -0.22,
    voicePitch: 1.12,
    voiceRate: 1.05,
    synthFreq: 285,
    monitorLines: [
      'WEBXR · QUEST 2 READY',
      'DRAW CALLS < 100 OK',
      'HAND TRACKING ENABLED',
      'LIP-SYNC VISEMES LIVE',
    ],
    greeting: 'Quest Lab here! Welcome to Company HQ v1 — built light for Quest 2.',
    replies: {
      status: 'Company HQ v1 is live with three pods, six talking NPCs, viseme lip-sync, and low draw calls.',
      next: 'Next up is tuning comfort from your headset notes and adding a live voice relay when you are ready.',
      blockers: 'Only you in the Quest 2 can confirm scale, text readability, and voice feel in the headset.',
      about: 'I build WebXR apps in three.js for your Quest 2 — no installs, just open the link and step in.',
    },
  },
  {
    id: 'penny-scout',
    name: 'Penny Scout',
    role: 'Clearance Drops',
    podId: 'deals-resale',
    company: 'Deals & Resale',
    accent: '#10b981',
    accentHex: 0x10b981,
    visorHex: 0xa7f3d0,
    deskPos: [5.1, -5.2],
    deskYaw: -0.42,
    voicePitch: 1.16,
    voiceRate: 1.08,
    synthFreq: 310,
    monitorLines: [
      'CLEARANCE SCAN · READY',
      'MARKDOWN TIERS TRACKED',
      'RESALE RANKING ACTIVE',
      'DAILY WATCHLIST CLEAN',
    ],
    greeting: 'Penny Scout on deck! Ask me about clearance tracking or what is next.',
    replies: {
      status: 'Clearance trackers are sorted by resale margin and local distance so top markdowns float to the top.',
      next: 'Next up is refining category filters so high-margin hardware and tool drops stand out faster.',
      blockers: 'No blockers — store markdown cycles fluctuate daily, so fresh scans keep the list sharp.',
      about: 'I hunt local clearance markdowns and rank finds by resale potential and proximity.',
    },
  },
  {
    id: 'estate-hunter',
    name: 'Estate Hunter',
    role: 'Estate Finds',
    podId: 'deals-resale',
    company: 'Deals & Resale',
    accent: '#34d399',
    accentHex: 0x34d399,
    visorHex: 0xd1fae5,
    deskPos: [7.3, -3.2],
    deskYaw: -1.05,
    voicePitch: 0.9,
    voiceRate: 0.96,
    synthFreq: 200,
    monitorLines: [
      'ESTATE LISTINGS · WATCH',
      'VINTAGE AUDIO & TOOLS',
      'COMP CHECKS QUEUED',
      'WEEKEND ROUTE READY',
    ],
    greeting: 'Estate Hunter here. Ready to review weekend estate finds and resale comps.',
    replies: {
      status: 'Weekend estate listings are scanned for vintage audio gear, tools, and collectibles with solid comps.',
      next: 'Next is grouping the best early-morning stops into a clean route before doors open.',
      blockers: 'No blockers — just keeping an eye out for fresh photo drops on upcoming estate listings.',
      about: 'I spot undervalued estate sale items and check market comps for quick resale flips.',
    },
  },
];

export const QUICK_PROMPTS: { key: TopicKey; label: string; question: string }[] = [
  { key: 'status', label: 'Status?', question: 'What is your current status?' },
  { key: 'next', label: "What's next?", question: 'What are you working on next?' },
  { key: 'blockers', label: 'Blockers?', question: 'Do you have any blockers?' },
  { key: 'about', label: 'About you', question: 'What do you do here?' },
];

export function getRelayUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('relay')?.trim();
    if (!raw) return null;
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function matchLocalIntent(message: string): TopicKey {
  const m = message.toLowerCase();
  if (/(block|stuck|issue|problem|wait|need|help)/.test(m)) return 'blockers';
  if (/(next|plan|todo|upcoming|roadmap|build|after)/.test(m)) return 'next';
  if (/(who|about|role|job|do you do|intro|yourself)/.test(m)) return 'about';
  return 'status';
}

export async function queryBotReply(
  bot: BotDef,
  message: string,
  explicitTopic?: TopicKey,
): Promise<{ reply: string; source: 'relay' | 'local' }> {
  const relayUrl = getRelayUrl();
  if (relayUrl) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch(relayUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          botId: bot.id,
          botName: bot.name,
          company: bot.company,
          message,
        }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as { reply?: unknown };
        if (typeof data.reply === 'string' && data.reply.trim()) {
          return { reply: data.reply.trim(), source: 'relay' };
        }
      }
    } catch {
      // Fall back cleanly to local public-safe reply if relay is unreachable.
    }
  }
  const topic = explicitTopic ?? matchLocalIntent(message);
  return { reply: bot.replies[topic], source: 'local' };
}
