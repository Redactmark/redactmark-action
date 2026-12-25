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
