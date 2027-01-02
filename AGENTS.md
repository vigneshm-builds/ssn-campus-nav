# SSN Campus Navigator — agent context

Single source of project context for AI coding agents. Keep it short; put detail in `docs/` and link it.

## Purpose and hard constraints

- Production college app (SSN College of Engineering, Chennai) used at the Invente fest. Installable React/Vite PWA with Leaflet + leaflet-rotate. Routing is Dijkstra on a KML-derived walkway graph and runs on the visitor's device (`frontend/src/offline/offlineRouter.js`).
- Free tiers only. The college will never pay. No paid plans, no extra accounts to get around limits.
- Target: about 20,000 visitors on fest day, 3 sessions each, a 4–5 hour peak inside one UTC day.
- Core navigation is static-first and must work with zero Worker calls. The free Worker quota is 100,000 requests per day and resets at 00:00 UTC (05:30 IST). Over quota, Worker-first paths fail (429 / Error 1027). Static asset requests are free. Limits and sources: [docs/CAPACITY.md](docs/CAPACITY.md). Re-check them against Cloudflare docs before restating them as current.
- The capacity model is an estimate. Session length, sessions per user, peak share and QR/media rates are unmeasured. The owner has walked most routes with the app, but phone coverage is partial and real-quota behaviour is untested. Never present model output as measured fact.

## Stack and architecture

- Cloudflare static assets + one Worker (`frontend/worker/`) + D1. No other hosting, database, storage, or image service.
- `frontend/cloudflare.config.ts`: `htmlHandling: none`, `notFoundHandling: single-page-application`, `runWorkerFirst: /api, /api/*, /snapshots/*, /media/*`. Everything else is static and never invokes the Worker.
- Public data (approved events, menus, closure overrides) is published as immutable `/data/snapshot.<hash>.json` plus a small `/data/version.json` pointer `{sequence, hash, file, generatedAt, schemaVersion}`. The client polls the pointer (static, about every 120 s with ±20% jitter) and downloads a snapshot only when the hash changes. Admin edits live in D1 and reach visitors only through a Cloudflare build, which collects approved data ([docs/PUBLISHING.md](docs/PUBLISHING.md)).
- The Worker serves only: the admin API (including printable QR downloads), event QR codes and event/menu media for older clients, optional analytics, the legacy `/snapshots/campus.json` (kept for old clients, remove per [docs/ROADMAP.md](docs/ROADMAP.md)), and a `GET /api/route` compatibility endpoint. The visitor client does not call `/api/route`.
- Refresh scheduler (`frontend/src/data/dataClient.js`): one shared cross-tab `nextAllowedAt` (Web Locks, IndexedDB-transaction fallback), deadline clamp, exponential backoff (stop after 3 consecutive failures until next open), no fetching in hidden or offline tabs, manual retry at most once per 30 s, "Update ready" applied on the next idle foreground, never a reload mid-navigation.
- Release guard `frontend/scripts/verify_release_snapshot.mjs` fails the build if the committed snapshot is a bootstrap or fixture, fails the allowlist validator, or is empty without an explicit flag.
- Basemap: self-hosted pre-rendered tiles in `frontend/public/tiles/{z}/{x}/{y}` (226 PNG tiles of 512 px for a 256 CSS px layer, zoom 15–18, campus box 12.7455–12.7570 N, 80.1860–80.2070 E, about 1.76 MB). Rendered offline from saved OSM data (ODbL) plus KML layers by `frontend/scripts/render_tiles.mjs`. The map is bounded to the campus. Sources, palette and label rules are described in [tools/basemap/README.md](tools/basemap/README.md). Four Latin WOFF2 fonts are self-hosted (OFL licence files in `frontend/public/fonts/`).
- Full detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DECISIONS.md](docs/DECISIONS.md).

## Repo map

| Path | What is there |
| --- | --- |
| `frontend/src/` | Visitor and admin UI. `pages/Home.jsx`, `components/MapView.jsx`, `context/LocationProvider.jsx`, `hooks/`, `data/dataClient.js`, `routing/`, `offline/` |
| `frontend/worker/` | `index.js` (routing), `auth.js`, `events.js`, `media.js`, `snapshots.js`, `activity.js`, `http.js`, `schema.sql` (D1) |
| `frontend/public/` | `data/` (baked graph, locations, closures, `version.json`, snapshots), `tiles/`, `fonts/`, `_headers` |
| `frontend/scripts/` | Build, export and `verify_*.mjs` gate scripts, `network-budget.json` |
| `frontend/cloudflare.config.ts` | Worker name, D1 binding, assets config |
| `backend/` | Survey inputs (`data/`), Python graph tools (`scripts/`), Python router reference (`utils/router.py`). No Python runs in production |
| `scripts/routing_parity/` | JS vs Python router parity harness |
| `tools/basemap/` | OSM extract, survey layer, tile style, README |
| `docs/` | Architecture, decisions, roadmap, capacity, publishing, Cloudflare ops, fest checklist |

