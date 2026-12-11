-- ISF ID people registry: ISF ID becomes the source of truth about people of the ISF ecosystem.
CREATE SEQUENCE "person_number_seq" START 1;

CREATE TABLE "person" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "mergedIntoId" UUID,
    "displayName" TEXT NOT NULL,
    "familyName" TEXT,
    "givenName" TEXT,
    "patronymic" TEXT,
    "latinName" TEXT,
    "aliases" JSONB NOT NULL DEFAULT '[]',
    "sex" TEXT,
    "birthDate" TEXT,
    "birthYear" INTEGER,
    "country" TEXT,
    "region" TEXT,
    "city" TEXT,
    "fieldSources" JSONB NOT NULL DEFAULT '{}',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "person_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "person_number_key" ON "person"("number");
CREATE INDEX "person_displayName_idx" ON "person"("displayName");
CREATE INDEX "person_latinName_idx" ON "person"("latinName");
CREATE INDEX "person_country_idx" ON "person"("country");

CREATE TABLE "person_account" (
    "personId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "linkedBy" TEXT NOT NULL,
    "linkedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "person_account_pkey" PRIMARY KEY ("personId")
);
CREATE UNIQUE INDEX "person_account_accountId_key" ON "person_account"("accountId");
ALTER TABLE "person_account" ADD CONSTRAINT "person_account_personId_fkey" FOREIGN KEY ("personId") REFERENCES "person"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "person_account" ADD CONSTRAINT "person_account_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "identity_account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "person_role" (
    "id" UUID NOT NULL,
    "personId" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "level" TEXT,
    "status" TEXT NOT NULL DEFAULT 'declared',
    "validFrom" TEXT,
    "validTo" TEXT,
    "evidence" TEXT,
    "source" TEXT NOT NULL,
    "verifiedBy" TEXT,
    "verifiedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "person_role_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "person_role_personId_role_key" ON "person_role"("personId", "role");
CREATE INDEX "person_role_role_status_idx" ON "person_role"("role", "status");
ALTER TABLE "person_role" ADD CONSTRAINT "person_role_personId_fkey" FOREIGN KEY ("personId") REFERENCES "person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "person_source_link" (
    "id" UUID NOT NULL,
    "personId" UUID NOT NULL,
    "system" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'verified',
    "evidence" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "person_source_link_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "person_source_link_system_externalId_key" ON "person_source_link"("system", "externalId");
CREATE INDEX "person_source_link_personId_idx" ON "person_source_link"("personId");
ALTER TABLE "person_source_link" ADD CONSTRAINT "person_source_link_personId_fkey" FOREIGN KEY ("personId") REFERENCES "person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "person_change" (
    "seq" BIGSERIAL NOT NULL,
    "personId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "person_change_pkey" PRIMARY KEY ("seq")
);
CREATE INDEX "person_change_personId_idx" ON "person_change"("personId");
