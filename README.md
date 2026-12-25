# 🏠 we-have-it-at-home

> "Mom, can we get dayjs?"
> "We have date-fns at home."

Finds the dependencies in your `package.json` that do the same job as one you already have. Two date libraries, two HTTP clients, three icon packs, an npm lockfile sitting next to a pnpm one. The stuff that piles up when every coding session (yours or your agent's) picks its own favorite.

![we-have-it-at-home finding five duplicates in a project](screenshot.png)

## Usage

```sh
npx we-have-it-at-home              # current folder
npx we-have-it-at-home path/to/app
npx we-have-it-at-home --json      # same thing, for scripts
```

It reads `dependencies`, `devDependencies` and `optionalDependencies`, checks them against [categories.json](categories.json) (around 80 jobs, from dates to drag and drop) and also looks for lockfiles from different package managers in the same folder.

It doesn't uninstall anything. It points, you decide who stays.

| Exit code | Meaning |
| --- | --- |
| 0 | One of everything. Mom is proud. |
| 1 | Found something you already had at home |
| 2 | No `package.json`, broken JSON or a typo in the command |

No dependencies, Node 18 or newer. `NO_COLOR=1` turns the colors off. In Git Bash it skips the emoji, because mintty draws them as little boxes.

## Monorepos

If the root `package.json` has `workspaces` (npm, yarn, bun) or there's a `pnpm-workspace.yaml`, it checks the root and every package in there, one block per package. With `--json` they show up under `packages`.

Only the simple globs: `packages/*`, `apps/web`, `tools/**`, `!packages/legacy`.

## In CI

Since it exits with 1, the build fails when a duplicate sneaks in:

```yaml
- run: npx we-have-it-at-home
```

## "But I need both"

Sometimes you do. A migration halfway done, a library that only works with its own date package, a legacy corner nobody wants to touch. Fair. The point is to notice, not to shame.

If two packages genuinely belong together (like `react-router` and `react-router-dom`), that's a bug in the data. Open an issue or a PR.

## Add a category

Everything lives in [categories.json](categories.json). Each entry is a job and the packages that do it:

```json
{
  "name": "dates",
  "packages": ["moment", "dayjs", "date-fns", "luxon"],
  "quip": "All these calendars and still no plans for the weekend."
}
```

- A string is one package.
- An array is one library under several names, so `["react-router", "react-router-dom"]` counts once.
- A name ending in `/*` is a whole scope, like `"@fortawesome/*"`.

Keep the name under 15 characters and the quip short. Run `npm test` (it checks the file for typos and repeats) and send the PR.

## Run it locally

```sh
git clone https://github.com/NicolasPazz/we-have-it-at-home
cd we-have-it-at-home
npm test
node cli.js ../some-project
```

## License

MIT. Copy it, fork it, install it twice. We have it at home.
