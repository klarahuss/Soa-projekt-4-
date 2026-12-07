// Canvas-adapter: skapar, uppdaterar och tar bort kalenderhändelser via Canvas REST-API.
// Alla anrop görs från servern, så token når aldrig webbläsaren (och CORS blir inget problem).
import { config } from "./config.js";

export class CanvasError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Canvas beskrivning är HTML. Vi gör om text till säker HTML med klickbara länkar och radbrytningar.
export function toHtml(text) {
  return escapeHtml(text)
    .replace(/(https?:\/\/[^\s<]+)/g, (url) => `<a href="${url}">${url}</a>`)
    .replace(/\r?\n/g, "<br>");
}

// Från vår Schemahändelse till Canvas fält.
export function buildEventFields(event, course) {
  const title = [course.course_code, event.event_type]
    .filter(Boolean)
    .join(" ");
  const parts = [];
  if (event.custom_description)
    parts.push(`<p>${toHtml(event.custom_description)}</p>`);
  if (
    event.meeting_link &&
    !String(event.custom_description ?? "").includes(event.meeting_link)
  ) {
    parts.push(`<p>Möteslänk: ${toHtml(event.meeting_link)}</p>`);
  }
  if (event.teachers)
    parts.push(`<p>Lärare: ${escapeHtml(event.teachers)}</p>`);
  return {
    title,
    start_at: event.start_at,
    end_at: event.end_at,
    location_name: event.custom_location || event.timeedit_location || "",
    description: parts.join(""),
  };
}

function form(fields, contextCode) {
  const body = new URLSearchParams();
  if (contextCode) body.set("calendar_event[context_code]", contextCode);
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null)
      body.set(`calendar_event[${key}]`, value);
  }
  return body;
}

async function call(method, path, body) {
  if (!config.canvasToken)
    throw new CanvasError("CANVAS_TOKEN saknas i .env", 500);
  const res = await fetch(`${config.canvasBaseUrl}${path}`, {
    method,
    headers: { Authorization: `Bearer ${config.canvasToken}` },
    body,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok)
    throw new CanvasError(`Canvas svarade ${res.status}`, res.status, data);
  return data;
}

// POST /api/v1/calendar_events  -> returnerar händelsen med Canvas id
export const createEvent = (contextCode, fields) =>
  call("POST", "/api/v1/calendar_events.json", form(fields, contextCode));

// PUT /api/v1/calendar_events/:id
export const updateEvent = (canvasId, fields) =>
  call("PUT", `/api/v1/calendar_events/${canvasId}`, form(fields));

// DELETE /api/v1/calendar_events/:id
export const deleteEvent = (canvasId) =>
  call("DELETE", `/api/v1/calendar_events/${canvasId}`);
