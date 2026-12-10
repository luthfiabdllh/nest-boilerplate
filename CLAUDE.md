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

Run `npm run build` when touching `main.ts`, `instrumentation.ts`, `app.factory.ts`, `nest-cli.json` or `tsconfig*.json`, and `docker build .` when touching the `Dockerfile`, dependencies or `prisma/schema.prisma` generator settings.

## Runtime

- Node 24 (`nvm use`), **ESM**: relative imports end in `.js`; use `import.meta.dirname`, never `__dirname`.
- Path aliases: `@core/*`, `@shared/*`, `@modules/*`, `@generated/*` (rewritten by `nest build`). Inside `src/shared` use relative imports.
- `.env` is loaded by `src/load-env.ts`, imported first in `main.ts`. Every variable is declared and validated in `src/core/config/env.ts` (and listed in `.env.example`). Read config through `AppConfig` (import from `@core/config/app-config.js`): `config.get('PORT', { infer: true })`. Never read `process.env` elsewhere.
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

### Adding a module (e.g. `products`)

Start with the generator: `npm run g:module -- product products` scaffolds every layer, wires `AppModule`, `rbac.ts`, `schema.prisma`, error codes and test cleanup; then `npm run db:migrate`. Extend from there. `src/modules/users` is the full reference module (invitations, cross-module contracts). The steps the generator follows:

1. `prisma/schema.prisma`: add `"products"` to `datasource.schemas`, models with `@@schema("products")`, `@@map(...)`, `version`, `created_by`/`updated_by`, `deleted_at`. Create the migration (`npm run db:migrate`, or `prisma migrate diff ... --script` into a new folder) and add partial unique indexes as SQL (Prisma ignores them — no drift).
2. `domain/`: aggregate extending `AggregateRoot` (records events with `createDomainEvent`), errors extending `DomainError`, repository port + symbol token.
3. `src/shared/contracts/products/`: events (`ProductEvents` topics + payload types) and any command/query other modules need.
4. `application/`: one command/query + handler per use case (`@Transactional()` on writing handlers), read-model port for queries, DTO mapper.
5. `infrastructure/`: Prisma repository (`withoutDeleted()`, version-checked `updateMany`, `events.publish(aggregate.pullEvents())`), read model, mappers.
6. `presentation/`: Zod schemas (named response schemas with `.meta({ id })`), controller with `@RequirePermissions(...)` and `@ApiEnvelope(...)` on every route.
7. `<name>.module.ts` registering handlers and adapters; import it in `app.module.ts`.
8. `src/shared/rbac/rbac.ts` (+ next-boilerplate) for new permissions; `AUDITED_TOPICS` in the audit module for events worth auditing; `test/utils/database.ts` for new tables.
9. Tests: domain + handler unit tests with in-memory fakes in `<module>/testing/`, a `*.int-spec.ts` for the Prisma adapters, e2e for the HTTP contract.

## Security

- Every route requires `Authorization: Bearer <access token>` unless `@Public()`. `@RequirePermissions('x:y')` adds RBAC; `@CurrentActor()` gives `{ userId, role, sessionId }`.
- The guard verifies tokens through the `ACCESS_TOKEN_VERIFIER` port (`src/core/security/access-token-verifier.ts`), provided by the `auth` module. Core never imports modules.
- The `auth` module implements that port (`JwtAccessTokens`): RS256 JWT + an active-session check per request. Session revocation is the way to end access immediately — `RevokeUserSessionsCommand` (contract) after your own commit.
- Auth flows that must persist state AND fail (wrong password → lockout counter, refresh reuse → revocation) do the write in a `@Transactional()` method and throw after it returns, so the write commits.
- Cross-module sign-up (`users` creates the profile, `auth` the credential) compensates with `DeleteUserAccountCommand` when the second step fails.
- Every sign-in path (password, OAuth, future providers) ends in `SignInFlow.afterFirstFactor()`, which applies 2FA / forced 2FA setup / trusted devices. Never start a session for a first factor directly.
- Secrets stored in the database (2FA secrets) go through `FieldEncryption` (core); never store them in plain text. One-time tokens and codes are stored as hashes only.
- OAuth providers implement `OAuthProvider` (application port) and are registered in `OAUTH_PROVIDERS`; tests replace `GoogleOAuthProvider` via `createTestApp(..., { overrides })`.
- Rate limits: `@ThrottlePolicy('auth' | 'email' | 'refresh')` (`src/core/security/throttle-policy.ts`) on public auth endpoints, per IP, on top of account lockout. Limits come from `THROTTLE_AUTH_LIMIT` / `THROTTLE_EMAIL_LIMIT` / `THROTTLE_REFRESH_LIMIT` (defaults 10 / 5 / 30 per minute; raised only for E2E environments). e2e tests use `nextIp()` as `remoteAddress` so limits don't leak between tests.
- Guards only protect HTTP routes. Command handlers that enforce business rules (e.g. "cannot delete yourself") receive the actor id in the command.

