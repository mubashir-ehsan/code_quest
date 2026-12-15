import type { ApiCall, Diagnostic, Expr, Program, Stmt, Value } from '../types';
import { CodeQuestError } from '../types';

export interface GameApi {
  allowed: Set<string>;
  call(name: string, args: Value[], line: number): Value;
}

class ReturnSignal {
  constructor(public value: Value) {}
}

const MAX_STEPS = 10_000;
const MAX_LOOP_ITERATIONS = 10_000;
const MAX_CALL_DEPTH = 64;
const MAX_TIME_MS = 5_000;

function truthy(v: Value): boolean {
  if (Array.isArray(v)) return v.length > 0;
  return Boolean(v);
}

function toNumber(v: Value, line: number): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) return Number(v);
  throw new CodeQuestError(`Expected a number but got '${String(v)}'`, line);
}

function stringify(v: Value): string {
  if (Array.isArray(v)) return `[${v.map(stringify).join(', ')}]`;
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return String(v);
}

export class Interpreter {
  steps = 0;
  output: string[] = [];
  calls: ApiCall[] = [];
  private scopes: Map<string, Value>[] = [new Map()];
  private functions = new Map<string, Extract<Stmt, { kind: 'func' }>>();
  private depth = 0;
  private deadline = Date.now() + MAX_TIME_MS;

  constructor(private readonly api: GameApi) {}

  private bodyOf(fn: Extract<Stmt, { kind: 'func' }>): Stmt[] {
    const b = fn.body as unknown as { kind?: string; body?: Stmt[] };
    return b && b.kind === 'block' && Array.isArray(b.body) ? b.body : [fn.body];
  }

  run(program: Program): void {
    for (const stmt of program.body) {
      if (stmt.kind === 'func') this.functions.set(stmt.name, stmt);
    }
    const main = this.functions.get('main');
    if (!main) throw new CodeQuestError('Missing int main() function', 1);
    try {
      this.exec(this.bodyOf(main), false);
    } catch (e) {
      if (e instanceof ReturnSignal) return;
      throw e;
    }
  }

  private tick(line: number) {
    if (++this.steps > MAX_STEPS) throw new CodeQuestError('Instruction limit exceeded (possible infinite loop)', line);
    if (Date.now() > this.deadline) throw new CodeQuestError('Execution timed out', line);
  }

