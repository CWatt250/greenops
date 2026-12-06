# LawnWatt demo video

An animated in-app demo: real screens of the app on a made-up company, narrated by George, in the same
HyperFrames toolchain as the earlier Watt Systems films (closest match: the TimeWatt film's real-screenshot scenes).

Everything runs against the **local** Supabase stack. Nothing here talks to production.

## The two films

| File | What |
|---|---|
| `out/lawnwatt-demo.mp4` | The walkthrough: 1920x1080, 30 fps, 3:04 |
| `out/lawnwatt-demo-9x16.mp4` | The vertical cut: 1080x1920, 30 fps, 32 s |

The full-quality master (about 53 MB) is rendered to `film/renders/lawnwatt-demo.mp4` and is not committed.

## Layout

| Folder | What it is |
|---|---|
| `seed/seed-demo.mjs` | Builds the made-up demo company: 20 clients, 2 crews, an owner, a dispatcher and a customer login, this week's visits, a 16-week season of finished visits with clock-ins and costs, invoices and payments, proposals, a chemical log, forms, job templates and customer-portal activity. Refuses any Supabase URL that is not `127.0.0.1` / `localhost`. Re-runnable; `--wipe` removes it. |
| `capture/` | Playwright scripts that drive the real app with real clicks and typing and save screenshots plus `screens/manifest.json` (every rect and number is read from the page). `lib.mjs` blocks requests to production and to message providers and caches route-engine answers in `cache/`. `00-tour.mjs` is a survey pass that photographs every screen. |
| `film/` | The films: `storyboard.mjs` (cuts on the music's beat grid, narration starts, sound cues), `build.mjs` + `scenes2.mjs` + `timeline.js` + `film.css` (the 16:9 walkthrough), `vertical.mjs` (the 9:16 cut), `narration/` (George's lines and the Kokoro script), `tools/` (kit setup, screenshot conversion, sound mix), `music-plan*.json`, `MUSIC.md`. |

## Run it

All captures must run on the same day, in this order (the seed builds the week around today):

```bash
supabase start                                   # local stack (never `supabase link` / `db push`)
supabase migration up --local
node video/demo/seed/seed-demo.mjs

# run the app against the local stack on :3100 with SMS / email / push keys blank, then:
node video/demo/capture/02-route.mjs --booked    # the day as booked: the honest "before" minutes and miles
node video/demo/seed/seed-demo.mjs               # reset the day
node video/demo/capture/01-measure.mjs           # home, Measure, proposal, share link, customer signs on a phone
node video/demo/capture/02-route.mjs             # Optimize, Dispatch, crew phone (safety check, clock in, signature), office board
node video/demo/capture/04-crews.mjs             # mowing restricted to a certified crew, then one Optimize across both crews (next Monday)
node video/demo/capture/03-office.mjs            # schedule, records, invoices + a payment, billing, timesheets, chemicals, analytics, profitability, production, customer portal

cd video/demo/film
bash tools/setup.sh                              # fonts, UI sounds, music beds from the film kit
python3 tools/shots.py                           # screenshots → assets/shots
~/.venvs/kokoro/bin/python narration/narrate.py  # George (Kokoro bm_george, speed 0.95, en-gb)

node build.mjs                                   # 16:9 → index.html (stops if the app's numbers disagree)
npx hyperframes@0.9.71 render --quality high --output renders/picture.mp4
python3 tools/mix.py renders/picture.mp4 renders/mix.mp4
ffmpeg -i renders/mix.mp4 -c:v copy -af loudnorm=I=-15:TP=-1.5:LRA=9 -c:a aac -b:a 256k renders/lawnwatt-demo.mp4

node vertical.mjs                                # 9:16 → vertical/index.html
npx hyperframes@0.9.71 render vertical --quality high --output renders/v-picture.mp4
MIX_PREFIX=v- MIX_PLAN=music-plan-vertical.json python3 tools/mix.py renders/v-picture.mp4 renders/v-mix.mp4
ffmpeg -i renders/v-mix.mp4 -c:v copy -af loudnorm=I=-15:TP=-1.5:LRA=9 -c:a aac -b:a 256k renders/lawnwatt-demo-9x16.mp4
```

## Rules the films follow

- Every number on screen comes from the app on the seeded data (`film/build/numbers.json` lists them).
  Overlays only point at things, or count up to a figure the app itself shows.
- The optimizer result is real: `build.mjs` refuses to build without an optimized route in the manifest, and
  checks that the crew app's minutes agree with the route builder's own summary bar.
- People, client names, phone numbers, prices, invoices, chemical products and license numbers are made up.
  Map pins are real public or commercial lots in the Tri-Cities (parks, church and business-park grounds),
  never a home.
- No text, email or push leaves the machine: provider keys are blank in the app, the capture blocks those
  hosts, and the app's `outbound_messages` log stays empty.
- The crew app's button is **Get Directions** (it marks the stop En Route and alerts the office); the films
  show that button, not an invented "On my way" one.
- Measure draws turf, walks and beds as separate shapes (the app has no cut-outs); the films show it that way.

## What the walkthrough shows, in order

Cold open (the old way) · logo · home screen · Measure (address, satellite, trace turf, walk, bed and a curb
line, square feet) · what each measured area feeds (mowing, fertilizer, edging by the foot, mulch, hardscape) ·
proposal from the measurement · the proposal line by line (each service on its own schedule, per visit and per
year) · share link and the customer signing on a phone · schedule · clients, services, templates, forms · route
builder (booked order, Optimize, Dispatch) · crew phone (today's stops, Get Directions, safety check, clock in,
signature, job complete) · live dispatch board · two crews (mowing restricted to the certified crew, one
Optimize for both) · invoices, recording a payment, billing · timesheets · chemical log · job costing,
profitability, analytics · production (actual pace per service and crew, and the wizard pricing labor from it) ·
customer portal (office inbox and the customer's phone) · finish card with the app's own totals.

The film needs three app changes that are their own pull requests: the optimizer fix (#1, merged), saved
proposal prices and measured edging (#3), and production tracking (#4). This branch carries all three so the
captures run against them.

Not in the film: the crew's "measure and send to office" hand-off (on a phone it opens at the job's street
address, which can land on houses; it needs a staged lot), settings, announcements and PDF export.
