// Ends the checkpoint, and fails the build when something private was on its way out, or when the check did not work.
import { appendFileSync } from 'node:fs';
import { request } from 'node:http';
import { failed, Stop } from '../install.mjs';

const env = process.env;

/** node:http and not fetch, so that a proxy of the build machine is never asked for this address. */
const end = (url, word) =>
  new Promise((done, no) => {
    const q = request(`${url}/redactmark/end`, { method: 'POST', headers: { 'x-redactmark-word': word }, timeout: 30_000, agent: false }, (a) => {
      let text = '';
      a.setEncoding('utf8').on('data', (d) => (text += d)).on('error', no).on('end', () => {
        try {
          done(JSON.parse(text));
        } catch (e) {
          no(e);
        }
      });
    });
    q.on('timeout', () => q.destroy(new Error('no answer'))).on('error', no).end();
  });

async function main() {
  // Without an address the first step failed, and said why.
  if (!env.STATE_url) return;
  const r = await end(env.STATE_url, env.STATE_word).catch(() => {
    throw new Stop('Redactmark ended before the build did, so it cannot say what Claude Code sent. Nothing was sent through it after that.');
  });
  const lines = r.lines.join('\n');
  console.log(lines);
  for (const n of r.notes) console.log(n);
  if (!r.requests && !r.code) console.log('::warning title=Redactmark::Nothing was sent to Claude through Redactmark, so nothing was checked.');
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `### Redactmark\n\n\`\`\`text\n${lines.replaceAll('```', "'''")}\n\`\`\`\n\n`);
  process.exitCode = r.code;
}

try {
  await main();
} catch (e) {
  failed(e);
}
