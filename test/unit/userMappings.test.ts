import { describe, expect, it } from 'vitest';
import { parseUserMappings } from '../../src/config/userMappings';

describe('parseUserMappings', () => {
  it('parses valid mappings with defaults', () => {
    const result = parseUserMappings([
      { keys: 'dd', label: '删除行', icon: 'trash' },
      { modes: ['Insert', 'Visual'], keys: ['<C-w>', 'v'], label: 'split' },
    ]);
    expect(result.errors).toEqual([]);
    expect(result.hints).toHaveLength(2);
    expect(result.hints[0].modes).toEqual(['Normal']);
    expect(result.hints[0].sequence.map((t) => t.key)).toEqual(['d', 'd']);
    expect(result.hints[1].modes).toEqual(['Insert', 'Visual']);
    expect(result.hints[1].icon).toBe('star');
  });

  it('defaults the label to the key sequence', () => {
    const result = parseUserMappings([{ keys: ['g', 'g'] }]);
    expect(result.hints[0].label).toBe('gg');
  });

  it('reports invalid entries', () => {
    const result = parseUserMappings([
      { keys: '' },
      { keys: 42 },
      { keys: 'x', modes: ['Nope'] },
    ]);
    expect(result.hints).toHaveLength(0);
    expect(result.errors).toHaveLength(3);
  });

  it('rejects non-arrays', () => {
    expect(parseUserMappings({}).errors[0]).toContain('must be an array');
    expect(parseUserMappings(undefined).errors).toEqual([]);
  });
});
