## Summary
<!-- What changed and why? Link the issue with "Fixes #123" so the board updates automatically. -->

## Type of change
- [ ] Bug fix
- [ ] Feature / UX improvement
- [ ] Help Centre / documentation
- [ ] Infrastructure / refactor

## Checklist
- [ ] Targeted against `staging` (never straight to `main`)
- [ ] Verified against `docs/engineering/standards/` and real running UI
- [ ] User-facing copy uses Kanvise vocabulary (`Student`, `Course`, `Lesson`, `Homework`, `Quiz`, `Lesson summary`)
- [ ] Tested on phone and desktop widths (if UI changed)
- [ ] **Help Centre check:** If this PR changes visible buttons, labels, or flows, affected `/help` articles were updated (or a `[Help]` issue was opened) and `web/src/content/help/help.test.ts` passes
- [ ] `npm run type-check --workspace=web` and relevant unit tests pass
