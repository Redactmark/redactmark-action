import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { listed, onOff, since } from '../settings.mjs';

const folder = () => mkdtempSync(join(tmpdir(), 'action-'));
const run = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
const gitIn = (cwd) => (...args) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
};

/** main: a, then b on main after the branch left. work: c, d. merge: what GitHub checks out for the pull request. */
function project() {
  const cwd = folder();
  run(cwd, 'init', '-q', '-b', 'main');
  run(cwd, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  const commit = (name) => {
    writeFileSync(join(cwd, name), name);
    run(cwd, 'add', '.');
    run(cwd, 'commit', '-qm', name);
    return run(cwd, 'rev-parse', 'HEAD');
  };
  const c = { a: commit('a') };
  run(cwd, 'checkout', '-qb', 'work');
  c.c = commit('c');
  c.d = commit('d');
  run(cwd, 'checkout', '-q', 'main');
  c.b = commit('b');
  run(cwd, 'checkout', '-q', '--detach');
  run(cwd, 'merge', '-q', '--no-ff', '-m', 'merge', 'work');
  c.merge = run(cwd, 'rev-parse', 'HEAD');
  run(cwd, 'branch', 'pull');
  return { cwd, c };
}
const clone = (from, branch, depth) => {
  const cwd = folder();
  execFileSync('git', ['clone', '-q', ...(depth ? [`--depth=${depth}`] : []), '-b', branch, pathToFileURL(from).href, cwd], { stdio: 'pipe' });
  return cwd;
};
const pull = (base) => ({ pull_request: { base: { sha: base } } });

test('paths are one on each line', () => {
  assert.deepEqual(listed(''), ['.']);
  assert.deepEqual(listed('src\r\n  my notes \n\n'), ['src', 'my notes']);
  assert.throws(() => listed('src\n-'), /pipe/);
});

test('true and false only', () => {
  assert.equal(onOff('changed-only', 'True'), true);
  assert.equal(onOff('changed-only', ''), false);
  assert.throws(() => onOff('changed-only', 'yes'), /changed-only must be true or false, not "yes"/);
});

test('a pull request is compared with the branch it goes into, at any depth', () => {
  const { cwd, c } = project();
  for (const depth of [1, 2, 0]) {
    const got = since({ name: 'pull_request', event: pull(c.b), sha: c.merge, git: gitIn(clone(cwd, 'pull', depth)) });
    assert.deepEqual(got, { commit: c.b }, `depth ${depth}`);
  }
});

test('a checkout of the pull request’s own branch is compared with the base, not with its last commit', () => {
  const { cwd, c } = project();
  for (const depth of [1, 0]) {
    const got = since({ name: 'pull_request', event: pull(c.b), sha: c.merge, git: gitIn(clone(cwd, 'work', depth)) });
    assert.deepEqual(got, { commit: c.b }, `depth ${depth}`);
  }
});

test('says what to do when the history cannot be reached', () => {
  const { cwd, c } = project();
  const copy = clone(cwd, 'pull', 1);
  run(copy, 'remote', 'set-url', 'origin', join(copy, 'gone'));
  assert.match(since({ name: 'pull_request', event: pull(c.b), sha: c.merge, git: gitIn(copy) }).stop, /fetch-depth: 0/);
  assert.match(since({ name: 'pull_request', event: {}, sha: c.merge, git: gitIn(folder()) }).stop, /actions\/checkout/);
});

test('pull_request_target checks out the wrong side, and says so', () => {
  const { cwd, c } = project();
  assert.match(since({ name: 'pull_request_target', event: pull(c.b), sha: c.b, git: gitIn(clone(cwd, 'main')) }).stop, /pull_request event/);
});

test('a push is compared with what was there before it', () => {
  const { cwd, c } = project();
  const git = gitIn(clone(cwd, 'work', 1));
  assert.deepEqual(since({ name: 'push', event: { before: c.a }, sha: c.d, git }), { commit: c.a });
  assert.match(since({ name: 'push', event: { before: '0'.repeat(40) }, sha: c.d, git }).note, /everything/);
  assert.match(since({ name: 'push', event: { before: 'f'.repeat(40) }, sha: c.d, git }).note, /everything/);
});

test('a merge queue has its own base, and other runs check everything', () => {
  const { cwd, c } = project();
  const git = gitIn(clone(cwd, 'pull', 1));
  assert.deepEqual(since({ name: 'merge_group', event: { merge_group: { base_sha: c.b } }, sha: c.merge, git }), { commit: c.b });
  assert.match(since({ name: 'schedule', event: {}, sha: c.merge, git }).note, /everything/);
});

test('an event with something odd in place of a commit never reaches git', () => {
  const { cwd, c } = project();
  const git = gitIn(clone(cwd, 'work', 1));
  assert.match(since({ name: 'pull_request', event: pull('--upload-pack=x'), sha: c.merge, git }).stop, /fetch-depth/);
});
