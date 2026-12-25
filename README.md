# Voksa Engine

A desktop-class, Unity-inspired **2D, 2.5D (HD-2D), and 3D Web Game Engine** built with React, TypeScript, Vite, Tailwind CSS v4, Zustand, and a zero-React Three.js runtime.

Part of the **Voksa** game creation suite, designed to pair natively with **Voksa Pixel** (`spritesheet.png` + `spritesheet.json` / `_engine.zip`).

---

## Quick Start

### Prerequisites
- **Node.js 18+** (v22+ recommended)
- **npm**

### Run Locally
```bash
npm install
npm run dev
```
Open `http://localhost:5174` (runs alongside Voksa Pixel on port `5173`).

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite local development server (`:5174`) |
| `npm run build` | Strict TypeScript check (`tsc --noEmit`) + production bundle (`dist/`) |
| `npm run preview` | Preview the production build locally |
| `npm test` | Run Vitest unit test suite |

---

## Key Capabilities (Phases 1–11 Complete)

- **Unity-Style Pro Studio Compact (Forge Copper) Shell:** Top transport bar (`Play` / `Pause` / `Step`, `2D` / `2.5D` / `3D` camera switcher, Scene switcher), Hierarchy tree with drag-to-reparent & duplicate (`Ctrl+D`), Three.js Viewport with 2D gizmo Z-lock, Component Inspector, collapsible AI Copilot Drawer, and resizable Bottom Dock (`Assets`, `Tilemap / GridMap`, `Audio Mixer`, `Console`).
- **Unified Pure Three.js Runtime (`src/runtime/`):** Zero React dependencies inside the runtime renderer — supports **2D Orthographic**, **2.5D HD-2D** (lit `PlaneGeometry` pixel sprites with `THREE.NearestFilter`, custom `MeshDepthMaterial` silhouette shadows, and `none`/`y-axis`/`full` billboarding), and **3D Perspective** (`.glb` / `.gltf` + primitives).
- **Native Voksa Pixel Importer:** Drag-and-drop `_engine.zip` or paired `spritesheet.png` + `spritesheet.json` straight into Assets or Viewport, with live animation tag playback (`idle`, `walk`, `jump`, `attack`).
- **World Building & Gameplay:** Built-in 2D Tilemap & 3D GridMap brush painter (`B`) with 8 procedural pixel tiles + custom sheets and automatic AABB colliders; Platformer / Top-Down 8-Dir / 3D Character Controllers with auto tag binding; Camera smooth follow & bounds; Visual **EventGraph** rules + browser-safe TypeScript `ScriptComponent`.
- **Combat, Enemy AI, Prefabs & Multi-Scene Kit (Phase 5):** Reusable **Prefab Assets** (1-click Save as Prefab, viewport drag-drop, runtime spawner), Melee (`J`) & Projectile (`K`) combat with invincibility frames, knockback, and hurt flash, **EnemyAI** (Patrol / Chase + contact damage), **PortalTrigger** multi-scene transitions with fade + **Game Over / Victory** screens, and **F5 / F9 Quick Save & Load Slots**.
- **Voksa Ecosystem Live Sync, Frame Events & Shared Library (Phase 6):** Live `.zip` hot-reload file watcher (`File System Access API`) + `BroadcastChannel`/`postMessage` bridge for Voksa Pixel → Voksa Engine instant sprite updates, **Frame Animation Event Track** inside `SpriteRenderer` (`PLAY_SFX`, `SPAWN_PARTICLE`, `MELEE_HITBOX`, `LOG` synced to exact sprite frames), and a cross-project **Shared Asset Library** backed by IndexedDB.
- **HD-2D Post-Processing, Visual HUD Designer & 100% Offline Export (Phase 7):** Built-in Three.js `EffectComposer` post-processing stack (`UnrealBloomPass` + single-pass Tilt-Shift DoF, Vignette, Retro Pixelate, Saturation/Contrast), **Visual Drag-and-Drop HUD Layout Designer** over the viewport (reposition HP bar, Score, Banner, and custom HUD text widgets with Undo/Redo), and **100% Self-Contained Offline HTML5 Export (`.zip`)** bundling local Three.js ESM + `GLTFLoader` + `manifest.webmanifest` (zero external CDN requests) alongside an optional lightweight CDN mode.
- **Level & World Pro — Unity/Godot Parity (Phase 8 / Paket A):** Multi-Layer Tilemap stack (`Background` / `Terrain` / `Foreground` with per-layer visibility, Z-offset, opacity & collision toggle), **4-Bit Cardinal Autotiling** (seamless exposed-edge trim & moss tops), **Parallax Background Layer** (`sanctum_pillars`, `distant_mountains`, `starfield`, `dungeon_bricks`, or custom Voksa Pixel texture), **Moving Platforms** with relative waypoints & automatic player carry, plus **One-Way Platforms** (jump from below, `S + Space` drop-through) and walkable **Slopes/Ramps** (`left_up` / `right_up`).
- **Animation & Cutscene Pro (Phase 9 / Paket B):** Godot-style **Keyframe Property Timeline** (`AnimationPlayer` component + Bottom Dock **Timeline** tab with scrubber, diamond keyframes, `linear` / `easeInOut` / `easeOut` / `step` curves animating `position`, `rotation`, `scale`, `sprite.opacity`, `light.intensity`), Unity-style **Visual Animation State Machine** (`Animator` node graph with auto-bound controller params `speed`/`grounded`/`attacking` + transition rules), `PLAY_ANIMATION_CLIP` Visual EventGraph action, Script API (`ctx.playClip` / `ctx.setAnimParam`), and HTML5 export runtime parity.
- **Gameplay & AI Pro (Phase 10 / Paket C):** Pure zero-React **Grid A* Pathfinding** (`findGridPath` on `XY`/`XZ` planes avoiding Tilemap & Collider walls), **2D/3D Raycast API** (`raycastScene` + `EnemyAI` optional Line-of-Sight raycast & A* chase), **Interactive Title Screen & Pause Menu** (`Esc` / `P`), **Inventory Hotbar** (`1–5` select, `Q`/`U` or click to use consumables/scrolls, `GIVE_ITEM` EventGraph action, Script `ctx.raycast` / `ctx.findPath` / `ctx.inventory`), and HTML5 export parity.
- **Editor & Visual Pro (Phase 11 / Paket D):** **Live Play-Mode Inspector** (real-time transform/HP streaming & live runtime tweaking that cleanly reverts on Stop) + **Visible Collision Shapes** (`Colliders ON/OFF` toggle during Play Mode), **Prefab Instance Sync** (`SYNC_PREFAB_INSTANCES` — Apply Overrides & Sync All linked instances across scenes while preserving world positions), **GPU Shader FX Presets** (`ShaderEffect`: Pixel `Outline`, Burn-Edge `Dissolve`, `Water Sway`, `Hit Flash`, `Hologram` — also animatable via `AnimationPlayer`), and **2D/3D Spatial Distance Audio & BGM Crossfade**.
- **Polish, VFX, HUD & Audio:** GPU-instanced 2D/3D Particle VFX (`embers`, `explosion`, `dust`, `arcane`, `rain`), flickering Point Lights & atmospheric Fog, In-Game HUD Canvas (HP bar, score counter, interact prompt, typewriter branching Dialogue box), Dialogue Tree Asset Inspector, and Audio Mixer with built-in Web Audio Retro Synth SFX.
- **Dual-Mode AI Scene Copilot & One-Click HTML5 Export:**
  - **Mode A (In-App Gemini API):** Prompt directly in the Copilot panel using your Google AI Studio API key.
  - **Mode B (Cloud MCP Bridge):** Private Cloudflare Worker (`cf-worker/`) with Durable Objects WebSocket hibernation and fail-closed `MCP_AUTH_TOKEN` exposing `get_scene_state` and `execute_scene_commands` to Gemini Web Developer Mode.
  - **One-Click Standalone HTML5 Game Export (`.zip`):** Bundles `index.html`, zero-React `runtime.js`, and embedded `game-data.js` ready to upload directly to **itch.io** or **Netlify Drop**.

---

## Viewport & Play Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Q` / `W` / `E` / `R` | Orbit / Move / Rotate / Scale gizmo |
| `B` / `Esc` | Toggle / Exit Tilemap & 3D GridMap Brush |
| `F` | Focus camera on selected entity |
| `Delete` / `Backspace` | Delete selected entity |
| `Ctrl+Z` / `Ctrl+Y` (`Ctrl+Shift+Z`) | Undo / Redo |
| `WASD` / `Arrows` / `Space` / `J` / `E` | Play Mode Move, Jump, Attack & Talk to NPC |

---

## Self-Hosting (Netlify + Cloudflare Workers — $0 Free Plan)

1. **Frontend on Netlify:** Connect this repository in Netlify (auto-reads [netlify.toml](netlify.toml), `npm run build` → `dist`).
2. **Private MCP Bridge on Cloudflare Workers:** Deploy `/cf-worker` (`npx wrangler deploy`) and configure your private `MCP_AUTH_TOKEN` secret in Cloudflare Dashboard. See [cf-worker/README.md](cf-worker/README.md).
