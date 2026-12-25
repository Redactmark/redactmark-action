// Installs the command line tool named in package-lock.json, and runs its `find` on the project.
// It runs on the Node.js that comes with GitHub's runner, so the Node.js your build uses stays as it is.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listed, onOff, since } from './settings.mjs';

const env = process.env;
const input = (name) => (env[`INPUT_${name.toUpperCase()}`] ?? '').trim();
const git = (...args) => {
  // Never stop to ask for a password: a build has nobody to answer.
  const r = spawnSync('git', args, { encoding: 'utf8', env: { ...env, GIT_TERMINAL_PROMPT: '0' } });
  return r.status === 0 ? r.stdout.trim() : null;
};

class Stop extends Error {}

/** Installs the exact versions in package-lock.json, outside the project. */
function install() {
  const to = mkdtempSync(join(env.RUNNER_TEMP || tmpdir(), 'redactmark-'));
  for (const f of ['package.json', 'package-lock.json']) cpSync(fileURLToPath(new URL(f, import.meta.url)), join(to, f));
  // npm is a script on Windows, so it needs a shell. Nothing from the settings goes into this line.
  const r = spawnSync('npm ci --ignore-scripts --omit=dev --no-audit --no-fund --loglevel=error', { cwd: to, shell: true, encoding: 'utf8' });
  const cli = join(to, 'node_modules', 'redactmark', 'dist', 'cli.js');
  if (r.status === 0 && existsSync(cli)) return cli;
  if (/not found|not recognized/i.test(r.stderr) && !/npm error/i.test(r.stderr)) throw new Stop('npm was not found on this build machine. Add actions/setup-node before this step.');
  throw new Stop(`Redactmark could not be installed from npm.\n${r.stderr.trim()}`);
}

function main() {
  const paths = listed(input('path'));
  const args = ['find'];
  const types = input('types');
  const preset = input('preset');
  if (types) args.push(`--types=${types}`);
  else if (preset) args.push(`--preset=${preset}`);
  if (onOff('changed-only', input('changed-only'))) {
    const event = env.GITHUB_EVENT_PATH && existsSync(env.GITHUB_EVENT_PATH) ? JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')) : {};
    const from = since({ name: env.GITHUB_EVENT_NAME ?? '', event, sha: env.GITHUB_SHA ?? '', git });
    if (from.stop) throw new Stop(from.stop);
    if (from.note) console.log(from.note);
    if (from.commit) args.push(`--since=${from.commit}`);
  }
  // After --, a name that starts with a dash is still a name.
  args.push('--', ...paths);
  const cli = install();
  const r = spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit' });
  if (r.error) throw r.error;
  return r.status ?? 2;
}

try {
  process.exitCode = main();
} catch (e) {
  const text = e instanceof Stop || e?.name === 'SettingError' ? e.message : `Redactmark stopped: ${e?.message ?? e}`;
  console.log(`::error title=Redactmark::${text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`);
  process.exitCode = 2;
}
