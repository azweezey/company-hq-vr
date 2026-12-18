import type { BotDef } from '../data/bots';
import { buildVisemeTimeline, sampleViseme, type VisemeFrame } from './lipsync';

interface SpeechRecLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechRecCtor = new () => SpeechRecLike;

export function isVoiceInputSupported(): boolean {
  const w = window as unknown as { SpeechRecognition?: SpeechRecCtor; webkitSpeechRecognition?: SpeechRecCtor };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

let activeRec: SpeechRecLike | null = null;

export function startVoiceInput(callbacks: {
  onListening: () => void;
  onTranscript: (text: string) => void;
  onUnsupported: (msg: string) => void;
  onError: (msg: string) => void;
  onEnd: () => void;
}): void {
  const w = window as unknown as { SpeechRecognition?: SpeechRecCtor; webkitSpeechRecognition?: SpeechRecCtor };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) {
    callbacks.onUnsupported('voice input not supported in this browser — use quick prompts');
    return;
  }
  try {
    if (activeRec) {
      activeRec.stop();
      activeRec = null;
    }
    const rec = new Ctor();
    activeRec = rec;
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    let gotResult = false;

    rec.onresult = (ev) => {
      const phrase = ev.results?.[0]?.[0]?.transcript?.trim();
      if (phrase) {
        gotResult = true;
        callbacks.onTranscript(phrase);
      }
    };
    rec.onerror = (ev) => {
      const code = ev.error || 'unknown';
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        callbacks.onError('Mic permission blocked — use quick prompts');
      } else if (code === 'no-speech') {
        callbacks.onError('No speech heard — try again or tap a prompt');
      } else {
        callbacks.onError('Voice input unavailable — use quick prompts');
      }
    };
    rec.onend = () => {
      if (activeRec === rec) activeRec = null;
      if (!gotResult) callbacks.onEnd();
    };
    callbacks.onListening();
    rec.start();
  } catch {
    callbacks.onUnsupported('voice input not supported in this browser — use quick prompts');
  }
}

export interface ActiveSpeech {
  botId: string;
  text: string;
  frames: VisemeFrame[];
  duration: number;
  startedAt: number;
  done: boolean;
  cancel: () => void;
  sample: (nowMs: number) => { open: number; width: number; done: boolean };
}

let audioCtx: AudioContext | null = null;
let currentSpeech: ActiveSpeech | null = null;

function ensureAudioCtx(): AudioContext | null {
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtx) audioCtx = new Ctor();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

/**
 * Lightweight Web Audio synthesized vocal-cadence chime fallback so the user
 * gets pleasant audio feedback even when speechSynthesis has no voices.
 */
function playSynthVoiceFallback(bot: BotDef, duration: number): () => void {
  const ctx = ensureAudioCtx();
  if (!ctx) return () => {};
  const now = ctx.currentTime;
  const pulses = Math.min(8, Math.max(3, Math.round(duration * 2.2)));
  const nodes: OscillatorNode[] = [];
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.05, now);
  master.connect(ctx.destination);

  for (let i = 0; i < pulses; i++) {
    const start = now + i * (Math.min(duration, 2.2) / pulses);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const ratio = [1, 1.12, 0.94, 1.18, 1.04][i % 5];
    osc.frequency.setValueAtTime(bot.synthFreq * ratio, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.6, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + 0.16);
    nodes.push(osc);
  }
  return () => {
    for (const n of nodes) {
      try { n.stop(); } catch { /* ignore */ }
    }
    try { master.disconnect(); } catch { /* ignore */ }
  };
}

export function stopSpeaking(): void {
  if (currentSpeech) {
    currentSpeech.cancel();
    currentSpeech = null;
  }
}

export function speakBotReply(bot: BotDef, text: string, onDone?: () => void): ActiveSpeech {
  stopSpeaking();

  const { frames, duration } = buildVisemeTimeline(text, bot.voiceRate);
  const startedAt = performance.now();
  let stopped = false;
  let stopSynth = () => {};
  let synthFallbackTimer: number | undefined;
  let ttsStarted = false;

  const finish = () => {
    if (stopped) return;
    stopped = true;
    if (synthFallbackTimer !== undefined) window.clearTimeout(synthFallbackTimer);
    onDone?.();
  };

  // Try Web Speech Synthesis first
  const hasTTS = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  if (hasTTS) {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.pitch = bot.voicePitch;
      utter.rate = bot.voiceRate;
      utter.volume = 0.95;
      utter.onstart = () => {
        ttsStarted = true;
      };
      utter.onend = () => {
        finish();
      };
      utter.onerror = () => {
        if (!ttsStarted && !stopped) {
          stopSynth = playSynthVoiceFallback(bot, duration);
        }
      };
      window.speechSynthesis.speak(utter);

      // If browser has no voices (headless or some Quest builds), trigger synth fallback quickly
      synthFallbackTimer = window.setTimeout(() => {
        if (!ttsStarted && !stopped) {
          stopSynth = playSynthVoiceFallback(bot, duration);
        }
      }, 220);
    } catch {
      stopSynth = playSynthVoiceFallback(bot, duration);
    }
  } else {
    stopSynth = playSynthVoiceFallback(bot, duration);
  }

  const speech: ActiveSpeech = {
    botId: bot.id,
    text,
    frames,
    duration,
    startedAt,
    done: false,
    cancel: () => {
      stopped = true;
      speech.done = true;
      if (synthFallbackTimer !== undefined) window.clearTimeout(synthFallbackTimer);
      stopSynth();
      if (hasTTS) {
        try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
      }
    },
    sample: (nowMs: number) => {
      const elapsed = (nowMs - startedAt) / 1000;
      if (stopped || elapsed >= duration + 0.15) {
        if (!stopped) finish();
        speech.done = true;
        return { open: 0, width: 1, done: true };
      }
      const v = sampleViseme(frames, elapsed);
      return { open: v.open, width: v.width, done: false };
    },
  };

  currentSpeech = speech;
  return speech;
}
