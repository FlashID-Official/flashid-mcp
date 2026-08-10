#!/usr/bin/env node
// Contract drift guard: every operation in contract/openapi.json must be either
// covered by an MCP tool or explicitly excluded in contract/coverage-map.json.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const openapi = JSON.parse(readFileSync(join(root, 'contract/openapi.json'), 'utf8'));
const map = JSON.parse(readFileSync(join(root, 'contract/coverage-map.json'), 'utf8'));

const contractOps = new Set();
for (const methods of Object.values(openapi.paths)) {
  for (const op of Object.values(methods)) {
    if (op && typeof op === 'object' && op.operationId) contractOps.add(op.operationId);
  }
}

const mappedOps = new Set(Object.values(map.tools).flat());
const excludedOps = new Set(Object.keys(map.excluded));

const problems = [];
for (const op of contractOps) {
  if (!mappedOps.has(op) && !excludedOps.has(op)) {
    problems.push(`UNCOVERED: ${op} — add a tool mapping or an exclusion with a reason`);
  }
}
for (const op of [...mappedOps, ...excludedOps]) {
  if (!contractOps.has(op)) {
    problems.push(`STALE: ${op} is mapped/excluded but no longer exists in the contract`);
  }
}
for (const op of excludedOps) {
  if (mappedOps.has(op)) problems.push(`CONFLICT: ${op} is both mapped and excluded`);
}

if (problems.length > 0) {
  console.error('Contract coverage check FAILED:');
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(
  `Contract coverage OK: ${contractOps.size} operations → ` +
    `${Object.keys(map.tools).length} tools (${mappedOps.size} mapped, ${excludedOps.size} excluded).`,
);
