local script = debug.getinfo(1, 'S').source:sub(2)
local plugin_root = vim.fs.dirname(vim.fs.dirname(vim.fn.fnamemodify(script, ':p')))

vim.opt.runtimepath:prepend(plugin_root)
vim.cmd('filetype plugin indent on')

local tests = {}
local cleanups = {}

local function test(name, fn)
  table.insert(tests, { name = name, fn = fn })
end

local function defer(cleanup)
  table.insert(cleanups, cleanup)
end

local function run_cleanups()
  local first_error
  for index = #cleanups, 1, -1 do
    local cleanup = cleanups[index]
    cleanups[index] = nil
    local ok, error_message = xpcall(cleanup, debug.traceback)
    if not ok and first_error == nil then
      first_error = error_message
    end
  end
  if first_error ~= nil then
    error(first_error, 0)
  end
end

local function wait_for(predicate, timeout, message)
  assert(vim.wait(timeout or 5000, predicate, 50), message or 'timed out waiting for condition')
end

local function write_file(path, contents)
  local file = assert(io.open(path, 'w'))
  file:write(contents)
  file:close()
end

local function write_oxstylerc(directory)
  write_file(directory .. '/.oxstylerc.json', '{"rules":{"color-hex-length":"short"}}')
end

local function find_oxstyle()
  local env = vim.env.OXSTYLE_BIN
  if env and env ~= '' then
    assert(vim.fn.executable(env) == 1, 'OXSTYLE_BIN is not executable: ' .. env)
    return env
  end

  local executable = vim.fn.has('win32') == 1 and 'oxstyle.exe' or 'oxstyle'
  for _, directory in ipairs({ '../oxstyle/target/release', '../oxstyle/target/debug' }) do
    local candidate = vim.fs.normalize(plugin_root .. '/' .. directory .. '/' .. executable)
    if vim.fn.executable(candidate) == 1 then
      return candidate
    end
  end

  local path = vim.fn.exepath('oxstyle')
  if path ~= '' then
    return path
  end
  error('oxstyle binary not found; set OXSTYLE_BIN or build ../oxstyle/target/debug/oxstyle')
end

local function stop_oxstyle()
  vim.lsp.enable('oxstyle', false)
  for _, client in ipairs(vim.lsp.get_clients({ name = 'oxstyle' })) do
    client:stop()
  end
  wait_for(function()
    return #vim.lsp.get_clients({ name = 'oxstyle' }) == 0
  end, 2000, 'oxstyle client did not stop')
end

test('plugin entry point registers commands without setup', function()
  assert(vim.g.loaded_oxstyle == nil)
  local plugin = plugin_root .. '/plugin/oxstyle.lua'
  dofile(plugin)
  assert(vim.g.loaded_oxstyle == true)
  assert(vim.fn.exists(':OxstyleFixAll') == 2)
  assert(vim.fn.exists(':OxstyleRestart') == 2)
  assert(vim.fn.exists(':OxstyleLintWorkspace') == 2)
  assert(vim.fn.exists(':OxstyleClearProblems') == 2)

  dofile(plugin)
  assert(vim.fn.exists(':OxstyleFixAll') == 2)
end)

test('default config exposes oxstyle LSP defaults', function()
  local config = require('oxstyle.config')
  local defaults = config.default_config()
  assert(vim.deep_equal(defaults.cmd, { 'oxstyle', '--lsp' }))
  assert(vim.tbl_contains(defaults.filetypes, 'css'))
  assert(vim.tbl_contains(defaults.filetypes, 'scss'))
  assert(vim.tbl_contains(defaults.settings.validate, 'scss'))
  assert(defaults.settings.oxstyle == nil)

  local merged = config.build({
    cmd = { 'custom-oxstyle', '--lsp' },
    filetypes = { 'css' },
    settings = { validate = { 'css' } },
  })
  assert(vim.deep_equal(merged.cmd, { 'custom-oxstyle', '--lsp' }))
  assert(vim.deep_equal(merged.filetypes, { 'css' }))
  assert(vim.deep_equal(merged.settings.validate, { 'css' }))
  assert(vim.deep_equal(config.default_config().cmd, { 'oxstyle', '--lsp' }))
end)

test('setup rejects non-table options', function()
  assert(not pcall(require('oxstyle').setup, 'invalid'))
end)

test('setup registers oxstyle commands', function()
  require('oxstyle').setup({})
  assert(vim.fn.exists(':OxstyleFixAll') == 2)
  assert(vim.fn.exists(':OxstyleRestart') == 2)
  assert(vim.fn.exists(':OxstyleLintWorkspace') == 2)
  assert(vim.fn.exists(':OxstyleClearProblems') == 2)
end)

