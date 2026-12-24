---
'oxstyle-nvim': patch
---

Use the current client's workspace root for `:OxstyleLintWorkspace` and send the command to the buffer's client instead of broadcasting it to every client. Stop clients explicitly on `:OxstyleRestart` and restart existing buffers on Neovim 0.11.0 through 0.11.3.

Use a flat default `root_markers` list so setup works on Neovim 0.11.0, and reject non-table options passed to `setup()` with a clear error.

Cover the plugin entry point, workspace linting, clearing problems, restart, custom root markers and Neovim 0.11.0 in the test suite and CI.
