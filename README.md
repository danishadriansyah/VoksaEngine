# Voksa Engine

A desktop-class, Unity-inspired **2D, 2.5D (HD-2D), and 3D Web Game Engine** built with React, TypeScript, Vite, Tailwind CSS v4, Zustand, and Three.js.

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

## Phase 1 Capabilities

- **Unity-Style Pro Studio Compact (Forge Copper) Shell:** Top transport bar (`Play` / `Pause` / `Step`, `2D` / `2.5D` / `3D` camera switcher, Scene switcher), Hierarchy tree with drag-to-reparent, Three.js Viewport, Component Inspector, and tabbed Bottom Dock (`Assets`, `Tilemap / GridMap`, `Console`).
- **Unified Pure Three.js Runtime (`src/runtime/`):** Zero React dependencies inside the runtime renderer so it can be reused directly for isolated Play Mode and standalone HTML5 export.
- **Crisp HD-2D Sprites with Lighting & Cutout Shadows:** Uses `PlaneGeometry`, `THREE.NearestFilter` (mipmaps disabled), `MeshStandardMaterial`, and custom `MeshDepthMaterial` silhouette shadows, plus `none` / `y-axis` / `full` billboarding.
- **Native Voksa Pixel Asset Importer:** Drag-and-drop `_engine.zip` or paired `spritesheet.png` + `spritesheet.json` straight into the Assets Browser or Viewport, with tag playback (`idle`, `walk`, etc.) and live Inspector preview. Also imports `.glb` / `.gltf` 3D models and audio clips.
- **Centralized Undo-Safe Command Dispatcher:** Every scene mutation routes through `executeSceneCommands(project, commands[])` with Undo/Redo (`Ctrl+Z` / `Ctrl+Y`), isolated Play Mode snapshot/restore, Save/Load `.voksa.json`, and IndexedDB autosave.

### Viewport Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Q` | Orbit / Hand tool |
| `W` | Move gizmo |
| `E` | Rotate gizmo |
| `R` | Scale gizmo |
| `B` | Toggle Tilemap / 3D GridMap Brush |
| `Esc` | Exit Tilemap Brush |
| `F` | Focus camera on selected entity |
| `Delete` / `Backspace` | Delete selected entity |
| `Ctrl+Z` / `Ctrl+Y` (`Ctrl+Shift+Z`) | Undo / Redo |
| `WASD` / `Arrows` / `Space` / `J` | Play Mode Character Move, Jump & Attack |

---

## Roadmap

| Phase | Focus |
| :--- | :--- |
| **Phase 1** *(Done)* | Core Studio Shell, 2D/2.5D/3D Three.js Viewport, `W/E/R` Gizmos, Command Dispatcher + Undo/Redo, Voksa Pixel `.zip`/`spritesheet.json` Importer, `.glb` Loader, Isolated Play Mode |
| **Phase 2** *(Done)* | Built-in 2D Tilemap & 3D GridMap Painter with Auto-Colliders, AABB Physics & Trigger Volumes, Character Controllers (Platformer / Top-Down / 3D + Auto Tag Binding), Camera Follow/Bounds, Visual EventGraph & TypeScript Scripting |
| **Phase 3** *(Done)* | Built-In 2D/3D Particle VFX System (`embers`/`explosion`/`dust`/`arcane`/`rain`), Flickering Lights & Atmospheric Fog, In-Game HUD/UI Canvas (HP Bar, Score, Typewriter Dialogue Box), Dialogue Tree Asset Inspector, Audio Mixer + Procedural Retro Synth SFX |
| **Phase 4** | Dual-Mode AI Scene Copilot (In-App Gemini API + Cloudflare Worker MCP Bridge) + One-Click Standalone HTML5 Game Export (`.zip`) |
