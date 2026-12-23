#!/usr/bin/env node
/**
 * Puts tickets on the whiteboard.
 *
 *   ./office save-tickets ISSUES.json
 *
 * The file holds Linear issues as { "issues": [{ identifier, title, status,
 * statusType, priority, url, parentIssue: { identifier, title } or null }] }.
 * They replace the tickets saved before. Completed ones do not show on the
 * board, but their parents still tell who is working together.
 */
import { readFileSync } from 'node:fs';

import { saveTickets } from './tickets.mjs';

const { issues } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
console.log(`Saved ${saveTickets(issues)} tickets.`);
