/**
 * TOML Form Editor - Type Definitions
 */

// ========== TOML Field Types ==========

export type TomlFieldType =
    | 'string'
    | 'integer'
    | 'float'
    | 'boolean'
    | 'date'
    | 'time'
    | 'datetime'
    | 'datetime-local'
    | 'array';

// ========== Form Model ==========

/** A single form field */
export interface TomlFormEntry {
    /** Full dotted path, e.g. ['server', 'port'] */
    path: string[];
    /** Leaf key name */
    key: string;
    /** Current parsed value */
    value: unknown;
    /** Detected TOML type */
    type: TomlFieldType;
    /** Inline comment from original text (e.g. "# bind address") */
    comment?: string;
    /** Whether this field is read-only (e.g. multi-line strings) */
    readonly?: boolean;
    /** Element type for arrays */
    elementType?: TomlFieldType;
}

/** A [table] section */
export interface TomlTableDescriptor {
    /** Full path segments, e.g. ['database', 'pool'] */
    path: string[];
    /** Display name, e.g. "database.pool" */
    displayName: string;
    /** Comment lines immediately before the [table] header */
    headerComment?: string;
    /** Key-value entries in this table */
    entries: TomlFormEntry[];
    /** Nested sub-tables */
    subTables: TomlTableDescriptor[];
}

/** Complete parsed document model */
export interface TomlDocumentModel {
    /** Keys before any [table] header */
    rootEntries: TomlFormEntry[];
    /** All table sections as a flat list */
    tables: TomlTableDescriptor[];
    /** Raw original TOML text (source of truth for patching) */
    originalText: string;
}

// ========== Change Tracking ==========

/** A single value edit by the user */
export interface ValueChange {
    /** Full dotted path, e.g. ['server', 'port'] */
    path: string[];
    /** New value from the form */
    newValue: unknown;
}

/** Result of applying patches */
export interface PatchResult {
    /** Patched TOML text with comments preserved */
    patchedText: string;
    /** Number of changes successfully applied */
    changeCount: number;
    /** Any changes that failed to apply */
    errors: PatchError[];
}

/** A patch that could not be applied */
export interface PatchError {
    path: string[];
    reason: string;
}

// ========== Webview Messages ==========

/** Messages from webview to extension */
export type WebviewToExtMessage =
    | { type: 'valueChanged'; path: string[]; newValue: unknown }
    | { type: 'requestSave' }
    | { type: 'ready' };

/** Messages from extension to webview */
export type ExtToWebviewMessage =
    | { type: 'init'; model: TomlDocumentModel }
    | { type: 'saveSuccess' }
    | { type: 'error'; message: string };

// ========== Internal Helpers ==========

/** Line scan result from raw text analysis */
export interface ScannedLine {
    lineIndex: number;
    type: 'table-header' | 'key-value' | 'comment' | 'blank' | 'other';
    /** Current table context when this line was scanned */
    tableContext: string;
    /** For key-value lines: the key name */
    key?: string;
    /** For key-value lines: full dotted path (tableContext.key) */
    fullPath?: string;
    /** For key-value lines: raw value text (before inline comment) */
    rawValue?: string;
    /** For key-value/table-header lines: inline comment */
    comment?: string;
    /** Original line text */
    raw: string;
}
