# Contributing

Anyone can report a problem. Only collaborators can open pull requests. To become one, say what you would like to work on in an issue.

## Report something

[Open an issue](https://github.com/vigneshm-builds/ssn-campus-nav/issues/new/choose) for a wrong place, path or label, or an app problem. Leave out personal details and access keys. For a security problem, follow [SECURITY.md](SECURITY.md) instead.

## Fix something with Claude Code or Codex

You need Git, [Node.js](https://nodejs.org/) 22.23+, 24.22+ or 26.12+, Python 3.10+ and Google Chrome. You do not need a Cloudflare account or any keys.

1. Accept the collaborator invitation, then clone the repository.

   ```sh
   git clone https://github.com/vigneshm-builds/ssn-campus-nav.git
   cd ssn-campus-nav
   ```

2. Open that folder in your agent. Codex reads [AGENTS.md](AGENTS.md), and Claude Code reads it through [CLAUDE.md](CLAUDE.md).
3. Paste this, with your own first line:

   ```text
   Problem: <what is wrong, and what should happen instead>

   Read AGENTS.md first. Set the project up, reproduce the problem on localhost,
   and find the cause before changing anything. Work on a new branch. Make the
   smallest fix and add or extend a check that fails without it. Then run
   "npm run check" from frontend/ and show me the result and the diff.
   Do not commit or open a pull request until I say so.
   ```

4. Try the change yourself: run `npm run dev:cloudflare` in `frontend/`. The **DEV** button moves a simulated GPS position, so you can walk a route without being on campus.
5. Read the diff. You are responsible for what you submit, whoever typed it.
6. Commit, push your branch, and open a pull request to `main`. Fill in the template.

No idea what to fix? Pick something from [Good to pick up](docs/ROADMAP.md#good-to-pick-up).

## Working without an agent

The same steps apply. From `frontend/`:

```sh
npm ci
npm run setup:local       # once, only for the staff console at /admin
npm run dev:cloudflare    # the app on localhost
npm run check             # every check except full routing parity, about 6 minutes
npm run check -- admin    # only the checks whose name contains "admin"
```

[Which checks to run](AGENTS.md#checks) lists the ones for each kind of change.

## What makes a pull request easy to accept

- One problem per pull request, with a short title such as `fix: keep the sheet open after search`.
- It says what was wrong, how you fixed it and which checks passed. Add a screenshot if the screen changed.
- Checks are fixed, never loosened or skipped.
- It adds no paid service, no outside server and no server call to visitor pages. The [rules](AGENTS.md#rules) explain why.
- For map changes, it says how you know the path is really there: a site visit or a dated photo.

The owner reviews and merges every pull request. A merge to `main` updates the live site, so review can take a while. Your contribution is accepted under the project's [MIT License](LICENSE).
