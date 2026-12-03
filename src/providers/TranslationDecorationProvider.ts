import * as path from 'path';
import * as vscode from 'vscode';

import { MethodMatch } from '../roslyn/RoslynClient';

export class TranslationDecorationProvider
    implements vscode.Disposable {

    private readonly decorationType: vscode.TextEditorDecorationType;
	private readonly editorChangeListener: vscode.Disposable;

    private matches: MethodMatch[] = [];

    private translationsByRule = new Map<
        string,
        Map<string, unknown>
    >();

    public constructor(
        private readonly projectDirectory: string
    ) {
        this.decorationType = vscode.window.createTextEditorDecorationType({
            after: {
                color: '#C5C5C5',
                backgroundColor: '#383838',
                margin: '0 0 0 8px',
                textDecoration: 'none'
            },
            rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed
        });

        this.editorChangeListener =
			vscode.window.onDidChangeVisibleTextEditors(() => {
				this.refresh();
			});
    }

    public setTranslations(
        matches: MethodMatch[],
        translationsByRule: Map<string, Map<string, unknown>>
    ): void {
        this.matches = matches;
        this.translationsByRule = translationsByRule;

        this.refresh();
    }

    public clear(): void {
        this.matches = [];
        this.translationsByRule.clear();

        this.refresh();
    }

    private refresh(): void {
        for (const editor of vscode.window.visibleTextEditors) {
            if (editor.document.languageId !== 'csharp') {
                editor.setDecorations(this.decorationType, []);
                continue;
            }

            const documentPath = path.resolve(
                editor.document.uri.fsPath
            );

            const decorations: vscode.DecorationOptions[] = [];

            for (const match of this.matches) {
                const matchPath = path.resolve(
                    this.projectDirectory,
                    match.file
                );

                if (!this.samePath(documentPath, matchPath)) {
					continue;
				}

                const translations = this.translationsByRule.get(
                    match.ruleName
                );

                if (!translations) {
                    continue;
				}

                const translation = translations.get(match.value);

                // Only display string translations.
                if (typeof translation !== 'string' || translation.length === 0) {
					continue;
				}   

                const offset = match.start + match.length;

                if (offset > editor.document.getText().length) {
					continue;
				}

                const position = editor.document.positionAt(offset);

                decorations.push({
                    range: new vscode.Range(position, position),
                    renderOptions: {
                        after: {
                            contentText: ` ${translation} `,
                        }
                    }
                });
            }

            editor.setDecorations(
                this.decorationType,
                decorations
            );
        }
    }

    private samePath(first: string, second: string): boolean {
        return process.platform === 'win32'
            ? first.toLowerCase() === second.toLowerCase()
            : first === second;
    }

	public dispose(): void {
		this.editorChangeListener.dispose();
		this.decorationType.dispose();
	}
}