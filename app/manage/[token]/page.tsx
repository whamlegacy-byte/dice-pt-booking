"use client";

import { useEffect, useState, use } from "react";
import Link from "next/link";
import { LOCATIONS, SESSION_TYPES, minutesToLabel } from "@/lib/booking";

interface BookingData {
  id: string;
  manage_token: string;
  booking_date: string;
  start_minutes: number;
  session_type: (typeof SESSION_TYPES)[number];
  location: (typeof LOCATIONS)[number];
  location_custom: string | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  notes: string | null;
  status: string;
}

interface Slot {
  startMinutes: number;
  endMinutes: number;
  label: string;
  available: boolean;
}

function getAmsterdamDates14(): string[] {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Amsterdam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const baseStr = formatter.format(new Date());
  const [y, m, d] = baseStr.split("-").map(Number);
  const out: string[] = [];
  for (let i = 0; i <= 14; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d + i));
    out.push(dt.toISOString().slice(0, 10));
  }
  return out;
}

export default function ManageBookingPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const dates = getAmsterdamDates14();

  const [booking, setBooking] = useState<BookingData | null>(null);
  const [canModify, setCanModify] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const [bookingDate, setBookingDate] = useState("");
  const [startMinutes, setStartMinutes] = useState<number>(570);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [sessionType, setSessionType] = useState<(typeof SESSION_TYPES)[number]>("Trial");
  const [location, setLocation] = useState<(typeof LOCATIONS)[number]>("Basic-Fit (Branch 1)");
  const [locationCustom, setLocationCustom] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  async function loadBooking() {
    setLoading(true);
    try {
      const res = await fetch(`/api/bookings/${encodeURIComponent(token)}`);
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Booking not found.");
        return;
      }
      const b: BookingData = data.booking;
      setBooking(b);
      setCanModify(Boolean(data.canModify));
      setBookingDate(b.booking_date);
      setStartMinutes(Number(b.start_minutes));
      setSessionType(b.session_type);
      setLocation(b.location);
      setLocationCustom(b.location_custom || "");
      setNotes(b.notes || "");
    } catch {
      setErrorMsg("Failed to load booking.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBooking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (!bookingDate) return;
    fetch(`/api/availability?date=${encodeURIComponent(bookingDate)}`)
      .then((r) => r.json())
      .then((data) => {
        setSlots(Array.isArray(data.slots) ? data.slots : []);
      })
      .catch(() => setSlots([]));
  }, [bookingDate]);

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setOkMsg(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/bookings/${encodeURIComponent(token)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE",
          bookingDate,
          startMinutes,
          sessionType,
          location,
          locationCustom: location === "Other" ? locationCustom : null,
          notes: notes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to update booking.");
        return;
      }
      setOkMsg("Booking updated.");
      await loadBooking();
    } catch {
      setErrorMsg("Network error.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCancel() {
    setErrorMsg(null);
    setOkMsg(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/bookings/${encodeURIComponent(token)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "CANCEL" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to cancel booking.");
        return;
      }
      setOkMsg("Booking cancelled.");
      await loadBooking();
    } catch {
      setErrorMsg("Network error.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="container">
      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h1>Manage Booking</h1>
          <Link href="/" className="btn btn-secondary">
            Back to Booking
          </Link>
        </div>
      </div>

      {loading && <div className="card">Loading...</div>}
      {okMsg && <div className="alert-ok">{okMsg}</div>}
      {errorMsg && <div className="alert-err">{errorMsg}</div>}

      {booking && (
        <>
          <div className="card">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2>Current Details</h2>
              <span className="badge">{booking.status}</span>
            </div>
            <p>
              <strong>Client:</strong> {booking.customer_name} ({booking.customer_email},{" "}
              {booking.customer_phone})
            </p>
            <p>
              <strong>Date & Time:</strong> {booking.booking_date} ·{" "}
              {minutesToLabel(Number(booking.start_minutes))} -{" "}
              {minutesToLabel(Number(booking.start_minutes) + 60)}
            </p>
            <p>
              <strong>Type:</strong> {booking.session_type}
            </p>
            <p>
              <strong>Location:</strong>{" "}
              {booking.location === "Other" && booking.location_custom
                ? `Other (${booking.location_custom})`
                : booking.location}
            </p>
            {!canModify && booking.status !== "CANCELLED" && (
              <p className="alert-err">
                Self-service changes and cancellations are locked within 3 hours of the session.
                Please contact directly.
              </p>
            )}
          </div>

          {canModify && (
            <form onSubmit={handleUpdate} className="card">
              <h2>Modify Booking</h2>

              <div className="field">
                <label>Date</label>
                <select value={bookingDate} onChange={(e) => setBookingDate(e.target.value)}>
                  {dates.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Time Slot</label>
                <select
                  value={startMinutes}
                  onChange={(e) => setStartMinutes(Number(e.target.value))}
                >
                  {slots.map((s) => (
                    <option
                      key={s.startMinutes}
                      value={s.startMinutes}
                      disabled={!s.available && s.startMinutes !== Number(booking.start_minutes)}
                    >
                      {s.label}
                      {!s.available && s.startMinutes !== Number(booking.start_minutes)
                        ? " (Unavailable)"
                        : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Session Type</label>
                <select
                  value={sessionType}
                  onChange={(e) =>
                    setSessionType(e.target.value as (typeof SESSION_TYPES)[number])
                  }
                >
                  {SESSION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Location</label>
                <select
                  value={location}
                  onChange={(e) => setLocation(e.target.value as (typeof LOCATIONS)[number])}
                >
                  {LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>

              {location === "Other" && (
                <div className="field">
                  <label>Custom Location</label>
                  <input
                    required
                    value={locationCustom}
                    onChange={(e) => setLocationCustom(e.target.value)}
                  />
                </div>
              )}

              <div className="field">
                <label>Notes</label>
                <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>

              <div className="row">
                <button type="submit" className="btn" disabled={saving}>
                  {saving ? "Saving..." : "Save Changes"}
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={saving}
                  onClick={handleCancel}
                >
                  Cancel Booking
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </main>
  );
}
