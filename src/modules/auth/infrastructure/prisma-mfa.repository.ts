import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { PrismaTransactionalAdapter } from '@core/database/database.module.js';
import { newId } from '@shared/utils/id.js';
import type { MfaRepository } from '../domain/auth.repositories.js';
import type { MfaChallengeRecord, MfaFactorRecord, TrustedDeviceRecord } from '../domain/mfa.js';

/**
 * Owns `auth.mfa_factors`, `auth.mfa_recovery_codes`, `auth.mfa_challenges`
 * and `auth.trusted_devices`.
 */
@Injectable()
export class PrismaMfaRepository implements MfaRepository {
  constructor(private readonly txHost: TransactionHost<PrismaTransactionalAdapter>) {}

  async findFactor(userId: string): Promise<MfaFactorRecord | null> {
    const row = await this.txHost.tx.mfaFactor.findUnique({ where: { userId } });
    return row
      ? {
          userId: row.userId,
          secretEncrypted: row.secretEncrypted,
          enabledAt: row.enabledAt,
          lastUsedStep: row.lastUsedStep === null ? null : Number(row.lastUsedStep),
          createdAt: row.createdAt,
        }
      : null;
  }

  async saveFactor(factor: MfaFactorRecord): Promise<void> {
    const data = {
      secretEncrypted: factor.secretEncrypted,
      enabledAt: factor.enabledAt,
      lastUsedStep: factor.lastUsedStep === null ? null : BigInt(factor.lastUsedStep),
    };
    await this.txHost.tx.mfaFactor.upsert({
      where: { userId: factor.userId },
      create: { ...data, userId: factor.userId, createdAt: factor.createdAt },
      update: data,
    });
  }

  async enableFactor(userId: string, enabledAt: Date): Promise<void> {
    await this.txHost.tx.mfaFactor.update({ where: { userId }, data: { enabledAt } });
  }

  async deleteFactor(userId: string): Promise<void> {
    await this.txHost.tx.mfaRecoveryCode.deleteMany({ where: { userId } });
    await this.txHost.tx.mfaFactor.deleteMany({ where: { userId } });
  }

  async useStep(userId: string, step: number): Promise<boolean> {
    const { count } = await this.txHost.tx.mfaFactor.updateMany({
      where: { userId, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: BigInt(step) } }] },
      data: { lastUsedStep: BigInt(step) },
    });
    return count === 1;
  }

  async replaceRecoveryCodes(userId: string, hashes: string[], now: Date): Promise<void> {
    await this.txHost.tx.mfaRecoveryCode.deleteMany({ where: { userId } });
    await this.txHost.tx.mfaRecoveryCode.createMany({
      data: hashes.map((codeHash) => ({ id: newId(), userId, codeHash, createdAt: now })),
    });
  }

  async useRecoveryCode(userId: string, codeHash: string, now: Date): Promise<boolean> {
    const { count } = await this.txHost.tx.mfaRecoveryCode.updateMany({
      where: { userId, codeHash, usedAt: null },
      data: { usedAt: now },
    });
    return count === 1;
  }

  countRecoveryCodes(userId: string): Promise<number> {
    return this.txHost.tx.mfaRecoveryCode.count({ where: { userId, usedAt: null } });
  }

  async createChallenge(challenge: MfaChallengeRecord): Promise<void> {
    await this.txHost.tx.mfaChallenge.create({ data: challenge });
  }

  async findChallenge(tokenHash: string): Promise<MfaChallengeRecord | null> {
    const row = await this.txHost.tx.mfaChallenge.findUnique({ where: { tokenHash } });
    return row ? { ...row, method: row.method === 'oauth' ? 'oauth' : 'password' } : null;
  }

  async recordChallengeFailure(id: string): Promise<number> {
    const row = await this.txHost.tx.mfaChallenge.update({
      where: { id },
      data: { attempts: { increment: 1 } },
    });
    return row.attempts;
  }

  async completeChallenge(id: string, now: Date): Promise<boolean> {
    const { count } = await this.txHost.tx.mfaChallenge.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: now },
    });
    return count === 1;
  }

  async createTrustedDevice(device: TrustedDeviceRecord): Promise<void> {
    await this.txHost.tx.trustedDevice.create({ data: device });
  }

  async isTrustedDevice(userId: string, tokenHash: string, now: Date): Promise<boolean> {
    const count = await this.txHost.tx.trustedDevice.count({
      where: { userId, tokenHash, revokedAt: null, expiresAt: { gt: now } },
    });
    return count > 0;
  }

  async revokeTrustedDevices(userId: string, now: Date): Promise<void> {
    await this.txHost.tx.trustedDevice.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now },
    });
  }
}
