// Databaslager: Supabase (Postgres). Används bara på servern med service_role-nyckeln.
import { createClient } from "@supabase/supabase-js";
import { config } from "./config.js";

let client;

export function db() {
  if (!client) {
    if (!config.supabaseUrl || !config.supabaseKey) {
      throw new Error("SUPABASE_URL och SUPABASE_SERVICE_ROLE_KEY saknas i .env");
    }
    client = createClient(config.supabaseUrl, config.supabaseKey, {
      auth: { persistSession: false },
    });
  }
  return client;
}

// Kastar ett fel om Supabase svarar med error, annars returneras data.
export function must({ data, error }) {
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data;
}
