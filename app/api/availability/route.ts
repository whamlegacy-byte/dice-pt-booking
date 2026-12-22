import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import {
  getAllSlotStarts,
  getAmsterdamTodayDateString,
  isWithinBookingRange,
  minutesToLabel,
  overlaps,
} from "@/lib/booking";

export async function GET(req: NextRequest) {
  const date = req.nextUrl.searchParams.get("date") || getAmsterdamTodayDateString();

  if (!isWithinBookingRange(date)) {
    return NextResponse.json(
      { error: "Date must be between today and 14 days ahead (Europe/Amsterdam)." },
      { status: 400 }
    );
  }

  try {
    const pool = getPool();

    const bookingsRes = await pool.query(
      `SELECT start_minutes
       FROM bookings
       WHERE booking_date = $1::date
         AND status <> 'CANCELLED'`,
      [date]
    );

    const blocksRes = await pool.query(
      `SELECT block_type, start_minutes, end_minutes
       FROM blocked_slots
       WHERE block_date = $1::date`,
      [date]
    );

    const bookedStarts: number[] = bookingsRes.rows.map((r) => Number(r.start_minutes));
    const blocks = blocksRes.rows;

    const slots = getAllSlotStarts().map((startMinutes) => {
      const endMinutes = startMinutes + 60;

      const isFullDayBlocked = blocks.some((b) => b.block_type === "FULL_DAY");
      const isRangeBlocked = blocks.some((b) => {
        if (b.block_type !== "RANGE") return false;
        const bStart = Number(b.start_minutes);
        const bEnd = Number(b.end_minutes);
        return startMinutes < bEnd && endMinutes > bStart;
      });
      const isBooked = bookedStarts.some((bStart) => overlaps(startMinutes, bStart));

      return {
        startMinutes,
        endMinutes,
        label: `${minutesToLabel(startMinutes)} - ${minutesToLabel(endMinutes)}`,
        available: !isFullDayBlocked && !isRangeBlocked && !isBooked,
      };
    });

    return NextResponse.json({ date, slots });
  } catch (err) {
    console.error("GET /api/availability error:", err);
    return NextResponse.json({ error: "Failed to load availability." }, { status: 500 });
  }
}
