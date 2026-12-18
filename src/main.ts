import * as THREE from 'three';
import './style.css';
import { BOTS, PODS, getRelayUrl, queryBotReply, type PodId, type TopicKey } from './data/bots';
import { buildHqWorld } from './world/hq';
import { createNpc, type NpcHandle } from './npc/character';
import { createConversationPanel3D, type PanelAction } from './ui/panel3d';
import { createPlayerRig, XR_SESSION_INIT } from './xr/rig';
import {
  isVoiceInputSupported,
  speakBotReply,
  startVoiceInput,
  stopSpeaking,
  type ActiveSpeech,
} from './npc/voice';

const appEl = document.getElementById('app')!;
const toastEl = document.getElementById('toast')!;
const relayBadgeEl = document.getElementById('relay-badge')!;
const vrBtn = document.getElementById('btn-vr') as HTMLButtonElement;
const turnLBtn = document.getElementById('btn-turn-l') as HTMLButtonElement;
const turnRBtn = document.getElementById('btn-turn-r') as HTMLButtonElement;
const podBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.pod-btn'));

const relayUrl = getRelayUrl();
if (relayUrl) {
  relayBadgeEl.textContent = 'LIVE RELAY';
  relayBadgeEl.classList.add('relay-on');
}

let toastTimer: number | undefined;
function showToast(msg: string) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 2800);
}

// Renderer (Quest 2 friendly: no heavy shadows, clamped pixel ratio)
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.xr.enabled = true;
appEl.appendChild(renderer.domElement);

// Scene & lighting
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b101b);
scene.fog = new THREE.Fog(0x0b101b, 14, 30);

const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.35);
scene.add(hemi);
const dir = new THREE.DirectionalLight(0xffffff, 0.85);
dir.position.set(4, 9, 5);
scene.add(dir);

// World, NPCs, and 3D Conversation Panel
const world = buildHqWorld();
scene.add(world.group);

const npcs = new Map<string, NpcHandle>();
BOTS.forEach((bot, idx) => {
  const npc = createNpc(bot, idx * 1.15);
  npcs.set(bot.id, npc);
  scene.add(npc.root);
});

const panel3d = createConversationPanel3D();
scene.add(panel3d.mesh);

// State
let activePod: PodId = 'lobby';
let selectedNpc: NpcHandle | null = null;
let activeSpeech: ActiveSpeech | null = null;
let peakJawSeen = 0;

const raycaster = new THREE.Raycaster();
const playerWorldPos = new THREE.Vector3();
const panelAnchor = new THREE.Vector3();

function getInteractables(): THREE.Object3D[] {
  const list: THREE.Object3D[] = [];
  if (panel3d.visible) list.push(panel3d.mesh);
  for (const npc of npcs.values()) list.push(npc.hitTarget);
  for (const pad of world.teleportPads) list.push(pad.mesh);
  return list;
}

function selectNpc(botId: string) {
  const npc = npcs.get(botId);
  if (!npc) return;

  if (selectedNpc && selectedNpc !== npc) {
    selectedNpc.setSelected(false);
    selectedNpc.resetFacing();
    selectedNpc.showSpeechBubble(null);
    selectedNpc.setState('working');
  }

  stopSpeaking();
  activeSpeech = null;

  selectedNpc = npc;
  npc.setSelected(true);
  npc.setState('idle');
  rig.getWorldPosition(playerWorldPos);
  npc.facePoint(playerWorldPos);

  panel3d.openFor(npc.bot, Boolean(relayUrl), npc.bot.greeting);
  npc.getPanelAnchor(panelAnchor);
  panel3d.positionBeside(panelAnchor, playerWorldPos);
  npc.showSpeechBubble(npc.bot.greeting);
  showToast(`Talking to ${npc.bot.name} (${npc.bot.company})`);
}

function closeConversation() {
  stopSpeaking();
  activeSpeech = null;
  if (selectedNpc) {
    selectedNpc.setSelected(false);
    selectedNpc.resetFacing();
    selectedNpc.showSpeechBubble(null);
    selectedNpc.setJaw(0, 1);
    selectedNpc.setState('working');
    selectedNpc = null;
  }
  panel3d.close();
}

