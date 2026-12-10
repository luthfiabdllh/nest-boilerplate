import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { PrismaTransactionalAdapter } from '@core/database/database.module.js';
import type { UserAuthDataEraser } from '../application/ports.js';

/** Deletes every `auth` row of a user (refresh tokens go with their sessions). */
@Injectable()
export class PrismaUserAuthDataEraser implements UserAuthDataEraser {
  constructor(private readonly txHost: TransactionHost<PrismaTransactionalAdapter>) {}

  async eraseUser(userId: string): Promise<void> {
    const tx = this.txHost.tx;
    const where = { userId };
    await tx.session.deleteMany({ where }); // cascades to refresh_tokens
    await tx.oneTimeToken.deleteMany({ where });
    await tx.mfaChallenge.deleteMany({ where });
    await tx.mfaRecoveryCode.deleteMany({ where });
    await tx.mfaFactor.deleteMany({ where });
    await tx.trustedDevice.deleteMany({ where });
    await tx.oAuthAccount.deleteMany({ where });
    await tx.credential.deleteMany({ where });
  }
}
