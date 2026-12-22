import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getPool } from "@/lib/db";

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const pool = getPool();
  const res = await pool.query(
    `SELECT id, manage_token, booking_date::text, start_minutes, session_type,
            location, location_custom, customer_name, customer_email,
            customer_phone, notes, admin_notes, status, created_at::text
     FROM bookings
     ORDER BY booking_date ASC, start_minutes ASC`
  );

  return NextResponse.json({ bookings: res.rows });
}