## Commands

Needs Node 22.23+, 24.22+ or 26.12+, Python 3.10+ and Google Chrome. No Cloudflare account or keys. Run from `frontend/`. In Windows PowerShell use `npm.cmd`, because the execution policy can block `npm`.

```sh
npm ci
npm run dev:cloudflare        # the app, local Worker and local D1
npm run setup:local           # once: local database and a sign-in for /admin
npm run lint
npm run build:cloudflare
npm run check                 # build and every check except full parity, about 6 minutes
npm run check -- admin        # only checks whose name matches; does not rebuild
npm run test:parity           # slow; see the parity policy
```

On localhost the DEV button (`components/DevLocationPanel.jsx`) simulates GPS, walks a route and goes off route.

After graph or location sources change, run from the repo root: `python3 backend/scripts/bake_static_data.py`, the same again with `--check`, and `python3 backend/scripts/validate_walkway_graph.py`.

### Checks

Run `npm run check` before opening a pull request. While working, run the ones for what you touched. Browser checks test the built output, so run `npm run build:cloudflare` first after changing `src/`, `worker/` or `public/`. Names below are `frontend/scripts/verify_<name>.mjs`; run one with `npm run check -- <name>`.

| Changed | Run |
| --- | --- |
| Any code | `lint`, `cloudflare`, `route_display`, `pwa`, `release_snapshot`, `network_budget`, `route_quality_test` (expect 400/400) |
| `MapView.jsx`, `src/map/`, map CSS, a Leaflet version | `map_motion` |
| Navigation, GPS, compass, landscape, trip start | `phone_walks`, `campus_walks`, `first_fix`, `trip_origin` |
| `src/routing/`, `src/offline/`, closures | `client_routing`, `local_navigation`, `navigation_load`, `closure_safety`, `static_graph` |
| Bottom sheet, categories, overlays | `sheet_scroll`, `ui_overlays` |
| Place cards, text sizes, event times on the map or event page | `readability` |
| Ask Campus | `campus_help` (also runs the UI check) |
| Schedule, event page, event visibility, public snapshot | `instincts_archive` (`npm.cmd run test:instincts-archive`), `schedule_switch` |
| Menus or posters | `static_menus`, `static_posters` |
| Admin console, admin Worker, snapshot refresh | `admin` (console and entry), `event_freshness` |
| Publishing or the build scripts | `publish_build`, `snapshot` |
| `index.html`, admin entry, `public/_headers` | `security_headers` |
| Campus map data | `route_paths`, `bake_static_data`, full parity |
| Basemap | `render_tiles`, `basemap_contrast`; see [tools/basemap/README.md](tools/basemap/README.md) |
| Docs only | Check the links |

`.github/workflows/checks.yml` runs the quick checks on pushes to `main` and on pull requests, and the browser checks on pull requests.

### Parity policy

Last full parity pass: navigation release `b17792d`, routing commit `42bb8a0` (311,786 cases, 0 mismatches). Run full parity only when a file in the routing surface changes: `backend/utils/router.py`, `frontend/src/offline/offlineRouter.js`, `backend/data/walkway_graph.json`, `backend/data/road_segments.json`, `backend/data/locations.json`, `frontend/public/data/graph.json`, `scripts/routing_parity/`, `backend/scripts/{build_walkway_graph,route_quality_test}.py`, or the `baked-graph-consistency` block in `frontend/vite.config.js`. Otherwise run route quality (200), build, Worker tests, PWA, release guard and the network budget. Run full parity once before each release or merge to the production branch, never per commit during UI work, and record the commit it passed on here.

The parity script starts `python3` by name. On Windows, `python3 --version` must print a version; if it opens the Store instead, put a real Python first on `PATH`.

## Rules

