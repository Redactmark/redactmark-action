// Installs the command line tool named in package-lock.json, and runs its `find` on the project.
// It runs on the Node.js that comes with GitHub's runner, so the Node.js your build uses stays as it is.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { failed, git, install, Stop } from './install.mjs';
import { listed, onOff, since } from './settings.mjs';

const env = process.env;
const input = (name) => (env[`INPUT_${name.toUpperCase()}`] ?? '').trim();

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
  failed(e);
}
