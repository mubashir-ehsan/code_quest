import type { Expr, Program, Stmt, Token } from '../types';
import { CodeQuestError } from '../types';

const TYPES = new Set(['int', 'float', 'double', 'char', 'bool', 'string', 'void', 'const', 'auto']);
const ASSIGN_OPS = new Set(['=', '+=', '-=', '*=', '/=', '%=']);

/** Recursive-descent parser for the documented educational C++ subset. */
export class Parser {
  private pos = 0;

  constructor(private readonly tokens: Token[]) {}

  private peek(): Token { return this.tokens[this.pos]; }
  private at(v: string): boolean { const t = this.peek(); return t.type !== 'eof' && t.value === v; }
  private isType(t: Token = this.peek()): boolean { return t.type === 'keyword' && TYPES.has(t.value); }
  private next(): Token { return this.tokens[this.pos++]; }
  private eat(v: string): boolean { if (this.at(v)) { this.pos++; return true; } return false; }
  private fail(message: string, token = this.peek()): never {
    throw new CodeQuestError(message, token.line);
  }
  private expect(v: string, message?: string): Token {
    if (!this.at(v)) this.fail(message ?? `Expected '${v}' but found '${this.peek().value || 'end of file'}'`);
    return this.next();
  }
  private ident(message = 'Expected an identifier'): Token {
    if (this.peek().type !== 'ident') this.fail(message);
    return this.next();
  }

  parseProgram(): Program {
    const body: Stmt[] = [];
    while (this.peek().type !== 'eof') {
      const t = this.peek();
      if (t.type === 'preproc' || t.type === 'using') { this.pos++; continue; }
      if (t.value === 'Unterminated comment' || t.value.startsWith('Unexpected character') || t.value.startsWith('Unterminated string')) {
        this.fail(t.value, t);
      }
      body.push(this.statement());
    }
    return { body };
  }

  private statement(): Stmt {
    const t = this.peek();
    if (this.eat(';')) return { kind: 'empty', line: t.line };
    if (this.at('{')) return this.block();
    if (this.at('if')) return this.ifStatement();
    if (this.at('for')) return this.forStatement();
    if (this.at('while')) return this.whileStatement();
    if (this.at('return')) return this.returnStatement();
    if (this.isType()) {
      // type identifier '(' => function declaration, otherwise variable declaration
      const save = this.pos;
      this.pos++;
      if (this.peek().type === 'ident' && this.tokens[this.pos + 1]?.value === '(') {
        this.pos = save;
        return this.functionDecl();
      }
      this.pos = save;
      return this.varDeclaration();
    }
    if (t.type === 'ident' && t.value === 'cout') return this.coutStatement();
    return this.expressionStatement();
  }

  private block(): Stmt {
    const line = this.expect('{').line;
    const body: Stmt[] = [];
    while (!this.at('}') && this.peek().type !== 'eof') body.push(this.statement());
    this.expect('}', "Expected '}' to close block");
    return { kind: 'block', line, body };
  }

  private varDeclaration(): Stmt {
    const typeToken = this.next();
    const nameToken = this.ident();
    let size: number | undefined;
    if (this.eat('[')) {
      const n = this.next();
      if (n.type !== 'number') this.fail('Array size must be a number', n);
      size = Number(n.value);
      this.expect(']');
    }
    let init: Expr | undefined;
    let list: Expr[] | undefined;
    if (this.eat('=')) {
      if (this.eat('{')) {
        list = [];
        while (!this.at('}')) {
          list.push(this.expression());
          if (!this.eat(',')) break;
        }
        this.expect('}');
      } else {
        init = this.expression();
      }
    }
    this.expect(';', "Expected ';' after variable declaration");
    return { kind: 'var', line: typeToken.line, type: typeToken.value, name: nameToken.value, size, init, list };
  }

  private functionDecl(): Stmt {
    const returnType = this.next().value;
    const name = this.ident().value;
    this.expect('(');
    const params: { type: string; name: string }[] = [];
    if (!this.at(')')) {
      do {
        if (!this.isType()) this.fail('Expected parameter type');
        const type = this.next().value;
        const pname = this.ident().value;
        params.push({ type, name: pname });
      } while (this.eat(','));
    }
    this.expect(')');
    const body = this.block();
    return { kind: 'func', line: body.line, name, returnType, params, body };
  }

  private coutStatement(): Stmt {
    const line = this.next().line;
    const items: Expr[] = [];
    while (this.eat('<<')) items.push(this.expression());
    if (!items.length) this.fail('cout needs at least one << expression');
    this.expect(';', "Expected ';' after cout statement");
    return { kind: 'cout', line, items };
  }

