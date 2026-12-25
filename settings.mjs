/** What the settings and GitHub's event mean. Kept apart from main.mjs so it can be tested by itself. */
export class SettingError extends Error {
  name = 'SettingError';
}

/** One name on each line. No name means the whole project. */
export function listed(text) {
  const names = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (names.includes('-')) throw new SettingError('path: - stands for text from a pipe, which this action does not read. Name a file or folder.');
  return names.length ? names : ['.'];
}

export function onOff(name, text) {
  if (/^true$/i.test(text)) return true;
  if (/^(false)?$/i.test(text)) return false;
  throw new SettingError(`${name} must be true or false, not "${text}".`);
}

const isCommit = (s) => typeof s === 'string' && /^[0-9a-f]{40,64}$/.test(s) && !/^0+$/.test(s);

/**
 * The commit to compare with, for changed-only. Gives { commit }, { note } to check everything
 * and say why, or { stop } when comparing would leave something out.
 */
export function since({ name, event, sha, git }) {
  const has = (c) => git('rev-parse', '--verify', '--quiet', `${c}^{commit}`) !== null;
  // The usual checkout has one commit. This gets the one to compare with, if the build may.
  const get = (c) => {
    if (has(c)) return true;
    git('fetch', '--no-tags', '--quiet', ...(git('rev-parse', '--is-shallow-repository') === 'true' ? ['--depth=1'] : []), 'origin', c);
    return has(c);
  };
  const deeper = 'Set fetch-depth: 0 on the checkout step, so that Redactmark can see what changed.';
  if (git('rev-parse', '--git-dir') === null) return { stop: 'changed-only needs the project’s Git history. Put actions/checkout before this step.' };
  const head = git('rev-parse', 'HEAD');

  if (name === 'pull_request' || name === 'pull_request_target') {
    const base = event.pull_request?.base?.sha;
    if (name === 'pull_request_target' && head === sha) return { stop: 'With pull_request_target, checkout gets the branch the pull request goes into, not its changes. Use the pull_request event for this check.' };
    if (head === sha) {
      // GitHub checks out a merge of the pull request. Its first parent is the branch it goes into.
      if (!has('HEAD^1')) git('fetch', '--no-tags', '--quiet', '--deepen=1', 'origin', sha);
      return has('HEAD^1') ? { commit: git('rev-parse', 'HEAD^1') } : { stop: deeper };
    }
    return isCommit(base) && get(base) ? { commit: base } : { stop: deeper };
  }
  if (name === 'merge_group') {
    const base = event.merge_group?.base_sha;
    return isCommit(base) && get(base) ? { commit: base } : { stop: deeper };
  }
  if (name === 'push') {
    if (!isCommit(event.before)) return { note: 'This push has nothing earlier to compare with, so everything is checked.' };
    if (!get(event.before)) return { note: 'The commit before this push is gone, so everything is checked.' };
    return { commit: event.before };
  }
  return { note: 'This run has no changes to compare, so everything is checked.' };
}

/**
 * A pull request can change what is allowed, and the build follows it. So the log says when it did.
 * Gives the sentence, or null when there is nothing to say.
 */
export function changedRules({ name, event, sha, git }) {
  if (name !== 'pull_request' && name !== 'pull_request_target') return null;
  // This event checks out the branch the pull request goes into, unless the workflow says otherwise.
  if (name === 'pull_request_target' && git('rev-parse', 'HEAD') === sha) return null;
  const from = since({ name, event, sha, git });
  const files = from.commit ? git('diff', '--name-only', '--relative', from.commit, 'HEAD', '--', 'redactmark.yml', '.redactmark.json') : null;
  if (files === null) return 'Could not tell whether this pull request changes redactmark.yml, which says what is allowed. Set fetch-depth: 0 on the checkout step to find out.';
  return files ? `This pull request changes ${files.split(/\r?\n/).join(' and ')}, which says what is allowed. Look at that change before you trust the result.` : null;
}
