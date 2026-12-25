<p>
<a href="https://redactmark.app"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Redactmark/redactmark-action/main/images/logo-dark.svg">
  <img src="https://raw.githubusercontent.com/Redactmark/redactmark-action/main/images/logo-light.svg" alt="Redactmark" width="237" height="46">
</picture></a>
</p>

# Redactmark for GitHub Actions

This action fails the build when a file holds a password, an API key, a card number or a Social Security number. It reads code, settings files, Word, Excel and PDF files, scans and photos. It's free, needs no key, and your files stay on the build machine.

## Set it up

Save this as `.github/workflows/redactmark.yml`:

```yaml
name: Redactmark
on: [pull_request]
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: Redactmark/redactmark-action@v1
        with:
          changed-only: true
```

`changed-only: true` checks only the lines a pull request adds, so problems that were there before don't stop anyone's work. Leave it out to check the whole project every time.

When something is found, the log names the file, the line and the kind of value. It never prints the value. In a pull request, GitHub also puts a note beside the line.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `path` | `.` | Files or folders to check, one on each line |
| `preset` | `code` | What to look for: `code`, `standard`, `recruiter`, `finance`, or one of your own from `redactmark.yml`. `code` means passwords, keys, card and Social Security numbers |
| `types` | | A list of your own in place of the preset, such as `password,ssn,email`. [See every type](https://redactmark.app/cli/#types) |
| `changed-only` | `false` | `true` checks only the lines added by a pull request or push. Other runs, such as scheduled ones, check everything |

To check two folders:

```yaml
      - uses: Redactmark/redactmark-action@v1
        with:
          path: |
            src
            config
```

## Guard Claude Code in a build

If a job runs Claude Code, put this step before it:

```yaml
      - uses: actions/checkout@v7
      - uses: Redactmark/redactmark-action/guard@v1
      - uses: anthropics/claude-code-action@v1
        with:
          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
          prompt: Review the changes in this pull request
          claude_args: --allowedTools "Read,Grep,Glob"
```

Everything Claude Code sends to Claude from then on is searched on the build machine first: the prompt, the files it reads and the output of commands. When a password, key, card number or Social Security number is in it, that request isn't sent, Claude Code stops, and the build fails. The log names the file and the line, not the value. Steps that run `claude` themselves are covered too.

| Setting | Default | What it does |
| --- | --- | --- |
| `preset` | | What to look for, as above. Without it: `code`, and what `redactmark.yml` adds |
| `types` | | A list of your own in place of the preset |
| `report-only` | `false` | `true` sends everything and lists what was found. Start with this to see what your project would run into |
| `hide` | `false` | `true` gives Claude labels in place of private details, and the review carries on. Needs Pro. See below |
| `license-key` | | Your Pro key, for `hide` |
| `allow-pictures` | `false` | `true` sends pictures and PDFs, which aren't searched. Otherwise they stop Claude Code |

- `redactmark.yml` is part of the project, so a pull request can change it. It can add kinds to look for, but passwords, keys, card and Social Security numbers stay on unless this step sets `types` or `preset`. What it allows still counts, and the log says when the pull request changed it. Have changes to that file approved, for example with a CODEOWNERS file.
- Look for names (`name`, `org` or the `recruiter` preset) only with `report-only: true`. Claude Code's own instructions have words in them that look like names, so the guard would stop every run.
- If the guard can't start, the build fails, and later steps can't send anything to Claude.
- With a Claude Pro or Max plan, use `claude_code_oauth_token` in place of `anthropic_api_key`. The API credit that comes with a Claude plan [doesn't cover Anthropic's action](https://support.claude.com/en/articles/17154008), which then says "Credit balance is too low".
- With the guard, Anthropic's action no longer starts in auto mode, so Claude can only use the tools you allow in `claude_args`. That is what the action does whenever requests go through another address.
- The guard doesn't see what a command sends somewhere by itself, such as an upload, or what goes to connected tools (MCP).
- It works with Claude's own API, not with Amazon Bedrock, Google Cloud or Microsoft Foundry.
- Don't set `ANTHROPIC_BASE_URL` on the Claude step itself: requests would go past the guard. If your company has its own address for Claude, set it for the whole job, and the guard passes requests on to it.
- On Windows, Anthropic's action doesn't install Claude Code. Install it with npm, and give its path in `path_to_claude_code_executable`.

### Hide the details and carry on

```yaml
      - uses: Redactmark/redactmark-action/guard@v1
        with:
          hide: true
          license-key: ${{ secrets.REDACTMARK_LICENSE_KEY }}
```

Claude gets a label such as `[SSN 1]` in place of the number, and the review carries on. The log lists what was hidden. Claude's answer keeps the labels, so the real value doesn't end up in a comment.

- It needs [Redactmark Pro](https://redactmark.app/pricing/), and works in your own projects. A build doesn't use up one of your devices. In an organization's repository, hiding needs Teams, which isn't on sale yet. Stopping stays free everywhere.
- What can't be hidden still stops Claude Code: pictures, PDFs, and values in a form such as base64.
- Use it for reviews. Claude can't change a line with a hidden value in it. If it writes a label over the real value in a file, the build fails, so stop later steps from committing after a failure.
- Without a working key the step fails, and nothing is sent to Claude. Pull requests from forks don't get your secrets, so they have no key.

## If it's a false alarm

The log gives you a command to run on your computer, such as `npx redactmark allow src/app.ts:12`. It adds an exception to `redactmark.yml`. Commit that file, and the next build won't flag it.

## If your project already has problems

Run `npx redactmark baseline . --preset code` on your computer and commit the file it saves. Builds then fail only on new problems. The file holds counts, not the passwords.

## Good to know

- If a real password was committed, change it. It stays in the project's history even after you remove it from the file.
- With `changed-only`, a password that one commit adds and a later commit in the same pull request removes isn't reported.
- Pictures and scanned pages get about a minute in total. The log says how many weren't read.
- Each release of this action uses one exact version of the [Redactmark command line tool](https://redactmark.app/cli/). It's installed from npm for each run, which takes a few seconds.
- The Node.js your build uses isn't changed. The build machine needs npm, which GitHub's own machines have. On your own machine, put `actions/setup-node` before this step if npm is missing.

[Docs](https://redactmark.app/docs/cli/builds/) · [Report a problem](https://github.com/Redactmark/redactmark/issues)

## License

The files in this repository are under the [MIT License](LICENSE). The Redactmark command line tool that it installs has its own license, the file `LICENSE.md` in [its npm package](https://www.npmjs.com/package/redactmark).
