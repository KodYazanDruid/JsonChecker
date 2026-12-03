import fg from 'fast-glob';
import * as path from 'path';
import * as vscode from 'vscode';

import {
	getNodeValue,
	Node,
	ParseError,
	parseTree,
	printParseErrorCode
} from 'jsonc-parser';

import { CheckerRule } from '../config/ConfigTypes';

export interface ScannedJsonFile {
    uri: vscode.Uri;
    relativePath: string;
    keys: string[];
    values: Map<string, unknown>;
}

export interface JsonScanIssue {
    file: string;
    message: string;
}

export interface JsonScanResult {
    files: ScannedJsonFile[];
    issues: JsonScanIssue[];
}

export class JsonScanner {

    public static async scan(
        rule: CheckerRule,
        workspaceFolder: vscode.WorkspaceFolder
    ): Promise<JsonScanResult> {

        const result: JsonScanResult = {
            files: [],
            issues: []
        };

        const workspacePath = workspaceFolder.uri.fsPath;

        const filePaths = await fg(rule.target.files, {
            cwd: workspacePath,
            absolute: true,
            onlyFiles: true,
            unique: true
        });

        for (const filePath of filePaths) {
            const uri = vscode.Uri.file(filePath);
            const relativePath = path
                .relative(workspacePath, filePath)
                .replace(/\\/g, '/');

            try {
                const content = new TextDecoder().decode(
                    await vscode.workspace.fs.readFile(uri)
                );

                const errors: ParseError[] = [];
                const root = parseTree(content, errors);

                if (errors.length > 0) {
                    const messages = errors.map(error =>
                        printParseErrorCode(error.error)
                    );

                    result.issues.push({
                        file: relativePath,
                        message: `Invalid JSON: ${messages.join(', ')}`
                    });

                    continue;
                }

                if (!root) {
                    result.issues.push({
                        file: relativePath,
                        message: 'JSON file is empty.'
                    });

                    continue;
                }

                const targetNode = this.findTargetNode(
                    root,
                    rule.target.path
                );

                if (!targetNode || targetNode.type !== 'object') {
                    result.issues.push({
                        file: relativePath,
                        message: `Target path "${rule.target.path}" does not point to a JSON object.`
                    });

                    continue;
                }

				const values = this.getObjectValues(targetNode);

                result.files.push({
                    uri,
                    relativePath,
                    keys: [...values.keys()],
					values
                });

            } catch (error) {
                result.issues.push({
                    file: relativePath,
                    message: error instanceof Error
                        ? error.message
                        : String(error)
                });
            }
        }

        console.log(
            `[Json Checker] Scanned ${result.files.length} JSON file(s) for "${rule.name}".`
        );

        return result;
    }

    private static findTargetNode(
        root: Node,
        targetPath: string
    ): Node | undefined {

        const segments = targetPath
            .split('.')
            .filter(segment => segment.length > 0);

        let current: Node | undefined = root;

        for (const segment of segments) {
            if (!current || current.type !== 'object'){
				return undefined;
			}

            const properties: Node[] = current.children ?? [];

            const property = properties.find(node =>
                node.type === 'property' &&
                node.children?.[0]?.value === segment
            );

            current = property?.children?.[1];
        }

        return current;
    }

	private static getObjectValues(
		node: Node
	): Map<string, unknown> {

		const values = new Map<string, unknown>();

		if (node.type !== 'object') {
			return values;
		}

		for (const property of node.children ?? []) {
			if (property.type !== 'property') {
				continue;
			}

			const key = property.children?.[0]?.value;
			const valueNode = property.children?.[1];

			if (typeof key !== 'string' || !valueNode) {
				continue;
			}
				
			values.set(key, getNodeValue(valueNode));
		}

		return values;
	}
}