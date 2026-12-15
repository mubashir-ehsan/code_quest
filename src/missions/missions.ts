import type { RunResult } from '../coding/types';

export interface MissionWorldState {
  x: number;
  z: number;
  dir: 0 | 1 | 2 | 3; // 0 north, 1 east, 2 south, 3 west
  crystals: number;
  generator: boolean;
  door: boolean;
  scanned: boolean;
  interacted: boolean;
}

export interface Mission {
  id: number;
  title: string;
  region: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  concept: string;
  instructions: string;
  starter: string;
  functions: string[];
  hints: string[];
  reward: { xp: number; crystals: number };
  success: (result: RunResult, state: MissionWorldState) => boolean;
  explanation: string;
  optional?: boolean;
}

const BASE = `#include <iostream>\nusing namespace std;\n\nint main() {\n\n    return 0;\n}\n`;

export function simulate(calls: RunResult['calls']): MissionWorldState {
  const s: MissionWorldState = { x: 0, z: 0, dir: 0, crystals: 0, generator: false, door: false, scanned: false, interacted: false };
  for (const c of calls) {
    switch (c.name) {
      case 'moveForward': {
        if (s.dir === 0) s.z += 1;
        if (s.dir === 1) s.x += 1;
        if (s.dir === 2) s.z -= 1;
        if (s.dir === 3) s.x -= 1;
        break;
      }
      case 'moveBackward': {
        if (s.dir === 0) s.z -= 1;
        if (s.dir === 1) s.x -= 1;
        if (s.dir === 2) s.z += 1;
        if (s.dir === 3) s.x += 1;
        break;
      }
      case 'turnRight': s.dir = ((s.dir + 1) % 4) as 0 | 1 | 2 | 3; break;
      case 'turnLeft': s.dir = ((s.dir + 3) % 4) as 0 | 1 | 2 | 3; break;
      case 'collectCrystal': s.crystals++; break;
      case 'activateGenerator': s.generator = true; break;
      case 'openDoor': s.door = true; break;
      case 'closeDoor': s.door = false; break;
      case 'scanObject': s.scanned = true; break;
      case 'interact': s.interacted = true; break;
      default: break;
    }
  }
  return s;
}

const count = (r: RunResult, name: string) => r.calls.filter((c) => c.name === name).length;
const did = (r: RunResult, name: string) => count(r, name) > 0;

