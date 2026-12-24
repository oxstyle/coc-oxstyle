import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { join } from "node:path";

const mocks = vi.hoisted(() => {
  const configurationValues: Record<string, Record<string, unknown>> = {};
  const createdClients: MockLanguageClient[] = [];
  const registeredClients: MockLanguageClient[] = [];
  const registeredCommands: Array<{
    name: string;
    handler: (...args: unknown[]) => unknown;
  }> = [];
  const outputChannels: Array<{ name: string; show: ReturnType<typeof vi.fn> }> = [];
  const configurationListeners: Array<
    (event: { affectsConfiguration: (section: string) => boolean }) => void
  > = [];
  const willSaveListeners: Array<
    (event: {
      document: { uri: string; languageId: string; version: number };
      waitUntil: (thenable: Promise<unknown>) => void;
    }) => void
  > = [];
  let currentDocument: {
    uri: string;
    languageId: string;
    version: number;
  } | null = null;

  class MockLanguageClient {
    id: string;
    name: string;
    serverOptions: Record<string, unknown>;
    clientOptions: Record<string, unknown>;
    restart = vi.fn(async () => undefined);
    sendNotification = vi.fn();
    sendRequest = vi.fn(async (_method: string, _params: unknown) => null as unknown);
    error = vi.fn();

    constructor(
      id: string,
      name: string,
      serverOptions: Record<string, unknown>,
      clientOptions: Record<string, unknown>,
    ) {
      this.id = id;
      this.name = name;
      this.serverOptions = serverOptions;
      this.clientOptions = clientOptions;
      createdClients.push(this);
    }
  }

  const existsSync = vi.fn((_path: string) => false);

  const commands = {
    registerCommand: vi.fn((name: string, handler: (...args: unknown[]) => unknown) => {
      registeredCommands.push({ name, handler });
      return { dispose: vi.fn() };
    }),
  };

  const services = {
    registerLanguageClient: vi.fn((client: MockLanguageClient) => {
      registeredClients.push(client);
      return { dispose: vi.fn() };
    }),
  };

  const window = {
    createOutputChannel: vi.fn((name: string) => {
      const channel = { name, show: vi.fn() };
      outputChannels.push(channel);
      return channel;
    }),
    showErrorMessage: vi.fn(async () => undefined),
    showInformationMessage: vi.fn(async () => undefined),
    showWarningMessage: vi.fn(async () => undefined),
  };

  const workspace = {
    root: "/mock-workspace",
    bufnr: 1,
    getConfiguration: vi.fn((section: string) => {
      const values = configurationValues[section] ? { ...configurationValues[section] } : {};
      return {
        ...values,
        get<T>(key: string, fallback?: T): T {
          return key in values ? (values[key] as T) : (fallback as T);
        },
      };
    }),
    getDocument: vi.fn((_uri: number | string) => currentDocument),
    onDidChangeConfiguration: vi.fn(
      (listener: (event: { affectsConfiguration: (section: string) => boolean }) => void) => {
        configurationListeners.push(listener);
        return { dispose: vi.fn() };
      },
    ),
    onWillSaveTextDocument: vi.fn(
      (
        listener: (event: {
          document: { uri: string; languageId: string; version: number };
          waitUntil: (thenable: Promise<unknown>) => void;
        }) => void,
      ) => {
        willSaveListeners.push(listener);
        return { dispose: vi.fn() };
      },
    ),
  };

  function reset() {
    for (const key of Object.keys(configurationValues)) {
      delete configurationValues[key];
    }

    configurationValues["oxstyle"] = {
      enable: true,
      serverPath: "",
      run: "onType",
      codeActionsOnSave: [],
    };

    createdClients.length = 0;
    registeredClients.length = 0;
    registeredCommands.length = 0;
    outputChannels.length = 0;
    configurationListeners.length = 0;
    willSaveListeners.length = 0;
    currentDocument = null;

    existsSync.mockReset();
    existsSync.mockImplementation((_path: string) => false);

    workspace.getDocument.mockClear();
    commands.registerCommand.mockClear();
    services.registerLanguageClient.mockClear();
    window.createOutputChannel.mockClear();
    window.showErrorMessage.mockClear();
    window.showInformationMessage.mockClear();
    window.showWarningMessage.mockClear();
    workspace.getConfiguration.mockClear();
    workspace.onDidChangeConfiguration.mockClear();
    workspace.onWillSaveTextDocument.mockClear();
  }

  return {
    configurationValues,
    createdClients,
    registeredClients,
    registeredCommands,
    outputChannels,
    configurationListeners,
    willSaveListeners,
    existsSync,
    commands,
    services,
    window,
    workspace,
    MockLanguageClient,
    reset,
    setCurrentDocument(document: typeof currentDocument) {
      currentDocument = document;
    },
  };
});

vi.mock("node:fs", () => ({
  existsSync: mocks.existsSync,
}));

vi.mock("coc.nvim", () => ({
  LanguageClient: mocks.MockLanguageClient,
  commands: mocks.commands,
  services: mocks.services,
  window: mocks.window,
  workspace: mocks.workspace,
}));

