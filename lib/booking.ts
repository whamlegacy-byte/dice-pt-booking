export const TIMEZONE = process.env.APP_TIMEZONE || "Europe/Amsterdam";
export const OPEN_MINUTES = 9 * 60 + 30; // 09:30
export const CLOSE_MINUTES = 23 * 60 + 30; // 23:30
export const SLOT_STEP = 30;
export const SLOT_DURATION = 60;
export const MAX_DAYS_AHEAD = 14;
export const MIN_SELF_SERVICE_HOURS = 3;

export const LOCATIONS = [
  "Basic-Fit (Branch 1)",
  "Basic-Fit (Branch 2)",
  "Basic-Fit (Branch 3)",
  "Other",
] as const;

export const SESSION_TYPES = ["Trial", "Regular Personal"] as const;

export function minutesToLabel(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function getAllSlotStarts(): number[] {
  const list: number[] = [];
  for (let m = OPEN_MINUTES; m + SLOT_DURATION <= CLOSE_MINUTES; m += SLOT_STEP) {
    list.push(m);
  }
  return list;
}

export function normalizeDutchPhone(raw: string): string | null {
  const cleaned = raw.replace(/[\s()-]/g, "");
  if (/^\+31[1-9]\d{8}$/.test(cleaned)) return cleaned;
  if (/^0031[1-9]\d{8}$/.test(cleaned)) return `+31${cleaned.slice(4)}`;
  if (/^0[1-9]\d{8}$/.test(cleaned)) return `+31${cleaned.slice(1)}`;
  return null;
}

export function getAmsterdamTodayDateString(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

export function addDaysToDateString(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function isWithinBookingRange(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const today = getAmsterdamTodayDateString();
  const maxDate = addDaysToDateString(today, MAX_DAYS_AHEAD);
  return dateStr >= today && dateStr <= maxDate;
}

export function amsterdamSlotToUtcMs(dateStr: string, startMinutes: number): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const h = Math.floor(startMinutes / 60);
  const min = startMinutes % 60;
  const guessUtc = Date.UTC(y, m - 1, d, h, min, 0);

  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = fmt.formatToParts(new Date(guessUtc));
  const py = Number(parts.find((p) => p.type === "year")?.value);
  const pm = Number(parts.find((p) => p.type === "month")?.value);
  const pd = Number(parts.find((p) => p.type === "day")?.value);
  const ph = Number(parts.find((p) => p.type === "hour")?.value);
  const pmin = Number(parts.find((p) => p.type === "minute")?.value);
  const actualUtc = Date.UTC(py, pm - 1, pd, ph, pmin, 0);
  const offsetMs = actualUtc - guessUtc;

  return guessUtc - offsetMs;
}

export function canCustomerModify(dateStr: string, startMinutes: number): boolean {
  const slotMs = amsterdamSlotToUtcMs(dateStr, startMinutes);
  const diffHours = (slotMs - Date.now()) / (1000 * 60 * 60);
  return diffHours >= MIN_SELF_SERVICE_HOURS;
}

export function overlaps(startA: number, startB: number): boolean {
  const endA = startA + SLOT_DURATION;
  const endB = startB + SLOT_DURATION;
  return startA < endB && startB < endA;
}
