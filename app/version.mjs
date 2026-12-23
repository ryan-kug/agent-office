import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';

const folder = import.meta.dirname;
const server = path.join(folder, 'server.mjs');

/**
 * A fingerprint of the office's own code. Null while Git replaces the files.
 */
export function codeVersion() {
  const hash = createHash('sha256');
  try {
    readFileSync(server);
    for (const file of globSync('{*.mjs,public/*}', { cwd: folder }).toSorted())
      hash.update(file).update(readFileSync(path.join(folder, file)));
  } catch {
    return null;
  }
  return hash.digest('hex').slice(0, 12);
}

/** Whether the code on disk can start, so that a bad edit is never picked up. */
const canStart = () =>
  new Promise((resolve) => {
    execFile(process.execPath, [server, '--check'], (error) => {
      if (error) console.error('The new version does not start:', error);
      resolve(!error);
    });
  });

/** Calls onChange once when other code has been on disk for two looks in a row. */
export function watchForUpdate(version, { every, onChange }) {
  let previous = version;
  let refused = null;
  const timer = setInterval(async () => {
    const next = codeVersion();
    const isSettled = next === previous;
    previous = next;
    if (!next || !isSettled || next === version || next === refused) return;
    if (await canStart()) {
      clearInterval(timer);
      onChange();
    } else refused = next;
  }, every);
}
