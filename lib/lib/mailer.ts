import { Resend } from "resend";
import { minutesToLabel } from "./booking";

export interface BookingMailPayload {
  id: string;
  manageToken: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  bookingDate: string;
  startMinutes: number;
  sessionType: string;
  location: string;
  locationCustom?: string | null;
  notes?: string | null;
  status: string;
}

function getBaseUrl(): string {
  return (process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
}

function getResend(): Resend | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  return new Resend(key);
}

export async function sendBookingEmails(
  eventType: "CREATED" | "UPDATED" | "CANCELLED",
  booking: BookingMailPayload
): Promise<void> {
  const resend = getResend();
  if (!resend) return;

  const from = process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev";
  const adminEmail = process.env.ADMIN_NOTIFY_EMAIL || "whamlegacy@gmail.com";
  const manageUrl = `${getBaseUrl()}/manage/${booking.manageToken}`;
  const timeRange = `${minutesToLabel(booking.startMinutes)} - ${minutesToLabel(booking.startMinutes + 60)}`;
  const locationText =
    booking.location === "Other" && booking.locationCustom
      ? `Other (${booking.locationCustom})`
      : booking.location;

  const subjectPrefix =
    eventType === "CREATED"
      ? "New Booking"
      : eventType === "UPDATED"
      ? "Booking Updated"
      : "Booking Cancelled";

  const bodyLines = [
    `Status: ${booking.status}`,
    `Date: ${booking.bookingDate}`,
    `Time (Amsterdam): ${timeRange}`,
    `Session Type: ${booking.sessionType}`,
    `Location: ${locationText}`,
    `Client Name: ${booking.customerName}`,
    `Client Email: ${booking.customerEmail}`,
    `Client Phone: ${booking.customerPhone}`,
    `Notes: ${booking.notes || "-"}`,
    `Manage URL: ${manageUrl}`,
  ];

  const text = bodyLines.join("\n");

  try {
    await resend.emails.send({
      from,
      to: adminEmail,
      subject: `[Dice PT] ${subjectPrefix}: ${booking.bookingDate} ${minutesToLabel(booking.startMinutes)}`,
      text,
    });
  } catch (err) {
    console.error("Failed to send admin email:", err);
  }

  // Free-tier Resend testing note: sending to external customer addresses may be restricted
  // until a domain is verified; keep customer send best-effort so booking flow never fails.
  try {
    await resend.emails.send({
      from,
      to: booking.customerEmail,
      subject: `[Dice PT] ${subjectPrefix} (${booking.bookingDate} ${minutesToLabel(booking.startMinutes)})`,
      text,
    });
  } catch (err) {
    console.error("Failed to send customer email:", err);
  }
}
