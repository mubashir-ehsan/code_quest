import { MISSIONS, type Mission } from '../missions/missions';

export interface SaveData {
  version: number;
  completed: number[];
  xp: number;
  crystals: number;
  currentMission: number;
  inventory: Record<string, number>;
  settings: { music: number; sfx: number; sensitivity: number };
}

const KEY = 'code-quest-save-v1';

export class Progression {
  completed = new Set<number>();
  xp = 0;
  crystals = 0;
  currentMission = 1;
  inventory: Record<string, number> = { crystals: 0, repairKits: 2, components: 0 };
  settings = { music: 0.5, sfx: 0.7, sensitivity: 1 };

  constructor() { this.load(); }

  get level(): number { return 1 + Math.floor(this.xp / 100); }
  get unlocked(): number {
    let n = 1;
    while (this.completed.has(n) && n < MISSIONS.length) n++;
    return Math.min(n, MISSIONS.length);
  }

  complete(mission: Mission): void {
    if (this.completed.has(mission.id)) return;
    this.completed.add(mission.id);
    this.xp += mission.reward.xp;
    this.crystals += mission.reward.crystals;
    this.inventory.crystals = this.crystals;
    if (mission.id === this.unlocked - 1 || mission.id === this.currentMission) {
      this.currentMission = Math.min(mission.id + 1, MISSIONS.length);
    }
    this.save();
  }

  save(): void {
    const data: SaveData = {
      version: 1,
      completed: [...this.completed],
      xp: this.xp,
      crystals: this.crystals,
      currentMission: this.currentMission,
      inventory: this.inventory,
      settings: this.settings,
    };
    localStorage.setItem(KEY, JSON.stringify(data));
  }

  load(): void {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const data = JSON.parse(raw) as SaveData;
      if (data.version !== 1 || !Array.isArray(data.completed)) return;
      this.completed = new Set(data.completed.filter((n) => Number.isInteger(n)));
      this.xp = Number(data.xp) || 0;
      this.crystals = Number(data.crystals) || 0;
      this.currentMission = Math.min(Math.max(1, Number(data.currentMission) || 1), MISSIONS.length);
      this.inventory = { ...this.inventory, ...(data.inventory || {}) };
      this.settings = { ...this.settings, ...(data.settings || {}) };
    } catch {
      /* ignore corrupted saves */
    }
  }

  hasSave(): boolean { return localStorage.getItem(KEY) !== null; }

  reset(): void {
    this.completed.clear();
    this.xp = 0;
    this.crystals = 0;
    this.currentMission = 1;
    this.inventory = { crystals: 0, repairKits: 2, components: 0 };
    this.settings = { music: 0.5, sfx: 0.7, sensitivity: 1 };
    localStorage.removeItem(KEY);
  }
}
