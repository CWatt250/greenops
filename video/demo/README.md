# LawnWatt demo video

An animated in-app demo: real screens of the app on a made-up company, narrated by George, in the same
HyperFrames toolchain as the earlier Watt Systems films (closest match: the TimeWatt film's real-screenshot scenes).

Everything runs against the **local** Supabase stack. Nothing here talks to production.

## Layout

| Folder | What it is |
|---|---|
| `seed/seed-demo.mjs` | Builds the made-up demo company (20 clients, 2 crews, a week of visits, invoices, proposals). Refuses any Supabase URL that is not `127.0.0.1` / `localhost`. Re-runnable; `--wipe` removes it. |
| `capture/` | Playwright scripts that drive the real app with real clicks and typing and save screenshots plus `screens/manifest.json` (every rect and number is read from the page). `lib.mjs` blocks requests to production and to message providers and caches route-engine answers. |
| `film/` | The film: `storyboard.mjs` (cuts on the music's beat grid, narration starts, sound cues), `build.mjs` + `timeline.js` + `film.css` (scenes and motion graphics), `narration/` (George's lines and the Kokoro script), `tools/` (kit setup, screenshot conversion, sound mix), `music-plan.json`. |

## Run it

```bash
supabase start                                   # local stack (never `supabase link` / `db push`)
supabase migration up --local
node video/demo/seed/seed-demo.mjs               # seeds around TODAY: re-seed on the capture day

# run the app against the local stack on :3100 with SMS / email / push keys blank, then:
node video/demo/capture/01-measure.mjs           # home screen, Measure, new customer, proposal
node video/demo/capture/02-route.mjs --booked    # the day as booked: the honest "before" figures
node video/demo/seed/seed-demo.mjs               # reset the day
node video/demo/capture/02-route.mjs             # Optimize → Dispatch → crew phone → office

cd video/demo/film
bash tools/setup.sh                              # fonts, UI sounds, music beds from the film kit
python3 tools/shots.py                           # screenshots → assets/shots
~/.venvs/kokoro/bin/python narration/narrate.py  # George (Kokoro bm_george, speed 0.95, en-gb)
node build.mjs                                   # → index.html
npx hyperframes@0.9.71 render --quality high --output renders/picture.mp4
python3 tools/mix.py renders/picture.mp4 renders/lawnwatt-demo.mp4
```

## Rules the film follows

- Every number on screen comes from the app on the seeded data (`film/build/numbers.json` lists them).
  Overlays only point at things.
- People, client names, phone numbers, prices and invoices are made up. Map pins are real public or
  commercial lots in the Tri-Cities (parks, church and business-park grounds), never a home.
- The crew app's button is **Get Directions** (it marks the stop En Route and alerts the office); the film
  shows that button, not an invented "On my way" one.
- Measure draws turf, walks and beds as separate shapes (the app has no cut-outs); the film shows it that way.

## Status

Done: seed, home / Measure / proposal capture, the as-booked route pass (dispatch, crew phone, office), the
first half of the film (cold open, logo, home, Measure, proposal) with narration, captions and sound.

Open: the Optimize step. The app calls `https://api.openrouteservice.org/optimization`, which the provider
retired on 2026-11-24 in favour of `https://api.heigit.org/vroom/v0`. The route scenes, crew-phone scenes,
finish card and the 9:16 cut are built once Optimize returns a real answer; the film is not finished without it.
