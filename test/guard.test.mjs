import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const step = (name) => fileURLToPath(new URL(`../guard/${name}.mjs`, import.meta.url));
// Put together here, so that no complete number is in the repository.
const ssn = ['536', '22', '8145'].join('-');

/** Stands in for Claude, and keeps what reaches it. */
let claude;
const got = [];
before(async () => {
  claude = createServer((q, a) => {
    let text = '';
    q.on('data', (d) => (text += d)).on('end', () => {
      got.push(text);
      a.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'message', role: 'assistant', content: [{ type: 'text', text: 'Looks fine.' }] }));
    });
  });
  await new Promise((go) => claude.listen(0, '127.0.0.1', go));
});
after(() => claude.close());

const pairs = (file) => Object.fromEntries(readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));

/** Runs the step as GitHub does. `use` is what a later step would do. */
async function build(inputs, use = async () => {}) {
  const dir = mkdtempSync(join(tmpdir(), 'guard-'));
  const files = { GITHUB_ENV: join(dir, 'env'), GITHUB_STATE: join(dir, 'state'), GITHUB_STEP_SUMMARY: join(dir, 'summary') };
  for (const f of Object.values(files)) writeFileSync(f, '');
  const env = { ...process.env, ...files, RUNNER_TEMP: dir, GITHUB_EVENT_NAME: 'push', GITHUB_EVENT_PATH: '', ANTHROPIC_BASE_URL: `http://127.0.0.1:${claude.address().port}` };
  delete env.REDACTMARK_LICENSE_KEY;
  for (const [k, v] of Object.entries(inputs)) env[`INPUT_${k.toUpperCase()}`] = v;
  // Not spawnSync: the stand-in runs in this process and has to answer meanwhile.
  const run = (name, more) =>
    new Promise((done) => {
      const p = spawn(process.execPath, [step(name)], { cwd: dir, env: { ...env, ...more }, stdio: ['ignore', 'pipe', 'inherit'] });
      let log = '';
      p.stdout.on('data', (d) => (log += d));
      p.on('exit', (code) => done({ code, log }));
    });
  const first = await run('main');
  const set = pairs(files.GITHUB_ENV);
  await use(set.ANTHROPIC_BASE_URL);
  const state = Object.fromEntries(Object.entries(pairs(files.GITHUB_STATE)).map(([k, v]) => [`STATE_${k}`, v]));
  const last = await run('post', state);
  return { first, last, set };
}
const ask = (text) => (url) =>
  fetch(`${url}/v1/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': 'made-up', 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: 'claude', max_tokens: 10, messages: [{ role: 'user', content: text }] }),
  }).then((a) => a.text());

test('a clean request goes through, and the build passes', async () => {
  got.length = 0;
  const b = await build({}, ask('Review the change in src/app.ts'));
  assert.equal(b.first.code, 0, b.first.log);
  assert.equal(got.length, 1);
  assert.equal(b.last.code, 0, b.last.log);
});

test('a Social Security number never leaves, and the build fails without printing it', async () => {
  got.length = 0;
  const b = await build({}, ask(`The number is ${ssn}.`));
  assert.equal(got.length, 0);
  assert.notEqual(b.last.code, 0);
  assert.ok(!(b.first.log + b.last.log).includes(ssn));
});

test('report-only sends it, says so, and passes', async () => {
  got.length = 0;
  const b = await build({ 'report-only': 'true' }, ask(`The number is ${ssn}.`));
  assert.equal(got.length, 1);
  assert.equal(b.last.code, 0, b.last.log);
  assert.match(b.last.log, /Social Security/i);
});

test('hide without a key starts nothing, and later steps cannot reach Claude', async () => {
  got.length = 0;
  const b = await build({ hide: 'true' }, (url) => assert.rejects(ask('Hello')(url)));
  assert.equal(b.first.code, 2);
  assert.match(b.first.log, /needs a Redactmark Pro key/);
  assert.equal(got.length, 0);
});
