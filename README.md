# UniverESante VR

Plateforme web dédiée à la **pédagogie médicale en réalité virtuelle** et à la **gestion des ECOS**, conçue sur une architecture **100 % gratuite (Zero-Cost Stack)** : Next.js (TypeScript) + Tailwind CSS + Supabase (Auth, PostgreSQL, Storage) + Google AI Studio (clé Gemini locale).

## Architecture & Modules

1. **Base ECOS & Analyse** (`/ecos`) — Importation IA et recherche de sujets ECOS.
2. **Référentiel & Production VR** (`/vr-production`) — Suivi des scénarios VR à partir des Situations de Départ (SDD).
3. **Promptothèque IA** (`/prompts`) — Bibliothèque et test de prompts pédagogiques.
4. **Médiathèque Clinique** (`/mediatheque`) — Explorateur de dossiers d'examens médicaux anonymisés.
5. **Paramètres** (`/parametres`) — Gestion locale de la clé API Google Gemini, test en direct et édition du profil Supabase.

## Démarrage rapide (Zero-Cost)

### 1. Installer les dépendances

```bash
npm install
```

### 2. Configurer Supabase (Plan gratuit)

1. Créez un projet gratuit sur [supabase.com](https://supabase.com).
2. Ouvrez le **SQL Editor** et exécutez l'intégralité du fichier [`supabase/schema.sql`](./supabase/schema.sql) pour créer :
   - Les tables `profiles`, `ecos_sdd`, `ecos_cases`, `ai_prompts`, `media_folders`, `media_files`
   - Le trigger automatique de création de profil (`handle_new_user`)
   - Les politiques de sécurité **Row Level Security (RLS)**
   - Le bucket privé Supabase Storage `clinical-media` et ses règles d'accès
3. Copiez `.env.example` en `.env.local` et renseignez vos clés Supabase (`Project Settings > API`) :

```bash
cp .env.example .env.local
```

### 3. Lancer en local

```bash
npm run dev
```

Rendez-vous sur `http://localhost:3000`.

### 4. Configurer Google Gemini (gratuit via Google AI Studio)

Une fois connecté, ouvrez l'onglet **Paramètres**, collez votre clé API obtenue sur [Google AI Studio](https://aistudio.google.com/apikey), puis cliquez sur **Tester la connexion** et **Enregistrer localement**. La clé reste stockée uniquement dans votre navigateur (`localStorage`).

### 5. Déploiement gratuit sur Vercel

Importez le dépôt dans [Vercel](https://vercel.com) (plan Hobby gratuit) et ajoutez les deux variables `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_ANON_KEY` dans les paramètres du projet.
