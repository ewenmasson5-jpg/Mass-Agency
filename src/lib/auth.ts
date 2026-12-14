import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Profile = { id: string; full_name: string; role: "admin" | "chatter"; active: boolean };

export async function getCurrent() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, role, active")
    .eq("id", userId)
    .single<Profile>();

  if (!profile || !profile.active) {
    await supabase.auth.signOut();
    redirect("/login?error=" + encodeURIComponent("Compte désactivé ou introuvable."));
  }
  return { supabase, profile };
}

export async function requireAdmin() {
  const ctx = await getCurrent();
  if (ctx.profile.role !== "admin") redirect("/mes-shifts");
  return ctx;
}

/** Message d'erreur lisible à partir d'une erreur Postgres/Supabase. */
export function readableError(e: { message?: string; code?: string } | null | undefined): string {
  if (!e) return "Erreur inconnue";
  if (e.code === "23P01") return "Ce chatter a déjà un shift sur ce créneau.";
  if (e.code === "23514") return "Horaires invalides (fin avant début, ou shift de plus de 16 h).";
  return e.message ?? "Erreur inconnue";
}
