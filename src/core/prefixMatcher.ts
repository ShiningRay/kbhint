/**
 * Prefix/chord matcher built as a trie over canonical key tokens.
 */
import { tokenId } from './keyCanonicalizer';
import { KeyHint, KeyToken } from './types';

interface TrieNode {
  children: Map<string, TrieNode>;
  hintIds: string[];
}

function createNode(): TrieNode {
  return { children: new Map(), hintIds: [] };
}

export type PrefixMatch =
  | { kind: 'none' }
  | { kind: 'exact'; hintIds: string[] }
  | { kind: 'prefix'; hintIds: string[]; nextTokenIds: string[] };

/**
 * Matches sequences of {@link KeyToken}s against a set of hints.
 *
 * - `exact`: the sequence completes at least one hint and has no children.
 * - `prefix`: the sequence is a strict prefix of at least one hint.
 * - `none`: no hint starts with the sequence.
 */
export class PrefixMatcher {
  private root: TrieNode = createNode();
  private hintsById = new Map<string, KeyHint>();

  constructor(hints: readonly KeyHint[] = []) {
    this.rebuild(hints);
  }

  rebuild(hints: readonly KeyHint[]): void {
    this.root = createNode();
    this.hintsById = new Map(hints.map((hint) => [hint.id, hint]));

    for (const hint of hints) {
      if (hint.sequence.length === 0) {
        continue;
      }
      let node = this.root;
      for (const token of hint.sequence) {
        const id = tokenId(token);
        let child = node.children.get(id);
        if (child === undefined) {
          child = createNode();
          node.children.set(id, child);
        }
        node = child;
      }
      if (!node.hintIds.includes(hint.id)) {
        node.hintIds.push(hint.id);
      }
    }
  }

  get size(): number {
    return this.hintsById.size;
  }

  getHint(id: string): KeyHint | undefined {
    return this.hintsById.get(id);
  }

  /** Resolve a sequence against the trie. */
  match(tokens: readonly KeyToken[]): PrefixMatch {
    let node: TrieNode | undefined = this.root;
    for (const token of tokens) {
      node = node.children.get(tokenId(token));
      if (node === undefined) {
        return { kind: 'none' };
      }
    }

    if (node.children.size > 0) {
      return {
        kind: 'prefix',
        hintIds: [...node.hintIds],
        nextTokenIds: [...node.children.keys()],
      };
    }

    if (node.hintIds.length > 0) {
      return { kind: 'exact', hintIds: [...node.hintIds] };
    }

    return { kind: 'none' };
  }

  /** All hints whose sequence starts with `tokens`. */
  hintsWithPrefix(tokens: readonly KeyToken[]): KeyHint[] {
    let node: TrieNode | undefined = this.root;
    for (const token of tokens) {
      node = node.children.get(tokenId(token));
      if (node === undefined) {
        return [];
      }
    }

    const collected: KeyHint[] = [];
    const visit = (current: TrieNode): void => {
      for (const id of current.hintIds) {
        const hint = this.hintsById.get(id);
        if (hint !== undefined) {
          collected.push(hint);
        }
      }
      for (const child of current.children.values()) {
        visit(child);
      }
    };
    visit(node);
    return collected;
  }

  /** The shortest hint starting with `tokens`, if any. */
  shortestHintWithPrefix(tokens: readonly KeyToken[]): KeyHint | undefined {
    return this.hintsWithPrefix(tokens).sort((a, b) => a.sequence.length - b.sequence.length)[0];
  }
}