  private declare(name: string, value: Value) { this.scopes[this.scopes.length - 1].set(name, value); }
  private lookup(name: string, line: number): Value {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      if (this.scopes[i].has(name)) return this.scopes[i].get(name)!;
    }
    throw new CodeQuestError(`Undeclared variable '${name}'`, line);
  }
  private assign(name: string, value: Value, line: number) {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      if (this.scopes[i].has(name)) { this.scopes[i].set(name, value); return; }
    }
    throw new CodeQuestError(`Undeclared variable '${name}'`, line);
  }

  private coerce(type: string, value: Value, line: number): Value {
    switch (type) {
      case 'int': return Math.trunc(toNumber(value, line));
      case 'float':
      case 'double': return toNumber(value, line);
      case 'bool': return truthy(value);
      case 'char': {
        const s = stringify(value);
        return s.length ? s[0] : '';
      }
      case 'string': return stringify(value);
      default: return value;
    }
  }

  private exec(body: Stmt[], newScope: boolean): void {
    if (newScope) this.scopes.push(new Map());
    try {
      for (const stmt of body) this.execOne(stmt);
    } finally {
      if (newScope) this.scopes.pop();
    }
  }

  private execOne(stmt: Stmt): void {
    this.tick(stmt.line);
    switch (stmt.kind) {
      case 'empty': return;
      case 'block': this.exec(stmt.body, true); return;
      case 'var': {
        let value: Value = stmt.type === 'string' ? '' : 0;
        if (stmt.list) value = stmt.list.map((e) => this.eval(e));
        else if (stmt.init) value = this.eval(stmt.init);
        if (stmt.size !== undefined) {
          const arr: Value[] = Array.isArray(value) ? [...value] : [];
          while (arr.length < stmt.size) arr.push(stmt.type === 'string' ? '' : 0);
          value = arr.slice(0, stmt.size);
        }
        const stored = Array.isArray(value)
          ? value.map((v) => this.coerce(stmt.type, v, stmt.line))
          : this.coerce(stmt.type, value, stmt.line);
        this.declare(stmt.name, stored);
        return;
      }
      case 'assign': {
        const rhs = this.eval(stmt.value);
        this.setTarget(stmt.target, rhs, stmt.op, stmt.line);
        return;
      }
      case 'expr': this.eval(stmt.expr); return;
      case 'cout': {
        const text = stmt.items.map((e) => stringify(this.eval(e))).join('');
        this.output.push(text);
        return;
      }
      case 'if': {
        if (truthy(this.eval(stmt.cond))) this.execOne(stmt.then);
        else if (stmt.else) this.execOne(stmt.else);
        return;
      }
      case 'while': {
        let iterations = 0;
        while (truthy(this.eval(stmt.cond))) {
          if (++iterations > MAX_LOOP_ITERATIONS) throw new CodeQuestError('Loop iteration limit exceeded', stmt.line);
          this.tick(stmt.line);
          this.execOne(stmt.body);
        }
        return;
      }
      case 'for': {
        if (stmt.init) this.execOne(stmt.init);
        let iterations = 0;
        while (!stmt.cond || truthy(this.eval(stmt.cond))) {
          if (++iterations > MAX_LOOP_ITERATIONS) throw new CodeQuestError('Loop iteration limit exceeded', stmt.line);
          this.tick(stmt.line);
          this.execOne(stmt.body);
          if (stmt.update) this.execOne(stmt.update);
        }
        return;
      }
      case 'return': throw new ReturnSignal(stmt.value ? this.eval(stmt.value) : 0);
      case 'func': this.functions.set(stmt.name, stmt); return;
    }
  }

  private setTarget(target: Expr, value: Value, op: string, line: number): void {
    if (target.kind === 'var') {
      const current = this.lookup(target.name, line);
      const next = op === '=' ? value : this.binary(op.slice(0, -1), current, value, line);
      this.assign(target.name, next, line);
      return;
    }
    if (target.kind === 'index') {
      const arr = this.lookup(target.name, line);
      if (!Array.isArray(arr)) throw new CodeQuestError(`'${target.name}' is not an array`, line);
      const idx = Math.trunc(toNumber(this.eval(target.index), line));
      if (idx < 0 || idx >= arr.length) throw new CodeQuestError(`Array index ${idx} out of range`, line);
      const current = arr[idx];
      arr[idx] = op === '=' ? value : this.binary(op.slice(0, -1), current, value, line);
      return;
    }
    throw new CodeQuestError('Invalid assignment target', line);
  }

  private binary(op: string, left: Value, right: Value, line: number): Value {
    if (op === '+') {
      if (typeof left === 'string' || typeof right === 'string') return stringify(left) + stringify(right);
      if (Array.isArray(left) || Array.isArray(right)) return stringify(left) + stringify(right);
      return toNumber(left, line) + toNumber(right, line);
    }
    if (op === '-' || op === '*' || op === '/' || op === '%') {
      const a = toNumber(left, line), b = toNumber(right, line);
      if ((op === '/' || op === '%') && b === 0) throw new CodeQuestError('Division by zero', line);
      if (op === '-') return a - b;
      if (op === '*') return a * b;
      if (op === '/') return a / b;
      return a % b;
    }
    if (op === '==' || op === '!=') {
      const result = Array.isArray(left) || Array.isArray(right)
        ? stringify(left) === stringify(right)
        : left === right;
      return op === '==' ? result : !result;
    }
    if (op === '<' || op === '>' || op === '<=' || op === '>=') {
      const stringCompare = typeof left === 'string' && typeof right === 'string';
      const a = stringCompare ? left : toNumber(left, line);
      const b = stringCompare ? right : toNumber(right, line);
      if (op === '<') return a < b;
      if (op === '>') return a > b;
      if (op === '<=') return a <= b;
      return a >= b;
    }
    if (op === '&&') return truthy(left) && truthy(right);
    if (op === '||') return truthy(left) || truthy(right);
    throw new CodeQuestError(`Unsupported operator '${op}'`, line);
  }

  private eval(expr: Expr): Value {
    this.tick(expr.line);
    switch (expr.kind) {
      case 'literal': return expr.value;
      case 'var': return this.lookup(expr.name, expr.line);
      case 'index': {
        const arr = this.lookup(expr.name, expr.line);
        if (!Array.isArray(arr)) throw new CodeQuestError(`'${expr.name}' is not an array`, expr.line);
        const idx = Math.trunc(toNumber(this.eval(expr.index), expr.line));
        if (idx < 0 || idx >= arr.length) throw new CodeQuestError(`Array index ${idx} out of range`, expr.line);
        return arr[idx];
      }
      case 'binary': return this.binary(expr.op, this.eval(expr.left), this.eval(expr.right), expr.line);
      case 'unary': {
        if (expr.op === '++' || expr.op === '--' || expr.op === 'post++' || expr.op === 'post--') {
          const delta = expr.op.endsWith('++') ? 1 : -1;
          const postfix = expr.op.startsWith('post');
          const target = expr.expr;
          if (target.kind === 'var') {
            const current = toNumber(this.lookup(target.name, expr.line), expr.line);
            const next = current + delta;
            this.assign(target.name, next, expr.line);
            return postfix ? current : next;
          }
          throw new CodeQuestError('Increment requires a variable', expr.line);
        }
        const v = this.eval(expr.expr);
        if (expr.op === '!') return !truthy(v);
        if (expr.op === '-') return -toNumber(v, expr.line);
        return toNumber(v, expr.line);
      }
      case 'assignExpr': {
        const value = this.eval(expr.value);
        this.setTarget(expr.target, value, expr.op, expr.line);
        return value;
      }
      case 'call': {
        const args = expr.args.map((a) => this.eval(a));
        const fn = this.functions.get(expr.name);
        if (fn) {
          if (++this.depth > MAX_CALL_DEPTH) throw new CodeQuestError('Call depth limit exceeded', expr.line);
          this.scopes.push(new Map());
          fn.params.forEach((p, i) => this.scopes[this.scopes.length - 1].set(p.name, this.coerce(p.type, args[i] ?? 0, expr.line)));
          try {
            this.exec(this.bodyOf(fn), false);
            return 0;
          } catch (e) {
            if (e instanceof ReturnSignal) return e.value;
            throw e;
          } finally {
            this.scopes.pop();
            this.depth--;
          }
        }
        if (!this.api.allowed.has(expr.name)) throw new CodeQuestError(`Function '${expr.name}' is not available in this mission`, expr.line);
        return this.api.call(expr.name, args, expr.line);
      }
    }
  }
}

export function runProgram(program: Program, api: GameApi) {
  const interpreter = new Interpreter(api);
  interpreter.run(program);
  return {
    ok: true,
    errors: [] as Diagnostic[],
    output: interpreter.output,
    calls: interpreter.calls,
    steps: interpreter.steps,
  };
}
