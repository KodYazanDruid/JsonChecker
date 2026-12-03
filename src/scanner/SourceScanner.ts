
import fg from 'fast-glob';
import * as vscode from 'vscode';

import { CheckerRule } from '../config/ConfigTypes';

export interface ScannedSourceFile {
    uri: vscode.Uri;
    relativePath: string;
    content: string;
}

export class SourceScanner {
    public static async scan(
        rule: CheckerRule,
        workspaceFolder: vscode.WorkspaceFolder
    ): Promise<ScannedSourceFile[]> {

        const { include, exclude } = rule.source;

        if (include.length === 0) {
            console.warn(
                `[Json Checker] Rule "${rule.name}" has no include patterns.`
            );

            return [];
        }

        const rootPath = workspaceFolder.uri.fsPath;

        console.log(`[Json Checker] Scanning rule: ${rule.name}`);

        // Find matching files.
        const filePaths = await fg(include, {
            cwd: rootPath,
            ignore: exclude,
            absolute: true,
            onlyFiles: true,
            unique: true,
            followSymbolicLinks: false
        });

        console.log(
            `[Json Checker] Found ${filePaths.length} source file(s).`
        );

        // Read file contents.
        const results = await Promise.all(
            filePaths.map(async filePath => {
                try {
                    const uri = vscode.Uri.file(filePath);
                    const content = await vscode.workspace.fs.readFile(uri);

                    const relativePath = vscode.workspace.asRelativePath(
                        uri,
                        false
                    );

                    /* console.log(
                        `[Json Checker] Scanning: ${relativePath}`
                    ); */

                    return {
                        uri,
                        relativePath,
                        content: Buffer.from(content).toString('utf-8')
                    };
                }
                catch (error) {
                    console.warn(
                        `[Json Checker] Failed to read file: ${filePath}`,
                        error
                    );

                    return undefined;
                }
            })
        );

        return results.filter(
            (file): file is ScannedSourceFile => file !== undefined
        );
    }
}
