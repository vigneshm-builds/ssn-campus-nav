<div align="center">

<img src="frontend/public/icons/icon-192.png" width="88" alt="">

# SSN Campus Navigator

**Walking directions for SSN College of Engineering, Chennai, that keep working when the internet does not.**

[Open the app](https://campus-nav.ssn-campus-nav.workers.dev/) · [Contribute](CONTRIBUTING.md) · [Report a problem](https://github.com/vigneshm-builds/ssn-campus-nav/issues/new/choose)

[![checks](https://github.com/vigneshm-builds/ssn-campus-nav/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/vigneshm-builds/ssn-campus-nav/actions/workflows/checks.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-0f3d7a)](LICENSE)

</div>

| Explore | Preview a route | Navigate | Ask Campus |
| :---: | :---: | :---: | :---: |
| <img src="docs/images/explore.webp" width="200" alt="Campus map with search, categories and the nearest facilities"> | <img src="docs/images/route.webp" width="200" alt="Dotted walking route to Main Canteen, 5 minutes and 423 metres"> | <img src="docs/images/navigate.webp" width="200" alt="Live navigation saying turn right in 37 metres near SSN Fountain"> | <img src="docs/images/ask-campus.webp" width="200" alt="Ask Campus answering where the library is, with a Navigate button"> |

<sub>Screenshots use simulated GPS. Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.</sub>

Built for the crowds at SSN's college fests. Visitors open a link or scan an event QR code, and the app walks them there. There is nothing to sign up for, and it installs like an app.

The walkway map was made for this project by walking the campus, so routes use the internal paths students really take.

## What it does

- **Turn-by-turn walking directions** to 33 campus places, with voice, a compass-aware map and rerouting after a wrong turn.
- **Works offline.** The walkway map and the router live on the phone, so directions do not wait for a server.
- **Fest schedule** with posters, venues and a printable QR code for each event.
- **Ask Campus** answers questions about places, food, facilities and events from campus data, on the phone.
- **Road closures.** Staff close a road and publish, and routes go around it where another path exists.
- **A staff console** for approving events and publishing, with separate roles.

## How it works

```mermaid
flowchart TB
  subgraph phone["Visitor's phone"]
    ui["React app"] --> router["Walking router"]
    router --> saved[("Saved map and schedule")]
  end
  subgraph cf["Cloudflare free plan"]
    static["Static files: app, map tiles, campus data"]
    worker["Worker: staff API"] --> db[("D1 database")]
  end
  static --> ui
  staff["Staff console"] --> worker
  db -- "publish starts a new build" --> static
```

Visitors only download static files. Staff changes stay in the database until someone clicks **Publish public data**, which rebuilds the site with the approved data. More in [Architecture](docs/ARCHITECTURE.md) and [Decisions](docs/DECISIONS.md).

## How it is tested

The maintainer walked the campus and tried most routes in person. The checks below come on top of that, and all of them run on your own computer with no campus visit and no Cloudflare account.

- A simulated walker goes to **all 33 places** in the real app, with drifting GPS and voice on. Other walks take wrong turns, lose signal and lock the phone.
- The JavaScript router matched an independent Python version on **311,786 test routes with 0 differences**.
- A network check fails if a visitor page contacts another company's server or calls the Worker.
- More checks cover the staff console, offline use, publishing, security headers and the map.

Some routes and phone models still need a walk. The [open list](docs/ROADMAP.md) names the spots to look at, and [reports from campus](https://github.com/vigneshm-builds/ssn-campus-nav/issues/new/choose) are a real help.

## Run it

You need [Node.js](https://nodejs.org/) 22.23+, 24.22+ or 26.12+.

```sh
git clone https://github.com/vigneshm-builds/ssn-campus-nav.git
cd ssn-campus-nav/frontend
npm ci
npm run dev:cloudflare
```

Open the address it prints. On localhost a **DEV** button moves a simulated GPS position, so you can walk any route from your desk. In Windows PowerShell, type `npm.cmd` if `npm` is blocked.

To use the staff console locally, run `npm run setup:local` once. It creates a local database and a sign-in for `/admin`.

## Contribute

Only collaborators can open pull requests, and anyone can [open an issue](https://github.com/vigneshm-builds/ssn-campus-nav/issues/new/choose) to report a problem or ask to join. Collaborators do not need to know the codebase. Clone it, open it in Claude Code or Codex, and describe the problem: the repo already tells the agent how the project works, what not to break and which checks to run. [Contributing](CONTRIBUTING.md) has the steps and a prompt to paste.

## Find your way around

| Path | What is there |
| --- | --- |
| `frontend/src/` | Visitor app and staff console |
| `frontend/worker/` | Staff API and database schema |
| `frontend/public/` | Map tiles, fonts and published campus data |
| `frontend/scripts/` | Build steps and checks |
| `backend/` | Campus survey data and the Python map tools. Nothing here runs in production |
| `docs/` | [Architecture](docs/ARCHITECTURE.md), [Publishing](docs/PUBLISHING.md), [Cloudflare](docs/CLOUDFLARE.md), [Fest checklist](docs/FEST_READINESS.md), [Open work](docs/ROADMAP.md) |
| `AGENTS.md` | Instructions for coding agents |

A merge to `main` builds and deploys the live site.

## Contributors

- [Sushmidha (@sushmidha8)](https://github.com/sushmidha8) contributed voice guidance, campus search, screen wake lock, detour notices and missing-page recovery in [PR #22](https://github.com/vigneshm-builds/ssn-campus-nav/pull/22).

## Licence

The code is under the [MIT License](LICENSE), Copyright (c) 2026 Vignesh150606. Keep that notice in any copy.

These parts belong to others and are not covered by it:

- Map data and databases derived from it: © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See [the basemap notes](tools/basemap/README.md).
- Fonts in `frontend/public/fonts/`: SIL Open Font License 1.1, with the licence files in that folder.
- The SSN name and logo, and event posters, menus and photos: their owners.
