local config = require('oxstyle.config')

local M = {}

local command_specs = {
  {
    name = 'OxstyleFixAll',
    desc = 'Apply all oxstyle auto-fixable problems in the current buffer',
    run = function()
      M.fix_all()
    end,
  },
  {
    name = 'OxstyleRestart',
    desc = 'Restart oxstyle language servers',
    run = function()
      M.restart()
    end,
  },
  {
    name = 'OxstyleLintWorkspace',
    desc = 'Ask oxstyle to lint all files in the workspace',
    run = function()
      M.lint_workspace()
    end,
  },
  {
    name = 'OxstyleClearProblems',
    desc = 'Clear all oxstyle-published diagnostics',
    run = function()
      M.clear_problems()
    end,
  },
}

local function oxstyle_clients()
  return vim.lsp.get_clients({ name = config.client_name })
end

local function attached_client(clients)
  local bufnr = vim.api.nvim_get_current_buf()
  for _, client in ipairs(clients) do
    if client.attached_buffers and client.attached_buffers[bufnr] then
      return client
    end
  end
end

local function current_workspace_folder(client)
  if client and type(client.root_dir) == 'string' and client.root_dir ~= '' then
    return client.root_dir
  end
  local folder = vim.fs.root(0, config.root_markers)
  return folder or vim.fn.getcwd()
end

local function execute_command(command, arguments, clients)
  clients = clients or oxstyle_clients()
  for _, client in ipairs(clients) do
    client:request('workspace/executeCommand', {
      command = command,
      arguments = arguments,
    }, function() end, 0)
  end
end

local function client_attached_to(clients, bufnr, ignored_ids)
  for _, client in ipairs(clients) do
    if not ignored_ids[client.id] and client.attached_buffers and client.attached_buffers[bufnr] then
      return true
    end
  end
  return false
end

local function resolve_startup_root(startup, bufnr, old_root)
  if type(startup.root_dir) == 'function' then
    startup.root_dir = nil
  end
  if startup.root_dir == nil then
    if old_root then
      startup.root_dir = old_root
    elseif type(startup.root_markers) == 'table' then
      startup.root_dir = vim.fs.root(bufnr, startup.root_markers)
    end
  end
  return startup.root_dir
end

local function restart_unattached_buffers(buffers, old_ids)
  local resolved = vim.lsp.config[config.client_name]
  if type(resolved) ~= 'table' then
    return
  end
  local clients = oxstyle_clients()
  for bufnr, old_root in pairs(buffers) do
    if vim.api.nvim_buf_is_valid(bufnr) and not client_attached_to(clients, bufnr, old_ids) then
      local startup = vim.deepcopy(resolved)
      local root = vim.fs.normalize(resolve_startup_root(startup, bufnr, old_root) or '')
      vim.lsp.start(startup, {
        bufnr = bufnr,
        reuse_client = function(client)
          if old_ids[client.id] or client.name ~= config.client_name then
            return false
          end
          return vim.fs.normalize(client.root_dir or '') == root
        end,
      })
    end
  end
end

function M.create_commands()
  for _, spec in ipairs(command_specs) do
    if vim.fn.exists(':' .. spec.name) == 0 then
      vim.api.nvim_create_user_command(spec.name, spec.run, { desc = spec.desc })
    end
  end
end

function M.setup(opts)
  if opts ~= nil and type(opts) ~= 'table' then
    error('oxstyle.setup: opts must be a table or nil', 2)
  end
  M.create_commands()
  vim.lsp.config(config.client_name, config.build(opts))
  vim.lsp.enable(config.client_name)
end

function M.fix_all()
  vim.lsp.buf.code_action({
    context = {
      only = { config.fix_all_kind },
      diagnostics = {},
    },
    apply = true,
  })
end

function M.restart()
  local clients = oxstyle_clients()
  local buffers = {}
  local old_ids = {}
  for _, client in ipairs(clients) do
    old_ids[client.id] = true
    local root = type(client.root_dir) == 'string' and client.root_dir or nil
    if client.attached_buffers then
      for bufnr in pairs(client.attached_buffers) do
        buffers[bufnr] = root
      end
    end
  end
  for _, client in ipairs(clients) do
    client:stop()
  end
  vim.lsp.enable(config.client_name, false)
  vim.lsp.enable(config.client_name, true)
  -- Neovim 0.11.0 through 0.11.3 do not restart existing buffers from
  -- vim.lsp.enable(); start any buffers that are still unattached.
  restart_unattached_buffers(buffers, old_ids)
end

function M.lint_workspace(folder)
  local clients = oxstyle_clients()
  if #clients == 0 then
    return
  end
  local client = attached_client(clients) or clients[1]
  local workspace = folder or current_workspace_folder(client)
  local uri = vim.uri_from_fname(vim.fn.fnamemodify(workspace, ':p'))
  execute_command(config.command_lint_files, { uri }, { client })
end

function M.clear_problems()
  execute_command(config.command_clear_all_problems, {})
end

return M
