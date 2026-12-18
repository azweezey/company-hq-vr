import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const targetUrl = process.argv[2] || 'https://azweezey.github.io/company-hq-vr/';
const saveScreenshots = process.argv.includes('--screenshots');
const proofDir = path.resolve(process.cwd(), 'proof');
if (saveScreenshots) fs.mkdirSync(proofDir, { recursive: true });

let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) {
    passed++;
    console.log(`  [PASS] ${name}${detail ? ' — ' + detail : ''}`);
  } else {
    failed++;
    console.error(`  [FAIL] ${name}${detail ? ' — ' + detail : ''}`);
  }
}

console.log(`Verifying ${targetUrl}...`);

// 1. Direct HTTP check (no login wall)
const res = await fetch(targetUrl, { redirect: 'follow' });
check('HTTP 200 with no login', res.status === 200 && !res.url.includes('login'), `status=${res.status}`);


function findCachedChromium() {
  const cacheDir = path.join(process.env.HOME || '/home/box', '.cache', 'ms-playwright');
  if (!fs.existsSync(cacheDir)) return undefined;
  const entries = fs.readdirSync(cacheDir).sort().reverse();
  for (const e of entries) {
    if (e.startsWith('chromium-')) {
      const p = path.join(cacheDir, e, 'chrome-linux64', 'chrome');
      if (fs.existsSync(p)) return p;
      const p2 = path.join(cacheDir, e, 'chrome-linux', 'chrome');
      if (fs.existsSync(p2)) return p2;
    }
  }
  return undefined;
}

const executablePath = findCachedChromium();
const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  headless: true,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--autoplay-policy=no-user-gesture-required',
  ],
});

try {
  // 2. Full interactive run WITH Quest-missing APIs stripped before polyfills run
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.addInitScript(() => {
    // Strip APIs known to be missing on older Meta Quest Browser builds
    try { delete CanvasRenderingContext2D.prototype.roundRect; } catch {}
    try { delete Path2D.prototype.roundRect; } catch {}
    try { delete Array.prototype.at; } catch {}
    try { delete String.prototype.at; } catch {}
    try { delete Array.prototype.findLast; } catch {}
    try { delete Object.hasOwn; } catch {}
    try { delete String.prototype.replaceAll; } catch {}
    try { delete window.structuredClone; } catch {}
  });

  const page = await context.newPage();
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });

  const nav = await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30000 });
  check('Browser navigation HTTP 200', nav && nav.status() === 200, `status=${nav?.status()}`);

  await page.waitForFunction(() => Boolean(window.__HQ__ && window.__HQ__.getState().drawCalls > 0), { timeout: 15000 });
  await page.waitForTimeout(400);

  const initialState = await page.evaluate(() => window.__HQ__.getState());
  check('Quest polyfills active & app booted', initialState.npcs.length === 6, `npcs=${initialState.npcs.length}`);
  check('Draw calls under 100 (HQ overview)', initialState.drawCalls < 100, `drawCalls=${initialState.drawCalls}, triangles=${initialState.triangles}`);

  if (saveScreenshots) {
    await page.screenshot({ path: path.join(proofDir, 'hq-overview.png') });
  }

  // 3. Enter each of the 3 company pods via real HUD buttons
  for (const podId of ['mesa-nights', 'deals-resale', 'atlas-ops']) {
    await page.click(`.pod-btn[data-pod="${podId}"]`);
    await page.waitForTimeout(350);
    const st = await page.evaluate(() => window.__HQ__.getState());
    check(`Enter pod: ${podId}`, st.activePod === podId, `activePod=${st.activePod}`);
  }

  if (saveScreenshots) {
    await page.screenshot({ path: path.join(proofDir, 'atlas-pod.png') });
  }

  // 4. Select an NPC in Atlas Ops pod (Quest Lab) and verify turn-to-face + 3D panel open
  const beforeNpc = await page.evaluate(() => window.__HQ__.getState().npcs.find((n) => n.id === 'quest-lab'));
  await page.evaluate(() => window.__HQ__.selectNpc('quest-lab'));
  await page.waitForTimeout(600);
  const afterSelect = await page.evaluate(() => window.__HQ__.getState());
  const selectedNpc = afterSelect.npcs.find((n) => n.id === 'quest-lab');
  const turnedToTarget = Math.abs(selectedNpc.currentYaw - selectedNpc.targetYaw) < 0.15;
  check('Selecting NPC opens 3D conversation panel', afterSelect.panelVisible && afterSelect.selectedBotId === 'quest-lab');
  check('Selected NPC turns to face player', turnedToTarget, `yaw=${selectedNpc.currentYaw.toFixed(2)}, target=${selectedNpc.targetYaw.toFixed(2)}, desk=${beforeNpc.deskYaw.toFixed(2)}`);

  // 5. Ask a question -> verify reply in speech bubble + jaw lip-sync animation + draw calls still < 100
  await page.evaluate(() => window.__HQ__.askQuick('status'));
  await page.waitForTimeout(550);
  const duringTalk = await page.evaluate(() => window.__HQ__.getState());
  const talkingNpc = duringTalk.npcs.find((n) => n.id === 'quest-lab');
  check('Reply displayed in 3D speech bubble', talkingNpc.speechText.length > 20, `len=${talkingNpc.speechText.length}`);
  check('Jaw / mouth lip-sync animated', duringTalk.peakJawSeen > 0.35, `peakJaw=${duringTalk.peakJawSeen.toFixed(2)}`);
  check('Draw calls under 100 while talking with panel+bubble', duringTalk.drawCalls < 100, `drawCalls=${duringTalk.drawCalls}`);

  if (saveScreenshots) {
    await page.screenshot({ path: path.join(proofDir, 'npc-talking.png') });
  }

  // Verify voice fallback path works cleanly without throwing
  await page.evaluate(() => window.__HQ__.triggerVoiceInput());
  await page.waitForTimeout(200);

  // Wait for speech to settle cleanly
  await page.waitForTimeout(300);
  check('Zero console or page errors (with Quest APIs stripped)', errors.length === 0, errors.join(' | '));
  await context.close();

  // 6. Verify WebXR Enter VR request path includes local-floor and hand-tracking
  const xrContext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await xrContext.addInitScript(() => {
    window.__XR_REQUESTS__ = [];
    Object.defineProperty(navigator, 'xr', {
      configurable: true,
      value: {
        isSessionSupported: async (mode) => mode === 'immersive-vr',
        requestSession: async (mode, init) => {
          window.__XR_REQUESTS__.push({ mode, init });
          throw new Error('mock-xr-captured');
        },
      },
    });
  });
  const xrPage = await xrContext.newPage();
  await xrPage.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30000 });
  await xrPage.waitForFunction(() => Boolean(window.__HQ__), { timeout: 15000 });
  await xrPage.click('#btn-vr');
  await xrPage.waitForTimeout(200);
  const xrReqs = await xrPage.evaluate(() => window.__XR_REQUESTS__);
  const req0 = xrReqs[0];
  const hasFeatures = Boolean(
    req0 &&
    req0.mode === 'immersive-vr' &&
    Array.isArray(req0.init?.optionalFeatures) &&
    req0.init.optionalFeatures.includes('local-floor') &&
    req0.init.optionalFeatures.includes('hand-tracking')
  );
  check('WebXR Enter VR requests immersive-vr with local-floor & hand-tracking', hasFeatures, JSON.stringify(req0));
  await xrContext.close();
} finally {
  await browser.close();
}

console.log(`
Summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
