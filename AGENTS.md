# xamsadine — agent rules (workspace stub, 2026-12-13)

Web app + **Convex backend source of truth** for xamsadine-mobile
(`convex/` here; mobile only copies `_generated/`). Daily protocol:
`loop.md`. Scholarly source of truth: `METHODOLOGY.md` — keep it in sync
with `convex/prompts.ts` (`buildCouncilSystemPrompt`) on any prompt change.

## Verify
- `npx tsc -b && npm run lint && npm test -- --run && npm run build`
  (`tsc -b`, not `tsc --noEmit`: the root tsconfig is a solution file
  with `files: []`, so plain `--noEmit` checks nothing)
- Node 26.x per `package.json` engines + CI (ignore older "Node 20+" docs).

## Rules
- Branch (`feat/ fix/ docs/ refactor/`) + PR; merge only when CI passes;
  never force-push `main`; never commit secrets (Convex env via
  `npx convex env set`). Schema changes must be backward-compatible.
- Known drift (seed): CONTRIBUTING demands strict TS/no-`any`, but
  `tsconfig.app.json` has `strict:false` and ESLint disables those rules —
  don't tighten casually in unrelated PRs; file it.
- After Convex changes: deploy backend, then re-copy `convex/_generated/`
  into `../xamsadine-mobile` in a separate mobile PR.
