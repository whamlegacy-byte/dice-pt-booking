"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LOCATIONS, SESSION_TYPES } from "@/lib/booking";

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

export default function BookingPage() {
  const dates = getAmsterdamDates14();
  const [selectedDate, setSelectedDate] = useState<string>(dates[0]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);
  const [selectedStart, setSelectedStart] = useState<number | null>(null);

  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [sessionType, setSessionType] = useState<(typeof SESSION_TYPES)[number]>("Trial");
  const [location, setLocation] = useState<(typeof LOCATIONS)[number]>("Basic-Fit (Branch 1)");
  const [locationCustom, setLocationCustom] = useState("");
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [manageUrl, setManageUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingSlots(true);
    setSelectedStart(null);
    fetch(`/api/availability?date=${encodeURIComponent(selectedDate)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setSlots(Array.isArray(data.slots) ? data.slots : []);
      })
      .catch(() => {
        if (active) setSlots([]);
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [selectedDate]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setManageUrl(null);

    if (selectedStart === null) {
      setErrorMsg("Please select an available time slot.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          customerEmail,
          customerPhone,
          bookingDate: selectedDate,
          startMinutes: selectedStart,
          sessionType,
          location,
          locationCustom: location === "Other" ? locationCustom : null,
          notes: notes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to create booking.");
        return;
      }

      const token = data.booking?.manage_token;
      if (token) {
        setManageUrl(`${window.location.origin}/manage/${token}`);
      }
      setCustomerName("");
      setCustomerEmail("");
      setCustomerPhone("");
      setLocationCustom("");
      setNotes("");
      setSelectedStart(null);

      const refresh = await fetch(`/api/availability?date=${encodeURIComponent(selectedDate)}`);
      const refreshData = await refresh.json();
      setSlots(Array.isArray(refreshData.slots) ? refreshData.slots : []);
    } catch {
      setErrorMsg("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="container">
      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div>
            <h1>Dice PT Booking</h1>
            <p className="muted">
              09:30–23:30 (Europe/Amsterdam) · 1-hour sessions · Book up to 14 days ahead
            </p>
          </div>
          <Link href="/admin" className="btn btn-secondary">
            Admin
          </Link>
        </div>
      </div>

      {manageUrl && (
        <div className="alert-ok">
          <strong>Booking confirmed!</strong> Save your manage link to modify or cancel up to 3
          hours before your session:
          <div style={{ marginTop: 6, wordBreak: "break-all" }}>
            <Link href={manageUrl.replace(window.location.origin, "")}>{manageUrl}</Link>
          </div>
        </div>
      )}

      {errorMsg && <div className="alert-err">{errorMsg}</div>}

      <div className="card">
        <h2>1. Select Date</h2>
        <div className="field">
          <select value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)}>
            {dates.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <h2>2. Select Time Slot</h2>
        {loadingSlots ? (
          <p className="muted">Loading slots...</p>
        ) : (
          <div className="grid-slots">
            {slots.map((slot) => (
              <button
                key={slot.startMinutes}
                type="button"
                disabled={!slot.available}
                onClick={() => setSelectedStart(slot.startMinutes)}
                className={`slot-btn ${selectedStart === slot.startMinutes ? "selected" : ""}`}
              >
                {slot.label.slice(0, 5)}
              </button>
            ))}
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="card">
        <h2>3. Your Details</h2>

        <div className="field">
          <label htmlFor="name">Full Name *</label>
          <input
            id="name"
            required
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Alex Jansen"
          />
        </div>

        <div className="field">
          <label htmlFor="email">Email *</label>
          <input
            id="email"
            type="email"
            required
            value={customerEmail}
            onChange={(e) => setCustomerEmail(e.target.value)}
            placeholder="alex@example.com"
          />
        </div>

        <div className="field">
          <label htmlFor="phone">Phone (Dutch format) *</label>
          <input
            id="phone"
            required
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="0612345678 or +31612345678"
          />
        </div>

        <div className="field">
          <label htmlFor="sessionType">Session Type *</label>
          <select
            id="sessionType"
            value={sessionType}
            onChange={(e) => setSessionType(e.target.value as (typeof SESSION_TYPES)[number])}
          >
            {SESSION_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="location">Location *</label>
          <select
            id="location"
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
            <label htmlFor="locationCustom">Custom Location *</label>
            <input
              id="locationCustom"
              required
              value={locationCustom}
              onChange={(e) => setLocationCustom(e.target.value)}
              placeholder="Gym name or address"
            />
          </div>
        )}

        <div className="field">
          <label htmlFor="notes">Requests / Notes (optional)</label>
          <textarea
            id="notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Goals, injuries, or preferences"
          />
        </div>

        <button type="submit" className="btn" disabled={submitting}>
          {submitting ? "Submitting..." : "Confirm Booking"}
        </button>
      </form>
    </main>
  );
}
