# Supabase setup

1. Create a Supabase project and copy its project URL and publishable/anon key to `.env.local` using `.env.example`.
2. Link this folder to the project and apply the database migration:

   ```powershell
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```

3. In Authentication settings, enable email/password sign-in, email verification, and password recovery. Add the deployed app URL and local URL to the allowed redirect URLs.
4. Deploy `functions/invite-trip-member` and configure these Edge Function secrets:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-side only; never use a `VITE_` prefix)
   - `RESEND_API_KEY`
   - `ROAMLET_FROM_EMAIL` (a verified Resend sender)
   - `APP_URL` (the deployed site origin)

   ```powershell
   supabase functions deploy invite-trip-member
   supabase secrets set SUPABASE_URL=<url> SUPABASE_ANON_KEY=<publishable-key> SUPABASE_SERVICE_ROLE_KEY=<service-role-key> RESEND_API_KEY=<resend-key> ROAMLET_FROM_EMAIL=<verified-sender> APP_URL=<site-origin>
   ```

The browser uses only the public key. Trip records are stored in relational tables and protected by RLS; creation and trip-data updates run through permission-checking PostgreSQL functions. Trip revisions are announced through Supabase Realtime and saves use a version check to avoid silently overwriting another member's changes. Invitations are limited to existing Roamlet accounts and emailed through the Edge Function.
