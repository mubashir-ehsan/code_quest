export type TokenType =
  | 'preproc' | 'using' | 'keyword' | 'ident' | 'number' | 'string' | 'char'
  | 'op' | 'punct' | 'eof';

export interface Token {
  type: TokenType;
  value: string;
  line: number;
  col: number;
}

export type Value = number | string | boolean | Value[];

export interface Diagnostic {
  line: number;
  message: string;
  severity: 'error' | 'warning';
}

export interface ApiCall {
  name: string;
  args: Value[];
  line: number;
}

export interface RunResult {
  ok: boolean;
  errors: Diagnostic[];
  output: string[];
  calls: ApiCall[];
  steps: number;
}

export class CodeQuestError extends Error {
  constructor(message: string, public line: number) {
    super(message);
    this.name = 'CodeQuestError';
  }
}

/* ---------------- AST ---------------- */

export type Stmt =
  | { kind: 'var'; line: number; type: string; name: string; size?: number; init?: Expr; list?: Expr[] }
  | { kind: 'assign'; line: number; target: Expr; op: string; value: Expr }
  | { kind: 'expr'; line: number; expr: Expr }
  | { kind: 'cout'; line: number; items: Expr[] }
  | { kind: 'if'; line: number; cond: Expr; then: Stmt; else?: Stmt }
  | { kind: 'for'; line: number; init?: Stmt; cond?: Expr; update?: Stmt; body: Stmt }
  | { kind: 'while'; line: number; cond: Expr; body: Stmt }
  | { kind: 'return'; line: number; value?: Expr }
  | { kind: 'block'; line: number; body: Stmt[] }
  | { kind: 'func'; line: number; name: string; returnType: string; params: { type: string; name: string }[]; body: Stmt }
  | { kind: 'empty'; line: number };

export type Expr =
  | { kind: 'literal'; line: number; value: Value }
  | { kind: 'var'; line: number; name: string }
  | { kind: 'binary'; line: number; op: string; left: Expr; right: Expr }
  | { kind: 'unary'; line: number; op: string; expr: Expr }
  | { kind: 'call'; line: number; name: string; args: Expr[] }
  | { kind: 'index'; line: number; name: string; index: Expr }
  | { kind: 'assignExpr'; line: number; target: Expr; op: string; value: Expr };

export interface Program {
  body: Stmt[];
}
