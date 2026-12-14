import { signIn } from "@/app/actions";
import { Flash, btn, input, label, type SP } from "@/components/ui";

export default async function LoginPage({ searchParams }: { searchParams: SP }) {
  const params = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <h1 className="mb-1 text-center text-2xl font-bold">Planning chatters</h1>
        <p className="mb-6 text-center text-sm text-zinc-500">Connecte-toi avec ton compte agence.</p>
        <Flash params={params} />
        <form action={signIn} className="space-y-4 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
          <div>
            <label className={label} htmlFor="email">Email</label>
            <input className={input} id="email" name="email" type="email" autoComplete="email" required />
          </div>
          <div>
            <label className={label} htmlFor="password">Mot de passe</label>
            <input className={input} id="password" name="password" type="password" autoComplete="current-password" required />
          </div>
          <button className={`${btn} w-full`} type="submit">Se connecter</button>
        </form>
      </div>
    </main>
  );
}