async function askSelectedNpc(question: string, explicitTopic?: TopicKey) {
  if (!selectedNpc) return;
  const npc = selectedNpc;
  npc.setState('listening');
  panel3d.setTranscript(question, 'Thinking…', relayUrl ? 'Contacting relay…' : 'Generating reply…');

  const { reply, source } = await queryBotReply(npc.bot, question, explicitTopic);
  if (selectedNpc !== npc) return;

  npc.setState('talking');
  npc.showSpeechBubble(reply);
  panel3d.setTranscript(
    question,
    reply,
    source === 'relay' ? 'Reply via live relay' : 'Local public-safe mode',
  );

  activeSpeech = speakBotReply(npc.bot, reply, () => {
    if (selectedNpc === npc) {
      npc.setState('idle');
      npc.setJaw(0, 1);
    }
  });
}

function triggerVoiceInput() {
  if (!selectedNpc) return;
  const npc = selectedNpc;
  if (!isVoiceInputSupported()) {
    const msg = 'voice input not supported in this browser — use quick prompts';
    panel3d.setVoiceStatus(msg, false);
    showToast(msg);
    return;
  }
  npc.setState('listening');
  startVoiceInput({
    onListening: () => {
      panel3d.setVoiceStatus('Listening… speak your question', true);
    },
    onTranscript: (phrase) => {
      void askSelectedNpc(phrase);
    },
    onUnsupported: (msg) => {
      npc.setState('idle');
      panel3d.setVoiceStatus(msg, false);
      showToast(msg);
    },
    onError: (msg) => {
      npc.setState('idle');
      panel3d.setVoiceStatus(msg, false);
      showToast(msg);
    },
    onEnd: () => {
      if (npc.state === 'listening') {
        npc.setState('idle');
        panel3d.setVoiceStatus('Tap Push-to-Talk or pick a quick prompt', false);
      }
    },
  });
}

function handlePanelAction(action: PanelAction) {
  if (action.type === 'close') {
    closeConversation();
  } else if (action.type === 'voice') {
    triggerVoiceInput();
  } else if (action.type === 'prompt') {
    void askSelectedNpc(action.question, action.key);
  }
}

function goToPod(podId: PodId) {
  const pod = PODS.find((p) => p.id === podId);
  if (!pod) return;
  activePod = podId;
  rig.teleportTo(pod.padPos[0], pod.padPos[1], pod.padYaw);
  for (const btn of podBtns) {
    btn.classList.toggle('active', btn.dataset.pod === podId);
  }
  showToast(`Moved to ${pod.name}`);

  // Have NPCs in this pod turn politely toward the player on arrival
  rig.getWorldPosition(playerWorldPos);
  for (const npc of npcs.values()) {
    if (npc.bot.podId === podId) {
      npc.facePoint(playerWorldPos);
    } else if (npc !== selectedNpc) {
      npc.resetFacing();
    }
  }
}

function handleSelectRay(origin: THREE.Vector3, dirVec: THREE.Vector3) {
  raycaster.set(origin, dirVec);
  const hits = raycaster.intersectObjects(getInteractables(), false);
  if (hits.length === 0) return;

  const hit = hits[0];
  const meta = hit.object.userData as { interactType?: string; botId?: string; podId?: PodId };
  if (meta.interactType === 'panel' && hit.uv) {
    const act = panel3d.hitTestUv(hit.uv);
    if (act) handlePanelAction(act);
  } else if (meta.interactType === 'npc' && meta.botId) {
    selectNpc(meta.botId);
  } else if (meta.interactType === 'teleport' && meta.podId) {
    goToPod(meta.podId);
  }
}

function handleHoverRay(origin: THREE.Vector3, dirVec: THREE.Vector3) {
  raycaster.set(origin, dirVec);
  const hits = raycaster.intersectObjects(getInteractables(), false);

  let hoveredBotId: string | null = null;
  let hoveredPodId: PodId | null = null;
  let panelUv: THREE.Vector2 | null = null;

  if (hits.length > 0) {
    const hit = hits[0];
    const meta = hit.object.userData as { interactType?: string; botId?: string; podId?: PodId };
    if (meta.interactType === 'panel' && hit.uv) {
      panelUv = hit.uv;
    } else if (meta.interactType === 'npc' && meta.botId) {
      hoveredBotId = meta.botId;
    } else if (meta.interactType === 'teleport' && meta.podId) {
      hoveredPodId = meta.podId;
    }
  }

  panel3d.setHoverUv(panelUv);
  for (const npc of npcs.values()) npc.setHover(npc.bot.id === hoveredBotId);
  for (const pad of world.teleportPads) pad.setHover(pad.pod.id === hoveredPodId);
}

