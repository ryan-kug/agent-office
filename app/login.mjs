#!/usr/bin/env node
/**
 * Starts the office when you log in to this Mac, and keeps it running.
 *
 *   ./office on | off | status
 *
 * Set PORT together with "on" to use another port than 5199. It is remembered.
 */
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir, userInfo } from 'node:os';
import path from 'node:path';

const label = 'io.github.ryankugler.agent-office';
const repository = path.resolve(import.meta.dirname, '..');
// This finds Node again at each start, so that updates of Node do no harm.
const office = path.join(repository, 'office');
const plist = path.join(homedir(), 'Library/LaunchAgents', `${label}.plist`);
const log = path.join(homedir(), 'Library/Logs/agent-office.log');
const domain = `gui/${userInfo().uid}`;

const isOn = () => existsSync(plist);
const savedPort = () =>
  isOn() &&
  readFileSync(plist, 'utf8').match(/<key>PORT<\/key>\s*<string>(\d+)</)?.[1];
const port = Number(process.env.PORT || savedPort() || 5199);
const address = `http://localhost:${port}`;

const escapeXml = (text) =>
  text.replace(/[&<>]/g, (sign) => `&#${sign.codePointAt(0)};`);

const settings = () => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${label}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${escapeXml(office)}</string>
    <string>run</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PORT</key>
    <string>${port}</string>
    <key>AGENT_OFFICE_LOGIN</key>
    <string>1</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${escapeXml(log)}</string>
  <key>StandardErrorPath</key>
  <string>${escapeXml(log)}</string>
</dict>
</plist>
`;

/** What launchctl prints, or null when it refuses. */
function launchctl(...options) {
  try {
    return execFileSync('launchctl', options, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    return null;
  }
}

const describe = () => launchctl('print', `${domain}/${label}`);

const pause = (time) => new Promise((resolve) => setTimeout(resolve, time));

const answers = () =>
  fetch(address, { signal: AbortSignal.timeout(1000) }).then(
    () => true,
    () => false
  );

async function waitUntil(isTrue) {
  for (let tries = 0; tries < 40; tries += 1) {
    if (await isTrue()) return true;
    await pause(250);
  }
  return false;
}

/** launchctl returns before the old office is gone. */
const stop = () => {
  launchctl('bootout', `${domain}/${label}`);
  return waitUntil(() => describe() === null);
};

function fail(text) {
  console.error(text);
  process.exit(1);
}

async function turnOn() {
  // In a worktree .git is a file. The login item would break when it is removed.
  const git = path.join(repository, '.git');
  if (existsSync(git) && statSync(git).isFile())
    fail(
      'This is a git worktree, which may be deleted later. Run this from your main agent-office folder.'
    );
  await stop();
  if (await answers())
    fail(
      `Something else already answers at ${address}. Stop the office you started by hand, or choose another port: PORT=5200 ${office} on`
    );
  mkdirSync(path.dirname(plist), { recursive: true });
  mkdirSync(path.dirname(log), { recursive: true });
  writeFileSync(plist, settings());
  if (launchctl('bootstrap', domain, plist) === null)
    fail(`macOS did not accept the login item ${plist}.`);
  if (!(await waitUntil(answers))) fail(`The office did not start. See ${log}`);
  console.log(
    `The office is open at ${address} and will start when you log in.`
  );
}

/** Starts the new version at once, after "./office update". */
async function restart() {
  if (isOn()) await turnOn();
}

/** Shows the office in the browser. */
async function show() {
  await turnOn();
  execFileSync('open', [address]);
}

async function turnOff() {
  await stop();
  rmSync(plist, { force: true });
  console.log(
    'The office is closed and no longer starts when you log in. Your settings are kept.'
  );
}

function showStatus() {
  if (!isOn()) {
    console.log('Start at login is off.');
    return;
  }
  const isRunning = /state = running/.test(describe() ?? '');
  console.log(
    `Start at login is on, and the office is ${isRunning ? `running at ${address}` : 'not running'}. Log: ${log}`
  );
}

// The Mac app uses "start", because it shows the office itself.
const commands = {
  on: show,
  start: turnOn,
  off: turnOff,
  status: showStatus,
  restart,
};
const command = commands[process.argv[2]];
if (process.platform !== 'darwin') fail('Start at login only works on a Mac.');
if (!command) fail('Say on, off or status.');
await command();
