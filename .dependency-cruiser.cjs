/**
 * Architecture rules — `npm run arch:check` (runs in CI).
 *
 *   src/core     global infrastructure      → may import shared, never modules
 *   src/shared   kernel + contracts         → may import nothing from core/modules
 *   src/modules  bounded contexts           → may import core, shared; never another module
 *
 * Inside a module (hexagonal):
 *   domain          pure TypeScript         → no Nest, no Prisma, no outer layers
 *   application     use cases (CQRS)        → no infrastructure / presentation, no Prisma
 *   infrastructure  adapters (Prisma, ...)  → implements domain/application ports
 *   presentation    controllers, schemas    → talks to the CommandBus / QueryBus
 *
 * @type {import('dependency-cruiser').IConfiguration}
 */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular dependencies make modules impossible to extract or test in isolation.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'no-cross-module-imports',
      severity: 'error',
      comment:
        'Modules talk through the CommandBus/QueryBus/outbox with contracts in src/shared/contracts — never by importing each other.',
      from: { path: '^src/modules/([^/]+)/' },
      to: { path: '^src/modules/([^/]+)/', pathNot: '^src/modules/$1/' },
    },
    {
      name: 'core-not-to-modules',
      severity: 'error',
      comment:
        'Core is generic infrastructure; modules plug into it (e.g. through ports), not the other way round.',
      from: { path: '^src/core/' },
      to: { path: '^src/modules/' },
    },
    {
      name: 'shared-is-a-leaf',
      severity: 'error',
      comment: 'The shared kernel must not depend on infrastructure or on modules.',
      from: { path: '^src/shared/' },
      to: { path: '^src/(core|modules)/' },
    },
    {
      name: 'contracts-are-plain-data',
      severity: 'error',
      comment:
        'Cross-module contracts become network payloads after an extraction: no domain classes inside them.',
      from: { path: '^src/shared/contracts/' },
      to: { path: '/domain/' },
    },
    {
      name: 'domain-is-pure',
      severity: 'error',
      comment: 'The domain layer is framework-free TypeScript.',
      from: { path: '/domain/' },
      to: {
        path: [
          '/(application|infrastructure|presentation)/',
          '^src/core/',
          '^src/generated/',
          'node_modules/(@nestjs|@prisma|prisma|nestjs-cls|@nestjs-cls|fastify)',
        ],
      },
    },
    {
      name: 'application-has-no-adapters',
      severity: 'error',
      comment: 'Use cases depend on ports, not on Prisma or HTTP.',
      from: { path: '/application/' },
      to: {
        path: [
          '/(infrastructure|presentation)/',
          '^src/generated/',
          'node_modules/(@prisma|prisma|fastify)',
        ],
      },
    },
    {
      name: 'presentation-not-to-infrastructure',
      severity: 'error',
      comment: 'Controllers dispatch commands/queries; they never reach into repositories.',
      from: { path: '/presentation/' },
      to: { path: ['/infrastructure/', '^src/generated/'] },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^src/generated/|\\.spec\\.ts$|\\.int-spec\\.ts$)' },
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.js'],
    },
  },
};
