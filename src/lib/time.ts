import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { fr } from "date-fns/locale";

/** Fuseau de référence de l'agence. Doit correspondre à public.app_tz() dans le SQL. */
export const TZ = "Europe/Paris";

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isYmd(v: unknown): v is string {
  return typeof v === "string" && YMD.test(v);
}
export function isHm(v: unknown): v is string {
  return typeof v === "string" && HM.test(v);
}

/** Date (YYYY-MM-DD) à Paris pour un instant donné. */
export function ymdInTz(d: Date): string {
  return formatInTimeZone(d, TZ, "yyyy-MM-dd");
}

/** Ajoute n jours à une date calendaire YYYY-MM-DD. */
export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Lundi de la semaine contenant ymd (ou aujourd'hui à Paris). */
export function mondayOf(ymd?: string): string {
  const base = isYmd(ymd) ? ymd : ymdInTz(new Date());
  const dow = new Date(`${base}T12:00:00Z`).getUTCDay(); // 0 = dimanche
  return addDays(base, -((dow + 6) % 7));
}

/** Instant UTC correspondant à une date + heure à Paris. */
export function tzToUtc(ymd: string, hm: string): Date {
  return fromZonedTime(`${ymd}T${hm}:00`, TZ);
}

export function fmt(d: Date | string, pattern: string): string {
  return formatInTimeZone(typeof d === "string" ? new Date(d) : d, TZ, pattern, { locale: fr });
}

export function hoursBetween(a: string, b: string): number {
  return (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000;
}

export function euros(n: number | null | undefined): string {
  if (n === null || n === undefined) return "–";
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(Number(n));
}

export const WEEKDAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
