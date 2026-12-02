# SIL App Template

Reusable starting point for internal SIL staff tools: React + Vite + Tailwind frontend, Supabase (Postgres + Auth + RLS) backend, transactional email via Resend, deployed to AWS Amplify Hosting connected directly to this repo. Extracted from btc-abstracts.

## What's included

- **Frontend**: React 18 + Vite + React Router + Tailwind
- **Auth**: Google OAuth via Supabase, with a `profiles` table decoupled from `auth.users` so one person can link multiple Google accounts to one identity (`src/lib/auth.js`, `src/context/AuthContext.jsx`)
- **Authorization**: a `role` enum (`member` / `admin`) enforced via Postgres RLS policies and a `RequireAuth role="admin"` route guard (`src/components/RequireAuth.jsx`)
- **SIL-staff-only access**: enforced either at the Google OAuth consent screen (Internal apps, sil.org Workspace) or inside the `resolve_profile()` Postgres function — see SETUP.md step 2
- **Menu layout**: `src/components/AppLayout.jsx` is a left sidebar shell — nav links (with optional expandable sub-sections and `adminOnly` gating), a mobile hamburger toggle, and sign-out. Links are data, not markup — edit `src/navLinks.js` and every page that renders `<AppLayout links={getLinks()}>` picks up the change. `Dashboard.jsx` and `admin/Dashboard.jsx` already use it as a working example.
- **Deploy**: AWS Amplify Hosting is connected directly to this repo and builds + deploys the frontend on every push to main, using `amplify.yml`. A GitHub Actions workflow (`.github/workflows/deploy.yml`) separately deploys Supabase Edge Functions.
- **Feedback widget**: floating button (`src/components/FeedbackWidget.jsx`) with a 1-5 smiley rating + free-text comment, emailed via a Resend-backed edge function (`supabase/functions/send-email`) — rendered by default on `Dashboard.jsx`; sending just won't work until Resend is wired up, see SETUP.md step 5.
- **Branding**: official SIL colors wired into `tailwind.config.js` (`brand.DEFAULT`/`brand.dark`/`brand.accent` plus the full `sil.*` palette), sourced from the SIL Brand Resource Center. `public/sil-logo.png` is the official SIL wordmark, used on the sign-in page (`Home.jsx`) and the `AppLayout` sidebar header; `public/favicon.png` is the current flat two-tone SIL mark, square-padded for the browser tab icon. Typography follows SIL's brand guide: Source Sans 3 is the default body/UI font, and Playfair Display (SIL's headline serif) is available via the `font-display` class for headings — loaded from Google Fonts in `index.html`. SIL's guide also lists Lora for body copy, but this template uses Source Sans 3 for body text throughout instead, per preference.

## Using this template

1. Create a new repo from this template ("Use this template" on GitHub, or `gh repo create my-app --template kode-monki/sil-app-template`)
2. Rename `"name"` in `package.json` and the `<title>` in `index.html`
3. Follow SETUP.md top to bottom
4. Add your app's own tables in a new `supabase/*.sql` file — reference `profiles(id)` as the identity, not `auth.users`
5. Edit `src/navLinks.js` for your app's real pages, and build out `src/pages/Dashboard.jsx` and `src/pages/admin/Dashboard.jsx` into your actual app

## What's deliberately left out

No rich text editor or file upload code is included — those were specific to btc-abstracts. Add them per-project as needed (Supabase Edge Functions are a good place for server-side work; see `supabase/functions/README.md`).
