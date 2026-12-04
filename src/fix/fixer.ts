import {
	type Element,
	firstToken,
	isNode,
	lastToken,
	leadingTriviaText,
	type Node,
	type Range,
	type Token,
	textRange,
	tokens,
	trailingTriviaText,
} from '../cst/nav';
import type { JsMutation } from '../runtime/api';
import { createMutation, factory } from '../runtime/api';

interface TokenEdit {
	token: Token;
	range: Range;
	prefix: string;
	suffix: string;
	/** Replacement text; `null` removes the token (with its trivia). */
	replacement: string | undefined | null;
}

export class FixConflictError extends Error {}

/**
 * Collects text-level edits for one diagnostic and compiles them into a
 * single Biome mutation (§4.6). Edits are expressed on nodes/tokens; they are
 * applied as token replacements (`IDENT` tokens carrying arbitrary text), so
 * trivia around the edited tokens is preserved.
 *
 * Overlapping edits throw {@link FixConflictError} (the harness reports it).
 */
export class Fixer {
	private readonly edits = new Map<number, TokenEdit>();
	private readonly removedNodes: { node: Node; range: Range }[] = [];

	private edit(token: Token, knownRange?: Range): TokenEdit {
		const range = knownRange ?? textRange(token);
		let e = this.edits.get(range.start);
		if (!e) {
			e = { token, range, prefix: '', suffix: '', replacement: undefined };
			this.edits.set(range.start, e);
		}
		return e;
	}

	/** Inserts `text` right before `el` (after its leading trivia). */
	insertTextBefore(el: Element, text: string): this {
		const tok = firstToken(el);
		if (!tok) throw new FixConflictError('insertTextBefore: element has no tokens');
		const e = this.edit(tok);
		e.prefix = e.prefix + text;
		return this;
	}

	/** Inserts `text` right after `el` (before its trailing trivia). */
	insertTextAfter(el: Element, text: string): this {
		const tok = lastToken(el);
		if (!tok) throw new FixConflictError('insertTextAfter: element has no tokens');
		const e = this.edit(tok);
		e.suffix = text + e.suffix;
		return this;
	}

	/** Replaces `el`'s text (trivia outside `el` is kept). */
	replaceText(el: Element, text: string): this {
		if (!isNode(el)) {
			const e = this.edit(el);
			if (e.replacement !== undefined) throw new FixConflictError('token replaced twice');
			e.replacement = text;
			return this;
		}
		const toks = tokens(el).filter((t) => t.kind !== 'EOF');
		if (toks.length === 0) throw new FixConflictError('replaceText: node has no tokens');
		// One range computation for the node; token ranges follow from trivia/text lengths.
		let offset = textRange(el).start;
		const ranges = toks.map((t, i) => {
			if (i > 0) offset += leadingTriviaText(t).length;
			const range = { start: offset, end: offset + t.text.length };
			offset = range.end + trailingTriviaText(t).length;
			return range;
		});
		const [first, ...rest] = toks as [Token, ...Token[]];
		const fe = this.edit(first, ranges[0]);
		if (fe.replacement !== undefined) throw new FixConflictError('token replaced twice');
		fe.replacement = text;
		rest.forEach((t, i) => {
			const e = this.edit(t, ranges[i + 1]);
			if (e.replacement !== undefined || e.prefix || e.suffix) throw new FixConflictError('overlapping edits');
			const isLast = i === rest.length - 1;
			// keep the last token's trailing trivia (comments after the node)
			e.replacement = isLast && trailingTriviaText(t) ? '' : null;
		});
		return this;
	}

	/**
	 * Removes a token's text. Its leading/trailing trivia (incl. comments) is
	 * kept; pass `{ trivia: true }` to drop the trivia as well.
	 */
	removeToken(tok: Token, { trivia = false }: { trivia?: boolean } = {}): this {
		const e = this.edit(tok);
		if (e.replacement !== undefined) throw new FixConflictError('token edited twice');
		e.replacement = trivia ? null : '';
		return this;
	}

	/** Removes a node and its leading/trailing trivia. */
	removeNode(node: Node): this {
		this.removedNodes.push({ node, range: textRange(node) });
		return this;
	}

	/** Removes a token or node, with trivia. */
	remove(el: Element): this {
		return isNode(el) ? this.removeNode(el) : this.removeToken(el);
	}

	get isEmpty(): boolean {
		return this.edits.size === 0 && this.removedNodes.length === 0;
	}

	/** Compiles the edits into a mutation on `root`. */
	toMutation(root: Node): JsMutation {
		const ranges = this.removedNodes.map((r) => r.range);
		for (let i = 0; i < ranges.length; i++) {
			for (let j = i + 1; j < ranges.length; j++) {
				const a = ranges[i] as Range;
				const b = ranges[j] as Range;
				if (a.start < b.end && b.start < a.end) throw new FixConflictError('overlapping node removals');
			}
		}
		for (const e of this.edits.values()) {
			for (const r of ranges) {
				if (e.range.start >= r.start && e.range.end <= r.end) {
					throw new FixConflictError('token edit inside a removed node');
				}
			}
		}
		const mutation = createMutation(root);
		for (const { node } of this.removedNodes) mutation.removeNode(node);
		for (const e of this.edits.values()) {
			if (e.replacement === null && !e.prefix && !e.suffix) {
				mutation.removeToken(e.token);
				continue;
			}
			const body = e.replacement === undefined ? e.token.text : (e.replacement ?? '');
			mutation.replaceToken(e.token, factory.token('IDENT', e.prefix + body + e.suffix));
		}
		return mutation;
	}
}
