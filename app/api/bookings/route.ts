import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/lib/db";
import {
  LOCATIONS,
  SESSION_TYPES,
  getAllSlotStarts,
  isWithinBookingRange,
  normalizeDutchPhone,
  overlaps,
} from "@/lib/booking";
import { sendBookingEmails } from "@/lib/mailer";

const createBookingSchema = z.object({
  customerName: z.string().trim().min(1).max(120),
  customerEmail: z.string().trim().email().max(180),
  customerPhone: z.string().trim().min(6).max(40),
  bookingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startMinutes: z.number().int(),
  sessionType: z.enum(SESSION_TYPES),
  location: z.enum(LOCATIONS),
  locationCustom: z.string().trim().max(200).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = createBookingSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid booking details.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const normalizedPhone = normalizeDutchPhone(data.customerPhone);
    if (!normalizedPhone) {
      return NextResponse.json(
        { error: "Please enter a valid Dutch phone number (e.g. 0612345678 or +31612345678)." },
        { status: 400 }
      );
    }

    if (!isWithinBookingRange(data.bookingDate)) {
      return NextResponse.json(
        { error: "Booking date must be between today and 14 days ahead." },
        { status: 400 }
      );
    }

    if (!getAllSlotStarts().includes(data.startMinutes)) {
      return NextResponse.json({ error: "Invalid time slot." }, { status: 400 });
    }

    if (data.location === "Other" && !data.locationCustom) {
      return NextResponse.json(
        { error: "Please specify the location when selecting Other." },
        { status: 400 }
      );
    }

    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const bookingsRes = await client.query(
        `SELECT start_minutes
         FROM bookings
         WHERE booking_date = $1::date
           AND status <> 'CANCELLED'
         FOR UPDATE`,
        [data.bookingDate]
      );

      const hasBookingConflict = bookingsRes.rows.some((r) =>
        overlaps(data.startMinutes, Number(r.start_minutes))
      );
      if (hasBookingConflict) {
        await client.query("ROLLBACK");
        return NextResponse.json(
          { error: "This time slot is no longer available." },
          { status: 409 }
        );
      }

      const blocksRes = await client.query(
        `SELECT block_type, start_minutes, end_minutes
         FROM blocked_slots
         WHERE block_date = $1::date`,
        [data.bookingDate]
      );

      const endMinutes = data.startMinutes + 60;
      const hasBlockConflict = blocksRes.rows.some((b) => {
        if (b.block_type === "FULL_DAY") return true;
        const bStart = Number(b.start_minutes);
        const bEnd = Number(b.end_minutes);
        return data.startMinutes < bEnd && endMinutes > bStart;
      });
      if (hasBlockConflict) {
        await client.query("ROLLBACK");
        return NextResponse.json(
          { error: "This time slot is blocked." },
          { status: 409 }
        );
      }

      const manageToken = crypto.randomBytes(24).toString("hex");
      const insertRes = await client.query(
        `INSERT INTO bookings (
          manage_token, booking_date, start_minutes, session_type,
          location, location_custom, customer_name, customer_email,
          customer_phone, notes, status
        ) VALUES ($1,$2::date,$3,$4,$5,$6,$7,$8,$9,$10,'CONFIRMED')
        RETURNING id, manage_token, booking_date::text, start_minutes, session_type,
                  location, location_custom, customer_name, customer_email,
                  customer_phone, notes, status`,
        [
          manageToken,
          data.bookingDate,
          data.startMinutes,
          data.sessionType,
          data.location,
          data.location === "Other" ? data.locationCustom ?? null : null,
          data.customerName,
          data.customerEmail,
          normalizedPhone,
          data.notes ?? null,
        ]
      );

      await client.query("COMMIT");

      const row = insertRes.rows[0];
      await sendBookingEmails("CREATED", {
        id: row.id,
        manageToken: row.manage_token,
        customerName: row.customer_name,
        customerEmail: row.customer_email,
        customerPhone: row.customer_phone,
        bookingDate: row.booking_date,
        startMinutes: Number(row.start_minutes),
        sessionType: row.session_type,
        location: row.location,
        locationCustom: row.location_custom,
        notes: row.notes,
        status: row.status,
      });

      return NextResponse.json({ booking: row }, { status: 201 });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error("POST /api/bookings error:", err);
    return NextResponse.json({ error: "Failed to create booking." }, { status: 500 });
  }
}
