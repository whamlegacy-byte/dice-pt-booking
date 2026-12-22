import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth";
import { getPool } from "@/lib/db";

const patchSchema = z.object({
  adminNotes: z.string().max(2000).optional(),
  status: z.enum(["CONFIRMED", "CANCELLED"]).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const raw = await req.json();
  const parsed = patchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const pool = getPool();
  const fields: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  if (parsed.data.adminNotes !== undefined) {
    fields.push(`admin_notes = $${idx++}`);
    values.push(parsed.data.adminNotes);
  }
  if (parsed.data.status !== undefined) {
    fields.push(`status = $${idx++}`);
    values.push(parsed.data.status);
  }
  if (fields.length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  fields.push(`updated_at = NOW()`);
  values.push(id);

  const res = await pool.query(
    `UPDATE bookings
     SET ${fields.join(", ")}
     WHERE id = $${idx}
     RETURNING id, manage_token, booking_date::text, start_minutes, session_type,
               location, location_custom, customer_name, customer_email,
               customer_phone, notes, admin_notes, status`,
    values
  );

  if (res.rowCount === 0) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({ booking: res.rows[0] });
}