export const MISSIONS: Mission[] = [
  {
    id: 1,
    title: 'Wake Up, Q-BOT',
    region: 'Green Valley',
    difficulty: 'beginner',
    concept: 'Program structure and functions',
    instructions: 'Q-BOT is offline. Add one command inside main() to activate the generator and bring it online.',
    starter: `#include <iostream>\nusing namespace std;\n\nint main() {\n    // Wake up Q-BOT here\n\n    return 0;\n}\n`,
    functions: ['activateGenerator', 'printMessage'],
    hints: ['A C++ statement ends with a semicolon.', 'Try: activateGenerator();'],
    reward: { xp: 50, crystals: 1 },
    success: (r) => did(r, 'activateGenerator'),
    explanation: 'int main() is where every C++ program begins. Commands run in order and end with ;',
  },
  {
    id: 2,
    title: 'First Steps',
    region: 'Green Valley',
    difficulty: 'beginner',
    concept: 'Sequential instructions',
    instructions: 'Move Q-BOT forward twice, then collect the energy crystal.',
    starter: BASE.replace('    return 0;', '    moveForward();\n    // one more step, then collectCrystal();\n\n    return 0;'),
    functions: ['moveForward', 'collectCrystal', 'printMessage'],
    hints: ['The computer follows your commands in order.', 'Two moveForward(); calls then collectCrystal();'],
    reward: { xp: 60, crystals: 2 },
    success: (r) => count(r, 'moveForward') === 2 && did(r, 'collectCrystal'),
    explanation: 'Programs are sequences of instructions. Order matters.',
  },
  {
    id: 3,
    title: 'The Locked Gate',
    region: 'Green Valley',
    difficulty: 'beginner',
    concept: 'Variables',
    instructions: 'Create an int called steps with value 2, then move forward that many times and open the gate.',
    starter: BASE.replace('    return 0;', '    int steps = 2;\n    // use steps to decide how many times to move\n\n    return 0;'),
    functions: ['moveForward', 'openDoor', 'printMessage'],
    hints: ['Use steps in a for loop.', 'for (int i = 0; i < steps; i++) moveForward();'],
    reward: { xp: 70, crystals: 2 },
    success: (r) => count(r, 'moveForward') === 2 && did(r, 'openDoor'),
    explanation: 'Variables store values your program can reuse.',
  },
  {
    id: 4,
    title: 'Energy Calculation',
    region: 'Green Valley',
    difficulty: 'beginner',
    concept: 'Arithmetic and output',
    instructions: 'Calculate 6 + 4 and print the result using cout, then activate the generator.',
    starter: BASE.replace('    return 0;', '    int energy = 6 + 4;\n    cout << energy;\n    // activateGenerator();\n\n    return 0;'),
    functions: ['activateGenerator', 'printMessage'],
    hints: ['cout << writes text to the console.', 'Do not forget the semicolon after cout.'],
    reward: { xp: 70, crystals: 1 },
    success: (r) => r.output.some((o) => o.includes('10')) && did(r, 'activateGenerator'),
    explanation: 'Arithmetic operators work inside expressions, and cout displays results.',
  },
  {
    id: 5,
    title: 'Choose a Path',
    region: 'Green Valley',
    difficulty: 'beginner',
    concept: 'if / else',
    instructions: 'Use an if statement: if energy is greater than 5, turn right and move forward. Otherwise activate the generator.',
    starter: BASE.replace('    return 0;', '    int energy = 8;\n    if (energy > 5) {\n        // correct path\n    } else {\n        activateGenerator();\n    }\n\n    return 0;'),
    functions: ['turnRight', 'moveForward', 'activateGenerator'],
    hints: ['Conditions use comparison operators like >.', 'Put commands inside { } blocks.'],
    reward: { xp: 80, crystals: 2 },
    success: (r) => did(r, 'turnRight') && did(r, 'moveForward'),
    explanation: 'if/else lets your program make decisions.',
  },
  {
    id: 6,
    title: 'Broken Conveyor',
    region: 'Desert Factory',
    difficulty: 'beginner',
    concept: 'for loops',
    instructions: 'The conveyor needs 3 forward steps. Use a for loop instead of writing the command three times.',
    starter: BASE.replace('    return 0;', '    for (int i = 0; i < 3; i++) {\n        // moveForward();\n    }\n\n    return 0;'),
    functions: ['moveForward', 'interact'],
    hints: ['A for loop repeats while its condition is true.', 'i < 3 runs three times: i = 0, 1, 2.'],
    reward: { xp: 90, crystals: 2 },
    success: (r) => count(r, 'moveForward') === 3,
    explanation: 'for loops repeat a block a known number of times.',
  },
  {
    id: 7,
    title: 'Water Pump',
    region: 'Green Valley',
    difficulty: 'intermediate',
    concept: 'while loops',
    instructions: 'Pump water by moving forward while steps is less than 4. Increase steps each time.',
    starter: BASE.replace('    return 0;', '    int steps = 0;\n    while (steps < 4) {\n        // moveForward();\n        steps = steps + 1;\n    }\n\n    return 0;'),
    functions: ['moveForward', 'interact'],
    hints: ['Always change the variable inside a while loop.', 'steps = steps + 1 avoids an infinite loop.'],
    reward: { xp: 100, crystals: 2 },
    success: (r) => count(r, 'moveForward') === 4,
    explanation: 'while loops repeat until their condition becomes false.',
  },
  {
    id: 8,
    title: 'Crystal Collector',
    region: 'Crystal Caves',
    difficulty: 'intermediate',
    concept: 'Arrays',
    instructions: 'Declare int crystals[3] and collect one crystal for every element using a loop.',
    starter: BASE.replace('    return 0;', '    int crystals[3] = {1, 1, 1};\n    for (int i = 0; i < 3; i++) {\n        // collectCrystal();\n    }\n\n    return 0;'),
    functions: ['collectCrystal'],
    hints: ['Arrays are indexed from 0.', 'You can ignore the stored value and just collect.'],
    reward: { xp: 110, crystals: 3 },
    success: (r) => count(r, 'collectCrystal') === 3,
    explanation: 'Arrays store several values; loops can process each element.',
  },
  {
    id: 9,
    title: 'Repair the Drone',
    region: 'Sky City',
    difficulty: 'intermediate',
    concept: 'Functions',
    instructions: 'Write a function called repair that calls interact(), then call it from main().',
    starter: `#include <iostream>\nusing namespace std;\n\nvoid repair() {\n    // interact();\n}\n\nint main() {\n    // repair();\n    return 0;\n}\n`,
    functions: ['interact', 'scanObject'],
    hints: ['Functions group reusable code.', 'Call a function by writing its name followed by ();'],
    reward: { xp: 120, crystals: 2 },
    success: (r) => did(r, 'interact'),
    explanation: 'Functions let you name a block of code and reuse it.',
  },
  {
    id: 10,
    title: 'Factory Control',
    region: 'Desert Factory',
    difficulty: 'intermediate',
    concept: 'Conditions + loops',
    instructions: 'Use a for loop to move forward 5 times, then if energy > 10 activate the generator.',
    starter: BASE.replace('    return 0;', '    int energy = 15;\n    for (int i = 0; i < 5; i++) {\n        // moveForward();\n    }\n    if (energy > 10) {\n        // activateGenerator();\n    }\n\n    return 0;'),
    functions: ['moveForward', 'activateGenerator', 'getEnergy'],
    hints: ['Combine loops and decisions.', 'Conditions can use variables.'],
    reward: { xp: 130, crystals: 3 },
    success: (r) => count(r, 'moveForward') === 5 && did(r, 'activateGenerator'),
    explanation: 'Real programs combine loops and conditions.',
  },
  {
    id: 11,
    title: 'Frozen Bridge',
    region: 'Frozen Frontier',
    difficulty: 'intermediate',
    concept: 'Algorithms',
    instructions: 'Cross the bridge: move forward 3 times, turn left, then move forward 2 times.',
    starter: BASE.replace('    return 0;', '    // Plan the steps carefully\n\n    return 0;'),
    functions: ['moveForward', 'turnLeft', 'turnRight', 'jump'],
    hints: ['Break the problem into small steps.', 'Order matters in algorithms.'],
    reward: { xp: 140, crystals: 3 },
    success: (_r, s) => s.z === 3 && s.x === -2,
    explanation: 'An algorithm is a precise sequence of steps that solves a problem.',
  },
  {
    id: 12,
    title: 'Restore the Network',
    region: 'Core Station',
    difficulty: 'advanced',
    concept: 'Combined concepts',
    instructions: 'Scan the network, activate the generator, open the door and print "RESTORED".',
    starter: BASE.replace('    return 0;', '    scanObject();\n    // activateGenerator();\n    // openDoor();\n    // cout << "RESTORED";\n\n    return 0;'),
    functions: ['scanObject', 'activateGenerator', 'openDoor', 'printMessage'],
    hints: ['Use cout with a string literal.', 'A string literal goes inside double quotes.'],
    reward: { xp: 200, crystals: 5 },
    success: (r, s) => s.scanned && s.generator && s.door && r.output.some((o) => o.includes('RESTORED')),
    explanation: 'You combined output, functions, and state changes.',
  },
  ...Array.from({ length: 8 }, (_, i): Mission => ({
    id: 13 + i,
    title: ['Hidden Signal', 'Crystal Survey', 'Bridge Builder', 'Robot Dance', 'Energy Audit', 'Tower Scan', 'Ancient Archive', 'Final Circuit'][i],
    region: ['Green Valley', 'Crystal Caves', 'Frozen Frontier', 'Sky City', 'Desert Factory', 'Frozen Frontier', 'Core Station', 'Core Station'][i],
    difficulty: 'advanced' as const,
    concept: 'Optional challenge',
    instructions: 'Apply what you have learned to complete this exploration challenge.',
    starter: BASE,
    functions: ['moveForward', 'turnLeft', 'turnRight', 'collectCrystal', 'scanObject', 'interact', 'activateGenerator', 'openDoor', 'printMessage'],
    hints: ['There is more than one correct solution.', 'Test your program and watch Q-BOT.'],
    reward: { xp: 90 + i * 10, crystals: 1 + (i % 3) },
    success: (r) => r.calls.length >= (3 + i) && r.ok,
    explanation: 'Optional challenges reward experimentation.',
    optional: true,
  })),
];

export function getMission(id: number): Mission | undefined {
  return MISSIONS.find((m) => m.id === id);
}
