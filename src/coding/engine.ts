import type { Diagnostic, RunResult } from './types';
import { CodeQuestError } from './types';
import { tokenize } from './lexer/lexer';
import { parse } from './parser/parser';
import { validate } from './validator/validator';
import { runProgram } from './interpreter/interpreter';
import { MissionGameApi, type ApiContext } from './game-api/game-api';

export const GAME_FUNCTIONS = [
  'moveForward', 'moveBackward', 'turnLeft', 'turnRight',
  'jump', 'collectCrystal', 'openDoor', 'closeDoor',
  'activateGenerator', 'scanObject', 'interact', 'wait',
  'printMessage', 'getEnergy', 'getDistance',
] as const;

/** Full safe pipeline: tokenize → parse → validate → restricted execution. */
export function runCpp(source: string, allowedFunctions: string[], context: ApiContext): RunResult {
  const allowed = new Set(allowedFunctions);
  const fail = (errors: Diagnostic[]): RunResult => ({ ok: false, errors, output: [], calls: [], steps: 0 });

  let program;
  try {
    const tokens = tokenize(source);
    if (tokens.some((t) => t.type === 'eof' && t.value)) {
      const bad = tokens.find((t) => t.type === 'eof' && t.value)!;
      return fail([{ line: bad.line, severity: 'error', message: bad.value }]);
    }
    program = parse(tokens);
  } catch (e) {
    const err = e as CodeQuestError;
    return fail([{ line: err.line || 1, severity: 'error', message: err.message }]);
  }

  const diagnostics = validate(program, allowed);
  if (diagnostics.length) return fail(diagnostics);

  const api = new MissionGameApi(allowed, context);
  try {
    const result = runProgram(program, api);
    return { ...result, calls: api.calls, output: [...result.output, ...apiOutput(api, context)] };
  } catch (e) {
    const err = e as CodeQuestError;
    const line = err.line || 1;
    return fail([{ line, severity: 'error', message: err.message }]);
  }
}

// printMessage output is forwarded to the game HUD; mirror it in the console panel.
function apiOutput(api: MissionGameApi, context: ApiContext): string[] {
  const seen: string[] = [];
  for (const call of api.calls) {
    if (call.name === 'printMessage') seen.push(String(call.args[0] ?? ''));
  }
  void context;
  return seen;
}
