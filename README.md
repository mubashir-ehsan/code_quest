# CODE QUEST — Open World C++ Adventure

**Explore. Code. Discover. Restore.**

A browser-based 3D adventure where you explore an abandoned world as Q-BOT, write real-looking C++ programs, and watch your code control the robot in the game world. Built with Babylon.js, TypeScript, Vite and Monaco Editor.

## Current milestone — Phase 1 / early Phase 2 (playable vertical slice)

Implemented and tested:

- Babylon.js 3D Green Valley test environment with terrain, water, forest, research station, crystals, locked gate, generator and coding terminal
- Q-BOT robot model generated in Blender, with named rig parts (arms/legs) and walking animation
- Third-person exploration: WASD, mouse look, Shift sprint, Space jump, E interact
- Futuristic coding terminal with Monaco Editor (C++ syntax highlighting, line numbers, hints, console)
- **Real restricted C++ interpreter** — lexer, recursive-descent parser, validator and safe interpreter (not string matching, no `eval`)
- Language subset: `main()`, `cout`, variables, arithmetic, `if/else`, `for`, `while`, arrays, user functions, comments
- Game API exposed to programs: `moveForward`, `moveBackward`, `turnLeft`, `turnRight`, `jump`, `collectCrystal`, `openDoor`, `closeDoor`, `activateGenerator`, `scanObject`, `interact`, `wait`, `printMessage`, `getEnergy`, `getDistance`
- Execution limits: 10,000 instructions, 10,000 loop iterations, 64 call depth, 5s timeout, whitelisted functions only
- Missions: 20 defined (12 main progression + 8 optional challenges), with starter code, hints, rewards and success evaluators
- Animated execution: Q-BOT walks, turns, collects crystals, activates the generator and opens the gate as the program runs
- XP, level, energy crystals, inventory, mission board, world map and localStorage saves
- Story introduction (3 slides) on New Game; **New Game fully resets XP, crystals, missions and the world**, while **Continue** restores the save, main menu, **Learning Path** graphic showing six programming levels with progress, pause panel, mission-complete screen
- Procedural Web Audio ambience and UI/SFX
- CrazyGames HTML5 SDK v3 adapter: awaited `init()`, `loadingStart/Stop`, `gameplayStart/Stop`, `happytime()`, progress reporting, `muteAudio`, environment guard

Still to do for the full commercial vision: remaining five regions, Q-BOT skins/upgrades UI, NPC dialogue system, settings screen, cloud saves, full audio library, LOD/occlusion optimisation and CrazyGames submission.

## Run locally

```bash
cd "Documents/Default Project/code-quest"
npm install
npm run dev
```

Open **http://localhost:5174**.

Build and test:

```bash
npm run build       # TypeScript check + production build into dist/
npm test            # Vitest interpreter tests
```

Blender model generation:

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b -P tools/build_qbot.py
```

## Controls

| Key | Action |
|---|---|
| `W A S D` | Move |
| Mouse | Look |
| `Shift` | Sprint |
| `Space` | Jump |
| `E` | Interact with terminal / generator / gate |
| `C` | Open coding terminal |
| `Tab` | Mission board |
| `I` | Inventory |
| `M` | World map |
| `L` | Learning Path graphic |
| `Esc` | Pause / close panels |

## Example mission program

```cpp
#include <iostream>
using namespace std;

int main() {
    activateGenerator();
    cout << "Q-BOT ONLINE";
    return 0;
}
```

Press **RUN** in the terminal — Q-BOT activates the generator and the mission completes with XP and crystals.

## Architecture

```text
src/
  coding/
    lexer/          tokenization with line/column tracking
    parser/         recursive-descent C++ subset parser
    validator/      mission function whitelist + main() check
    interpreter/    safe execution with limits and scopes
    game-api/       whitelisted game functions
    engine.ts       full compile-and-run pipeline
  game/Game.ts      Babylon scene, world, Q-BOT, input, program animation
  missions/         20 mission definitions + world simulation
  progression/      XP, level, inventory, localStorage save
  ui/styles.css     futuristic graphite/cyan UI
  audio/Audio.ts    procedural Web Audio
  platform/crazygames/  documented SDK adapter
tools/build_qbot.py Blender Q-BOT generator
tests/cpp.test.ts   interpreter safety and language tests
```

## Safety

Player code is tokenized and interpreted. It never runs through `eval`, shell commands, network calls or unrestricted browser APIs. Only functions listed for the active mission can be called.

## HTML5 / iframe submission

For platform forms, select **HTML5** as the technology and **Externally hosted (iframe)** as the hosting method. The game is a static HTML5/WebGL build with no server-side code.

Embed example:

```html
<iframe
  src="https://mubashir-ehsan.github.io/code_quest/"
  width="960" height="600"
  allow="pointer-lock; fullscreen"
  allowfullscreen
  style="border:0">
</iframe>
```

If a platform blocks pointer lock, dragging with the left mouse button still rotates the camera.

## Deployment

`.github/workflows/deploy.yml` builds with Vite and publishes `dist/` to GitHub Pages. No build step is needed on hosting. All assets are local.
