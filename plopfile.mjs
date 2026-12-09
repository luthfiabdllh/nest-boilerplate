// Code generators — `npm run g:module` (prompts) or
// `npm run g:module -- product products` (singular, plural).
//
// Scaffolds a bounded context like src/modules/users (simplified): an
// aggregate with a `name`, CRUD through CQRS, Prisma repository + read model,
// soft delete, optimistic locking, events, RBAC, and a unit test.

const T = 'generators/module';

/** @param {import('plop').NodePlopAPI} plop */
export default function (plop) {
  plop.setGenerator('module', {
    description: 'Hexagonal + CQRS module with CRUD (see src/modules/users)',
    prompts: [
      {
        type: 'input',
        name: 'name',
        message: 'Entity name, singular (e.g. product, purchase-order):',
        validate: (value) =>
          /^[a-z][a-z0-9-]*$/.test(value) || 'lowercase kebab-case, e.g. product',
      },
      {
        type: 'input',
        name: 'plural',
        message: 'Plural (module folder, route, database schema):',
        default: (answers) => `${answers.name}s`,
        validate: (value) =>
          /^[a-z][a-z0-9-]*$/.test(value) || 'lowercase kebab-case, e.g. products',
      },
    ],
    actions: () => {
      const dir = 'src/modules/{{kebabCase plural}}';
      const file = (path, template) => ({ type: 'add', path, templateFile: `${T}/${template}` });
      return [
        // ── files ──────────────────────────────────────────────────────────
        file(`${dir}/domain/{{kebabCase name}}.entity.ts`, 'entity.ts.hbs'),
        file(`${dir}/domain/{{kebabCase name}}.errors.ts`, 'errors.ts.hbs'),
        file(`${dir}/domain/{{kebabCase name}}.repository.ts`, 'repository.ts.hbs'),
        file(
          'src/shared/contracts/{{kebabCase plural}}/{{kebabCase plural}}.events.ts',
          'events.ts.hbs',
        ),
        file(`${dir}/application/{{kebabCase name}}-dto.ts`, 'dto.ts.hbs'),
        file(`${dir}/application/ports/{{kebabCase plural}}-read-model.ts`, 'read-model.ts.hbs'),
        file(`${dir}/application/commands/{{kebabCase name}}.commands.ts`, 'commands.ts.hbs'),
        file(`${dir}/application/queries/{{kebabCase plural}}.queries.ts`, 'queries.ts.hbs'),
        file(`${dir}/application/{{kebabCase plural}}.handlers.spec.ts`, 'spec.ts.hbs'),
        file(
          `${dir}/infrastructure/prisma-{{kebabCase name}}.repository.ts`,
          'prisma-repository.ts.hbs',
        ),
        file(
          `${dir}/infrastructure/prisma-{{kebabCase plural}}.read-model.ts`,
          'prisma-read-model.ts.hbs',
        ),
        file(`${dir}/presentation/{{kebabCase plural}}.schemas.ts`, 'schemas.ts.hbs'),
        file(`${dir}/presentation/{{kebabCase plural}}.controller.ts`, 'controller.ts.hbs'),
        file(`${dir}/{{kebabCase plural}}.module.ts`, 'module.ts.hbs'),

        // ── wiring ─────────────────────────────────────────────────────────
        {
          type: 'modify',
          path: 'prisma/schema.prisma',
          pattern: /(schemas\s*=\s*\[[^\]]*?)\s*\]/,
          template: '$1, "{{snakeCase plural}}"]',
        },
        {
          type: 'append',
          path: 'prisma/schema.prisma',
          templateFile: `${T}/prisma-model.prisma.hbs`,
        },
        {
          type: 'modify',
          path: 'src/app.module.ts',
          pattern: /\/\/ generator:module-imports/,
          template:
            "import { {{pascalCase plural}}Module } from '@modules/{{kebabCase plural}}/{{kebabCase plural}}.module.js';\n// generator:module-imports",
        },
        {
          type: 'modify',
          path: 'src/app.module.ts',
          pattern: /\/\/ generator:modules/,
          template: '{{pascalCase plural}}Module,\n    // generator:modules',
        },
        {
          type: 'modify',
          path: 'src/shared/rbac/rbac.ts',
          pattern: /\/\/ generator:permissions/,
          template:
            "'{{kebabCase plural}}:read',\n  '{{kebabCase plural}}:create',\n  '{{kebabCase plural}}:update',\n  '{{kebabCase plural}}:delete',\n  // generator:permissions",
        },
        {
          type: 'modify',
          path: 'src/shared/rbac/rbac.ts',
          pattern: /\/\/ generator:admin-permissions/,
          template:
            "'{{kebabCase plural}}:read',\n    '{{kebabCase plural}}:create',\n    '{{kebabCase plural}}:update',\n    '{{kebabCase plural}}:delete',\n    // generator:admin-permissions",
        },
        {
          type: 'modify',
          path: 'src/shared/errors/error-codes.ts',
          pattern: /\/\/ generator:error-codes/,
          template:
            "{{constantCase name}}_NOT_FOUND: '{{constantCase name}}_NOT_FOUND',\n  // generator:error-codes",
        },
        {
          type: 'modify',
          path: 'test/utils/database.ts',
          pattern: /\/\/ generator:tables/,
          template: "'{{snakeCase plural}}.{{snakeCase plural}}',\n  // generator:tables",
        },
        () =>
          [
            '',
            'Next steps:',
            '  1. npm run db:migrate          (creates the migration for the new schema/table)',
            '  2. npm run format && npm run typecheck && npm test',
            '  3. Copy the new permissions into next-boilerplate src/lib/rbac.ts',
            '  4. Optional: audit the events (AUDITED_TOPICS in src/modules/audit), add e2e tests',
          ].join('\n'),
      ];
    },
  });
}
