# Tomato: guide for contributors and AI models

Real-time food delivery dispatch. One TypeScript deployable: Fastify API, BullMQ workers, SSE
tracking and a React frontend. Postgres is the source of truth.

## Commands

- `npm run verify`: format check, lint, typecheck, tests, build. Run it before every commit.
- `npm run format`: fix formatting.
- `npm run dev`: API and workers with reload.

## Rules

- Business rules live in services. Modules import each other only through `index.ts`.
- Guarantees come from Postgres constraints and transactions.
- Never weaken a constraint, delete or skip a test to make it pass, or change the public contract.
- Read STATUS.md first and update it last.
