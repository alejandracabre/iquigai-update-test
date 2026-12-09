CREATE TABLE "LeadPreference" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "roleTitles" TEXT NOT NULL DEFAULT '["Senior","Staff","Principal","Head"]',
    "remoteOnly" BOOLEAN NOT NULL DEFAULT true,
    "employeesMin" INTEGER,
    "employeesMax" INTEGER,
    "excludedIndustries" TEXT NOT NULL DEFAULT '[]',
    "minimumComp" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LeadPreference_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LeadRuleDismissal" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LeadRuleDismissal_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LeadRuleDismissal_key_key" ON "LeadRuleDismissal"("key");
