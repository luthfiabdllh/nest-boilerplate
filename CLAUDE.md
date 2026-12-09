# Project conventions

NestJS 12 **modular monolith** (Hexagonal + CQRS per module), the backend pair of `next-boilerplate`. Architecture decisions and their reasons live in `docs/adr/` — read the relevant ADR before changing a foundation. These conventions are final unless the user approves a change.

NestJS 12 is newer than most training data: check https://docs.nestjs.com/llms.txt before using an API you are unsure about. Prisma is 7.x (`prisma.config.ts`, driver adapters, generated client in `src/generated/prisma`).

## Definition of done

```bash
npm run typecheck && npm run lint && npm run format:check && npm run arch:check && npm test
```

Also, with `docker compose up -d postgres-test`:

```bash
npm run test:int && npm run test:e2e
```

Run `npm run build` when touching `main.ts`, `app.factory.ts`, `nest-cli.json` or `tsconfig*.json`.

## Runtime

- Node 24 (`nvm use`), **ESM**: relative imports end in `.js`; use `import.meta.dirname`, never `__dirname`.
- Path aliases: `@core/*`, `@shared/*`, `@modules/*`, `@generated/*` (rewritten by `nest build`). Inside `src/shared` use relative imports.
- `.env` is loaded by `src/load-env.ts`, imported first in `main.ts`. Every variable is declared and validated in `src/core/config/env.ts` (and listed in `.env.example`). Read config through `AppConfig`: `config.get('PORT', { infer: true })`. Never read `process.env` elsewhere.
- Fastify adapter. Do not import Express types or middleware.

## Layout and dependency rules (enforced by `npm run arch:check`)

```
src/core      global infrastructure (config, database, context, http, logger, security, health)
src/shared    kernel: domain base classes, errors, pagination, rbac, contracts — no core/modules imports
src/modules   bounded contexts — never import another module
```

Inside a module:

| Layer            | Contains                                             | Must not import                          |
| ---------------- | ---------------------------------------------------- | ---------------------------------------- |
| `domain`         | aggregates, entities, domain events, repository port | Nest, Prisma, `src/core`, outer layers   |
| `application`    | commands/queries + handlers, other ports             | Prisma, `infrastructure`, `presentation` |
| `infrastructure` | Prisma repositories + mappers, external adapters     | —                                        |
| `presentation`   | controllers, Zod request/response schemas            | `infrastructure`, Prisma                 |

- Controllers only dispatch `CommandBus` / `QueryBus`. One use case = one command/query + one handler.
- **Cross-module communication** only through the buses or outbox events. Contracts (command/query classes and result types) live in `src/shared/contracts/<module>/` and are plain data — no domain classes.
- Do not rely on a cross-module command joining the caller's transaction: call it after commit, or react to an outbox event.

## Database

- Each module owns one PostgreSQL schema: models declare `@@schema("<module>")` and `@@map("<snake_case>")`. No `@relation` across schemas — reference other modules by id. A module's repositories touch only its own models.
- Repositories inject `TransactionHost<PrismaTransactionalAdapter>` and use `txHost.tx`; command handlers that write are `@Transactional()`.
- Business tables: UUID v7 ids created in the domain (`newId()`), `version` for optimistic locking, `created_by`/`updated_by` from `RequestContext`, soft delete via `deleted_at` filtered centrally (ADR 0008).
- Never run `prisma migrate reset` or other destructive commands against a database without the user's explicit consent. Tests apply migrations with `prisma migrate deploy` and clean only the tables they touch.

## HTTP contract (ADR 0006)

- Every route is `/v1/...` unless `VERSION_NEUTRAL` (health, JWKS, metrics — also `@RawResponse()`).
- Return plain data, `Paginated.of(...)` or `CursorPage`; the envelope `{ success, data, meta? }` is added by `EnvelopeInterceptor`. Never build envelopes by hand.
- Validate with Zod through the route decorators: `@Body({ schema })`, `@Query({ schema })`, `@Param('id', { schema })`. Swagger picks the schemas up automatically. Zod v4: `z.email()`, `error.issues`.
- Expected failures: throw `DomainError` subclasses with a code from `src/shared/errors/error-codes.ts` (add new codes there; never rename one). The filter maps `kind` → HTTP status. Unexpected errors become 500 `INTERNAL_ERROR` without leaking messages.
- RBAC: `src/shared/rbac/rbac.ts` must stay identical to next-boilerplate `src/lib/rbac.ts` — change both together.

## Testing (Vitest)

- Unit `src/**/*.spec.ts`: domain and handlers with in-memory fakes — no database.
- Integration `src/**/*.int-spec.ts`: Prisma repositories and infrastructure against `DATABASE_URL_TEST`.
- E2E `test/**/*.e2e-spec.ts`: boot the real app with `createTestApp()` and call `app.inject()`.
- Set `TEST_LOG_LEVEL=debug` to see app logs in integration/e2e runs.

## Git

Conventional Commits (`feat(users): ...`, `fix(auth): ...`) — enforced by commitlint; release-please builds the changelog from them.