test('lints a buffer, fixes, lints workspace, clears problems and restarts client', function()
  local oxstyle = require('oxstyle')
  local binary = find_oxstyle()
  local directory = vim.fn.tempname()
  vim.fn.mkdir(directory, 'p')
  defer(function()
    vim.fn.delete(directory, 'rf')
  end)
  defer(stop_oxstyle)
  write_oxstylerc(directory)
  local source = directory .. '/a.css'
  local other = directory .. '/b.css'
  write_file(source, 'a { color: #ffffff; }')
  write_file(other, 'b { color: #ffffff; }')

  oxstyle.setup({ cmd = { binary, '--lsp' } })
  vim.cmd('edit ' .. vim.fn.fnameescape(source))
  wait_for(function()
    return #vim.diagnostic.get(0) > 0
  end, 10000, 'oxstyle did not publish diagnostics')

  local diagnostic = vim.diagnostic.get(0)[1]
  assert(diagnostic.source == 'oxstyle')
  assert(diagnostic.code == 'color-hex-length')
  assert(#vim.lsp.get_clients({ name = 'oxstyle' }) >= 1)

  vim.cmd('OxstyleFixAll')
  wait_for(function()
    return vim.api.nvim_buf_get_lines(0, 0, 1, false)[1] == 'a { color: #fff; }'
  end, 5000, 'OxstyleFixAll did not apply the fix')
  wait_for(function()
    return #vim.diagnostic.get(0) == 0
  end, 5000, 'diagnostics were not cleared after fixing')

  vim.cmd('OxstyleLintWorkspace')
  local other_bufnr = -1
  wait_for(function()
    other_bufnr = vim.fn.bufnr(other)
    return other_bufnr > 0 and #vim.diagnostic.get(other_bufnr) > 0
  end, 10000, 'OxstyleLintWorkspace did not lint the workspace')
  local other_diagnostic = vim.diagnostic.get(other_bufnr)[1]
  assert(other_diagnostic.source == 'oxstyle')
  assert(other_diagnostic.code == 'color-hex-length')

  vim.cmd('OxstyleClearProblems')
  wait_for(function()
    return #vim.diagnostic.get(0) == 0 and #vim.diagnostic.get(other_bufnr) == 0
  end, 5000, 'OxstyleClearProblems did not clear diagnostics')

  local old_id = vim.lsp.get_clients({ name = 'oxstyle' })[1].id
  vim.cmd('OxstyleRestart')
  wait_for(function()
    local clients = vim.lsp.get_clients({ name = 'oxstyle' })
    return #clients == 1 and clients[1].id ~= old_id
  end, 5000, 'OxstyleRestart did not start a new client')
end)

test('OxstyleLintWorkspace uses the configured root directory', function()
  local oxstyle = require('oxstyle')
  local binary = find_oxstyle()
  local base = vim.fn.tempname()
  defer(function()
    vim.fn.delete(base, 'rf')
  end)
  defer(stop_oxstyle)
  local project = base .. '/project'
  local nested = project .. '/sub'
  local sibling = project .. '/other'
  vim.fn.mkdir(nested, 'p')
  vim.fn.mkdir(sibling, 'p')
  write_file(project .. '/custom.marker', '')
  write_oxstylerc(nested)
  write_oxstylerc(sibling)
  local source = nested .. '/a.css'
  local other = sibling .. '/b.css'
  write_file(source, 'a { color: #ffffff; }')
  write_file(other, 'b { color: #ffffff; }')

  oxstyle.setup({ cmd = { binary, '--lsp' }, root_markers = { 'custom.marker' } })
  vim.cmd('edit ' .. vim.fn.fnameescape(source))
  wait_for(function()
    return #vim.diagnostic.get(0) > 0
  end, 10000, 'oxstyle did not publish diagnostics')

  local client = vim.lsp.get_clients({ name = 'oxstyle' })[1]
  assert(client)
  assert(vim.deep_equal(vim.fs.normalize(client.root_dir), vim.fs.normalize(project)))

  vim.cmd('OxstyleLintWorkspace')
  local other_bufnr = -1
  wait_for(function()
    other_bufnr = vim.fn.bufnr(other)
    return other_bufnr > 0 and #vim.diagnostic.get(other_bufnr) > 0
  end, 10000, 'OxstyleLintWorkspace did not use the configured root directory')
  assert(vim.diagnostic.get(other_bufnr)[1].code == 'color-hex-length')
end)

test('default config keeps filetypes and validate in sync', function()
  local config = require('oxstyle.config')
  local filetypes = vim.deepcopy(config.default_filetypes)
  local validate = vim.deepcopy(config.default_validate)
  table.sort(filetypes)
  table.sort(validate)
  assert(vim.deep_equal(filetypes, validate))
end)

local failures = 0
for _, case in ipairs(tests) do
  local ok, error_message = xpcall(case.fn, debug.traceback)
  local clean_ok, cleanup_error = xpcall(run_cleanups, debug.traceback)
  if ok and not clean_ok then
    ok = false
    error_message = cleanup_error
  end
  if ok then
    print('ok - ' .. case.name)
  else
    failures = failures + 1
    print('not ok - ' .. case.name)
    print(error_message)
  end
end

if failures > 0 then
  vim.cmd('cquit 1')
end
print(string.format('%d tests passed', #tests))
vim.cmd('qa!')
