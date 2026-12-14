import Link from "next/link";
import { createChatter, toggleChatter } from "@/app/actions";
import { requireAdmin } from "@/lib/auth";
import { euros } from "@/lib/time";
import { Badge, Card, Flash, PageTitle, btn, btnGhost, input, label, one, type SP } from "@/components/ui";

type Stat = {
  chatter_id: string;
  full_name: string;
  active: boolean;
  shifts_done: number;
  hours_done: number;
  revenue: number;
  revenue_per_hour: number | null;
  missing_reports: number;
  upcoming_shifts: number;
};

const PERIODS = [7, 30, 90];
const MIN_HOURS = 20;

export default async function ChattersPage({ searchParams }: { searchParams: SP }) {
  const params = await searchParams;
  const { supabase } = await requireAdmin();
  const days = PERIODS.includes(Number(one(params.days))) ? Number(one(params.days)) : 30;
  const self = `/chatters?days=${days}`;

  const { data, error } = await supabase.rpc("chatter_stats", { p_days: days });
  const stats = [...((data ?? []) as Stat[])].sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    const ra = Number(a.hours_done) >= MIN_HOURS ? Number(a.revenue_per_hour ?? -1) : -1;
    const rb = Number(b.hours_done) >= MIN_HOURS ? Number(b.revenue_per_hour ?? -1) : -1;
    if (ra !== rb) return rb - ra;
    return Number(b.revenue_per_hour ?? -1) - Number(a.revenue_per_hour ?? -1);
  });

  return (
    <>
      <PageTitle sub="Classement par CA/heure sur les shifts terminés dont le CA a été déclaré.">Chatters</PageTitle>
      <Flash params={params} />

      <Card
        title="Classement"
        actions={
          <div className="flex gap-1">
            {PERIODS.map((p) => (
              <Link key={p} href={`/chatters?days=${p}`} className={p === days ? btn + " px-3 py-1" : btnGhost + " px-3 py-1"}>
                {p} j
              </Link>
            ))}
          </div>
        }
      >
        {error && <p className="text-sm text-red-600">{error.message}</p>}
        {!stats.length ? (
          <p className="text-sm text-zinc-500">Aucun chatter pour l&apos;instant. Crée le premier compte ci-dessous.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-left text-xs text-zinc-500">
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-2">Chatter</th>
                  <th className="py-2 pr-2 text-right">€/heure</th>
                  <th className="py-2 pr-2 text-right">CA</th>
                  <th className="py-2 pr-2 text-right">Heures</th>
                  <th className="py-2 pr-2 text-right">Shifts</th>
                  <th className="py-2 pr-2 text-right">CA non déclaré</th>
                  <th className="py-2 pr-2 text-right">À venir</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {stats.map((s, i) => {
                  const reliable = Number(s.hours_done) >= MIN_HOURS;
                  return (
                    <tr key={s.chatter_id} className={`border-b border-zinc-100 ${s.active ? "" : "opacity-50"}`}>
                      <td className="py-2 pr-2 text-zinc-400">{s.active ? i + 1 : ""}</td>
                      <td className="py-2 pr-2 font-medium">
                        {s.full_name} {!s.active && <Badge tone="zinc">inactif</Badge>}
                      </td>
                      <td className="py-2 pr-2 text-right font-semibold tabular-nums">
                        {euros(s.revenue_per_hour)}
                        {!reliable && s.revenue_per_hour !== null && (
                          <span className="ml-1 text-xs font-normal text-amber-600" title={`Moins de ${MIN_HOURS} h mesurées`}>*</span>
                        )}
                      </td>
                      <td className="py-2 pr-2 text-right tabular-nums">{euros(s.revenue)}</td>
                      <td className="py-2 pr-2 text-right tabular-nums">{s.hours_done} h</td>
                      <td className="py-2 pr-2 text-right tabular-nums">{s.shifts_done}</td>
                      <td className="py-2 pr-2 text-right">
                        {s.missing_reports > 0 ? <Badge tone="amber">{s.missing_reports}</Badge> : <span className="text-zinc-400">0</span>}
                      </td>
                      <td className="py-2 pr-2 text-right tabular-nums">{s.upcoming_shifts}</td>
                      <td className="py-2 text-right">
                        <form action={toggleChatter}>
                          <input type="hidden" name="id" value={s.chatter_id} />
                          <input type="hidden" name="active" value={String(!s.active)} />
                          <input type="hidden" name="back" value={self} />
                          <button className="text-xs text-zinc-500 hover:text-zinc-900" type="submit">
                            {s.active ? "Désactiver" : "Réactiver"}
                          </button>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-zinc-500">
          * moins de {MIN_HOURS} h mesurées : classé après les chatters avec assez d&apos;historique. « CA non déclaré » = shifts
          terminés sans montant saisi : relance le chatter, sinon son €/h est faussé.
        </p>
      </Card>

      <div className="mt-4">
        <Card title="Créer un compte chatter">
          <form action={createChatter} className="grid gap-3 md:grid-cols-4">
            <input type="hidden" name="back" value={self} />
            <div>
              <label className={label}>Nom / pseudo</label>
              <input className={input} name="full_name" required />
            </div>
            <div>
              <label className={label}>Email</label>
              <input className={input} type="email" name="email" required />
            </div>
            <div>
              <label className={label}>Mot de passe provisoire</label>
              <input className={input} name="password" minLength={8} required />
            </div>
            <div className="flex items-end">
              <button className={btn + " w-full"} type="submit">Créer</button>
            </div>
          </form>
          <p className="mt-2 text-xs text-zinc-500">Le chatter pourra changer son mot de passe depuis « Mes shifts ».</p>
        </Card>
      </div>
    </>
  );
}
