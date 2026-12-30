import "server-only";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;

if (!supabaseUrl || !secret) {
  throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY on the server.");
}

// Secret keys bypass RLS. Keep queries server-side and authorize writes first.
export const supabase = createClient(supabaseUrl, secret, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
