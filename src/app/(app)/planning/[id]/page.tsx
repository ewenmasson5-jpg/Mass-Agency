import Link from "next/link";
import { notFound } from "next/navigation";
import { assignShift, deleteShift, reportRevenue, updateShift } from "@/app/actions";
import { requireAdmin } from "@/lib/auth";
import { euros, fmt, hoursBetween, mondayOf, ymdInTz } from "@/lib/time";
import { Badge, Card, Flash, PageTitle, btn, btnDanger, btnGhost, input, label, timeSlots, type SP } from "@/components/ui";

type Suggestion = {
  chatter_id: string;
  full_name: string;
  is_busy: boolean;
  is_available: boolean;
  rph_creator: number | null;
  hours_creator: number;
  rph_global: number | null;
  hours_global: number;
};

export default async function ShiftPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await requireAdmin();

  const { data: shift } = await supabase
    .from("shifts")
    .select("id, creator_id, chatter_id, starts_at, ends_at, revenue, notes, creators(name, color)")
    .eq("id", id)
    .maybeSingle();
  if (!shift) notFound();

  const [{ data: sugData, error: sugErr }, { data: creators }, { data: current }] = await Promise.all([
    supabase.rpc("suggest_chatters", { p_shift_id: id }),
    supabase.from("creators").select("id, name").order("name"),
    shift.chatter_id
      ? supabase.from("profiles").select("full_name").eq("id", shift.chatter_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const suggestions = (sugData ?? []) as Suggestion[];
  const creator = shift.creators as unknown as { name: string; color: string } | null;
  const self = `/planning/${id}`;
  const week = mondayOf(ymdInTz(new Date(shift.starts_at)));
  const slots = timeSlots();
  const ended = new Date(shift.ends_at) <= new Date();

  return (
    <>
      <Link href={`/planning?week=${week}`} className="mb-3 inline-block text-sm text-indigo-600 hover:underline">← Retour au planning</Link>
      <PageTitle sub={`${fmt(shift.starts_at, "EEEE d MMMM, HH:mm")} – ${fmt(shift.ends_at, "HH:mm")} · ${hoursBetween(shift.starts_at, shift.ends_at)} h`}>
        <span className="mr-2 inline-block h-3 w-3 rounded-full" style={{ background: creator?.color }} />
        {creator?.name}
      </PageTitle>
      <Flash params={sp} />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card
            title="Choisir le chatter"
            actions={
              shift.chatter_id ? (
                <div className="flex items-center gap-2 text-sm">
                  <span>Assigné : <b>{current?.full_name ?? "?"}</b></span>
                  <form action={assignShift}>
                    <input type="hidden" name="id" value={id} />
                    <input type="hidden" name="chatter_id" value="" />
                    <input type="hidden" name="back" value={self} />
                    <button className={btnGhost} type="submit">Retirer</button>
                  </form>
                </div>
              ) : (
                <Badge tone="red">À pourvoir</Badge>
              )
            }
          >
            <p className="mb-3 text-xs text-zinc-500">
              Classement : chatters libres d&apos;abord, puis disponibles selon leurs dispos déclarées, puis CA/heure sur cette
              créatrice, puis CA/heure global (60 derniers jours, shifts avec CA déclaré).
            </p>
            {sugErr && <p className="text-sm text-red-600">{sugErr.message}</p>}
            {!suggestions?.length ? (
              <p className="text-sm text-zinc-500">Aucun chatter actif. Crée des comptes dans l&apos;onglet Chatters.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-200 text-left text-xs text-zinc-500">
                      <th className="py-2 pr-2">#</th>
                      <th className="py-2 pr-2">Chatter</th>
                      <th className="py-2 pr-2">Statut</th>
                      <th className="py-2 pr-2 text-right">€/h sur {creator?.name}</th>
                      <th className="py-2 pr-2 text-right">€/h global</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {suggestions.map((s, i) => {
                      const isCurrent = s.chatter_id === shift.chatter_id;
                      return (
                        <tr key={s.chatter_id} className={`border-b border-zinc-100 ${isCurrent ? "bg-indigo-50" : ""}`}>
                          <td className="py-2 pr-2 text-zinc-400">{i + 1}</td>
                          <td className="py-2 pr-2 font-medium">{s.full_name}</td>
                          <td className="py-2 pr-2">
                            {isCurrent ? (
                              <Badge tone="indigo">Assigné</Badge>
                            ) : s.is_busy ? (
                              <Badge tone="red">Déjà en shift</Badge>
                            ) : s.is_available ? (
                              <Badge tone="green">Dispo</Badge>
                            ) : (
                              <Badge tone="amber">Hors dispos</Badge>
                            )}
                          </td>
                          <td className="py-2 pr-2 text-right tabular-nums">
                            {s.rph_creator !== null ? `${euros(s.rph_creator)}` : "–"}
                            <span className="ml-1 text-xs text-zinc-400">({s.hours_creator} h)</span>
                          </td>
                          <td className="py-2 pr-2 text-right tabular-nums">
                            {s.rph_global !== null ? `${euros(s.rph_global)}` : "–"}
                            <span className="ml-1 text-xs text-zinc-400">({s.hours_global} h)</span>
                          </td>
                          <td className="py-2 text-right">
                            {!isCurrent && !s.is_busy && (
                              <form action={assignShift}>
                                <input type="hidden" name="id" value={id} />
                                <input type="hidden" name="chatter_id" value={s.chatter_id} />
                                <input type="hidden" name="back" value={self} />
                                <button className={btn + " px-3 py-1"} type="submit">Assigner</button>
                              </form>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-2 text-xs text-zinc-400">Entre parenthèses : nombre d&apos;heures mesurées. Sous ~20 h, le €/h est peu fiable.</p>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="CA du shift">
            <form action={reportRevenue} className="flex gap-2">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="back" value={self} />
              <input className={input} name="revenue" inputMode="decimal" placeholder="ex. 450" defaultValue={shift.revenue ?? ""} />
              <button className={btn} type="submit">OK</button>
            </form>
            <p className="mt-2 text-xs text-zinc-500">
              {shift.revenue !== null ? `Déclaré : ${euros(shift.revenue)}.` : ended ? "Pas encore déclaré par le chatter." : "Shift pas encore terminé."}{" "}
              En tant qu&apos;admin tu peux corriger ce montant.
            </p>
          </Card>

          <Card title="Modifier">
            <form action={updateShift} className="space-y-3">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="back" value={self} />
              <div>
                <label className={label}>Créatrice</label>
                <select className={input} name="creator_id" defaultValue={shift.creator_id}>
                  {creators?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className={label}>Date</label>
                <input className={input} type="date" name="date" defaultValue={ymdInTz(new Date(shift.starts_at))} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={label}>Début</label>
                  <select className={input} name="start" defaultValue={fmt(shift.starts_at, "HH:mm")}>
                    {slots.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className={label}>Fin</label>
                  <select className={input} name="end" defaultValue={fmt(shift.ends_at, "HH:mm")}>
                    {slots.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className={label}>Notes</label>
                <textarea className={input} name="notes" rows={2} defaultValue={shift.notes} />
              </div>
              <button className={btn + " w-full"} type="submit">Enregistrer</button>
            </form>
          </Card>

          <form action={deleteShift}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="back" value={`/planning?week=${week}`} />
            <button className={btnDanger + " w-full"} type="submit">Supprimer ce shift</button>
          </form>
        </div>
      </div>
    </>
  );
}
