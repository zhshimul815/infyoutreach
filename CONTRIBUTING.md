# Contributing to infyOutreach

Thanks for helping. infyOutreach is MIT-licensed and built in the open. Small, focused contributions land fastest.

## Before you start

- Check existing issues and PRs first — someone may already be working on it.
- For anything bigger than a bug fix or a docs change, open an issue describing the change before writing code, so the approach can be agreed first.
- Read `PLAN.md` for the product scope. Features outside that scope need a discussion first.

## Development setup

```bash
npm install
npm run dev
```

See `docs/install.md` for creating local D1/R2/Queues resources and the required secrets (`APP_SECRET`, `SETUP_TOKEN`).

## Checks that must pass

CI runs all of these on every push and PR. Run them locally before pushing:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Pull requests

- One topic per PR. Keep diffs reviewable.
- Describe what changed, why, and how you tested it. Use the PR template.
- Add or update tests for behaviour changes. A bug fix should include a test that fails without the fix.
- Update docs in the same PR when behaviour, config or provider setup changes.
- Do not commit secrets, `.env` files, real API keys, or exported user data. Ever.
- Do not add telemetry, analytics or phone-home calls. That is a product guarantee (see README), not a preference.

## Style

- TypeScript strict. Follow the existing code style; the linter is the authority.
- Plain, honest UI copy. No hype, no dark patterns, no fake urgency.
- Provider adapters implement the shared interface (`send`, `testConnection`, `getCapabilities`, optional `parseWebhook`). A new provider needs a guide under `docs/providers/` in the same PR.

## Reporting bugs and requesting features

Use the GitHub issue templates. For security vulnerabilities, follow `SECURITY.md` instead — never a public issue.
