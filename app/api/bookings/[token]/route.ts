import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/lib/db";
import {
  LOCATIONS,
  SESSION_TYPES,
  canCustomerModify,
  getAllSlotStarts,
  isWithinBookingRange,
  normalizeDutchPhone,
  overlaps,
} from "@/lib/booking";
import { sendBookingEmails } from "@/lib/mailer";

const patchSchema = z.object({
  action: z.enum(["UPDATE", "CANCEL"]),
  customerName: z.string().trim().min(1).max(120).optional(),
  customerEmail: z.string().trim().email().max(180).optional(),
  customerPhone: z.string().trim().min(6).max(40).optional(),
  bookingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  startMinutes: z.number().int().optional(),
  sessionType: z.enum(SESSION_TYPES).optional(),
  location: z.enum(LOCATIONS).optional(),
  locationCustom: z.string().trim().max(200).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const pool = getPool();

  const res = await pool.query(
    `SELECT id, manage_token, booking_date::text, start_minutes, session_type,
            location, location_custom, customer_name, customer_email,
            customer_phone, notes, status
     FROM bookings
     WHERE manage_token = $1`,
    [token]
  );

  if (res.rowCount === 0) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  const booking = res.rows[0];
  return NextResponse.json({
    booking,
    canModify:
      booking.status !== "CANCELLED" &&
      canCustomerModify(booking.booking_date, Number(booking.start_minutes)),
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const raw = await req.json();
  const parsed = patchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const body = parsed.data;
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const curRes = await client.query(
      `SELECT id, manage_token, booking_date::text, start_minutes, session_type,
              location, location_custom, customer_name, customer_email,
              customer_phone, notes, status
       FROM bookings
       WHERE manage_token = $1
       FOR UPDATE`,
      [token]
    );

    if (curRes.rowCount === 0) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Booking not found." }, { status: 404 });
    }

    const current = curRes.rows[0];

    if (current.status === "CANCELLED") {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Booking is already cancelled." }, { status: 400 });
    }

    if (!canCustomerModify(current.booking_date, Number(current.start_minutes))) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        {
          error:
            "Changes and cancellations within 3 hours of the session require contacting directly.",
        },
        { status: 403 }
      );
    }

    if (body.action === "CANCEL") {
      const updRes = await client.query(
        `UPDATE bookings
         SET status = 'CANCELLED', updated_at = NOW()
         WHERE id = $1
         RETURNING id, manage_token, booking_date::text, start_minutes, session_type,
                   location, location_custom, customer_name, customer_email,
                   customer_phone, notes, status`,
        [current.id]
      );
      await client.query("COMMIT");

      const updated = updRes.rows[0];
      await sendBookingEmails("CANCELLED", {
        id: updated.id,
        manageToken: updated.manage_token,
        customerName: updated.customer_name,
        customerEmail: updated.customer_email,
        customerPhone: updated.customer_phone,
        bookingDate: updated.booking_date,
        startMinutes: Number(updated.start_minutes),
        sessionType: updated.session_type,
        location: updated.location,
        locationCustom: updated.location_custom,
        notes: updated.notes,
        status: updated.status,
      });

      return NextResponse.json({ booking: updated });
    }

    const nextDate = body.bookingDate ?? current.booking_date;
    const nextStart = body.startMinutes ?? Number(current.start_minutes);
    const nextLocation = body.location ?? current.location;
    const nextLocationCustom =
      body.locationCustom !== undefined ? body.locationCustom : current.location_custom;
    const nextName = body.customerName ?? current.customer_name;
    const nextEmail = body.customerEmail ?? current.customer_email;
    const nextSessionType = body.sessionType ?? current.session_type;
    const nextNotes = body.notes !== undefined ? body.notes : current.notes;

    let nextPhone = current.customer_phone;
    if (body.customerPhone) {
      const norm = normalizeDutchPhone(body.customerPhone);
      if (!norm) {
        await client.query("ROLLBACK");
        return NextResponse.json(
          { error: "Please enter a valid Dutch phone number." },
          { status: 400 }
        );
      }
      nextPhone = norm;
    }

    if (!isWithinBookingRange(nextDate)) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: "Booking date must be between today and 14 days ahead." },
        { status: 400 }
      );
    }

    if (!getAllSlotStarts().includes(nextStart)) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Invalid time slot." }, { status: 400 });
    }

    if (nextLocation === "Other" && !nextLocationCustom) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: "Please specify the location when selecting Other." },
        { status: 400 }
      );
    }

    const conflictBookings = await client.query(
      `SELECT start_minutes
       FROM bookings
       WHERE booking_date = $1::date
         AND status <> 'CANCELLED'
         AND id <> $2`,
      [nextDate, current.id]
    );
    if (conflictBookings.rows.some((r) => overlaps(nextStart, Number(r.start_minutes)))) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Selected slot is not available." }, { status: 409 });
    }

    const conflictBlocks = await client.query(
      `SELECT block_type, start_minutes, end_minutes
       FROM blocked_slots
       WHERE block_date = $1::date`,
      [nextDate]
    );
    const endMinutes = nextStart + 60;
    if (
      conflictBlocks.rows.some((b) => {
        if (b.block_type === "FULL_DAY") return true;
        const bStart = Number(b.start_minutes);
        const bEnd = Number(b.end_minutes);
        return nextStart < bEnd && endMinutes > bStart;
      })
    ) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Selected slot is blocked." }, { status: 409 });
    }

    const updRes = await client.query(
      `UPDATE bookings
       SET booking_date = $1::date,
           start_minutes = $2,
           session_type = $3,
           location = $4,
           location_custom = $5,
           customer_name = $6,
           customer_email = $7,
           customer_phone = $8,
           notes = $9,
           updated_at = NOW()
       WHERE id = $10
       RETURNING id, manage_token, booking_date::text, start_minutes, session_type,
                 location, location_custom, customer_name, customer_email,
                 customer_phone, notes, status`,
      [
        nextDate,
        nextStart,
        nextSessionType,
        nextLocation,
        nextLocation === "Other" ? nextLocationCustom : null,
        nextName,
        nextEmail,
        nextPhone,
        nextNotes,
        current.id,
      ]
    );

    await client.query("COMMIT");

    const updated = updRes.rows[0];
    await sendBookingEmails("UPDATED", {
      id: updated.id,
      manageToken: updated.manage_token,
      customerName: updated.customer_name,
      customerEmail: updated.customer_email,
      customerPhone: updated.customer_phone,
      bookingDate: updated.booking_date,
      startMinutes: Number(updated.start_minutes),
      sessionType: updated.session_type,
      location: updated.location,
      locationCustom: updated.location_custom,
      notes: updated.notes,
      status: updated.status,
    });

    return NextResponse.json({ booking: updated });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("PATCH /api/bookings/[token] error:", err);
    return NextResponse.json({ error: "Failed to update booking." }, { status: 500 });
  } finally {
    client.release();
  }
}
