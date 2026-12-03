
import * as vscode from 'vscode';

import { CheckerConfig } from '../config/ConfigTypes';
import {
	AnalyzeResponse,
	AnalyzeRule,
	RoslynClient
} from '../roslyn/RoslynClient';
import { SourceScanner } from './SourceScanner';

export class MethodMatcher {
    public constructor(
        private readonly roslynClient: RoslynClient
    ) {}

    public async analyze(
        config: CheckerConfig,
        workspaceFolder: vscode.WorkspaceFolder
    ): Promise<AnalyzeResponse> {

        const projectPath = await this.findProjectPath(workspaceFolder);

        if (!projectPath) {
            throw new Error(
                'No C# project (.csproj) found in the workspace.'
            );
        }

        console.log(`[Json Checker] C# project: ${projectPath}`);

        const rules: AnalyzeRule[] = [];

        for (const rule of config.rules) {
            if (!rule.enabled){
				continue;
			}

            const files = await SourceScanner.scan(
                rule,
                workspaceFolder
            );

            console.log(
                `[Json Checker] Preparing ${files.length} file(s) for "${rule.name}".`
            );

			rules.push({
				name: rule.name,
				method: rule.source.method,
				argument: rule.source.argument,
				files: files.map(file => file.uri.fsPath)
			});
        }

        if (rules.length === 0) {
            return { matches: [] };
        }

        console.log('[Json Checker] Starting Roslyn analysis...');

		const unsavedFiles = vscode.workspace.textDocuments
			.filter(document =>
				document.languageId === 'csharp' &&
				document.uri.scheme === 'file'
			)
			.map(document => ({
				file: document.uri.fsPath,
				content: document.getText()
			}));

        const response = await this.roslynClient.analyze({
            projectPath,
            rules,
			unsavedFiles
        });

        console.log(
            `[Json Checker] Found ${response.matches.length} method match(es).`
        );

        return response;
    }

    private async findProjectPath(
        workspaceFolder: vscode.WorkspaceFolder
    ): Promise<string | undefined> {

        const projectFiles = await vscode.workspace.findFiles(
            new vscode.RelativePattern(workspaceFolder, '**/*.csproj'),
            '**/{bin,obj}/**',
            2
        );

        if (projectFiles.length === 0){
			return undefined;
		}

        if (projectFiles.length > 1) {
            throw new Error(
                'Multiple C# projects found. Only one project is currently supported.'
            );
        }

        return projectFiles[0].fsPath;
    }
}
