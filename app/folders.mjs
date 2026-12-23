import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const home = homedir();
// Claude and Codex give a chat without a project a new folder in one of these.
const withoutProject = [
  path.join(home, 'Library/Application Support/Claude/scratch-workspaces'),
  path.join(home, 'Documents/Codex'),
];

/** Case does not matter in the file names of a Mac. */
const isInside = (folder, parent) =>
  `${folder}/`.toLowerCase().startsWith(`${parent}/`.toLowerCase());

const projects = new Map();

function findProject(folder) {
  const shared = withoutProject.find((parent) => isInside(folder, parent));
  if (shared) return shared;
  const [, main] = folder.match(/^(.+)\/\.claude\/worktrees\/[^/]+/) ?? [];
  if (main) return main;
  try {
    // In a worktree .git is a file that says where the main folder is.
    const link = readFileSync(path.join(folder, '.git'), 'utf8');
    return link.match(/^gitdir: (.+)\/\.git\/worktrees\//)?.[1] ?? folder;
  } catch {
    return folder;
  }
}

/** The folder a chat belongs to. Work in a git worktree counts for its project. */
export function projectOf(folder) {
  if (!projects.has(folder)) projects.set(folder, findProject(folder));
  return projects.get(folder);
}

/** Whether someone works in the folder or below it. */
export const worksIn = ({ cwd }, folder) =>
  isInside(cwd, folder) || isInside(projectOf(cwd), folder);

/** The people from the chosen folders, or everyone when none are chosen. */
export function splitByFolder(employees, folders) {
  const { here = [], elsewhere = [] } = Object.groupBy(employees, (employee) =>
    folders.length === 0 || folders.some((folder) => worksIn(employee, folder))
      ? 'here'
      : 'elsewhere'
  );
  return { here, elsewhere };
}

/** Counts chats by project as [{ path, chats }], the busiest first. */
export function countProjects(folders) {
  const groups = Map.groupBy(folders, projectOf);
  return [...groups]
    .map(([project, chats]) => ({ path: project, chats: chats.length }))
    .toSorted((a, b) => b.chats - a.chats || a.path.localeCompare(b.path));
}

/** An absolute path without a slash at the end, or null when it is not one. */
export function cleanFolder(text) {
  if (typeof text !== 'string' || text.length > 1000) return null;
  const full = text.trim().replace(/^~(?=\/|$)/, home);
  const clean = path.normalize(full).replace(/\/+$/, '');
  return path.isAbsolute(clean) ? clean : null;
}
