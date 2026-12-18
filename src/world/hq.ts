import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BOTS, PODS, type PodDef, type PodId } from '../data/bots';

export interface TeleportPadHandle {
  pod: PodDef;
  mesh: THREE.Mesh;
  ring: THREE.Mesh;
  setHover: (hover: boolean) => void;
}

export interface HqWorld {
  group: THREE.Group;
  teleportPads: TeleportPadHandle[];
  update: (t: number) => void;
}

function pushGeo(list: THREE.BufferGeometry[], geo: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (ry !== 0) g.rotateY(ry);
  g.translate(x, y, z);
  list.push(g);
}

function makeFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 7);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBannerTexture(title: string, subtitle: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(8, 8, 752, 176, 22);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = accent;
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.fillRect(36, 44, 10, 104);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 54px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 66, 76);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 30px system-ui, -apple-system, sans-serif';
  ctx.fillText(subtitle, 66, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePadTexture(label: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  ctx.beginPath();
  ctx.arc(128, 128, 112, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = accent;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(128, 128, 84, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 28px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const words = label.split(' ');
  if (words.length <= 2) {
    ctx.fillText(label.toUpperCase(), 128, 118);
  } else {
    ctx.fillText(words.slice(0, 2).join(' ').toUpperCase(), 128, 106);
    ctx.fillText(words.slice(2).join(' ').toUpperCase(), 128, 138);
  }
  ctx.fillStyle = accent;
  ctx.font = '700 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('TELEPORT', 128, 174);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildHqWorld(): HqWorld {
  const group = new THREE.Group();
  group.name = 'hq-world';

  // 1. Floor (1 draw call)
  const floorMat = new THREE.MeshStandardMaterial({
    map: makeFloorTexture(),
    roughness: 0.85,
    metalness: 0.12,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(22, 18), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -2);
  group.add(floor);

  // 2. Merged architectural shell (walls + pillars + ceiling ribs = 1 draw call)
  const wallGeos: THREE.BufferGeometry[] = [];
  pushGeo(wallGeos, new THREE.BoxGeometry(22, 4.6, 0.25), 0, 2.3, -11); // north wall
  pushGeo(wallGeos, new THREE.BoxGeometry(22, 4.6, 0.25), 0, 2.3, 7);   // south wall
  pushGeo(wallGeos, new THREE.BoxGeometry(0.25, 4.6, 18), -11, 2.3, -2); // west wall
  pushGeo(wallGeos, new THREE.BoxGeometry(0.25, 4.6, 18), 11, 2.3, -2);  // east wall
  // Pillars
  for (const [px, pz] of [[-10.5, -10.5], [10.5, -10.5], [-10.5, 6.5], [10.5, 6.5], [-4.2, -10.6], [4.2, -10.6]]) {
    pushGeo(wallGeos, new THREE.BoxGeometry(0.55, 4.6, 0.55), px, 2.3, pz);
  }
  // Ceiling beams
  for (let z = -9; z <= 5; z += 3.5) {
    pushGeo(wallGeos, new THREE.BoxGeometry(22, 0.22, 0.28), 0, 4.5, z);
  }
  const mergedWalls = mergeGeometries(wallGeos, false);
  const wallMesh = new THREE.Mesh(
    mergedWalls,
    new THREE.MeshStandardMaterial({ color: 0x162033, roughness: 0.9, metalness: 0.1 }),
  );
  group.add(wallMesh);
  wallGeos.forEach((g) => g.dispose());

  // 3. Merged desks & chairs for all 6 NPCs (2 draw calls total: tops + frames)
  const deskTopGeos: THREE.BufferGeometry[] = [];
  const deskFrameGeos: THREE.BufferGeometry[] = [];
  for (const bot of BOTS) {
    const [dx, dz] = bot.deskPos;
    const yaw = bot.deskYaw;
    // Desk sits slightly in front of the NPC along their forward vector
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const deskX = dx + fx * 0.58;
    const deskZ = dz + fz * 0.58;
    // Tabletop
    pushGeo(deskTopGeos, new THREE.BoxGeometry(1.55, 0.07, 0.72), deskX, 0.76, deskZ, yaw);
    // Two side legs
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    pushGeo(deskFrameGeos, new THREE.BoxGeometry(0.08, 0.74, 0.64), deskX - rx * 0.68, 0.37, deskZ - rz * 0.68, yaw);
    pushGeo(deskFrameGeos, new THREE.BoxGeometry(0.08, 0.74, 0.64), deskX + rx * 0.68, 0.37, deskZ + rz * 0.68, yaw);
    // Modesty panel
    pushGeo(deskFrameGeos, new THREE.BoxGeometry(1.36, 0.42, 0.04), deskX + fx * 0.28, 0.52, deskZ + fz * 0.28, yaw);
    // Chair behind NPC
    const chairX = dx - fx * 0.12;
    const chairZ = dz - fz * 0.12;
    pushGeo(deskFrameGeos, new THREE.BoxGeometry(0.54, 0.07, 0.52), chairX, 0.46, chairZ, yaw);
    pushGeo(deskFrameGeos, new THREE.BoxGeometry(0.52, 0.58, 0.08), chairX - fx * 0.24, 0.78, chairZ - fz * 0.24, yaw);
    pushGeo(deskFrameGeos, new THREE.CylinderGeometry(0.05, 0.05, 0.45, 8), chairX, 0.23, chairZ, 0);
    pushGeo(deskFrameGeos, new THREE.CylinderGeometry(0.28, 0.28, 0.04, 12), chairX, 0.02, chairZ, 0);
  }
  const deskTopMesh = new THREE.Mesh(
    mergeGeometries(deskTopGeos, false),
    new THREE.MeshStandardMaterial({ color: 0x263248, roughness: 0.55, metalness: 0.25 }),
  );
  const deskFrameMesh = new THREE.Mesh(
    mergeGeometries(deskFrameGeos, false),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65, metalness: 0.5 }),
  );
  group.add(deskTopMesh, deskFrameMesh);
  deskTopGeos.forEach((g) => g.dispose());
  deskFrameGeos.forEach((g) => g.dispose());

  // 4. Company Pod floor carpets & overhead banners (2 draw calls per pod = 6 draw calls)
  const podZoneSpecs: { id: Exclude<PodId, 'lobby'>; bannerPos: [number, number, number]; bannerYaw: number }[] = [
    { id: 'mesa-nights', bannerPos: [-6.4, 3.15, -5.6], bannerYaw: 0.52 },
    { id: 'atlas-ops', bannerPos: [0, 2.75, -8.5], bannerYaw: 0 },
    { id: 'deals-resale', bannerPos: [6.4, 3.15, -5.6], bannerYaw: -0.52 },
  ];

  for (const spec of podZoneSpecs) {
    const pod = PODS.find((p) => p.id === spec.id)!;
    const [cx, cz] = pod.zoneCenter!;

    // Glowing floor pod ring
    const podMat = new THREE.MeshStandardMaterial({
      color: pod.accentHex,
      emissive: pod.accentHex,
      emissiveIntensity: 0.45,
      roughness: 0.4,
      metalness: 0.2,
    });
    const podRing = new THREE.Mesh(new THREE.RingGeometry(2.65, 2.82, 36), podMat);
    podRing.rotation.x = -Math.PI / 2;
    podRing.position.set(cx, 0.012, cz);
    group.add(podRing);

    // Overhead company banner
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 0.85),
      new THREE.MeshBasicMaterial({
        map: makeBannerTexture(pod.name, pod.subtitle, pod.color),
        side: THREE.DoubleSide,
      }),
    );
    banner.position.set(...spec.bannerPos);
    banner.rotation.y = spec.bannerYaw;
    group.add(banner);
  }

  // Central HQ Welcome sign on north wall high above
  const hqSign = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 1.05),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture('COMPANY HQ · VR', 'Walk up or click any bot to talk', '#38bdf8'),
    }),
  );
  hqSign.position.set(0, 4.05, -10.75);
  group.add(hqSign);

  // 5. Interactive Teleport Pads (4 pads, 1 disc + 1 ring = 8 draw calls)
  const teleportPads: TeleportPadHandle[] = [];
  const padDiscGeo = new THREE.CircleGeometry(0.68, 28);
  const padRingGeo = new THREE.RingGeometry(0.7, 0.8, 28);

  for (const pod of PODS) {
    const [px, pz] = pod.padPos;
    const discMat = new THREE.MeshBasicMaterial({
      map: makePadTexture(pod.name, pod.color),
      transparent: true,
    });
    const disc = new THREE.Mesh(padDiscGeo, discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(px, 0.018, pz);
    disc.userData = { interactType: 'teleport', podId: pod.id };
    group.add(disc);

    const ringMat = new THREE.MeshBasicMaterial({
      color: pod.accentHex,
      transparent: true,
      opacity: 0.7,
    });
    const ring = new THREE.Mesh(padRingGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(px, 0.02, pz);
    group.add(ring);

    teleportPads.push({
      pod,
      mesh: disc,
      ring,
      setHover: (hover: boolean) => {
        ringMat.opacity = hover ? 1.0 : 0.65;
        ring.scale.setScalar(hover ? 1.08 : 1.0);
      },
    });
  }

  return {
    group,
    teleportPads,
    update(t: number) {
      for (let i = 0; i < teleportPads.length; i++) {
        const p = teleportPads[i];
        const pulse = 1 + Math.sin(t * 2.4 + i * 1.1) * 0.025;
        p.ring.scale.setScalar(pulse);
      }
    },
  };
}
