CREATE TABLE "tilda_webhook_submission" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "formId" TEXT,
  "formName" TEXT,
  "tranId" TEXT,
  "email" TEXT,
  "name" TEXT,
  "phone" TEXT,
  "payload" JSONB NOT NULL,
  "bodyHash" CHAR(64) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'received',
  "processedAt" TIMESTAMPTZ(6),
  "receivedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tilda_webhook_submission_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "tilda_webhook_submission_bodyHash_key" ON "tilda_webhook_submission"("bodyHash");
CREATE INDEX "tilda_webhook_submission_email_idx" ON "tilda_webhook_submission"("email");
CREATE INDEX "tilda_webhook_submission_formId_receivedAt_idx" ON "tilda_webhook_submission"("formId", "receivedAt");
