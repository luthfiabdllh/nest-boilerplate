import { Module } from '@nestjs/common';
import { AppConfig } from '@core/config/app-config.js';
import { CreateUserHandler } from './application/commands/create-user.handler.js';
import {
  DeleteUserAccountHandler,
  DeleteUserHandler,
} from './application/commands/delete-user.command.js';
import {
  AcceptInvitationByEmailHandler,
  AcceptInvitationHandler,
  CreateInvitationHandler,
  RevokeInvitationHandler,
} from './application/commands/invitations.commands.js';
import { PurgeDeletedUsersHandler } from './application/commands/purge-deleted-users.command.js';
import { UpdateUserProfileHandler } from './application/commands/update-user-profile.handler.js';
import { UpdateUserHandler } from './application/commands/update-user.command.js';
import { USERS_READ_MODEL } from './application/ports/users-read-model.js';
import { USERS_SETTINGS, type UsersSettings } from './application/ports/users-settings.js';
import {
  FindUserByEmailHandler,
  GetUserByIdHandler,
  GetUserHandler,
  ListInvitationsHandler,
  ListUsersHandler,
} from './application/queries/users.queries.js';
import { INVITATION_REPOSITORY, USER_REPOSITORY } from './domain/user.repository.js';
import { PrismaInvitationRepository } from './infrastructure/prisma-invitation.repository.js';
import { PrismaUserRepository } from './infrastructure/prisma-user.repository.js';
import { PrismaUsersReadModel } from './infrastructure/prisma-users.read-model.js';
import { UsersRetention } from './infrastructure/users-retention.js';
import { InvitationsController } from './presentation/invitations.controller.js';
import { UsersController } from './presentation/users.controller.js';

/**
 * Users bounded context — the reference module: copy its structure for new
 * features. Owns the `users` PostgreSQL schema. Public API for other modules:
 * `src/shared/contracts/users/` (commands, queries, events).
 */
@Module({
  controllers: [InvitationsController, UsersController],
  providers: [
    // Commands
    CreateUserHandler,
    UpdateUserHandler,
    UpdateUserProfileHandler,
    DeleteUserHandler,
    DeleteUserAccountHandler,
    PurgeDeletedUsersHandler,
    CreateInvitationHandler,
    RevokeInvitationHandler,
    AcceptInvitationHandler,
    AcceptInvitationByEmailHandler,
    // Queries
    ListUsersHandler,
    GetUserHandler,
    GetUserByIdHandler,
    FindUserByEmailHandler,
    ListInvitationsHandler,
    // Scheduled jobs
    UsersRetention,
    // Adapters
    { provide: USER_REPOSITORY, useClass: PrismaUserRepository },
    { provide: INVITATION_REPOSITORY, useClass: PrismaInvitationRepository },
    { provide: USERS_READ_MODEL, useClass: PrismaUsersReadModel },
    {
      provide: USERS_SETTINGS,
      inject: [AppConfig],
      useFactory: (config: AppConfig): UsersSettings => ({
        invitationTtlHours: config.get('INVITATION_TTL_HOURS', { infer: true }),
        purgeDeletedAfterDays: config.get('PURGE_DELETED_AFTER_DAYS', { infer: true }),
      }),
    },
  ],
})
export class UsersModule {}
