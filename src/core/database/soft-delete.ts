/**
 * The ONE place that defines "not soft-deleted" (ADR 0008). Every query on a
 * business table goes through `withoutDeleted()` so deleted rows never leak:
 *
 * ```ts
 * tx.user.findFirst({ where: withoutDeleted({ id }) })
 * tx.user.findMany({ where: withoutDeleted(filters) })
 * ```
 *
 * Integration tests assert it for every read path of each repository.
 */
export const NOT_DELETED = { deletedAt: null } as const;

export function withoutDeleted<TWhere extends object>(where?: TWhere): TWhere & typeof NOT_DELETED {
  return { ...(where ?? ({} as TWhere)), ...NOT_DELETED };
}
