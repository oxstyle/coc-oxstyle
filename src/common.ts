import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  Executable,
  ExtensionContext,
  LanguageClient,
  LanguageClientOptions,
  OutputChannel,
  ServerOptions,
  commands,
  services,
  window,
  workspace,
} from "coc.nvim";

type Optional<T> = T | null;

export interface ClientConfig {
  name: string;
  languages: string[];
}

interface ServerCommand {
  command: string;
  args: string[];
}

const SERVER_ARGS = ["--lsp"];
const FIX_ALL_KIND = "source.fixAll.oxstyle";

function isJavaScriptModule(command: string): boolean {
  return /\.[cm]?js$/i.test(command);
}

function createServerCommand(command: string): ServerCommand {
  if (isJavaScriptModule(command)) {
    return { command: process.execPath, args: [command, ...SERVER_ARGS] };
  }
  return { command, args: SERVER_ARGS };
}

function findOnPath(name: string): Optional<string> {
  const pathValue = process.env.PATH ?? "";
  const separator = process.platform === "win32" ? ";" : ":";
  const extensions =
    process.platform === "win32"
      ? (process.env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean)
      : [""];
  for (const directory of pathValue.split(separator)) {
    if (!directory) continue;
    for (const extension of extensions) {
      const candidate = join(directory, `${name}${extension}`);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function findBinary(config: ClientConfig): Optional<ServerCommand> {
  const cfg = workspace.getConfiguration(config.name);
  const configured = cfg.get<string>("serverPath", "").trim();
  if (configured && existsSync(configured)) {
    return createServerCommand(configured);
  }

  const cli = join(workspace.root, "node_modules", "oxstyle", "src-js", "cli.js");
  if (existsSync(cli)) {
    return { command: process.execPath, args: [cli, ...SERVER_ARGS] };
  }

  const binName = process.platform === "win32" ? `${config.name}.cmd` : config.name;
  const bin = join(workspace.root, "node_modules", ".bin", binName);
  if (existsSync(bin)) {
    return createServerCommand(bin);
  }

  const onPath = findOnPath(config.name);
  return onPath ? createServerCommand(onPath) : null;
}

function createServerOptions({ command, args }: ServerCommand): ServerOptions {
  const run: Executable = {
    command,
    args,
    options: {
      env: {
        ...process.env,
        RUST_LOG: process.env.RUST_LOG || "info",
      },
    },
  };

  return {
    run,
    debug: run,
  };
}

function configurationSettings(section: string): Record<string, unknown> {
  return JSON.parse(JSON.stringify(workspace.getConfiguration(section)));
}

function createClient(
  config: ClientConfig,
  command: ServerCommand,
  outputChannel: OutputChannel,
): LanguageClient {
  const settings = configurationSettings(config.name);
  const documentSelector = config.languages.map((language) => ({
    language,
    scheme: "file",
  }));
  const clientOptions: LanguageClientOptions = {
    outputChannel,
    progressOnInitialization: true,
    documentSelector,
    initializationOptions: settings,
    formatterPriority: 1,
  };

  return new LanguageClient(config.name, config.name, createServerOptions(command), clientOptions);
}

function configureClient(config: ClientConfig, context: ExtensionContext, client: LanguageClient) {
  const section = config.name;
  const executeCommand = (command: string, args: unknown[]) =>
    client
      .sendRequest("workspace/executeCommand", { command, arguments: args })
      .catch((err) => client.error(`${command} failed`, err));

  context.subscriptions.push(
    commands.registerCommand(`${section}.restartServer`, async () => {
      if (!client) {
        await window.showErrorMessage(`${section} client not found`);
        return;
      }
      try {
        await client.restart();
        await window.showInformationMessage(`${section} server restarted.`);
      } catch (err) {
        client.error("Restarting client failed", err);
      }
    }),
    commands.registerCommand(`${section}.fixAll`, async () => {
      const document = workspace.getDocument(workspace.bufnr);
      if (!document) {
        return;
      }
      await executeCommand("oxstyle.applyAutoFix", [
        { uri: document.uri, version: document.version },
      ]);
    }),
    commands.registerCommand(`${section}.lintWorkspace`, async () => {
      await executeCommand("oxstyle.lintFiles", []);
    }),
    commands.registerCommand(`${section}.clearProblems`, async () => {
      await executeCommand("oxstyle.clearAllProblems", []);
    }),
  );

  context.subscriptions.push(
    workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration(section)) {
        return;
      }

      const settings = configurationSettings(section);
      void client.sendNotification("workspace/didChangeConfiguration", { settings });
    }),
  );

  context.subscriptions.push(
    workspace.onWillSaveTextDocument((event) => {
      if (!config.languages.includes(event.document.languageId)) {
        return;
      }
      const kinds = workspace
        .getConfiguration(section, event.document.uri)
        .get<string[]>("codeActionsOnSave", []);
      if (!kinds.includes(FIX_ALL_KIND)) {
        return;
      }
      event.waitUntil(
        client
          .sendRequest("workspace/executeCommand", {
            command: "oxstyle.applyAutoFix",
            arguments: [{ uri: event.document.uri, version: event.document.version }],
          })
          .catch((err) => client.error("codeActionsOnSave failed", err)),
      );
    }),
  );
}

export function createActivate(config: ClientConfig): (context: ExtensionContext) => Promise<void> {
  return async (context: ExtensionContext): Promise<void> => {
    const cfg = workspace.getConfiguration(config.name);
    const enable = cfg.get<boolean>("enable", true);
    if (!enable) {
      return;
    }

    const command = findBinary(config);
    if (!command) {
      await window.showWarningMessage(
        `oxstyle server not found. Install oxstyle or set ${config.name}.serverPath.`,
      );
      return;
    }

    const channel = window.createOutputChannel(config.name);

    context.subscriptions.push(
      commands.registerCommand(`${config.name}.showOutputChannel`, () => {
        channel.show();
      }),
    );

    const client = createClient(config, command, channel);
    configureClient(config, context, client);
    context.subscriptions.push(services.registerLanguageClient(client));
  };
}
