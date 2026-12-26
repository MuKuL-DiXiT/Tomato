---
name: code-review
description: Review a change before it is committed or merged. A checklist for correctness, security, readability and performance in this codebase.
---

# Code review

## When to use

Before every commit of your own, and when asked to review someone else's change.

## Steps

1. Read what the change is meant to do, then the diff, then the tests.
2. Go through the checklist. For each problem name the file, the line and an input that breaks.
3. Order findings by harm: wrong data, security, crash, then the rest.
4. Say what you did not check.

## Checklist

Correctness

- [ ] What happens if it runs twice, at the same time, or stops halfway?
- [ ] Side effects (jobs, events) happen after the commit.
- [ ] Errors are thrown or logged, never swallowed.

Security

- [ ] Role and ownership are checked on the server.
- [ ] No secret, token or personal data in code, logs or URLs.

Readability

- [ ] Rules are in services, SQL in repositories, HTTP in routes.
- [ ] Modules import each other only through `index.js`.
- [ ] Comments say why. No dead code, no option nobody uses.

Performance

- [ ] No query per row in a loop; use `getMany`, `inArray` or a join.
- [ ] A new query on `orders` or `offers` has an index.
- [ ] A location ping still never touches Postgres.

Project

- [ ] Contract unchanged, no constraint weakened, no test skipped.
- [ ] A new dependency is explained in DECISIONS.md.
- [ ] STATUS.md is up to date.

## Good finding

> `offers.service.ts`, `reject`: `releaseSlot` runs even when `repo.reject` matched no row. If the
> offer expires at the same moment the slot is released twice, and `riders.load` becomes too low.

## Bad finding

> The reject logic looks risky, consider refactoring.

## Verify

```bash
npm run verify
```
