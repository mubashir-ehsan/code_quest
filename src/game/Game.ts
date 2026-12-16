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
  private labels: { mesh: BABYLON.AbstractMesh; el: HTMLDivElement }[] = [];
  private shadows?: BABYLON.ShadowGenerator;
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
    this.shadows = shadow;
    this.scene.shadowsEnabled = true;

    this.player = new BABYLON.TransformNode('QBotRoot', this.scene);
    this.player.position = new BABYLON.Vector3(0, heightAt(0, 0), 0);
  }

  async init(): Promise<void> {
    this.buildSky();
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

  private buildSky(): void {
    BABYLON.Effect.ShadersStore['cqSkyVertexShader'] = `
      precision highp float;
      attribute vec3 position;
      uniform mat4 worldViewProjection;
      varying vec3 vPos;
      void main() { vPos = position; gl_Position = worldViewProjection * vec4(position, 1.0); }`;
    BABYLON.Effect.ShadersStore['cqSkyFragmentShader'] = `
      precision highp float;
      varying vec3 vPos;
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      void main() {
        float h = normalize(vPos).y;
        float t = clamp(pow(max(h, 0.0), 0.65), 0.0, 1.0);
        vec3 col = mix(bottomColor, topColor, t);
        col += vec3(0.12, 0.08, 0.03) * pow(max(h, 0.0), 12.0);
        gl_FragColor = vec4(col, 1.0);
      }`;
    const sky = BABYLON.MeshBuilder.CreateSphere('sky', { diameter: 600, segments: 24, sideOrientation: BABYLON.Mesh.BACKSIDE }, this.scene);
    const mat = new BABYLON.ShaderMaterial('skyMat', this.scene,
      { vertex: 'cqSky', fragment: 'cqSky' },
      { attributes: ['position'], uniforms: ['worldViewProjection', 'topColor', 'bottomColor'] });
    mat.setColor3('topColor', new BABYLON.Color3(0.26, 0.52, 0.78));
    mat.setColor3('bottomColor', new BABYLON.Color3(0.78, 0.87, 0.91));
    mat.backFaceCulling = false;
    sky.material = mat;
    sky.infiniteDistance = true;
    sky.isPickable = false;
    this.scene.fogColor = new BABYLON.Color3(0.72, 0.82, 0.88);
  }

  private buildTerrain(): void {
    const ground = BABYLON.MeshBuilder.CreateGround('valley', { width: 180, height: 180, subdivisions: 110 }, this.scene);
    const pos = ground.getVerticesData(BABYLON.VertexBuffer.PositionKind)!;
    const colors: number[] = [];
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], z = pos[i + 2];
      pos[i + 1] = heightAt(x, z);
      const n = Math.sin(x * 0.33 + 1.7) * Math.cos(z * 0.29 - 0.6) * 0.5 + 0.5;
      const r = Math.hypot(x, z);
      let cr = 0.20 + n * 0.10;
      let cg = 0.34 + n * 0.13;
      let cb = 0.17 + n * 0.05;
      if (r > 70) { cr = 0.30; cg = 0.34; cb = 0.28; }
      if (Math.abs(x + 16) < 3.4 && Math.abs(z) < 34) { cr = 0.28; cg = 0.42; cb = 0.52; }
      colors.push(cr, cg, cb, 1);
    }
    ground.updateVerticesData(BABYLON.VertexBuffer.PositionKind, pos);
    ground.setVerticesData(BABYLON.VertexBuffer.ColorKind, colors);
    ground.convertToFlatShadedMesh();
    ground.receiveShadows = true;
    const gm = new BABYLON.StandardMaterial('groundMat', this.scene);
    gm.diffuseColor = new BABYLON.Color3(1, 1, 1);
    gm.specularColor = new BABYLON.Color3(0.03, 0.04, 0.03);
    ground.material = gm;

    // worn paths through the valley
    const dirt = new BABYLON.StandardMaterial('pathMat', this.scene);
    dirt.diffuseColor = new BABYLON.Color3(0.42, 0.36, 0.25);
    dirt.specularColor = new BABYLON.Color3(0, 0, 0);
    for (const px of [3, -6]) {
      const path = BABYLON.MeshBuilder.CreateGround('path', { width: 2.4, height: 62 }, this.scene);
      path.position.set(px, heightAt(px, 0) + 0.03, 0);
      path.material = dirt;
      path.receiveShadows = true;
    }

    const water = BABYLON.MeshBuilder.CreateGround('river', { width: 7, height: 180 }, this.scene);
    water.position.set(-16, -0.3, 0);
    const wm = new BABYLON.StandardMaterial('waterMat', this.scene);
    wm.diffuseColor = new BABYLON.Color3(0.12, 0.42, 0.56);
    wm.specularColor = new BABYLON.Color3(0.8, 0.95, 1);
    wm.specularPower = 64;
    wm.alpha = 0.82;
    water.material = wm;

    // rocks and wildflowers for readable scale and detail
    const rockMat = this.material('rock', [0.34, 0.36, 0.34], 1);
    const rockSrc = BABYLON.MeshBuilder.CreatePolyhedron('rockSrc', { type: 1, size: 0.55 }, this.scene);
    rockSrc.material = rockMat;
    rockSrc.setEnabled(false);
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2, r = 12 + Math.random() * 80;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const inst = rockSrc.createInstance('rock' + i);
      inst.position.set(x, heightAt(x, z) + 0.18, z);
      inst.scaling.setAll(0.5 + Math.random());
      inst.rotation.y = Math.random() * Math.PI;
    }
    const flowerMat = this.material('flower', [0.92, 0.82, 0.35], 0.9);
    const flowerSrc = BABYLON.MeshBuilder.CreateSphere('flowerSrc', { diameter: 0.16, segments: 6 }, this.scene);
    flowerSrc.material = flowerMat;
    flowerSrc.setEnabled(false);
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * Math.PI * 2, r = 10 + Math.random() * 45;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const inst = flowerSrc.createInstance('flower' + i);
      inst.position.set(x, heightAt(x, z) + 0.12, z);
    }

    // distant mountain range
    const mountain = this.material('mountain', [0.30, 0.36, 0.34], 1);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = 110 + (i % 3) * 13;
      const peak = BABYLON.MeshBuilder.CreateCylinder('peak', {
        diameterTop: 0, diameterBottom: 36 + (i % 4) * 9,
        height: 40 + (i % 5) * 10, tessellation: 7,
      }, this.scene);
      peak.position.set(Math.cos(a) * r, 8 + heightAt(Math.cos(a) * r, Math.sin(a) * r), Math.sin(a) * r);
      peak.material = mountain;
    }
  }

  private addLabel(mesh: BABYLON.AbstractMesh, text: string): void {
    const el = document.createElement('div');
    el.className = 'world-label';
    el.textContent = text;
    document.body.appendChild(el);
    this.labels.push({ mesh, el });
  }

  private updateLabels(): void {
    const viewport = this.camera.viewport.toGlobal(this.engine.getRenderWidth(), this.engine.getRenderHeight());
    for (const label of this.labels) {
      const distance = BABYLON.Vector3.Distance(this.player.position, label.mesh.position);
      const p = BABYLON.Vector3.Project(
        label.mesh.position.add(new BABYLON.Vector3(0, 1.5, 0)),
        BABYLON.Matrix.Identity(),
        this.scene.getTransformMatrix(),
        viewport
      );
      const visible = distance < 26 && p.z > 0 && p.z < 1;
      label.el.style.display = visible ? 'block' : 'none';
      if (visible) {
        label.el.style.left = `${p.x / (window.devicePixelRatio || 1)}px`;
        label.el.style.top = `${p.y / (window.devicePixelRatio || 1)}px`;
      }
    }
  }

  private buildValley(): void {
    const bark = this.material('bark', [0.24, 0.15, 0.09], 1);
    const foliageMats = [
      this.material('pineA', [0.10, 0.30, 0.14], 0.95),
      this.material('pineB', [0.13, 0.36, 0.17], 0.95),
      this.material('pineC', [0.16, 0.41, 0.20], 0.95),
    ];
    const trunk = BABYLON.MeshBuilder.CreateCylinder('trunkSrc', { height: 2.6, diameterTop: 0.3, diameterBottom: 0.55, tessellation: 7 }, this.scene);
    trunk.material = bark;
    trunk.position.y = 1.3;
    trunk.setEnabled(false);
    const layers = [
      { h: 3.2, d: 4.4, y: 3.0 },
      { h: 2.8, d: 3.5, y: 4.6 },
      { h: 2.4, d: 2.5, y: 6.0 },
    ];
    const coneSources = layers.map((L, i) => {
      const c = BABYLON.MeshBuilder.CreateCylinder('coneSrc' + i, { height: L.h, diameterTop: 0, diameterBottom: L.d, tessellation: 9 }, this.scene);
      c.material = foliageMats[i];
      c.position.y = L.y;
      c.setEnabled(false);
      return c;
    });

    for (let i = 0; i < 95; i++) {
      const a = Math.random() * Math.PI * 2, r = 16 + Math.random() * 78;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.abs(x + 16) < 5 && Math.abs(z) < 32) continue;
      const scale = 0.75 + Math.random() * 0.65;
      const rot = Math.random() * Math.PI;
      const y = heightAt(x, z);
      const sources = [trunk, ...coneSources];
      sources.forEach((src, k) => {
        const inst = src.createInstance(`tree${i}_${k}`);
        inst.position.set(x, y, z);
        inst.scaling.setAll(scale);
        inst.rotation.y = rot;
        inst.receiveShadows = true;
      });
    }

    // research station with roof, windows, door and pipes
    const wallMat = this.material('stationWall', [0.52, 0.56, 0.53], 0.8, 0.1);
    const roofMat = this.material('stationRoof', [0.20, 0.28, 0.30], 0.7, 0.3);
    const glowMat = this.material('windowGlow', [0.35, 0.28, 0.12], 0.4, 0.1, [1.0, 0.72, 0.30]);
    const station = BABYLON.MeshBuilder.CreateBox('station', { width: 11, height: 4.2, depth: 8 }, this.scene);
    station.position.set(8, heightAt(8, -14) + 2.1, -14);
    station.material = wallMat;
    station.receiveShadows = true;
    const roof = BABYLON.MeshBuilder.CreateCylinder('stationRoof', { diameterTop: 0, diameterBottom: 13, height: 2.4, tessellation: 4 }, this.scene);
    roof.rotation.y = Math.PI / 4;
    roof.scaling.z = 0.72;
    roof.position.set(8, station.position.y + 3.1, -14);
    roof.material = roofMat;
    for (const wx of [-3, 0, 3]) {
      const win = BABYLON.MeshBuilder.CreatePlane('window', { width: 1.5, height: 1.2 }, this.scene);
      win.position.set(8 + wx, station.position.y + 0.5, -9.95);
      win.material = glowMat;
    }
    const pipeMat = this.material('pipe', [0.38, 0.43, 0.42], 0.5, 0.6);
    const pipe = BABYLON.MeshBuilder.CreateCylinder('pipe', { height: 3, diameter: 0.35, tessellation: 10 }, this.scene);
    pipe.position.set(12.4, station.position.y + 1, -11);
    pipe.material = pipeMat;
    this.addLabel(station, 'RESEARCH STATION');

    const gate = BABYLON.MeshBuilder.CreateBox('gate', { width: 5, height: 4, depth: 0.35 }, this.scene);
    gate.position.set(0, heightAt(0, 12) + 2, 12);
    gate.material = this.material('gate', [0.20, 0.45, 0.50], 0.4, 0.6, [0, 0.16, 0.20]);
    this.gate = gate;
    this.addLabel(gate, 'LOCKED GATE');
    this.interactables.push({ id: 'gate', label: 'Locked Gate — requires programming', mesh: gate, action: () => this.onToast?.('Open the gate with a coding mission.', 'warn') });

    const gen = BABYLON.MeshBuilder.CreateCylinder('generator', { diameter: 2.2, height: 2.4, tessellation: 12 }, this.scene);
    gen.position.set(-5, heightAt(-5, 6) + 1.2, 6);
    gen.material = this.material('generator', [0.35, 0.39, 0.35], 0.55, 0.55);
    this.generator = gen;
    this.addLabel(gen, 'GENERATOR');
    this.interactables.push({ id: 'generator', label: 'Inactive Generator — press E to program', mesh: gen, action: () => this.onToast?.('Write a program to activate the generator.', 'warn') });

    const term = BABYLON.MeshBuilder.CreateBox('terminal', { width: 1.6, height: 1.9, depth: 0.6 }, this.scene);
    term.position.set(3, heightAt(3, 5) + 1, 5);
    term.material = this.material('terminal', [0.10, 0.24, 0.30], 0.35, 0.4, [0, 0.30, 0.40]);
    this.terminal = term;
    this.addLabel(term, 'CODING TERMINAL');
    this.interactables.push({ id: 'terminal', label: 'Coding Terminal — press E to open', mesh: term, action: () => this.onToast?.('Terminal ready.', 'info') });

    const crystalMat = this.material('crystal', [0.30, 0.85, 0.95], 0.2, 0.3, [0.10, 0.55, 0.70]);
    const spots: [number, number][] = [[-3, 10], [6, 2], [-10, -4], [12, 9], [4, 16]];
    spots.forEach(([x, z], i) => {
      const c = BABYLON.MeshBuilder.CreatePolyhedron('crystal' + i, { type: 1, size: 0.7 }, this.scene);
      c.position.set(x, heightAt(x, z) + 0.8, z);
      c.material = crystalMat;
      this.crystals.push(c);
    });
  }

  private async loadQBot(): Promise<void> {
    try {
      const result = await BABYLON.SceneLoader.ImportMeshAsync('', 'assets/models/', 'qbot.glb', this.scene);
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
    let draggingLook = false;
    let lastX = 0;
    let lastY = 0;
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); draggingLook = false; });

    // Pointer lock is ideal, but some iframes block it. Fall back to drag-look.
    this.canvas.addEventListener('click', () => {
      try {
        const promise = this.canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
        promise?.catch?.(() => {});
      } catch { /* iframe may deny pointer lock */ }
    });
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 0 && document.pointerLockElement !== this.canvas) {
        draggingLook = true;
        lastX = e.clientX;
        lastY = e.clientY;
      }
    });
    window.addEventListener('pointerup', () => { draggingLook = false; });

    document.addEventListener('pointermove', (e) => {
      const locked = document.pointerLockElement === this.canvas;
      let dx = e.movementX;
      let dy = e.movementY;
      if (!locked && draggingLook) {
        dx = e.clientX - lastX;
        dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
      }
      if (!locked && !draggingLook) return;
      this.yaw -= dx * 0.0025;
      this.pitch = BABYLON.Scalar.Clamp(this.pitch + dy * 0.002, -0.6, 1.0);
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
    this.updateLabels();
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
