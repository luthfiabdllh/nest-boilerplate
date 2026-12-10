import { Inject } from '@nestjs/common';
import { Command, CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { Transactional } from '@nestjs-cls/transactional';
import { USER_AUTH_DATA_ERASER, type UserAuthDataEraser } from '../ports.js';

/** Reaction to `users.user-purged`: the user is gone, so is their auth data. */
export class EraseUserAuthDataCommand extends Command<void> {
  constructor(public readonly userId: string) {
    super();
  }
}

@CommandHandler(EraseUserAuthDataCommand)
export class EraseUserAuthDataHandler implements ICommandHandler<EraseUserAuthDataCommand> {
  constructor(@Inject(USER_AUTH_DATA_ERASER) private readonly eraser: UserAuthDataEraser) {}

  @Transactional()
  async execute({ userId }: EraseUserAuthDataCommand): Promise<void> {
    await this.eraser.eraseUser(userId);
  }
}
