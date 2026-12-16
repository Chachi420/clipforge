## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues on Chachi420/clipforge, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `CONTEXT.md` and `docs/adr/` at the repo root (created on demand). See `docs/agents/domain.md`.

### Track every gap

When you find something missing, broken, or promised but not built, however small, and you aren't fixing it in the current change, open a GitHub issue for it before you finish. Search open issues first, and include the evidence (`file:line` or the live URL) and what done looks like. Never put exploit details for an unfixed problem, secrets, or personal data in an issue. Tell the maintainer directly instead.

### Public copy must match the product

`tests/site-facts.test.ts` compares public pages with the code, and `npm run check:seo [url]` checks a running site. Run both after changing public pages. When a product rule changes, update the copy and the fact together.
