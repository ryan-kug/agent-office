# Agent office

A local 3D page that shows a person's own Claude Code and Codex chats. `README.md` is the
guide for the people who use it. This file is for agents and people who set it up or
change it.

## Set it up for someone

1. The folder belongs in `~/agent-office`. macOS blocks background items in Desktop,
   Documents and Downloads, and a git worktree is refused.
2. Run `~/agent-office/office on`. It says what is missing. Tell the person before you
   install anything.
3. Check with `~/agent-office/office status` and `curl -sI http://localhost:5199`.
4. Offer the whiteboard, as `README.md` describes. It is optional.

## Change it

- No dependencies and no build step. It must keep starting with one command.
- Try changes with `./office demo`, on port 5299. It uses invented chats in a temporary
  home folder. Take screenshots only there.
- `PORT=5400 ./office run` runs your own copy next to an office that is already open.
- Never commit anything from `~/.claude`, and no real chat titles, tickets or other
  private details, in examples either.
- The office only reads the files of Claude and Codex. Its own files are in
  `~/.claude/agent-office/`.
- The page works only on this Mac. Keep the checks of the host and the origin in
  `app/server.mjs`.
- Add each change that people notice to `CHANGELOG.md`, newest first, in plain words. New
  features get a picture from `./office demo`, saved in `guide/changelog/`.
- What is on `main` reaches people with `office update`. The running office notices new
  code, tries it with `server.mjs --check`, and restarts.

## How it fits together

- `office` finds Node and starts everything else.
- `app/server.mjs` answers the page and sends it a new snapshot every 2 seconds.
- `app/sessions.mjs` reads the chats of Claude and Codex, and `summary.mjs` shortens them.
- `app/folders.mjs` finds the project a chat belongs to and leaves out other folders.
- `app/power.mjs` decides who has golden hair and an aura.
- `app/departments.json` has the topics people start with. Settings replaces them once
  someone changes a topic. `departments.mjs` keeps each person at their first topic.
- `app/tickets.mjs` and `save-tickets.mjs` hold the whiteboard. `whiteboard-task.md` is the
  prompt of the scheduled task that fills it.
- `app/reminders.mjs` shows the Mac reminders.
- `app/seated.mjs` keeps who sits down although their question is open.
- `app/settings.mjs`, `dismissed.mjs` and `store.mjs` save the office's own files.
- `app/mac/main.swift` is the whole Mac app, and `mac-app.mjs` builds it. It shows the page,
  and asks `/waiting` for the badge, the menu and the reminders.
- `app/version.mjs` notices new code. `login.mjs` is start at login.
- `app/public/` is the page. `office.js` runs it and holds the simple view, a list without
  the room. Nobody has a name there, so new texts need a wording for each view.
  `scene.js`, `layout.js` and `voxels.js` draw the room.
  `walkways.js` finds the way around the furniture, so add new furniture there too, and
  `seasons.js` has the dates of the decorations.
