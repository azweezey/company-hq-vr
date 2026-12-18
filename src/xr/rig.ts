import * as THREE from 'three';

export interface RigCallbacks {
  onSelectRay: (origin: THREE.Vector3, dir: THREE.Vector3) => void;
  onHoverRay: (origin: THREE.Vector3, dir: THREE.Vector3) => void;
  onHandPoke?: (tipWorldPos: THREE.Vector3) => void;
}

export interface PlayerRig {
  rig: THREE.Group;
  camera: THREE.PerspectiveCamera;
  yaw: number;
  pitch: number;
  teleportTo: (x: number, z: number, yawRad?: number) => void;
  snapTurn: (deltaRad: number) => void;
  getWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  enterVR: () => Promise<boolean>;
  update: (dt: number) => void;
}

export const XR_SESSION_INIT: XRSessionInit = {
  optionalFeatures: ['local-floor', 'bounded-floor', 'layers', 'hand-tracking'],
};

export function createPlayerRig(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  callbacks: RigCallbacks,
): PlayerRig {
  const rig = new THREE.Group();
  rig.name = 'player-rig';
  rig.position.set(0, 0, 3.6);
  scene.add(rig);

  const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.08, 60);
  camera.position.set(0, 1.6, 0);
  rig.add(camera);

  let yaw = 0;
  let pitch = -0.05;
  camera.rotation.order = 'YXZ';
  camera.rotation.x = pitch;

  // VR Controllers (2 rays, only 2 draw calls when in XR)
  const controllers: THREE.XRTargetRaySpace[] = [];
  const rayMat = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
  const rayGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, -5),
  ]);

  const tmpOrigin = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpMat = new THREE.Matrix4();

  function controllerRay(ctrl: THREE.Object3D): { origin: THREE.Vector3; dir: THREE.Vector3 } {
    tmpMat.identity().extractRotation(ctrl.matrixWorld);
    tmpOrigin.setFromMatrixPosition(ctrl.matrixWorld);
    tmpDir.set(0, 0, -1).applyMatrix4(tmpMat).normalize();
    return { origin: tmpOrigin, dir: tmpDir };
  }

  for (let i = 0; i < 2; i++) {
    const ctrl = renderer.xr.getController(i);
    const line = new THREE.Line(rayGeo, rayMat);
    line.visible = false;
    ctrl.add(line);
    ctrl.addEventListener('connected', () => { line.visible = true; });
    ctrl.addEventListener('disconnected', () => { line.visible = false; });
    ctrl.addEventListener('selectstart', () => {
      const r = controllerRay(ctrl);
      callbacks.onSelectRay(r.origin.clone(), r.dir.clone());
    });
    rig.add(ctrl);
    controllers.push(ctrl);
  }

  // Hand tracking support (pinch select + index finger tip poke)
  const hands: THREE.XRHandSpace[] = [];
  let pokeCooldown = 0;
  const pokeTipPos = new THREE.Vector3();

  for (let i = 0; i < 2; i++) {
    const hand = renderer.xr.getHand(i);
    hand.addEventListener('pinchstart', () => {
      const r = controllerRay(controllers[i]);
      callbacks.onSelectRay(r.origin.clone(), r.dir.clone());
    });
    rig.add(hand);
    hands.push(hand);
  }

  // Desktop controls: WASD/Arrows move, Q/E snap-turn, mouse drag look, click to select
  const keys = new Set<string>();
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys.add(k);
    if (k === 'q') snapTurn(Math.PI / 6);
    if (k === 'e') snapTurn(-Math.PI / 6);
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.key.toLowerCase());
  });

  let dragging = false;
  let moved = false;
  let lastX = 0;
  let lastY = 0;
  const dom = renderer.domElement;
  const mouseRay = new THREE.Raycaster();
  const mouseNdc = new THREE.Vector2();

  function setNdcFromEvent(ev: PointerEvent) {
    const rect = dom.getBoundingClientRect();
    mouseNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    mouseNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  }

  dom.addEventListener('pointerdown', (ev) => {
    dragging = true;
    moved = false;
    lastX = ev.clientX;
    lastY = ev.clientY;
  });

  window.addEventListener('pointermove', (ev) => {
    if (dragging) {
      const dx = ev.clientX - lastX;
      const dy = ev.clientY - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
      lastX = ev.clientX;
      lastY = ev.clientY;
      yaw -= dx * 0.0045;
      pitch = Math.max(-0.85, Math.min(0.85, pitch - dy * 0.004));
      rig.rotation.y = yaw;
      camera.rotation.x = pitch;
    } else if (!renderer.xr.isPresenting) {
      setNdcFromEvent(ev);
      mouseRay.setFromCamera(mouseNdc, camera);
      callbacks.onHoverRay(mouseRay.ray.origin, mouseRay.ray.direction);
    }
  });

  window.addEventListener('pointerup', (ev) => {
    if (!dragging) return;
    dragging = false;
    if (!moved && !renderer.xr.isPresenting && ev.target === dom) {
      setNdcFromEvent(ev);
      mouseRay.setFromCamera(mouseNdc, camera);
      callbacks.onSelectRay(mouseRay.ray.origin.clone(), mouseRay.ray.direction.clone());
    }
  });

  // Snap-turn cooldown for VR thumbstick
  let snapCooldown = 0;

  function teleportTo(x: number, z: number, yawRad?: number) {
    rig.position.set(
      Math.max(-9.8, Math.min(9.8, x)),
      0,
      Math.max(-9.8, Math.min(5.8, z)),
    );
    if (yawRad !== undefined) {
      yaw = yawRad;
      rig.rotation.y = yaw;
    }
  }

  function snapTurn(deltaRad: number) {
    yaw += deltaRad;
    rig.rotation.y = yaw;
  }

  async function enterVR(): Promise<boolean> {
    const xr = (navigator as unknown as { xr?: XRSystem }).xr;
    if (!xr) return false;
    const supported = await xr.isSessionSupported('immersive-vr').catch(() => false);
    if (!supported) return false;
    const session = await xr.requestSession('immersive-vr', XR_SESSION_INIT);
    await renderer.xr.setSession(session);
    return true;
  }

  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();

  return {
    rig,
    camera,
    get yaw() { return yaw; },
    get pitch() { return pitch; },
    teleportTo,
    snapTurn,
    getWorldPosition(out: THREE.Vector3) {
      return camera.getWorldPosition(out);
    },
    enterVR,
    update(dt: number) {
      // Desktop WASD / Arrow movement
      if (!renderer.xr.isPresenting) {
        let moveZ = 0;
        let moveX = 0;
        if (keys.has('w') || keys.has('arrowup')) moveZ -= 1;
        if (keys.has('s') || keys.has('arrowdown')) moveZ += 1;
        if (keys.has('a') || keys.has('arrowleft')) moveX -= 1;
        if (keys.has('d') || keys.has('arrowright')) moveX += 1;
        if (moveZ !== 0 || moveX !== 0) {
          const speed = 3.2 * dt;
          fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
          right.set(Math.cos(yaw), 0, -Math.sin(yaw));
          rig.position.x = Math.max(-9.8, Math.min(9.8, rig.position.x + (fwd.x * moveZ + right.x * moveX) * speed));
          rig.position.z = Math.max(-9.8, Math.min(5.8, rig.position.z + (fwd.z * moveZ + right.z * moveX) * speed));
        }
      } else {
        // VR thumbstick snap-turn + gentle forward glide + hover ray + hand index poke
        snapCooldown = Math.max(0, snapCooldown - dt);
        pokeCooldown = Math.max(0, pokeCooldown - dt);
        const session = renderer.xr.getSession();
        if (session) {
          for (const src of session.inputSources) {
            const gp = src.gamepad;
            if (gp && gp.axes.length >= 4) {
              const ax = gp.axes[2];
              if (Math.abs(ax) > 0.65 && snapCooldown <= 0) {
                snapTurn(ax > 0 ? -Math.PI / 6 : Math.PI / 6);
                snapCooldown = 0.35;
              }
            }
          }
        }
        // Hover from primary controller
        if (controllers[0]) {
          const r = controllerRay(controllers[0]);
          callbacks.onHoverRay(r.origin, r.dir);
        }
        // Index fingertip poke check
        if (callbacks.onHandPoke && pokeCooldown <= 0) {
          for (const hand of hands) {
            const tip = (hand as unknown as { joints?: Record<string, THREE.Object3D> }).joints?.['index-finger-tip'];
            if (tip && tip.visible) {
              tip.getWorldPosition(pokeTipPos);
              callbacks.onHandPoke(pokeTipPos);
              pokeCooldown = 0.25;
            }
          }
        }
      }
    },
  };
}
