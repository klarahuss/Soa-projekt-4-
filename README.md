# Schemasynk

Prototyp för D0031N, uppgift 4: för över fastställt schema från **TimeEdit** till **Canvas-kalendern**.
Kursansvarig kan komplettera plats, beskrivning och länkar innan händelserna publiceras.

## Så hänger koden ihop med Figur 3

| Figur 3 | Fil |
|---|---|
| REST-API (server.js) | `src/server.js` |
| TimeEdit-adapter | `src/timeedit-adapter.js` |
| Canvas-adapter | `src/canvas-adapter.js` |
| Webbgränssnitt (sidan för kursansvarig) | `public/index.html`, `public/app.js`, `public/style.css` |
| Schemahändelse (databas hos Supabase) | `supabase/schema.sql`, `src/db.js` |
| Tjänsterna Hämta / Komplettera / Publicera | `src/sync.js` (logik) + routes i `src/server.js` |

## Kom igång

1. Installera Node.js 18 eller senare.
2. Skapa ett projekt på supabase.com och kör `supabase/schema.sql` i **SQL Editor**.
3. Skapa en personlig åtkomsttoken i Canvas (Konto -> Inställningar -> Ny åtkomsttoken).
4. Kopiera `.env.example` till `.env` och fyll i värdena (Supabase-URL, service_role-nyckel, Canvas-token).
5. `npm install`
6. `npm test` (kör enhetstesterna, kräver inga nycklar)
7. `npm start` och öppna http://localhost:3000
8. Lägg till kursen i gränssnittet. Börja med `user_<ditt id>` som Canvas context code (se uppgiftens bilaga 2),
   byt sedan till `course_<id>` när det fungerar.

## Använda gränssnittet

1. **Hämta från TimeEdit.** Schemat läses och sparas i databasen (status *Hämtad*).
2. **Komplettera.** Skriv plats och beskrivning/länkar per händelse och klicka *Spara* (status *Kompletterad*).
3. **Publicera.** Skickas till Canvas med POST. Canvas id sparas (status *Publicerad*).
4. **Synka ändringar** (utökning, steg 8). Hämtar igen, och uppdaterar (PUT) eller tar bort (DELETE) i Canvas det som ändrats.

## Om kolumnerna i TimeEdit inte tolkas rätt

Anropa `GET /api/courses/<kurs-id>/timeedit-preview`. Där syns rubrikerna, vald kolumnmappning och de första tolkade
händelserna. Ange vid behov `TIMEEDIT_COLUMN_MAP` i `.env`.

## Säkerhet

- Canvas-token och Supabase service_role-nyckel finns bara i `.env` på servern, aldrig i webbläsaren och aldrig på GitHub.
- Webbläsaren pratar bara med det egna REST-API:t, så CORS blir inget problem.
- Prototypen har ingen inloggning. Kör den lokalt eller bakom inloggning om den läggs ut.
