# Workspace Dashboard

React (Vite) dashboard over Supabase, hosted on AWS Amplify from GitHub.

- `db/dashboard.sql` – everything in its own `dashboard` schema: tables, nightly snapshot + read functions, read-only RLS
- `apps-script/loader.gs` – pushes the Google Sheet "DashBoard" tab to Supabase daily
- `src/` – the app. `amplify.yml` – Amplify build spec

## Setup order
1. Supabase SQL editor: run `db/dashboard.sql`, then `db/auth_policies.sql` (SSO viewer allowlist; add viewers with an insert into dashboard.viewers), then Settings > API > Exposed schemas > add `dashboard`.
2. Run the backfill/snapshot lines at the bottom of that file, then schedule the nightly job (needs the pg_cron extension).
3. Apps Script (bound to the sheet): paste `apps-script/loader.gs`, set Script Properties
   `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`, run `loadDashboard` once, then add a daily trigger.
4. Deploy the app (below). To remove the dashboard's data: `drop schema dashboard cascade;`

## Local
    cp .env.example .env   # fill in URL + anon key
    npm install && npm run dev

## Amplify hosting (Terraform, `infra/`)
    cd infra
    cp terraform.tfvars.example terraform.tfvars   # fill in repo URL + Supabase URL
    export TF_VAR_github_token=...                 # GitHub PAT (repo + admin:repo_hook)
    export TF_VAR_supabase_anon_key=...            # anon key only
    terraform init && terraform plan && terraform apply
The repo must exist and contain this code first. After the first apply, trigger the first build
(Amplify console > the app > main > Run job, or push a commit); later pushes to `main` redeploy.
