# Maintenance

## Local Development

1. Build the extension:

```sh
pnpm install
pnpm run build
```

2. Link this checkout in `~/.config/coc/extensions/package.json`:

```json
{
  "dependencies": {
    "oxstyle-nvim": "link:/absolute/path/to/oxstyle-nvim"
  }
}
```

3. Restart Neovim and check `:CocList extensions`.

## Checks

Run `pnpm run check`, `pnpm test` and `pnpm run build` before committing. The CI workflow runs the same commands.

## Release

Bump `version` in `package.json` in a release pull request. Merging a `package.json` change to `main` runs the Release workflow, which checks the new version against the npm registry, builds the extension, publishes it with `--provenance` and creates a GitHub Release `v<version>` with generated release notes.
