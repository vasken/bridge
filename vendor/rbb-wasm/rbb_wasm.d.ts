/* tslint:disable */
/* eslint-disable */

/**
 * Bid a practice table's bot seats until the end, a human's turn, or a
 * bot seat with no rule → `{ok, rules_id, cards, calls, steps, stop, complete, next, contract, declarer, position, diagnostics}`
 */
export function auction(request: string): string;

/**
 * The engine's call for one hand → `{ok, seat, call, explanation, alert, rule, candidates, auction, diagnostics}`
 */
export function bid(request: string): string;

/**
 * Bid all four hands → `{ok, calls, complete, contract, declarer, diagnostics}`
 */
export function bidDeal(request: string): string;

/**
 * The conventions (embedded, or the engine's / request's rule set) as data → `{ok, rules_id, modules, active?, diagnostics}`
 */
export function conventions(request: string): string;

/**
 * How much of each side's card the rules read → `{ok, ns, ew, diagnostics}`
 */
export function coverage(request: string): string;

/**
 * `{"cards": {...}, "rules"?, "fields"?, "bbsa_map"?, "manifest"?, "pack"?}` → `{ok, engine, rules_id, ns, ew, diagnostics}`
 */
export function createEngine(request: string): string;

/**
 * Double-dummy table, par and the contract's result → `{ok, tricks, par, result, diagnostics}`
 */
export function ddTable(request: string): string;

/**
 * A card as Bridge-Classroom JSON and `.bbsa` → `{ok, name, json, bbsa, unmapped, diagnostics}`
 */
export function exportCard(request: string): string;

/**
 * `{"engine": id}` → `{ok, diagnostics}`
 */
export function freeEngine(request: string): string;

/**
 * `{ok, api, version, rules_id, rule_files, modules, rules, language, stock_cards, diagnostics}`
 */
export function info(): string;

/**
 * What each call of an auction showed → `{ok, steps, complete, next, contract, declarer, diagnostics}`
 */
export function interpret(request: string): string;

/**
 * What one call of an auction means to the engine (a mouseover) → `{ok, index, known, step, diagnostics}`
 */
export function meaning(request: string): string;

/**
 * The same conventions as plain text (reference.txt).
 */
export function reference(request: string): string;

export function start(): void;

/**
 * Check a request's fields (and a rule set) without bidding → `{ok, rule_set?, diagnostics}`
 */
export function validate(request: string): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly auction: (a: number, b: number) => [number, number];
    readonly bid: (a: number, b: number) => [number, number];
    readonly bidDeal: (a: number, b: number) => [number, number];
    readonly conventions: (a: number, b: number) => [number, number];
    readonly coverage: (a: number, b: number) => [number, number];
    readonly createEngine: (a: number, b: number) => [number, number];
    readonly ddTable: (a: number, b: number) => [number, number];
    readonly exportCard: (a: number, b: number) => [number, number];
    readonly freeEngine: (a: number, b: number) => [number, number];
    readonly info: () => [number, number];
    readonly interpret: (a: number, b: number) => [number, number];
    readonly meaning: (a: number, b: number) => [number, number];
    readonly reference: (a: number, b: number) => [number, number];
    readonly start: () => void;
    readonly validate: (a: number, b: number) => [number, number];
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
