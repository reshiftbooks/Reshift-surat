import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://vdbqnrsisllahabhelzf.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_xlHdjQJZGhBPyED8Q6QHCQ_mOfH3XR1";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export const ADMIN_EMAIL = "upadhyayshivam909@gmail.com";

export const STORAGE_BUCKET = "book-covers";
