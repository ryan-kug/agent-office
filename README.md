# Agent office

A 3D office on your own Mac where each of your Claude Code and Codex chats is a
person at a desk. You see at a glance who is working, who has finished and who
needs an answer from you.

![The office with invented chats](guide/office.jpg)

[See what's new](CHANGELOG.md), with pictures.

## Set it up

**With Claude:** start a chat in the Code tab of the Claude app and send this:

> Set up the agent office for me: clone https://github.com/ryan-kug/agent-office into
> ~/agent-office, then run ~/agent-office/office on. If something is missing, tell me what
> you will install before you do it.

**Or in Terminal:**

```bash
git clone https://github.com/ryan-kug/agent-office.git ~/agent-office
```

```bash
~/agent-office/office on
```

That is all. Your office opens at http://localhost:5199, and it starts by itself each time
you log in. macOS may tell you that a background item was added.

You need a Mac, the Claude desktop app, and a GitHub account that can open this repository.
The office runs on Node 24.15 or newer. If you have none, `office on` offers to install it
with Homebrew, apart from any other Node you use.

To look around with invented chats first, run `~/agent-office/office demo` and open
http://localhost:5299.

### As a Mac app

```bash
~/agent-office/office app
```

This builds **Agent Office** on your Mac, puts it in the Applications folder of your home
folder and opens it. It shows the same office in a window of its own, and adds:

- a badge in the Dock with the number of people who wait for you,
- a paw in the menu bar that lists them, and opens their chat when you choose one,
- reminders that open the chat when you click them. Choose **Allow** when macOS asks about
  notifications.

You can close the window and still see the badge and the reminders. **Quit** ends them. The
app needs Apple's free command line tools. If you do not have them, it says how to get them.

## What it reads, and what leaves your Mac

- It reads the chat files that Claude and Codex already keep on your Mac: titles,
  status and messages. It never changes them.
- It sends nothing about your chats anywhere. The page works only on your own Mac, at
  `localhost`. Nobody else can open your office, and there is no shared one.
- Its own files, such as your settings, are in `~/.claude/agent-office/`.
- It contacts GitHub only when you run `office update`.
- The optional whiteboard is filled by a Claude chat that reads your Linear
  tickets, like any other chat with the Linear connector.

The page shows chat titles and messages, which can include private details. Think
of that before you share your screen or a screenshot.

## Your first visit

Your chats from the last 4 days are at their desks. With no chats yet, only Pico, the
office dog, is there. Start a chat in Claude and someone walks in. Chats from the Code tab
and from Codex show up. Chats from `claude` in Terminal, cloud chats and archived chats do
not.

- **Click a person** to see what they last said. **Show chat** has the conversation,
  and **Open in Claude** takes you to it. You reply there, not in the office.
- **Needs you**, at the top left, lists the chats that wait for your answer. Those
  people stand at the front desk and ring the bell.
- **Sit down**, on a note, sends someone back to their desk when their question can wait.
  They come back by themselves with their next question.
- **A blue dot** means that you have not opened a finished chat yet. Codex does not
  save this, so its people never have one.
- **Drag** to move, **scroll** to zoom, and **right-drag** to turn. **Show all** brings
  back the whole room.
- **Simple view**, at the bottom, shows the same chats as a plain list under their topics.
  **Office view** brings the room back.
- Your browser plays sound only after you have clicked on the page once.

![A person's window](guide/person.jpg)

## Put your Linear tickets on the whiteboard

The whiteboard shows your tickets in progress and to do, with the people who work on
them. Without this step it stays empty, and everything else works.

A person is on a ticket when its number, such as `ABC-12`, is in their chat's title or
recap. People on tickets with the same parent meet in the boardroom. When a ticket is
done, someone sounds the gong.

1. In the Claude app, check that the Linear connector is on.
2. Start a chat in the Code tab and send this:

   > Run `~/agent-office/office whiteboard`. Create a scheduled task called
   > whiteboard-tickets with exactly that text as its prompt, every 2 hours on weekdays
   > from 9 to 5.

3. Run the task once by hand from the list of scheduled tasks. Allow what it asks for,
   so that later runs do not stop to ask.

The tickets show up within seconds. The task runs only while the Claude app is open.

![The whiteboard](guide/whiteboard.jpg)

## Make it yours

Open **Settings** at the bottom of the page:

- **Show chats from** picks the folders whose chats come to the office. It starts with all
  of them. A folder includes everything below it and its git worktrees. Missing one? Type
  it under **Another folder**.
- **Topics** decide who sits together. A chat goes to the first topic that has a word from
  its title, or its folder. A good start is one topic for each of your projects, each
  with its folder, moved to the top with **Up**.
- **Agent names** gives the people at a topic names that you choose.
- **Mac reminder** tells you when a question has waited unopened for 10 minutes, even
  with the page closed. Choose another time, or Never.
- **Golden hair and an aura** mark the agents on Fable, or with max or ultra effort. Add
  extra high effort, or turn it off.
- **Sounds** turns off the bell, the gong and Pico.

In a person's window, **Customize** changes their name, hair, clothes and hat.
**Dismiss** sends them home until you bring them back, and leaves the chat as it is.

![Settings](guide/settings.jpg)

## Commands

| Command | What it does |
|---|---|
| `~/agent-office/office on` | Opens the office, now and each time you log in |
| `~/agent-office/office off` | Closes it, and stops starting it at login |
| `~/agent-office/office status` | Says whether it runs |
| `~/agent-office/office update` | Gets the newest version. Your settings and names stay |
| `~/agent-office/office app` | Builds the Mac app and opens it |
| `~/agent-office/office demo` | Opens an office with invented chats |

## Remove it

```bash
~/agent-office/office off
```

```bash
rm -rf ~/agent-office ~/.claude/agent-office
```

If you built the Mac app, quit it and move it to the Trash. If you made the whiteboard task, delete it in the Claude app. Your chats are not touched.

## When something is wrong

You can also ask Claude: "My agent office in ~/agent-office does not work. Find out why."

| What you see | What to do |
|---|---|
| GitHub says `Repository not found` or asks for a password | You are not signed in to GitHub in Terminal, or your account was not invited to this repository. Run `gh auth login`, or ask Claude to sign you in. |
| `Something else already answers` | Choose another port: `PORT=5200 ~/agent-office/office on`. It is remembered. |
| The office is empty, or someone is missing | Choose **Last 7 days**, and check **Show chats from** in Settings. See [Your first visit](#your-first-visit) for the chats that never show up. |
| "Codex sessions could not be read" | Codex changed how it saves chats. Your Claude chats still work. Run `office update`, and [open an issue](https://github.com/ryan-kug/agent-office/issues) if it stays. |
| The room is black or missing | The 3D view needs WebGL 2. Use a current Chrome, Safari or Firefox. The list on the right and **Simple view** work without it. |
| No Mac reminders | In System Settings, Notifications, allow **Agent Office** if you use the Mac app, and **Script Editor** if you do not. macOS shows the reminders under that name. |
| `office update` stops with an error | You changed a file of the office. Ask Claude to keep your change and update. |
| Something else | Read the log: `tail -50 ~/Library/Logs/agent-office.log` |

## Report a problem or change something

[Open an issue](https://github.com/ryan-kug/agent-office/issues) and say what you saw. Add
a screenshot only of the demo office, because your own can show private details.

Changes are welcome as pull requests. [AGENTS.md](AGENTS.md) says how the office is built
and how to try a change. What is on `main` is the current version.
