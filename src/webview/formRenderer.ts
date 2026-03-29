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

        /* === Type color palette (syntax-highlighting inspired) === */
        :root {
            --type-string: #ce9178;
            --type-integer: #b5cea8;
            --type-float: #4ec9b0;
            --type-boolean: #569cd6;
            --type-date: #d7ba7d;
            --type-time: #c586c0;
            --type-datetime: #dcdcaa;
            --type-datetime-local: #dcdcaa;
            --type-array: #9cdcfe;
            --type-string-bg: rgba(206,145,120,0.10);
            --type-integer-bg: rgba(181,206,168,0.10);
            --type-float-bg: rgba(78,201,176,0.10);
            --type-boolean-bg: rgba(86,156,214,0.10);
            --type-date-bg: rgba(215,186,125,0.10);
            --type-time-bg: rgba(197,134,192,0.10);
            --type-datetime-bg: rgba(220,220,170,0.10);
            --type-datetime-local-bg: rgba(220,220,170,0.10);
            --type-array-bg: rgba(156,220,254,0.10);
        }

        /* === Section color palette: 16 colors, dark theme === */
        .section-color-0  { border-left-color: #569cd6; background-color: rgba(86,156,214,0.04); }
        .section-color-1  { border-left-color: #4ec9b0; background-color: rgba(78,201,176,0.04); }
        .section-color-2  { border-left-color: #ce9178; background-color: rgba(206,145,120,0.04); }
        .section-color-3  { border-left-color: #c586c0; background-color: rgba(197,134,192,0.04); }
        .section-color-4  { border-left-color: #b5cea8; background-color: rgba(181,206,168,0.04); }
        .section-color-5  { border-left-color: #d7ba7d; background-color: rgba(215,186,125,0.04); }
        .section-color-6  { border-left-color: #9cdcfe; background-color: rgba(156,220,254,0.04); }
        .section-color-7  { border-left-color: #dcdcaa; background-color: rgba(220,220,170,0.04); }
        .section-color-8  { border-left-color: #6ab0de; background-color: rgba(106,176,222,0.04); }
        .section-color-9  { border-left-color: #d4976c; background-color: rgba(212,151,108,0.04); }
        .section-color-10 { border-left-color: #8bcd68; background-color: rgba(139,205,104,0.04); }
        .section-color-11 { border-left-color: #da70a0; background-color: rgba(218,112,160,0.04); }
        .section-color-12 { border-left-color: #70bfb0; background-color: rgba(112,191,176,0.04); }
        .section-color-13 { border-left-color: #c0a0e0; background-color: rgba(192,160,224,0.04); }
        .section-color-14 { border-left-color: #e0c080; background-color: rgba(224,192,128,0.04); }
        .section-color-15 { border-left-color: #80c8e0; background-color: rgba(128,200,224,0.04); }

        /* Section header inherits the border color from the section */
        .section-color-0  > .section-header { border-left-color: #569cd6; }
        .section-color-1  > .section-header { border-left-color: #4ec9b0; }
        .section-color-2  > .section-header { border-left-color: #ce9178; }
        .section-color-3  > .section-header { border-left-color: #c586c0; }
        .section-color-4  > .section-header { border-left-color: #b5cea8; }
        .section-color-5  > .section-header { border-left-color: #d7ba7d; }
        .section-color-6  > .section-header { border-left-color: #9cdcfe; }
        .section-color-7  > .section-header { border-left-color: #dcdcaa; }
        .section-color-8  > .section-header { border-left-color: #6ab0de; }
        .section-color-9  > .section-header { border-left-color: #d4976c; }
        .section-color-10 > .section-header { border-left-color: #8bcd68; }
        .section-color-11 > .section-header { border-left-color: #da70a0; }
        .section-color-12 > .section-header { border-left-color: #70bfb0; }
        .section-color-13 > .section-header { border-left-color: #c0a0e0; }
        .section-color-14 > .section-header { border-left-color: #e0c080; }
        .section-color-15 > .section-header { border-left-color: #80c8e0; }

        /* === Light theme overrides === */
        .vscode-light .section-color-0,
        body[data-vscode-theme-kind="vscode-light"] .section-color-0  { border-left-color: #2563a0; background-color: rgba(37,99,160,0.05); }
        .vscode-light .section-color-1,
        body[data-vscode-theme-kind="vscode-light"] .section-color-1  { border-left-color: #1a8a70; background-color: rgba(26,138,112,0.05); }
        .vscode-light .section-color-2,
        body[data-vscode-theme-kind="vscode-light"] .section-color-2  { border-left-color: #a0522d; background-color: rgba(160,82,45,0.05); }
        .vscode-light .section-color-3,
        body[data-vscode-theme-kind="vscode-light"] .section-color-3  { border-left-color: #9b4d8a; background-color: rgba(155,77,138,0.05); }
        .vscode-light .section-color-4,
        body[data-vscode-theme-kind="vscode-light"] .section-color-4  { border-left-color: #4e8a30; background-color: rgba(78,138,48,0.05); }
        .vscode-light .section-color-5,
        body[data-vscode-theme-kind="vscode-light"] .section-color-5  { border-left-color: #a08030; background-color: rgba(160,128,48,0.05); }
        .vscode-light .section-color-6,
        body[data-vscode-theme-kind="vscode-light"] .section-color-6  { border-left-color: #2080b0; background-color: rgba(32,128,176,0.05); }
        .vscode-light .section-color-7,
        body[data-vscode-theme-kind="vscode-light"] .section-color-7  { border-left-color: #8a8a30; background-color: rgba(138,138,48,0.05); }
        .vscode-light .section-color-8,
        body[data-vscode-theme-kind="vscode-light"] .section-color-8  { border-left-color: #3070a0; background-color: rgba(48,112,160,0.05); }
        .vscode-light .section-color-9,
        body[data-vscode-theme-kind="vscode-light"] .section-color-9  { border-left-color: #a06030; background-color: rgba(160,96,48,0.05); }
        .vscode-light .section-color-10,
        body[data-vscode-theme-kind="vscode-light"] .section-color-10 { border-left-color: #3a8a20; background-color: rgba(58,138,32,0.05); }
        .vscode-light .section-color-11,
        body[data-vscode-theme-kind="vscode-light"] .section-color-11 { border-left-color: #b03060; background-color: rgba(176,48,96,0.05); }
        .vscode-light .section-color-12,
        body[data-vscode-theme-kind="vscode-light"] .section-color-12 { border-left-color: #307060; background-color: rgba(48,112,96,0.05); }
        .vscode-light .section-color-13,
        body[data-vscode-theme-kind="vscode-light"] .section-color-13 { border-left-color: #7050a0; background-color: rgba(112,80,160,0.05); }
        .vscode-light .section-color-14,
        body[data-vscode-theme-kind="vscode-light"] .section-color-14 { border-left-color: #a08020; background-color: rgba(160,128,32,0.05); }
        .vscode-light .section-color-15,
        body[data-vscode-theme-kind="vscode-light"] .section-color-15 { border-left-color: #2090a0; background-color: rgba(32,144,160,0.05); }

        .vscode-light .section-color-0  > .section-header { border-left-color: #2563a0; }
        .vscode-light .section-color-1  > .section-header { border-left-color: #1a8a70; }
        .vscode-light .section-color-2  > .section-header { border-left-color: #a0522d; }
        .vscode-light .section-color-3  > .section-header { border-left-color: #9b4d8a; }
        .vscode-light .section-color-4  > .section-header { border-left-color: #4e8a30; }
        .vscode-light .section-color-5  > .section-header { border-left-color: #d7ba7d; }
        .vscode-light .section-color-6  > .section-header { border-left-color: #2080b0; }
        .vscode-light .section-color-7  > .section-header { border-left-color: #8a8a30; }
        .vscode-light .section-color-8  > .section-header { border-left-color: #3070a0; }
        .vscode-light .section-color-9  > .section-header { border-left-color: #a06030; }
        .vscode-light .section-color-10 > .section-header { border-left-color: #3a8a20; }
        .vscode-light .section-color-11 > .section-header { border-left-color: #b03060; }
        .vscode-light .section-color-12 > .section-header { border-left-color: #307060; }
        .vscode-light .section-color-13 > .section-header { border-left-color: #7050a0; }
        .vscode-light .section-color-14 > .section-header { border-left-color: #a08020; }
        .vscode-light .section-color-15 > .section-header { border-left-color: #2090a0; }

        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            padding: 16px;
            padding-bottom: 56px;
            background: var(--vscode-editor-background, #1e1e1e);
            color: var(--vscode-editor-foreground, #cccccc);
            font-size: 13px;
            line-height: 1.5;
        }

        /* === Toolbar === */
        .toolbar {
            position: sticky;
            top: 0;
            z-index: 100;
            display: flex;
            gap: 8px;
            align-items: center;
            padding: 10px 16px;
            margin: -16px -16px 16px -16px;
            background: linear-gradient(180deg, rgba(255,255,255,0.04) 0%, rgba(0,0,0,0.08) 100%);
            border-bottom: 1px solid rgba(255,255,255,0.06);
            box-shadow: 0 2px 8px rgba(0,0,0,0.3);
        }
        .toolbar-icon {
            font-size: 16px;
            margin-right: 4px;
            opacity: 0.7;
        }
        .toolbar-title {
            flex: 1;
            font-weight: 600;
            font-size: 14px;
            line-height: 30px;
            color: var(--vscode-foreground, #cccccc);
        }

        /* === Buttons === */
        button {
            padding: 6px 14px;
            border: 1px solid rgba(255,255,255,0.08);
            border-radius: 5px;
            cursor: pointer;
            font-size: 12px;
            font-family: inherit;
            transition: all 0.15s ease;
            box-shadow: 0 1px 3px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.06);
        }
        button:hover {
            filter: brightness(1.15);
            box-shadow: 0 2px 6px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.08);
        }
        button:active {
            transform: translateY(1px);
            box-shadow: 0 0px 2px rgba(0,0,0,0.2), inset 0 1px 2px rgba(0,0,0,0.15);
        }
        .btn-primary {
            background: linear-gradient(180deg, #1177bb 0%, #0e639c 100%);
            color: var(--vscode-button-foreground, #ffffff);
        }
        .btn-secondary {
            background: linear-gradient(180deg, #444749 0%, #3a3d41 100%);
            color: var(--vscode-button-secondaryForeground, #cccccc);
        }

        /* === Sections (Tables) === */
        .section {
            margin-bottom: 14px;
            border: 1px solid rgba(255,255,255,0.08);
            border-left: 3px solid #569cd6;
            border-radius: 8px;
            overflow: hidden;
            box-shadow: 0 2px 8px rgba(0,0,0,0.28), 0 1px 3px rgba(0,0,0,0.18);
            transition: box-shadow 0.2s ease, transform 0.15s ease;
        }
        .section:hover {
            box-shadow: 0 4px 16px rgba(0,0,0,0.38), 0 2px 6px rgba(0,0,0,0.22);
            transform: translateY(-1px);
        }
        .section-header {
            display: flex;
            align-items: center;
            padding: 10px 14px;
            background: linear-gradient(180deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.02) 100%);
            border-bottom: 1px solid rgba(255,255,255,0.06);
            cursor: pointer;
            user-select: none;
            gap: 8px;
            border-left: none;
        }
        .section-header:hover {
            background: linear-gradient(180deg, rgba(255,255,255,0.09) 0%, rgba(255,255,255,0.04) 100%);
        }
        .section-arrow {
            font-size: 10px;
            transition: transform 0.2s ease;
            color: var(--vscode-foreground, #cccccc);
            opacity: 0.6;
        }
        .section-arrow.collapsed { transform: rotate(-90deg); }
        .section-title {
            font-weight: 600;
            font-size: 13px;
            color: #dcdcaa;
            font-family: 'Consolas', 'Monaco', 'Fira Code', monospace;
            letter-spacing: 0.3px;
            text-shadow: 0 1px 2px rgba(0,0,0,0.3);
        }
        .section-badge {
            font-size: 10px;
            padding: 1px 6px;
            border-radius: 8px;
            background: rgba(86,156,214,0.15);
            color: #569cd6;
            margin-left: 4px;
            box-shadow: inset 0 1px 2px rgba(0,0,0,0.15);
        }
        .section-comment {
            font-size: 11px;
            color: #6a9955;
            margin-left: 8px;
            font-style: italic;
        }
        .section-body {
            padding: 8px 14px;
            background: linear-gradient(180deg, rgba(0,0,0,0.05) 0%, transparent 100%);
        }
        .section-body.collapsed { display: none; }
        /* Nested sections: inset shadow for depth */
        .section-body > .section {
            margin-top: 10px;
            box-shadow: inset 0 1px 3px rgba(0,0,0,0.12), 0 1px 4px rgba(0,0,0,0.2);
        }
        .section-body > .section:hover {
            box-shadow: inset 0 1px 3px rgba(0,0,0,0.12), 0 3px 10px rgba(0,0,0,0.3);
            transform: translateY(0);
        }

        /* === Light theme section overrides === */
        .vscode-light .section,
        body[data-vscode-theme-kind="vscode-light"] .section {
            border-color: rgba(0,0,0,0.10);
            box-shadow: 0 2px 8px rgba(0,0,0,0.10), 0 1px 3px rgba(0,0,0,0.06);
        }
        .vscode-light .section:hover,
        body[data-vscode-theme-kind="vscode-light"] .section:hover {
            box-shadow: 0 4px 16px rgba(0,0,0,0.14), 0 2px 6px rgba(0,0,0,0.08);
        }
        .vscode-light .section-header,
        body[data-vscode-theme-kind="vscode-light"] .section-header {
            background: linear-gradient(180deg, rgba(255,255,255,0.8) 0%, rgba(255,255,255,0.4) 100%);
            border-bottom-color: rgba(0,0,0,0.08);
        }
        .vscode-light .section-title,
        body[data-vscode-theme-kind="vscode-light"] .section-title {
            color: #795e26;
            text-shadow: none;
        }

        /* === Fields === */
        .field {
            display: grid;
            grid-template-columns: 200px 1fr;
            align-items: center;
            gap: 10px;
            padding: 7px 4px;
            border-radius: 4px;
            transition: background 0.12s ease;
        }
        .field:hover {
            background: rgba(255,255,255,0.025);
        }
        .field + .field {
            border-top: 1px solid rgba(255,255,255,0.04);
        }
        .field-label {
            display: flex;
            align-items: center;
            gap: 6px;
            font-weight: 500;
            color: #9cdcfe;
            word-break: break-all;
            font-family: 'Consolas', 'Monaco', 'Fira Code', monospace;
            font-size: 13px;
        }
        .field-type {
            display: inline-block;
            font-size: 9px;
            font-weight: 600;
            letter-spacing: 0.4px;
            text-transform: uppercase;
            padding: 1px 5px;
            border-radius: 3px;
            white-space: nowrap;
            flex-shrink: 0;
        }
        .field-type-string   { color: var(--type-string);   background: var(--type-string-bg); }
        .field-type-integer  { color: var(--type-integer);  background: var(--type-integer-bg); }
        .field-type-float    { color: var(--type-float);    background: var(--type-float-bg); }
        .field-type-boolean  { color: var(--type-boolean);  background: var(--type-boolean-bg); }
        .field-type-date     { color: var(--type-date);     background: var(--type-date-bg); }
        .field-type-time     { color: var(--type-time);     background: var(--type-time-bg); }
        .field-type-datetime { color: var(--type-datetime); background: var(--type-datetime-bg); }
        .field-type-datetime-local { color: var(--type-datetime-local); background: var(--type-datetime-local-bg); }
        .field-type-array    { color: var(--type-array);    background: var(--type-array-bg); }

        .field-comment {
            font-size: 11px;
            color: #6a9955;
            grid-column: 1 / -1;
            padding-left: 210px;
            margin-top: -2px;
            font-style: italic;
        }
        .field-comment::before {
            content: "// ";
            opacity: 0.5;
        }
        .field-readonly {
            padding: 5px 10px;
            background: rgba(255,255,255,0.03);
            border: 1px solid rgba(255,255,255,0.08);
            border-radius: 4px;
            color: var(--vscode-disabledForeground, #6b6b6b);
            font-family: 'Consolas', 'Monaco', monospace;
            font-size: 12px;
            white-space: pre-wrap;
            word-break: break-all;
        }

        /* === Inputs === */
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
            padding: 5px 10px;
            border: 1px solid rgba(255,255,255,0.10);
            border-top-color: rgba(0,0,0,0.20);
            background: linear-gradient(180deg, rgba(0,0,0,0.12) 0%, rgba(0,0,0,0.04) 100%);
            color: var(--vscode-input-foreground, #cccccc);
            border-radius: 4px;
            font-size: 13px;
            font-family: 'Consolas', 'Monaco', monospace;
            outline: none;
            box-shadow: inset 0 1px 3px rgba(0,0,0,0.2), 0 1px 0 rgba(255,255,255,0.04);
            transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }
        input:focus, textarea:focus, select:focus {
            border-color: var(--vscode-focusBorder, #007fd4);
            box-shadow: inset 0 1px 3px rgba(0,0,0,0.2), 0 0 0 1px var(--vscode-focusBorder, #007fd4), 0 0 8px rgba(14,99,156,0.2);
        }
        /* Color-tinted input values */
        input[type="text"]   { color: var(--type-string); }
        input[type="number"] { color: var(--type-integer); }
        input[type="date"]   { color: var(--type-date); }
        input[type="time"]   { color: var(--type-time); }
        input[type="datetime-local"] { color: var(--type-datetime); }
        textarea { color: var(--type-string); }

        input[type="color"] {
            width: 60px;
            height: 30px;
            padding: 2px;
            cursor: pointer;
        }
        /* Custom toggle switch for boolean */
        .toggle-wrapper {
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .toggle {
            position: relative;
            width: 38px;
            height: 20px;
            -webkit-appearance: none;
            appearance: none;
            background: rgba(255,255,255,0.12);
            border: none;
            border-radius: 10px;
            cursor: pointer;
            transition: background 0.2s ease, box-shadow 0.2s ease;
            outline: none;
            flex-shrink: 0;
            box-shadow: inset 0 1px 3px rgba(0,0,0,0.3), 0 1px 0 rgba(255,255,255,0.05);
        }
        .toggle::before {
            content: '';
            position: absolute;
            top: 2px;
            left: 2px;
            width: 16px;
            height: 16px;
            background: linear-gradient(180deg, #ccc 0%, #999 100%);
            border-radius: 50%;
            transition: all 0.2s ease;
            box-shadow: 0 1px 3px rgba(0,0,0,0.3);
        }
        .toggle:checked {
            background: var(--type-boolean);
            box-shadow: inset 0 1px 3px rgba(0,0,0,0.2), 0 0 6px rgba(86,156,214,0.3);
        }
        .toggle:checked::before {
            left: 20px;
            background: linear-gradient(180deg, #fff 0%, #e0e0e0 100%);
        }
        .toggle-label {
            font-size: 12px;
            font-family: 'Consolas', 'Monaco', monospace;
            color: var(--type-boolean);
            opacity: 0.8;
        }

        textarea {
            min-height: 60px;
            resize: vertical;
            font-family: 'Consolas', 'Monaco', monospace;
            font-size: 12px;
        }

        /* === Array === */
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
        input[data-array-type] {
            color: var(--type-array);
        }

        /* === Status bar === */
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
            transition: background 0.3s ease;
        }
        .status-modified {
            background: var(--vscode-statusBar-debuggingBackground, #cc6633);
        }

        /* === Empty state === */
        .empty-state {
            text-align: center;
            padding: 60px 40px;
            color: var(--vscode-descriptionForeground, #8b8b8b);
            font-size: 14px;
        }

        /* === Responsive === */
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
        <span class="toolbar-icon">&#9998;</span>
        <span class="toolbar-title">TOML Form Editor</span>
        <button class="btn-secondary" data-action="collapse-all">&#9661; Collapse</button>
        <button class="btn-secondary" data-action="expand-all">&#9651; Expand</button>
        <button class="btn-primary" data-action="save">&#10003; Save</button>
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
                    // Update toggle label
                    const label = target.parentElement && target.parentElement.querySelector('.toggle-label');
                    if (label) label.textContent = newValue ? 'true' : 'false';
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
    let colorIndex = 0;

    // Root entries (before any [table])
    if (model.rootEntries.length > 0) {
        const colorClass = `section-color-${colorIndex % 16}`;
        colorIndex++;
        html += `<div class="section ${colorClass}">`;
        html += '<div class="section-header">';
        html += '<span class="section-arrow">&#9660;</span>';
        html += '<span class="section-title">Root</span>';
        html += `<span class="section-badge">${model.rootEntries.length}</span>`;
        html += '</div>';
        html += '<div class="section-body">';
        for (const entry of model.rootEntries) {
            html += renderField(entry);
        }
        html += '</div></div>';
    }

    // Tables
    for (const table of model.tables) {
        html += renderTable(table, colorIndex);
        colorIndex++;
    }

    if (model.rootEntries.length === 0 && model.tables.length === 0) {
        html += '<div class="empty-state">Empty TOML file</div>';
    }

    return html;
}

function renderTable(table: TomlTableDescriptor, colorIndex: number): string {
    const colorClass = `section-color-${colorIndex % 16}`;
    let html = `<div class="section ${colorClass}">`;

    // Header
    html += '<div class="section-header">';
    html += '<span class="section-arrow">&#9660;</span>';
    html += `<span class="section-title">[${escapeHtml(table.displayName)}]</span>`;
    html += `<span class="section-badge">${table.entries.length}</span>`;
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

    // Nested sub-tables share parent color index base but offset
    let subIndex = colorIndex;
    for (const sub of table.subTables) {
        subIndex++;
        html += renderTable(sub, subIndex);
    }

    html += '</div></div>';
    return html;
}

function renderField(entry: TomlFormEntry): string {
    const pathJson = escapeHtml(JSON.stringify(entry.path));
    const label = escapeHtml(entry.key);
    const typeLabel = entry.type;
    const typeCssClass = `field-type-${typeLabel}`;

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
    html += `<div class="field-label">${label}<span class="field-type ${typeCssClass}">${typeLabel}</span></div>`;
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
            return `<div class="toggle-wrapper"><input type="checkbox" class="toggle" data-path="${pathJson}" ${value ? 'checked' : ''}><span class="toggle-label">${value ? 'true' : 'false'}</span></div>`;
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
