# Notes for Claude

## Shared context: claude-hub

Eyad keeps his memory, project index and where-we-left-off notes in the private repo `EyadOraby/claude-hub`, shared by both his Claude accounts and all his devices. On his PC it is at `X:\Projects\claude-hub`, and its memory loads in every Claude Code session there.

- **Start:** in a cloud session, add `EyadOraby/claude-hub` as a second repository (or clone it). Read its `memory/MEMORY.md`, `projects/NOW.md` (where we left off), the Money row in `projects/INDEX.md`.
- **Stop:** update this project's thread in the hub's `projects/NOW.md` (last step, next step, branch or PR), save decisions as the hub's `CLAUDE.md` says, and push the hub to `main`.

## This app

- A public repo: never commit Eyad's figures, backups or screenshots of his accounts. His data lives only in his browser and in backup files he keeps.
- No dependencies and no build tools beyond Node 22. Keep `npm test` and `test/browser.mjs` green; CI runs both on every pull request.
- Backups must stay readable: `normalizeBackup` in `js/model.js` accepts every earlier format.

## Git

- Work on a branch, open a pull request, and merge it once CI passes.
- Plain, clean commit messages. Never add Claude attribution: no "Co-Authored-By: Claude" trailer and no "Generated with Claude Code" line in commits or pull requests.
