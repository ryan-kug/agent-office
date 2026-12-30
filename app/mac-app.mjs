#!/usr/bin/env node
/**
 * Builds the Mac app on this Mac, puts it in ~/Applications and opens it.
 *
 *   ./office app
 *
 * With "refresh" it only builds again when the app is there and its code has
 * changed. PORT is for an office on another port than 5199.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';

const folder = import.meta.dirname;
const code = path.join(folder, 'mac/main.swift');
const icon = path.join(folder, 'mac/icon.png');
const name = 'Agent Office';
const app = path.join(homedir(), 'Applications', `${name}.app`);
const identifier = 'io.github.ryankugler.agent-office.app';
// What the app runs when the office is closed and someone wants it open.
const startCommand = [path.join(folder, '../office'), 'start'];

const run = (command, ...options) =>
  execFileSync(command, options, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

function fail(text) {
  console.error(text);
  process.exit(1);
}

const escapeXml = (text) =>
  text.replace(/[&<>]/g, (sign) => `&#${sign.codePointAt(0)};`);

const describe = ({
  address,
  version,
}) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>${name}</string>
  <key>CFBundleIdentifier</key>
  <string>${identifier}</string>
  <key>CFBundleExecutable</key>
  <string>AgentOffice</string>
  <key>CFBundleIconFile</key>
  <string>icon</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsLocalNetworking</key>
    <true/>
  </dict>
  <key>OfficeAddress</key>
  <string>${escapeXml(address)}</string>
  <key>OfficeStartCommand</key>
  <array>
${startCommand.map((part) => `    <string>${escapeXml(part)}</string>`).join('\n')}
  </array>
  <key>OfficeCode</key>
  <string>${version}</string>
</dict>
</plist>
`;

const readInfo = (key) => {
  try {
    return readFileSync(path.join(app, 'Contents/Info.plist'), 'utf8').match(
      new RegExp(`<key>${key}</key>\\s*<string>([^<]*)<`)
    )?.[1];
  } catch {
    return undefined;
  }
};

/** An icon file with every size that macOS asks for. */
function buildIcon(work, target) {
  const set = path.join(work, 'icon.iconset');
  mkdirSync(set);
  for (const size of [16, 32, 128, 256, 512])
    for (const scale of [1, 2]) {
      const pixels = String(size * scale);
      const file = `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`;
      run('sips', '-z', pixels, pixels, icon, '--out', path.join(set, file));
    }
  run('iconutil', '-c', 'icns', set, '-o', target);
}

function build({ address, version }) {
  const work = mkdtempSync(path.join(tmpdir(), 'agent-office-app-'));
  try {
    const draft = path.join(work, `${name}.app`);
    const contents = path.join(draft, 'Contents');
    mkdirSync(path.join(contents, 'MacOS'), { recursive: true });
    mkdirSync(path.join(contents, 'Resources'));
    writeFileSync(
      path.join(contents, 'Info.plist'),
      describe({ address, version })
    );
    buildIcon(work, path.join(contents, 'Resources/icon.icns'));
    run(
      'swiftc',
      '-O',
      '-swift-version',
      '5',
      code,
      '-o',
      path.join(contents, 'MacOS/AgentOffice')
    );
    // A signature without a name is enough for an app that stays on this Mac.
    run('codesign', '--force', '--sign', '-', draft);
    mkdirSync(path.dirname(app), { recursive: true });
    rmSync(app, { recursive: true, force: true });
    cpSync(draft, app, { recursive: true, verbatimSymlinks: true });
  } catch (error) {
    fail(`The app could not be built.\n${error.stderr || error.message}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const isRunning = () => {
  try {
    return run('pgrep', '-f', path.join(app, 'Contents/MacOS')) !== '';
  } catch {
    return false;
  }
};

/** Asks the app to quit, because macOS keeps showing the old one otherwise. */
async function quit() {
  if (!isRunning()) return;
  run('pkill', '-f', path.join(app, 'Contents/MacOS'));
  for (let tries = 0; tries < 20 && isRunning(); tries += 1)
    await new Promise((resolve) => setTimeout(resolve, 150));
}

if (process.platform !== 'darwin') fail('The app is only for a Mac.');
const isRefresh = process.argv[2] === 'refresh';
const address = process.env.PORT
  ? `http://localhost:${Number(process.env.PORT)}`
  : (readInfo('OfficeAddress') ?? 'http://localhost:5199');
const version = createHash('sha256')
  .update(readFileSync(code))
  .update(readFileSync(icon))
  .update(readFileSync(import.meta.filename))
  .digest('hex')
  .slice(0, 12);
const isOurs = readInfo('CFBundleIdentifier') === identifier;
if (isRefresh && (!isOurs || readInfo('OfficeCode') === version))
  process.exit();
// Safari saves a web page as an app under the same name.
if (existsSync(app) && !isOurs)
  fail(
    `There is already another app at ${app}. Move it to the Trash or rename it, then run this again.`
  );
try {
  // Unlike swiftc, this does not open an installer when the tools are missing.
  run('xcode-select', '-p');
} catch {
  fail(
    'The app needs the command line tools of Apple, which are free. Install them with: xcode-select --install. Then run this again.'
  );
}
console.log('Building the app. This takes a moment.');
const wasRunning = isRunning();
await quit();
build({ address, version });
if (!isRefresh || wasRunning) run('open', app);
console.log(`${name} is in ${path.dirname(app)}.`);
