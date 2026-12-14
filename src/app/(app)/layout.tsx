import Link from "next/link";
import { signOut } from "@/app/actions";
import { getCurrent } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await getCurrent();
  const links =
    profile.role === "admin"
      ? [
          { href: "/planning", label: "Planning" },
          { href: "/chatters", label: "Chatters" },
          { href: "/creatrices", label: "Créatrices" },
        ]
      : [{ href: "/mes-shifts", label: "Mes shifts" }];

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-zinc-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3">
          <Link href="/" className="font-bold text-indigo-700">Agence</Link>
          <nav className="flex flex-1 gap-1 overflow-x-auto">
            {links.map((l) => (
              <Link key={l.href} href={l.href} className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100">
                {l.label}
              </Link>
            ))}
          </nav>
          <span className="hidden text-sm text-zinc-500 sm:inline">{profile.full_name}</span>
          <form action={signOut}>
            <button className="text-sm text-zinc-500 hover:text-zinc-900" type="submit">Déconnexion</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
