import type { Diagnostic, Expr, Program, Stmt } from '../types';

function walkExpr(expr: Expr, visit: (name: string, line: number) => void): void {
  switch (expr.kind) {
    case 'call':
      visit(expr.name, expr.line);
      expr.args.forEach((a) => walkExpr(a, visit));
      break;
    case 'binary': walkExpr(expr.left, visit); walkExpr(expr.right, visit); break;
    case 'unary': walkExpr(expr.expr, visit); break;
    case 'assignExpr': walkExpr(expr.target, visit); walkExpr(expr.value, visit); break;
    case 'index': walkExpr(expr.index, visit); break;
    default: break;
  }
}

function walkStmt(stmt: Stmt, visit: (name: string, line: number) => void): void {
  switch (stmt.kind) {
    case 'var': if (stmt.init) walkExpr(stmt.init, visit); stmt.list?.forEach((e) => walkExpr(e, visit)); break;
    case 'assign': walkExpr(stmt.target, visit); walkExpr(stmt.value, visit); break;
    case 'expr': walkExpr(stmt.expr, visit); break;
    case 'cout': stmt.items.forEach((e) => walkExpr(e, visit)); break;
    case 'if': walkExpr(stmt.cond, visit); walkStmt(stmt.then, visit); if (stmt.else) walkStmt(stmt.else, visit); break;
    case 'while': walkExpr(stmt.cond, visit); walkStmt(stmt.body, visit); break;
    case 'for':
      if (stmt.init) walkStmt(stmt.init, visit);
      if (stmt.cond) walkExpr(stmt.cond, visit);
      if (stmt.update) walkStmt(stmt.update, visit);
      walkStmt(stmt.body, visit);
      break;
    case 'return': if (stmt.value) walkExpr(stmt.value, visit); break;
    case 'block': stmt.body.forEach((s) => walkStmt(s, visit)); break;
    case 'func': walkStmt(stmt.body, visit); break;
    default: break;
  }
}

/** Validates the parsed program against the functions a mission exposes. */
export function validate(program: Program, allowed: Set<string>): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const defined = new Set<string>();
  for (const stmt of program.body) if (stmt.kind === 'func') defined.add(stmt.name);

  if (!defined.has('main')) {
    diagnostics.push({ line: 1, severity: 'error', message: 'Every program needs int main() { ... }' });
  }

  for (const stmt of program.body) {
    walkStmt(stmt, (name, line) => {
      if (!allowed.has(name) && !defined.has(name) && name !== 'cout') {
        diagnostics.push({
          line,
          severity: 'error',
          message: `Function '${name}' is not available in this mission. Check the available functions list.`,
        });
      }
    });
  }

  return diagnostics;
}
