# Developing rules

This plugin reimplements `eslint-plugin-testing-library` rules natively against Biome's
CST and semantic model. **Behavioural parity** with upstream (baseline `6f5c603`) is
enforced by replaying the 17,191 extracted upstream RuleTester cases through the real
Biome CLI. Code-level similarity with upstream is _not_ a goal.

## Layout

| Path                                    | What                                                                                         |
| --------------------------------------- | -------------------------------------------------------------------------------------------- |
| `src/runtime/api.ts`                    | The only import of `@biomejs/runtime/plugin`                                                 |
| `src/runtime/define.ts`                 | `RuleSpec`, `RuleContext`, `instantiateRule` (root visit → `FileContext`, gating, report)    |
| `src/cst/kinds.ts`                      | Module-level `nodeKinds()` sets. Always test kinds with `SET.has(node)`                      |
| `src/cst/nav.ts`                        | Navigation helpers (ESTree-equivalent parent, identifiers, chains, literals, tokens, ranges) |
| `src/semantic/origin.ts`                | Binding resolution: `bindingOf`, `origin` (import/require description), `initializerOf`      |
| `src/testing-library/file-context.ts`   | Per-file facts: TL imports/requires, settings, upstream `findImportSpecifier`                |
| `src/testing-library/detector.ts`       | Upstream detection helpers (`isSyncQuery`, `isAsyncUtil`, `isRenderUtil`, …) over CST nodes  |
| `src/fix/fixer.ts`                      | Text-level fix builder compiled into one Biome mutation                                      |
| `src/rules/<upstream-name>.ts`          | One rule per file. Registry: `src/rules/index.ts`                                            |
| `tests/fixtures/upstream/<rule>.json`   | Extracted upstream cases + golden diagnostics + fix-point outputs (generated, never edit)    |
| `tests/fixtures/deviations/<rule>.json` | Reviewed exceptions (§7.4 of PLAN.md), one JSON array per rule                               |
| `tests/harness/`                        | Batched Biome harness, vitest integration, CLI                                               |

## Implementing a rule

1. Read upstream `../eslint-plugin-testing-library/src/rules/<rule>.ts` and its tests
   `tests/rules/<rule>.test.ts` to understand the _behaviour_.
2. The stub in `src/rules/<rule>.ts` already has the exact upstream metadata (messages,
   schema, defaults, presets). Fill in `visit` (node kinds) and `create`, then remove
   `pending: true`. Keep messages verbatim.
3. `create(context)` runs on the root visit of every file (before any other node, V25) and
   returns the visitor called with every node of the `visit` kinds, in source pre-order.
   Whole-file analysis (upstream `Program:exit`) is done inside `create` with
   `root.descendants(SET)` / `root.walk(SET, enter, exit)`, or lazily with the semantic
   model (references are known up front).
