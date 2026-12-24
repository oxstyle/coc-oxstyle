<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://oxstyle.vercel.app/logo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="https://oxstyle.vercel.app/logo-light.svg">
    <img src="https://oxstyle.vercel.app/logo-light.svg" alt="Oxstyle" width="360">
  </picture>
</p>

# Oxstyle for Neovim

CSS, SCSS, Sass and Less linting for Neovim through coc.nvim, powered by the native Oxstyle language server. See [LSP config](https://oxstyle.vercel.app/guide/lsp-config) for the shared server settings.

## Features

- Inline diagnostics with rule codes and documentation links.
- Quick fixes and actions that insert `oxstyle-disable` comments.
- Fix all auto-fixable problems on save or from a command.
- Document formatting and disable-comment completion snippets.
- Commands to restart the server, lint the workspace and clear problems.
- Configuration discovery using `.oxstylerc.json`, `.oxstylerc.jsonc`, `oxstyle.config.ts`, `oxstyle.config.mts` and `.oxstyleignore`. Directive comments also recognize `stylelint-disable*`.

## Install

Install the extension with coc.nvim:

```vim
:CocInstall oxstyle-nvim
```

The extension starts the server for CSS, SCSS, Less, Sass, PostCSS and SugarSS buffers. It finds the server in this order:

1. `oxstyle.serverPath`, an executable or JavaScript CLI module.
2. A workspace-installed `oxstyle` package (`node_modules/oxstyle/src-js/cli.js`).
3. The workspace `node_modules/.bin/oxstyle` shim.
4. An `oxstyle` executable on `PATH`.

An installed `oxstyle` npm package runs with coc.nvim's Node.js runtime. A native `oxstyle` executable on `PATH` needs no Node.js.

## Configuration

Common settings live under `oxstyle.*` in `:CocConfig`:

| Setting                                 | Default                       | Purpose                                                                         |
| --------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------- |
| `oxstyle.enable`                        | `true`                        | Enable or disable the extension.                                                |
| `oxstyle.run`                           | `"onType"`                    | Lint on change (`onType`) or only on save (`onSave`).                           |
| `oxstyle.serverPath`                    | `""`                          | Explicit server executable or JavaScript CLI module.                            |
| `oxstyle.codeActionsOnSave`             | `[]`                          | Code action kinds applied on save, for example `["source.fixAll.oxstyle"]`.     |
| `oxstyle.validate`                      | `["css", "postcss"]`          | Language ids to lint. Add `scss`, `less`, `sass` and `sugarss` as needed.       |
| `oxstyle.snippet`                       | `["css", "postcss"]`          | Languages that receive disable-comment completions.                             |
| `oxstyle.config`                        | `null`                        | Inline configuration object. Setting it skips config file lookup.               |
| `oxstyle.configFile`                    | `""`                          | Explicit configuration file path.                                               |
| `oxstyle.configBasedir`                 | `""`                          | Base directory for relative `extends` and `plugins` paths.                      |
| `oxstyle.customSyntax`                  | `""`                          | Built-in syntax override, for example `scss` or `sugarss`.                      |
| `oxstyle.ignorePath`                    | `""`                          | Explicit ignore file path.                                                      |
| `oxstyle.ignoreDisables`                | `false`                       | Ignore disable comments such as `oxstyle-disable` and `stylelint-disable`.      |
| `oxstyle.reportNeedlessDisables`        | `false`                       | Report disable comments that suppress nothing.                                  |
| `oxstyle.reportInvalidScopeDisables`    | `false`                       | Report disable comments for rules absent from the configuration.                |
| `oxstyle.reportDescriptionlessDisables` | `false`                       | Report disable comments without a description.                                  |
| `oxstyle.codeAction.disableRuleComment` | `{"location":"separateLine"}` | Disable-comment location (`separateLine` or `sameLine`) for the line quick fix. |
| `oxstyle.rules.customizations`          | `[]`                          | Per-rule or wildcard severity overrides.                                        |
| `oxstyle.lintFiles.glob`                | `"**/*.css"`                  | Glob used by the lint workspace command.                                        |

To lint SCSS as well:

```json
{
  "oxstyle.validate": ["css", "postcss", "scss"],
  "oxstyle.lintFiles.glob": "**/*.{css,scss}"
}
```

## Fix and format on save

Enable autofixes on save in `:CocConfig`:

```json
{
  "oxstyle.codeActionsOnSave": ["source.fixAll.oxstyle"]
}
```

Enable formatting on save and register oxstyle as the formatter:

```json
{
  "coc.preferences.formatOnSaveFiletypes": ["css", "postcss", "scss", "less", "sass", "sugarss"],
  "coc.preferences.formatterExtension": "oxstyle-nvim"
}
```

You can format manually with `:call CocAction('format')`.

## Commands

- `:CocCommand oxstyle.restartServer` restarts the language server.
- `:CocCommand oxstyle.showOutputChannel` shows the server output channel.
- `:CocCommand oxstyle.fixAll` applies all auto-fixable problems in the current buffer.
- `:CocCommand oxstyle.lintWorkspace` lints workspace files matching `oxstyle.lintFiles.glob`.
- `:CocCommand oxstyle.clearProblems` clears diagnostics published by oxstyle.

## Development

Install dependencies and build the extension:

```sh
pnpm install
pnpm run build
```

Link the checkout in `~/.config/coc/extensions/package.json`:

```json
{
  "dependencies": {
    "oxstyle-nvim": "link:/absolute/path/to/oxstyle-nvim"
  }
}
```

Restart Neovim and confirm `:CocList extensions` shows `oxstyle-nvim`.

Run checks and tests from the repository root:

```sh
pnpm run check
pnpm test
```

Releases are versioned in `package.json`. Bump `version` in a release pull request and merge it to `main`; the Release workflow publishes the package to npm with provenance and creates a GitHub Release for the new version.

## License

MIT
