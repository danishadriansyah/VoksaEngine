# Voksa Engine `v1.8.0` (Phase 22)

A desktop-class, Unity & Godot-inspired **2D, 2.5D (HD-2D), and 3D Web Game Engine** built with React 19, TypeScript, Vite 6, Tailwind CSS v4, Zustand, and a zero-React Three.js runtime.

Part of the **Voksa** game creation suite, paired natively with **Voksa Pixel** (`spritesheet.png` + `spritesheet.json` / `_engine.zip` + 1-click Live Sync).

- **Live Studio:** https://voksa-engine.netlify.app
- **Companion Pixel Studio:** https://voksa-pixel.netlify.app
- **Cloud MCP Bridge:** https://voksa-engine-mcp-bridge.mdanishadriansyah.workers.dev

---

## Quick Start

```bash
npm install
npm run dev
```
Open `http://localhost:5174` (runs alongside **Voksa Pixel** on port `5173`).

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite local development server (`:5174`) |
| `npm run build` | Strict TypeScript check (`tsc --noEmit`) + production bundle (`dist/`) |
| `npm run preview` | Preview the production build locally |
| `npm test` | Run Vitest unit test suite (22 files, 104 tests) |

---

## Release & Phase History (`v0.1.0` → `v1.8.0`)

| Version | Phase | Highlights |
| :--- | :--- | :--- |
| `v0.1.0` | **Phase 1** | Core Unity-style Studio Shell (Forge Copper), unified Three.js 2D/2.5D/3D viewport, `W/E/R` gizmos, Undo/Redo Command Dispatcher, native Voksa Pixel `.zip` importer (`NearestFilter`), `.glb` loader, Play/Stop isolated runtime |
| `v0.2.0` | **Phase 2** | 2D Tilemap & 3D GridMap painter (`B`), AABB Physics & Auto-Colliders, Platformer / Top-Down 8-Dir / 3D Character Controllers, Camera Follow & Bounds, Visual EventGraph & TypeScript Script Runner |
| `v0.3.0` | **Phase 3** | GPU-instanced Particle VFX (`embers`, `explosion`, `dust`, `arcane`, `rain`), flickering Point Lights & Fog, HUD Canvas & branching Typewriter Dialogue Tree Inspector, Audio Mixer + Web Audio Retro Synth SFX |
| `v0.4.0` | **Phase 4** | Dual-Mode AI Scene Copilot (In-App Gemini API + private Cloudflare Worker MCP Bridge `cf-worker/`) & One-Click Standalone HTML5 Game Export (`.zip`) |
| `v0.5.0` | **Phase 5** | Reusable Prefabs, Melee (`J`) & Projectile (`K`) combat with i-frames/knockback, EnemyAI (`patrol`/`chase`), Multi-Scene Portal Transitions, Game Over / Victory screens, F5/F9 Save Slots, 2-level Forge Sanctum Demo |
| `v0.6.0` | **Phase 6** | Voksa Pixel Live Sync (`.zip` File System watcher + cross-port `postMessage` handshake/ACK), Frame Animation Event Track (`PLAY_SFX`, `SPAWN_PARTICLE`, `MELEE_HITBOX`), IndexedDB Shared Asset Library |
| `v0.7.0` | **Phase 7** | HD-2D Post-Processing (`EffectComposer`: UnrealBloom, Tilt-Shift DoF, Vignette, Retro Pixelate), Visual Drag-and-Drop HUD Layout Designer, 100% Self-Contained Offline HTML5 Export (bundled Three.js + PWA manifest) |
| `v0.8.0` | **Phase 8** | Multi-Layer Tilemap (`Background` / `Terrain` / `Foreground`), 4-Bit Cardinal Autotiling, Parallax Background Layer, Moving Platforms (carry player), One-Way Platforms (`S + Space` drop-through) & Walkable Slopes |
| `v0.9.0` | **Phase 9** | Godot-style Keyframe Property Timeline (`AnimationPlayer` + Bottom Dock **Timeline** tab) & Unity-style Visual Animation State Machine (`Animator` node graph + `ANY → Attack` priority) |
| `v0.10.0` | **Phase 10** | Grid A* Pathfinding (`XY`/`XZ`), 2D/3D Slab Raycast API & EnemyAI Line-of-Sight, Interactive Title Screen & Pause Menu (`Esc` / `P`), Inventory Hotbar (`1–5`, `Q`/`U` use, `GIVE_ITEM`) |
| `v0.11.0` | **Phase 11** | Live Play-Mode Inspector + Visible Collision Shapes (`Colliders ON/OFF`), Prefab Instance Sync (`SYNC_PREFAB_INSTANCES`), GPU Shader FX Presets (`Outline`, `Dissolve`, `Water Sway`, `Hit Flash`, `Hologram`), 2D/3D Spatial Distance Audio & BGM Crossfade |
| `v0.12.0` | **Phase 12** | AI Copilot & Cloudflare MCP Bridge upgraded to full Phase 11 schema + Multi-Genre Project Templates modal (*2.5D HD-2D*, *2D Top-Down RPG*, *3D Arena*, *Blank*) |
| `v0.13.0` | **Phase 13** | Mobile Virtual Touch Controls (auto-enabled on touch devices + Editor `Touch ON/OFF` preview), Gamepad API (Xbox / PlayStation / Switch controllers in Play Mode & HTML5 export), and Copy/Paste Component in Inspector |
| `v1.0.0` | **Phase 14** | **Multi-Platform Export Center:** Web PWA Offline Service Worker (`sw.js`) for Airplane-Mode web/mobile install + **PC Desktop Electron Export Kit (`.zip`)** with loopback ESM server, 1-click `build-windows.bat`, and `.github/workflows/build-desktop.yml` cloud CI for `.exe` / `.dmg` / `.AppImage` |
| `v1.1.0` | **Phase 15** | **2D Normal Map HD-2D Dynamic Lighting:** Pure Sobel + Alpha-Silhouette Bevel normal map generator across `VoksaEngine` & `VoksaPixel`, `spritesheet_normal.png` export & Live Sync, linear `THREE.NoColorSpace` normal mapping with `flipX`-aware `normalScale` + frame UV sync, Inspector 1-click **Bake Normal Map** + relief slider, and full Web PWA / PC Desktop export parity |
| `v1.2.0` | **Phase 16** | **100% Export Runtime Parity & GameFeel Core:** Closed all 5 standalone export gaps (`ParallaxLayer`, GPU `ShaderEffect`, `Animator` State Machine, `EnemyAI` A* Pathfinding & LoS Raycast, Spatial Audio) + Unity Cinemachine / Godot Camera2D Juice (**Screen Shake**, **Deadzone**, **Lookahead**, **Hitstop/TimeScale**, **Scene Fade**) and Platformer Feel (**Dash `[Shift]`** with i-frames, **Variable Jump Height**, configurable **Coyote Time & Jump Buffer**) |
| `v1.3.0` | **Phase 17** | **Android Capacitor `.apk` Export Kit & Godot-style `InputMap`:** 3-platform Export Center (**Web PWA** / **PC Desktop** / **Android `.apk`**) packaging 100% offline `www/` + Capacitor 7 + orientation/version script + `build-android.bat` + GitHub Actions CI auto-build `.apk` (zero Android Studio needed locally), plus Undo-safe rebindable **`InputMap`** actions across Editor Play Mode, Scripts, and Export |
| `v1.4.0` | **Phase 18** | **3D `.glb` Skeletal Animation, Interactive Animated Tiles & Day-Night Cycle:** `THREE.AnimationMixer` + `SkeletonUtils.clone` with smooth clip crossfading for `.glb`/`.gltf` models, 5 new built-in interactive tiles (**Molten Lava**, **Crystal Water**, **Iron Ladder**, **Bounce Pad**, **Glacier Ice**) with UV animation & dedicated physics, plus dynamic **Day-Night Cycle** (dawn/day/dusk/night sky, ambient, fog & sun arc) with full standalone export parity |
| `v1.5.0` | **Phase 19** | **Offline RPG Data Tables, Multi-Select + Profiler & Manual Normal Paint Layer:** Unity `ScriptableObject`/Godot `Resource` **Data Tables** tab (*Items*, *Quests*, *Loot Tables* + `ctx.data` runtime & export API), Hierarchy **Multi-Select** (`Ctrl/Shift+Click` + atomic bulk Visibility/Delete), clickable live **Performance Profiler Overlay** (FPS sparkline, Draw Calls, Triangles, Frame ms), plus **Manual Normal Map Paint Layer + 9 Directional Brush Swatches** in **Voksa Pixel** |
| `v1.6.0` | **Phase 20** | **Node-Based Visual Scripting (Blueprint) & Waypoint `Path2D`/`Path3D`:** Interactive drag-node + Cubic Bézier drag-wire **Blueprint** canvas (Triggers, `True`/`False` Conditions, chained Actions with cycle guard), **`PathFollower`** Catmull-Rom / Linear spline routes with cyan viewport gizmos & `loop`/`pingpong`/`once` modes, plus 100% standalone export parity |
| `v1.7.0` | **Phase 21** | **Pushable Puzzle Crates, Pressure Plates, Cutscene Sequencer & Offline Localization (`EN`/`ID`/`JP`):** Zelda/Sokoban-style pushable `RigidBody` crates & **`PressurePlate`** gate/light/cutscene switches, **`CutsceneSequencer`** director cues (`camera_pan`, `dialogue`, `banner`, `shake`, `sfx`, `fade`, `wait` + cinematic letterbox bars), and offline **`@key` Localization Tables** across HUD, Dialogue, Scripts & Export |
| **`v1.8.0`** | **Phase 22** | **Procedural Dungeon Generator (BSP), Dynamic Minimap HUD & Input Replay Ghost:** Deterministic seeded **BSP Room-Corridor & Platformer Chamber Generator** painting Undo-safe directly onto Tilemap, live **Dynamic Minimap Radar** HUD (Editor + Web/PC/Android Export), and Play Mode **Input Replay & Translucent Ghost Recorder** (`● Rec` / `▶ Ghost`) for speedrun & deterministic QA |

