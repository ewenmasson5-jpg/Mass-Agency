# Planning chatters

Web app de planning des shifts pour une agence de chatting.

- **Admin** : planning hebdo par créatrice, shifts « à pourvoir », copie d'une semaine sur la suivante,
  suggestions des meilleurs chatters pour chaque shift, classement des chatters au CA/heure.
- **Chatter** : ses prochains shifts, déclaration du CA après chaque shift, ses disponibilités hebdo.

Stack : Next.js 16 (App Router) · Supabase (Postgres + Auth + Row Level Security) · Vercel.
Toutes les heures sont en heure de Paris (`src/lib/time.ts` et `public.app_tz()` dans le SQL).

## Mise en ligne (≈ 15 min)

### 1. Supabase (base de données + comptes)
1. Crée un compte sur supabase.com → **New project** (région : Paris / eu-west-3 si dispo).
2. **SQL Editor → New query** : colle tout le contenu de `supabase/schema.sql` → **Run**. Doit afficher « Success ».
3. **Authentication → Sign In / Providers → Email** : **désactive « Allow new users to sign up »**.
   Obligatoire : sinon n'importe qui ayant l'URL pourrait se créer un compte chatter.
4. **Authentication → Users → Add user → Create new user** : ton email + mot de passe, coche « Auto Confirm ».
   Le **premier** compte créé devient automatiquement admin. Les suivants sont des chatters.
5. **Project Settings → API Keys** : note l'URL du projet, la clé publique (`anon` ou `publishable`)
   et la clé secrète (`service_role` ou `secret`).

### 2. Vercel (hébergement)
1. Crée un compte sur vercel.com avec ton GitHub → **Add New → Project** → importe ce dépôt.
2. Dans **Environment Variables**, ajoute :
   - `NEXT_PUBLIC_SUPABASE_URL` = l'URL du projet Supabase
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = la clé publique
   - `SUPABASE_SERVICE_ROLE_KEY` = la clé secrète (ne la mets jamais ailleurs)
3. **Deploy**. Tu obtiens une URL `xxx.vercel.app`.
4. (Optionnel) **Settings → Domains** : ajoute `planning.tondomaine.fr` et crée l'enregistrement DNS indiqué.

### 3. Vérifier que ça marche
1. Ouvre l'URL → connecte-toi avec ton compte admin → tu arrives sur **Planning**.
2. **Créatrices** : ajoute une créatrice. **Chatters** : crée un compte de test.
3. Dans une fenêtre de navigation privée, connecte-toi avec le compte chatter → tu dois arriver sur **Mes shifts**
   et ne pas pouvoir ouvrir `/planning`.
4. Admin : crée un shift, clique dessus → le chatter apparaît dans les suggestions → **Assigner**.
   Le shift apparaît dans « Mes prochains shifts » du chatter.

## Fonctionnement des suggestions
Pour un shift, les chatters actifs sont classés : libres (pas d'autre shift qui chevauche) → disponibles
(selon leurs dispos déclarées) → CA/heure sur cette créatrice → CA/heure global, sur les 60 derniers jours.
Le CA/heure ne compte que les shifts terminés dont le CA a été déclaré. **Le CA est déclaré par le chatter** :
compare-le régulièrement avec les exports réels de la plateforme et corrige-le depuis la fiche du shift.

## Développement local
```bash
cp .env.example .env.local   # puis remplis les valeurs
npm install
npm run dev
```
