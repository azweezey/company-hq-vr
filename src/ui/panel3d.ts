import * as THREE from 'three';
import { QUICK_PROMPTS, type BotDef, type TopicKey } from '../data/bots';

export type PanelAction =
  | { type: 'prompt'; key: TopicKey; question: string }
  | { type: 'voice' }
  | { type: 'close' };

interface ButtonRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  action: PanelAction;
}

export interface ConversationPanel3D {
  mesh: THREE.Mesh;
  visible: boolean;
  openFor: (bot: BotDef, relayActive: boolean, initialReply: string) => void;
  close: () => void;
  setTranscript: (userLine: string, botReply: string, statusNote?: string) => void;
  setVoiceStatus: (note: string, listening?: boolean) => void;
  positionBeside: (anchorPos: THREE.Vector3, lookAtPos: THREE.Vector3) => void;
  hitTestUv: (uv: THREE.Vector2) => PanelAction | null;
  setHoverUv: (uv: THREE.Vector2 | null) => void;
}

const W = 768;
const H = 576;

export function createConversationPanel3D(): ConversationPanel3D {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.36, 1.02),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }),
  );
  mesh.visible = false;
  mesh.userData = { interactType: 'panel' };

  let currentBot: BotDef | null = null;
  let relayActive = false;
  let userLine = '';
  let botReply = '';
  let voiceNote = 'Tap Push-to-Talk or pick a quick prompt';
  let isListening = false;
  let hoveredId: string | null = null;

  const buttons: ButtonRect[] = [
    // Close button top-right
    { id: 'close', x: W - 92, y: 24, w: 64, h: 48, label: '✕', action: { type: 'close' } },
    // 2x2 Quick-Ask buttons
    {
      id: 'q0', x: 32, y: 316, w: 340, h: 68, label: QUICK_PROMPTS[0].label,
      action: { type: 'prompt', key: QUICK_PROMPTS[0].key, question: QUICK_PROMPTS[0].question },
    },
    {
      id: 'q1', x: 396, y: 316, w: 340, h: 68, label: QUICK_PROMPTS[1].label,
      action: { type: 'prompt', key: QUICK_PROMPTS[1].key, question: QUICK_PROMPTS[1].question },
    },
    {
      id: 'q2', x: 32, y: 398, w: 340, h: 68, label: QUICK_PROMPTS[2].label,
      action: { type: 'prompt', key: QUICK_PROMPTS[2].key, question: QUICK_PROMPTS[2].question },
    },
    {
      id: 'q3', x: 396, y: 398, w: 340, h: 68, label: QUICK_PROMPTS[3].label,
      action: { type: 'prompt', key: QUICK_PROMPTS[3].key, question: QUICK_PROMPTS[3].question },
    },
    // Push-to-Talk button
    {
      id: 'voice', x: 32, y: 484, w: 704, h: 66, label: '🎙 Push-to-Talk (Voice)',
      action: { type: 'voice' },
    },
  ];

  function wrap(text: string, maxW: number, maxLines: number): string[] {
    const words = text.split(/\s+/);
    const out: string[] = [];
    let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxW && line) {
        out.push(line);
        line = w;
        if (out.length >= maxLines - 1) break;
      } else {
        line = test;
      }
    }
    if (line && out.length < maxLines) out.push(line);
    return out;
  }

  function redraw() {
    if (!currentBot) return;
    ctx.clearRect(0, 0, W, H);

    // Panel background
    ctx.fillStyle = 'rgba(11, 17, 30, 0.96)';
    ctx.beginPath();
    ctx.roundRect(8, 8, W - 16, H - 16, 26);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = currentBot.accent;
    ctx.stroke();

    // Header
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 34px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(currentBot.name, 34, 48);

    ctx.fillStyle = currentBot.accent;
    ctx.font = '700 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${currentBot.company} · ${currentBot.role}`, 34, 82);

    // Relay badge
    ctx.fillStyle = relayActive ? 'rgba(16,185,129,0.22)' : 'rgba(56,189,248,0.16)';
    ctx.beginPath();
    ctx.roundRect(454, 28, 198, 38, 19);
    ctx.fill();
    ctx.fillStyle = relayActive ? '#6ee7b7' : '#7dd3fc';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(relayActive ? 'LIVE RELAY' : 'LOCAL MODE', 553, 47);

    // Transcript box
    ctx.fillStyle = 'rgba(30, 41, 59, 0.8)';
    ctx.beginPath();
    ctx.roundRect(32, 108, 704, 160, 16);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    let ty = 122;
    if (userLine) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 19px system-ui, sans-serif';
      ctx.fillText('YOU: ' + userLine.slice(0, 62), 48, ty);
      ty += 30;
    }
    ctx.fillStyle = '#f1f5f9';
    ctx.font = '600 23px system-ui, -apple-system, sans-serif';
    const replyLines = wrap(botReply || currentBot.greeting, 668, 4);
    for (const ln of replyLines) {
      ctx.fillText(ln, 48, ty);
      ty += 30;
    }

    // Voice note / status line
    ctx.fillStyle = isListening ? '#fda4af' : '#94a3b8';
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(voiceNote.slice(0, 74), W / 2, 292);

    // Draw interactive buttons
    for (const b of buttons) {
      const isHover = hoveredId === b.id;
      const isVoice = b.id === 'voice';
      const isClose = b.id === 'close';

      if (isVoice) {
        ctx.fillStyle = isListening
          ? '#e11d48'
          : isHover
          ? currentBot.accent
          : 'rgba(30, 41, 59, 0.95)';
      } else if (isClose) {
        ctx.fillStyle = isHover ? '#ef4444' : 'rgba(30, 41, 59, 0.9)';
      } else {
        ctx.fillStyle = isHover ? currentBot.accent : 'rgba(30, 41, 59, 0.9)';
      }

      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 14);
      ctx.fill();

      ctx.lineWidth = isHover ? 3 : 2;
      ctx.strokeStyle = isVoice
        ? (isListening ? '#fda4af' : currentBot.accent)
        : isClose
        ? 'rgba(148,163,184,0.4)'
        : 'rgba(148,163,184,0.35)';
      ctx.stroke();

      ctx.fillStyle = isHover && !isClose && !isListening ? '#090e1a' : '#f8fafc';
      ctx.font = isClose ? '700 24px system-ui, sans-serif' : '700 24px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const text = isVoice && isListening ? '🎙 Listening… speak now' : b.label;
      ctx.fillText(text, b.x + b.w / 2, b.y + b.h / 2);
    }

    tex.needsUpdate = true;
  }

  function findButtonAtUv(uv: THREE.Vector2): ButtonRect | null {
    const px = uv.x * W;
    const py = (1 - uv.y) * H;
    for (const b of buttons) {
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
        return b;
      }
    }
    return null;
  }

  return {
    mesh,
    get visible() { return mesh.visible; },

    openFor(bot: BotDef, isRelay: boolean, initialReply: string) {
      currentBot = bot;
      relayActive = isRelay;
      userLine = '';
      botReply = initialReply;
      isListening = false;
      voiceNote = 'Tap Push-to-Talk or pick a quick prompt';
      hoveredId = null;
      mesh.visible = true;
      redraw();
    },

    close() {
      mesh.visible = false;
      currentBot = null;
      hoveredId = null;
    },

    setTranscript(uLine: string, reply: string, statusNote?: string) {
      userLine = uLine;
      botReply = reply;
      isListening = false;
      if (statusNote) voiceNote = statusNote;
      redraw();
    },

    setVoiceStatus(note: string, listening = false) {
      voiceNote = note;
      isListening = listening;
      redraw();
    },

    positionBeside(anchorPos: THREE.Vector3, lookAtPos: THREE.Vector3) {
      mesh.position.copy(anchorPos);
      mesh.lookAt(lookAtPos.x, anchorPos.y, lookAtPos.z);
    },

    hitTestUv(uv: THREE.Vector2): PanelAction | null {
      const btn = findButtonAtUv(uv);
      return btn ? btn.action : null;
    },

    setHoverUv(uv: THREE.Vector2 | null) {
      const nextId = uv ? findButtonAtUv(uv)?.id ?? null : null;
      if (nextId !== hoveredId) {
        hoveredId = nextId;
        redraw();
      }
    },
  };
}
