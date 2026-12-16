import * as BABYLON from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import type { MissionWorldState } from '../missions/missions';

export interface Interactable {
  id: string;
  label: string;
  mesh: BABYLON.AbstractMesh;
  action: () => void;
}

export interface ProgramStep {
  name: string;
  args: unknown[];
}

function heightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const flat = BABYLON.Scalar.Clamp((r - 12) / 40, 0, 1);
  const hills = Math.sin(x * 0.045) * Math.cos(z * 0.05) * 5 + Math.sin(x * 0.12 + 1) * Math.cos(z * 0.09) * 1.5;
  return hills * flat - (r < 14 ? 0.4 : 0);
}

export class Game {
  engine: BABYLON.Engine;
  scene: BABYLON.Scene;
  camera: BABYLON.UniversalCamera;
  player: BABYLON.TransformNode;
  interactables: Interactable[] = [];
  onInteractPrompt?: (label: string | null) => void;
  onToast?: (text: string, kind?: 'good' | 'warn' | 'info') => void;

  private keys = new Set<string>();
  private yaw = 0;
  private pitch = 0.3;
  private vy = 0;
  private grounded = true;
  private walkPhase = 0;
  private armL?: BABYLON.TransformNode;
  private armR?: BABYLON.TransformNode;
  private legL?: BABYLON.TransformNode;
  private legR?: BABYLON.TransformNode;
  private crystals: BABYLON.Mesh[] = [];
  private generator?: BABYLON.Mesh;
  private gate?: BABYLON.Mesh;
  private terminal?: BABYLON.Mesh;
  private queue: ProgramStep[] = [];
  private queueDeadline = 0;
  private onProgramDone?: () => void;

  constructor(private canvas: HTMLCanvasElement) {
    this.engine = new BABYLON.Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
    this.scene = new BABYLON.Scene(this.engine);
    this.scene.clearColor = new BABYLON.Color4(0.42, 0.62, 0.78, 1);
    this.scene.fogMode = BABYLON.Scene.FOGMODE_LINEAR;
    this.scene.fogStart = 60;
    this.scene.fogEnd = 190;
    this.scene.fogColor = new BABYLON.Color3(0.62, 0.75, 0.84);

    this.camera = new BABYLON.UniversalCamera('camera', new BABYLON.Vector3(0, 4, -8), this.scene);
    this.camera.inputs.clear();
    this.camera.minZ = 0.1;
    this.camera.maxZ = 800;

    const hemi = new BABYLON.HemisphericLight('hemi', new BABYLON.Vector3(0, 1, 0), this.scene);
    hemi.intensity = 0.85;
    hemi.diffuse = new BABYLON.Color3(0.78, 0.88, 1);
    hemi.groundColor = new BABYLON.Color3(0.24, 0.3, 0.25);

    const sun = new BABYLON.DirectionalLight('sun', new BABYLON.Vector3(-0.5, -1, 0.4), this.scene);
    sun.position = new BABYLON.Vector3(40, 80, -50);
    sun.intensity = 1.5;
    sun.diffuse = new BABYLON.Color3(1, 0.95, 0.84);

    const shadow = new BABYLON.ShadowGenerator(1024, sun);
    shadow.useBlurExponentialShadowMap = true;
    shadow.blurKernel = 24;
    this.scene.shadowsEnabled = true;

    this.player = new BABYLON.TransformNode('QBotRoot', this.scene);
    this.player.position = new BABYLON.Vector3(0, heightAt(0, 0), 0);
  }

  async init(): Promise<void> {
    this.buildTerrain();
    this.buildValley();
    await this.loadQBot();
    this.bindInput();
  }

  private material(name: string, color: [number, number, number], rough = 0.8, metallic = 0.05, emissive?: [number, number, number]) {
    const m = new BABYLON.PBRMaterial(name, this.scene);
    m.albedoColor = new BABYLON.Color3(...color);
    m.metallic = metallic;
    m.roughness = rough;
    if (emissive) m.emissiveColor = new BABYLON.Color3(...emissive);
    return m;
  }

