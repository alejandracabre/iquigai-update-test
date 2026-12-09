-- CreateTable
CREATE TABLE "McpActivity" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT,
    "connectionName" TEXT NOT NULL,
    "tool" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "recordId" TEXT,
    "undo" TEXT NOT NULL,
    "undoneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "McpActivity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "McpActivity_createdAt_idx" ON "McpActivity"("createdAt");
