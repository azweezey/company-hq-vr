# Company HQ · Talking Bot NPCs (VR)

A lightweight standalone WebXR + Three.js virtual company HQ built for Meta Quest 2. Walk or teleport between three color-coded company pods and talk to six stylized bot NPCs right in the Meta Quest Browser — no install, no developer account, and no backend required.

- **Live URL:** https://azweezey.github.io/company-hq-vr/

## Company Pods & Bot NPCs

- **Mesa Nights** (amber/gold)
  - **Label Desk** — Music Marketing
  - **Studio Scout** — Music Production Tools
- **Atlas Ops & FixFinder** (cyan/blue)
  - **Atlas Ops** — Agent Ops & Platforms
  - **Quest Lab** — VR & XR Builds
- **Deals & Resale** (emerald/green)
  - **Penny Scout** — Clearance Drops
  - **Estate Hunter** — Estate Finds

## Controls

- **Meta Quest 2 (VR):**
  - Open the live URL in Meta Quest Browser and tap **Enter VR** (`immersive-vr` with `local-floor`, `bounded-floor`, `layers`, and `hand-tracking`).
  - Point with a controller ray and pull the trigger (or pinch / index-poke with hand tracking) on any **NPC** to turn them toward you and open their 3D conversation panel.
  - Tap any of the **4 Quick-Ask buttons** (`Status?`, `What's next?`, `Blockers?`, `About you`) or **Push-to-Talk (Voice)** to talk.
  - Point and trigger on floor **Teleport Pads** to jump between HQ Lobby and the 3 pods.
  - Flick the thumbstick left/right for 30° **snap-turn**.
- **Desktop (testing):**
  - Click any NPC, 3D panel button, or teleport pad; drag mouse to look; `WASD` / arrow keys to move; `Q` / `E` or HUD buttons to snap-turn.

## Optional Live Relay Hook (v2-ready)

By default, Company HQ runs in **LOCAL MODE** with public-safe status responses and zero secrets. To test a live backend in v2, pass `?relay=https://your-relay-endpoint` in the URL. The app will POST `{ botId, botName, company, message }` and speak the returned `{ reply }`, falling back cleanly to local mode if the relay is unreachable.

## Open-Source Patterns Borrowed & Attributed

All borrowed patterns are cleanly reimplemented from MIT-licensed projects (zero GPL code):

- **[vitormenoli/agent-office-3d](https://github.com/vitormenoli/agent-office-3d)** (MIT) — Agent state machine (`idle`, `working`, `listening`, `talking`), per-desk live status monitors, and dual local/live data source pattern.
- **[JuniorXcoder/hermes-virtual-office](https://github.com/JuniorXcoder/hermes-virtual-office)** (MIT) — Color-coded company division pods on a shared 3D office floor with per-division desks and badges.
- **[met4citizen/TalkingHead](https://github.com/met4citizen/TalkingHead)** (MIT) — Oculus-style English text-to-viseme lip-sync mapping adapted to drive our low-poly articulated jaw and mouth mesh during speech.

## Development & Verification

```bash
npm install
npm run build:pages
node scripts/verify.mjs https://azweezey.github.io/company-hq-vr/ --screenshots
```

## What's Next

- Confirm scale, panel readability, voice output, and comfort in Josh's Quest 2 headset.
- Wire a private, PIN-protected relay server over Tailscale so NPCs can answer from live workspace notes and status in v2.