  private buildTerrain(): void {
    const ground = BABYLON.MeshBuilder.CreateGround('valley', { width: 180, height: 180, subdivisions: 96 }, this.scene);
    const positions = ground.getVerticesData(BABYLON.VertexBuffer.PositionKind)!;
    for (let i = 0; i < positions.length; i += 3) {
      positions[i + 1] = heightAt(positions[i], positions[i + 2]);
    }
    ground.updateVerticesData(BABYLON.VertexBuffer.PositionKind, positions);
    ground.convertToFlatShadedMesh();
    ground.receiveShadows = true;
    ground.material = this.material('grass', [0.26, 0.42, 0.22], 0.95);

    const water = BABYLON.MeshBuilder.CreateGround('river', { width: 8, height: 180 }, this.scene);
    water.position.set(-16, -0.35, 0);
    const wm = this.material('water', [0.12, 0.42, 0.55], 0.18, 0.1);
    wm.alpha = 0.78;
    water.material = wm;

    // distant mountains
    const rock = this.material('rock', [0.28, 0.32, 0.3], 1);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const r = 105 + (i % 3) * 12;
      const peak = BABYLON.MeshBuilder.CreateCylinder('peak', { diameterTop: 0, diameterBottom: 34 + (i % 4) * 8, height: 38 + (i % 5) * 9, tessellation: 7 }, this.scene);
      peak.position.set(Math.cos(a) * r, 10 + heightAt(Math.cos(a) * r, Math.sin(a) * r), Math.sin(a) * r);
      peak.material = rock;
    }
  }

  private buildValley(): void {
    const bark = this.material('bark', [0.2, 0.13, 0.08], 1);
    const leaves = this.material('leaves', [0.12, 0.35, 0.16], 0.95);
    const trunk = BABYLON.MeshBuilder.CreateCylinder('trunk', { height: 3, diameterTop: 0.25, diameterBottom: 0.45, tessellation: 6 }, this.scene);
    trunk.material = bark;
    trunk.position.y = 1.5;
    const crown = BABYLON.MeshBuilder.CreateCylinder('crown', { height: 5, diameterTop: 0, diameterBottom: 3.6, tessellation: 8 }, this.scene);
    crown.material = leaves;
    crown.position.y = 4.4;
    const tree = BABYLON.Mesh.MergeMeshes([trunk, crown], true, true, undefined, false, true)!;
    tree.setEnabled(false);
    for (let i = 0; i < 110; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 18 + Math.random() * 75;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.abs(x + 16) < 5 && Math.abs(z) < 30) continue;
      const inst = tree.createInstance('tree' + i);
      inst.position.set(x, heightAt(x, z), z);
      inst.scaling.setAll(0.7 + Math.random() * 0.7);
      inst.rotation.y = Math.random() * Math.PI;
    }

    const metal = this.material('station', [0.38, 0.44, 0.45], 0.6, 0.5);
    const station = BABYLON.MeshBuilder.CreateBox('station', { width: 10, height: 4, depth: 8 }, this.scene);
    station.position.set(8, heightAt(8, -12) + 2, -12);
    station.material = metal;
    station.receiveShadows = true;

    const gate = BABYLON.MeshBuilder.CreateBox('gate', { width: 5, height: 4, depth: 0.35 }, this.scene);
    gate.position.set(0, heightAt(0, 12) + 2, 12);
    gate.material = this.material('gate', [0.2, 0.45, 0.5], 0.4, 0.6, [0, 0.18, 0.22]);
    this.gate = gate;
    this.interactables.push({ id: 'gate', label: 'Locked Gate — requires programming', mesh: gate, action: () => this.onToast?.('Open the gate with a coding mission.', 'warn') });

    const gen = BABYLON.MeshBuilder.CreateCylinder('generator', { diameter: 2.2, height: 2.4, tessellation: 10 }, this.scene);
    gen.position.set(-5, heightAt(-5, 6) + 1.2, 6);
    gen.material = this.material('generator', [0.35, 0.38, 0.34], 0.55, 0.55);
    this.generator = gen;
    this.interactables.push({ id: 'generator', label: 'Inactive Generator — press E to program', mesh: gen, action: () => this.onToast?.('Write a program to activate the generator.', 'warn') });

    const term = BABYLON.MeshBuilder.CreateBox('terminal', { width: 1.6, height: 1.9, depth: 0.6 }, this.scene);
    term.position.set(3, heightAt(3, 5) + 1, 5);
    term.material = this.material('terminal', [0.1, 0.24, 0.3], 0.35, 0.4, [0, 0.3, 0.4]);
    this.terminal = term;
    this.interactables.push({ id: 'terminal', label: 'Coding Terminal — press E to open', mesh: term, action: () => this.onToast?.('Terminal ready.', 'info') });

    const crystalMat = this.material('crystal', [0.3, 0.85, 0.95], 0.2, 0.3, [0.1, 0.55, 0.7]);
    const spots: [number, number][] = [[-3, 10], [6, 2], [-10, -4], [12, 9], [4, 16]];
    spots.forEach(([x, z], i) => {
      const c = BABYLON.MeshBuilder.CreatePolyhedron('crystal' + i, { type: 1, size: 0.65 }, this.scene);
      c.position.set(x, heightAt(x, z) + 0.7, z);
      c.material = crystalMat;
      this.crystals.push(c);
    });
  }

  private async loadQBot(): Promise<void> {
    try {
      const result = await BABYLON.SceneLoader.ImportMeshAsync('', '/assets/models/', 'qbot.glb', this.scene);
      const root = result.meshes.find((m) => m.name === '__root__') ?? result.meshes[0];
      root.parent = this.player;
      root.scaling.setAll(1.05);
      this.armL = this.scene.getTransformNodeByName('ArmL') ?? undefined;
      this.armR = this.scene.getTransformNodeByName('ArmR') ?? undefined;
      this.legL = this.scene.getTransformNodeByName('LegL') ?? undefined;
      this.legR = this.scene.getTransformNodeByName('LegR') ?? undefined;
    } catch (err) {
      console.warn('Q-BOT model failed to load, using prototype body', err);
      const body = BABYLON.MeshBuilder.CreateCapsule('qbot-prototype', { height: 1.7, radius: 0.35 }, this.scene);
      body.parent = this.player;
      body.position.y = 0.9;
      body.material = this.material('qbot-shell', [0.85, 0.92, 0.96], 0.5, 0.2, [0, 0.1, 0.12]);
    }
  }

  private bindInput(): void {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    this.canvas.addEventListener('click', () => this.canvas.requestPointerLock?.());
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== this.canvas) return;
      this.yaw -= e.movementX * 0.0025;
      this.pitch = BABYLON.Scalar.Clamp(this.pitch + e.movementY * 0.002, -0.6, 1.0);
    });
  }

  get paused(): boolean { return false; }

  update(dt: number): void {
    const speed = (this.keys.has('ShiftLeft') ? 8 : 4.6) * dt;
    let fx = 0, fz = 0;
    if (this.keys.has('KeyW')) { fx += Math.sin(this.yaw); fz += Math.cos(this.yaw); }
    if (this.keys.has('KeyS')) { fx -= Math.sin(this.yaw); fz -= Math.cos(this.yaw); }
    if (this.keys.has('KeyD')) { fx += Math.cos(this.yaw); fz -= Math.sin(this.yaw); }
    if (this.keys.has('KeyA')) { fx -= Math.cos(this.yaw); fz += Math.sin(this.yaw); }
    const len = Math.hypot(fx, fz);
    const moving = len > 0;
    if (moving) {
      fx /= len; fz /= len;
      this.player.position.x += fx * speed;
      this.player.position.z += fz * speed;
      const targetYaw = Math.atan2(fx, fz);
      this.player.rotation.y += BABYLON.Scalar.Clamp((targetYaw - this.player.rotation.y + Math.PI * 3) % (Math.PI * 2) - Math.PI, -dt * 8, dt * 8);
      this.walkPhase += dt * (this.keys.has('ShiftLeft') ? 12 : 8);
    }

    if (this.grounded && this.keys.has('Space')) { this.vy = 6.2; this.grounded = false; }
    this.vy -= 18 * dt;
    let y = this.player.position.y + this.vy * dt;
    const ground = heightAt(this.player.position.x, this.player.position.z);
    if (y <= ground) { y = ground; this.vy = 0; this.grounded = true; }
    this.player.position.y = y;

    const swing = moving ? Math.sin(this.walkPhase) * 0.55 : 0;
    if (this.armL) this.armL.rotation.x = swing;
    if (this.armR) this.armR.rotation.x = -swing;
    if (this.legL) this.legL.rotation.x = -swing;
    if (this.legR) this.legR.rotation.x = swing;

    const dist = 7;
    const target = new BABYLON.Vector3(
      this.player.position.x - Math.sin(this.yaw) * dist * Math.cos(this.pitch),
      this.player.position.y + 1.5 + Math.sin(this.pitch) * dist,
      this.player.position.z - Math.cos(this.yaw) * dist * Math.cos(this.pitch)
    );
    BABYLON.Vector3.LerpToRef(this.camera.position, target, Math.min(1, dt * 10), this.camera.position);
    this.camera.setTarget(new BABYLON.Vector3(this.player.position.x, this.player.position.y + 1.2, this.player.position.z));

    this.updateInteraction();
    this.updateProgramQueue(dt);
  }

  private updateInteraction(): void {
    let nearest: Interactable | undefined;
    let best = 3.4;
    for (const item of this.interactables) {
      const d = BABYLON.Vector3.Distance(this.player.position, item.mesh.position);
      if (d < best) { best = d; nearest = item; }
    }
    this.onInteractPrompt?.(nearest?.label ?? null);
    if (nearest && this.keys.has('KeyE') && !this.keys.has('__eHandled')) {
      this.keys.add('__eHandled');
      nearest.action();
    }
    if (!this.keys.has('KeyE')) this.keys.delete('__eHandled');
  }

  interact(): void {
    let nearest: Interactable | undefined;
    let best = 3.4;
    for (const item of this.interactables) {
      const d = BABYLON.Vector3.Distance(this.player.position, item.mesh.position);
      if (d < best) { best = d; nearest = item; }
    }
    nearest?.action();
  }

  teleportToTerminal(): void {
    if (!this.terminal) return;
    this.player.position.x = this.terminal.position.x + 1.5;
    this.player.position.z = this.terminal.position.z - 1.5;
    this.player.position.y = heightAt(this.player.position.x, this.player.position.z);
  }

  playProgram(steps: ProgramStep[], onDone: () => void): void {
    this.queue = [...steps];
    this.queueDeadline = performance.now() + 420;
    if (!this.queue.length) { onDone(); return; }
    this.onProgramDone = onDone;
  }

  private updateProgramQueue(_dt: number): void {
    if (!this.queue.length) return;
    if (performance.now() < this.queueDeadline) return;
    const step = this.queue.shift()!;
    this.queueDeadline = performance.now() + 420;
    const dir = this.player.rotation.y;
    const speed = 1.8;
    switch (step.name) {
      case 'moveForward':
        this.player.position.x += Math.sin(dir) * speed;
        this.player.position.z += Math.cos(dir) * speed;
        break;
      case 'moveBackward':
        this.player.position.x -= Math.sin(dir) * speed;
        this.player.position.z -= Math.cos(dir) * speed;
        break;
      case 'turnRight': this.player.rotation.y += Math.PI / 2; break;
      case 'turnLeft': this.player.rotation.y -= Math.PI / 2; break;
      case 'jump': this.vy = 5.5; this.grounded = false; break;
      case 'collectCrystal': {
        const c = this.crystals.find((m) => m.isEnabled());
        c?.setEnabled(false);
        break;
      }
      case 'activateGenerator':
        if (this.generator) {
          const m = this.generator.material as BABYLON.PBRMaterial;
          m.emissiveColor = new BABYLON.Color3(0.1, 0.8, 0.5);
        }
        break;
      case 'openDoor':
        if (this.gate) this.gate.rotation.y = Math.PI / 2;
        break;
      case 'closeDoor':
        if (this.gate) this.gate.rotation.y = 0;
        break;
      case 'scanObject':
        this.onToast?.('Scan complete: ancient network signature detected.', 'good');
        break;
      case 'interact':
        this.onToast?.('Q-BOT interacted with the machine.', 'good');
        break;
      case 'printMessage':
        this.onToast?.(String(step.args[0] ?? ''), 'info');
        break;
      default: break;
    }
    this.player.position.y = Math.max(this.player.position.y, heightAt(this.player.position.x, this.player.position.z));

    if (!this.queue.length) {
      const done = this.onProgramDone;
      this.onProgramDone = undefined;
      done?.();
    }
  }

  resetWorld(): void {
    this.crystals.forEach((c) => c.setEnabled(true));
    if (this.generator) {
      (this.generator.material as BABYLON.PBRMaterial).emissiveColor = new BABYLON.Color3(0, 0, 0);
    }
    if (this.gate) this.gate.rotation.y = 0;
    this.player.position.set(0, heightAt(0, 0), 0);
    this.player.rotation.y = 0;
    this.queue = [];
    this.onProgramDone = undefined;
    this.vy = 0;
    this.grounded = true;
  }

  getWorldState(): MissionWorldState {
    return {
      x: Math.round(this.player.position.x / 1.8),
      z: Math.round(this.player.position.z / 1.8),
      dir: (((Math.round(this.player.rotation.y / (Math.PI / 2)) % 4) + 4) % 4) as 0 | 1 | 2 | 3,
      crystals: this.crystals.filter((c) => !c.isEnabled()).length,
      generator: false,
      door: this.gate?.rotation.y === Math.PI / 2,
      scanned: false,
      interacted: false,
    };
  }

  start(): void {
    this.engine.runRenderLoop(() => {
      const dt = Math.min(this.engine.getDeltaTime() / 1000, 0.05);
      this.update(dt);
      this.scene.render();
    });
    window.addEventListener('resize', () => this.engine.resize());
  }
}
