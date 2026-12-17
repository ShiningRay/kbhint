import { describe, expect, it } from 'vitest';
import { parseJsonc, stripJsonComments, stripTrailingCommas } from '../../src/config/jsonc';

describe('jsonc', () => {
  it('strips line and block comments', () => {
    const input = `{
      // a comment
      "a": 1, /* block */
      "b": "http://example.com//not-a-comment"
    }`;
    expect(JSON.parse(stripJsonComments(input))).toEqual({
      a: 1,
      b: 'http://example.com//not-a-comment',
    });
  });

  it('strips trailing commas only outside strings', () => {
    const input = '[1, 2, "x,", ]';
    expect(stripTrailingCommas(input)).toBe('[1, 2, "x," ]');
  });

  it('parses a JSONC document', () => {
    expect(
      parseJsonc<{ a: number; b: string[] }>(`{
        // comment
        "a": 1,
        "b": ["x", "y",],
      }`),
    ).toEqual({ a: 1, b: ['x', 'y'] });
  });

  it('throws on invalid JSON', () => {
    expect(() => parseJsonc('{ nope')).toThrow(SyntaxError);
  });
});
