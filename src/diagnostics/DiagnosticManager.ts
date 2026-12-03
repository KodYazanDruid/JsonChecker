import * as path from 'path';
import * as vscode from 'vscode';

import { MissingKey } from '../scanner/KeyComparer';

interface DiagnosticEntry {
    match: MissingKey['matches'][number];
    key: string;
    files: Set<string>;
}

export class DiagnosticManager implements vscode.Disposable {

    private readonly collection: vscode.DiagnosticCollection;

    public constructor(
        private readonly projectDirectory: string
    ) {
        this.collection =
            vscode.languages.createDiagnosticCollection('json-checker');
    }

    public async update(missingKeys: MissingKey[]): Promise<void> {
        this.collection.clear();

        const grouped = new Map<string, Map<string, DiagnosticEntry>>();

        for (const missing of missingKeys) {
            for (const match of missing.matches) {
                const sourcePath = path.resolve(
                    this.projectDirectory,
                    match.file
                );

                const diagnosticId =
                    `${match.start}:${match.length}:${match.value}`;

                let fileDiagnostics = grouped.get(sourcePath);

                if (!fileDiagnostics) {
                    fileDiagnostics = new Map();
                    grouped.set(sourcePath, fileDiagnostics);
                }

                let entry = fileDiagnostics.get(diagnosticId);

                if (!entry) {
                    entry = {
                        match,
                        key: missing.key,
                        files: new Set()
                    };

                    fileDiagnostics.set(diagnosticId, entry);
                }

                entry.files.add(missing.file.relativePath);
            }
        }

        for (const [sourcePath, entries] of grouped) {
            try {
                const uri = vscode.Uri.file(sourcePath);
                const document =
                    await vscode.workspace.openTextDocument(uri);

                const diagnostics: vscode.Diagnostic[] = [];

                for (const entry of entries.values()) {
                    const start = document.positionAt(entry.match.start);
                    const end = document.positionAt(
                        entry.match.start + entry.match.length
                    );

                    const range = new vscode.Range(start, end);

                    const targetFiles = [...entry.files]
                        .map(file => `"${file}"`)
                        .join(', ');

                    const diagnostic = new vscode.Diagnostic(
                        range,
                        `Missing key "${entry.key}" in ${targetFiles}.`,
                        vscode.DiagnosticSeverity.Warning
                    );

                    diagnostic.source = 'Json Checker';
                    diagnostic.code = 'missing-key';

                    diagnostics.push(diagnostic);
                }

                this.collection.set(uri, diagnostics);

            } catch (error) {
                console.warn(
                    `[Json Checker] Could not create diagnostics for ${sourcePath}:`,
                    error
                );
            }
        }
    }

    public clear(): void {
        this.collection.clear();
    }

    public dispose(): void {
        this.collection.dispose();
    }
}