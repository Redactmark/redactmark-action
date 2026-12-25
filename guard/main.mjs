// Starts the checkpoint, and points Claude Code in the later steps to it. post.mjs ends it and prints the result.
import { spawn } from 'node:child_process';
import { appendFileSync, closeSync, existsSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { failed, git, install, Stop } from '../install.mjs';
import { changedRules, onOff } from '../settings.mjs';

const env = process.env;
const input = (name) => (env[`INPUT_${name.toUpperCase()}`] ?? '').trim();
/** For the steps after this one. A later value takes the place of an earlier one. */
const setEnv = (set) => appendFileSync(env.GITHUB_ENV, Object.entries(set).map(([k, v]) => `${k}=${v}\n`).join(''));
const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');

async function main() {
  // Tells post.mjs that this step was reached, whatever happens next.
  appendFileSync(env.GITHUB_STATE, 'began=1\n');
  // Until the checkpoint runs, Claude Code is pointed at an address where nothing answers. If this step fails, a later
  // step that runs anyway (if: always(), or continue-on-error here) then sends nothing instead of sending it unchecked.
  const local = [env.NO_PROXY ?? env.no_proxy, '127.0.0.1'].filter(Boolean).join(',');
  setEnv({ ANTHROPIC_BASE_URL: 'http://127.0.0.1:1', NO_PROXY: local, no_proxy: local });
  const dir = mkdtempSync(join(env.RUNNER_TEMP || tmpdir(), 'redactmark-guard-'));
  const file = join(dir, 'address.json');
  const log = join(dir, 'log.txt');
  const args = ['run', `--listen=${file}`];
  if (input('types')) args.push(`--types=${input('types')}`);
  else if (input('preset')) args.push(`--preset=${input('preset')}`);
  const hide = onOff('hide', input('hide'));
  const report = onOff('report-only', input('report-only'));
  if (hide && report) throw new Stop('hide and report-only are both true. hide keeps private details from Claude, and report-only sends them. Use one of the two.');
  if (report) args.push('--report');
  if (hide) args.push('--hide');
  if (onOff('allow-pictures', input('allow-pictures'))) args.push('--allow-pictures');

  // Through a pipe, and not in the environment: the commands Claude Code runs could read it there.
  const own = { ...env };
  delete own['INPUT_LICENSE-KEY'];
  delete own.REDACTMARK_LICENSE_KEY;
  if (hide) own.REDACTMARK_LICENSE_STDIN = '1';
  if (hide && !input('license-key')) throw new Stop('hide needs a Redactmark Pro key. Put yours in a secret of this repository, and set license-key: ${{ secrets.REDACTMARK_LICENSE_KEY }} on this step. Pull requests from forks get no secrets. Without hide, the guard is free and stops Claude Code instead.');
  const cli = install();
  const out = openSync(log, 'a');
  // On its own, so that it outlives this step.
  const guard = spawn(process.execPath, [cli, ...args], { detached: true, windowsHide: true, env: own, stdio: [hide ? 'pipe' : 'ignore', out, out] });
  guard.stdin?.on('error', () => {}).end(input('license-key'));
  closeSync(out);
  let ended = false;
  guard.on('exit', () => (ended = true));
  guard.on('error', () => (ended = true));

  let address;
  for (let i = 0; i < 300 && !address && !ended; i++) {
    await new Promise((go) => setTimeout(go, 100));
    try {
      address = JSON.parse(read(file));
    } catch {
      // Not there yet, or not all of it.
    }
  }
  if (!address) {
    if (!ended) guard.kill();
    throw new Stop(read(log).trim() || 'Redactmark did not start, so Claude Code is not checked.');
  }
  // The word that ends the checkpoint is for post.mjs only.
  rmSync(file, { force: true });
  appendFileSync(env.GITHUB_STATE, `url=${address.url}\nword=${address.word}\n`);
  const set = { ANTHROPIC_BASE_URL: address.url, NO_PROXY: address.no_proxy, no_proxy: address.no_proxy, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC || '1' };
  setEnv(set);
  console.log(read(log).trim());
  const event = env.GITHUB_EVENT_PATH ? JSON.parse(read(env.GITHUB_EVENT_PATH) || '{}') : {};
  const note = changedRules({ name: env.GITHUB_EVENT_NAME ?? '', event, sha: env.GITHUB_SHA ?? '', git });
  if (note) console.log(`::warning title=Redactmark::${note}`);
  guard.unref();
}

try {
  await main();
} catch (e) {
  failed(e);
}
