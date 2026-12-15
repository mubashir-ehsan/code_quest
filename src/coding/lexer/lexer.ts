import type { Token } from '../types';

const KEYWORDS = new Set([
  'int', 'float', 'double', 'char', 'bool', 'string', 'void',
  'if', 'else', 'for', 'while', 'return', 'true', 'false',
  'const', 'auto',
]);

const TWO_CHAR_OPS = new Set([
  '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '++', '--',
  '+=', '-=', '*=', '/=', '%=', '->',
]);

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  let col = 1;

  const push = (type: Token['type'], value: string, l = line, c = col) =>
    tokens.push({ type, value, line: l, col: c });

  const advance = (n = 1) => {
    for (let k = 0; k < n; k++) {
      if (source[i] === '\n') { line++; col = 1; } else col++;
      i++;
    }
  };

  while (i < source.length) {
    const ch = source[i];

    if (ch === '\n' || ch === '\r' || ch === ' ' || ch === '\t') { advance(); continue; }

    if (ch === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') advance();
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      const startLine = line, startCol = col;
      advance(2);
      let closed = false;
      while (i < source.length) {
        if (source[i] === '*' && source[i + 1] === '/') { advance(2); closed = true; break; }
        advance();
      }
      if (!closed) tokens.push({ type: 'eof', value: 'Unterminated comment', line: startLine, col: startCol });
      continue;
    }

    if (ch === '#') {
      const startLine = line, startCol = col;
      let value = '';
      while (i < source.length && source[i] !== '\n') { value += source[i]; advance(); }
      push('preproc', value.trim(), startLine, startCol);
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      const startLine = line, startCol = col;
      let value = '';
      advance();
      let closed = false;
      while (i < source.length) {
        if (source[i] === '\\') {
          const next = source[i + 1] || '';
          const escapes: Record<string, string> = { n: '\n', t: '\t', r: '\r', '0': '\0', '\\': '\\', '"': '"', "'": "'" };
          value += escapes[next] ?? next;
          advance(2);
          continue;
        }
        if (source[i] === quote) { advance(); closed = true; break; }
        value += source[i];
        advance();
      }
      if (!closed) tokens.push({ type: 'eof', value: 'Unterminated string literal', line: startLine, col: startCol });
      push(quote === '"' ? 'string' : 'char', value, startLine, startCol);
      continue;
    }

    if (/[0-9]/.test(ch)) {
      const startLine = line, startCol = col;
      let value = '';
      while (i < source.length && /[0-9.]/.test(source[i])) { value += source[i]; advance(); }
      push('number', value, startLine, startCol);
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      const startLine = line, startCol = col;
      let value = '';
      while (i < source.length && /[A-Za-z0-9_]/.test(source[i])) { value += source[i]; advance(); }
      if (value === 'using') {
        while (i < source.length && source[i] !== ';') advance();
        if (source[i] === ';') advance();
        push('using', 'using namespace std;', startLine, startCol);
      } else {
        push(KEYWORDS.has(value) ? 'keyword' : 'ident', value, startLine, startCol);
      }
      continue;
    }

    const two = source.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      push('op', two, line, col);
      advance(2);
      continue;
    }

    if ('+-*/%=<>!&|?:'.includes(ch)) { push('op', ch, line, col); advance(); continue; }
    if ('(){}[],;'.includes(ch)) { push('punct', ch, line, col); advance(); continue; }

    // Unknown characters are surfaced as an eof token with a diagnostic message.
    tokens.push({ type: 'eof', value: `Unexpected character '${ch}'`, line, col });
    advance();
  }

  tokens.push({ type: 'eof', value: '', line, col });
  return tokens;
}
