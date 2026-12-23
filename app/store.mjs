import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

/** A JSON file of the office's own, outside the repository. */
export function storeFor(name) {
  const file = path.join(homedir(), '.claude/agent-office', `${name}.json`);
  return {
    read: () =>
      existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {},
    write(value) {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(`${file}.new`, JSON.stringify(value, null, 2));
      renameSync(`${file}.new`, file);
    },
  };
}
