// Webbgränssnitt för kursansvarig. Pratar bara med Schemasynks eget REST-API (aldrig direkt med Canvas).
const $ = (sel) => document.querySelector(sel);
const STATUS = {
  fetched: "Hämtad",
  completed: "Kompletterad",
  published: "Publicerad",
  changed: "Ändrad",
  removed: "Borttagen",
};
let events = [];

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Fel ${res.status}`);
  return data;
}

function say(text, isError = false) {
  const el = $("#message");
  el.textContent = text;
  el.className = isError ? "error" : "ok";
}

const courseId = () => $("#course").value;

async function run(button, fn) {
  button.disabled = true;
  try {
    await fn();
  } catch (err) {
    say(err.message, true);
  } finally {
    button.disabled = false;
  }
}

async function loadCourses() {
  const courses = await api("GET", "/api/courses");
  $("#course").innerHTML = courses
    .map(
      (c) =>
        `<option value="${esc(c.id)}">${esc(c.course_code)}${c.name ? " – " + esc(c.name) : ""}</option>`,
    )
    .join("");
  if (courses.length) await loadEvents();
  else say("Lägg till en kurs för att komma igång.");
}

async function loadEvents() {
  if (!courseId()) return;
  events = await api("GET", `/api/courses/${courseId()}/events`);
  render();
}

const fmt = (iso, opts) =>
  new Date(iso).toLocaleString("sv-SE", {
    timeZone: "Europe/Stockholm",
    ...opts,
  });

function render() {
  const tbody = $("#events tbody");
  if (!events.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty">Inga händelser än. Klicka på "Hämta från TimeEdit".</td></tr>`;
    return;
  }
  tbody.innerHTML = events
    .map(
      (e) => `
    <tr data-id="${esc(e.id)}" class="${e.status === "removed" ? "removed" : ""}">
      <td>${fmt(e.start_at, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</td>
      <td>${fmt(e.start_at, { hour: "2-digit", minute: "2-digit" })}–${fmt(e.end_at, { hour: "2-digit", minute: "2-digit" })}</td>
      <td>${esc(e.event_type)}</td>
      <td>${esc(e.timeedit_location)}</td>
      <td><input class="loc" value="${esc(e.custom_location)}" placeholder="${esc(e.timeedit_location)}"></td>
      <td>
        <textarea class="desc" rows="2" placeholder="${e.meeting_link ? "T.ex. material eller instruktioner" : "T.ex. Zoom-länk eller material"}">${esc(e.custom_description)}</textarea>
        ${e.meeting_link ? `<div class="te-link">Möteslänk från TimeEdit läggs till automatiskt: <a href="${esc(e.meeting_link)}" target="_blank" rel="noopener">${esc(e.meeting_link)}</a></div>` : ""}
      </td>
      <td><span class="badge ${esc(e.status)}">${STATUS[e.status] ?? esc(e.status)}</span></td>
      <td class="actions">
        <button data-act="save">Spara</button>
        <button data-act="publish" class="primary">Publicera</button>
      </td>
    </tr>`,
    )
    .join("");
}

$("#events").addEventListener("click", (ev) => {
  const btn = ev.target.closest("button[data-act]");
  if (!btn) return;
  const row = btn.closest("tr");
  const id = row.dataset.id;
  run(btn, async () => {
    if (btn.dataset.act === "save") {
      await api("PATCH", `/api/events/${id}`, {
        custom_location: row.querySelector(".loc").value,
        custom_description: row.querySelector(".desc").value,
      });
      say("Sparat.");
    } else {
      const r = await api("POST", `/api/events/${id}/publish`);
      say(
        r.action === "none"
          ? "Inget att göra."
          : `Publicerad i Canvas (${r.action}).`,
      );
    }
    await loadEvents();
  });
});

$("#course").addEventListener("change", () => run($("#course"), loadEvents));

$("#btn-import").addEventListener("click", (ev) =>
  run(ev.currentTarget, async () => {
    const r = await api("POST", `/api/courses/${courseId()}/import`);
    say(
      `Hämtade ${r.total} händelser: ${r.added} nya, ${r.changed} ändrade, ${r.removed} borttagna, ${r.unchanged} oförändrade.`,
    );
    await loadEvents();
  }),
);

$("#btn-publish-all").addEventListener("click", (ev) =>
  run(ev.currentTarget, async () => {
    const r = await api("POST", `/api/courses/${courseId()}/publish`);
    say(
      `Publicering klar: ${r.ok} av ${r.attempted} lyckades${r.failed ? `, ${r.failed} misslyckades (se loggen)` : ""}.`,
      r.failed > 0,
    );
    await loadEvents();
  }),
);

$("#btn-sync").addEventListener("click", (ev) =>
  run(ev.currentTarget, async () => {
    const r = await api("POST", `/api/courses/${courseId()}/sync`);
    const i = r.imported,
      p = r.published;
    say(
      `Synk klar. TimeEdit: ${i.added} nya, ${i.changed} ändrade, ${i.removed} borttagna. Canvas uppdaterades för ${p.ok} av ${p.attempted}.`,
      p.failed > 0,
    );
    await loadEvents();
  }),
);

$("#btn-log").addEventListener("click", (ev) =>
  run(ev.currentTarget, async () => {
    const rows = await api("GET", `/api/courses/${courseId()}/sync-log`);
    $("#log ul").innerHTML =
      rows
        .map(
          (r) =>
            `<li class="${r.ok ? "" : "fail"}">${fmt(r.created_at, { dateStyle: "short", timeStyle: "medium" })} ${esc(r.action)} ${r.ok ? "OK" : "FEL"} ${esc(r.message ?? "")}</li>`,
        )
        .join("") || "<li>Inga loggar än.</li>";
    $("#log").hidden = !$("#log").hidden;
  }),
);

$("#btn-add-course").addEventListener("click", (ev) =>
  run(ev.currentTarget, async () => {
    await api("POST", "/api/courses", {
      course_code: $("#new-code").value,
      name: $("#new-name").value,
      timeedit_url: $("#new-url").value,
      canvas_context_code: $("#new-context").value,
    });
    say("Kursen sparades.");
    await loadCourses();
  }),
);

loadCourses().catch((err) => say(err.message, true));
