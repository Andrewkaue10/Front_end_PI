CREATE TYPE "nexhub"."AccountApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

ALTER TABLE "nexhub"."User"
ADD COLUMN "approvalStatus" "nexhub"."AccountApprovalStatus" NOT NULL DEFAULT 'APPROVED';

CREATE INDEX "User_approvalStatus_role_createdAt_idx"
ON "nexhub"."User"("approvalStatus", "role", "createdAt");
