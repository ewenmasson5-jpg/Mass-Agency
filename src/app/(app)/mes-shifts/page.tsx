import { addAvailability, changePassword, deleteAvailability, reportRevenue } from "@/app/actions";
import { getCurrent } from "@/lib/auth";
import { euros, fmt, hoursBetween, WEEKDAYS } from "@/lib/time";
import { Badge, Card, Flash, PageTitle, btn, input, label, timeSlots, type SP } from "@/components/ui";

type Row = {
  id: string;
  starts_at: string;
  ends_at: string;
  revenue: number | null;
  notes: string;
  creators: { name: string; color: string } | null;
};

export default async function MyShiftsPage({ searchParams }: { searchParams: SP }) {
  const params = await searchParams;
  const { supabase, profile } = await getCurrent();
  const now = new Date();
  const since = new Date(now.getTime() - 30 * 86_400_000).toISOString();

  const [{ data: shifts }, { data: avail }] = await Promise.all([
    supabase
      .from("shifts")
      .select("id, starts_at, ends_at, revenue, notes, creators(name, color)")
      .eq("chatter_id", profile.id)
      .gte("ends_at", since)
      .order("starts_at")
      .returns<Row[]>(),
    supabase
      .from("availabilities")
      .select("id, weekday, start_time, end_time")
      .eq("chatter_id", profile.id)
      .order("weekday")
      .order("start_time"),
  ]);

  const all = shifts ?? [];
  const upcoming = all.filter((s) => new Date(s.ends_at) > now);
  const toReport = all.filter((s) => new Date(s.starts_at) <= now && s.revenue === null);
  const history = all.filter((s) => new Date(s.ends_at) <= now && s.revenue !== null).reverse();
  const hours = history.reduce((h, s) => h + hoursBetween(s.starts_at, s.ends_at), 0);
  const revenue = history.reduce((r, s) => r + Number(s.revenue), 0);
  const startSlots = timeSlots();
  const endSlots = timeSlots(true).slice(1);

  return (
    <>
      <PageTitle sub="Horaires affichés en heure de Paris.">Salut {profile.full_name}</PageTitle>
      <Flash params={params} />

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          {toReport.length > 0 && (
            <Card title={`CA à déclarer (${toReport.length})`}>
              <ul className="space-y-2">
                {toReport.map((s) => (
                  <li key={s.id} className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                    <div className="mb-2 text-sm">
                      <b>{s.creators?.name}</b> · {fmt(s.starts_at, "EEE d MMM HH:mm")}–{fmt(s.ends_at, "HH:mm")}
                    </div>
                    <form action={reportRevenue} className="flex gap-2">
                      <input type="hidden" name="id" value={s.id} />
                      <input className={input} name="revenue" inputMode="decimal" placeholder="CA total du shift en €" required />
                      <button className={btn} type="submit">Valider</button>
                    </form>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-zinc-500">Une fois validé, seul l&apos;admin peut corriger le montant.</p>
            </Card>
          )}

          <Card title="Mes prochains shifts">
            {!upcoming.length ? (
              <p className="text-sm text-zinc-500">Aucun shift prévu.</p>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {upcoming.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 py-2 text-sm">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.creators?.color }} />
                    <div className="flex-1">
                      <div className="font-medium capitalize">{fmt(s.starts_at, "EEEE d MMMM")}</div>
                      <div className="text-zinc-500">
                        {fmt(s.starts_at, "HH:mm")}–{fmt(s.ends_at, "HH:mm")} · {s.creators?.name}
                        {s.notes && ` · ${s.notes}`}
                      </div>
                    </div>
                    {new Date(s.starts_at) <= now && <Badge tone="green">en cours</Badge>}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Mes 30 derniers jours">
            <p className="mb-2 text-sm">
              {Math.round(hours)} h · {euros(revenue)} · <b>{hours ? euros(revenue / hours) : "–"}/h</b>
            </p>
            <ul className="max-h-64 divide-y divide-zinc-100 overflow-y-auto text-sm">
              {history.map((s) => (
                <li key={s.id} className="flex justify-between py-1.5">
                  <span>{fmt(s.starts_at, "d MMM HH:mm")} · {s.creators?.name}</span>
                  <span className="tabular-nums">{euros(s.revenue)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Mes disponibilités">
            <p className="mb-3 text-xs text-zinc-500">
              Indique quand tu peux travailler chaque semaine. Le manager s&apos;en sert pour t&apos;assigner des shifts.
            </p>
            {!avail?.length ? (
              <p className="mb-3 text-sm text-zinc-500">Aucune disponibilité renseignée.</p>
            ) : (
              <ul className="mb-4 divide-y divide-zinc-100 text-sm">
                {avail.map((a) => (
                  <li key={a.id} className="flex items-center justify-between py-1.5">
                    <span>
                      <b>{WEEKDAYS[a.weekday - 1]}</b> {String(a.start_time).slice(0, 5)}–{String(a.end_time).slice(0, 5)}
                    </span>
                    <form action={deleteAvailability}>
                      <input type="hidden" name="id" value={a.id} />
                      <button className="text-xs text-red-600 hover:underline" type="submit">Supprimer</button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <form action={addAvailability} className="space-y-3 border-t border-zinc-100 pt-3">
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((d, i) => (
                  <label key={d} className="flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-xs">
                    <input type="checkbox" name="weekday" value={i + 1} /> {d.slice(0, 3)}
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className={label}>De</label>
                  <select className={input} name="start" defaultValue="08:00">
                    {startSlots.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className={label}>À</label>
                  <select className={input} name="end" defaultValue="16:00">
                    {endSlots.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div className="flex items-end">
                  <button className={btn + " w-full"} type="submit">Ajouter</button>
                </div>
              </div>
            </form>
          </Card>

          <Card title="Changer mon mot de passe">
            <form action={changePassword} className="flex gap-2">
              <input type="hidden" name="back" value="/mes-shifts" />
              <input className={input} type="password" name="password" minLength={8} placeholder="Nouveau mot de passe" autoComplete="new-password" required />
              <button className={btn} type="submit">OK</button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
