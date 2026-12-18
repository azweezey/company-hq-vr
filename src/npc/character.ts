import * as THREE from 'three';
import type { BotDef } from '../data/bots';

/**
 * Agent state machine inspired by vitormenoli/agent-office-3d (MIT):
 * idle -> working -> listening -> talking
 */
export type NpcState = 'idle' | 'working' | 'listening' | 'talking';

export interface NpcHandle {
  bot: BotDef;
  root: THREE.Group;
  hitTarget: THREE.Mesh;
  state: NpcState;
  currentYaw: number;
  targetYaw: number;
  jawOpenness: number;
  speechText: string;
  setState: (state: NpcState) => void;
  setSelected: (selected: boolean) => void;
  setHover: (hover: boolean) => void;
  facePoint: (worldPos: THREE.Vector3) => void;
  resetFacing: () => void;
  setJaw: (open: number, width?: number) => void;
  showSpeechBubble: (text: string | null) => void;
  update: (dt: number, elapsed: number) => void;
  getPanelAnchor: (outPos: THREE.Vector3) => THREE.Vector3;
}

// Shared low-poly geometries across all 6 NPCs to keep memory and draw calls minimal
const SHARED = {
  torso: new THREE.CylinderGeometry(0.19, 0.23, 0.56, 10),
  head: new THREE.BoxGeometry(0.32, 0.3, 0.3),
  visor: new THREE.BoxGeometry(0.26, 0.09, 0.05),
  jaw: new THREE.BoxGeometry(0.22, 0.075, 0.14),
  mouthGlow: new THREE.PlaneGeometry(0.16, 0.045),
  arm: new THREE.CapsuleGeometry(0.055, 0.26, 4, 6),
  monitor: new THREE.PlaneGeometry(0.68, 0.42),
  ring: new THREE.RingGeometry(0.48, 0.58, 24),
  hitBox: new THREE.BoxGeometry(0.95, 1.55, 0.95),
};

