import { NextRequest, NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  await ensureSqlitePragmas();
  const { id } = await context.params;
  await prisma.triggerWatchItem.delete({ where: { id } }).catch(() => null);
  return NextResponse.json({ ok: true });
}
