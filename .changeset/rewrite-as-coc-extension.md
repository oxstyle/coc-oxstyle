---
"oxstyle-nvim": minor
---

Rewrite the Neovim integration as a coc.nvim extension instead of a native `vim.lsp` plugin. Install it with `:CocInstall oxstyle-nvim`; it starts the oxstyle language server for CSS, SCSS, Less, Sass, PostCSS and SugarSS buffers.

The extension resolves the server from `oxstyle.serverPath`, a workspace `node_modules` install, or `oxstyle` on `PATH`. It forwards `oxstyle.*` settings to the server, supports `oxstyle.codeActionsOnSave` for `source.fixAll.oxstyle`, and exposes commands to restart the server, show the output channel, fix the current buffer, lint the workspace and clear problems. The extension is built, linted and tested with Vite+.
