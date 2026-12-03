import * as path from 'path';
import * as vscode from 'vscode';
import { ConfigManager } from './config/ConfigManager';
import { CheckerConfig } from './config/ConfigTypes';
import { DiagnosticManager } from './diagnostics/DiagnosticManager';
import { MissingKeyActionProvider } from './providers/MissingKeyCodeActionProvider';
import { TranslationDecorationProvider } from './providers/TranslationDecorationProvider';
import { RoslynClient } from './roslyn/RoslynClient';
import { JsonScanner } from './scanner/JsonScanner';
import { KeyComparer, MissingKey } from './scanner/KeyComparer';
import { MethodMatcher } from './scanner/MethodMatcher';

let analysisTimer: ReturnType<typeof setTimeout> | undefined;

export function activate(context: vscode.ExtensionContext) {
	let currentConfig: CheckerConfig | undefined;
    let analysisGeneration = 0;
	const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
	
	if (!workspaceFolder) {
		console.warn('[Json Checker] No workspace folder opened.');
		return;
	}

    const analyzeWorkspace = async () => {
        if (!currentConfig) {
			return;
		}

        const config = currentConfig;
        const currentGeneration = ++analysisGeneration;

        try {
			missingKeyActionProvider.setMissingKeys([]);
			diagnosticManager.clear();
			//translationDecorationProvider.clear();

			const response = await methodMatcher.analyze(config, workspaceFolder);

			if (currentGeneration !== analysisGeneration) {
				return;
			}

			const allMissingKeys: MissingKey[] = [];
			const translationsByRule = new Map<
				string,
				Map<string, unknown>
			>();

			for (const rule of config.rules) {
				if (!rule.enabled) {
					continue;
				}
				
				// Find matches belonging to this rule.
				const ruleMatches = response.matches.filter(
					match => match.ruleName === rule.name
				);

				// Scan target JSON files.
				const jsonResult = await JsonScanner.scan(
					rule,
					workspaceFolder
				);

				for (const issue of jsonResult.issues) {
					console.warn(
						`[Json Checker] ${issue.file}: ${issue.message}`
					);
				}

				if (jsonResult.files.length === 0) {
					console.warn(
						`[Json Checker] No valid JSON files found for "${rule.name}".`
					);
					continue;
				}

				if (rule.target.previewFile) {
					const previewPath = path.normalize(
						rule.target.previewFile
					);

					const previewFile = jsonResult.files.find(file =>
						path.normalize(file.relativePath) === previewPath
					);

					if (previewFile) {
						translationsByRule.set(
							rule.name,
							previewFile.values
						);
					} else {
						console.warn(
							`[Json Checker] Preview file "${rule.target.previewFile}" was not found for "${rule.name}".`
						);
					}
				}

				// Compare source keys with JSON keys.
				const missingKeys = KeyComparer.compare(
					ruleMatches,
					jsonResult.files,
					rule.target.path,
					rule.insert.value
				);

				allMissingKeys.push(...missingKeys);
			}

			missingKeyActionProvider.setMissingKeys(allMissingKeys);
			await diagnosticManager.update(allMissingKeys);

			if (currentGeneration !== analysisGeneration) {
				return;
			}

			console.log(
				`[Json Checker] Found ${allMissingKeys.length} missing key(s).`
			);

			translationDecorationProvider.setTranslations(
				response.matches,
				translationsByRule
			);
		} catch (error) {
			if (currentGeneration !== analysisGeneration) {
				return;
			}

			console.error(
				'[Json Checker] Analysis failed:',
				error
			);
		}
    };

    const configManager = new ConfigManager();
    const roslynClient = new RoslynClient(context.extensionPath);
    const methodMatcher = new MethodMatcher(roslynClient);
	const missingKeyActionProvider = new MissingKeyActionProvider(workspaceFolder.uri.fsPath);
	const diagnosticManager = new DiagnosticManager(workspaceFolder.uri.fsPath);
	const translationDecorationProvider = new TranslationDecorationProvider(workspaceFolder.uri.fsPath);
	
	context.subscriptions.push(
		configManager,
		roslynClient,
		vscode.languages.registerCodeActionsProvider(
			{ language: 'csharp' },
			missingKeyActionProvider,
			{
				providedCodeActionKinds:
					MissingKeyActionProvider.providedCodeActionKinds
			}
		),
		diagnosticManager,
		translationDecorationProvider
	);

	roslynClient.start();

	context.subscriptions.push(
		configManager.onConfigChanged(async config => {
			currentConfig = config;

			if (!config) {
				analysisGeneration++;

				missingKeyActionProvider.setMissingKeys([]);
				diagnosticManager.clear();
				translationDecorationProvider.clear();

				console.warn(
					'[Json Checker] Configuration is unavailable.'
				);

				return;
			}

			await analyzeWorkspace();
		})
	);

	context.subscriptions.push({
		dispose: () => {
			if (analysisTimer) {
				clearTimeout(analysisTimer);
				analysisTimer = undefined;
			}
		}
	});

	context.subscriptions.push(
        vscode.workspace.onDidChangeTextDocument(event => {
            if (event.document.languageId !== 'csharp' &&
				event.document.languageId !== 'json' &&
				event.document.languageId !== 'jsonc') {
				return;
			}
            if (event.document.uri.scheme !== 'file') {
				return;
			}

			analysisGeneration++;

            if (analysisTimer) {
                clearTimeout(analysisTimer);
            }

            analysisTimer = setTimeout(() => {
                void analyzeWorkspace();
            }, 300);
        })
    );


	context.subscriptions.push(
		vscode.commands.registerCommand(
			MissingKeyActionProvider.focusCommand,
			async (uriString: string, offset: number) => {

				const uri = vscode.Uri.parse(uriString);
				const document = await vscode.workspace.openTextDocument(uri);

				const editor = await vscode.window.showTextDocument(
					document,
					{
						preview: false,
						preserveFocus: false
					}
				);

				const safeOffset = Math.max(
					0,
					Math.min(offset, document.getText().length)
				);

				const position = document.positionAt(safeOffset);

				editor.selection = new vscode.Selection(
					position,
					position
				);

				editor.revealRange(
					new vscode.Range(position, position),
					vscode.TextEditorRevealType.InCenterIfOutsideViewport
				);
			}
		)
	);

    void configManager.Initialize();
}

export function deactivate() {
	if (analysisTimer) {
		clearTimeout(analysisTimer);
	}
}
