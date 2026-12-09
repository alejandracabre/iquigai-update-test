import { neonConfig } from "@neondatabase/serverless";
import { PrismaNeon } from "@prisma/adapter-neon";
import ws from "ws";
import { PrismaClient } from "@/generated/prisma/client";
import { isWriteOperation, PreviewReadOnlyError, previewReadOnly } from "@/lib/database-host";

neonConfig.webSocketConstructor = ws;

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// On a read-only preview every write is refused here, so no server action,
// route or MCP tool can change live data. Production and local work get the
// plain client.
function refuseWrites(client: PrismaClient): PrismaClient {
  return client.$extends({
    query: {
      $allModels: {
        async $allOperations({ operation, args, query }) {
          if (isWriteOperation(operation)) throw new PreviewReadOnlyError();
          return query(args);
        },
      },
      async $allOperations({ operation, args, query }) {
        if (isWriteOperation(operation)) throw new PreviewReadOnlyError();
        return query(args);
      },
    },
  }) as unknown as PrismaClient;
}

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }
  const adapter = new PrismaNeon({ connectionString });
  const client = new PrismaClient({ adapter });
  return previewReadOnly() ? refuseWrites(client) : client;
}

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}