---

## Controls & Shortcuts

| Shortcut / Input | Action |
| :--- | :--- |
| `Q` / `W` / `E` / `R` | Orbit / Move / Rotate / Scale gizmo |
| `B` / `Esc` | Toggle / Exit Tilemap & 3D GridMap Brush |
| `F` / `Ctrl+D` / `Delete` | Focus / Duplicate / Delete selected entity |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo |
| `WASD` / `Space` / `Shift` / `J` / `K` / `E` | Play Mode Move, Jump (`S+Space` drop-through), Dash, Slash, Fire Bolt, Talk/Portal |
| `1–5` / `Q` / `Esc` / `F5` / `F9` | Hotbar Select, Use Item, Pause Menu, Quick Save / Load |
| **Gamepad (Xbox / PS)** | Left Stick / D-Pad Move, `A`/`×` Jump, `LT`/`RT` Dash, `X`/`□` Slash, `B`/`○` Bolt, `Y`/`△` Interact, `Start` Pause |

---

## Self-Hosting (Netlify + Cloudflare Workers — $0 Free Plan)

1. **Frontend on Netlify:** Connects directly to GitHub (`npm run build` → `dist`, configured in [netlify.toml](netlify.toml)).
2. **Private MCP Bridge on Cloudflare Workers:** Connects to `/cf-worker` (`npm run typecheck` + `npx wrangler deploy`) with private secret `MCP_AUTH_TOKEN`. See [cf-worker/README.md](cf-worker/README.md).
