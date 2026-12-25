import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { changedRules } from '../settings.mjs';

/** A project as GitHub checks it out for a pull request: a merge, whose first parent is the branch it goes into. */
function project(change) {
  const cwd = mkdtempSync(join(tmpdir(), 'rules-'));
  const git = (...a) => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd, encoding: 'utf8' });
    return r.status === 0 ? r.stdout.trim() : null;
  };
  const save = (f, t, m) => (writeFileSync(join(cwd, f), t), git('add', '.'), git('commit', '-qm', m));
  git('init', '-q', '-b', 'main');
  save('a.txt', 'a', 'first');
  git('checkout', '-q', '-b', 'pr');
  save(change, 'allow:\n  text: ["x"]\n', 'change');
  git('checkout', '-q', 'main');
  git('merge', '-q', '--no-ff', '-m', 'merge', 'pr');
  return { git, sha: git('rev-parse', 'HEAD') };
}
const event = { pull_request: {} };

test('a pull request that changes the rules is named', () => {
  assert.match(changedRules({ name: 'pull_request', event, ...project('redactmark.yml') }), /changes redactmark\.yml/);
  assert.equal(changedRules({ name: 'pull_request', event, ...project('b.txt') }), null);
});
test('other builds, and the branch it goes into, say nothing', () => {
  assert.equal(changedRules({ name: 'push', event: {}, ...project('redactmark.yml') }), null);
  assert.equal(changedRules({ name: 'pull_request_target', event, ...project('redactmark.yml') }), null);
});
test('not being able to tell is said', () => {
  assert.match(changedRules({ name: 'pull_request', event, sha: 'x', git: () => null }), /Could not tell/);
});
