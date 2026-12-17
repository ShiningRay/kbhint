/**
 * Minimal JSONC support: strips comments and trailing commas while leaving
 * string contents untouched.
 */
export function stripJsonComments(input: string): string {
  let output = '';
  let index = 0;
  let inString = false;
  let escaped = false;

  while (index < input.length) {
    const char = input[index];
    const next = input[index + 1];

    if (inString) {
      output += char;
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      index += 1;
      continue;
    }

    if (char === '"') {
      inString = true;
      output += char;
      index += 1;
      continue;
    }

    if (char === '/' && next === '/') {
      while (index < input.length && input[index] !== '\n') {
        index += 1;
      }
      continue;
    }

    if (char === '/' && next === '*') {
      index += 2;
      while (index < input.length && !(input[index] === '*' && input[index + 1] === '/')) {
        index += 1;
      }
      index += 2;
      continue;
    }

    output += char;
    index += 1;
  }

  return output;
}

export function stripTrailingCommas(input: string): string {
  let output = '';
  let index = 0;
  let inString = false;
  let escaped = false;

  while (index < input.length) {
    const char = input[index];

    if (inString) {
      output += char;
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      index += 1;
      continue;
    }

    if (char === '"') {
      inString = true;
      output += char;
      index += 1;
      continue;
    }

    if (char === ',') {
      let lookahead = index + 1;
      while (lookahead < input.length && /\s/.test(input[lookahead])) {
        lookahead += 1;
      }
      if (input[lookahead] === '}' || input[lookahead] === ']') {
        index += 1;
        continue;
      }
    }

    output += char;
    index += 1;
  }

  return output;
}

/** Parse a JSONC document. Throws a SyntaxError on invalid JSON. */
export function parseJsonc<T = unknown>(input: string): T {
  const withoutBom = input.replace(/^\uFEFF/, '');
  return JSON.parse(stripTrailingCommas(stripJsonComments(withoutBom))) as T;
}