4. If the rule can only report when some name appears in the file (`waitFor`, `fireEvent`, a
   query's `By`), declare `triggers({ options, settings })`: files whose text contains none
   of them skip the rule after the root visit (see `src/testing-library/triggers.ts`). List
   every name the rule's reports can depend on, including original names of renamed imports
   and configured settings (`custom-renders`); files with escapes always run. The
   real-world differential (`tools/real-world/run.ts`) must not change.
5. `context` gives `options` (defaults deep-merged like typescript-eslint), `settings`,
   `detector`, `file` (`FileContext`), `model` (`SemanticModel`), `root`, `filePath`,
   and `report({ node, messageId, data, fix })`.
6. Run the parity loop until there are no unexpected failures:

   ```sh
   node tests/harness/cli.ts <rule> --show=10          # summary + first 10 failures
   node tests/harness/cli.ts <rule> --ids=invalid/12    # specific cases
   node tests/harness/cli.ts <rule> --filter=waitFor    # cases whose code contains text
   node tools/cst-dump.mjs 'await screen.findByText("x")'   # see the CST of a snippet
   ```

   Diagnostics must match **exactly** (message, start and end line/column). Fix outputs
   are compared after `biome format` of both sides (fix-point output, like ESLint
   `verifyAndFix`). Cases listed in `tests/fixtures/invalid-js.json` can't be parsed by
   Biome (plugins don't run) and are excluded automatically.
7. Add `tests/rules/<rule>.test.ts`:

   ```ts
   import rule from '../../src/rules/<rule>.ts';
   import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

   describeUpstreamRule(rule.name);
   new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', { valid: [...], invalid: [...] });
   ```

   Biome-specific cases (per-rule definition of done): script vs module (`require`),
   parenthesised and TS-wrapped expressions (`as`, `!`, `satisfies`), optional chaining,
   comments inside fixed regions, shadowed bindings, hoisted declarations, and a test for
   every `improvement` deviation. Run it with `npx vitest run tests/rules/<rule>.test.ts`.
8. Docs pages (`docs/rules/<rule>.md`) are generated by `tools/generate.ts` from upstream's
   rationale/examples plus Biome configuration and suppression sections. Put any
   Biome-specific behaviour notes (deviations, improvements) in the rule spec's `notes`
   field so the generator includes them.

## ESTree vs CST cheat sheet

| ESTree (upstream)                       | Biome CST                                                                                                                                                                                      | Helper                                         |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `Identifier` (expression)               | `JS_IDENTIFIER_EXPRESSION > JS_REFERENCE_IDENTIFIER`                                                                                                                                           | `asIdentifier(expr)`, `exprOf(ident)`          |
| `Identifier` (member property)          | `JS_STATIC_MEMBER_EXPRESSION.member` = `JS_NAME`                                                                                                                                               | `memberProperty`, `staticMemberName`           |
| `Identifier` (declaration)              | `JS_IDENTIFIER_BINDING`                                                                                                                                                                        |                                                |
| `Identifier` (object key)               | `JS_LITERAL_MEMBER_NAME` (token `IDENT`)                                                                                                                                                       | `identName`                                    |
| `node.parent`                           | parent skipping lists, parens, `JS_CALL_ARGUMENTS`, `JS_INITIALIZER_CLAUSE`, `JS_IDENTIFIER_EXPRESSION`                                                                                        | `esParent(node)`                               |
| `MemberExpression`                      | `JS_STATIC_MEMBER_EXPRESSION` / `JS_COMPUTED_MEMBER_EXPRESSION`                                                                                                                                | `MEMBER`, `memberObject`, `memberPropertyName` |
| `ChainExpression`                       | none (optional chaining is a token on member/call)                                                                                                                                             | —                                              |
| parenthesised expr                      | `JS_PARENTHESIZED_EXPRESSION` (ESTree has none)                                                                                                                                                | `unwrapParens`                                 |
| `TSAsExpression`, `TSNonNullExpression` | `TS_AS_EXPRESSION`, `TS_NON_NULL_ASSERTION_EXPRESSION` (exist in both)                                                                                                                         | `unwrapExpression` strips them too             |
| `CallExpression.arguments`              | `JS_CALL_EXPRESSION.arguments.args`                                                                                                                                                            | `callArgs(call)` (parens stripped)             |
| `VariableDeclarator.init`               | `declarator.initializer?.expression`                                                                                                                                                           |                                                |
| `BlockStatement` (function body)        | `JS_FUNCTION_BODY` / `JS_BLOCK_STATEMENT`                                                                                                                                                      | `BLOCK`, `bodyStatements`                      |
| `VariableDeclaration`                   | `JS_VARIABLE_STATEMENT > JS_VARIABLE_DECLARATION > JS_VARIABLE_DECLARATOR_LIST`                                                                                                                |                                                |
| `Literal` (string)                      | `JS_STRING_LITERAL_EXPRESSION`                                                                                                                                                                 | `stringValue`, `isStringNode`                  |
| `Property` in object                    | `JS_PROPERTY_OBJECT_MEMBER` / `JS_SHORTHAND_PROPERTY_OBJECT_MEMBER`                                                                                                                            |                                                |
| `ObjectPattern`                         | `JS_OBJECT_BINDING_PATTERN` (+ `_PROPERTY` / `_SHORTHAND_PROPERTY`)                                                                                                                            |                                                |
| Report location                         | report the CST element equivalent to upstream's ESTree node: the identifier/name node for identifiers, the inner node rather than its parentheses, a token where upstream's range is one token |                                                |

Notes:

- Nodes have **no stable identity** and no ranges (V12). Navigate _from_ nodes you hold.
  `textRange(el)` / `sameNode(a, b)` / `isWithin(a, b)` compute ranges from trivia and text
  lengths; they're correct but not cheap (walks ancestors) — avoid them in hot paths.
- `node.text` is trimmed of leading/trailing trivia. Comments are trivia on tokens.
- Prefer kind sets (`CALL.has(n)`) over `n.kind === '…'` comparisons in hot paths.
- Cast through `AnyNode` for dynamic field access after a kind check when TS can't narrow.

## Detection semantics

`Detector` mirrors upstream's helpers. Aggressive Reporting is kept exactly: with no
`utils-module` setting, anything matching by name is reported. Origin checks
(`isNodeComingFromTestingLibrary`, `isPotentialTestingLibraryFunction`) resolve the chain
root through its **semantic binding** (`origin()`), rather than upstream's first-import name
matching. Upstream's order-dependent tracking (wrapper names collected during traversal, etc.)
should be reimplemented with bindings: resolve the callee → declaration → analyse it.
Differences from upstream that are more correct are `improvement` deviations.

## Fixes

```ts
report({ node, messageId, data, fix: (fixer) => fixer.insertTextBefore(call, 'await ') });
```

`Fixer` operations: `insertTextBefore(el, text)`, `insertTextAfter(el, text)`,
`replaceText(el, text)` (trivia outside `el` kept), `removeToken(tok)` (keeps trivia, like
ESLint's `fixer.remove`), `removeNode(node)` (drops its trivia), `remove(el)`.
Several edits per diagnostic are merged per token; overlapping edits throw
`FixConflictError`, which the harness reports. Biome applies fixes to a fix point,
re-linting after each round, so fixes must be idempotent: the fixed code must not be
reported again in the same way. Fix kind is `unsafe` by default.

Moving statements: `removeNode(statement)` and `insertTextAfter(target, '\n' + indentationOf(target) + text)`.
Carry comments over explicitly (`leadingTriviaText`, `token.leadingComments()`).

## Deviations

Only when the native behaviour is deliberately different (§7.4): add an entry to
`tests/fixtures/deviations/<rule>.json` (a JSON array, one file per rule):

```json
{
	"rule": "<rule>",
	"caseId": "<rule>/invalid/12",
	"category": "improvement",
	"reason": "…",
	"testRef": "tests/rules/<rule>.test.ts: <case name>"
}
```

Categories: `improvement` (needs a Biome-specific test of the new behaviour), `location`
(no equivalent CST node/token exists), `fix-shape` (equivalent fix, different structure;
needs a test), `upstream-bug` (link). Messages always stay verbatim. A listed case that
starts passing fails CI (stale entry). The target is ≥ 98 % of cases passing unmodified.

## Packaging

`node tools/generate.ts` (part of `pnpm build`; CI runs `pnpm generate:check`) derives everything published from the
rule specs:

- `src/entries/rules/<name>.ts`: one rule per file (Biome registers every export of a plugin file). Preset entries
  that carry options become variants named `<biomeName>.<variant>` (`noDomImport.react`,
  `awaitAsyncEvents.allModules`); add a name to `VARIANT_NAMES` in the generator for non-string options.
- `biome-manifest.json`: the manifest rule names and the six framework presets.
- `docs/rules/<rule>.md`: Biome configuration and suppression, the spec's `notes`, and the upstream rule docs
  vendored in `tools/extract-upstream/docs` (refreshed by `pnpm extract`).
- The rules tables in `README.md` and `docs/migrating-from-eslint.md`, and `src/cli/rule-map.json` for the CLI.

`tsdown` bundles each rule entry on its own (minified, no shared chunks) to `dist/rules/`, plus `dist/factory.js`
and `dist/cli.js`. `pnpm size` enforces the per-rule budget. `tests/package.test.ts` checks the manifest and presets
against upstream, re-asserts V18/V25, and lints with the packed tarball in npm and pnpm layouts.
