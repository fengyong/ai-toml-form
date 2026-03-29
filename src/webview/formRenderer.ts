/**
 * TOML Form Renderer - Generates HTML form from TomlDocumentModel
 *
 * Security: CSP, escapeHtml, data-* event delegation (no onclick injection)
 * Theme: All colors via var(--vscode-*) CSS variables
 */

import type { TomlDocumentModel, TomlFormEntry, TomlTableDescriptor } from '../types/index.js';

// ========== Public API ==========

export function generateFormHtml(model: TomlDocumentModel): string {
    const formContent = renderDocumentModel(model);

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
    <title>TOML Form Editor</title>
    <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            padding: 16px;
            padding-bottom: 56px;
            background: var(--vscode-editor-background, #1e1e1e);
            color: var(--vscode-editor-foreground, #cccccc);
            font-size: 13px;
            line-height: 1.5;
        }

        /* Toolbar */
        .toolbar {
            position: sticky;
            top: 0;
            z-index: 100;
            display: flex;
            gap: 8px;
            padding: 10px 12px;
            margin: -16px -16px 16px -16px;
            background: var(--vscode-editorGroupHeader-tabsBackground, #252526);
            border-bottom: 1px solid var(--vscode-panel-border, #3c3c3c);
        }
        .toolbar-title {
            flex: 1;
            font-weight: 600;
            font-size: 14px;
            line-height: 30px;
            color: var(--vscode-foreground, #cccccc);
        }

        /* Buttons */
        button {
            padding: 6px 14px;
            border: 1px solid var(--vscode-button-border, transparent);
            border-radius: 3px;
            cursor: pointer;
            font-size: 12px;
            font-family: inherit;
            transition: opacity 0.15s;
        }
        button:hover { opacity: 0.85; }
        button:active { opacity: 0.7; }
        .btn-primary {
            background: var(--vscode-button-background, #0e639c);
            color: var(--vscode-button-foreground, #ffffff);
        }
        .btn-secondary {
            background: var(--vscode-button-secondaryBackground, #3a3d41);
            color: var(--vscode-button-secondaryForeground, #cccccc);
        }

        /* Sections (Tables) */
        .section {
            margin-bottom: 16px;
            border: 1px solid var(--vscode-panel-border, #3c3c3c);
            border-radius: 4px;
            overflow: hidden;
        }
        .section-header {
            display: flex;
            align-items: center;
            padding: 8px 12px;
            background: var(--vscode-sideBarSectionHeader-background, #2d2d2d);
            cursor: pointer;
            user-select: none;
            gap: 6px;
        }
        .section-header:hover {
            background: var(--vscode-list-hoverBackground, #2a2d2e);
        }
        .section-arrow {
            font-size: 10px;
            transition: transform 0.15s;
            color: var(--vscode-foreground, #cccccc);
        }
        .section-arrow.collapsed { transform: rotate(-90deg); }
        .section-title {
            font-weight: 600;
            font-size: 13px;
            color: var(--vscode-sideBarSectionHeader-foreground, #cccccc);
        }
        .section-comment {
            font-size: 11px;
            color: var(--vscode-descriptionForeground, #8b8b8b);
            margin-left: 8px;
            font-style: italic;
        }
        .section-body {
            padding: 12px;
        }
        .section-body.collapsed { display: none; }

        /* Fields */
        .field {
            display: grid;
            grid-template-columns: 180px 1fr;
            align-items: start;
            gap: 8px;
            padding: 6px 0;
            border-bottom: 1px solid var(--vscode-panel-border, #2d2d2d);
        }
        .field:last-child { border-bottom: none; }
        .field-label {
            font-weight: 500;
            padding-top: 6px;
            color: var(--vscode-foreground, #cccccc);
            word-break: break-all;
        }
        .field-type {
            font-size: 10px;
            font-weight: normal;
            color: var(--vscode-descriptionForeground, #8b8b8b);
            margin-left: 4px;
        }
        .field-comment {
            font-size: 11px;
            color: var(--vscode-descriptionForeground, #6a9955);
            grid-column: 1 / -1;
            padding-left: 188px;
            margin-top: -4px;
        }
        .field-readonly {
            padding: 6px 10px;
            background: var(--vscode-input-background, #3c3c3c);
            border: 1px solid var(--vscode-input-border, #4d4d4d);
            border-radius: 3px;
            color: var(--vscode-disabledForeground, #6b6b6b);
            font-family: 'Consolas', 'Monaco', monospace;
            font-size: 12px;
            white-space: pre-wrap;
            word-break: break-all;
        }

        /* Inputs */
        input[type="text"],
        input[type="number"],
        input[type="email"],
        input[type="url"],
        input[type="date"],
        input[type="time"],
        input[type="datetime-local"],
        textarea,
        select {
            width: 100%;
            padding: 5px 8px;
            border: 1px solid var(--vscode-input-border, #4d4d4d);
            background: var(--vscode-input-background, #3c3c3c);
            color: var(--vscode-input-foreground, #cccccc);
            border-radius: 3px;
            font-size: 13px;
            font-family: inherit;
            outline: none;
        }
        input:focus, textarea:focus, select:focus {
            border-color: var(--vscode-focusBorder, #007fd4);
        }
        input[type="color"] {
            width: 60px;
            height: 30px;
            padding: 2px;
            cursor: pointer;
        }
        input[type="checkbox"] {
            width: 18px;
            height: 18px;
            margin-top: 5px;
            cursor: pointer;
            accent-color: var(--vscode-checkbox-background, #0e639c);
        }
        textarea {
            min-height: 60px;
            resize: vertical;
            font-family: 'Consolas', 'Monaco', monospace;
            font-size: 12px;
        }

        /* Array */
        .array-container {
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        .array-item {
            display: flex;
            gap: 6px;
            align-items: center;
        }
        .array-item input {
            flex: 1;
        }
        .array-item-index {
            font-size: 11px;
            color: var(--vscode-descriptionForeground, #8b8b8b);
            min-width: 20px;
            text-align: right;
        }

        /* Status bar */
        .status-bar {
            position: fixed;
            bottom: 0;
            left: 0;
            right: 0;
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 4px 16px;
            background: var(--vscode-statusBar-background, #007acc);
            color: var(--vscode-statusBar-foreground, #ffffff);
            font-size: 12px;
            z-index: 100;
        }
        .status-modified {
            background: var(--vscode-statusBar-debuggingBackground, #cc6633);
        }

        /* Empty state */
        .empty-state {
            text-align: center;
            padding: 40px;
            color: var(--vscode-descriptionForeground, #8b8b8b);
        }

        /* Responsive */
        @media (max-width: 500px) {
            .field {
                grid-template-columns: 1fr;
            }
            .field-comment {
                padding-left: 0;
            }
        }
    </style>
</head>
<body>
    <div class="toolbar">
        <span class="toolbar-title">TOML Form Editor</span>
        <button class="btn-secondary" data-action="collapse-all">Collapse All</button>
        <button class="btn-secondary" data-action="expand-all">Expand All</button>
        <button class="btn-primary" data-action="save">Save</button>
    </div>

    <div id="form-container">
        ${formContent}
    </div>

    <div class="status-bar" id="status-bar">
        <span id="status-text">Ready</span>
        <span id="status-changes">0 changes</span>
    </div>

    <script>
        (function() {
            const vscode = acquireVsCodeApi();
            let changeCount = 0;

            // ========== Event Delegation ==========

            document.addEventListener('click', function(e) {
                const target = e.target;

                // Section collapse/expand
                const header = target.closest('.section-header');
                if (header) {
                    const body = header.nextElementSibling;
                    const arrow = header.querySelector('.section-arrow');
                    if (body && arrow) {
                        body.classList.toggle('collapsed');
                        arrow.classList.toggle('collapsed');
                    }
                    return;
                }

                // Toolbar actions
                const actionBtn = target.closest('[data-action]');
                if (actionBtn) {
                    const action = actionBtn.dataset.action;
                    if (action === 'save') {
                        vscode.postMessage({ type: 'requestSave' });
                    } else if (action === 'collapse-all') {
                        document.querySelectorAll('.section-body').forEach(b => b.classList.add('collapsed'));
                        document.querySelectorAll('.section-arrow').forEach(a => a.classList.add('collapsed'));
                    } else if (action === 'expand-all') {
                        document.querySelectorAll('.section-body').forEach(b => b.classList.remove('collapsed'));
                        document.querySelectorAll('.section-arrow').forEach(a => a.classList.remove('collapsed'));
                    }
                    return;
                }
            });

            // Field value changes
            document.addEventListener('change', function(e) {
                const target = e.target;
                const pathAttr = target.dataset.path;
                if (!pathAttr) return;

                const path = JSON.parse(pathAttr);
                let newValue;

                if (target.type === 'checkbox') {
                    newValue = target.checked;
                } else if (target.type === 'number') {
                    newValue = target.step === '1' ? parseInt(target.value, 10) : parseFloat(target.value);
                    if (isNaN(newValue)) newValue = 0;
                } else {
                    newValue = target.value;
                }

                vscode.postMessage({ type: 'valueChanged', path: path, newValue: newValue });

                changeCount++;
                updateStatusBar();
            });

            // ========== Status Bar ==========

            function updateStatusBar() {
                const bar = document.getElementById('status-bar');
                const changesEl = document.getElementById('status-changes');
                if (changeCount > 0) {
                    bar.classList.add('status-modified');
                    changesEl.textContent = changeCount + ' change' + (changeCount > 1 ? 's' : '');
                } else {
                    bar.classList.remove('status-modified');
                    changesEl.textContent = '0 changes';
                }
            }

            // ========== Messages from Extension ==========

            window.addEventListener('message', function(e) {
                const msg = e.data;
                if (msg.type === 'saveSuccess') {
                    changeCount = 0;
                    updateStatusBar();
                    const statusText = document.getElementById('status-text');
                    statusText.textContent = 'Saved';
                    setTimeout(function() { statusText.textContent = 'Ready'; }, 2000);
                } else if (msg.type === 'error') {
                    const statusText = document.getElementById('status-text');
                    statusText.textContent = 'Error: ' + msg.message;
                }
            });

            // Notify extension that webview is ready
            vscode.postMessage({ type: 'ready' });
        })();
    </script>
</body>
</html>`;
}

// ========== Rendering Functions ==========

function renderDocumentModel(model: TomlDocumentModel): string {
    let html = '';

    // Root entries (before any [table])
    if (model.rootEntries.length > 0) {
        html += '<div class="section">';
        html += '<div class="section-header">';
        html += '<span class="section-arrow">&#9660;</span>';
        html += '<span class="section-title">Root</span>';
        html += '</div>';
        html += '<div class="section-body">';
        for (const entry of model.rootEntries) {
            html += renderField(entry);
        }
        html += '</div></div>';
    }

    // Tables
    for (const table of model.tables) {
        html += renderTable(table);
    }

    if (model.rootEntries.length === 0 && model.tables.length === 0) {
        html += '<div class="empty-state">Empty TOML file</div>';
    }

    return html;
}

function renderTable(table: TomlTableDescriptor): string {
    let html = '<div class="section">';

    // Header
    html += '<div class="section-header">';
    html += '<span class="section-arrow">&#9660;</span>';
    html += `<span class="section-title">[${escapeHtml(table.displayName)}]</span>`;
    if (table.headerComment) {
        // Show first line of header comment
        const firstLine = table.headerComment.split('\n')[0].replace(/^#\s*/, '');
        html += `<span class="section-comment">${escapeHtml(firstLine)}</span>`;
    }
    html += '</div>';

    // Body
    html += '<div class="section-body">';

    for (const entry of table.entries) {
        html += renderField(entry);
    }

    // Nested sub-tables rendered inline
    for (const sub of table.subTables) {
        html += renderTable(sub);
    }

    html += '</div></div>';
    return html;
}

function renderField(entry: TomlFormEntry): string {
    const pathJson = escapeHtml(JSON.stringify(entry.path));
    const label = escapeHtml(entry.key);
    const typeLabel = entry.type;

    let inputHtml: string;

    if (entry.readonly) {
        const displayValue = typeof entry.value === 'string'
            ? entry.value
            : JSON.stringify(entry.value);
        inputHtml = `<div class="field-readonly">${escapeHtml(String(displayValue))}</div>`;
    } else {
        inputHtml = renderInput(entry, pathJson);
    }

    let html = '<div class="field">';
    html += `<div class="field-label">${label}<span class="field-type">${typeLabel}</span></div>`;
    html += `<div>${inputHtml}</div>`;

    // Inline comment
    if (entry.comment) {
        const commentText = entry.comment.replace(/^#\s*/, '');
        html += `<div class="field-comment">${escapeHtml(commentText)}</div>`;
    }

    html += '</div>';
    return html;
}

function renderInput(entry: TomlFormEntry, pathJson: string): string {
    const value = entry.value;

    switch (entry.type) {
        case 'boolean':
            return `<input type="checkbox" data-path="${pathJson}" ${value ? 'checked' : ''}>`;

        case 'integer':
            return `<input type="number" step="1" data-path="${pathJson}" value="${escapeHtml(String(value ?? 0))}">`;

        case 'float':
            return `<input type="number" step="any" data-path="${pathJson}" value="${escapeHtml(String(value ?? 0))}">`;

        case 'date': {
            const dateStr = value instanceof Date
                ? formatDateForInput(value)
                : String(value ?? '');
            return `<input type="date" data-path="${pathJson}" value="${escapeHtml(dateStr)}">`;
        }

        case 'time': {
            const timeStr = value instanceof Date
                ? formatTimeForInput(value)
                : String(value ?? '');
            return `<input type="time" step="1" data-path="${pathJson}" value="${escapeHtml(timeStr)}">`;
        }

        case 'datetime':
        case 'datetime-local': {
            const dtStr = value instanceof Date
                ? formatDateTimeForInput(value)
                : String(value ?? '');
            return `<input type="datetime-local" data-path="${pathJson}" value="${escapeHtml(dtStr)}">`;
        }

        case 'array': {
            if (!Array.isArray(value) || value.length === 0) {
                return '<div class="field-readonly">[]</div>';
            }
            return renderArrayInput(value, entry, pathJson);
        }

        case 'string':
        default: {
            const strVal = String(value ?? '');
            if (strVal.length > 80 || strVal.includes('\n')) {
                return `<textarea data-path="${pathJson}" rows="3">${escapeHtml(strVal)}</textarea>`;
            }
            return `<input type="text" data-path="${pathJson}" value="${escapeHtml(strVal)}">`;
        }
    }
}

function renderArrayInput(arr: unknown[], entry: TomlFormEntry, pathJson: string): string {
    // For MVP: render arrays of primitives as comma-separated editable text
    // This avoids complexity of per-element path tracking
    const elemType = entry.elementType || 'string';

    if (elemType === 'string' || elemType === 'integer' || elemType === 'float') {
        const strVal = arr.map(v => String(v)).join(', ');
        return `<input type="text" data-path="${pathJson}" data-array-type="${elemType}" value="${escapeHtml(strVal)}" placeholder="comma-separated values">`;
    }

    // Complex arrays: show as readonly JSON
    return `<div class="field-readonly">${escapeHtml(JSON.stringify(arr, null, 2))}</div>`;
}

// ========== Date Formatting Helpers ==========

function formatDateForInput(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function formatTimeForInput(d: Date): string {
    const h = String(d.getHours()).padStart(2, '0');
    const m = String(d.getMinutes()).padStart(2, '0');
    const s = String(d.getSeconds()).padStart(2, '0');
    return `${h}:${m}:${s}`;
}

function formatDateTimeForInput(d: Date): string {
    return `${formatDateForInput(d)}T${formatTimeForInput(d)}`;
}

// ========== Security ==========

export function escapeHtml(str: string): string {
    if (typeof str !== 'string') return String(str);
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
