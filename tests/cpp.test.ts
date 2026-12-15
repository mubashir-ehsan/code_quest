import { describe, expect, it } from 'vitest';
import { runCpp } from '../src/coding/engine';

const ALL = [
  'moveForward', 'moveBackward', 'turnLeft', 'turnRight', 'jump', 'collectCrystal',
  'openDoor', 'closeDoor', 'activateGenerator', 'scanObject', 'interact', 'wait',
  'printMessage', 'getEnergy', 'getDistance',
];

const ctx = () => ({ energy: 42, distanceToObjective: () => 7, message: () => {} });
const callNames = (r: ReturnType<typeof runCpp>) => r.calls.map((c) => c.name);

describe('restricted C++ interpreter', () => {
  it('runs main(), variables, arithmetic and cout', () => {
    const r = runCpp(`#include <iostream>
using namespace std;
int main() {
  int a = 6 + 4;
  cout << a;
  return 0;
}`, ALL, ctx());
    expect(r.ok).toBe(true);
    expect(r.output.join('')).toContain('10');
  });

  it('executes sequential game commands', () => {
    const r = runCpp(`int main() {
  moveForward();
  moveForward();
  collectCrystal();
  return 0;
}`, ALL, ctx());
    expect(callNames(r)).toEqual(['moveForward', 'moveForward', 'collectCrystal']);
  });

  it('supports if / else', () => {
    const r = runCpp(`int main() {
  int e = 8;
  if (e > 5) { turnRight(); } else { activateGenerator(); }
  return 0;
}`, ALL, ctx());
    expect(callNames(r)).toEqual(['turnRight']);
  });

  it('supports for and while loops', () => {
    const forResult = runCpp(`int main() {
  for (int i = 0; i < 3; i++) { moveForward(); }
  return 0;
}`, ALL, ctx());
    expect(callNames(forResult).length).toBe(3);

    const whileResult = runCpp(`int main() {
  int i = 0;
  while (i < 4) { moveForward(); i = i + 1; }
  return 0;
}`, ALL, ctx());
    expect(callNames(whileResult).length).toBe(4);
  });

  it('supports arrays and user functions', () => {
    const r = runCpp(`void collect(int n) { collectCrystal(); }
int main() {
  int a[3] = {1, 2, 3};
  for (int i = 0; i < 3; i++) { collect(a[i]); }
  return 0;
}`, ALL, ctx());
    expect(callNames(r).length).toBe(3);
  });

  it('reports syntax errors with a line number', () => {
    const r = runCpp(`int main() {
  moveForward()
  return 0;
}`, ALL, ctx());
    expect(r.ok).toBe(false);
    expect(r.errors[0].line).toBeGreaterThanOrEqual(2);
  });

  it('blocks functions not allowed by the mission', () => {
    const r = runCpp(`int main() { activateGenerator(); return 0; }`, ['moveForward'], ctx());
    expect(r.ok).toBe(false);
    expect(r.errors[0].message).toContain('not available');
  });

  it('stops infinite loops safely', () => {
    const r = runCpp(`int main() { while (true) { moveForward(); } return 0; }`, ALL, ctx());
    expect(r.ok).toBe(false);
    expect(r.errors[0].message).toMatch(/limit|timed out/i);
    expect(r.calls.length).toBeLessThanOrEqual(10001);
  });
});
