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
