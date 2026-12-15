import type { ApiCall, Value } from '../types';
import type { GameApi } from '../interpreter/interpreter';

export interface ApiContext {
  energy: number;
  distanceToObjective(): number;
  message(text: string): void;
}

/** Exposes only whitelisted CODE QUEST functions to the interpreter. */
export class MissionGameApi implements GameApi {
  public calls: ApiCall[] = [];

  constructor(public allowed: Set<string>, private readonly context: ApiContext) {}

  call(name: string, args: Value[], line: number): Value {
    this.calls.push({ name, args, line });
    switch (name) {
      case 'printMessage': {
        const text = String(args[0] ?? '');
        this.context.message(text);
        return 0;
      }
      case 'getEnergy': return this.context.energy;
      case 'getDistance': return this.context.distanceToObjective();
      case 'wait':
      case 'moveForward':
      case 'moveBackward':
      case 'turnLeft':
      case 'turnRight':
      case 'jump':
      case 'collectCrystal':
      case 'openDoor':
      case 'closeDoor':
      case 'activateGenerator':
      case 'scanObject':
      case 'interact':
        return 0;
      default:
        // validate() blocks unknown names; this is a defensive fallback.
        return 0;
    }
  }
}