  private ifStatement(): Stmt {
    const line = this.next().line;
    this.expect('(');
    const cond = this.expression();
    this.expect(')');
    const then = this.statement();
    let elseBranch: Stmt | undefined;
    if (this.eat('else')) elseBranch = this.statement();
    return { kind: 'if', line, cond, then, else: elseBranch };
  }

  private whileStatement(): Stmt {
    const line = this.next().line;
    this.expect('(');
    const cond = this.expression();
    this.expect(')');
    return { kind: 'while', line, cond, body: this.statement() };
  }

  private forStatement(): Stmt {
    const line = this.next().line;
    this.expect('(');
    let init: Stmt | undefined;
    if (!this.at(';')) {
      if (this.isType()) init = this.varDeclaration();
      else init = this.expressionStatement();
    } else this.next();
    let cond: Expr | undefined;
    if (!this.at(';')) cond = this.expression();
    this.expect(';');
    let update: Stmt | undefined;
    if (!this.at(')')) {
      const updateLine = this.peek().line;
      update = { kind: 'expr', line: updateLine, expr: this.expression() };
    }
    this.expect(')');
    return { kind: 'for', line, init, cond, update, body: this.statement() };
  }

  private returnStatement(): Stmt {
    const line = this.next().line;
    let value: Expr | undefined;
    if (!this.at(';')) value = this.expression();
    this.expect(';', "Expected ';' after return");
    return { kind: 'return', line, value };
  }

  private expressionStatement(): Stmt {
    const line = this.peek().line;
    const expr = this.expression();
    this.expect(';', "Expected ';' after statement");
    return { kind: 'expr', line, expr };
  }

  /* ---------------- expressions ---------------- */

  private expression(): Expr { return this.assignment(); }

  private assignment(): Expr {
    const left = this.comparison();
    if (ASSIGN_OPS.has(this.peek().value)) {
      const op = this.next().value;
      const value = this.assignment();
      return { kind: 'assignExpr', line: left.line, target: left, op, value };
    }
    return left;
  }

  private comparison(): Expr {
    let left = this.additive();
    while (['==', '!=', '<', '>', '<=', '>='].includes(this.peek().value)) {
      const op = this.next().value;
      left = { kind: 'binary', line: left.line, op, left, right: this.additive() };
    }
    return left;
  }

  private additive(): Expr {
    let left = this.multiplicative();
    while (this.at('+') || this.at('-') || this.at('&&') || this.at('||')) {
      const op = this.next().value;
      left = { kind: 'binary', line: left.line, op, left, right: this.multiplicative() };
    }
    return left;
  }

  private multiplicative(): Expr {
    let left = this.unary();
    while (this.at('*') || this.at('/') || this.at('%')) {
      const op = this.next().value;
      left = { kind: 'binary', line: left.line, op, left, right: this.unary() };
    }
    return left;
  }

  private unary(): Expr {
    if (['!', '-', '+', '++', '--'].includes(this.peek().value)) {
      const op = this.next().value;
      return { kind: 'unary', line: this.peek().line, op, expr: this.unary() };
    }
    return this.primary();
  }

  private primary(): Expr {
    const t = this.peek();
    if (t.type === 'number') { this.pos++; return { kind: 'literal', line: t.line, value: Number(t.value) }; }
    if (t.type === 'string') { this.pos++; return { kind: 'literal', line: t.line, value: t.value }; }
    if (t.type === 'char') { this.pos++; return { kind: 'literal', line: t.line, value: t.value }; }
    if (t.value === 'true' || t.value === 'false') { this.pos++; return { kind: 'literal', line: t.line, value: t.value === 'true' }; }
    if (this.eat('(')) {
      const expr = this.expression();
      this.expect(')');
      return expr;
    }
    if (t.type === 'ident') {
      this.pos++;
      let expr: Expr;
      if (this.eat('(')) {
        const args: Expr[] = [];
        if (!this.at(')')) {
          do { args.push(this.expression()); } while (this.eat(','));
        }
        this.expect(')');
        expr = { kind: 'call', line: t.line, name: t.value, args };
      } else if (this.eat('[')) {
        const index = this.expression();
        this.expect(']');
        expr = { kind: 'index', line: t.line, name: t.value, index };
      } else {
        expr = { kind: 'var', line: t.line, name: t.value };
      }
      if (this.at('++') || this.at('--')) {
        const op = this.next().value;
        expr = { kind: 'unary', line: t.line, op: `post${op}`, expr };
      }
      return expr;
    }
    this.fail(`Unexpected token '${t.value || 'end of file'}' in expression`, t);
  }
}

export function parse(tokens: Token[]): Program {
  return new Parser(tokens).parseProgram();
}
