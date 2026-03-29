/**
 * TOML Patcher - Line-level text patching with comment preservation
 *
 * Strategy: Keep the original TOML text as source of truth. When values change,
 * find the exact line containing each key in the correct [table] context and
 * replace only the value portion, preserving everything else.
 */

import type { ValueChange, PatchResult, PatchError } from '../types/index.js';

// ========== Public API ==========

/**
 * Apply a list of value changes to the original TOML text.
 * Returns patched text with all comments and formatting preserved.
 */
export function applyChanges(originalText: string, changes: ValueChange[]): PatchResult {
    if (changes.length === 0) {
        return { patchedText: originalText, changeCount: 0, errors: [] };
    }

    // Build lookup map: dottedPath -> ValueChange
    const changeMap = new Map<string, ValueChange>();
    for (const change of changes) {
        changeMap.set(change.path.join('.'), change);
    }

    const lines = originalText.split(/\r?\n/);
    let currentTable = '';
    let appliedCount = 0;
    const errors: PatchError[] = [];

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const stripped = line.trim();

        // Skip empty lines and pure comments
        if (stripped === '' || stripped.startsWith('#')) continue;

        // Table header: [table]
        const tableMatch = stripped.match(/^\[([^\[\]]+)\]\s*(?:#.*)?$/);
        if (tableMatch) {
            currentTable = tableMatch[1].trim();
            continue;
        }

        // Key-value pair
        const kvMatch = line.match(/^(\s*(?:[A-Za-z0-9_\-"'.]+)\s*=\s*)/);
        if (!kvMatch) continue;

        // Extract key name from the prefix
        const keyMatch = kvMatch[1].match(/^(\s*)((?:[A-Za-z0-9_\-"'.]+))\s*=\s*/);
        if (!keyMatch) continue;

        const rawKey = keyMatch[2].replace(/^["']|["']$/g, '');
        const fullPath = currentTable ? `${currentTable}.${rawKey}` : rawKey;

        // Check if this key has a pending change
        const change = changeMap.get(fullPath);
        if (!change) continue;

        // Found a match - replace the value portion
        const prefix = kvMatch[1]; // "  key = " (preserves indentation and spacing)
        const afterPrefix = line.substring(prefix.length);

        // Split the remaining part into value and inline comment
        const { value: oldRawValue, comment: inlineComment } = splitValueAndComment(afterPrefix);

        // Determine original quoting style for strings
        const quoteStyle = detectQuoteStyle(oldRawValue.trim());

        // Serialize the new value
        const newRawValue = serializeTomlValue(change.newValue, quoteStyle);

        // Reconstruct the line
        if (inlineComment) {
            lines[i] = `${prefix}${newRawValue} ${inlineComment}`;
        } else {
            lines[i] = `${prefix}${newRawValue}`;
        }

        appliedCount++;
        changeMap.delete(fullPath);
    }

    // Any remaining changes in the map were not found
    for (const [path, change] of changeMap) {
        errors.push({ path: change.path, reason: `Key "${path}" not found in TOML text` });
    }

    // Preserve original line ending style
    const lineEnding = originalText.includes('\r\n') ? '\r\n' : '\n';
    const patchedText = lines.join(lineEnding);

    return { patchedText, changeCount: appliedCount, errors };
}

// ========== Value Serialization ==========

type QuoteStyle = 'double' | 'single' | 'none';

/**
 * Serialize a JS value to TOML value text.
 */
export function serializeTomlValue(value: unknown, quoteStyle: QuoteStyle = 'double'): string {
    if (typeof value === 'boolean') {
        return value ? 'true' : 'false';
    }

    if (typeof value === 'number') {
        if (Number.isNaN(value)) return 'nan';
        if (!Number.isFinite(value)) return value > 0 ? 'inf' : '-inf';
        // Ensure floats have decimal point if they are floats
        return String(value);
    }

    if (typeof value === 'string') {
        if (quoteStyle === 'single') {
            // Literal string: no escaping, just wrap in single quotes
            return `'${value}'`;
        }
        // Basic string: escape special characters
        return `"${escapeTomlString(value)}"`;
    }

    if (value instanceof Date) {
        return formatTomlDate(value);
    }

    if (Array.isArray(value)) {
        const items = value.map(v => serializeTomlValue(v));
        return `[${items.join(', ')}]`;
    }

    // Fallback: stringify as a basic string
    return `"${escapeTomlString(String(value))}"`;
}

/**
 * Escape special characters for TOML basic strings.
 */
function escapeTomlString(str: string): string {
    return str
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\n/g, '\\n')
        .replace(/\r/g, '\\r')
        .replace(/\t/g, '\\t');
}

/**
 * Format a Date for TOML output.
 * Tries to detect what sub-type it is from the value itself.
 */
function formatTomlDate(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    const ss = String(date.getSeconds()).padStart(2, '0');

    return `${y}-${m}-${d}T${hh}:${mm}:${ss}`;
}

// ========== Helpers ==========

/**
 * Detect the quoting style of a raw TOML value string.
 */
function detectQuoteStyle(rawValue: string): QuoteStyle {
    if (rawValue.startsWith("'")) return 'single';
    if (rawValue.startsWith('"')) return 'double';
    return 'none';
}

/**
 * Split value text from inline comment, respecting quoted strings.
 * (Same logic as in tomlParser, duplicated here to keep modules independent)
 */
function splitValueAndComment(text: string): { value: string; comment?: string } {
    let inSingleQuote = false;
    let inDoubleQuote = false;
    let inArray = 0;

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        const prev = i > 0 ? text[i - 1] : '';

        if (ch === '"' && !inSingleQuote && prev !== '\\') {
            inDoubleQuote = !inDoubleQuote;
        } else if (ch === "'" && !inDoubleQuote) {
            inSingleQuote = !inSingleQuote;
        } else if (ch === '[' && !inSingleQuote && !inDoubleQuote) {
            inArray++;
        } else if (ch === ']' && !inSingleQuote && !inDoubleQuote) {
            inArray = Math.max(0, inArray - 1);
        } else if (ch === '#' && !inSingleQuote && !inDoubleQuote && inArray === 0) {
            return {
                value: text.substring(0, i).trimEnd(),
                comment: text.substring(i),
            };
        }
    }

    return { value: text };
}