- This is production. Prefer the smallest change that solves the problem. One branch per feature, small commits, descriptive subjects (`docs:`, `feat:`, `fix:`, `chore:`).
- Free tier only. Do not add paid services, accounts, or hosts.
- Static-first. Do not add a Worker call to any visitor path (cold load, warm load, route, GPS, reroute, schedule, closures, sessions, multi-tab). Visitor Worker calls must stay at 0: event pages show no QR, and posters and menus are static files.
- Never weaken, skip, or loosen a test. If a gate fails, diagnose with a request trace first.
- `frontend/scripts/network-budget.json` is a ratchet. Never raise a ceiling. Targets not yet met are strict expected failures: the suite must fail when one is unexpectedly met, and then someone flips it. Timed scenarios advance the shared Playwright clock once per step and assert elapsed time.
- No third-party runtime hosts: 0 third-party requests. Keep the visible "© OpenStreetMap contributors" attribution.
- Never request, scrape, or bulk-download tiles from OpenStreetMap or any tile server. Regenerate tiles only from the saved extract.
- Never read, print, or commit `.env`, `.dev.vars`, `backend/.env`, access keys, or tokens. `.env.example` files are tracked on purpose.
- Keep graph node IDs, route response shapes, IndexedDB keys, and the baked graph hash contract compatible. Do not renumber nodes.
- Keep the admin shell out of visitor precaching. Test destructive paths on isolated SQLite or local D1 fixtures, never production records.
- Do not describe retired infrastructure (history: [docs/DECISIONS.md](docs/DECISIONS.md)) as current or planned.
- Report what you verified versus what you assumed. Mark anything you could not run as UNVERIFIED.
- Never kill processes by name or pattern; stop only PIDs you started.
- Git: commit, push or open a pull request only when the person you work for asks. Only collaborators can open pull requests: they push a branch to this repository and open a pull request to `main`. Only the owner merges, because a merge to `main` deploys the live site. Never add Co-Authored-By trailers.
- Never deploy, publish, sign in to, or load-test the live site from a contribution. `deploy:cloudflare`, `publish:snapshot` and `provision_cloudflare_admin.mjs` are for the owner.

## Security decisions

- Public QR and media use the same approval predicate as the public snapshot. Missing, unapproved, and not-public return an identical 404.
- Menu media is public only while a menu dated yesterday-UTC or later references it (shared cutoff helper).
- Admin previews use an authenticated private/no-store endpoint.
- Event contact details and unapproved events never appear in public data.
- In-app feedback was removed. The D1 feedback table is kept for now; ROADMAP says to drop it once the owner confirms.
- Analytics is off by default. Keep it off until you have decided to disclose it; the client batch size (30) now matches the server limit (30).
- Visitor pages show only static posters and menus added to the release ([docs/PUBLISHING.md](docs/PUBLISHING.md)); stored image addresses are ignored. The admin console has no map; its tools were removed.
- A missing static file returns `index.html` with status 200 (SPA fallback), including `/tiles/*` and `/data/snapshot.*`. Never trust status alone for static assets; check the content type. The service worker's tile and snapshot-payload caches store only `image/png` and `application/json`.
- Keep admin auth, role checks, private fields, and upload validation in the Worker. Never put keys in public files or `VITE_` variables.

## Publishing flow

Owner only. With the `PUBLISH_HOOK_URL` secret set, step 1 is enough: the Cloudflare build runs `refresh_snapshot.mjs` and ships the approved data ([docs/PUBLISHING.md](docs/PUBLISHING.md)). Steps 2 and 3 are the manual fallback. After changing any of this, run `node scripts/verify_publish_build.mjs`.

1. Admin: approve events, then click **Publish public data**.
2. `frontend/`: `npm.cmd run publish:snapshot -- --since <UTC time recorded before the click>`, review `git diff --stat -- public/data`, then `node scripts/verify_release_snapshot.mjs`.
3. Run the gates, commit pointer and payload together, deploy. Details and fest rollout: [docs/PUBLISHING.md](docs/PUBLISHING.md).

## Open work

[docs/ROADMAP.md](docs/ROADMAP.md) lists it, split into desk work, campus visits and owner tasks. The owner surveyed the walkways on foot and tried most routes on campus. The remaining routes, and the items marked Unverified in the roadmap, still need a visit.

## Pointers

[README.md](README.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/DECISIONS.md](docs/DECISIONS.md) · [docs/ROADMAP.md](docs/ROADMAP.md) · [docs/CAPACITY.md](docs/CAPACITY.md) · [docs/PUBLISHING.md](docs/PUBLISHING.md) · [docs/CLOUDFLARE.md](docs/CLOUDFLARE.md) · [docs/FEST_READINESS.md](docs/FEST_READINESS.md) · [docs/LOCAL_NAVIGATION.md](docs/LOCAL_NAVIGATION.md) · [tools/basemap/README.md](tools/basemap/README.md)