## Events, outbox and email

- Domain events → `OutboxEventPublisher.publish()` from the repository, inside the transaction. Topics: `<module>.<event>` (constants in `src/shared/contracts/<module>/`).
- Consumers: `@OnOutboxMessage(topic, { consumer: 'stable-name' })` on a provider in the consuming module's `infrastructure/`; they receive `IntegrationEvent<Payload>`. Delivery is at least once:
  - database effects → wrap in `OutboxConsumerTransaction.processOnce(ctx, work)` (exactly once);
  - external effects (email, HTTP) → must be idempotent; pass `ctx.message.id` as the idempotency key.
- Never put secrets in events except where a consumer needs them (invitation token); the audit mapper redacts keys matching `token|password|secret|code`.
- Security-critical reactions (revoking sessions) run synchronously via `CommandBus`, not via the outbox.
- Emails: a React Email component + `Mailable` class in `src/modules/notifications/infrastructure/mail/`, sent with `Mailer.send(MailClass, { to, data })` from a consumer. Links point to the frontend (`APP_URL`).

## Observability

- `src/instrumentation.ts` starts OpenTelemetry and Sentry and is loaded with `node --import` (start:prod, Docker) — it must stay free of app imports. It is the one place allowed to read `process.env` directly.
- HTTP and database calls are traced automatically. Wrap other work (consumers, jobs) in `withSpan()`; report unexpected errors with `reportError()` (both in `src/core/observability/tracing.ts`). Business metrics: register on `MetricsService.registry`.
- Metrics are served on METRICS_PORT, never on the API port.

## Database

- Each module owns one PostgreSQL schema: models declare `@@schema("<module>")` and `@@map("<snake_case>")`. No `@relation` across schemas — reference other modules by id. A module's repositories touch only its own models.
- Repositories inject `TransactionHost<PrismaTransactionalAdapter>` and use `txHost.tx`; command handlers that write are `@Transactional()`.
- Business tables: UUID v7 ids created in the domain (`newId()`), `version` for optimistic locking, `created_by`/`updated_by` from `RequestContext`, soft delete via `deleted_at` filtered centrally (ADR 0008).
- Retention (ADR 0010): soft-deleted users are purged after `PURGE_DELETED_AFTER_DAYS` and `users.user-purged` is published. **A module that stores per-user data must consume `users.user-purged` and delete it** (see `auth`'s `UserAuthDataEraser`).
- Never run `prisma migrate reset` or other destructive commands against a database without the user's explicit consent. Tests apply migrations with `prisma migrate deploy` and clean only the tables they touch.

## HTTP contract (ADR 0006)

- Every route is `/v1/...` unless `VERSION_NEUTRAL` (health, JWKS, metrics — also `@RawResponse()`).
- Return plain data, `Paginated.of(...)` or `CursorPage`; the envelope `{ success, data, meta? }` is added by `EnvelopeInterceptor`. Never build envelopes by hand.
- Validate with Zod through the route decorators: `@Body({ schema })`, `@Query({ schema })`, `@Param('id', { schema })`. Swagger picks the schemas up automatically. Zod v4: `z.email()`, `error.issues`.
- Expected failures: throw `DomainError` subclasses with a code from `src/shared/errors/error-codes.ts` (add new codes there; never rename one). The filter maps `kind` → HTTP status. Unexpected errors become 500 `INTERNAL_ERROR` without leaking messages.
- RBAC: `src/shared/rbac/rbac.ts` must stay identical to next-boilerplate `src/lib/rbac.ts` — change both together.
- **Contract snapshot:** after changing routes, schemas, RBAC or error codes run `npm run openapi:export` and commit `openapi.json` (CI fails when it is stale). It carries `x-rbac` and `x-error-codes`; next-boilerplate copies it (`npm run contract:pull`) and checks itself against it (`npm run contract:check`).

## Testing (Vitest)

- Unit `src/**/*.spec.ts`: domain and handlers with in-memory fakes — no database.
- Integration `src/**/*.int-spec.ts`: Prisma repositories and infrastructure against `DATABASE_URL_TEST`.
- E2E `test/**/*.e2e-spec.ts`: boot the real app with `createTestApp()` and call `app.inject()`.
- Set `TEST_LOG_LEVEL=debug` to see app logs in integration/e2e runs.
- In integration/e2e the outbox relay is off and mail goes to memory: call `flushOutbox(app)` to deliver events, `mailbox(app).assertSent({ to })` to check emails, `bearer('admin', userId)` for a test token (fake verifier; `createTestApp({}, { realAuth: true })` + `createAccount()` / `login()` from `test/utils/accounts.ts` for real tokens), `cleanDatabase(app)` in `beforeEach`, `inTransaction(app, fn)` to call repositories directly.
- `@Transactional()` is a no-op in unit tests (`test/setup/unit.ts`).

## Git

Conventional Commits (`feat(users): ...`, `fix(auth): ...`) — enforced by commitlint; release-please builds the changelog from them.
