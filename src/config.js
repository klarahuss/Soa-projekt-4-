import "dotenv/config";

function parseJson(text, name) {
  if (!text) return {};
  try { return JSON.parse(text); }
  catch { throw new Error(`${name} i .env är inte giltig JSON`); }
}

export const config = {
  port: Number(process.env.PORT) || 3000,
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  canvasBaseUrl: (process.env.CANVAS_BASE_URL || "https://canvas.ltu.se").replace(/\/+$/, ""),
  canvasToken: process.env.CANVAS_TOKEN,
  timezone: process.env.TIMEZONE || "Europe/Stockholm",
  columnMap: parseJson(process.env.TIMEEDIT_COLUMN_MAP, "TIMEEDIT_COLUMN_MAP"),
};
