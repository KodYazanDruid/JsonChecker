import * as path from 'path';
import * as vscode from 'vscode';

import {
	applyEdits,
	findNodeAtLocation,
	modify,
	ParseError,
	parseTree
} from 'jsonc-parser';

import { MissingKey } from '../scanner/KeyComparer';

export class MissingKeyActionProvider implements vscode.CodeActionProvider {
	public static readonly focusCommand = 'json-checker.focusInsertedValue';

    public static readonly providedCodeActionKinds = [
        vscode.CodeActionKind.QuickFix
    ];

    private missingKeys: MissingKey[] = [];

    public constructor(
        private readonly projectDirectory: string
    ) {}

    public setMissingKeys(missingKeys: MissingKey[]): void {
        this.missingKeys = missingKeys;
    }

    public async provideCodeActions(
        document: vscode.TextDocument,
        range: vscode.Range,
        _context: vscode.CodeActionContext,
        _token: vscode.CancellationToken
    ): Promise<vscode.CodeAction[]> {

        const documentPath = path.resolve(document.uri.fsPath);

        const documentMatches = this.missingKeys.flatMap(missing =>
            missing.matches
                .filter(match => {
                    const sourcePath = path.resolve(
                        this.projectDirectory,
                        match.file
                    );

                    return this.samePath(sourcePath, documentPath);
                })
                .map(match => ({ missing, match }))
        );

        const actions: vscode.CodeAction[] = [];

        for (const { missing, match } of documentMatches) {
            const start = document.positionAt(match.start);
            const end = document.positionAt(match.start + match.length);
            const matchRange = new vscode.Range(start, end);

            if (!this.intersects(range, matchRange)) {
				continue;
			}

            const action = await this.createAction(missing);

            if (action) {
				actions.push(action);
			}
                
        }

        return actions;
    }

    private async createAction(
        missing: MissingKey
    ): Promise<vscode.CodeAction | undefined> {

        const targetDocument = await vscode.workspace.openTextDocument(
            missing.file.uri
        );

        const content = targetDocument.getText();
        const errors: ParseError[] = [];
        const root = parseTree(content, errors);

        if (!root || errors.length > 0) {
			return undefined;
		}

        const targetNode = findNodeAtLocation(
            root,
            missing.targetPath
        );

        if (!targetNode || targetNode.type !== 'object') {
			return undefined;
		}

        const fullPath = [
            ...missing.targetPath,
            missing.key
        ];

        // The key may have been added since the last scan.
        if (findNodeAtLocation(root, fullPath)) {
			return undefined;
		}     

        const edits = modify(
            content,
            fullPath,
            missing.insertValue,
            {
                formattingOptions: {
                    insertSpaces: true,
                    tabSize: 4
                }
            }
        );

        const updatedContent = applyEdits(content, edits);

        const action = new vscode.CodeAction(
            `Add "${missing.key}" to ${missing.file.relativePath}`,
            vscode.CodeActionKind.QuickFix
        );

        const workspaceEdit = new vscode.WorkspaceEdit();

        workspaceEdit.replace(
            targetDocument.uri,
            new vscode.Range(
                new vscode.Position(0, 0),
                targetDocument.positionAt(content.length)
            ),
            updatedContent
        );

		const updatedRoot = parseTree(updatedContent);

		const valueNode = updatedRoot
			? findNodeAtLocation(updatedRoot, fullPath)
			: undefined;

		let cursorOffset = updatedContent.length;

		if (valueNode) {
			cursorOffset = valueNode.type === 'string'
				? valueNode.offset + valueNode.length - 1
				: valueNode.offset + valueNode.length;
		}

        action.edit = workspaceEdit;

		action.command = {
			command: MissingKeyActionProvider.focusCommand,
			title: 'Focus inserted JSON value',
			arguments: [
				missing.file.uri.toString(),
				cursorOffset
			]
		};

        return action;
    }

    private intersects(
        requested: vscode.Range,
        match: vscode.Range
    ): boolean {

        if (requested.isEmpty) {
            return requested.start.isAfterOrEqual(match.start) &&
                requested.start.isBeforeOrEqual(match.end);
        }

        return requested.intersection(match) !== undefined;
    }

    private samePath(first: string, second: string): boolean {
        return first.localeCompare(
            second,
            undefined,
            { sensitivity: 'accent' }
        ) === 0;
    }
}