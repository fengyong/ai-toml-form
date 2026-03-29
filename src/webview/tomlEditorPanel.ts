/**
 * TOML Editor Panel - Webview panel lifecycle management
 *
 * Non-singleton: each call creates a new panel instance.
 * All I/O via vscode.workspace.fs (async).
 */

import * as vscode from 'vscode';
import * as path from 'path';
import { parseTomlDocument } from '../core/tomlParser.js';
import { applyChanges } from '../core/tomlPatcher.js';
import { generateFormHtml } from './formRenderer.js';
import type { ValueChange, TomlDocumentModel, WebviewToExtMessage } from '../types/index.js';

export class TomlEditorPanel {
    private readonly _panel: vscode.WebviewPanel;
    private readonly _extensionUri: vscode.Uri;
    private readonly _fileUri: vscode.Uri;
    private _disposables: vscode.Disposable[] = [];

    private _originalText: string = '';
    private _model: TomlDocumentModel | undefined;
    private _pendingChanges: Map<string, ValueChange> = new Map();

    /**
     * Create a new editor panel for a TOML file.
     */
    static async create(extensionUri: vscode.Uri, fileUri: vscode.Uri): Promise<TomlEditorPanel> {
        const fileName = path.basename(fileUri.fsPath);

        const panel = vscode.window.createWebviewPanel(
            'tomlFormEditor',
            `TOML: ${fileName}`,
            vscode.ViewColumn.Beside,
            {
                enableScripts: true,
                retainContextWhenHidden: true,
                localResourceRoots: [extensionUri],
            }
        );

        const editor = new TomlEditorPanel(panel, extensionUri, fileUri);
        await editor._loadAndRender();
        return editor;
    }

    private constructor(
        panel: vscode.WebviewPanel,
        extensionUri: vscode.Uri,
        fileUri: vscode.Uri,
    ) {
        this._panel = panel;
        this._extensionUri = extensionUri;
        this._fileUri = fileUri;

        // Cleanup on dispose
        this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

        // Handle messages from webview
        this._panel.webview.onDidReceiveMessage(
            (msg: WebviewToExtMessage) => this._handleMessage(msg),
            null,
            this._disposables,
        );
    }

    // ========== Core Lifecycle ==========

    private async _loadAndRender(): Promise<void> {
        try {
            // Read file async
            const fileData = await vscode.workspace.fs.readFile(this._fileUri);
            this._originalText = new TextDecoder('utf-8').decode(fileData);

            // Parse
            this._model = parseTomlDocument(this._originalText);

            // Render
            this._panel.webview.html = generateFormHtml(this._model);
        } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            vscode.window.showErrorMessage(`Failed to load TOML file: ${msg}`);
            this._panel.webview.html = `<!DOCTYPE html><html><body>
                <p style="color:red;padding:20px;">Failed to parse TOML: ${msg}</p>
            </body></html>`;
        }
    }

    // ========== Message Handling ==========

    private async _handleMessage(msg: WebviewToExtMessage): Promise<void> {
        switch (msg.type) {
            case 'ready':
                // Webview is loaded, nothing special to do
                break;

            case 'valueChanged':
                this._handleValueChanged(msg.path, msg.newValue);
                break;

            case 'requestSave':
                await this._handleSave();
                break;
        }
    }

    private _handleValueChanged(pathArr: string[], newValue: unknown): void {
        const key = pathArr.join('.');

        // Handle array values encoded as comma-separated strings
        // (The form renderer encodes arrays as "val1, val2, val3")
        // This is checked via the original entry type
        const entry = this._findEntry(pathArr);
        if (entry && entry.type === 'array' && typeof newValue === 'string') {
            const elemType = entry.elementType || 'string';
            const parts = (newValue as string).split(',').map(s => s.trim()).filter(s => s !== '');
            if (elemType === 'integer') {
                newValue = parts.map(s => parseInt(s, 10)).filter(n => !isNaN(n));
            } else if (elemType === 'float') {
                newValue = parts.map(s => parseFloat(s)).filter(n => !isNaN(n));
            } else {
                newValue = parts;
            }
        }

        this._pendingChanges.set(key, { path: pathArr, newValue });

        // Update panel title to show dirty state
        const fileName = path.basename(this._fileUri.fsPath);
        this._panel.title = `TOML: ${fileName} *`;
    }

    private async _handleSave(): Promise<void> {
        if (this._pendingChanges.size === 0) {
            this._panel.webview.postMessage({ type: 'saveSuccess' });
            return;
        }

        try {
            const changes = Array.from(this._pendingChanges.values());
            const result = applyChanges(this._originalText, changes);

            if (result.errors.length > 0) {
                const errMsg = result.errors.map(e => `${e.path.join('.')}: ${e.reason}`).join('; ');
                vscode.window.showWarningMessage(`Some changes could not be applied: ${errMsg}`);
            }

            // Write to file
            const encoded = new TextEncoder().encode(result.patchedText);
            await vscode.workspace.fs.writeFile(this._fileUri, encoded);

            // Update internal state
            this._originalText = result.patchedText;
            this._pendingChanges.clear();

            // Re-parse and re-render to reflect saved state
            this._model = parseTomlDocument(this._originalText);
            this._panel.webview.html = generateFormHtml(this._model);

            // Restore title
            const fileName = path.basename(this._fileUri.fsPath);
            this._panel.title = `TOML: ${fileName}`;

            // Notify webview
            this._panel.webview.postMessage({ type: 'saveSuccess' });

            vscode.window.showInformationMessage(
                `Saved ${result.changeCount} change(s) to ${fileName}`
            );
        } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            vscode.window.showErrorMessage(`Failed to save: ${msg}`);
            this._panel.webview.postMessage({ type: 'error', message: msg });
        }
    }

    // ========== Helpers ==========

    private _findEntry(pathArr: string[]) {
        if (!this._model) return undefined;
        const dottedPath = pathArr.join('.');

        // Search root entries
        for (const e of this._model.rootEntries) {
            if (e.path.join('.') === dottedPath) return e;
        }

        // Search tables recursively
        const searchTable = (tables: typeof this._model.tables): typeof this._model.rootEntries[0] | undefined => {
            for (const t of tables) {
                for (const e of t.entries) {
                    if (e.path.join('.') === dottedPath) return e;
                }
                const found = searchTable(t.subTables);
                if (found) return found;
            }
            return undefined;
        };

        return searchTable(this._model.tables);
    }

    dispose(): void {
        this._panel.dispose();
        while (this._disposables.length) {
            const d = this._disposables.pop();
            if (d) d.dispose();
        }
    }
}