function drawNameplate(bot: BotDef): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 144;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(11, 16, 27, 0.92)';
  ctx.beginPath();
  ctx.roundRect(8, 8, 496, 128, 20);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = bot.accent;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 44px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(bot.name, 256, 54);

  ctx.fillStyle = bot.accent;
  ctx.font = '700 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(bot.role.toUpperCase(), 256, 102);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines - 1) break;
    } else {
      cur = test;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

function shortestAngleDiff(from: number, to: number): number {
  let d = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createNpc(bot: BotDef, phaseOffset: number): NpcHandle {
  const root = new THREE.Group();
  root.name = `npc-${bot.id}`;
  root.position.set(bot.deskPos[0], 0, bot.deskPos[1]);

  // Turnable character pivot (turns smoothly toward player while desk stays put)
  const avatarPivot = new THREE.Group();
  avatarPivot.rotation.y = bot.deskYaw;
  root.add(avatarPivot);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.2,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: bot.accentHex,
    emissive: bot.accentHex,
    emissiveIntensity: 0.25,
    roughness: 0.4,
    metalness: 0.3,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.25,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: bot.visorHex,
    emissive: bot.accentHex,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });
  const mouthMat = new THREE.MeshBasicMaterial({ color: bot.visorHex });

  // Torso (seated at desk)
  const torso = new THREE.Mesh(SHARED.torso, accentMat);
  torso.position.set(0, 0.78, 0);
  avatarPivot.add(torso);

  // Arms reaching forward toward desk
  const leftArm = new THREE.Mesh(SHARED.arm, bodyMat);
  leftArm.position.set(-0.24, 0.82, 0.16);
  leftArm.rotation.x = Math.PI * 0.36;
  const rightArm = new THREE.Mesh(SHARED.arm, bodyMat);
  rightArm.position.set(0.24, 0.82, 0.16);
  rightArm.rotation.x = Math.PI * 0.36;
  avatarPivot.add(leftArm, rightArm);

  // Head group
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.24, 0);
  avatarPivot.add(headGroup);

  const headMesh = new THREE.Mesh(SHARED.head, headMat);
  headGroup.add(headMesh);

  // Glowing eyes / visor
  const visor = new THREE.Mesh(SHARED.visor, visorMat);
  visor.position.set(0, 0.04, 0.145);
  headGroup.add(visor);

  // Articulated jaw & glowing mouth (hinged at back-bottom of head)
  const jawGroup = new THREE.Group();
  jawGroup.position.set(0, -0.11, 0.04);
  headGroup.add(jawGroup);

  const jawMesh = new THREE.Mesh(SHARED.jaw, headMat);
  jawMesh.position.set(0, -0.02, 0.06);
  jawGroup.add(jawMesh);

  const mouthGlow = new THREE.Mesh(SHARED.mouthGlow, mouthMat);
  mouthGlow.position.set(0, 0.005, 0.132);
  mouthGlow.scale.set(1, 0.25, 1);
  jawGroup.add(mouthGlow);

  // Animated desk monitor (fixed to desk orientation, not avatarPivot)
  const monCanvas = document.createElement('canvas');
  monCanvas.width = 256;
  monCanvas.height = 160;
  const monCtx = monCanvas.getContext('2d')!;
  const monTex = new THREE.CanvasTexture(monCanvas);
  monTex.colorSpace = THREE.SRGBColorSpace;

  const deskFx = Math.sin(bot.deskYaw);
  const deskFz = Math.cos(bot.deskYaw);
  const deskRx = Math.cos(bot.deskYaw);
  const deskRz = -Math.sin(bot.deskYaw);

  const monitor = new THREE.Mesh(
    SHARED.monitor,
    new THREE.MeshBasicMaterial({ map: monTex, side: THREE.DoubleSide }),
  );
  // Placed slightly to the side of the desk so it doesn't block the NPC's face
  monitor.position.set(deskFx * 0.62 - deskRx * 0.36, 1.01, deskFz * 0.62 - deskRz * 0.36);
  monitor.rotation.y = bot.deskYaw + 0.24;
  root.add(monitor);

  // Floating nameplate above head
  const nameplate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.27),
    new THREE.MeshBasicMaterial({ map: drawNameplate(bot), transparent: true, side: THREE.DoubleSide }),
  );
  nameplate.position.set(0, 1.72, 0);
  nameplate.rotation.y = bot.deskYaw;
  root.add(nameplate);

  // Floating speech bubble above nameplate (hidden until talking)
  const bubbleCanvas = document.createElement('canvas');
  bubbleCanvas.width = 640;
  bubbleCanvas.height = 240;
  const bubbleCtx = bubbleCanvas.getContext('2d')!;
  const bubbleTex = new THREE.CanvasTexture(bubbleCanvas);
  bubbleTex.colorSpace = THREE.SRGBColorSpace;

  const bubble = new THREE.Mesh(
    new THREE.PlaneGeometry(1.55, 0.58),
    new THREE.MeshBasicMaterial({ map: bubbleTex, transparent: true, side: THREE.DoubleSide }),
  );
  bubble.position.set(0, 2.24, 0);
  bubble.rotation.y = bot.deskYaw;
  bubble.visible = false;
  root.add(bubble);

  // Selection/hover floor ring
  const ringMat = new THREE.MeshBasicMaterial({
    color: bot.accentHex,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
  });
  const selectRing = new THREE.Mesh(SHARED.ring, ringMat);
  selectRing.rotation.x = -Math.PI / 2;
  selectRing.position.set(0, 0.024, 0);
  selectRing.visible = false;
  root.add(selectRing);

  // Invisible raycast hit target covering the NPC
  const hitTarget = new THREE.Mesh(
    SHARED.hitBox,
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitTarget.position.set(0, 0.85, 0);
  hitTarget.userData = { interactType: 'npc', botId: bot.id };
  root.add(hitTarget);

  let state: NpcState = 'working';
  let selected = false;
  let hovered = false;
  let currentYaw = bot.deskYaw;
  let targetYaw = bot.deskYaw;
  let jawOpenness = 0;
  let mouthWidth = 1;
  let speechText = '';
  let monAccum = 0;
  let monFrame = 0;

  function redrawMonitor() {
    monCtx.fillStyle = '#090e1a';
    monCtx.fillRect(0, 0, 256, 160);

    // Header bar
    monCtx.fillStyle = bot.accent;
    monCtx.fillRect(0, 0, 256, 28);
    monCtx.fillStyle = '#090e1a';
    monCtx.font = '800 15px system-ui, sans-serif';
    monCtx.textBaseline = 'middle';
    monCtx.fillText(bot.name.toUpperCase(), 10, 14);

    // State pill
    const badgeColor =
      state === 'talking' ? '#38bdf8' : state === 'listening' ? '#f43f5e' : '#22c55e';
    monCtx.fillStyle = badgeColor;
    monCtx.beginPath();
    monCtx.roundRect(164, 5, 84, 18, 9);
    monCtx.fill();
    monCtx.fillStyle = '#090e1a';
    monCtx.font = '800 11px system-ui, sans-serif';
    monCtx.textAlign = 'center';
    monCtx.fillText(state.toUpperCase(), 206, 14);
    monCtx.textAlign = 'left';

    // Ticker lines
    monCtx.font = '600 13px monospace';
    for (let i = 0; i < bot.monitorLines.length; i++) {
      const active = i === monFrame % bot.monitorLines.length;
      monCtx.fillStyle = active ? '#f8fafc' : '#64748b';
      monCtx.fillText((active ? '> ' : '  ') + bot.monitorLines[i], 10, 50 + i * 22);
    }

    // Activity bars
    for (let b = 0; b < 12; b++) {
      const h = 6 + ((Math.sin(monFrame * 0.7 + b * 0.9) + 1) * 0.5) * (state === 'talking' ? 22 : 12);
      monCtx.fillStyle = bot.accent;
      monCtx.fillRect(10 + b * 20, 152 - h, 14, h);
    }
    monTex.needsUpdate = true;
  }

  function redrawBubble(text: string) {
    bubbleCtx.clearRect(0, 0, 640, 240);
    bubbleCtx.fillStyle = 'rgba(15, 23, 42, 0.95)';
    bubbleCtx.beginPath();
    bubbleCtx.roundRect(12, 12, 616, 192, 26);
    bubbleCtx.fill();
    bubbleCtx.lineWidth = 6;
    bubbleCtx.strokeStyle = bot.accent;
    bubbleCtx.stroke();

    // Pointer triangle
    bubbleCtx.fillStyle = bot.accent;
    bubbleCtx.beginPath();
    bubbleCtx.moveTo(300, 204);
    bubbleCtx.lineTo(340, 204);
    bubbleCtx.lineTo(320, 232);
    bubbleCtx.closePath();
    bubbleCtx.fill();

    bubbleCtx.fillStyle = '#f8fafc';
    bubbleCtx.font = '600 28px system-ui, -apple-system, sans-serif';
    bubbleCtx.textBaseline = 'top';
    const lines = wrapLines(bubbleCtx, text, 560, 4);
    for (let i = 0; i < lines.length; i++) {
      bubbleCtx.fillText(lines[i], 38, 34 + i * 38);
    }
    bubbleTex.needsUpdate = true;
  }

  redrawMonitor();

  const handle: NpcHandle = {
    bot,
    root,
    hitTarget,
    get state() { return state; },
    get currentYaw() { return currentYaw; },
    get targetYaw() { return targetYaw; },
    get jawOpenness() { return jawOpenness; },
    get speechText() { return speechText; },

    setState(next: NpcState) {
      if (state === next) return;
      state = next;
      redrawMonitor();
    },

    setSelected(sel: boolean) {
      selected = sel;
      ringMat.opacity = selected ? 0.95 : hovered ? 0.45 : 0.0;
      selectRing.visible = selected || hovered;
    },

    setHover(h: boolean) {
      hovered = h;
      ringMat.opacity = selected ? 0.95 : hovered ? 0.45 : 0.0;
      selectRing.visible = selected || hovered;
    },

    facePoint(worldPos: THREE.Vector3) {
      const dx = worldPos.x - root.position.x;
      const dz = worldPos.z - root.position.z;
      targetYaw = Math.atan2(dx, dz);
    },

    resetFacing() {
      targetYaw = bot.deskYaw;
    },

    setJaw(open: number, width = 1.0) {
      jawOpenness = Math.max(0, Math.min(1, open));
      mouthWidth = Math.max(0.6, Math.min(1.3, width));
      jawGroup.rotation.x = jawOpenness * 0.42;
      mouthGlow.scale.set(mouthWidth, 0.22 + jawOpenness * 1.35, 1);
    },

    showSpeechBubble(text: string | null) {
      if (!text) {
        speechText = '';
        bubble.visible = false;
        return;
      }
      speechText = text;
      redrawBubble(text);
      bubble.visible = true;
    },

    update(dt: number, elapsed: number) {
      // Smooth turn toward targetYaw
      const diff = shortestAngleDiff(currentYaw, targetYaw);
      currentYaw += diff * Math.min(1, dt * 6.5);
      avatarPivot.rotation.y = currentYaw;
      nameplate.rotation.y = currentYaw;
      bubble.rotation.y = currentYaw;

      // Subtle breathing & typing idle motion
      const breathe = Math.sin(elapsed * 2.1 + phaseOffset) * 0.015;
      torso.position.y = 0.78 + breathe;
      headGroup.position.y = 1.24 + breathe * 1.2;

      if (state === 'working' || state === 'idle') {
        const typeL = Math.sin(elapsed * 7.5 + phaseOffset) * 0.06;
        const typeR = Math.sin(elapsed * 7.5 + phaseOffset + 1.8) * 0.06;
        leftArm.rotation.x = Math.PI * 0.36 + typeL;
        rightArm.rotation.x = Math.PI * 0.36 + typeR;
        headGroup.rotation.z = Math.sin(elapsed * 1.1 + phaseOffset) * 0.03;
      } else if (state === 'talking') {
        const gesture = Math.sin(elapsed * 5.2 + phaseOffset) * 0.12;
        leftArm.rotation.x = Math.PI * 0.32 + gesture;
        rightArm.rotation.x = Math.PI * 0.32 - gesture;
        headGroup.rotation.z = Math.sin(elapsed * 3.0 + phaseOffset) * 0.04;
      } else if (state === 'listening') {
        headGroup.rotation.z = 0.08;
      }

      // Selection ring pulse
      if (selected) {
        selectRing.scale.setScalar(1 + Math.sin(elapsed * 4) * 0.04);
      }

      // Throttle monitor canvas refresh to ~4 Hz for Quest 2 performance
      monAccum += dt;
      if (monAccum >= 0.25) {
        monAccum = 0;
        monFrame++;
        redrawMonitor();
      }
    },

    getPanelAnchor(outPos: THREE.Vector3) {
      // Place panel inward toward the center of the pod so it never clips off-screen
      const sideSign = root.position.x >= 0 ? -1 : 1;
      const rightX = Math.cos(currentYaw) * sideSign;
      const rightZ = -Math.sin(currentYaw) * sideSign;
      const fwdX = Math.sin(currentYaw);
      const fwdZ = Math.cos(currentYaw);
      outPos.set(
        root.position.x + rightX * 1.05 + fwdX * 0.72,
        1.44,
        root.position.z + rightZ * 1.05 + fwdZ * 0.72,
      );
      return outPos;
    },
  };

  return handle;
}
