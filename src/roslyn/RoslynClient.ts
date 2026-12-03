import { ChildProcessWithoutNullStreams, spawn } from 'child_process';
import * as path from 'path';
import * as readline from 'readline';
import * as vscode from 'vscode';

export interface AnalyzeRule {
    name: string;
    method: string;
    argument: number;
    files: string[];
}

export interface AnalyzeRequest {
    projectPath: string;
    rules: AnalyzeRule[];
    unsavedFiles: UnsavedFile[];
}

export interface MethodMatch {
    ruleName: string;
    file: string;
    method: string;
    argumentIndex: number;
    value: string;
    start: number;
    length: number;
    line: number;
    column: number;
}

export interface AnalyzeResponse {
    matches: MethodMatch[];
}

export interface UnsavedFile {
    file: string;
    content: string;
}

export class RoslynClient implements vscode.Disposable {
    private process?: ChildProcessWithoutNullStreams;
    private output?: readline.Interface;

    private pendingRequests: Array<{
        resolve: (response: AnalyzeResponse) => void;
        reject: (error: Error) => void;
    }> = [];

    public constructor(
        private readonly extensionPath: string
    ) {}

    public start(): void {
        if (this.process) {
			return;
		}

        /* const dllPath = path.join(
            this.extensionPath,
            'roslyn',
            'JsonChecker.Roslyn',
            'bin',
            'Release',
            'net10.0',
            'JsonChecker.Roslyn.dll'
        ); */
		const dllPath = path.join(
			this.extensionPath,
			'server',
			'JsonChecker.Roslyn.dll'
		);

        this.process = spawn('dotnet', [dllPath], {
            stdio: ['pipe', 'pipe', 'pipe']
        });

        this.output = readline.createInterface({
            input: this.process.stdout
        });

        this.output.on('line', line => {
            const pending = this.pendingRequests.shift();

            if (!pending) {
                console.warn('[Json Checker] Unexpected Roslyn output:', line);
                return;
            }

            try {
                pending.resolve(JSON.parse(line) as AnalyzeResponse);
            }
            catch (error) {
                pending.reject(
                    error instanceof Error
                        ? error
                        : new Error(String(error))
                );
            }
        });

        this.process.stderr.on('data', data => {
            console.error(
                `[Roslyn] ${data.toString().trim()}`
            );
        });

        this.process.on('error', error => {
            this.rejectPending(error);
            this.process = undefined;
        });

        this.process.on('exit', code => {
            console.log(`[Json Checker] Roslyn exited with code ${code}`);

            this.rejectPending(
                new Error(`Roslyn process exited with code ${code}`)
            );

            this.process = undefined;
        });

        console.log('[Json Checker] Roslyn process started.');
    }

    public analyze(
        request: AnalyzeRequest
    ): Promise<AnalyzeResponse> {
        if (!this.process) {
            return Promise.reject(
                new Error('Roslyn process is not running.')
            );
        }

        return new Promise((resolve, reject) => {
            this.pendingRequests.push({ resolve, reject });

            this.process!.stdin.write(
                JSON.stringify(request) + '\n',
                error => {
                    if (!error) {
						return;
					}

                    const index = this.pendingRequests.findIndex(
                        pending => pending.resolve === resolve
                    );

                    if (index !== -1) {
                        this.pendingRequests.splice(index, 1);
                    }

                    reject(error);
                }
            );
        });
    }

    private rejectPending(error: Error): void {
        for (const pending of this.pendingRequests) {
            pending.reject(error);
        }

        this.pendingRequests = [];
    }

    public dispose(): void {
        this.output?.close();

        this.process?.kill();
        this.process = undefined;

        this.rejectPending(
            new Error('Roslyn client disposed.')
        );
    }
}