import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { programPath } from '../program.mjs';

const root = mkdtempSync(join(tmpdir(), 'program-'));
const folder = (name) => {
  mkdirSync(join(root, name));
  writeFileSync(join(root, name, 'git.exe'), '');
  return join(root, name);
};
const here = folder('project');
const installed = folder('git');

test('git comes from the PATH', () => {
  const find = (...path) => programPath('git', { Path: path.join(';') }, here, true);
  for (const p of ['', '.', here, `"${here}"`, join(root, 'none')]) assert.equal(find(p, installed), join(installed, 'git.exe'));
  assert.equal(find(`"${installed}"`), join(installed, 'git.exe'));
  assert.equal(find('', '.', here), null);
  assert.equal(programPath('git', {}, here, false), 'git');
});

test('on Windows the installed git answers', { skip: process.platform !== 'win32' }, () => {
  const cwd = mkdtempSync(join(tmpdir(), 'program-'));
  copyFileSync(join(process.env.SystemRoot, 'System32', 'whoami.exe'), join(cwd, 'git.exe'));
  const code = `import(${JSON.stringify(pathToFileURL(join(import.meta.dirname, '..', 'install.mjs')).href)}).then((m) => console.log(m.git('--version')))`;
  assert.match(execFileSync(process.execPath, ['-e', code], { cwd, encoding: 'utf8' }), /^git version/);
});
