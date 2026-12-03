
import * as vscode from 'vscode';
import {
	CheckerConfig,
	CheckerRule
} from './ConfigTypes';

export class ConfigManager {
    private static readonly CONFIG_PATH = '.vscode/json-checker.json';

    private readonly output: vscode.OutputChannel;
    private readonly watchers: vscode.FileSystemWatcher[] = [];

    private config: CheckerConfig | undefined;

    private readonly configChangedEmitter =
        new vscode.EventEmitter<CheckerConfig | undefined>();

    public readonly onConfigChanged = this.configChangedEmitter.event;

    constructor() {
        this.output = vscode.window.createOutputChannel('Json Checker');
    }

    public get Config(): CheckerConfig | undefined {
        return this.config;
    }

    public async Initialize(): Promise<void> {
        const workspaceFolders = vscode.workspace.workspaceFolders;

        if (!workspaceFolders || workspaceFolders.length === 0) {
            this.Log('No workspace folder is open.');
            return;
        }

        for (const folder of workspaceFolders) {
            const watcher = vscode.workspace.createFileSystemWatcher(
                new vscode.RelativePattern(folder, ConfigManager.CONFIG_PATH)
            );

            watcher.onDidChange(() => this.Load(folder));
            watcher.onDidCreate(() => this.Load(folder));
            watcher.onDidDelete(() => this.Load(folder));

            this.watchers.push(watcher);

            await this.Load(folder);
        }
    }

    private async Load(folder: vscode.WorkspaceFolder): Promise<void> {
        const configUri = vscode.Uri.joinPath(
            folder.uri,
            ConfigManager.CONFIG_PATH
        );

        try {
            const content = await vscode.workspace.fs.readFile(configUri);
            const parsed: unknown = JSON.parse(
                Buffer.from(content).toString('utf-8')
            );

            if (!this.ValidateConfig(parsed)) {
                this.Log(`Invalid config: ${configUri.fsPath}`);
                this.SetConfig(undefined);
                return;
            }

            this.Log(`Config loaded: ${configUri.fsPath}`);
            this.SetConfig(parsed);
        }
        catch (error) {
            this.Log(`Failed to load config: ${String(error)}`);
            this.SetConfig(undefined);
        }
    }

    private ValidateConfig(value: unknown): value is CheckerConfig {
        if (!this.IsObject(value))
            return false;

        if (!Array.isArray(value.rules))
            return false;

        return value.rules.every(rule => this.ValidateRule(rule));
    }

    private ValidateRule(value: unknown): value is CheckerRule {
        if (!this.IsObject(value))
            return false;

        if (
            typeof value.name !== 'string' ||
            typeof value.enabled !== 'boolean' ||
            !this.IsObject(value.source) ||
            !this.IsObject(value.target) ||
            !this.IsObject(value.insert)
        ) {
            return false;
        }

        const source = value.source;
        const target = value.target;

        return (
            Array.isArray(source.include) &&
            source.include.every(item => typeof item === 'string') &&

            Array.isArray(source.exclude) &&
            source.exclude.every(item => typeof item === 'string') &&

            typeof source.method === 'string' &&
            source.method.length > 0 &&

            Number.isInteger(source.argument) &&
            source.argument >= 0 &&

            Array.isArray(target.files) &&
            target.files.every(item => typeof item === 'string') &&

            typeof target.path === 'string' &&
            Object.prototype.hasOwnProperty.call(value.insert, 'value')
        );
    }

    private IsObject(value: unknown): value is Record<string, any> {
        return (
            typeof value === 'object' &&
            value !== null &&
            !Array.isArray(value)
        );
    }

    private SetConfig(config: CheckerConfig | undefined): void {
        this.config = config;
        this.configChangedEmitter.fire(config);
    }

    private Log(message: string): void {
        this.output.appendLine(`[ConfigManager] ${message}`);
    }

    public dispose(): void {
        for (const watcher of this.watchers)
            watcher.dispose();

        this.watchers.length = 0;

        this.configChangedEmitter.dispose();
        this.output.dispose();
    }
}
