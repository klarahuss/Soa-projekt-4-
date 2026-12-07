// TimeEdit-adapter: hämtar schemat som JSON och översätter det till vår egen modell (Schemahändelse).
// TimeEdit saknar öppet API, men schemalänken fungerar med .json i stället för .html.
import crypto from "node:crypto";
import { DateTime } from "luxon";
import { config } from "./config.js";

// Standardpositioner i "columns" (enligt bilaga 2 i uppgiften). Kontrollera mot er egen schemalänk.
const DEFAULT_MAP = { type: 1, location: 2, teachers: 3, course: 7 };

// Om TimeEdit skickar "columnheaders" försöker vi hitta kolumnerna på rubriken.
const HEADER_PATTERNS = {
  type: /aktivitet|activity|typ|type/i,
  location: /lokal|room|plats|location/i,
  teachers: /l[äa]rare|anst[äa]lld|teacher|person|staff|examinator/i,
  course: /kurs|course/i,
  meeting_link: /m[öo]tesl[äa]nk|meeting|zoom/i, // LTU: "Möteslänk"
};

export function toJsonUrl(url) {
  return url
    .trim()
    .replace(/\.(html|xml)(\?.*)?$/i, (_, __, query = "") => `.json${query}`);
}

export function resolveColumnMap(headers = [], override = config.columnMap) {
  const found = {};
  if (Array.isArray(headers)) {
    headers.forEach((h, i) => {
      for (const [key, re] of Object.entries(HEADER_PATTERNS)) {
        if (!(key in found) && re.test(String(h ?? ""))) found[key] = i;
      }
    });
  }
  return { ...DEFAULT_MAP, ...found, ...override };
}

// TimeEdit anger lokal tid (svensk tid). Canvas vill ha UTC.
export function toUtc(date, time, zone = config.timezone) {
  const dt = DateTime.fromISO(`${date}T${time}`, { zone });
  if (!dt.isValid)
    throw new Error(`Ogiltig tid från TimeEdit: ${date} ${time}`);
  return dt.toUTC().toISO({ suppressMilliseconds: true });
}

export function parseReservations(
  json,
  { zone = config.timezone, columnMap } = {},
) {
  const map = columnMap ?? resolveColumnMap(json.columnheaders);
  return (
    (json.reservations ?? [])
      // Helgdagar (t.ex. Julafton, Långfredagen) ligger i TimeEdit utan kurskod, ofta som heldagar 00:00–00:00.
      // Bara bokningar som hör till en kurs är undervisning och ska till Canvas.
      .filter((r) => {
        const course = String((r.columns ?? [])[map.course] ?? "").trim();
        const allDay = r.starttime === "00:00" && r.endtime === "00:00";
        return course !== "" && !allDay;
      })
      .map((r) => {
        const cols = r.columns ?? [];
        const cell = (i) => String(cols[i] ?? "").trim();
        const event = {
          timeedit_id: String(r.id),
          start_at: toUtc(r.startdate, r.starttime, zone),
          end_at: toUtc(r.enddate || r.startdate, r.endtime, zone),
          event_type: cell(map.type) || null,
          timeedit_location: cell(map.location) || null,
          teachers: cell(map.teachers) || null,
          // Zoom-länk om TimeEdit har en. Saknas kolumnen blir värdet null.
          meeting_link:
            map.meeting_link === undefined
              ? null
              : (cell(map.meeting_link).match(/https?:\/\/\S+/)?.[0] ?? null),
        };
        // Fingeravtryck av allt som kommer från TimeEdit: ändras något vet vi att schemat ändrats.
        event.source_hash = crypto
          .createHash("sha1")
          .update(
            JSON.stringify([
              event.start_at,
              event.end_at,
              event.event_type,
              event.timeedit_location,
              event.teachers,
              event.meeting_link,
            ]),
          )
          .digest("hex");
        return event;
      })
  );
}

export async function fetchRaw(url) {
  const res = await fetch(toJsonUrl(url), {
    headers: { Accept: "application/json" },
  });
  if (!res.ok)
    throw new Error(
      `TimeEdit svarade ${res.status}. Kontrollera schemalänken.`,
    );
  try {
    return await res.json();
  } catch {
    throw new Error(
      "TimeEdit svarade inte med JSON. Kontrollera att länken är en schemalänk.",
    );
  }
}

export async function fetchSchedule(url) {
  return parseReservations(await fetchRaw(url));
}
