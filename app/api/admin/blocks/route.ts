import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth";
import { getPool } from "@/lib/db";

const createBlockSchema = z.object({
  blockDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  blockType: z.enum(["FULL_DAY", "RANGE"]),
  startMinutes: z.number().int().optional().nullable(),
  endMinutes: z.number().int().optional().nullable(),
  reason: z.string().trim().max(300).optional().nullable(),
});

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const pool = getPool();
  const res = await pool.query(
    `SELECT id, block_date::text, block_type, start_minutes, end_minutes, reason
     FROM blocked_slots
     ORDER BY block_date ASC, start_minutes ASC NULLS FIRST`
  );

  return NextResponse.json({ blocks: res.rows });
}

export async function POST(req: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const raw = await req.json();
  const parsed = createBlockSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid block payload" }, { status: 400 });
  }

  const data = parsed.data;
  if (data.blockType === "RANGE") {
    if (
      typeof data.startMinutes !== "number" ||
      typeof data.endMinutes !== "number" ||
      data.endMinutes <= data.startMinutes
    ) {
      return NextResponse.json({ error: "Invalid time range" }, { status: 400 });
    }
  }

  const pool = getPool();
  const res = await pool.query(
    `INSERT INTO blocked_slots (block_date, block_type, start_minutes, end_minutes, reason)
     VALUES ($1::date, $2, $3, $4, $5)
     RETURNING id, block_date::text, block_type, start_minutes, end_minutes, reason`,
    [
      data.blockDate,
      data.blockType,
      data.blockType === "RANGE" ? data.startMinutes : null,
      data.blockType === "RANGE" ? data.endMinutes : null,
      data.reason ?? null,
    ]
  );

  return NextResponse.json({ block: res.rows[0] }, { status: 201 });
}
