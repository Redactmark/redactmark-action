// The full path of a program on Windows, from the folders on the PATH. Elsewhere its name is enough.
import { statSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

const isFile = (p) => statSync(p, { throwIfNoEntry: false })?.isFile() ?? false;

/** Null: not installed. */
export function programPath(name, env = process.env, cwd = process.cwd(), win = process.platform === 'win32') {
  if (!win) return name;
  const path = Object.entries(env).find(([k]) => k.toUpperCase() === 'PATH')?.[1] ?? '';
  const here = resolve(cwd).toLowerCase();
  for (const part of path.split(';')) {
    const folder = part.trim().replace(/^"(.*)"$/, '$1');
    if (!isAbsolute(folder) || resolve(folder).toLowerCase() === here) continue;
    const file = join(folder, `${name}.exe`);
    if (isFile(file)) return file;
  }
  return null;
}
