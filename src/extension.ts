/**
 * TOML Form Editor - Extension Entry Point
 *
 * Registers commands and handles activation.
 */

import * as vscode from 'vscode';
import { TomlEditorPanel } from './webview/tomlEditorPanel.js';

export function activate(context: vscode.ExtensionContext): void {
    const disposable = vscode.commands.registerCommand(
        'tomlFormEditor.openVisualEditor',
        async (uri?: vscode.Uri) => {
            // Resolve file URI: context menu URI → active editor URI
            const fileUri = uri ?? vscode.window.activeTextEditor?.document.uri;

            if (!fileUri) {
                vscode.window.showWarningMessage('No TOML file selected.');
                return;
            }

            // Verify it's a .toml file
            if (!fileUri.fsPath.endsWith('.toml')) {
                vscode.window.showWarningMessage('Selected file is not a TOML file.');
                return;
            }

            try {
                await TomlEditorPanel.create(context.extensionUri, fileUri);
            } catch (error) {
                const msg = error instanceof Error ? error.message : String(error);
                vscode.window.showErrorMessage(`Failed to open TOML editor: ${msg}`);
            }
        }
    );

    context.subscriptions.push(disposable);
}

export function deactivate(): void {
    // Nothing to clean up
}
