"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrent, readableError, requireAdmin } from "@/lib/auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { addDays, isHm, isYmd, tzToUtc } from "@/lib/time";

// ---------------------------------------------------------------------------
// Utilitaires
// ---------------------------------------------------------------------------

function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}

/** Chemin de retour sûr (interne uniquement). */
function back(fd: FormData, fallback: string): string {
  const b = str(fd, "back");
  return b.startsWith("/") && !b.startsWith("//") ? b : fallback;
}

function withMsg(path: string, key: "error" | "ok", msg: string): string {
  const url = new URL(path, "http://x");
  url.searchParams.delete("error");
  url.searchParams.delete("ok");
  url.searchParams.set(key, msg);
  return url.pathname + url.search;
}

function fail(path: string, msg: string): never {
  redirect(withMsg(path, "error", msg));
}

function done(path: string, msg: string): never {
  revalidatePath("/", "layout");
  redirect(withMsg(path, "ok", msg));
}

/** Calcule début/fin UTC ; si fin <= début, le shift finit le lendemain. */
function shiftTimes(date: string, start: string, end: string) {
  if (!isYmd(date) || !isHm(start) || !isHm(end)) return null;
  const startsAt = tzToUtc(date, start);
  const endsAt = tzToUtc(end <= start ? addDays(date, 1) : date, end);
  return { starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString() };
}

// ---------------------------------------------------------------------------
// Authentification
// ---------------------------------------------------------------------------

export async function signIn(fd: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: str(fd, "email"),
    password: str(fd, "password"),
  });
  if (error) redirect("/login?error=" + encodeURIComponent("Email ou mot de passe incorrect."));
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function changePassword(fd: FormData) {
  const { supabase } = await getCurrent();
  const to = back(fd, "/");
  const pwd = str(fd, "password");
  if (pwd.length < 8) fail(to, "Le mot de passe doit faire au moins 8 caractères.");
  const { error } = await supabase.auth.updateUser({ password: pwd });
  if (error) fail(to, error.message);
  done(to, "Mot de passe modifié.");
}

// ---------------------------------------------------------------------------
// Créatrices
// ---------------------------------------------------------------------------

export async function createCreator(fd: FormData) {
  const { supabase } = await requireAdmin();
  const to = back(fd, "/creatrices");
  const name = str(fd, "name");
  if (!name) fail(to, "Nom obligatoire.");
  const color = /^#[0-9a-f]{6}$/i.test(str(fd, "color")) ? str(fd, "color") : "#6366f1";
  const { error } = await supabase.from("creators").insert({ name, color, notes: str(fd, "notes") });
  if (error) fail(to, readableError(error));
  done(to, `Créatrice « ${name} » ajoutée.`);
}

export async function toggleCreator(fd: FormData) {
  const { supabase } = await requireAdmin();
  const to = back(fd, "/creatrices");
  const { error } = await supabase
    .from("creators")
    .update({ active: str(fd, "active") === "true" })
    .eq("id", str(fd, "id"));
  if (error) fail(to, readableError(error));
  done(to, "Créatrice mise à jour.");
}

// ---------------------------------------------------------------------------
// Chatters
// ---------------------------------------------------------------------------

export async function createChatter(fd: FormData) {
  await requireAdmin();
  const to = back(fd, "/chatters");
  const fullName = str(fd, "full_name");
  const email = str(fd, "email").toLowerCase();
  const password = str(fd, "password");
  if (!fullName || !email) fail(to, "Nom et email obligatoires.");
  if (password.length < 8) fail(to, "Mot de passe provisoire : 8 caractères minimum.");

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error) fail(to, error.message);
  done(to, `Compte créé pour ${fullName}. Transmets-lui son email et son mot de passe provisoire.`);
}

export async function toggleChatter(fd: FormData) {
  const { supabase, profile } = await requireAdmin();
  const to = back(fd, "/chatters");
  const id = str(fd, "id");
  if (id === profile.id) fail(to, "Tu ne peux pas désactiver ton propre compte.");
  const { error } = await supabase
    .from("profiles")
    .update({ active: str(fd, "active") === "true" })
    .eq("id", id);
  if (error) fail(to, readableError(error));
  done(to, "Chatter mis à jour.");
}

// ---------------------------------------------------------------------------
// Shifts
// ---------------------------------------------------------------------------

