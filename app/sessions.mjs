import {
  closeSync,
  fstatSync,
  globSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
} from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { countProjects } from './folders.mjs';
import { summarize } from './summary.mjs';

const home = homedir();
const desktopSessions = path.join(
  home,
  'Library/Application Support/Claude/claude-code-sessions'
);
const claudeHome = path.join(home, '.claude');

/** Codex puts a number in the name that goes up when its format changes. */
const codexDatabase = () =>
  globSync(path.join(home, '.codex/state_*.sqlite'))
    .toSorted((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .at(-1);

const minute = 60_000;
const tailBytes = 1024 * 1024;
// Most of a transcript is output from tools, so this holds only a few turns.
const conversationTailBytes = 8 * 1024 * 1024;
const chatLength = 80;
const summaryCount = 3;
// A Codex turn with no end marker and no writes for this long was cut off.
const codexStaleAfter = 15 * minute;
const helperStaleAfter = 10 * minute;

/** Caches a parsed file until its modification time or size changes. */
function cachedByFile(parse) {
  const cache = new Map();
  return (file) => {
    let stat;
    try {
      stat = statSync(file);
    } catch {
      cache.delete(file);
      return null;
    }
    const key = `${stat.mtimeMs}:${stat.size}`;
    const hit = cache.get(file);
    if (hit?.key === key) return hit.value;
    let value;
    try {
      value = parse(file, stat);
    } catch {
      // The file is being rewritten: keep the last good value until next time.
      return hit?.value ?? null;
    }
    cache.set(file, { key, value });
    return value;
  };
}

function tailLines(file, limit = tailBytes) {
  const handle = openSync(file, 'r');
  try {
    const { size } = fstatSync(handle);
    const length = Math.min(size, limit);
    const buffer = Buffer.alloc(length);
    readSync(handle, buffer, 0, length, size - length);
    const lines = buffer.toString('utf8').split('\n');
    return length < size ? lines.slice(1) : lines;
  } finally {
    closeSync(handle);
  }
}

function parseLine(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

function shorten(text, limit = 220) {
  const plain = (text ?? '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*\|.*$/gm, '')
    .replace(/[*`#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= limit) return plain;
  return `${plain.slice(0, limit).replace(/\s+\S*$/, '')}…`;
}

const connectorNames = [
  [/linear|IssueActivity|SearchEntities/i, 'Linear'],
  [/slack/i, 'Slack'],
  [/browser|chrome/i, 'the browser'],
  [/figma/i, 'Figma'],
  [/artifact/i, 'an artifact'],
  [/visualize|chart/i, 'a chart'],
];

/** Tools that track work rather than do it. */
const isBookkeeping = (name) =>
  name.includes('update_plan') || name === 'ToolSearch';

/** Says what a tool call does without repeating raw commands or their data. */
function describeTool(name, input) {
  const file = input?.file_path ? path.basename(input.file_path) : 'a file';
  switch (name) {
    case 'Bash':
      return shorten(input?.description, 90);
    case 'Read':
      return `Reading ${file}`;
    case 'Edit':
    case 'Write':
      return `Writing ${file}`;
    case 'Agent':
      return `Briefing a helper: ${shorten(input?.description, 70)}`;
    case 'Skill':
      return `Following the ${input?.skill ?? ''} playbook`;
    case 'WebSearch':
    case 'WebFetch':
      return 'Researching on the web';
    case 'AskUserQuestion':
      return 'Waiting for your answer';
    default: {
      const match = connectorNames.find(([pattern]) => pattern.test(name));
      return match ? `Working in ${match[1]}` : 'Working';
    }
  }
}

const readDesktopRecord = cachedByFile((file) => {
  const record = JSON.parse(readFileSync(file, 'utf8'));
  // These records also hold connector settings, so copy only named fields.
  return {
    id: record.sessionId,
    transcriptId: record.cliSessionId,
    title: record.title,
    cwd: record.cwd,
    model: record.model,
    effort: record.effort ?? '',
    createdAt: record.createdAt,
    lastActivityAt: record.lastActivityAt,
    // The app updates the first when the chat comes on screen, and the second
    // when a turn starts or ends.
    openedAt: record.lastFocusedAt ?? 0,
    turnEndedAt: record.lastTurnEdgeAt ?? 0,
    archived: record.isArchived === true,
    startedBy: record.spawnedFrom?.sessionId ?? null,
    scheduledJob: record.scheduledTaskId ?? null,
    recap:
      record.turnWrapUp?.description ??
      record.answerBox?.recap ??
      record.postTurnSummary?.status_detail ??
      '',
    ask:
      record.answerBox?.ask ??
      record.turnWrapUp?.needsUser ??
      record.postTurnSummary?.needs_action ??
      '',
    waitsForUser:
      Boolean(record.standingAsk) ||
      record.answerBox?.blocked === true ||
      record.postTurnSummary?.status_category === 'blocked',
  };
});

const readLiveProcess = cachedByFile((file) => {
  const live = JSON.parse(readFileSync(file, 'utf8'));
  return {
    pid: live.pid,
    transcriptId: live.sessionId,
    status: live.status,
    waitingFor: live.waitingFor,
  };
});

const readHelper = cachedByFile((file) => {
  const helper = JSON.parse(readFileSync(file, 'utf8'));
  return {
    task: shorten(helper.description, 90),
    finished: helper.finished === true,
  };
});

/** The tool calls in a message that are worth showing. */
const callsIn = (content) =>
  Array.isArray(content)
    ? content.filter(
        ({ type, name }) => type === 'tool_use' && !isBookkeeping(name)
      )
    : [];

const readClaudeActivity = cachedByFile((file) => {
  // Null means no call was found yet. Empty means the call has no description.
  let doing = null;
  let saying = '';
  for (const line of tailLines(file).toReversed()) {
    if (doing !== null && saying) break;
    if (line.startsWith('{"type":"call-started"')) {
      const call = doing === null && parseLine(line);
      if (call && !isBookkeeping(call.name))
        doing = describeTool(call.name, call.input);
    } else if (line.includes('"type":"assistant"')) {
      const content = parseLine(line)?.message?.content;
      if (!Array.isArray(content)) continue;
      const text = content.find((block) => block.type === 'text')?.text;
      if (!saying && text) saying = shorten(text);
      const call = callsIn(content).at(-1);
      if (doing === null && call) doing = describeTool(call.name, call.input);
    }
  }
  return { doing: doing ?? '', saying };
});

const readCodexActivity = cachedByFile((file) => {
  let status = 'unknown';
  let saying = '';
  for (const line of tailLines(file).toReversed()) {
    if (status !== 'unknown' && saying) break;
    const isMessage =
      !saying &&
      line.includes('"type":"message"') &&
      line.includes('"role":"assistant"');
    const isEdge =
      status === 'unknown' &&
      /"type":"(task_started|task_complete|turn_aborted)"/.test(line);
    if (!isMessage && !isEdge) continue;
    const payload = parseLine(line)?.payload;
    if (payload?.type === 'task_started') status = 'working';
    if (payload?.type === 'task_complete' || payload?.type === 'turn_aborted')
      status = 'done';
    if (payload?.type === 'message') {
      saying = shorten(
        payload.content?.find((block) => block.type === 'output_text')?.text
      );
    }
  }
  return { status, saying };
});

const textBlocks = (content) =>
  Array.isArray(content)
    ? content.map((block) => block.text ?? '').join('\n')
    : (content ?? '');

/** Keeps line breaks, unlike shorten, because these are whole messages. */
function messageText(text) {
  const plain = text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*|`/g, '')
    .trim();
  return plain.length > 1500 ? `${plain.slice(0, 1500)}…` : plain;
}

const claudeStep = (id, { name, input }, at) => ({
  who: 'step',
  id,
  text: describeTool(name, input) || 'Running a command',
  at,
});

/**
 * An entry has isFinal when the agent ended its turn with that message. Newer
 * versions of Claude Code save a tool call twice, with the same id.
 */
function claudeEntries(line) {
  if (line.startsWith('{"type":"call-started"')) {
    const call = parseLine(line);
    return call && !isBookkeeping(call.name)
      ? [claudeStep(call.toolUseId, call, call.timestamp)]
      : [];
  }
  const isAgent = line.includes('"type":"assistant"');
  if (!isAgent && !line.includes('"origin":{"kind":"human"')) return [];
  const row = parseLine(line);
  if (row?.type !== 'assistant' && row?.type !== 'user') return [];
  const content = row.message?.content;
  const message = {
    who: row.type === 'assistant' ? 'agent' : 'you',
    text: textBlocks(content),
    at: row.timestamp,
    isFinal: row.message?.stop_reason === 'end_turn',
  };
  const steps = row.type === 'assistant' ? callsIn(content) : [];
  return [
    message,
    ...steps.map((call) => claudeStep(call.id, call, row.timestamp)),
  ];
}

function codexEntries(line) {
  if (!line.includes('"type":"response_item"')) return [];
  const row = parseLine(line);
  const { type, role, phase, content } = row?.payload ?? {};
  if (type === 'function_call' || type === 'custom_tool_call')
    return [{ who: 'step', text: 'Running a command', at: row.timestamp }];
  if (type !== 'message' || !['user', 'assistant'].includes(role)) return [];
  const text = textBlocks(content);
  // Codex adds its own setup text as user messages.
  if (role === 'user' && /^\s*(<|# AGENTS)/.test(text)) return [];
  return [
    {
      who: role === 'user' ? 'you' : 'agent',
      text,
      at: row.timestamp,
      isFinal: phase === 'final_answer',
    },
  ];
}

const readEntries = cachedByFile((file) => {
  const toEntries = file.includes('/.codex/') ? codexEntries : claudeEntries;
  const calls = new Set();
  return tailLines(file, conversationTailBytes)
    .flatMap(toEntries)
    .filter(({ id, text }) => {
      const isRepeated = id !== undefined && calls.has(id);
      calls.add(id);
      return text.trim() !== '' && !isRepeated;
    });
});

/** The last message of each finished turn, and of the turn that still runs. */
function summariesOf(entries) {
  const messages = entries.filter(({ who }) => who === 'agent');
  return messages
    .filter(({ isFinal }, index) => isFinal || index === messages.length - 1)
    .slice(-summaryCount)
    .toReversed()
    .map(({ text, at }) => ({ text: summarize(text), at }))
    .filter(({ text }) => text);
}

/** Repeats of one step become a single entry that counts them. */
function chatOf(entries) {
  const chat = [];
  for (const { who, text, at } of entries) {
    const last = chat.at(-1);
    if (who === 'step' && last?.who === 'step' && last.text === text)
      last.times = (last.times ?? 1) + 1;
    else
      chat.push({ who, text: who === 'step' ? text : messageText(text), at });
  }
  return chat.slice(-chatLength);
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

function liveProcesses() {
  const live = new Map();
  for (const file of globSync(path.join(claudeHome, 'sessions/*.json'))) {
    const entry = readLiveProcess(file);
    if (entry && isAlive(entry.pid)) live.set(entry.transcriptId, entry);
  }
  return live;
}

function claudeHelpers(transcript) {
  return globSync(
    path.join(transcript.replace(/\.jsonl$/, ''), 'subagents/*.meta.json')
  ).flatMap((file) => {
    const helper = readHelper(file);
    if (!helper) return [];
    let touchedAt = 0;
    try {
      touchedAt = statSync(file.replace(/\.meta\.json$/, '.jsonl')).mtimeMs;
    } catch {
      // The helper has not written anything yet.
    }
    return [
      {
        task: helper.task,
        active: !helper.finished && Date.now() - touchedAt < helperStaleAfter,
      },
    ];
  });
}

function claudeEmployees(since) {
  const live = liveProcesses();
  return globSync(path.join(desktopSessions, '*/*/local_*.json')).flatMap(
    (file) => {
      const record = readDesktopRecord(file);
      if (!record?.title || !record.cwd || record.archived) return [];
      const activity = live.get(record.transcriptId);
      const busy = activity?.status === 'busy';
      if (record.lastActivityAt < since && !busy) return [];

      const transcript = path.join(
        claudeHome,
        'projects',
        record.cwd.replace(/[^a-zA-Z0-9]/g, '-'),
        `${record.transcriptId}.jsonl`
      );
      const { doing = '', saying = '' } =
        (busy && readClaudeActivity(transcript)) || {};
      const blockedNow = activity?.status === 'waiting';
      let status = 'done';
      if (blockedNow) status = 'needs-you';
      else if (busy) status = 'working';
      else if (record.waitsForUser && record.ask) status = 'needs-you';

      return [
        {
          id: record.id,
          kind: 'Claude',
          title: record.title,
          status,
          isUnread: status === 'done' && record.openedAt < record.turnEndedAt,
          openedAt: record.openedAt,
          turnEndedAt: record.turnEndedAt,
          doing,
          saying,
          recap: busy ? '' : shorten(record.recap, 320),
          mentions: record.recap,
          ask: busy
            ? ''
            : shorten(record.ask, 320) ||
              (blockedNow ? 'Waiting for your approval or answer.' : ''),
          createdAt: record.createdAt,
          lastActivityAt: busy
            ? Date.now() - (Date.now() % minute)
            : record.lastActivityAt,
          startedBy: record.startedBy,
          job: record.scheduledJob ? `claude:${record.scheduledJob}` : null,
          model: record.model,
          effort: record.effort,
          cwd: record.cwd,
          folder: path.basename(record.cwd),
          helpers: claudeHelpers(transcript),
          transcript,
          link: `claude://claude.ai/epitaxy/${record.id}`,
        },
      ];
    }
  );
}

function codexEmployees(since) {
  const file = codexDatabase();
  if (!file) return [];
  const database = new DatabaseSync(file, { readOnly: true });
  /** @type {any[]} */
  let threads;
  try {
    // Older versions of Codex do not save the effort.
    const hasEffort = database
      .prepare('SELECT name FROM pragma_table_info(?)')
      .all('threads')
      .some(({ name }) => name === 'reasoning_effort');
    threads = database
      .prepare(
        `SELECT id, rollout_path, title, name, preview, cwd, model, ${hasEffort ? 'reasoning_effort' : "''"} AS effort, source, thread_source, agent_nickname, agent_path,
                created_at * 1000 AS createdAt, updated_at * 1000 AS updatedAt
         FROM threads WHERE archived = 0 AND updated_at >= ?`
      )
      .all(Math.floor(since / 1000));
  } finally {
    database.close();
  }

  const activityOf = (thread) => {
    const activity = readCodexActivity(thread.rollout_path) ?? {
      status: 'done',
      saying: '',
    };
    const fresh = Date.now() - thread.updatedAt < codexStaleAfter;
    return {
      saying: activity.saying,
      working: fresh && activity.status !== 'done',
    };
  };

  const helpers = new Map();
  for (const thread of threads.filter(
    (candidate) => candidate.thread_source === 'subagent'
  )) {
    const parent = parseLine(thread.source)?.subagent?.thread_spawn
      ?.parent_thread_id;
    const task = `${thread.agent_nickname ?? 'Helper'}, ${path.basename(thread.agent_path ?? 'task')}`;
    helpers.set(parent, [
      ...(helpers.get(parent) ?? []),
      { task, active: activityOf(thread).working },
    ]);
  }

  return threads
    .filter((thread) => thread.thread_source !== 'subagent')
    .map((thread) => {
      const { working, saying } = activityOf(thread);
      const title =
        shorten(thread.name || thread.title || thread.preview, 90) ||
        'Untitled Codex task';
      return {
        id: `codex_${thread.id}`,
        kind: 'Codex',
        title,
        status: working ? 'working' : 'done',
        // Codex does not save which threads were read.
        isUnread: false,
        doing: '',
        saying: working ? saying : '',
        recap: working ? '' : saying,
        // This would be a whole message, which names other tickets too.
        mentions: '',
        ask: '',
        createdAt: thread.createdAt,
        lastActivityAt: thread.updatedAt,
        startedBy: null,
        job: thread.thread_source === 'automation' ? `codex:${title}` : null,
        model: thread.model,
        effort: thread.effort ?? '',
        cwd: thread.cwd,
        folder: path.basename(thread.cwd),
        helpers: helpers.get(thread.id) ?? [],
        transcript: thread.rollout_path,
        link: `codex://threads/${thread.id}`,
      };
    });
}

/** Where each visible employee's conversation is stored. Paths stay on the server. */
const transcripts = new Map();

const isOpen = ({ status }) => status === 'needs-you' || status === 'working';

/**
 * Runs of one scheduled job are one employee working several shifts. A run that
 * still works or waits for an answer goes before a newer one that is done.
 */
function mergeShifts(employees) {
  const jobs = Map.groupBy(
    employees,
    (employee) => employee.job ?? employee.id
  );
  return [...jobs.entries()].map(([id, runs]) => {
    const [current] = runs.toSorted(
      (a, b) => isOpen(b) - isOpen(a) || b.createdAt - a.createdAt
    );
    const { job, transcript, ...employee } = current;
    transcripts.set(id, transcript);
    return { ...employee, id, scheduled: job !== null, shifts: runs.length };
  });
}

export function readEmployees({ days }) {
  const since = Date.now() - days * 24 * 60 * minute;
  const problems = [];
  const collect = (label, read) => {
    try {
      return read(since);
    } catch (error) {
      problems.push(`${label} sessions could not be read: ${error.message}`);
      return [];
    }
  };
  const employees = [
    ...collect('Claude', claudeEmployees),
    ...collect('Codex', codexEmployees),
  ];
  return { employees: mergeShifts(employees), problems };
}

const entriesOf = (id) =>
  transcripts.has(id) ? (readEntries(transcripts.get(id)) ?? []) : null;

/** Null when nobody has that id, and so is readChat. */
export function readSummaries(id) {
  const entries = entriesOf(id);
  return entries && summariesOf(entries);
}

export function readChat(id) {
  const entries = entriesOf(id);
  return entries && chatOf(entries);
}

/** The folders of all chats from the last 30 days, for the settings window. */
export function readFolders() {
  const since = Date.now() - 30 * 24 * 60 * minute;
  const folders = globSync(path.join(desktopSessions, '*/*/local_*.json'))
    .map(readDesktopRecord)
    .filter((record) => record?.cwd && record.lastActivityAt >= since)
    .map(({ cwd }) => cwd);
  const file = codexDatabase();
  if (file) {
    const database = new DatabaseSync(file, { readOnly: true });
    try {
      for (const { cwd } of database
        .prepare(
          `SELECT cwd FROM threads
           WHERE thread_source IS NOT 'subagent' AND updated_at >= ?`
        )
        .all(Math.floor(since / 1000)))
        if (cwd) folders.push(String(cwd));
    } catch (error) {
      console.error('Could not read the folders of Codex:', error.message);
    } finally {
      database.close();
    }
  }
  return countProjects(folders);
}
