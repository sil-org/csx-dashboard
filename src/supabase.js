import { createClient } from '@supabase/supabase-js';
// All dashboard objects live in the "dashboard" schema (must be listed under
// Supabase > Settings > API > Exposed schemas).
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  { db: { schema: 'dashboard' } }
);
