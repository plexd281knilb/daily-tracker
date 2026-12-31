import { NextRequest, NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  await ensureSqlitePragmas();

  const { id } = await context.params;
  const existing = await prisma.issueReport.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Issue report not found." }, { status: 404 });
  }

  let body: Record<string, unknown> | null = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const status = typeof body?.status === "string" ? body.status.trim().toUpperCase() : "";
  if (status !== "OPEN" && status !== "RESOLVED") {
    return NextResponse.json(
      { error: "Status must be OPEN or RESOLVED." },
      { status: 400 }
    );
  }

  const issue = await prisma.issueReport.update({
    where: { id },
    data: {
      status,
      resolvedAt: status === "RESOLVED" ? new Date() : null,
    },
  });

  return NextResponse.json(
    { issue },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  await ensureSqlitePragmas();

  const { id } = await context.params;
  const existing = await prisma.issueReport.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Issue report not found." }, { status: 404 });
  }

  await prisma.issueReport.delete({ where: { id } });
  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } }
  );
}
