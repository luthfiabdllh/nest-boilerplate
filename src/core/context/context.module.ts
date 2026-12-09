import { Global, Module } from '@nestjs/common';
import { ClsPluginTransactional } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { ClsModule, type ClsService } from 'nestjs-cls';
import type { IncomingMessage } from 'node:http';
import { DatabaseModule } from '../database/database.module.js';
import { PrismaService } from '../database/prisma.service.js';
import { resolveRequestId } from './request-id.js';
import { type AppClsStore, RequestContext } from './request-context.js';

/**
 * Request-scoped context via AsyncLocalStorage (nestjs-cls):
 * - request id, client ip, user agent, authenticated actor
 * - the active Prisma transaction for `@Transactional()`
 */
@Global()
@Module({
  imports: [
    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        generateId: true,
        idGenerator: (req: IncomingMessage & { id?: string }) => req.id ?? resolveRequestId(req),
        setup: (cls: ClsService<AppClsStore>, req: IncomingMessage & { ip?: string }) => {
          cls.set('ip', req.ip ?? req.socket.remoteAddress);
          cls.set('userAgent', req.headers['user-agent']);
        },
      },
      plugins: [
        new ClsPluginTransactional({
          imports: [DatabaseModule],
          adapter: new TransactionalAdapterPrisma<PrismaService>({
            prismaInjectionToken: PrismaService,
            sqlFlavor: 'postgresql',
          }),
        }),
      ],
    }),
  ],
  providers: [RequestContext],
  exports: [RequestContext],
})
export class ContextModule {}