const workspaceCli = join("/mock-workspace", "node_modules", "oxstyle", "src-js", "cli.js");
const workspaceBin = join(
  "/mock-workspace",
  "node_modules",
  ".bin",
  process.platform === "win32" ? "oxstyle.cmd" : "oxstyle",
);

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  mocks.reset();
});

describe("extension activation", () => {
  it("registers the oxstyle client with initialization options and commands", async () => {
    mocks.configurationValues["oxstyle"] = {
      enable: true,
      serverPath: "",
      run: "onSave",
      validate: ["css", "scss"],
      codeActionsOnSave: [],
    };
    mocks.existsSync.mockImplementation((path: string) => path === workspaceCli);

    const { activate } = await import("./index");
    const context = { subscriptions: [] as unknown[] };
    await activate(context as never);

    expect(mocks.createdClients).toHaveLength(1);
    expect(mocks.registeredClients).toHaveLength(1);
    expect(mocks.registeredCommands.map((command) => command.name)).toEqual([
      "oxstyle.showOutputChannel",
      "oxstyle.restartServer",
      "oxstyle.fixAll",
      "oxstyle.lintWorkspace",
      "oxstyle.clearProblems",
    ]);
    expect(context.subscriptions).toHaveLength(8);

    const [client] = mocks.createdClients;
    expect(client.name).toBe("oxstyle");
    expect(client.serverOptions).toMatchObject({
      run: {
        command: process.execPath,
        args: [workspaceCli, "--lsp"],
      },
    });
    expect(client.clientOptions).toMatchObject({
      documentSelector: [
        { language: "css", scheme: "file" },
        { language: "postcss", scheme: "file" },
        { language: "scss", scheme: "file" },
        { language: "less", scheme: "file" },
        { language: "sass", scheme: "file" },
        { language: "sugarss", scheme: "file" },
      ],
      formatterPriority: 1,
      initializationOptions: {
        enable: true,
        serverPath: "",
        run: "onSave",
        validate: ["css", "scss"],
        codeActionsOnSave: [],
      },
    });
  });

  it("prefers an explicit serverPath over the workspace package", async () => {
    mocks.configurationValues["oxstyle"] = {
      enable: true,
      serverPath: "/mock/bin/oxstyle",
    };
    mocks.existsSync.mockImplementation(
      (path: string) => path === "/mock/bin/oxstyle" || path === workspaceCli,
    );

    const { activate } = await import("./index");
    await activate({ subscriptions: [] as unknown[] } as never);

    const [client] = mocks.createdClients;
    expect(client.serverOptions).toMatchObject({
      run: { command: "/mock/bin/oxstyle", args: ["--lsp"] },
    });
  });

  it("runs a configured JavaScript module with the node executable", async () => {
    mocks.configurationValues["oxstyle"] = {
      enable: true,
      serverPath: "/mock/bin/oxstyle.js",
    };
    mocks.existsSync.mockImplementation((path: string) => path === "/mock/bin/oxstyle.js");

    const { activate } = await import("./index");
    await activate({ subscriptions: [] as unknown[] } as never);

    const [client] = mocks.createdClients;
    expect(client.serverOptions).toMatchObject({
      run: {
        command: process.execPath,
        args: ["/mock/bin/oxstyle.js", "--lsp"],
      },
    });
  });

  it("uses the workspace bin shim when the package CLI is absent", async () => {
    mocks.existsSync.mockImplementation((path: string) => path === workspaceBin);

    const { activate } = await import("./index");
    await activate({ subscriptions: [] as unknown[] } as never);

    const [client] = mocks.createdClients;
    expect(client.serverOptions).toMatchObject({
      run: { command: workspaceBin, args: ["--lsp"] },
    });
  });

  it("falls back to oxstyle on PATH", async () => {
    vi.stubEnv("PATH", "/mock/bin");
    mocks.existsSync.mockImplementation((path: string) =>
      path.toLowerCase().startsWith(join("/mock/bin", "oxstyle").toLowerCase()),
    );

    const { activate } = await import("./index");
    await activate({ subscriptions: [] as unknown[] } as never);

    const [client] = mocks.createdClients;
    expect(client.serverOptions).toMatchObject({
      run: { args: ["--lsp"] },
    });
    const run = (client.serverOptions as { run: { command: string } }).run;
    expect(run.command.toLowerCase().startsWith(join("/mock/bin", "oxstyle").toLowerCase())).toBe(
      true,
    );
  });

  it("skips activation for disabled clients", async () => {
    mocks.configurationValues["oxstyle"] = {
      enable: false,
      serverPath: "/mock/bin/oxstyle",
    };
    mocks.existsSync.mockImplementation((path: string) => path === "/mock/bin/oxstyle");

    const { createActivate } = await import("./common");
    const context = { subscriptions: [] as unknown[] };

    await createActivate({
      name: "oxstyle",
      languages: ["css"],
    })(context as never);

    expect(mocks.createdClients).toHaveLength(0);
    expect(mocks.registeredClients).toHaveLength(0);
    expect(mocks.registeredCommands).toHaveLength(0);
    expect(mocks.window.showWarningMessage).not.toHaveBeenCalled();
    expect(context.subscriptions).toHaveLength(0);
  });

  it("warns and skips activation when no server is found", async () => {
    const { createActivate } = await import("./common");
    const context = { subscriptions: [] as unknown[] };

    await createActivate({
      name: "oxstyle",
      languages: ["css"],
    })(context as never);

    expect(mocks.createdClients).toHaveLength(0);
    expect(mocks.registeredClients).toHaveLength(0);
    expect(mocks.window.showWarningMessage).toHaveBeenCalledWith(
      "oxstyle server not found. Install oxstyle or set oxstyle.serverPath.",
    );
    expect(context.subscriptions).toHaveLength(0);
  });
});

