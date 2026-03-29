/**
 * TOML Parser - Wraps smol-toml with type detection and comment extraction
 */

import { parse as smolParse } from 'smol-toml';
import type {
    TomlFieldType,
    TomlFormEntry,
    TomlTableDescriptor,
    TomlDocumentModel,
    ScannedLine,
} from '../types/index.js';

// ========== Public API ==========

/**
 * Parse TOML text into a document model for form rendering.
 */
export function parseTomlDocument(text: string): TomlDocumentModel {
    // 1. Scan raw text to extract line metadata (comments, raw values, table context)
    const scannedLines = scanLines(text);

    // 2. Build a map of fullPath -> rawValue for type disambiguation
    const rawValueMap = new Map<string, string>();
    const commentMap = new Map<string, string>();
    for (const line of scannedLines) {
        if (line.type === 'key-value' && line.fullPath && line.rawValue !== undefined) {
            rawValueMap.set(line.fullPath, line.rawValue);
            if (line.comment) {
                commentMap.set(line.fullPath, line.comment);
            }
        }
    }

    // 3. Parse with smol-toml to get JS object
    const parsed = smolParse(text);

    // 4. Build document model by walking the parsed object
    const rootEntries: TomlFormEntry[] = [];
    const tables: TomlTableDescriptor[] = [];

    // Collect header comments for tables
    const tableHeaderComments = extractTableHeaderComments(scannedLines);

    for (const [key, value] of Object.entries(parsed)) {
        if (isPlainObject(value) && !Array.isArray(value) && !(value instanceof Date)) {
            // This is a table
            const table = buildTableDescriptor(
                [key], key, value as Record<string, unknown>,
                rawValueMap, commentMap, tableHeaderComments
            );
            tables.push(table);
        } else {
            // Root-level entry
            const entry = buildFormEntry(
                [key], key, value, rawValueMap, commentMap
            );
            rootEntries.push(entry);
        }
    }

    return { rootEntries, tables, originalText: text };
}

// ========== Line Scanner ==========

/**
 * Scan raw TOML text line by line, tracking table context.
 */