function handleHandPoke(tipWorldPos: THREE.Vector3) {
  if (!panel3d.visible) return;
  const local = panel3d.mesh.worldToLocal(tipWorldPos.clone());
  if (Math.abs(local.z) < 0.08 && Math.abs(local.x) < 0.68 && Math.abs(local.y) < 0.51) {
    const uv = new THREE.Vector2(local.x / 1.36 + 0.5, local.y / 1.02 + 0.5);
    const act = panel3d.hitTestUv(uv);
    if (act) handlePanelAction(act);
  }
}

const rig = createPlayerRig(renderer, scene, {
  onSelectRay: handleSelectRay,
  onHoverRay: handleHoverRay,
  onHandPoke: handleHandPoke,
});

// HUD button wiring
for (const btn of podBtns) {
  btn.addEventListener('click', () => {
    const podId = btn.dataset.pod as PodId | undefined;
    if (podId) goToPod(podId);
  });
}
turnLBtn.addEventListener('click', () => rig.snapTurn(Math.PI / 6));
turnRBtn.addEventListener('click', () => rig.snapTurn(-Math.PI / 6));

async function updateVrButton() {
  const xr = (navigator as unknown as { xr?: XRSystem }).xr;
  if (!xr) {
    vrBtn.textContent = 'VR (Quest Browser)';
    return;
  }
  const ok = await xr.isSessionSupported('immersive-vr').catch(() => false);
  vrBtn.textContent = ok ? 'Enter VR' : 'VR Ready (Quest)';
}
void updateVrButton();

vrBtn.addEventListener('click', async () => {
  try {
    const entered = await rig.enterVR();
    if (!entered) {
      showToast('Open this URL in Meta Quest Browser to enter VR');
    }
  } catch (err) {
    showToast(`VR start failed: ${err instanceof Error ? err.message : String(err)}`);
  }
});

window.addEventListener('resize', () => {
  rig.camera.aspect = window.innerWidth / window.innerHeight;
  rig.camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Animation loop
let lastTime = performance.now();
renderer.setAnimationLoop((nowMs) => {
  const dt = Math.min(0.05, (nowMs - lastTime) / 1000);
  lastTime = nowMs;
  const elapsed = nowMs / 1000;

  rig.update(dt);
  world.update(elapsed);

  // Update active speech lip-sync viseme jaw
  if (activeSpeech && !activeSpeech.done) {
    const sample = activeSpeech.sample(nowMs);
    const speaker = npcs.get(activeSpeech.botId);
    if (speaker) {
      speaker.setJaw(sample.open, sample.width);
      if (sample.open > peakJawSeen) peakJawSeen = sample.open;
      if (sample.done) {
        speaker.setState('idle');
        activeSpeech = null;
      }
    }
  }

  // Keep selected NPC & panel oriented toward player
  if (selectedNpc) {
    rig.getWorldPosition(playerWorldPos);
    selectedNpc.facePoint(playerWorldPos);
    selectedNpc.getPanelAnchor(panelAnchor);
    panel3d.positionBeside(panelAnchor, playerWorldPos);
  }

  for (const npc of npcs.values()) {
    npc.update(dt, elapsed);
  }

  renderer.render(scene, rig.camera);
});

// Clean inspection / test hook for automated verification
(window as unknown as Record<string, unknown>).__HQ__ = {
  getState: () => ({
    activePod,
    selectedBotId: selectedNpc?.bot.id ?? null,
    panelVisible: panel3d.visible,
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    peakJawSeen,
    relayActive: Boolean(relayUrl),
    xrSessionInit: XR_SESSION_INIT,
    npcs: Array.from(npcs.values()).map((n) => ({
      id: n.bot.id,
      name: n.bot.name,
      podId: n.bot.podId,
      state: n.state,
      deskYaw: n.bot.deskYaw,
      currentYaw: n.currentYaw,
      targetYaw: n.targetYaw,
      jawOpenness: n.jawOpenness,
      speechText: n.speechText,
    })),
  }),
  goToPod,
  selectNpc,
  askQuick: (topic: TopicKey) => {
    const q = topic === 'status' ? 'What is your current status?'
      : topic === 'next' ? 'What are you working on next?'
      : topic === 'blockers' ? 'Do you have any blockers?'
      : 'What do you do here?';
    return askSelectedNpc(q, topic);
  },
  triggerVoiceInput,
  closeConversation,
  requestVrNow: () => rig.enterVR(),
};