export async function createShift(fd: FormData) {
  const { supabase } = await requireAdmin();
  const to = back(fd, "/planning");
  const date = str(fd, "date");
  const start = str(fd, "start");
  const end = str(fd, "end");
  const creatorId = str(fd, "creator_id");
  const chatterId = str(fd, "chatter_id") || null;
  const wholeWeek = str(fd, "whole_week") === "on";

  if (!creatorId) fail(to, "Choisis une créatrice.");
  const first = shiftTimes(date, start, end);
  if (!first) fail(to, "Date ou horaires invalides.");

  const days = wholeWeek ? Array.from({ length: 7 }, (_, i) => addDays(date, i)) : [date];
  const rows = days.map((d) => ({ creator_id: creatorId, chatter_id: chatterId, ...shiftTimes(d, start, end)! }));

  // Insertion une par une : un conflit sur un jour n'empêche pas les autres.
  let ok = 0;
  const conflicts: string[] = [];
  for (const row of rows) {
    const { error } = await supabase.from("shifts").insert(row);
    if (!error) ok++;
    else if (error.code === "23P01") {
      const { error: e2 } = await supabase.from("shifts").insert({ ...row, chatter_id: null });
      if (!e2) ok++;
      conflicts.push(row.starts_at.slice(0, 10));
    } else fail(to, readableError(error));
  }
  const msg = conflicts.length
    ? `${ok} shift(s) créé(s). Chatter déjà pris sur ${conflicts.length} jour(s) : ces shifts sont « à pourvoir ».`
    : `${ok} shift(s) créé(s).`;
  done(to, msg);
}

export async function updateShift(fd: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(fd, "id");
  const to = back(fd, `/planning/${id}`);
  const times = shiftTimes(str(fd, "date"), str(fd, "start"), str(fd, "end"));
  if (!times) fail(to, "Date ou horaires invalides.");
  const { error } = await supabase
    .from("shifts")
    .update({ ...times, creator_id: str(fd, "creator_id"), notes: str(fd, "notes") })
    .eq("id", id);
  if (error) fail(to, readableError(error));
  done(to, "Shift modifié.");
}

export async function assignShift(fd: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(fd, "id");
  const to = back(fd, `/planning/${id}`);
  const chatterId = str(fd, "chatter_id") || null;
  const { error } = await supabase.from("shifts").update({ chatter_id: chatterId }).eq("id", id);
  if (error) fail(to, readableError(error));
  done(to, chatterId ? "Chatter assigné." : "Chatter retiré : shift à pourvoir.");
}

export async function deleteShift(fd: FormData) {
  const { supabase } = await requireAdmin();
  const to = back(fd, "/planning");
  const { error } = await supabase.from("shifts").delete().eq("id", str(fd, "id"));
  if (error) fail(to, readableError(error));
  done(to, "Shift supprimé.");
}

export async function copyWeek(fd: FormData) {
  const { supabase } = await requireAdmin();
  const week = str(fd, "week");
  const to = back(fd, "/planning");
  if (!isYmd(week)) fail(to, "Semaine invalide.");
  const { data, error } = await supabase.rpc("copy_week", { p_week_start: week });
  if (error) fail(to, readableError(error));
  done(`/planning?week=${addDays(week, 7)}`, `${data ?? 0} shift(s) copié(s) sur la semaine suivante.`);
}

export async function reportRevenue(fd: FormData) {
  const { supabase } = await getCurrent();
  const to = back(fd, "/mes-shifts");
  const amount = Number(str(fd, "revenue").replace(",", "."));
  if (!Number.isFinite(amount) || amount < 0) fail(to, "Montant invalide.");
  const { error } = await supabase.rpc("report_shift_revenue", {
    p_shift_id: str(fd, "id"),
    p_revenue: Math.round(amount * 100) / 100,
  });
  if (error) fail(to, readableError(error));
  done(to, "CA enregistré.");
}

// ---------------------------------------------------------------------------
// Disponibilités
// ---------------------------------------------------------------------------

export async function addAvailability(fd: FormData) {
  const { supabase, profile } = await getCurrent();
  const to = back(fd, "/mes-shifts");
  const start = str(fd, "start");
  const end = str(fd, "end");
  const weekdays = fd.getAll("weekday").map(Number).filter((n) => n >= 1 && n <= 7);
  if (!weekdays.length) fail(to, "Coche au moins un jour.");
  if (!isHm(start) || !(isHm(end) || end === "24:00")) fail(to, "Horaires invalides.");
  if (end !== "24:00" && end <= start) fail(to, "L'heure de fin doit être après l'heure de début (utilise 24:00 pour minuit).");

  const { error } = await supabase.from("availabilities").insert(
    weekdays.map((weekday) => ({ chatter_id: profile.id, weekday, start_time: start, end_time: end })),
  );
  if (error) fail(to, readableError(error));
  done(to, "Disponibilités ajoutées.");
}

export async function deleteAvailability(fd: FormData) {
  const { supabase } = await getCurrent();
  const to = back(fd, "/mes-shifts");
  const { error } = await supabase.from("availabilities").delete().eq("id", str(fd, "id"));
  if (error) fail(to, readableError(error));
  done(to, "Disponibilité supprimée.");
}