describe("client commands and events", () => {
  async function activateClient() {
    mocks.existsSync.mockImplementation((path: string) => path === workspaceCli);
    const { activate } = await import("./index");
    await activate({ subscriptions: [] as unknown[] } as never);
    return mocks.createdClients[0];
  }

  it("restarts the server and shows the output channel from commands", async () => {
    const client = await activateClient();
    const command = (name: string) =>
      mocks.registeredCommands.find((entry) => entry.name === name)!.handler;

    await command("oxstyle.restartServer")();
    expect(client.restart).toHaveBeenCalledTimes(1);
    expect(mocks.window.showInformationMessage).toHaveBeenCalledWith("oxstyle server restarted.");

    command("oxstyle.showOutputChannel")();
    expect(mocks.outputChannels[0].show).toHaveBeenCalledTimes(1);
  });

  it("sends applyAutoFix for the current document", async () => {
    const client = await activateClient();
    mocks.setCurrentDocument({
      uri: "file:///mock/a.css",
      languageId: "css",
      version: 7,
    });

    const handler = mocks.registeredCommands.find(
      (entry) => entry.name === "oxstyle.fixAll",
    )!.handler;
    await handler();

    expect(client.sendRequest).toHaveBeenCalledWith("workspace/executeCommand", {
      command: "oxstyle.applyAutoFix",
      arguments: [{ uri: "file:///mock/a.css", version: 7 }],
    });
  });

  it("sends workspace and clear commands to the server", async () => {
    const client = await activateClient();
    const command = (name: string) =>
      mocks.registeredCommands.find((entry) => entry.name === name)!.handler;

    await command("oxstyle.lintWorkspace")();
    expect(client.sendRequest).toHaveBeenCalledWith("workspace/executeCommand", {
      command: "oxstyle.lintFiles",
      arguments: [],
    });

    await command("oxstyle.clearProblems")();
    expect(client.sendRequest).toHaveBeenCalledWith("workspace/executeCommand", {
      command: "oxstyle.clearAllProblems",
      arguments: [],
    });
  });

  it("forwards updated settings to the server on configuration changes", async () => {
    const client = await activateClient();
    mocks.configurationValues["oxstyle"] = {
      enable: true,
      serverPath: "",
      run: "onSave",
      validate: ["css", "scss"],
    };

    const listener = mocks.configurationListeners[0];
    listener({ affectsConfiguration: (section) => section === "oxstyle" });
    expect(client.sendNotification).toHaveBeenCalledWith("workspace/didChangeConfiguration", {
      settings: {
        enable: true,
        serverPath: "",
        run: "onSave",
        validate: ["css", "scss"],
      },
    });

    listener({ affectsConfiguration: (section) => section === "other" });
    expect(client.sendNotification).toHaveBeenCalledTimes(1);
  });

  it.each([
    {
      name: "runs applyAutoFix on save when source.fixAll.oxstyle is configured and language matches",
      kinds: ["source.fixAll.oxstyle"],
      languageId: "css",
      expectRequest: true,
    },
    {
      name: "skips when codeActionsOnSave is empty",
      kinds: [],
      languageId: "css",
      expectRequest: false,
    },
    {
      name: "skips when language is not in the oxstyle document selector",
      kinds: ["source.fixAll.oxstyle"],
      languageId: "javascript",
      expectRequest: false,
    },
  ])("$name", async ({ kinds, languageId, expectRequest }) => {
    mocks.configurationValues["oxstyle"] = {
      enable: true,
      serverPath: "",
      codeActionsOnSave: kinds,
    };
    const client = await activateClient();
    const waited: Promise<unknown>[] = [];
    mocks.willSaveListeners[0]({
      document: { uri: "file:///mock/foo.css", languageId, version: 3 },
      waitUntil: (thenable) => {
        waited.push(Promise.resolve(thenable));
      },
    });
    await Promise.all(waited);

    if (expectRequest) {
      expect(client.sendRequest).toHaveBeenCalledWith("workspace/executeCommand", {
        command: "oxstyle.applyAutoFix",
        arguments: [{ uri: "file:///mock/foo.css", version: 3 }],
      });
    } else {
      expect(client.sendRequest).not.toHaveBeenCalled();
    }
  });
});
