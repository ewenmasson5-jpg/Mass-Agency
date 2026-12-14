import Link from "next/link";
import { copyWeek, createShift } from "@/app/actions";
import { requireAdmin } from "@/lib/auth";
import { addDays, euros, fmt, hoursBetween, mondayOf, tzToUtc, WEEKDAYS, ymdInTz } from "@/lib/time";
import { Badge, Card, Flash, PageTitle, btn, btnGhost, input, label, one, timeSlots, type SP } from "@/components/ui";

type Shift = {
  id: string;
  creator_id: string;
  chatter_id: string | null;
  starts_at: string;
  ends_at: string;
  revenue: number | null;
};

export default async function PlanningPage({ searchParams }: { searchParams: SP }) {
  const params = await searchParams;
  const { supabase } = await requireAdmin();

  const week = mondayOf(one(params.week));
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const from = tzToUtc(week, "00:00").toISOString();
  const to = tzToUtc(addDays(week, 7), "00:00").toISOString();
  const today = ymdInTz(new Date());
  const self = `/planning?week=${week}`;

  const [{ data: creators }, { data: chatters }, { data: shifts }] = await Promise.all([
    supabase.from("creators").select("id, name, color").eq("active", true).order("name"),
    supabase.from("profiles").select("id, full_name").eq("role", "chatter").eq("active", true).order("full_name"),
    supabase
      .from("shifts")
      .select("id, creator_id, chatter_id, starts_at, ends_at, revenue")
      .gte("starts_at", from)
      .lt("starts_at", to)
      .order("starts_at")
      .returns<Shift[]>(),
  ]);

  const chatterName = new Map((chatters ?? []).map((c) => [c.id, c.full_name]));
  // Les chatters désactivés gardent leur nom sur les anciens shifts.
  const missingIds = [...new Set((shifts ?? []).map((s) => s.chatter_id).filter((id): id is string => !!id && !chatterName.has(id)))];
  if (missingIds.length) {
    const { data } = await supabase.from("profiles").select("id, full_name").in("id", missingIds);
    data?.forEach((p) => chatterName.set(p.id, `${p.full_name} (inactif)`));
  }

  const byCell = new Map<string, Shift[]>();
  for (const s of shifts ?? []) {
    const key = `${s.creator_id}|${ymdInTz(new Date(s.starts_at))}`;
    byCell.set(key, [...(byCell.get(key) ?? []), s]);
  }

  const all = shifts ?? [];
  const unassigned = all.filter((s) => !s.chatter_id).length;
  const totalHours = all.reduce((h, s) => h + hoursBetween(s.starts_at, s.ends_at), 0);
  const revenue = all.reduce((r, s) => r + (s.revenue ?? 0), 0);
  const slots = timeSlots();

  return (
    <>
      <PageTitle sub={`Semaine du ${fmt(tzToUtc(week, "12:00"), "d MMMM yyyy")} · heures de Paris`}>Planning</PageTitle>
      <Flash params={params} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link className={btnGhost} href={`/planning?week=${addDays(week, -7)}`}>← Semaine préc.</Link>
        <Link className={btnGhost} href="/planning">Cette semaine</Link>
        <Link className={btnGhost} href={`/planning?week=${addDays(week, 7)}`}>Semaine suiv. →</Link>
        <form action={copyWeek} className="ml-auto">
          <input type="hidden" name="week" value={week} />
          <input type="hidden" name="back" value={self} />
          <button className={btnGhost} type="submit" title="Recopie tous les shifts de cette semaine sur la suivante">
            Copier vers la semaine suivante
          </button>
        </form>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat label="Shifts" value={String(all.length)} />
        <Stat label="À pourvoir" value={String(unassigned)} alert={unassigned > 0} />
        <Stat label="Heures planifiées" value={`${Math.round(totalHours)} h`} sub={revenue ? `CA déclaré : ${euros(revenue)}` : undefined} />
      </div>

      {!creators?.length ? (
        <Card>
          <p className="text-sm text-zinc-600">
            Aucune créatrice active. <Link className="text-indigo-600 underline" href="/creatrices">Ajoute ta première créatrice</Link>.
          </p>
        </Card>
      ) : (
        <div className="mb-6 overflow-x-auto rounded-xl border border-zinc-200 bg-white shadow-sm">
          <table className="w-full min-w-[900px] table-fixed border-collapse text-sm">
            <thead>
              <tr className="bg-zinc-50">
                <th className="w-36 border-b border-zinc-200 p-2 text-left font-medium text-zinc-500">Créatrice</th>
                {days.map((d, i) => (
                  <th key={d} className={`border-b border-l border-zinc-200 p-2 text-left font-medium ${d === today ? "bg-indigo-50 text-indigo-700" : "text-zinc-500"}`}>
                    {WEEKDAYS[i].slice(0, 3)} {fmt(tzToUtc(d, "12:00"), "d/MM")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {creators.map((c) => (
                <tr key={c.id} className="align-top">
                  <td className="border-b border-zinc-100 p-2 font-medium">
                    <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                    {c.name}
                  </td>
                  {days.map((d) => (
                    <td key={d} className={`border-b border-l border-zinc-100 p-1.5 ${d === today ? "bg-indigo-50/40" : ""}`}>
                      <div className="space-y-1">
                        {(byCell.get(`${c.id}|${d}`) ?? []).map((s) => (
                          <Link
                            key={s.id}
                            href={`/planning/${s.id}`}
                            className={`block rounded-md border px-2 py-1 text-xs leading-tight hover:shadow ${
                              s.chatter_id ? "border-zinc-200 bg-white" : "border-red-300 bg-red-50"
                            }`}
                            style={{ borderLeft: `3px solid ${c.color}` }}
                          >
                            <div className="font-medium text-zinc-800">
                              {fmt(s.starts_at, "HH:mm")}–{fmt(s.ends_at, "HH:mm")}
                            </div>
                            <div className={s.chatter_id ? "truncate text-zinc-600" : "font-medium text-red-700"}>
                              {s.chatter_id ? chatterName.get(s.chatter_id) ?? "?" : "À pourvoir"}
                            </div>
                            {s.revenue !== null && <div className="text-emerald-700">{euros(s.revenue)}</div>}
                          </Link>
                        ))}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!!creators?.length && (
        <Card title="Ajouter un shift">
          <form action={createShift} className="grid grid-cols-2 gap-3 md:grid-cols-6">
            <input type="hidden" name="back" value={self} />
            <div className="col-span-2 md:col-span-1">
              <label className={label}>Créatrice</label>
              <select className={input} name="creator_id" required>
                {creators.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="col-span-2 md:col-span-1">
              <label className={label}>Date</label>
              <input className={input} type="date" name="date" defaultValue={days.includes(today) ? today : week} required />
            </div>
            <div>
              <label className={label}>Début</label>
              <select className={input} name="start" defaultValue="08:00">
                {slots.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className={label}>Fin</label>
              <select className={input} name="end" defaultValue="16:00">
                {slots.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div className="col-span-2 md:col-span-1">
              <label className={label}>Chatter (optionnel)</label>
              <select className={input} name="chatter_id" defaultValue="">
                <option value="">— À pourvoir —</option>
                {chatters?.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
              </select>
            </div>
            <div className="col-span-2 flex flex-col justify-end gap-2 md:col-span-1">
              <label className="flex items-center gap-2 text-xs text-zinc-600">
                <input type="checkbox" name="whole_week" /> Répéter 7 jours
              </label>
              <button className={btn} type="submit">Ajouter</button>
            </div>
          </form>
          <p className="mt-3 text-xs text-zinc-500">
            Si l&apos;heure de fin est avant l&apos;heure de début, le shift se termine le lendemain (ex. 22:00 → 06:00).
            Laisse le chatter vide puis clique sur le shift pour voir les meilleurs chatters disponibles.
          </p>
        </Card>
      )}
    </>
  );
}

function Stat({ label, value, sub, alert }: { label: string; value: string; sub?: string; alert?: boolean }) {
  return (
    <div className={`rounded-xl border bg-white p-3 shadow-sm ${alert ? "border-red-200" : "border-zinc-200"}`}>
      <div className="text-xs text-zinc-500">{label}</div>
      <div className={`text-xl font-bold ${alert ? "text-red-600" : "text-zinc-900"}`}>{value}</div>
      {sub && <div className="text-xs text-zinc-500">{sub}</div>}
      {alert && <Badge tone="red">à compléter</Badge>}
    </div>
  );
}
