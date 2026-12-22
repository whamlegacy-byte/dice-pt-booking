"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { minutesToLabel } from "@/lib/booking";

interface BookingRow {
  id: string;
  manage_token: string;
  booking_date: string;
  start_minutes: number;
  session_type: string;
  location: string;
  location_custom: string | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  notes: string | null;
  admin_notes: string | null;
  status: string;
}

interface BlockRow {
  id: string;
  block_date: string;
  block_type: "FULL_DAY" | "RANGE";
  start_minutes: number | null;
  end_minutes: number | null;
  reason: string | null;
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [blocks, setBlocks] = useState<BlockRow[]>([]);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const [blockDate, setBlockDate] = useState("");
  const [blockType, setBlockType] = useState<"FULL_DAY" | "RANGE">("FULL_DAY");
  const [startMinutes, setStartMinutes] = useState(570);
  const [endMinutes, setEndMinutes] = useState(690);
  const [reason, setReason] = useState("");

  async function loadAll() {
    setLoading(true);
    try {
      const [bRes, blkRes] = await Promise.all([
        fetch("/api/admin/bookings"),
        fetch("/api/admin/blocks"),
      ]);
      if (bRes.status === 401 || blkRes.status === 401) {
        router.push("/admin");
        return;
      }
      const bData = await bRes.json();
      const blkData = await blkRes.json();
      const list: BookingRow[] = Array.isArray(bData.bookings) ? bData.bookings : [];
      setBookings(list);
      const drafts: Record<string, string> = {};
      for (const item of list) drafts[item.id] = item.admin_notes || "";
      setNotesDraft(drafts);
      setBlocks(Array.isArray(blkData.blocks) ? blkData.blocks : []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function copyManageUrl(token: string) {
    const url = `${window.location.origin}/manage/${token}`;
    await navigator.clipboard.writeText(url);
    setMsg("Manage URL copied.");
  }

  async function saveAdminNotes(id: string) {
    setMsg(null);
    const res = await fetch(`/api/admin/bookings/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ adminNotes: notesDraft[id] ?? "" }),
    });
    if (res.ok) {
      setMsg("Admin notes saved.");
      await loadAll();
    }
  }

  async function cancelBooking(id: string) {
    setMsg(null);
    const res = await fetch(`/api/admin/bookings/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "CANCELLED" }),
    });
    if (res.ok) {
      setMsg("Booking cancelled.");
      await loadAll();
    }
  }

  async function addBlock(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/admin/blocks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        blockDate,
        blockType,
        startMinutes: blockType === "RANGE" ? startMinutes : null,
        endMinutes: blockType === "RANGE" ? endMinutes : null,
        reason: reason || null,
      }),
    });
    if (res.ok) {
      setBlockDate("");
      setReason("");
      setMsg("Blocked slot added.");
      await loadAll();
    }
  }

  async function deleteBlock(id: string) {
    setMsg(null);
    const res = await fetch(`/api/admin/blocks/${id}`, { method: "DELETE" });
    if (res.ok) {
      setMsg("Blocked slot removed.");
      await loadAll();
    }
  }

  return (
    <main className="container">
      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h1>Admin Dashboard</h1>
          <Link href="/" className="btn btn-secondary">
            Booking Page
          </Link>
        </div>
      </div>

      {msg && <div className="alert-ok">{msg}</div>}
      {loading && <div className="card">Loading...</div>}

      <div className="card">
        <h2>Bookings ({bookings.length})</h2>
        {bookings.length === 0 ? (
          <p className="muted">No bookings yet.</p>
        ) : (
          bookings.map((b) => (
            <div
              key={b.id}
              style={{
                borderTop: "1px solid #e5e7eb",
                paddingTop: 14,
                marginTop: 14,
              }}
            >
              <div className="row" style={{ justifyContent: "space-between" }}>
                <strong>
                  {b.booking_date} · {minutesToLabel(Number(b.start_minutes))} -{" "}
                  {minutesToLabel(Number(b.start_minutes) + 60)}
                </strong>
                <span className="badge">{b.status}</span>
              </div>
              <p className="muted">
                {b.customer_name} · {b.customer_email} · {b.customer_phone}
              </p>
              <p className="muted">
                {b.session_type} ·{" "}
                {b.location === "Other" && b.location_custom
                  ? `Other (${b.location_custom})`
                  : b.location}
              </p>
              {b.notes && <p>Client notes: {b.notes}</p>}

              <div className="field">
                <label>Admin Notes</label>
                <input
                  value={notesDraft[b.id] ?? ""}
                  onChange={(e) =>
                    setNotesDraft((prev) => ({ ...prev, [b.id]: e.target.value }))
                  }
                  placeholder="Internal notes"
                />
              </div>

              <div className="row">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => copyManageUrl(b.manage_token)}
                >
                  Copy Manage URL
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => saveAdminNotes(b.id)}
                >
                  Save Notes
                </button>
                {b.status !== "CANCELLED" && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => cancelBooking(b.id)}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <form onSubmit={addBlock} className="card">
        <h2>Add Blocked Time</h2>
        <div className="field">
          <label>Date (YYYY-MM-DD)</label>
          <input
            type="date"
            required
            value={blockDate}
            onChange={(e) => setBlockDate(e.target.value)}
          />
        </div>
        <div className="field">
          <label>Type</label>
          <select
            value={blockType}
            onChange={(e) => setBlockType(e.target.value as "FULL_DAY" | "RANGE")}
          >
            <option value="FULL_DAY">Full Day</option>
            <option value="RANGE">Time Range</option>
          </select>
        </div>
        {blockType === "RANGE" && (
          <div className="row" style={{ marginBottom: 14 }}>
            <div style={{ flex: 1 }}>
              <label>Start Minutes (e.g. 570 = 09:30)</label>
              <input
                type="number"
                value={startMinutes}
                onChange={(e) => setStartMinutes(Number(e.target.value))}
              />
            </div>
            <div style={{ flex: 1 }}>
              <label>End Minutes (e.g. 750 = 12:30)</label>
              <input
                type="number"
                value={endMinutes}
                onChange={(e) => setEndMinutes(Number(e.target.value))}
              />
            </div>
          </div>
        )}
        <div className="field">
          <label>Reason (optional)</label>
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Personal errand / shift"
          />
        </div>
        <button type="submit" className="btn">
          Add Block
        </button>
      </form>

      <div className="card">
        <h2>Blocked Slots ({blocks.length})</h2>
        {blocks.length === 0 ? (
          <p className="muted">No blocked slots.</p>
        ) : (
          blocks.map((blk) => (
            <div
              key={blk.id}
              className="row"
              style={{ justifyContent: "space-between", marginBottom: 10 }}
            >
              <div>
                <strong>{blk.block_date}</strong> · {blk.block_type}
                {blk.block_type === "RANGE" &&
                  blk.start_minutes !== null &&
                  blk.end_minutes !== null &&
                  ` (${minutesToLabel(Number(blk.start_minutes))} - ${minutesToLabel(
                    Number(blk.end_minutes)
                  )})`}
                {blk.reason ? ` — ${blk.reason}` : ""}
              </div>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => deleteBlock(blk.id)}
              >
                Delete
              </button>
            </div>
          ))
        )}
      </div>
    </main>
  );
}
