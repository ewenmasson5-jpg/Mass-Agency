import { createCreator, toggleCreator } from "@/app/actions";
import { requireAdmin } from "@/lib/auth";
import { Badge, Card, Flash, PageTitle, btn, input, label, type SP } from "@/components/ui";

export default async function CreatorsPage({ searchParams }: { searchParams: SP }) {
  const params = await searchParams;
  const { supabase } = await requireAdmin();
  const { data: creators } = await supabase
    .from("creators")
    .select("id, name, color, notes, active")
    .order("active", { ascending: false })
    .order("name");

  return (
    <>
      <PageTitle sub="Les créatrices inactives n'apparaissent plus dans le planning (leurs shifts passés sont conservés).">Créatrices</PageTitle>
      <Flash params={params} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card title="Liste">
            {!creators?.length ? (
              <p className="text-sm text-zinc-500">Aucune créatrice.</p>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {creators.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 py-2">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: c.color }} />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">
                        {c.name} {!c.active && <Badge tone="zinc">inactive</Badge>}
                      </div>
                      {c.notes && <div className="truncate text-xs text-zinc-500">{c.notes}</div>}
                    </div>
                    <form action={toggleCreator}>
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="active" value={String(!c.active)} />
                      <button className="text-xs text-zinc-500 hover:text-zinc-900" type="submit">
                        {c.active ? "Désactiver" : "Réactiver"}
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <Card title="Ajouter">
          <form action={createCreator} className="space-y-3">
            <div>
              <label className={label}>Nom</label>
              <input className={input} name="name" required />
            </div>
            <div>
              <label className={label}>Couleur</label>
              <input className="h-9 w-16 rounded border border-zinc-300" type="color" name="color" defaultValue="#6366f1" />
            </div>
            <div>
              <label className={label}>Notes (fuseau de ses fans, consignes…)</label>
              <textarea className={input} name="notes" rows={2} />
            </div>
            <button className={btn + " w-full"} type="submit">Ajouter</button>
          </form>
        </Card>
      </div>
    </>
  );
}