export function scanLines(text: string): ScannedLine[] {
    const lines = text.split(/\r?\n/);
    const results: ScannedLine[] = [];
    let currentTable = '';

    for (let i = 0; i < lines.length; i++) {
        const raw = lines[i];
        const stripped = raw.trim();

        // Empty line
        if (stripped === '') {
            results.push({ lineIndex: i, type: 'blank', tableContext: currentTable, raw });
            continue;
        }

        // Pure comment line
        if (stripped.startsWith('#')) {
            results.push({ lineIndex: i, type: 'comment', tableContext: currentTable, raw });
            continue;
        }

        // Table header: [table] or [table.subtable]
        // Skip array of tables [[...]] for MVP
        const tableMatch = stripped.match(/^\[([^\[\]]+)\]\s*(?:#.*)?$/);
        if (tableMatch) {
            currentTable = tableMatch[1].trim();
            const commentIdx = stripped.indexOf('#');
            const comment = commentIdx >= 0 ? stripped.substring(commentIdx) : undefined;
            results.push({
                lineIndex: i, type: 'table-header', tableContext: currentTable,
                comment, raw,
            });
            continue;
        }

        // Key-value pair: key = value  # optional comment
        const kvMatch = stripped.match(/^([A-Za-z0-9_\-"'.]+)\s*=\s*/);
        if (kvMatch) {
            const rawKey = kvMatch[1].replace(/^["']|["']$/g, '');
            const afterEquals = stripped.substring(kvMatch[0].length);
            const { value: rawValue, comment } = splitValueAndComment(afterEquals);
            const fullPath = currentTable ? `${currentTable}.${rawKey}` : rawKey;

            results.push({
                lineIndex: i, type: 'key-value', tableContext: currentTable,
                key: rawKey, fullPath, rawValue: rawValue.trim(), comment, raw,
            });
            continue;
        }

        // Unrecognized (multi-line continuation, etc.)
        results.push({ lineIndex: i, type: 'other', tableContext: currentTable, raw });
    }

    return results;
}

// ========== Comment-Aware Value Splitter ==========

/**
 * Split "value # comment" while respecting quoted strings.
 * Returns { value, comment } where comment includes the # prefix.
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

// ========== Type Detection ==========

/**
 * Detect the TOML field type using both the parsed JS value and raw text.
 */
export function detectTomlFieldType(value: unknown, rawText?: string): TomlFieldType {
    if (typeof value === 'boolean') return 'boolean';
    if (typeof value === 'string') return 'string';

    if (value instanceof Date) {
        if (!rawText) return 'datetime-local';
        const trimmed = rawText.trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return 'date';
        if (/^\d{2}:\d{2}/.test(trimmed) && !trimmed.includes('T') && !trimmed.includes('-')) return 'time';
        // Check for timezone offset (Z or +/-HH:MM)
        if (/[Zz]$/.test(trimmed) || /[+-]\d{2}:\d{2}$/.test(trimmed)) return 'datetime';
        return 'datetime-local';
    }

    if (typeof value === 'number') {
        if (!rawText) return 'float';
        const trimmed = rawText.trim();
        // float indicators: decimal point, e/E notation, inf, nan
        if (/[.eE]/.test(trimmed) || /^[+-]?(inf|nan)$/i.test(trimmed)) return 'float';
        return 'integer';
    }

    if (Array.isArray(value)) return 'array';

    return 'string'; // fallback
}

// ========== Model Builders ==========

function buildFormEntry(
    path: string[],
    key: string,
    value: unknown,
    rawValueMap: Map<string, string>,
    commentMap: Map<string, string>,
): TomlFormEntry {
    const dottedPath = path.join('.');
    const rawText = rawValueMap.get(dottedPath);
    const comment = commentMap.get(dottedPath);
    const type = detectTomlFieldType(value, rawText);

    const entry: TomlFormEntry = { path, key, value, type };
    if (comment) entry.comment = comment;

    // Mark multi-line strings as readonly
    if (rawText && (rawText.startsWith('"""') || rawText.startsWith("'''"))) {
        entry.readonly = true;
    }

    // Detect element type for arrays
    if (type === 'array' && Array.isArray(value) && value.length > 0) {
        entry.elementType = detectTomlFieldType(value[0]);
    }

    return entry;
}

function buildTableDescriptor(
    path: string[],
    displayName: string,
    obj: Record<string, unknown>,
    rawValueMap: Map<string, string>,
    commentMap: Map<string, string>,
    tableHeaderComments: Map<string, string>,
): TomlTableDescriptor {
    const entries: TomlFormEntry[] = [];
    const subTables: TomlTableDescriptor[] = [];

    for (const [key, value] of Object.entries(obj)) {
        const childPath = [...path, key];

        if (isPlainObject(value) && !Array.isArray(value) && !(value instanceof Date)) {
            const childName = `${displayName}.${key}`;
            const subTable = buildTableDescriptor(
                childPath, childName, value as Record<string, unknown>,
                rawValueMap, commentMap, tableHeaderComments
            );
            subTables.push(subTable);
        } else {
            entries.push(buildFormEntry(childPath, key, value, rawValueMap, commentMap));
        }
    }

    const headerComment = tableHeaderComments.get(displayName);
    const desc: TomlTableDescriptor = { path, displayName, entries, subTables };
    if (headerComment) desc.headerComment = headerComment;
    return desc;
}

// ========== Helpers ==========

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

/**
 * Extract comment lines immediately above each [table] header.
 */
function extractTableHeaderComments(scannedLines: ScannedLine[]): Map<string, string> {
    const map = new Map<string, string>();

    for (let i = 0; i < scannedLines.length; i++) {
        const line = scannedLines[i];
        if (line.type !== 'table-header') continue;

        // Collect comment lines immediately above
        const commentLines: string[] = [];
        for (let j = i - 1; j >= 0; j--) {
            const prev = scannedLines[j];
            if (prev.type === 'comment') {
                commentLines.unshift(prev.raw.trim());
            } else if (prev.type === 'blank') {
                // Stop at blank lines (they separate logical blocks)
                break;
            } else {
                break;
            }
        }

        if (commentLines.length > 0) {
            map.set(line.tableContext, commentLines.join('\n'));
        }
    }

    return map;
}
