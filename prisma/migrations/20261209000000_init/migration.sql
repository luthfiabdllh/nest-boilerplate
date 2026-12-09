-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "audit";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "users";

-- CreateEnum
CREATE TYPE "users"."UserRole" AS ENUM ('admin', 'moderator', 'user');

-- CreateEnum
CREATE TYPE "users"."UserStatus" AS ENUM ('active', 'inactive');

-- CreateTable
CREATE TABLE "users"."users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "users"."UserRole" NOT NULL DEFAULT 'user',
    "status" "users"."UserStatus" NOT NULL DEFAULT 'active',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users"."invitations" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "users"."UserRole" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "invited_by" UUID,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "user_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit"."audit_logs" (
    "id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "actor_id" UUID,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "ip" TEXT,
    "user_agent" TEXT,
    "request_id" TEXT,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "users_created_at_idx" ON "users"."users"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_token_hash_key" ON "users"."invitations"("token_hash");

-- CreateIndex
CREATE INDEX "invitations_created_at_idx" ON "users"."invitations"("created_at");

-- CreateIndex
CREATE INDEX "audit_logs_occurred_at_id_idx" ON "audit"."audit_logs"("occurred_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit"."audit_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_idx" ON "audit"."audit_logs"("actor_id");

-- ─── Partial unique indexes (not expressible in schema.prisma) ─────────────
-- A deleted user frees their email for a new account.
CREATE UNIQUE INDEX "users_email_active_key" ON "users"."users" ("email") WHERE "deleted_at" IS NULL;
-- At most one open invitation per email.
CREATE UNIQUE INDEX "invitations_email_pending_key" ON "users"."invitations" ("email") WHERE "accepted_at" IS NULL AND "revoked_at" IS NULL;
