// Installs the command line tool named in package-lock.json. The check and the guard both start with it.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { programPath } from './program.mjs';

const env = process.env;

/** Ends the step with a sentence for the person who reads the log. */
export class Stop extends Error {}

/** Installs the exact versions in package-lock.json, outside the project. */
export function install() {
  const to = mkdtempSync(join(env.RUNNER_TEMP || tmpdir(), 'redactmark-'));
  for (const f of ['package.json', 'package-lock.json']) cpSync(fileURLToPath(new URL(f, import.meta.url)), join(to, f));
  // npm is a script on Windows, so it needs a shell. Nothing from the settings goes into this line.
  const r = spawnSync('npm ci --ignore-scripts --omit=dev --no-audit --no-fund --loglevel=error', { cwd: to, shell: true, encoding: 'utf8' });
  const cli = join(to, 'node_modules', 'redactmark', 'dist', 'cli.js');
  if (r.status === 0 && existsSync(cli)) return cli;
  if (/not found|not recognized/i.test(r.stderr) && !/npm error/i.test(r.stderr)) throw new Stop('npm was not found on this build machine. Add actions/setup-node before this step.');
  throw new Stop(`Redactmark could not be installed from npm.\n${r.stderr.trim()}`);
}

export const git = (...args) => {
  // Never stop to ask for a password: a build has nobody to answer.
  const program = programPath('git');
  if (!program) return null;
  const r = spawnSync(program, args, { encoding: 'utf8', env: { ...env, GIT_TERMINAL_PROMPT: '0' } });
  return r.status === 0 ? r.stdout.trim() : null;
};

/** An error as a line of the log that GitHub shows on the run's page too. */
export function failed(e) {
  const text = e instanceof Stop || e?.name === 'SettingError' ? e.message : `Redactmark stopped: ${e?.message ?? e}`;
  console.log(`::error title=Redactmark::${text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`);
  process.exitCode = 2;
}
