import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  sqlitePragmasConfigured?: boolean;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export async function ensureSqlitePragmas(): Promise<void> {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (globalForPrisma.sqlitePragmasConfigured) return;
  globalForPrisma.sqlitePragmasConfigured = true;
  try {
    await prisma.$queryRawUnsafe("PRAGMA busy_timeout = 5000;");
    await prisma.$queryRawUnsafe("PRAGMA journal_mode = WAL;");
  } catch {
    globalForPrisma.sqlitePragmasConfigured = false;
  }
}
