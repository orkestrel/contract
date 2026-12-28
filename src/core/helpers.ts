import type {
	ArrayRead,
	ArrayShape,
	AuditFault,
	BoundsRead,
	ContainOptions,
	ContractCode,
	ContractRepair,
	ContractRefusal,
	ContractInterface,
	DefaultOptionField,
	DefinedPick,
	FaultTextOptions,
	ContractShape,
	EntryCollectorFunction,
	Failure,
	Fault,
	FaultKind,
	FieldPath,
	GroupOptionField,
	Guard,
	GuardShapeRead,
	GuardsShape,
	JSONSchema,
	JSONValue,
	KeyStep,
	LazyOptionField,
	LengthReader,
	NumberShape,
	NumberShapeOptions,
	OptionFault,
	OptionField,
	OptionFieldMap,
	OptionFieldOptions,
	OptionNormalizeOptions,
	OptionRefusalHandler,
	OptionResolutionOptions,
	OptionalOptionField,
	RandomFunction,
	ReadValueOptions,
	RefuseValueOptions,
	RequiredOptionField,
	ResolvedOptionMap,
	ResolvedOptions,
	Result,
	SampleMemo,
	SchemaFormat,
	SequenceEdit,
	SequenceEditOperation,
	StringShape,
	Success,
	TruncateValueOptions,
	ValueDelta,
} from './types.js'
import {
	CLONE_NODE_LIMIT,
	COMPILE_NODE_LIMIT,
	CONTRACT_CODES,
	FORMAT_PATTERNS,
	FAULT_LIMIT,
	FAULT_TEXT_LIMIT,
	FAULT_LIST_LIMIT,
	FAULT_SCHEMA_LIMIT,
	GUARD_DEPTH_LIMIT,
	INDEX_TEXTS,
	INFER_DEPTH_LIMIT,
	INTRINSICS,
	JSON_SCHEMA_TYPES,
	PREVIEW_LIMIT,
} from './constants.js'
import { ContractError, isContractError } from './errors.js'
import {
	isAuditFaults,
	isBigInt,
	isArray,
	isError,
	isBoolean,
	isFiniteNumber,
	isFunction,
	isInteger,
	isMap,
	isNonNegativeInteger,
	isNumber,
	isObject,
	isRecord,
	isString,
	isSymbol,
	isWeakMap,
} from './validators.js'

/**
 * Admits a readable value exactly where `is` holds and returns the parser's value.
 *
 * @remarks
 * Guard-valid input parses once. Any other input refuses with every fault `audit` reports
 * after {@link filterUncoveredFaults} prunes the faults a union fault covers, bounded at
 * {@link FAULT_LIMIT}. A parse that returns `undefined` for a value other than `undefined`
 * refuses with no fault, and a read failure refuses with its cause rather than throwing.
 * Repair a lossless leaf through {@link repairValue}.
 *
 * @example
 * ```ts
 * admitValue(createContract(numberShape()), 3) // success carrying 3
 * admitValue(createContract(numberShape()), '3') // refusal carrying the type fault
 * ```
 */
export function admitValue<T>(
	contract: ContractInterface<T>,
	value: unknown,
): Result<T, ContractRefusal> {
	try {
		if (contract.is(value)) {
			const parsed = contract.parse(value)
			if (parsed === undefined && value !== undefined) return failure({ faults: [] })
			return success(parsed === undefined ? value : parsed)
		}
		return failure({
			faults: limitEntries(filterUncoveredFaults(contract.audit(value)), FAULT_LIMIT),
		})
	} catch (cause) {
		return failure({ faults: [], cause })
	}
}

/**
 * Repairs a stable readable value with only lossless repairs and returns the parser's value.
 *
 * @remarks
 * Reads must remain stable across artifacts. Guard-valid input skips both reports and parses
 * once. Repairs use audit, parse once, and explain only on parse failure. Unresolved unions,
 * extras, lossy repairs, and a capped audit refuse. An own optional undefined field omitted or
 * filled by its declared default is not a repair. The merge of explain and audit faults keys on
 * reason and path, and keeps every `extra` fault carrying `symbol`, so two symbol keys of
 * one description stay two faults. The result preserves parser ownership, including union input identity.
 * A read failure returns its cause rather than throwing.
 * Snapshot a foreign object before repair, as Tool.execute does. A getter changing between
 * is and parse can publish a value that no recorded repair describes. A shallow snapshot only
 * stabilizes its own level; nested foreign values must also provide stable reads.
 *
 * @example
 * ```ts
 * repairValue(createContract(numberShape()), '3') // success carrying 3 and its type repair
 * ```
 */
export function repairValue<T>(
	contract: ContractInterface<T>,
	value: unknown,
): Result<ContractRepair<T>, ContractRefusal> {
	try {
		if (contract.is(value)) {
			const parsed = contract.parse(value)
			if (parsed === undefined && value !== undefined) return failure({ faults: [] })
			return success({ value: parsed === undefined ? value : parsed, repairs: [] })
		}
		const audited = contract.audit(value)
		const parsed = contract.parse(value)
		const explained = parsed === undefined ? contract.explain(value) : []
		const repairs: AuditFault[] = []
		const merged: AuditFault[] = []
		appendEntries(merged, explained)
		for (const index of iterateIndices(() => audited.length)) {
			const fault = audited[index]
			if (fault === undefined) continue
			if (matchesLosslessRepair(fault, value, parsed)) repairs[repairs.length] = fault
			else if (!matchesUndefinedField(fault, value, parsed)) merged[merged.length] = fault
		}
		const faults: AuditFault[] = []
		const seen = new INTRINSICS.map<string, number>()
		for (const index of iterateIndices(() => merged.length)) {
			const fault = merged[index]
			if (fault === undefined) continue
			if (fault.reason === 'extra' && fault.symbol !== undefined) {
				faults[faults.length] = fault
				continue
			}
			const key: string = `${INTRINSICS.stringify(fault.reason)}|${buildPathKey(extractPath(fault))}`
			const slot: number | undefined = INTRINSICS.reflect.apply(INTRINSICS.fetch, seen, [key])
			if (slot === undefined) {
				INTRINSICS.reflect.apply(INTRINSICS.store, seen, [key, faults.length])
				faults[faults.length] = fault
			} else faults[slot] = fault
		}
		const uncovered = filterUncoveredFaults(faults)
		if (uncovered.length > 0) return failure({ faults: limitEntries(uncovered, FAULT_LIMIT) })
		if (audited.length >= FAULT_LIMIT)
			return failure({ faults: limitEntries(audited, FAULT_LIMIT) })
		if (parsed === undefined) return failure({ faults: limitEntries(audited, FAULT_LIMIT) })
		return success({ value: parsed, repairs })
	} catch (cause) {
		return failure({ faults: [], cause })
	}
}

/**
 * Builds a map key from the leading segments of a path, without dispatching through array serialization.
 *
 * @remarks
 * Each segment is encoded as a quoted string and the encodings are joined by a captured `join`,
 * so a caller-installed `Array.prototype.toJSON` cannot reach the key and two paths never share one.
 *
 * @param path - The path whose leading segments form the key
 * @param length - The number of leading segments to keep; default: every segment
 * @returns The key text, empty for no segment
 *
 * @example
 * ```ts
 * buildPathKey(['a', 'b'], 1) // '"a"'
 * ```
 */
export function buildPathKey(path: readonly string[], length: number = path.length): string {
	const parts = INTRINSICS.from(
		iterateIndices(() => length),
		(index) => INTRINSICS.stringify(path[index]),
	)
	return INTRINSICS.reflect.apply(INTRINSICS.join, parts, [','])
}

/**
 * Filters out the faults a union fault covers, keeping every fault that states a fact no form shows.
 *
 * @remarks
 * A `variant` or `oneOf` fault covers every fault beneath its path and every non-union fault at
 * its path, and never itself. A `hidden` fault and an `extra` fault carrying `symbol` are kept
 * whatever covers them, because each reports a member outside the enumerable view that no
 * form summary names.
 *
 * @param faults - The faults an audit reported
 * @returns The faults no cover prunes, in their order
 *
 * @example
 * ```ts
 * filterUncoveredFaults([
 * 	{ reason: 'variant', path: [], variants: 2 },
 * 	{ reason: 'extra', path: ['typo'] },
 * ]) // [{ reason: 'variant', path: [], variants: 2 }]
 * ```
 */
export function filterUncoveredFaults(faults: readonly AuditFault[]): readonly AuditFault[] {
	const covers = new INTRINSICS.set<string>()
	for (const index of iterateIndices(() => faults.length)) {
		const fault = faults[index]
		if (fault !== undefined && (fault.reason === 'variant' || fault.reason === 'oneOf'))
			INTRINSICS.reflect.apply(INTRINSICS.admit, covers, [buildPathKey(extractPath(fault))])
	}
	const kept: AuditFault[] = []
	pruning: for (const index of iterateIndices(() => faults.length)) {
		const fault = faults[index]
		if (fault === undefined) continue
		if (fault.reason !== 'hidden' && !(fault.reason === 'extra' && fault.symbol !== undefined)) {
			const path = extractPath(fault)
			const room = fault.reason === 'variant' || fault.reason === 'oneOf' ? 1 : 0
			for (const length of iterateIndices(() => path.length - room + 1)) {
				const prefix = buildPathKey(path, length)
				if (INTRINSICS.reflect.apply(INTRINSICS.member, covers, [prefix])) continue pruning
			}
		}
		kept[kept.length] = fault
	}
	return kept
}

/**
 * Checks whether a type fault describes an own undefined field omitted or defaulted by a successful parse.
 *
 * @remarks
 * Reads own members directly so absence and an unreadable member cannot stand for undefined.
 * A compiled parser fills an undefined field only through its declared default; it never coerces it.
 * Required reads propagate their cause to the admission boundary.
 *
 * @example
 * ```ts
 * matchesUndefinedField({ reason: 'type', path: ['note'], expected: 'string', received: 'undefined' }, { note: undefined }, {}) // true
 * ```
 */
export function matchesUndefinedField(fault: AuditFault, value: unknown, parsed: unknown): boolean {
	if (fault.reason !== 'type' || parsed === undefined) return false
	const path = extractPath(fault)
	const key = path[path.length - 1]
	if (key === undefined) return false
	const cursor: { raw: unknown; result: unknown } = { raw: value, result: parsed }
	for (const index of iterateIndices(() => path.length - 1)) {
		const segment = path[index]
		if (segment === undefined) return false
		const { raw, result } = cursor
		cursor.raw =
			isObject(raw) && INTRINSICS.own(raw, segment)
				? INTRINSICS.reflect.read(raw, segment)
				: undefined
		cursor.result =
			isObject(result) && INTRINSICS.own(result, segment)
				? INTRINSICS.reflect.read(result, segment)
				: undefined
	}
	const { raw, result } = cursor
	return (
		isObject(raw) &&
		INTRINSICS.own(raw, key) &&
		INTRINSICS.reflect.read(raw, key) === undefined &&
		isObject(result)
	)
}

/**
 * Truncates text to a UTF-16 budget without splitting a surrogate pair.
 *
 * @example
 * ```ts
 * truncateFaultText('abcdef', 4) // 'abc…'
 * ```
 */
export function truncateFaultText(text: string, limit: number): string {
	if (limit <= 0) return ''
	if (text.length <= limit) return text
	const bound = INTRINSICS.floor(limit)
	const last = text[bound - 2]
	const kept = last !== undefined && last >= '\uD800' && last <= '\uDBFF' ? bound - 2 : bound - 1
	const head: string = INTRINSICS.reflect.apply(
		INTRINSICS.join,
		INTRINSICS.from(
			iterateIndices(() => kept),
			(index) => text[index],
		),
		[''],
	)
	return `${head}…`
}

/**
 * Describes bounded faults with encoded values and a schema-derived correction summary.
 *
 * @remarks
 * Default: 2048 UTF-16 code units. A smaller non-negative integer limit reserves a caller's
 * heading budget. The report reserves room for omitted-fault and cap notices, and ends with a
 * send summary when a schema is supplied. Untrusted names, descriptions, and strings use preview.
 *
 * @example
 * ```ts
 * describeFaults([{ reason: 'missing', path: ['age'], expected: 'number' }])
 * // 'age: missing; expected number'
 * ```
 */
export function describeFaults(
	faults: readonly AuditFault[],
	schema?: JSONSchema,
	options?: FaultTextOptions,
): string {
	const requested = options?.limit ?? FAULT_TEXT_LIMIT
	if (isObject(options)) refuseOptionKeys(options, ['limit'], 'describeFaults', 'fault')
	if (!isInteger(requested) || requested < 0) {
		throw new ContractError('Fault text limit must be a non-negative integer', { code: 'range' })
	}
	const limit = INTRINSICS.min(requested, FAULT_TEXT_LIMIT)
	const send =
		schema === undefined
			? ''
			: `send ${renderForm(schema, INTRINSICS.min(FAULT_SCHEMA_LIMIT, INTRINSICS.floor(limit / 3)))}`
	const lines: readonly string[] = INTRINSICS.reflect.apply(
		INTRINSICS.project,
		readIndexView(limitEntries(faults, FAULT_LIMIT)),
		[(fault: AuditFault) => describeFaultLine(fault, schema ?? {})],
	)
	const room = INTRINSICS.max(0, limit - send.length - 82)
	const kept: readonly string[] = INTRINSICS.reflect.apply(
		INTRINSICS.select,
		readIndexView(lines),
		[
			(_line: string, index: number) =>
				INTRINSICS.reflect.apply(INTRINSICS.join, limitEntries(lines, index + 1), ['\n']).length <=
				room,
		],
	)
	const hidden = faults.length - kept.length
	const note: string = INTRINSICS.reflect.apply(
		INTRINSICS.join,
		INTRINSICS.reflect.apply(
			INTRINSICS.select,
			readIndexView([
				hidden > 0 ? `and ${INTRINSICS.text(hidden)} more faults` : undefined,
				faults.length >= FAULT_LIMIT
					? `the report stops at ${INTRINSICS.text(FAULT_LIMIT)}`
					: undefined,
			]),
			[(part: string | undefined) => part !== undefined],
		),
		[', '],
	)
	const extras: readonly string[] = INTRINSICS.reflect.apply(
		INTRINSICS.select,
		readIndexView([
			kept.length === 0 && lines.length > 0 && room > 0
				? truncateFaultText(lines[0] ?? '', room)
				: undefined,
			note.length === 0 ? undefined : note,
			send.length === 0 ? undefined : send,
		]),
		[(part: string | undefined) => part !== undefined],
	)
	const text: string = INTRINSICS.reflect.apply(
		INTRINSICS.join,
		INTRINSICS.from(
			iterateIndices(() => kept.length + extras.length),
			(index) => (index < kept.length ? kept[index] : extras[index - kept.length]),
		),
		['\n'],
	)
	return truncateFaultText(text, limit)
}

/**
 * Iterates indices while rereading the upper bound before every step.
 *
 * @remarks
 * Uses a captured native cursor and never reads an element or a caller's
 * iterator. Fractional bounds include the last index below the bound.
 *
 * @param read - Reads the current upper bound
 * @returns The indices below each observed bound
 *
 * @example
 * ```ts
 * Array.from(iterateIndices(() => 3)) // [0, 1, 2]
 * ```
 */
export function* iterateIndices(read: LengthReader): Generator<number, void, unknown> {
	const cursor = INTRINSICS.reflect.apply(
		INTRINSICS.indices,
		{
			get length() {
				const length = read()
				return length > 0 ? INTRINSICS.ceil(length) : 0
			},
		},
		[],
	)
	while (true) {
		const step: IteratorResult<number> = INTRINSICS.reflect.apply(INTRINSICS.advance, cursor, [])
		if (step.done) return
		yield step.value
	}
}

/**
 * Exposes indexed reads through a non-array receiver without species dispatch.
 *
 * @remarks
 * Captured array methods read length, membership, and elements lazily through
 * the source receiver. The view is not an array, so native map, filter, and
 * flatMap never consult its constructor or species. Their callback's collection
 * argument is this view. No source element is observed while constructing it.
 *
 * @param values - The array whose live indexed reads and membership are forwarded
 * @returns A non-array receiver for captured array methods
 *
 * @example
 * ```ts
 * INTRINSICS.reflect.apply(INTRINSICS.project, readIndexView([1, 2]), [
 * 	(value: number) => value * 2,
 * ]) // [2, 4]
 * ```
 */
export function readIndexView(values: readonly unknown[]): object {
	return new INTRINSICS.proxy(
		{ __proto__: null },
		{
			get(_target, key) {
				return INTRINSICS.reflect.read(values, key)
			},
			has(_target, key) {
				return INTRINSICS.reflect.present(values, key)
			},
		},
	)
}

/**
 * Builds a diagnostic path from an existing path and further segments, without
 * dispatching through array iteration.
 *
 * @remarks
 * `[...path, key]` reads well and dispatches through
 * `Array.prototype[Symbol.iterator]`, a member every caller can write — and the
 * damaging installation is not a thrower but a LIAR. An iterator yielding one
 * extra value before the array's real contents turns a refusal this package
 * authored into `path: ['INJECTED', 'properties', 'INJECTED']`, so the caller
 * writes their own text into a diagnostic this package published. An indexed
 * walk reads only own index properties of an array this package owns, and a
 * rest parameter collects its arguments without an iterator either, so nothing
 * on the path is caller-reachable.
 *
 * @param path - The path segments accumulated so far
 * @param segments - Further segments to append in order; an absent segment is
 *                   omitted, so an optional level needs no branch at the call site
 * @returns A fresh path carrying every existing segment and each new one
 *
 * @example
 * ```ts
 * pathOf(['properties'], 'age') // ['properties', 'age']
 * pathOf(path)                  // an owned copy
 * ```
 */
export function pathOf(
	path: readonly string[],
	...segments: ReadonlyArray<string | undefined>
): readonly string[] {
	const existing = INTRINSICS.from(
		iterateIndices(() => path.length),
		(index) => path[index],
	)
	const added = INTRINSICS.from(
		iterateIndices(() => segments.length),
		(index) => segments[index],
	)
	const combined = INTRINSICS.from(
		iterateIndices(() => existing.length + added.length),
		(index) => (index < existing.length ? existing[index] : added[index - existing.length]),
	)
	return INTRINSICS.reflect.apply(INTRINSICS.select, readIndexView(combined), [
		(segment: string | undefined) => segment !== undefined,
	])
}

/**
 * Builds a child's path from a dense path this package built and the child's key, without
 * dispatching through array iteration.
 *
 * @remarks
 * Reads `length` once and each segment once, in order, through a null-prototype array-like
 * that reaches no iterator and no caller member. A caller's path goes through {@link pathOf}
 * instead, which rereads its length before every segment and omits an absent one.
 *
 * @param path - A dense path this package built
 * @param key - The child's key
 * @returns A fresh path carrying every segment and then the key
 * @throws An `Error` when `path` holds an absent segment
 *
 * @example
 * ```ts
 * buildChildPath(['user'], 'name') // ['user', 'name']
 * ```
 */
export function buildChildPath(path: readonly string[], key: string): readonly string[] {
	const length = path.length
	const indices = { __proto__: null, length: length + 1 }
	return INTRINSICS.from(indices, (_entry: unknown, index: number): string => {
		const segment = index < length ? path[index] : key
		if (segment === undefined) throw new INTRINSICS.error('A built path holds an absent segment')
		return segment
	})
}

/**
 * Appends every element of one array onto another, by index.
 *
 * @remarks
 * The sibling of {@link pathOf}, for the other shape the same defect takes.
 * `target[target.length] = ...source` and `[summary, ...rest]` both dispatch through
 * `Array.prototype[Symbol.iterator]`, and a caller-installed iterator that
 * yields one extra value writes the caller's text into a diagnostic this
 * package publishes as its own. Both operands here are arrays this package
 * built, and an indexed read of an own index property dispatches through
 * nothing.
 *
 * @param target - The array to extend in place
 * @param source - The elements to append, read by index
 *
 * @example
 * ```ts
 * appendEntries(faults, compileReporter(inner, raw, pathOf(path, key)))
 * ```
 */
export function appendEntries<T>(target: T[], source: readonly T[]): void {
	for (const index of iterateIndices(() => source.length)) {
		const entry = source[index]
		// A hole is skipped rather than materialized as a present `undefined`: the
		// arrays this appends are dense reports this package built, so the branch
		// exists to keep the honest typing rather than to hide a case.
		if (entry === undefined) continue
		target[target.length] = entry
	}
}

/**
 * Takes at most `limit` leading elements of an array, by index.
 *
 * @remarks
 * `Array.prototype.slice` is a caller-writable member on every path that bounds
 * a published report, so a substitute decides how much of a diagnostic the
 * caller sees. Returns the input untouched when it already fits, so a bounded
 * report allocates nothing in the ordinary case.
 *
 * @param entries - The entries to bound
 * @param limit - The maximum number of leading entries to retain
 * @returns The input when it already fits, otherwise a fresh bounded copy
 *
 * @example
 * ```ts
 * limitEntries(faults, FAULT_LIMIT)
 * ```
 */
export function limitEntries<T>(entries: readonly T[], limit: number): readonly T[] {
	if (entries.length <= limit) return entries
	const selected = INTRINSICS.from(
		iterateIndices(() => limit),
		(index) => entries[index],
	)
	return INTRINSICS.reflect.apply(INTRINSICS.select, readIndexView(selected), [
		(entry: T | undefined) => entry !== undefined,
	])
}

/**
 * Orders two primitive keys or indices ascending.
 *
 * @remarks
 * The comparison {@link sortValues} hands to the captured sort, extracted rather
 * than written inline. `Reflect.apply` takes its arguments as a LIST, so an
 * inline comparator is a function expression inside an array literal rather than
 * one passed directly as an argument — a hidden function assignment, which this
 * repository forbids wherever it appears because a function that is not a named
 * declaration is a function no caller can reach and no test can exercise. As a
 * declaration it is both. The comparison is `<` / `>` on primitives, which
 * dispatches through nothing: no `valueOf`, no `toString`, and no member a
 * caller can replace, so the order a published schema is emitted in is decided
 * by the values and not by the environment.
 *
 * @param left - The value ordered first when it compares lower
 * @param right - The value compared against
 * @returns `-1`, `1`, or `0` as `left` sorts before, after, or with `right`
 *
 * @example
 * ```ts
 * comparePrimitives('a', 'b') // -1
 * ```
 */
export function comparePrimitives<T extends string | number>(left: T, right: T): number {
	return left < right ? -1 : left > right ? 1 : 0
}

/**
 * Orders primitive keys or indices deterministically, on an owned copy, through
 * the captured sort.
 *
 * @remarks
 * Every schema this package emits is ordered so the same input produces the
 * same bytes, and `Array.prototype.sort` is a caller-writable member on every
 * one of those paths: a substitute that empties its receiver made
 * `valueToSchema({ b: 1, a: 2 })` publish `{"type":"object","additionalProperties":false}`
 * — a successful answer with the caller's properties silently gone. The copy is
 * taken first so a caller-owned array is never reordered in place, and the order
 * is decided by {@link comparePrimitives}, whose `<` / `>` comparison dispatches
 * through nothing.
 *
 * @param values - The keys or indices to order
 * @returns A fresh array in ascending order
 *
 * @example
 * ```ts
 * sortValues(['b', 'a']) // ['a', 'b']
 * ```
 */
export function sortValues<T extends string | number>(values: readonly T[]): readonly T[] {
	const observed = INTRINSICS.from(
		iterateIndices(() => values.length),
		(index) => values[index],
	)
	const owned: T[] = INTRINSICS.reflect.apply(INTRINSICS.select, readIndexView(observed), [
		(value: T | undefined) => value !== undefined,
	])
	INTRINSICS.reflect.apply(INTRINSICS.order, owned, [comparePrimitives])
	return owned
}

// === Captured membership, visitation, and pattern reads

/**
 * Collects an array's entries into a membership collection this package owns.
 *
 * @remarks
 * THE builder behind every declared vocabulary, and the first half of the answer
 * to a defect that survived three rounds by moving rather than closing. A guard
 * deciding membership with `set.has(value)` answers whatever the caller most
 * recently installed on `Set.prototype`, and answering it instead through the
 * `has` method of an exported class only moved the writable member one prototype
 * up: `Vocabulary.prototype.has = () => true` reproduced the whole defect at
 * nineteen door groups. There is no property lookup here to redirect —
 * membership is asked of a MODULE BINDING, which the specification makes
 * immutable to every importer, over operations {@link INTRINSICS} captured while
 * it evaluated.
 *
 * Collection is by INDEX rather than from an iterable on purpose:
 * `new Set(values)` reads `Symbol.iterator` off the argument and `add` off the
 * instance, so building from an iterable would reintroduce two replaceable
 * dispatches to remove one.
 * A captured native union consumes the owned indexed snapshot through a cursor
 * whose `next` is bound to the captured array advance operation.
 *
 * @param values - The members to collect, read by index
 * @returns A collection no caller holds a reference to
 *
 * @example
 * ```ts
 * const allowed = collectMembers(['admin', 'guest'])
 * matchesMember(allowed, 'admin') // true
 * ```
 */
export function collectMembers(values: readonly unknown[]): Set<unknown> {
	const indices = iterateIndices(() => values.length)
	const entries = INTRINSICS.from(indices, (index) => values[index])
	return INTRINSICS.reflect.apply(INTRINSICS.union, new INTRINSICS.set<unknown>(), [
		{
			size: entries.length,
			has(value: unknown): boolean {
				return INTRINSICS.reflect.apply(INTRINSICS.some, entries, [
					(entry: unknown) => entry === value || INTRINSICS.same(entry, value),
				])
			},
			keys(): Iterator<unknown> {
				const cursor = INTRINSICS.reflect.apply(INTRINSICS.iterator, entries, [])
				return {
					next: INTRINSICS.reflect.apply(INTRINSICS.bind, INTRINSICS.advance, [cursor]),
				}
			},
		},
	])
}

/**
 * Determines whether a value is a member of a collected vocabulary, by
 * SameValueZero.
 *
 * @remarks
 * Dispatched through the captured `Set.prototype.has` onto a collection no caller
 * holds, and asked as a module binding rather than as a property: `set.has(value)` asks
 * a member every caller can rewrite, and moving that read onto an exported class's
 * `has` method reproduced the identical defect one prototype higher, because every
 * public class method is dispatched through a reachable prototype.
 *
 * @param members - The vocabulary to ask, built by {@link collectMembers}
 * @param value - The value to test for membership
 * @returns True if the value was collected; false otherwise
 *
 * @example
 * ```ts
 * matchesMember(collectMembers([Number.NaN]), Number.NaN) // true — SameValueZero
 * ```
 */
export function matchesMember(members: ReadonlySet<unknown>, value: unknown): boolean {
	return INTRINSICS.reflect.apply(INTRINSICS.member, members, [value]) === true
}

/**
 * Collects one more member into a vocabulary that grows as a walk proceeds.
 *
 * @remarks
 * Collects through the captured adder, for a vocabulary that grows as a walk proceeds —
 * a uniqueness gate, a de-duplicating key population.
 *
 * @param members - The vocabulary to extend
 * @param value - The value to admit
 *
 * @example
 * ```ts
 * const seen = collectMembers([])
 * admitMember(seen, 'a')
 * matchesMember(seen, 'a') // true
 * ```
 */
export function admitMember(members: Set<unknown>, value: unknown): void {
	INTRINSICS.reflect.apply(INTRINSICS.admit, members, [value])
}

/**
 * Determines whether an object is already on a traversal's active path.
 *
 * @remarks
 * The visitation half, and the one an earlier ruling wrongly excused as safe
 * because "a redirect corrupts it inside a boundary and the door refuses, which
 * is loud". It is not loud in the direction that matters:
 * `WeakSet.prototype.has` answering `false` does not make a cyclic clone refuse,
 * it removes the door's termination bound, and a door that never returns is the
 * one failure a containment boundary cannot report. Every walk's termination
 * therefore rests on a captured operation rather than on a caller-writable one.
 *
 * @param visited - The active-path set this traversal owns
 * @param value - The object to test
 * @returns True if the object is already on the active path; false otherwise
 *
 * @example
 * ```ts
 * const active = new WeakSet<object>()
 * admitVisited(active, node)
 * matchesVisited(active, node) // true
 * ```
 */
export function matchesVisited(visited: WeakSet<object>, value: object): boolean {
	return INTRINSICS.reflect.apply(INTRINSICS.tracked, visited, [value]) === true
}

/**
 * Records an object as entered on a traversal's active path.
 *
 * @remarks
 * Records through the captured `WeakSet.prototype.add`, on the same terms {@link
 * matchesVisited} states for the membership answer.
 *
 * @param visited - The active-path set this traversal owns
 * @param value - The object being entered
 *
 * @example
 * ```ts
 * admitVisited(active, node)
 * ```
 */
export function admitVisited(visited: WeakSet<object>, value: object): void {
	INTRINSICS.reflect.apply(INTRINSICS.track, visited, [value])
}

/**
 * Records an object as exited from a traversal's active path.
 *
 * @remarks
 * Records through the captured `WeakSet.prototype.delete`, on the same terms {@link
 * matchesVisited} states for the membership answer.
 *
 * @param visited - The active-path set this traversal owns
 * @param value - The object being exited
 *
 * @example
 * ```ts
 * omitVisited(active, node)
 * ```
 */
export function omitVisited(visited: WeakSet<object>, value: object): void {
	INTRINSICS.reflect.apply(INTRINSICS.untrack, visited, [value])
}

/**
 * Records one node's answer at one remaining-depth allowance in a shared memo.
 *
 * @remarks
 * A depth-bounded walk answers the same node differently depending on how much
 * allowance was left when it arrived, so each node keeps a `Map` of answers
 * inside one `WeakMap`. Written inline, the get-or-create ferried that map out
 * of the branch that built it through a `let`, three times over across the two
 * container branches of value inference and the schema-inversion walk. Written
 * once it is one statement per caller, and the captured `WeakMap`/`Map` members
 * stay the only ones all three dispatch through — a substituted `WeakMap.prototype.get` that
 * answered a decoy map would otherwise decide what a later call replays.
 *
 * @param memo - The per-node depth memo this walk owns
 * @param node - The source node the answer was computed for
 * @param depth - The remaining-depth allowance the answer was computed under
 * @param answer - The answer to record for that node at that allowance
 *
 * @example
 * ```ts
 * const memo = new WeakMap<object, Map<number, string>>()
 * retainDepth(memo, node, 8, 'answer')
 * memo.get(node)?.get(8) // 'answer'
 * ```
 */
export function retainDepth<T>(
	memo: WeakMap<object, Map<number, T>>,
	node: object,
	depth: number,
	answer: T,
): void {
	const known = INTRINSICS.reflect.apply(INTRINSICS.recall, memo, [node])
	const depths = known || new INTRINSICS.map<number, T>()
	if (!known) INTRINSICS.reflect.apply(INTRINSICS.retain, memo, [node, depths])
	INTRINSICS.reflect.apply(INTRINSICS.store, depths, [depth, answer])
}

/**
 * Builds one empty {@link SampleMemo} node.
 *
 * @remarks
 * The root a multi-sample walk starts from and the node every further row
 * prefix is grown into, built from the CAPTURED `WeakMap` and `Map` so a
 * replaced global cannot decide what a published schema is served from. One
 * memo belongs to one walk: {@link samplesToSchema} builds one at the door and
 * grows a fresh node per row prefix inside it.
 *
 * @returns An empty memo node with no recorded rows and no recorded schemas
 *
 * @example
 * ```ts
 * buildSampleMemo() // { rows: WeakMap {}, schemas: Map {} }
 * ```
 */
export function buildSampleMemo(): SampleMemo {
	return { rows: new INTRINSICS.weakMap<object, SampleMemo>(), schemas: new INTRINSICS.map() }
}

/**
 * Checks that a value really is a {@link SampleMemo} before a walk stores a
 * published schema in it.
 *
 * @remarks
 * The memo reaches a `WeakMap` and a `Map` the walk stored a node in, and a
 * wrong value there fails inside the traversal and is published as
 * `samples could not be read` — a true refusal naming the wrong argument. This
 * refuses under the memo's own name and its own path instead. The multi-sample
 * walk asks it of every node it reads back out of its own prefix chain.
 *
 * @param memo - The candidate memo
 * @param reader - The door name the refusal is published under
 * @returns The same memo when it carries a real `rows` `WeakMap` and `schemas` `Map`
 * @throws {ContractError} When the memo is not a `SampleMemo`
 *
 * @example
 * ```ts
 * readSampleMemo(buildSampleMemo(), 'samplesToSchema') // the same memo
 * ```
 */
export function readSampleMemo(memo: SampleMemo, reader: string): SampleMemo {
	if (!isObject(memo) || !isWeakMap(memo.rows) || !isMap(memo.schemas)) {
		throw new ContractError(`${reader}: memo must be a sample memo`, {
			code: 'structure',
			context: { path: ['memo'], limit: 'SampleMemo', received: preview(memo) },
		})
	}
	return memo
}

/**
 * Builds the collector a captured `forEach` sweep appends through.
 *
 * @remarks
 * Extracted rather than written inline for the same reason
 * {@link comparePrimitives} is: `Reflect.apply` takes its arguments as a LIST, so an
 * inline collector is a function expression inside an array literal rather than
 * one passed directly as an argument — a hidden function assignment this
 * repository forbids wherever it appears. Returned directly from a factory it is
 * both named and testable. Both sweeps hand the callback `(value, key)`; a `Set`
 * passes its entry in both positions, so one collector serves both.
 *
 * @param target - The pair list to append each swept entry onto
 * @returns The collector a captured `forEach` invokes per entry
 *
 * @example
 * ```ts
 * const collected: unknown[][] = []
 * new Set(['a']).forEach(collectEntries(collected)) // [['a', 'a']]
 * ```
 */
export function collectEntries(target: unknown[][]): EntryCollectorFunction {
	return (value: unknown, key: unknown) => {
		target[target.length] = [key, value]
	}
}

/**
 * Snapshots the genuine contents of a caller's `Set` without running an iterator.
 *
 * @remarks
 * `Set.prototype[Symbol.iterator]` is a caller-writable member, and every other
 * view of the same collection disagrees with a replaced one: an iterator that
 * silently skips the non-string in `new Set(['a', 42])` made `setOf(isString)`
 * answer `true` while `forEach` and `size` still reported the real contents. The
 * sibling `arrayOf` already read its caller's collection through captured
 * reflection, so the exclusion was not even self-consistent within one file.
 * `forEach` is the only complete view of `[[SetData]]` that runs no iterator, so
 * it is dispatched here from the captured table.
 *
 * @param value - The set whose genuine entries to snapshot
 * @returns A frozen entry snapshot, or a failure carrying the exact thrown value
 *
 * @example
 * ```ts
 * readSetEntries(new Set(['a', 42])) // { success: true, value: ['a', 42] }
 * ```
 */
export function readSetEntries(value: ReadonlySet<unknown>): Result<readonly unknown[]> {
	return attempt(() => {
		const collected: unknown[] = []
		INTRINSICS.reflect.apply(INTRINSICS.sweep, value, [
			(entry: unknown) => {
				collected[collected.length] = entry
			},
		])
		return INTRINSICS.freeze(collected)
	})
}

/**
 * Snapshots the genuine entries of a caller's `Map` without running an iterator.
 *
 * @remarks
 * The `Map` half of {@link readSetEntries}, with one further replaceable
 * dispatch removed: destructuring `for (const [key, value] of map)` reads
 * `Map.prototype[Symbol.iterator]` AND `Array.prototype[Symbol.iterator]` for
 * every pair, so a substituting iterator could rename a key or replace a value
 * while every downstream structural check still passed. Each pair is read
 * positionally from a list this package built.
 *
 * @param value - The map whose genuine entries to snapshot
 * @returns A frozen `[key, value]` pair snapshot, or a failure carrying the exact thrown value
 *
 * @example
 * ```ts
 * readMapEntries(new Map([['a', 1]])) // { success: true, value: [['a', 1]] }
 * ```
 */
export function readMapEntries(
	value: ReadonlyMap<unknown, unknown>,
): Result<ReadonlyArray<readonly unknown[]>> {
	return attempt(() => {
		const collected: unknown[][] = []
		INTRINSICS.reflect.apply(INTRINSICS.pairs, value, [collectEntries(collected)])
		return INTRINSICS.freeze(collected)
	})
}

/**
 * Reads a regular expression's source text through the captured accessor.
 *
 * @remarks
 * `RegExp.prototype.source` is an ACCESSOR on a shared prototype, so replacing
 * its getter changes what every pattern in the realm reports — not only the
 * caller's own. A getter answering `'.*'` made `compileSchema` publish
 * `pattern: ".*"` inside a frozen schema and made `isRegExp('x')` answer `true`.
 * Reading the descriptor per call, as an earlier round did, captures nothing:
 * capture is decided by WHEN the reference is taken.
 *
 * @param pattern - The candidate regular expression to read
 * @returns The pattern's source text, or `undefined` when it cannot be read as a string
 * @throws The exact value the captured accessor throws for a receiver that is not a pattern
 *
 * @example
 * ```ts
 * readPatternSource(/^a+$/) // '^a+$'
 * ```
 */
export function readPatternSource(pattern: unknown): string | undefined {
	const read = INTRINSICS.expression
	if (read === undefined) return undefined
	const source: unknown = INTRINSICS.reflect.apply(read, pattern, [])
	return isString(source) ? source : undefined
}

/**
 * Reads a regular expression's flag text through the captured accessor.
 *
 * @remarks
 * The flags half of {@link readPatternSource}, on the same captured-accessor terms and
 * for the same reason.
 *
 * @param pattern - The candidate regular expression to read
 * @returns The pattern's flag text, or `undefined` when it cannot be read as a string
 * @throws The exact value the captured accessor throws for a receiver that is not a pattern
 *
 * @example
 * ```ts
 * readPatternFlags(/^a+$/giu) // 'giu'
 * ```
 */
export function readPatternFlags(pattern: unknown): string | undefined {
	const read = INTRINSICS.modifiers
	if (read === undefined) return undefined
	const flags: unknown = INTRINSICS.reflect.apply(read, pattern, [])
	return isString(flags) ? flags : undefined
}

/**
 * Determines whether a string is in the language of a pattern this package owns.
 *
 * @remarks
 * The pattern-membership answer, asked exactly as {@link matchesMember} asks the
 * literal one, and asked through `exec` rather than `test` on purpose:
 * `RegExp.prototype.test` is spec-defined in terms of `RegExpExec`, which
 * re-reads `exec` off the receiver, so even a CAPTURED `test` still answers
 * whatever the caller installed. Replacing either member decided what `matchOf`,
 * `stringOf`, `contract.is`, `contract.parse`, `audit`, `explain` and the format
 * inferers published — a wrong yes for a non-member and a wrong no for a member,
 * silently.
 *
 * @param pattern - The owned pattern to apply
 * @param value - The string to test
 * @returns True if the pattern genuinely matches; false otherwise
 *
 * @example
 * ```ts
 * matchesPattern(/^[0-9a-f]+$/, '1a2f') // true
 * ```
 */
export function matchesPattern(pattern: RegExp, value: string): boolean {
	return INTRINSICS.reflect.apply(INTRINSICS.captures, pattern, [value]) !== null
}

/**
 * Checks whether a string's length in code points falls within optional bounds.
 *
 * @remarks
 * Counts what JSON Schema's `minLength` and `maxLength` count: a surrogate pair is
 * one, and a lone surrogate is one. A string holds at most `.length` code points and
 * at least half that, so `.length` decides every bound it can with no count. The
 * count runs only where a bound sits between those two figures, which limits its
 * work to about twice the bound rather than to the size of the string.
 *
 * @param value - The string to measure
 * @param min - The inclusive lower bound, when there is one
 * @param max - The inclusive upper bound, when there is one
 * @returns True if the code-point count is within every present bound; false otherwise
 *
 * @example
 * ```ts
 * matchesStringLength('😀😀', undefined, 2) // true
 * matchesStringLength('😀', 2, undefined) // false
 * ```
 */
export function matchesStringLength(
	value: string,
	min: number | undefined,
	max: number | undefined,
): boolean {
	const length = value.length
	if (min !== undefined && length < min) return false
	if (max !== undefined && length > 2 * max) return false
	if (
		(min === undefined || INTRINSICS.ceil(length / 2) >= min) &&
		(max === undefined || length <= max)
	) {
		return true
	}
	// The code points are the units less the pairs. `max` holds at `length - max` pairs,
	// and `min` fails one past `length - min`, so the walk stops at whichever it reaches.
	const pairs = computeSurrogatePairs(value, length - (min === undefined ? (max ?? 0) : min - 1))
	const points = length - pairs
	return (min === undefined || points >= min) && (max === undefined || points <= max)
}

/**
 * Counts the surrogate pairs in a string, stopping at a limit.
 *
 * @remarks
 * A regular-expression literal builds a fresh `RegExp` per evaluation, so this call
 * owns the `lastIndex` that is its cursor, and the captured `exec` reads the internal
 * slots and no member a caller can replace. Text with no surrogate costs one native
 * scan, and a string of pairs costs one `exec` per pair up to the limit.
 *
 * @param value - The string to scan
 * @param limit - The count to stop at
 * @returns The number of surrogate pairs, or `limit` when the string holds at least that many
 *
 * @example
 * ```ts
 * computeSurrogatePairs('😀a😀', 8) // 2
 * computeSurrogatePairs('😀😀😀', 2) // 2
 * ```
 */
export function computeSurrogatePairs(value: string, limit: number): number {
	const pair = /[\uD800-\uDBFF][\uDC00-\uDFFF]/g
	const steps = limit > 0 ? INTRINSICS.ceil(limit) : 0
	for (const step of iterateIndices(() => steps)) {
		if (INTRINSICS.reflect.apply(INTRINSICS.captures, pair, [value]) === null) return step
	}
	return steps
}

/**
 * Refuses an options record that holds a key its builder does not read.
 *
 * @remarks
 * The door for an option that decides what a contract accepts, where a misspelled key
 * would otherwise read as an absent option and fail open. It looks at own enumerable
 * string keys, so an inherited or symbol-keyed member is not a misspelling.
 *
 * @param source - The builder options, when there are any
 * @param keys - The keys that builder reads
 * @param builder - The builder name used in the refusal
 * @param shape - The shape category used in structured error context
 * @throws {ContractError} When the record holds any other key
 *
 * @example
 * ```ts
 * refuseOptionKeys({ strict: true }, ['strict'], 'schemaToShape', 'schema') // returns
 * refuseOptionKeys({ strct: true }, ['strict'], 'schemaToShape', 'schema') // throws
 * ```
 */
export function refuseOptionKeys(
	source: object | undefined,
	keys: readonly string[],
	builder: string,
	shape: string,
): void {
	if (source === undefined) return
	const strays: readonly string[] = INTRINSICS.reflect.apply(
		INTRINSICS.select,
		readIndexView(INTRINSICS.keys(source)),
		[
			(key: string) =>
				!INTRINSICS.reflect.apply(INTRINSICS.some, keys, [(name: string) => name === key]),
		],
	)
	const first = strays[0]
	if (first === undefined) return
	const known: string = INTRINSICS.reflect.apply(INTRINSICS.join, keys, [', '])
	throw new ContractError(
		`${builder}: unknown option ${preview(first)}; the options are ${known}`,
		{ code: 'structure', context: { path: [first], shape } },
	)
}

/**
 * Escapes every regular-expression metacharacter in a text, so the text
 * matches literally inside a larger `RegExp` source.
 *
 * @remarks
 * Prefixes each of `\ ^ $ . * + ? ( ) [ ] { } |` with a backslash and leaves
 * every other character, `-` and `/` included, unchanged; the empty string
 * returns unchanged. The escape is an INDEXED character map rather than
 * `String.prototype.replace`, which dispatches through the caller-writable
 * `RegExp.prototype[Symbol.replace]` and `exec` members.
 *
 * @param value - The literal text to escape
 * @returns The text with every metacharacter backslash-escaped
 *
 * @example
 * ```ts
 * escapeRegExp('a.b*c') // 'a\\.b\\*c'
 * new RegExp(`^${escapeRegExp('a.b')}$`).test('axb') // false
 * ```
 */
export function escapeRegExp(value: string): string {
	const metacharacters = collectMembers([
		'\\',
		'^',
		'$',
		'.',
		'*',
		'+',
		'?',
		'(',
		')',
		'[',
		']',
		'{',
		'}',
		'|',
	])
	const characters = INTRINSICS.from(
		iterateIndices(() => value.length),
		(index) => (matchesMember(metacharacters, value[index]) ? `\\${value[index]}` : value[index]),
	)
	return INTRINSICS.reflect.apply(INTRINSICS.join, characters, [''])
}

/**
 * Rebuilds a caller's regular expression as a stateless pattern this package
 * owns.
 *
 * @remarks
 * Strips the stateful `g` / `y` flags so repeated checks are stable and the
 * caller's `lastIndex` never moves. The strip is an INDEXED character filter
 * rather than `String.prototype.replaceAll`, which is itself a caller-writable
 * member: a substitute answering `'i'` made `matchOf(/^abc$/)` accept `'ABC'` —
 * the package building a case-insensitive pattern the developer never wrote.
 *
 * @param pattern - The caller's regular expression
 * @returns An owned, stateless equivalent
 * @throws The exact value thrown when the pattern's source or flags cannot be read
 *
 * @example
 * ```ts
 * readPattern(/^a+$/gy) // /^a+$/
 * ```
 */
export function readPattern(pattern: RegExp): RegExp {
	const source = readPatternSource(pattern)
	const flags = readPatternFlags(pattern)
	if (source === undefined || flags === undefined) {
		throw new INTRINSICS.error('Pattern source and flags could not be read')
	}
	const characters = INTRINSICS.from(
		iterateIndices(() => flags.length),
		(index) => flags[index],
	)
	const selected = INTRINSICS.reflect.apply(INTRINSICS.select, readIndexView(characters), [
		(flag: string | undefined) => flag !== undefined && flag !== 'g' && flag !== 'y',
	])
	const stateless: string = INTRINSICS.reflect.apply(INTRINSICS.join, selected, [''])
	return new INTRINSICS.pattern(source, stateless)
}

/**
 * Rebuilds a declaration's regular expression as a stateless pattern this
 * package owns, and refuses an unreadable one under the reader's own name.
 *
 * @remarks
 * The one construction the compiled string leaves and `stringOf` share.
 * {@link readPattern} strips `g` and `y`, so the result carries no `lastIndex`
 * an answer could move and one rebuild answers every value alike — which is
 * what lets a compiled door take the read while the plan is built and hold the
 * rebuild for the plan's life, instead of minting a `RegExp` per answered
 * value. The read runs through {@link readValue}, so a source or flags that
 * cannot be read refuses with this module's uniform `pattern` diagnostic under
 * the reader that asked, rather than with the host's raw `TypeError`.
 *
 * @param pattern - The declaration's regular expression to rebuild
 * @param reader - The public reader name the diagnostic carries
 * @returns An owned, stateless equivalent of the declaration's pattern
 * @throws {ContractError} Thrown when the pattern's source or flags cannot be
 *         read, coded `pattern` as `<reader>: pattern could not be read`
 *
 * @example
 * ```ts
 * ownPattern(/^a+$/gy, 'stringOf') // /^a+$/
 * ```
 */
export function ownPattern(pattern: RegExp, reader: string): RegExp {
	return readValue(() => readPattern(pattern), reader, {
		subject: 'pattern',
		code: 'pattern',
		context: { shape: 'string' },
	})
}

/**
 * Pins every own member of a class prototype as a non-configurable member —
 * non-writable too when it is a data property — and verify the pin took.
 *
 * @remarks
 * The other half of the structural answer. Membership answers moved off class
 * methods entirely, but a class this package EXPORTS still has methods its own
 * modules dispatch through — `cloneShape` reaches `ShapeCloner.prototype.clone`,
 * and one assignment there made `compileSchema` publish whatever the caller
 * chose while `compileSchema` itself was never touched. That is the same defect
 * as a replaced host member with the package's own name on it, so every exported
 * class pins its prototype while it is DEFINED.
 *
 * The pin buys exactly this: no code that runs AFTER this class is defined can
 * replace a member on its prototype. It reaches no earlier, in exactly the case
 * {@link INTRINSICS} already states and does not defend — ESM evaluates imports
 * in source order, so a module that evaluates before this package has already
 * run.
 *
 * Placement goes through the captured `Reflect.defineProperty`, which ANSWERS
 * instead of throwing, and the answer is then corroborated by reading the
 * descriptor back. Installing is not reading: a pin that silently did not happen
 * is indistinguishable from one that did until something asks, so this asks. The
 * residual is named rather than denied: an adversary who also answers the
 * verifying descriptor read defeats this, and that adversary already chose what
 * {@link INTRINSICS} captured.
 *
 * {@link ContractError} is the one exempt class, and it inlines this body rather
 * than calling it: `errors.ts` sits beneath this module in the graph — this file
 * imports it — so reaching back for the helper would invert the dependency, the
 * same reason {@link isContractError} carries its own `try` / `catch`. That copy
 * is held aligned with this one, accessor branch and answering placement
 * included. Every other exported class calls this helper.
 *
 * @param prototype - The class prototype to pin
 * @param owner - The class name used in the refusal
 * @throws {ContractError} When a member cannot be pinned or the pin cannot be verified
 *
 * @example
 * ```ts
 * class Widget { static { pinMembers(Widget.prototype, 'Widget') } }
 * ```
 */
export function pinMembers(prototype: object, owner: string): void {
	const members = INTRINSICS.reflect.members(prototype)
	for (const index of iterateIndices(() => members.length)) {
		const key = members[index]
		if (key === undefined) continue
		// An ACCESSOR is pinned by its configurability alone. `writable` belongs to
		// a data property, and asking for it on a getter REPLACES the accessor with
		// a data property holding `undefined` — a pin that silently deletes the
		// member it was protecting, which is the failure mode this whole helper
		// exists to make impossible.
		const declared = INTRINSICS.describe(prototype, key)
		const accessor = declared !== undefined && !INTRINSICS.own(declared, 'value')
		// Null-prototype, so a field the descriptor omits is never read from `Object.prototype`.
		const pin = accessor
			? { __proto__: null, configurable: false }
			: { __proto__: null, writable: false, configurable: false }
		INTRINSICS.reflect.define(prototype, key, pin)
		const pinned = INTRINSICS.describe(prototype, key)
		if (pinned?.configurable !== false || (!accessor && pinned.writable !== false)) {
			throw new ContractError(`${owner}: a prototype member could not be pinned`, {
				code: 'structure',
				context: { shape: owner, received: preview(key) },
			})
		}
	}
}

// === Result helpers

/**
 * Boxes a value as the {@link Success} branch of a {@link Result}.
 *
 * @param value - The value to box, retained exactly
 * @returns A fresh `{ success: true, value }` record
 *
 * @example
 * ```ts
 * success(42) // { success: true, value: 42 }
 * ```
 */
export function success<T>(value: T): Success<T> {
	return { success: true, value }
}

/**
 * Boxes an error as the {@link Failure} branch of a {@link Result}.
 *
 * @param error - The error to box, retained exactly
 * @returns A fresh `{ success: false, error }` record
 *
 * @example
 * ```ts
 * failure('offline') // { success: false, error: 'offline' }
 * ```
 */
export function failure<E>(error: E): Failure<E> {
	return { success: false, error }
}

/**
 * Narrows a {@link Result} to its {@link Success} branch.
 *
 * @param result - The result to narrow
 * @returns True if the result succeeded; false otherwise
 *
 * @example
 * ```ts
 * isSuccess(success(1)) // true
 * ```
 */
export function isSuccess<T, E>(result: Result<T, E>): result is Success<T> {
	return result.success
}

/**
 * Narrows a {@link Result} to its {@link Failure} branch.
 *
 * @param result - The result to narrow
 * @returns True if the result failed; false otherwise
 *
 * @example
 * ```ts
 * isFailure(failure('offline')) // true
 * ```
 */
export function isFailure<T, E>(result: Result<T, E>): result is Failure<E> {
	return !result.success
}

/**
 * Invokes a callback once and synchronously captures its exact outcome as a
 * {@link Result}.
 *
 * @remarks
 * The sanctioned never-throw boundary for the guards, required by
 * `.claude/rules/patterns.md` § Validation and contracts. The
 * `whereOf`, `lazyOf`, and `transformOf` combinators invoke caller-supplied
 * callbacks *inside* a guard body, yet a guard must NEVER throw — it returns a
 * `boolean`. This converts a throwing callback into a `Failure` so the
 * surrounding guard can treat it as a non-match instead of propagating the
 * exception, written once and shared rather than copy-pasted as ad-hoc
 * `try`/`catch`. The return or thrown value is retained exactly and is never
 * inspected, coerced, cloned, frozen, or mutated. A returned Promise or
 * thenable is an ordinary successful value; later settlement is outside this
 * synchronous boundary. {@link isContractError} does not use this boundary and
 * is not an exception to it: it carries its own `try`/`catch` inside the class
 * body, because `errors.ts` cannot import this module without inverting the
 * dependency. A guard whose totality rests on an
 * argument that nothing inside it can throw is one refactor away from throwing.
 *
 * @param callback - The callback to invoke with no arguments
 * @returns A `Success` carrying the exact return value, or a `Failure` carrying
 *          the exact thrown value as `unknown`
 *
 * @example
 * ```ts
 * const outcome = attempt(() => predicate(value))
 * return isSuccess(outcome) && outcome.value
 * ```
 */
export function attempt<T>(callback: () => T): Result<T> {
	try {
		return success(callback())
	} catch (error) {
		return failure(error)
	}
}

/**
 * Settles a callback's outcome, synchronous or awaited, as a {@link Result}.
 *
 * @remarks
 * Runs the callback one time. A synchronous throw, a rejection, and a thenable whose `then`
 * throws each answer a `Failure` carrying the exact thrown value, and the returned promise never
 * rejects. Use {@link attempt} where the callback is synchronous.
 *
 * @param callback - The callback to invoke with no arguments
 * @returns A `Success` carrying the awaited value, or a `Failure` carrying the exact thrown value
 *
 * @example
 * ```ts
 * const outcome = await settle(async () => readFile(path))
 * ```
 */
export async function settle<T>(callback: () => T | PromiseLike<T>): Promise<Result<T>> {
	try {
		return success(await callback())
	} catch (error) {
		return failure(error)
	}
}

/**
 * Renders a thrown value as a non-empty message.
 *
 * @remarks
 * Reads an `Error`'s `message` and converts any other value with the `String`
 * function {@link INTRINSICS} captured at load, so a symbol renders as
 * `Symbol(description)` and a caller that replaces the global `String` does not
 * change the result. Returns `'unknown failure'` when
 * that read throws, as a throwing `message` getter or `toString` method does,
 * when an `Error`'s `message` is not a string, and when the rendered text is
 * empty. Never throws.
 *
 * @param error - The caught value, of any shape
 * @returns The rendered message, never empty
 *
 * @example
 * ```ts
 * errorToMessage(new Error('boom')) // 'boom'
 * errorToMessage('') // 'unknown failure'
 * ```
 */
export function errorToMessage(error: unknown): string {
	const read = attempt(() => (isError(error) ? error.message : INTRINSICS.text(error)))
	return isSuccess(read) && isString(read.value) && read.value.length > 0
		? read.value
		: 'unknown failure'
}

/**
 * Reads a value through the shared containment boundary or refuses it with the
 * contract module's uniform read diagnostic.
 *
 * @remarks
 * Unlike {@link attempt}, this is not an optional-result boundary: a caller
 * has committed to reading the supplied value, so a failed read cannot be
 * represented as absence or another permissive answer. Every reader using
 * this helper throws with the same `<reader>: <subject> could not be read`
 * message shape and retains the exact thrown value as its cause. Required
 * structural readers use the defaults; pattern readers supply `pattern` for
 * both the subject and code.
 *
 * @param callback - The read operation to perform
 * @param reader - The public reader name used in the diagnostic
 * @param options - Optional subject, code, and structured context
 * @returns The successfully read value
 * @throws {ContractError} When the read operation fails
 *
 * @example
 * ```ts
 * readValue(() => source.value, 'parseRecord')
 * ```
 */
export function readValue<T>(callback: () => T, reader: string, options?: ReadValueOptions): T {
	const diagnostics = attempt(() => {
		const source = options?.context
		// Every consumed field is projected through a literal that already OWNS
		// every consumed name, so an absent field resolves to that own `undefined`
		// instead of leaving the container for `Object.prototype` — which every
		// caller can write. An unqualified `source.path` on a context literal
		// carrying only `shape` is an ordinary `Get`, and it walked, so a polluted
		// prototype chose what a refusal this module authored published and
		// retained the caller's object by identity. Spread copies own enumerable
		// properties only through the spec's own copy operation, so the projection
		// stays own-only without dispatching through a replaceable global. The
		// copy stays EAGER because performing it is what refuses an untrusted
		// context: a throwing getter on any own key — advertised or not — must
		// refuse this call whether or not the callback goes on to succeed.
		const owned =
			source === undefined
				? undefined
				: {
						path: undefined,
						shape: undefined,
						limit: undefined,
						received: undefined,
						faults: undefined,
						...source,
					}
		const requested = options?.code
		const subject = options?.subject
		// Membership over the one declared vocabulary, not a re-spelled chain of
		// equality tests: a copy of the union written here drifts from it silently,
		// and the copy this replaced had already lost `expansion`, so a door asking
		// for that code published `structure` instead.
		const code: ContractCode =
			requested !== undefined &&
			INTRINSICS.reflect.apply(INTRINSICS.some, CONTRACT_CODES, [
				(known: ContractCode) => known === requested,
			])
				? requested
				: 'structure'
		return {
			reader: isString(reader) ? reader : 'readValue',
			subject: isString(subject) ? subject : 'value',
			code,
			owned,
		}
	})
	if (isFailure(diagnostics)) {
		throw new ContractError('readValue: options could not be read', {
			code: 'structure',
			cause: diagnostics.error,
		})
	}
	const outcome = attempt(callback)
	if (isFailure(outcome)) {
		// Only a refusal publishes a context, so the published object is assembled
		// in this branch rather than beside the copy. `owned` already holds copied
		// values, so assembling it outside the contained read cannot throw.
		const owned = diagnostics.value.owned
		const context =
			owned === undefined
				? undefined
				: {
						...(owned.path === undefined ? {} : { path: owned.path }),
						...(owned.shape === undefined ? {} : { shape: owned.shape }),
						...(owned.limit === undefined ? {} : { limit: owned.limit }),
						...(owned.received === undefined ? {} : { received: owned.received }),
						...(isAuditFaults(owned.faults) ? { faults: owned.faults } : {}),
					}
		throw new ContractError(
			`${diagnostics.value.reader}: ${diagnostics.value.subject} could not be read`,
			{
				code: diagnostics.value.code,
				...(context === undefined ? {} : { context }),
				cause: outcome.error,
			},
		)
	}
	return outcome.value
}

/**
 * Refuses a value that fails a guard with a located, uniform diagnostic, and narrows it when the
 * guard holds.
 *
 * @remarks
 * Runs the guard inside {@link holds}, so a guard that throws refuses. The refusal reads
 * `<door>: <path> must be <limit>` and carries `path`, `limit`, and the {@link preview} of the
 * value as context. The code defaults to `bound`.
 *
 * @param value - The value to check
 * @param guard - The predicate that decides whether the value is acceptable
 * @param door - The public door name used in the diagnostic
 * @param options - The location, the limit text, and an optional code
 * @throws {ContractError} When the guard refuses or throws
 *
 * @example
 * ```ts
 * refuseValue(options.size, isSafeInteger, 'openStore', { path: ['size'], limit: 'a safe integer' })
 * ```
 */
export function refuseValue<T>(
	value: unknown,
	guard: Guard<T>,
	door: string,
	options: RefuseValueOptions,
): asserts value is T {
	if (holds(() => guard(value))) return
	const { path, limit } = options
	throw new ContractError(
		`${door}: ${renderPath(isString(path) ? [path] : path)} must be ${limit}`,
		{
			code: options.code ?? 'bound',
			context: { path, limit, received: preview(value) },
		},
	)
}

/**
 * Builds the {@link ContractError} that reports an admission refusal.
 *
 * @remarks
 * The message is `<door>: ` followed by {@link describeFaults} over the refusal's faults with the
 * optional schema, or `<door>: value could not be read` when the refusal holds no fault. The code
 * is `structure`, the context carries the first fault's path and every fault, and the cause is the
 * refusal's own `cause` when it has one.
 *
 * @param refusal - The refusal an admission door answered
 * @param door - The public door name used in the diagnostic
 * @param schema - The optional schema whose keys the summary names
 * @returns The error, ready to throw
 *
 * @example
 * ```ts
 * throw refusalToError({ faults: [{ reason: 'extra', path: ['typo'] }] }, 'openStore')
 * ```
 */
export function refusalToError(
	refusal: ContractRefusal,
	door: string,
	schema?: JSONSchema,
): ContractError {
	const { faults } = refusal
	const first = faults[0]
	return new ContractError(
		first === undefined
			? `${door}: value could not be read`
			: `${door}: ${describeFaults(faults, schema)}`,
		{
			code: 'structure',
			context: first === undefined ? { faults } : { path: extractPath(first), faults },
			...(INTRINSICS.own(refusal, 'cause') ? { cause: refusal.cause } : {}),
		},
	)
}

/**
 * Runs a public door's whole body and publishes only this package's error class.
 *
 * @remarks
 * The other half of the answer {@link INTRINSICS} gives, and the half that does
 * not depend on anyone enumerating anything. Capture removes a named dispatch;
 * this removes the CONSEQUENCE of every dispatch a door's path still makes,
 * named or not. Four consecutive rounds fixed the statements they were shown
 * and were defeated by a statement one line later, because a boundary placed
 * per statement is only ever as complete as the last sweep. A boundary at the
 * door composes: whatever the body reaches, and whatever a caller installs
 * under it, the door publishes a {@link ContractError} or the value it
 * promised.
 *
 * A {@link ContractError} reaching this boundary passes through by identity —
 * the diagnosis a door spent its whole body computing is the point of the door,
 * and rewrapping it would demote it to a cause. The mechanism is
 * {@link isContractError}, which establishes CLASS MEMBERSHIP; it does not and
 * cannot establish that this package authored the error, and the passthrough is
 * described by what it tests rather than by what it intends. Anything else is a
 * host failure the caller arranged, so it is republished under the door's own
 * name with the exact thrown value retained as `cause`.
 *
 * Its population is exactly the public doors that can refuse — every door whose
 * TSDoc carries `@throws {ContractError}`, and no door whose body cannot throw
 * at all. A wrapper around a body that only allocates a closure buys nothing
 * and misreports where the refusals are.
 *
 * Use {@link readValue} instead where a single read has its own subject and
 * deserves its own diagnostic; use this where the subject is the door.
 *
 * @param callback - The door body to run
 * @param door - The public door name used in the diagnostic
 * @param options - Optional code and structured context for the published refusal
 * @returns The body's exact return value
 * @throws {ContractError} The body's own refusal, or a coded translation of a host failure
 *
 * @example
 * ```ts
 * export function nullShape(options?: NullShapeOptions): NullShape {
 * 	return contain(() => buildNullShape(options), 'nullShape')
 * }
 * ```
 */
export function contain<T>(callback: () => T, door: string, options?: ContainOptions): T {
	const outcome = attempt(callback)
	if (isSuccess(outcome)) return outcome.value
	if (isContractError(outcome.error)) throw outcome.error
	throw new ContractError(`${door}: a host operation this door depends on failed`, {
		code: options?.code ?? 'structure',
		...(options?.context === undefined ? {} : { context: options.context }),
		cause: outcome.error,
	})
}

/**
 * Invokes a predicate through the sanctioned never-throw boundary.
 *
 * @remarks
 * Backs the `instanceof`-based validators and every container combinator's element
 * walk. The answer is `true` only for the boolean literal `true`; a throw and every
 * other return are `false`.
 *
 * @param callback - The predicate to invoke with no arguments
 * @returns True if the callback returns the boolean value `true`; false otherwise
 *
 * @example
 * ```ts
 * holds(() => value instanceof Widget) // false when inspection throws
 * ```
 */
export function holds(callback: () => boolean): boolean {
	const outcome = attempt(callback)
	return isSuccess(outcome) && outcome.value === true
}

/**
 * Determines whether a value carries the plain-record brand, raising an untrusted
 * prototype observation instead of answering it.
 *
 * @remarks
 * THE single record-brand rule: a plain record is a non-array object whose
 * prototype is `null`, or is a realm's `Object.prototype`. Realm-agnosticism is
 * why the second arm cannot compare against this realm's
 * `Object.prototype` — a plain object from another `vm.Context`, iframe, or
 * worker inherits from THAT realm's `Object.prototype`, which is a different
 * object. The earlier rule accepted any prototype that itself had a `null`
 * prototype, which every realm's `Object.prototype` satisfies — and so does a
 * class prototype a caller reparented to `null`, which is how a class instance
 * laundered through every ownership door. A foreign `Object.prototype` is
 * therefore identified by the own members ECMAScript requires every realm to
 * put on it (`constructor`, `hasOwnProperty`, `isPrototypeOf`,
 * `propertyIsEnumerable`, `toLocaleString`, `toString`, `valueOf`), each read
 * through its own DESCRIPTOR so no accessor on an untrusted prototype ever runs.
 * Each must be an own DATA property whose value is a FUNCTION — true of every
 * conformant realm, so the requirement costs a genuine foreign record nothing,
 * and it refuses the cheapest fake (stamping the mandated names with
 * `undefined`) for free.
 *
 * That is a structural test, not a provenance one, and the residual is stated
 * as exactly what it is: a FUNCTION-VALUED fake passes, and this realm's own
 * `Object.prototype` supplies those functions to stamp, so the price is a
 * few lines rather than nothing. Reparenting a class prototype to `null` and
 * stamping the mandated names with real functions passes; so does leaving the
 * class untouched and putting a `Proxy` in prototype position that reports
 * `null` as its own prototype and answers those descriptor reads with
 * functions. In both cases the value is a live class instance whose methods are
 * still reachable on it. A further own-key SUBSET rule buys even less: it
 * refuses a fake that left methods on its prototype and accepts the same
 * class with those methods moved onto the instance, where they are
 * indistinguishable from a plain record's function
 * properties — so it raises the fake's price and narrows the realm-agnostic
 * arm this rule exists to keep open. What the pass buys is acceptance at
 * brand-governed doors and nothing after it: every ownership engine publishes a
 * frozen plain record built only from captured data, so no class instance,
 * class behavior, or fabricated prototype survives into a snapshot.
 *
 * `Object.create(<null-prototype object>)` is refused, and NOT because it is
 * structurally identical to a reparented class instance — it is not, because a
 * class prototype always owns `constructor` and a bare `Object.create(null)`
 * owns nothing. It is refused as policy: no realm produces that chain for a
 * plain object, no consumer of it has been named, and a caller erases the
 * difference by deleting `constructor`.
 *
 * This is the diagnosing form, deliberately NOT total: a revoked `Proxy` or a
 * untrusted `getPrototypeOf` trap throws out of it, so an ownership engine can
 * report an unreadable value as a failed read with the exact cause rather than
 * as a well-formed structural refusal. {@link isRecord} is the total form for
 * every guard consumer and contains that throw as `false`.
 *
 * @param value - The value whose record brand to inspect
 * @returns True if the value is a plain record; false otherwise
 * @throws The exact value thrown by an untrusted brand observation
 *
 * @example
 * ```ts
 * matchesRecordBrand({})                    // true
 * matchesRecordBrand(Object.create(null))   // true
 * matchesRecordBrand(new Date())            // false
 * ```
 */
export function matchesRecordBrand(value: unknown): boolean {
	if (!isObject(value) || INTRINSICS.array(value)) return false
	const prototype = INTRINSICS.prototype(value)
	if (prototype === null || prototype === INTRINSICS.base) return true
	if (INTRINSICS.prototype(prototype) !== null) return false
	const mandated = [
		'constructor',
		'hasOwnProperty',
		'isPrototypeOf',
		'propertyIsEnumerable',
		'toLocaleString',
		'toString',
		'valueOf',
	]
	// Indexed, not iterated: `for…of` over an array this module built still reads
	// `Array.prototype[Symbol.iterator]`, a caller-writable member, and an
	// iterator yielding a name this list never held decides a brand verdict.
	for (const index of iterateIndices(() => mandated.length)) {
		const member = mandated[index]
		if (member === undefined) return false
		// A descriptor read, not a value read: it answers ownership, data-ness and
		// the member's kind in one observation while running no accessor an untrusted
		// prototype installed. Every realm's members are function-valued data
		// properties, so requiring that costs a genuine realm nothing and costs a
		// forger the work of finding seven functions to stamp.
		const descriptor = INTRINSICS.describe(prototype, member)
		if (descriptor === undefined || !INTRINSICS.own(descriptor, 'value')) return false
		if (typeof descriptor.value !== 'function') return false
	}
	return true
}

/**
 * Reads a shape builder's map of child shapes into a frozen null-prototype snapshot.
 *
 * @remarks
 * Reads each own enumerable string key one time, so a key named `__proto__` lands as an own
 * member and a later edit to the caller's map cannot reach the snapshot. The children are kept
 * by identity.
 *
 * @param map - The caller's map of child shapes
 * @param door - The builder the refusal names
 * @param field - The builder field that holds the map
 * @param shape - The shape category the refusal names
 * @returns The frozen snapshot
 * @throws {ContractError} When a read fails, or when the map is not a plain record
 *
 * @example
 * ```ts
 * readShapeMap({ city: stringShape() }, 'objectShape', 'properties', 'object').city // the same string shape
 * ```
 */
export function readShapeMap<P extends Readonly<Record<string, ContractShape>>>(
	map: P,
	door: string,
	field: string,
	shape: string,
): P {
	const input: unknown = map
	const copied = readValue(
		() => {
			const record = matchesRecordBrand(input)
			const keyList = isObject(input) ? INTRINSICS.keys(input) : []
			const entries: ReadonlyArray<readonly [string, PropertyDescriptor]> =
				INTRINSICS.reflect.apply(INTRINSICS.project, readIndexView(keyList), [
					(key: string) => [
						key,
						{
							value: INTRINSICS.reflect.read(map, key),
							enumerable: true,
							configurable: true,
							writable: true,
						},
					],
				])
			const descriptors = INTRINSICS.record<PropertyDescriptor>({
				[Symbol.iterator]: INTRINSICS.reflect.apply(INTRINSICS.bind, INTRINSICS.iterator, [
					entries,
				]),
			})
			const snapshot: { [K in keyof P]: P[K] } = INTRINSICS.create(null, descriptors)
			return { record, snapshot: INTRINSICS.freeze(snapshot) }
		},
		door,
		{ subject: field, context: { path: [field], shape } },
	)
	if (!copied.record) {
		throw new ContractError(`${door}: ${field} must be a plain record`, {
			code: 'structure',
			context: { path: [field], shape },
		})
	}
	return copied.snapshot
}

/**
 * Collects an array's entries through its reflected own-index population.
 *
 * @remarks
 * Reads `length` once and one reflected own-key population, then corroborates
 * and reads only those reflected canonical indices in ascending order. The
 * native entries retain actual holes: reading one yields `undefined`, while
 * own membership remains absent. Its work is proportional to the reflected
 * population, so a length-driven consumer must require `dense` or carry an
 * independent bound. `exact` is false when the population holds any key other
 * than a canonical index or `length`, a symbol key included. A population that
 * is exactly the canonical indices in ascending order followed by `length` is
 * copied straight by index under the same per-index corroboration, and answers
 * with the same entries, the same `dense` and `exact` facts, and the same
 * refusals as the walk. Caller-defined iteration is ignored. A descriptor-only
 * index omitted from reflection is deliberately outside this lens and remains a
 * hole. `4294967295` is metadata rather than an array index. Every call returns
 * a fresh unfrozen read; {@link readArrayEntries} freezes it.
 *
 * @param value - The array whose reflected indexed entries to collect
 * @returns The entries with their `dense` and `exact` facts
 * @throws The exact thrown value when length, reflection, membership, or
 *         indexed value observation throws, and an `Error` on a non-native
 *         length or a view disagreement
 *
 * @example
 * ```ts
 * collectArrayEntries([1, 2]) // { entries: [1, 2], dense: true, exact: true }
 * ```
 */
export function collectArrayEntries<T>(value: readonly T[]): ArrayRead<T> {
	const length = value.length
	if (!INTRINSICS.safe(length) || length < 0 || length > 2 ** 32 - 1) {
		throw new INTRINSICS.error('Array length is outside the native array domain')
	}
	const members = INTRINSICS.reflect.members(value)
	// One canonicality question, asked once: the reported population is the
	// ascending index texts and `length`, and nothing else. The scan stops at
	// the first disagreement, so a population that fails the question pays for
	// the prefix it shares with a canonical one before it walks.
	let canonical = members.length === length + 1 && members[length] === 'length'
	for (let index = 0; canonical && index < length; index++) {
		// Bounded by the table's own length: a read past its end answers from `Array.prototype`.
		canonical =
			members[index] === (index < INDEX_TEXTS.length ? INDEX_TEXTS[index] : INTRINSICS.text(index))
	}
	if (canonical) {
		// An array-like with no prototype reaches no iterator and no caller member. The copy
		// gives every index an own slot before the loop writes one: a write into a hole of
		// `new INTRINSICS.list(length)` dispatches to an index accessor on `Array.prototype`
		// or `Object.prototype`, and a write to an own data slot consults no prototype.
		const indices = { __proto__: null, length }
		const packed = INTRINSICS.from<T | undefined>(indices)
		for (let index = 0; index < length; index++) {
			const key = members[index]
			if (key === undefined || !INTRINSICS.own(value, key)) {
				throw new INTRINSICS.error('Array index views disagree')
			}
			packed[index] = value[index]
		}
		return { entries: packed, dense: true, exact: true }
	}
	const selected: ReadonlyArray<{ readonly index: number; readonly key: string }> =
		INTRINSICS.reflect.apply(INTRINSICS.expand, readIndexView(members), [
			(key: PropertyKey) => {
				if (!isString(key)) return []
				const index = INTRINSICS.numeric(key)
				if (
					!INTRINSICS.integer(index) ||
					index < 0 ||
					index >= 2 ** 32 - 1 ||
					INTRINSICS.text(index) !== key
				) {
					return []
				}
				if (index >= length) throw new INTRINSICS.error('Array index views disagree')
				return [{ index, key }]
			},
		])
	const collected: readonly number[] = INTRINSICS.reflect.apply(
		INTRINSICS.project,
		readIndexView(selected),
		[(entry: { readonly index: number }) => entry.index],
	)
	const keys: readonly string[] = INTRINSICS.reflect.apply(
		INTRINSICS.project,
		readIndexView(selected),
		[(entry: { readonly key: string }) => entry.key],
	)
	const ascending = !INTRINSICS.reflect.apply(INTRINSICS.some, collected, [
		(index: number, position: number) => index <= (collected[position - 1] ?? -1),
	])
	// Ordered on arrival, not by default: a caller-defined key view may deliver
	// the canonical indices in any order, so the sort answers that view alone
	// and the parallel key list carries the string already proven canonical
	// against its index, which the ordered arrival then never re-derives.
	const indices = ascending ? collected : sortValues(collected)
	const pairs = INTRINSICS.from(
		iterateIndices(() => indices.length),
		(position) => {
			const index = indices[position]
			const key = ascending ? keys[position] : INTRINSICS.text(index)
			if (index === undefined || key === undefined || !INTRINSICS.own(value, key)) {
				throw new INTRINSICS.error('Array index views disagree')
			}
			return [key, { value: value[index], enumerable: true, configurable: true, writable: true }]
		},
	)
	const descriptors = INTRINSICS.record<PropertyDescriptor>({
		[Symbol.iterator]: INTRINSICS.reflect.apply(INTRINSICS.bind, INTRINSICS.iterator, [pairs]),
	})
	const entries = INTRINSICS.definitions(new INTRINSICS.list<T | undefined>(length), descriptors)
	// `ownKeys` reports no duplicate and always lists an array's non-configurable `length`, so
	// one key beyond the selected indices is `length` itself.
	return {
		entries,
		dense: indices.length === length,
		exact: members.length === selected.length + 1,
	}
}

/**
 * Snapshots an array through its reflected own-index population.
 *
 * @remarks
 * Answers what {@link collectArrayEntries} answers, as a frozen read whose
 * entries are frozen too. Failure retains the exact thrown value when length,
 * reflection, membership, or indexed value observation throws; a non-native
 * length or view disagreement is also failure.
 *
 * @param value - The array whose reflected indexed entries to read
 * @returns A successful frozen entry snapshot with its `dense` and `exact`
 *          facts, or a failure carrying the exact thrown value as `unknown`
 *
 * @example
 * ```ts
 * readArrayEntries([1, 2]) // { success: true, value: { entries: [1, 2], dense: true, exact: true } }
 * ```
 */
export function readArrayEntries<T>(value: readonly T[]): Result<ArrayRead<T>> {
	return attempt(() => {
		// The read is fresh and no other holder reaches it, so it freezes in place.
		const read = collectArrayEntries(value)
		INTRINSICS.freeze(read.entries)
		return INTRINSICS.freeze(read)
	})
}

/**
 * Snapshots a guard shape and its optional-key mode for a shape combinator.
 *
 * @remarks
 * A null-prototype record plus its own key list is used instead of a `Map`.
 * The declared-key population decides the guard's answer, and
 * `Map.prototype.has`, `Map.prototype.get`, and map iteration are three
 * caller-writable members on that path. An own data key read by index
 * dispatches through nothing.
 *
 * @param shape - The guard shape whose own string declarations to snapshot
 * @param optional - The optional-key list, `true` for every key, or `undefined`
 * @param reader - The public combinator name used in read refusals
 * @returns The owned guards and names plus the collected optional-key membership
 * @throws {ContractError} When the shape or optional-key list cannot be read
 *
 * @example
 * ```ts
 * readGuardShape({ id: isString }, undefined, 'recordOf')
 * ```
 */
export function readGuardShape(
	shape: GuardsShape,
	optional: readonly string[] | true | undefined,
	reader: string,
): GuardShapeRead {
	const declared = readValue(
		() => {
			const members = INTRINSICS.reflect.members(shape)
			const names: readonly string[] = INTRINSICS.reflect.apply(
				INTRINSICS.select,
				readIndexView(members),
				[(key: PropertyKey) => isString(key)],
			)
			const pairs = INTRINSICS.from(
				iterateIndices(() => names.length),
				(index) => {
					const key = names[index]
					return [key, key === undefined ? undefined : shape[key]]
				},
			)
			const guards = INTRINSICS.rebase(
				INTRINSICS.record<Guard<unknown> | undefined>({
					[Symbol.iterator]: INTRINSICS.reflect.apply(INTRINSICS.bind, INTRINSICS.iterator, [
						pairs,
					]),
				}),
				null,
			)
			return { guards, names, vocabulary: collectMembers(names) }
		},
		reader,
		{ subject: 'shape' },
	)
	const optionalKeys = readValue(
		() => {
			if (optional === true) return collectMembers(declared.names)
			if (!INTRINSICS.array(optional)) return collectMembers([])
			const entries = readArrayEntries(optional)
			if (isFailure(entries)) throw entries.error
			if (!entries.value.dense) throw new INTRINSICS.error('Optional key list must be dense')
			return collectMembers(
				INTRINSICS.from(
					iterateIndices(() => entries.value.entries.length),
					(index) => INTRINSICS.text(entries.value.entries[index]),
				),
			)
		},
		reader,
		{ subject: 'optional' },
	)

	return {
		guards: declared.guards,
		names: declared.names,
		optional: optionalKeys,
		vocabulary: declared.vocabulary,
	}
}

/**
 * Snapshots an object's own enumerable string keys through a total boundary.
 *
 * @remarks
 * This is the package-wide runtime property view used by compiled object
 * guards, parsers, reporters, schema inference, and owned schema cloning. It
 * matches the object-key view serialized by `JSON.stringify`: inherited,
 * symbol, and non-enumerable properties are excluded. An untrusted Proxy trap
 * returns `undefined` rather than escaping.
 *
 * @param value - The object whose keys to snapshot
 * @returns A frozen owned key list, or `undefined` when enumeration throws
 *
 * @example
 * ```ts
 * enumerableKeys({ visible: 1 }) // ['visible']
 * ```
 */
export function enumerableKeys(value: object): readonly string[] | undefined {
	// `Object.keys` already returns a fresh own array, so it is frozen directly:
	// the copy it replaces was an array SPREAD, which dispatches through
	// `Array.prototype[Symbol.iterator]` — a caller-writable member — and sat
	// outside the boundary, so a redirected iterator threw the caller's raw value
	// out of a helper documented to answer `undefined`, and out of every compiled
	// guard and parser layered on it.
	const outcome = attempt(() => INTRINSICS.freeze(INTRINSICS.keys(value)))
	return isSuccess(outcome) ? outcome.value : undefined
}

/**
 * Checks whether an object owns no key outside the enumerable string keys already read from it.
 *
 * @remarks
 * Counts the own string keys, enumerable or not, against the key list and requires no own
 * symbol key. A key a `Proxy` lists among its own keys with no descriptor counts as own.
 * Thrown when the object's own-key reflection throws, so call it inside a boundary.
 *
 * @param value - The object whose own keys to count
 * @param keys - The object's own enumerable string keys, as `Object.keys` returned them
 * @returns True if the object owns no other key; false otherwise
 *
 * @example
 * ```ts
 * const value = { id: 'a' }
 * matchesEnumerableKeys(value, Object.keys(value)) // true
 * matchesEnumerableKeys(Object.defineProperty(value, 'secret', { value: 1 }), ['id']) // false
 * ```
 */
export function matchesEnumerableKeys(value: object, keys: readonly string[]): boolean {
	return INTRINSICS.names(value).length === keys.length && INTRINSICS.symbols(value).length === 0
}

/**
 * Builds the key plan that answers one key order from the declared member guards.
 *
 * @remarks
 * One {@link KeyStep} per key, in the order given, each holding the key and its declared guard.
 * The plan and its steps are fresh and unfrozen.
 *
 * @param keys - The key order the plan answers
 * @param guards - The declared member guards, keyed by own string key
 * @returns The plan, or `undefined` when any key is undeclared
 *
 * @example
 * ```ts
 * buildKeyPlan(['id'], { id: isString })    // [{ key: 'id', guard: isString }]
 * buildKeyPlan(['other'], { id: isString }) // undefined
 * ```
 */
export function buildKeyPlan(
	keys: readonly string[],
	guards: Readonly<Record<string, Guard<unknown> | undefined>>,
): readonly KeyStep[] | undefined {
	const plan: readonly KeyStep[] = INTRINSICS.reflect.apply(
		INTRINSICS.expand,
		readIndexView(keys),
		[
			(key: string) => {
				const guard = INTRINSICS.own(guards, key) ? guards[key] : undefined
				return guard === undefined ? [] : [{ key, guard }]
			},
		],
	)
	return plan.length === keys.length ? plan : undefined
}

/**
 * Checks whether a key plan answers the key list bound as `this`.
 *
 * @remarks
 * Passed with the key list as the `thisArg` argument to the captured `findIndex` member over a list of
 * plans. A plan answers a key list holding the same keys in the same order, so a prefix and a
 * reordering both miss.
 *
 * @param plan - The key plan to compare
 * @returns True if the plan's keys equal the bound list in order; false otherwise
 *
 * @example
 * ```ts
 * matchesKeyPlan.call(['id'], [{ key: 'id', guard: isString }]) // true
 * ```
 */
export function matchesKeyPlan(this: readonly string[], plan: readonly KeyStep[]): boolean {
	if (plan.length !== this.length) return false
	// `in` asks what the captured `every` asked first, so a hole in a caller's plan is skipped unread.
	for (let index = 0, count = plan.length; index < count; index++) {
		if (index in plan && plan[index]?.key !== this[index]) return false
	}
	return true
}

/**
 * Checks whether a key-plan step names the key at its index in the list bound as `this`.
 *
 * @remarks
 * Answers one step of the comparison {@link matchesKeyPlan} makes, for a caller that passes it with
 * the key list as the `thisArg` argument to an `every` walk over a key plan.
 *
 * @param step - The step to compare
 * @param index - The step's position in its plan
 * @returns True if the step's key equals the bound list's key at that index; false otherwise
 *
 * @example
 * ```ts
 * matchesStepKey.call(['id'], { key: 'id', guard: isString }, 0) // true
 * ```
 */
export function matchesStepKey(this: readonly string[], step: KeyStep, index: number): boolean {
	return step.key === this[index]
}

/**
 * Checks whether the member of the record bound as `this` passes a key-plan step's guard.
 *
 * @remarks
 * Answers one step of the walk a compiled closed-object guard makes over a kept key plan, for a
 * caller that passes it with the record as the `thisArg` argument to an `every` walk over the plan,
 * which reads each member once, in the plan's order, and stops at the first refusal.
 *
 * @param step - The step whose member to read and guard
 * @returns True if the member under the step's key passes its guard; false otherwise
 *
 * @example
 * ```ts
 * matchesStepGuard.call({ id: 'a' }, { key: 'id', guard: isString }) // true
 * ```
 */
export function matchesStepGuard(this: Readonly<Record<string, unknown>>, step: KeyStep): boolean {
	return step.guard(this[step.key])
}

/**
 * Validates and snapshots a shape-builder options record through every reflective
 * operation the builder relies on.
 *
 * @remarks
 * Primitive inputs are rejected before reflection so ordinary caller mistakes
 * retain the reader's precise plain-record diagnostic. For an object, every
 * consumed key is read exactly once, checked for presence, and inspected for an
 * own descriptor while the container is enumerated once. Every successfully
 * read non-`undefined` consumed value enters the fresh own-enumerable snapshot,
 * including an inherited or non-enumerable option. An untrusted host is reported
 * uniformly as an unreadable options record, while a readable array or class
 * instance retains the plain-record diagnostic.
 *
 * @param source - The optional builder options value
 * @param keys - Every option key consumed by that builder
 * @param builder - The builder name used in diagnostics
 * @param shape - The shape category used in structured error context
 * @returns An owned options snapshot, or `undefined` when options are absent
 * @throws {ContractError} When the value is not a plain record or reflection fails
 *
 * @example
 * ```ts
 * const options = readOptions(source, ['min', 'max'], 'numberShape', 'number')
 * ```
 */
export function readOptions<T extends object>(
	source: T | undefined,
	keys: ReadonlyArray<keyof T & string>,
	builder: string,
	shape: string,
): T | undefined {
	return contain(() => {
		if (source === undefined) return undefined
		const input: unknown = source
		if (!isObject(input)) {
			throw new ContractError(`${builder}: options must be a plain record`, {
				code: 'structure',
				context: { shape },
			})
		}
		const result = readValue(
			() => {
				// A null-prototype accumulator, indexed — not a `Map`. The values read
				// here become the builder's published options, and `Map.prototype.get`
				// is a caller-writable member: a substitute answering a decoy would put
				// the caller's value into a snapshot the builder swears it observed.
				// An own data key on a null-prototype object dispatches through nothing,
				// including for a key literally named '__proto__'.
				const observed = INTRINSICS.from(
					iterateIndices(() => keys.length),
					(index) => {
						const key = keys[index]
						if (key === undefined) return undefined
						const value = INTRINSICS.reflect.read(input, key)
						INTRINSICS.reflect.present(input, key)
						INTRINSICS.reflect.describe(input, key)
						return [key, value]
					},
				)
				const pairs = INTRINSICS.reflect.apply(INTRINSICS.select, readIndexView(observed), [
					(entry: unknown) => entry !== undefined,
				])
				const values = INTRINSICS.rebase(
					INTRINSICS.record<unknown>({
						[Symbol.iterator]: INTRINSICS.reflect.apply(INTRINSICS.bind, INTRINSICS.iterator, [
							pairs,
						]),
					}),
					null,
				)
				INTRINSICS.reflect.members(input)
				const record = matchesRecordBrand(input)
				const names: readonly string[] = INTRINSICS.reflect.apply(
					INTRINSICS.select,
					readIndexView(
						INTRINSICS.from(
							iterateIndices(() => keys.length),
							(index) => keys[index],
						),
					),
					[(key: string | undefined) => key !== undefined && values[key] !== undefined],
				)
				const descriptors = INTRINSICS.reflect.apply(INTRINSICS.project, readIndexView(names), [
					(key: string) => [
						key,
						{ value: values[key], enumerable: true, configurable: true, writable: true },
					],
				])
				const snapshot: T = INTRINSICS.create(
					INTRINSICS.base,
					INTRINSICS.record<PropertyDescriptor>({
						[Symbol.iterator]: INTRINSICS.reflect.apply(INTRINSICS.bind, INTRINSICS.iterator, [
							descriptors,
						]),
					}),
				)
				return { snapshot, record }
			},
			builder,
			{ subject: 'options', context: { shape } },
		)
		if (!result.record) {
			throw new ContractError(`${builder}: options must be a plain record`, {
				code: 'structure',
				context: { shape },
			})
		}
		return result.snapshot
	}, 'readOptions')
}

/**
 * Draws and validates one generator random sample.
 *
 * @remarks
 * A broken source is the source's fault rather than the shape's, so the refusal
 * carries code `random` and never the `generate` code, and {@link compileGenerator}
 * rethrows it at whatever draw depth it happened instead of rotating to the next union
 * variant. The diagnostic names the consuming shape category, the `[0, 1)` limit, and a
 * total non-coercing {@link preview} of the offending sample (or `threw`), so an untrusted
 * object runs no conversion hook while the diagnostic is built and a primitive symbol
 * renders without consulting mutable `Symbol.prototype.toString`.
 *
 * @param random - The caller-supplied random source
 * @param shape - The shape category consuming the sample
 * @returns A finite sample in `[0, 1)`
 * @throws {ContractError} When the source throws or returns outside `[0, 1)`;
 *                        a thrown value is retained exactly as the cause
 *
 * @example
 * ```ts
 * drawRandom(() => 0.5, 'number') // 0.5
 * ```
 */
export function drawRandom(random: RandomFunction, shape: string): number {
	return contain(() => {
		const outcome = attempt(random)
		if (isFailure(outcome)) {
			throw new ContractError('drawRandom: the random source threw', {
				code: 'random',
				context: { shape, limit: '[0, 1)', received: 'threw' },
				cause: outcome.error,
			})
		}
		const sample = outcome.value
		if (!isFiniteNumber(sample) || sample < 0 || sample >= 1) {
			throw new ContractError('drawRandom: the random source must return a value in [0, 1)', {
				code: 'random',
				context: { shape, limit: '[0, 1)', received: preview(sample) },
			})
		}
		return sample
	}, 'drawRandom')
}

// === Record-field access

/**
 * Resolves a (possibly nested) field value from a record by a key or key path.
 *
 * @remarks
 * A single `string` is ONE key (never split on `.`, so dotted keys are safe); a
 * string array descends left-to-right through own properties of nested objects.
 * The root must satisfy {@link isRecord}; inherited properties are never fields.
 * Intermediates may be objects or arrays indexed by string. Returns `undefined`
 * the moment a segment is missing or lands on a non-object, so the lookup is
 * total — even against an untrusted getter or Proxy trap that throws on read,
 * contained through {@link attempt} so the throw never escapes.
 *
 * @param record - The source record
 * @param path - A property key, or a key path descending into nested objects
 * @returns The resolved value, or `undefined`
 *
 * @example
 * ```ts
 * resolveField({ user: { name: 'Ada' } }, ['user', 'name']) // 'Ada'
 * resolveField({ 'a.b': 1 }, 'a.b')                          // 1 (one key)
 * resolveField({ a: 1 }, ['a', 'b'])                         // undefined
 * ```
 */
export function resolveField(record: Readonly<Record<string, unknown>>, path: FieldPath): unknown {
	// One boundary contains the brand read and the walk, so a throw in either answers
	// `undefined`. A one-key path is the walk's first step and nothing more.
	const outcome = attempt(() => {
		if (!matchesRecordBrand(record)) return undefined
		if (isString(path)) {
			return INTRINSICS.own(record, path) ? INTRINSICS.reflect.read(record, path) : undefined
		}
		let current: unknown = record
		for (let index = 0; index < path.length; index++) {
			const key = path[index]
			// Returning at the first missing segment leaves the later segments and length unread.
			if (key === undefined || !isObject(current) || !INTRINSICS.own(current, key)) return undefined
			current = INTRINSICS.reflect.read(current, key)
		}
		return current
	})
	return isSuccess(outcome) ? outcome.value : undefined
}

/**
 * Determines whether an object holds exactly the named own keys.
 *
 * @remarks
 * Every required key must be own, and every own key, symbols and non-enumerable ones
 * included, must be named, so an inherited field and a stray one both answer `false`.
 *
 * @param value - The object to inspect
 * @param required - The keys it must own
 * @param optional - The keys it may own
 * @returns True if its own keys are exactly those; false otherwise
 *
 * @example
 * ```ts
 * matchesExactKeys({ a: 1 }, ['a'])          // true
 * matchesExactKeys({ a: 1, b: 2 }, ['a'])    // false
 * matchesExactKeys({ a: 1, b: 2 }, ['a'], ['b']) // true
 * ```
 */
export function matchesExactKeys(
	value: object,
	required: readonly string[],
	optional: readonly string[] = [],
): boolean {
	const absent = INTRINSICS.reflect.apply(INTRINSICS.some, required, [
		(key: string) => !INTRINSICS.own(value, key),
	])
	if (absent) return false
	return !INTRINSICS.reflect.apply(INTRINSICS.some, INTRINSICS.reflect.members(value), [
		(key: string | symbol) =>
			!INTRINSICS.reflect.apply(INTRINSICS.some, required, [(name: string) => name === key]) &&
			!INTRINSICS.reflect.apply(INTRINSICS.some, optional, [(name: string) => name === key]),
	])
}

/**
 * Determines whether a repair `parse` made kept everything the value said.
 *
 * @remarks
 * `parse`'s coercions are published and form input relies on them, but some change what
 * a value means: `1` to `true`, `'9007199254740993'` to `...992`, `'1e-400'` to `0`,
 * `'0x10'` to `16`. A door that must not guess asks this about each fault `audit` reported,
 * because `audit` already names every nested repair with its path and the kind it wanted.
 *
 * Only a `type` fault is a repair. A number needs a string whose trim is the number's own
 * text, so `'30'` and `' 30 '` pass while `'30.0'`, `'007'`, `'0x10'`, `'1e3'`, `'+5'`,
 * `'.5'`, `'-0'`, and `'9007199254740993'` do not. A boolean needs `'true'` or `'false'`,
 * a literal its trimmed text, and a string a finite number other than `-0`. Anything else refuses.
 *
 * @param fault - A fault `audit` reported
 * @param input - The value as it arrived
 * @param parsed - What `parse` made of it
 * @returns True if the repair loses nothing; false otherwise
 *
 * @example
 * ```ts
 * const fault = { reason: 'type', path: ['a'], expected: 'number', received: '' } as const
 * matchesLosslessRepair(fault, { a: ' 30 ' }, { a: 30 }) // true
 * matchesLosslessRepair(fault, { a: '30.0' }, { a: 30 }) // false
 * ```
 */
export function matchesLosslessRepair(fault: AuditFault, input: unknown, parsed: unknown): boolean {
	if (fault.reason !== 'type') return false
	const keys = isString(fault.path) ? [fault.path] : fault.path
	const route = INTRINSICS.from(
		iterateIndices(() => keys.length + 1),
		(index) => (index === 0 ? 'root' : (keys[index - 1] ?? '')),
	)
	const raw = resolveField({ root: input }, route)
	const value = resolveField({ root: parsed }, route)
	switch (fault.expected) {
		case 'number':
		case 'integer':
			return isString(raw) && isNumber(value) && raw.trim() === INTRINSICS.text(value)
		case 'literal':
			return (
				isString(raw) &&
				(isString(value) || isNumber(value) || isBoolean(value)) &&
				raw.trim() === INTRINSICS.text(value)
			)
		case 'boolean':
			return raw === 'true' || raw === 'false'
		case 'string':
			return isFiniteNumber(raw) && !INTRINSICS.same(raw, -0)
		default:
			return false
	}
}

/**
 * Determines whether a readable value stays within the fixed JSON container-depth limit.
 *
 * @remarks
 * Counts array and plain-record containers on each active root-to-value path.
 * Primitive and readable non-record objects are leaves, active cycles add no
 * level, and shared aliases are answered from the shallowest depth at which
 * the alias already fit. Arrays are traversed through their reflected
 * own-index population, so sparse work is proportional to populated entries
 * rather than advertised length. Every observable operation is contained;
 * untrusted or contradictory reads return `false`.
 *
 * The walk carries a settled-depth memo beside its active-path set: a
 * container that fit at depth `d` also fits at any depth `<= d`, because every
 * path below it is then shallower than the one already measured. Without it a
 * node reachable by `k` distinct paths was re-walked `k` times, so an ORDINARY
 * record graph with thirty shared aliases — thirty-one nodes — cost `2^30`
 * visits through a public guard.
 *
 * @param value - The value whose readable container depth to inspect
 * @returns True if no active path exceeds {@link GUARD_DEPTH_LIMIT}; false otherwise
 *
 * @example
 * ```ts
 * matchesJSONDepth({ nested: [1] }) // true
 * ```
 */
export function matchesJSONDepth(value: unknown): boolean {
	return holds(() => {
		const stack: Array<
			| { readonly operation: 'enter'; readonly value: unknown; readonly depth: number }
			| { readonly operation: 'exit'; readonly value: object; readonly depth: number }
		> = [{ operation: 'enter', value, depth: 0 }]
		const active = new INTRINSICS.weakSet<object>()
		const settled = new INTRINSICS.weakMap<object, number>()

		while (stack.length > 0) {
			const top = stack.length - 1
			const frame = stack[top]
			stack.length = top
			if (frame === undefined) return false
			if (frame.operation === 'exit') {
				omitVisited(active, frame.value)
				INTRINSICS.reflect.apply(INTRINSICS.retain, settled, [frame.value, frame.depth])
				continue
			}

			const entry = frame.value
			if (entry === null || typeof entry !== 'object') continue
			const array = INTRINSICS.array(entry)
			if (!array && !matchesRecordBrand(entry)) continue
			if (matchesVisited(active, entry)) continue

			const depth = frame.depth + 1
			if (depth > GUARD_DEPTH_LIMIT) return false
			// Settled at a deeper start means every path below it was measured with
			// LESS headroom than this one has, so it cannot exceed the limit here.
			const deepest: unknown = INTRINSICS.reflect.apply(INTRINSICS.recall, settled, [entry])
			if (isNumber(deepest) && depth <= deepest) continue
			admitVisited(active, entry)
			stack[stack.length] = { operation: 'exit', value: entry, depth }

			if (array) {
				const snapshot = readArrayEntries(entry)
				if (isFailure(snapshot)) return false
				const children = INTRINSICS.values(snapshot.value.entries)
				for (const index of iterateIndices(() => children.length)) {
					stack[stack.length] = { operation: 'enter', value: children[index], depth }
				}
				continue
			}

			const keys = enumerableKeys(entry)
			if (keys === undefined) return false
			for (const index of iterateIndices(() => keys.length)) {
				const key = keys[index]
				if (key === undefined) return false
				if (!INTRINSICS.own(entry, key)) return false
				stack[stack.length] = {
					operation: 'enter',
					value: INTRINSICS.reflect.read(entry, key),
					depth,
				}
			}
		}

		return true
	})
}

/**
 * Matches an unknown value against the recursive JSON value structure.
 *
 * @remarks
 * The caller-owned ancestor set tracks only the active traversal path, so
 * cycles fail while shared references across sibling branches remain valid.
 * The set belongs to one traversal from one entry point; passing a shared or
 * pre-populated set is unsupported. Arrays descend through the shared dense
 * own-index lens and plain records descend by values; class instances and
 * non-finite numbers are rejected.
 *
 * The walk is ITERATIVE, over an explicit enter/exit stack, exactly as
 * {@link matchesJSONDepth} is. A recursive walk makes the verdict a function of
 * the REMAINING CALL STACK rather than of the value, and a cap enforced by the
 * JavaScript stack is not a cap. This walk carries no depth cap of its own —
 * `isJSONValue` is deliberately the unbounded deep gate and
 * {@link matchesJSONDepth} / `isBoundedJSONValue` are the bounded pair beside
 * it — so the answer depends only on the value, at every depth and from every
 * call site.
 *
 * Beside the ancestor set the walk keeps a walk-local PROVED set, so a node
 * whose whole subtree already matched is not re-walked when a second path
 * reaches it. A supplied capture budget instead charges each occurrence that
 * ownership would copy; exhaustion throws `structure` with a `clone` cause.
 * Removing the recursion alone left the work exponential in shared
 * aliases: thirty aliases — thirty-one ordinary records — cost `2^30` visits
 * through `isJSONValue`, `parseJSONValue`, `canonicalStringify` and every
 * `jsonShape` contract.
 *
 * @param entry - The value to inspect
 * @param ancestors - Objects on the active traversal path
 * @param budget - Remaining capture nodes; aliases are charged for each copied occurrence when supplied
 * @returns True if the value is a cycle-free JSON value; false otherwise
 *
 * @example
 * ```ts
 * matchesJSONValue({ nested: [1, 'x', null] }, new WeakSet()) // true
 * matchesJSONValue(Number.NaN, new WeakSet())                 // false
 * ```
 */
export function matchesJSONValue(
	entry: unknown,
	ancestors: WeakSet<object>,
	budget?: { left: number },
): entry is JSONValue {
	return readValue(
		() => {
			if (budget !== undefined) {
				if (!INTRINSICS.safe(budget.left)) {
					throw new ContractError('matchesJSONValue: invalid node budget', { code: 'clone' })
				}
				budget.left = INTRINSICS.min(budget.left, CLONE_NODE_LIMIT)
			}
			const stack: Array<
				| { readonly operation: 'enter'; readonly value: unknown }
				| { readonly operation: 'exit'; readonly value: object }
			> = [{ operation: 'enter', value: entry }]
			// Walk-local, never the caller's set: a node whose WHOLE subtree already
			// matched needs no second walk. Soundness — if a proved node could reach
			// an ancestor active on some later path, that ancestor was inside the
			// proved node's own subtree, so the first walk descended into it, met the
			// proved node again while it was still active, and refused. A proved node
			// therefore cannot participate in a cycle any later path could discover.
			const proved = new INTRINSICS.weakSet<object>()

			while (stack.length > 0) {
				const top = stack.length - 1
				const frame = stack[top]
				stack.length = top
				if (frame === undefined) return false
				if (frame.operation === 'exit') {
					omitVisited(ancestors, frame.value)
					admitVisited(proved, frame.value)
					continue
				}

				if (budget !== undefined) {
					budget.left -= 1
					if (budget.left < 0) {
						throw new ContractError(
							`validateShape: default exceeds the capture node limit ${CLONE_NODE_LIMIT}`,
							{
								code: 'clone',
								context: { limit: CLONE_NODE_LIMIT },
							},
						)
					}
				}
				const node = frame.value
				if (node === null || isString(node) || isBoolean(node) || isFiniteNumber(node)) continue
				if (INTRINSICS.array(node)) {
					if (matchesVisited(ancestors, node)) return false
					if (budget === undefined && matchesVisited(proved, node)) continue
					const snapshot = readArrayEntries(node)
					if (isFailure(snapshot)) throw snapshot.error
					if (!snapshot.value.dense) return false
					admitVisited(ancestors, node)
					stack[stack.length] = { operation: 'exit', value: node }
					// Pushed in reverse so the LIFO stack visits siblings in source order,
					// which is the order the recursive walk this replaced descended in.
					const entries = snapshot.value.entries
					for (const offset of iterateIndices(() => entries.length)) {
						const index = entries.length - 1 - offset
						stack[stack.length] = { operation: 'enter', value: entries[index] }
					}
					continue
				}
				if (!isRecord(node)) return false
				if (matchesVisited(ancestors, node)) return false
				if (budget === undefined && matchesVisited(proved, node)) continue
				admitVisited(ancestors, node)
				stack[stack.length] = { operation: 'exit', value: node }
				const members = INTRINSICS.values(node)
				for (const offset of iterateIndices(() => members.length)) {
					const index = members.length - 1 - offset
					stack[stack.length] = { operation: 'enter', value: members[index] }
				}
			}

			return true
		},
		'matchesJSONValue',
		{ context: { shape: 'json' } },
	)
}

/**
 * Counts the enumerable own-symbol keys on a value.
 *
 * @remarks
 * String keys are ignored — only `Object.getOwnPropertySymbols` entries whose
 * descriptor is `enumerable` are counted, and each descriptor is read through
 * the captured observation so no accessor runs. It answers exactly the
 * `JSON.stringify`-invisible half of a record's own-symbol population, for a
 * consumer that needs that count directly. It does NOT back `isEmptyObject` /
 * `isNonEmptyObject` — those ask the complete own-key question `recordOf` asks,
 * because an enumerable-only count made their `never` narrowing unsound for an
 * own non-enumerable key.
 *
 * @param value - The object to inspect
 * @returns The number of enumerable own-symbol keys
 *
 * @example
 * ```ts
 * const flag = Symbol('flag')
 * enumerableSymbolCount(Object.defineProperty({}, flag, { value: 1, enumerable: true })) // 1
 * enumerableSymbolCount({}) // 0
 * ```
 */
export function enumerableSymbolCount(value: object): number {
	return readValue(() => {
		const symbols = INTRINSICS.symbols(value)
		const count: number = INTRINSICS.reflect.apply(INTRINSICS.fold, symbols, [
			(total: number, symbol: symbol) =>
				total + (INTRINSICS.describe(value, symbol)?.enumerable ? 1 : 0),
			0,
		])
		return count
	}, 'enumerableSymbolCount')
}

/**
 * Narrows a compiled {@link JSONSchema} down to the open `Readonly<Record<string, unknown>>` shape
 * tool definitions advertise as `parameters` — through the {@link isRecord} boundary guard, never
 * an assertion, as `.claude/rules/patterns.md` § Validation and contracts requires.
 *
 * @remarks
 * A `JSONSchema` is the closed contract-compiler fragment (it has no index signature), whereas a
 * tool advertises its `parameters` as an open record. The two are structurally compatible but not
 * assignable, so the schema crosses that boundary through `isRecord` — a compiled contract schema
 * is always a record, so the guard passes for one. A readable value that satisfies the all-optional
 * `JSONSchema` interface without being a plain record — a class instance, whose prototype is the
 * class rather than `Object.prototype` — fails that guard and returns `undefined`, so the
 * `undefined` branch is a real answer a direct caller reaches rather than a decorative fallback.
 * This is the single sanctioned narrowing from a compiled contract schema to the open
 * tool-parameters record, so the crossing lives once rather than being copy-pasted per call site.
 *
 * @param schema - The compiled JSON Schema (a contract's `schema`)
 * @returns The schema as the open tool-parameters record, or `undefined` when it is not a record
 * @throws {ContractError} When the schema cannot be read
 *
 * @example
 * ```ts
 * import { createContract, schemaToParameters } from '@orkestrel/contract'
 *
 * const contract = createContract(shape)
 * const parameters = schemaToParameters(contract.schema) // the open record a tool advertises
 * ```
 */
export function schemaToParameters(
	schema: JSONSchema,
): Readonly<Record<string, unknown>> | undefined {
	return contain(() => {
		readValue(() => INTRINSICS.values(schema), 'schemaToParameters')
		return isRecord(schema) ? schema : undefined
	}, 'schemaToParameters')
}

/**
 * Wraps a non-object `JSONSchema` root in a single-property object schema, so
 * an inferred primitive/array/union schema can flow into {@link schemaToParameters}
 * as an MCP-compatible `inputSchema`.
 *
 * @remarks
 * Deterministic for readable input. `schema.type === 'object'` passes through
 * unchanged; every other root (a primitive/array `type`, an `anyOf`/`enum`-only
 * schema with no `type`, or the empty `{}`) is wrapped as a single required
 * `value` property: `{ type: 'object', properties: { value: schema },
 * required: ['value'], additionalProperties: false }`. Composition:
 * `schemaToParameters(schemaToObject(valueToSchema(payload)))`.
 *
 * @param schema - The schema to wrap
 * @returns `schema` unchanged when object-rooted, otherwise the wrapped object schema
 * @throws {ContractError} When the schema root cannot be read
 *
 * @example
 * ```ts
 * schemaToObject({ type: 'string' })
 * // { type: 'object', properties: { value: { type: 'string' } },
 * //   required: ['value'], additionalProperties: false }
 * schemaToObject({ type: 'object', properties: {} }) // unchanged
 * ```
 */
export function schemaToObject(schema: JSONSchema): JSONSchema {
	return contain(() => {
		return readValue(
			() => {
				INTRINSICS.values(schema)
				if (INTRINSICS.own(schema, 'type') && schema.type === 'object') return schema
				return {
					type: 'object',
					properties: { value: schema },
					required: ['value'],
					additionalProperties: false,
				}
			},
			'schemaToObject',
			{ subject: 'schema' },
		)
	}, 'schemaToObject')
}

// === Canonicalization

/**
 * Encodes one non-container value the way JSON encodes it, or `undefined` when
 * JSON cannot encode it at all.
 *
 * @remarks
 * The leaf half of {@link canonicalStringify}: `JSON.stringify` returns
 * `undefined` (never a string) for `undefined`, a function, and a symbol —
 * exactly the values with no JSON encoding — and THROWS on a bigint, which is
 * refused before the call rather than through it. A `Date` and any other
 * non-record object encode through the same captured `JSON.stringify`, so a
 * `toJSON` member keeps its ordinary meaning.
 *
 * @param value - The non-container value to encode
 * @returns The JSON encoding, or `undefined` when JSON cannot encode `value`
 *
 * @example
 * ```ts
 * encodeLeaf(Number.NaN)  // 'null'
 * encodeLeaf(undefined)   // undefined
 * ```
 */
export function encodeLeaf(value: unknown): string | undefined {
	if (typeof value === 'bigint') return undefined
	return INTRINSICS.stringify(value)
}

/**
 * Renders a value as a deterministic, key-sorted JSON string — or `undefined`
 * when it has no faithful JSON encoding.
 *
 * @remarks
 * The stable-stringify backing {@link unifySchemas}'s de-duplication and
 * ordering: unlike `JSON.stringify`, object keys are sorted before encoding
 * (recursively, at every nesting level), so two structurally-equal
 * `JSONSchema` fragments built independently always canonicalize to the same
 * string. Pure host-independent ECMAScript with no environment-specific imports.
 *
 * For READABLE input it returns `undefined` — never a partial or invalid
 * encoding — for every value JSON cannot faithfully encode:
 *
 * - `undefined` itself, a function, a symbol, or an array hole (JSON encodes
 *   none of them), at the top level or anywhere inside a container;
 * - a bigint (`JSON.stringify` throws on one);
 * - cyclic input, tracked with the same ancestor-{@link WeakSet} discipline
 *   the container branches of value inference use, so a shared (non-cyclic)
 *   reference reached twice through different paths still encodes;
 * An untrusted traversal is categorically different: a throwing own-getter,
 * untrusted `ownKeys` trap, or revoked `Proxy` throws a `structure`
 * {@link ContractError} through {@link readValue}. A caller can therefore
 * distinguish "not JSON-encodable" from "could not be read".
 *
 * A caller therefore treats `undefined` as "this value has no canonical key",
 * never as an encoding: see {@link unifySchemas} (an un-keyed member cannot
 * participate in de-duplication or ordering) and {@link inferPrimitiveEnum} (an
 * un-keyed member makes the slot enum-ineligible).
 *
 * @param value - The value to canonicalize (a `JSONSchema` fragment, or any
 *                nested piece of one)
 * @returns A deterministic string encoding of `value`, or `undefined` when JSON
 *          cannot encode it
 * @throws {ContractError} When the value cannot be read
 *
 * @example
 * ```ts
 * canonicalStringify({ type: 'object', properties: {} }) ===
 * 	canonicalStringify({ properties: {}, type: 'object' }) // true
 * canonicalStringify(Number.NaN)  // 'null' — JSON.stringify semantics
 * canonicalStringify(undefined)   // undefined
 * canonicalStringify(cyclicValue) // undefined
 * ```
 */
export function canonicalStringify(value: unknown): string | undefined {
	return contain(() => {
		return readValue(() => {
			if (!isObject(value) || (!isArray(value) && !matchesRecordBrand(value))) {
				return encodeLeaf(value)
			}
			const ancestors = new INTRINSICS.weakSet<object>()
			const encodings = new INTRINSICS.weakMap<object, string>()
			const stack: Array<
				| { readonly operation: 'enter'; readonly value: object }
				| {
						readonly operation: 'exit'
						readonly value: object
						readonly members: readonly unknown[]
						readonly keys: readonly string[] | undefined
				  }
			> = [{ operation: 'enter', value }]
			while (stack.length > 0) {
				const frame = stack[stack.length - 1]
				stack.length -= 1
				if (frame === undefined) return undefined
				if (frame.operation === 'exit') {
					const parts = INTRINSICS.from(encodeParts(frame.members, frame.keys, encodings))
					if (parts.length !== frame.members.length) return undefined
					const encoded: string = INTRINSICS.reflect.apply(INTRINSICS.join, parts, [','])
					const text = frame.keys === undefined ? `[${encoded}]` : `{${encoded}}`
					INTRINSICS.reflect.apply(INTRINSICS.retain, encodings, [frame.value, text])
					omitVisited(ancestors, frame.value)
					continue
				}

				const container = frame.value
				if (matchesVisited(ancestors, container)) return undefined
				if (INTRINSICS.reflect.apply(INTRINSICS.recall, encodings, [container]) !== undefined)
					continue
				const snapshot = isArray(container) ? readArrayEntries(container) : undefined
				if (snapshot !== undefined && isFailure(snapshot)) throw snapshot.error
				if (snapshot !== undefined && !snapshot.value.dense) return undefined
				const keys = snapshot === undefined ? sortValues(INTRINSICS.keys(container)) : undefined
				const members =
					snapshot === undefined
						? INTRINSICS.from(
								iterateIndices(() => keys?.length ?? 0),
								(index) => {
									const key = keys?.[index]
									return key === undefined ? undefined : INTRINSICS.reflect.read(container, key)
								},
							)
						: snapshot.value.entries
				admitVisited(ancestors, container)
				stack[stack.length] = { operation: 'exit', value: container, members, keys }
				for (const offset of iterateIndices(() => members.length)) {
					const index = members.length - 1 - offset
					const member = members[index]
					if (isObject(member) && (isArray(member) || matchesRecordBrand(member))) {
						stack[stack.length] = { operation: 'enter', value: member }
					}
				}
			}
			return INTRINSICS.reflect.apply(INTRINSICS.recall, encodings, [value])
		}, 'canonicalStringify')
	}, 'canonicalStringify')
}

// === Format classification

/**
 * Computes the number of days in a month of the Gregorian calendar.
 *
 * @remarks
 * February has 29 days in a year divisible by 4, except a century year not divisible
 * by 400. The caller supplies a month from 1 to 12.
 *
 * @param year - The calendar year
 * @param month - The month, from 1 for January to 12 for December
 * @returns The days in that month, from 28 to 31
 *
 * @example
 * ```ts
 * computeMonthLength(2024, 2) // 29
 * computeMonthLength(1900, 2) // 28
 * ```
 */
export function computeMonthLength(year: number, month: number): number {
	const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
	return month === 2
		? 28 + INTRINSICS.numeric(leap)
		: 31 - INTRINSICS.numeric(month === 4 || month === 6 || month === 9 || month === 11)
}

/**
 * Checks whether a supported ISO-8601 date or date-time names a real instant.
 *
 * @remarks
 * Accepts exactly `YYYY-MM-DD`, or `YYYY-MM-DDTHH:MM:SS` with optional
 * fractional seconds followed by `Z` or a numeric offset. Inside the
 * {@link attempt} boundary, captured components receive explicit Gregorian
 * month/leap/day and clock validation before `Date#getTime` performs the final
 * offset/instant refusal. Backs {@link stringToFormat}'s `date`, `date-time`,
 * and prefixed `time` validation.
 *
 * @param value - The candidate ISO-8601 string
 * @returns True if `value` parses to a real instant; false otherwise
 *
 * @example
 * ```ts
 * matchesISOInstant('2024-02-29')          // true
 * matchesISOInstant('2024-01-01T24:00Z')   // false — incomplete normalized clock
 * ```
 */
export function matchesISOInstant(value: string): boolean {
	const outcome = attempt(() => {
		// The CAPTURED `exec`, not the live member: `RegExp.prototype.test` is
		// spec-defined in terms of `RegExpExec`, so both spellings of a pattern
		// question answer whatever the caller most recently installed, and a decoy
		// match published a `format` for a string that never had one.
		const match = INTRINSICS.reflect.apply(
			INTRINSICS.captures,
			/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/,
			[value],
		)
		const yearText = match?.[1]
		const monthText = match?.[2]
		const dayText = match?.[3]
		if (yearText === undefined || monthText === undefined || dayText === undefined) return false
		const year = INTRINSICS.numeric(yearText)
		const month = INTRINSICS.numeric(monthText)
		const day = INTRINSICS.numeric(dayText)
		if (month < 1 || month > 12) return false
		if (day < 1 || day > computeMonthLength(year, month)) return false
		const hourText = match?.[4]
		const minuteText = match?.[5]
		const secondText = match?.[6]
		if (hourText !== undefined || minuteText !== undefined || secondText !== undefined) {
			if (hourText === undefined || minuteText === undefined || secondText === undefined)
				return false
			const hour = INTRINSICS.numeric(hourText)
			const minute = INTRINSICS.numeric(minuteText)
			const second = INTRINSICS.numeric(secondText)
			if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) {
				return false
			}
		}
		const date = new INTRINSICS.date(value)
		return !INTRINSICS.nan(INTRINSICS.reflect.apply(INTRINSICS.instant, date, []))
	})
	return isSuccess(outcome) && outcome.value
}

/**
 * Checks whether a string is exactly a calendar-valid `YYYY-MM-DD` date.
 *
 * @remarks
 * Refuses a date-time, surrounding whitespace, and a date the Gregorian calendar
 * lacks, such as `2026-02-29`. Backs a date string shape and {@link classifyFormat}'s
 * `date`.
 *
 * @param value - The candidate string
 * @returns True if `value` is a calendar-valid `YYYY-MM-DD`; false otherwise
 * @throws The exact value thrown by a redirected pattern dispatch
 *
 * @example
 * ```ts
 * matchesCalendarDate('2024-02-29') // true
 * matchesCalendarDate('2026-02-29') // false
 * ```
 */
export function matchesCalendarDate(value: string): boolean {
	return matchesPattern(/^\d{4}-\d{2}-\d{2}$/, value) && matchesISOInstant(value)
}

/**
 * Classifies an already-bounded string against the pattern-only and
 * calendar-checked {@link SchemaFormat} vocabulary.
 *
 * @remarks
 * The pure leaf behind {@link stringToFormat}'s total boundary: it performs the
 * pattern dispatch, and the door decides what a failed dispatch answers. Order
 * is significant — `date-time` is tried before `date`, and both require the
 * calendar check, so `2020-13-45` matches the pattern and is still refused.
 *
 * @param value - The candidate string, already length-bounded
 * @returns The matched {@link SchemaFormat}, or `undefined`
 * @throws The exact value thrown by a redirected pattern dispatch
 *
 * @example
 * ```ts
 * classifyFormat('ada@example.com') // 'email'
 * ```
 */
export function classifyFormat(value: string): SchemaFormat | undefined {
	if (matchesPattern(FORMAT_PATTERNS.uuid, value)) return 'uuid'
	if (
		matchesPattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/, value) &&
		matchesISOInstant(value)
	) {
		return 'date-time'
	}
	if (matchesCalendarDate(value)) return 'date'
	if (
		matchesPattern(/^\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/, value) &&
		matchesISOInstant(`1970-01-01T${value}`)
	) {
		return 'time'
	}
	if (matchesPattern(FORMAT_PATTERNS.email, value)) return 'email'
	if (matchesPattern(FORMAT_PATTERNS.uri, value)) return 'uri'
	return undefined
}

// === Schema keyword derivation

/**
 * Derives `min`/`max` shape bounds from a pair of non-negative-integer JSON
 * Schema length keywords (`minLength`/`maxLength`, `minItems`/`maxItems`).
 *
 * @remarks
 * Total and pure. Either keyword is used only when it is a non-negative
 * safe integer (`Number.isSafeInteger` + `>= 0`); a malformed value (a string,
 * a negative number, `NaN`, `Infinity`, a fraction, or an unsafe integer) is
 * dropped as if absent. When both bounds are present and `min` exceeds `max`,
 * the PAIR is dropped entirely (an unbounded shape is always a legal widening
 * of a contradictory schema).
 *
 * @param min - The raw `minLength` / `minItems` keyword value
 * @param max - The raw `maxLength` / `maxItems` keyword value
 * @returns The derived `min` / `max` pair, either possibly `undefined`
 *
 * @example
 * ```ts
 * deriveLengthBounds(1, 10)     // { min: 1, max: 10 }
 * deriveLengthBounds(10, 1)     // {} — contradictory, dropped
 * deriveLengthBounds(-1, 10)    // { max: 10 } — negative min dropped
 * ```
 */
export function deriveLengthBounds(min: unknown, max: unknown): BoundsRead {
	return contain(() => {
		const lo = isInteger(min) && INTRINSICS.safe(min) && min >= 0 ? min : undefined
		const hi = isInteger(max) && INTRINSICS.safe(max) && max >= 0 ? max : undefined
		if (lo !== undefined && hi !== undefined && lo > hi) return {}
		return {
			...(lo === undefined ? {} : { min: lo }),
			...(hi === undefined ? {} : { max: hi }),
		}
	}, 'deriveLengthBounds')
}

/**
 * Derives `min`/`max` shape bounds from a pair of finite-number JSON Schema
 * range keywords (`minimum`/`maximum`).
 *
 * @remarks
 * Total and pure. Either keyword is used only when it is a finite number
 * ({@link isFiniteNumber} — rejects `NaN` / `±Infinity` / non-numbers); when
 * both bounds are present and `min` exceeds `max`, the PAIR is dropped
 * entirely, the same contradiction rule {@link deriveLengthBounds} applies.
 *
 * @param min - The raw `minimum` keyword value
 * @param max - The raw `maximum` keyword value
 * @returns The derived `min` / `max` pair, either possibly `undefined`
 *
 * @example
 * ```ts
 * deriveRangeBounds(0, 120)   // { min: 0, max: 120 }
 * deriveRangeBounds(5, 1)     // {} — contradictory, dropped
 * ```
 */
export function deriveRangeBounds(min: unknown, max: unknown): BoundsRead {
	return contain(() => {
		const lo = isFiniteNumber(min) ? min : undefined
		const hi = isFiniteNumber(max) ? max : undefined
		if (lo !== undefined && hi !== undefined && lo > hi) return {}
		return {
			...(lo === undefined ? {} : { min: lo }),
			...(hi === undefined ? {} : { max: hi }),
		}
	}, 'deriveRangeBounds')
}

// === Inference option sanitization

/**
 * Sanitizes a user-supplied inference budget (`limits.depth` / `limits.properties`) to
 * a finite non-negative integer, selecting a valid fallback for anything else.
 *
 * @remarks
 * Guards {@link valueToSchema} / {@link samplesToSchema} against an untrusted or
 * malformed budget: an unclamped `NaN` defeats every `depth <= 0` guard
 * (`NaN <= 0` is `false`, so recursion never halts), and a negative
 * `limits.properties` makes `slice(0, -1)` silently drop the LAST sorted key
 * instead of capping the list (a fractional value has a similarly undefined
 * `slice` bound). `Infinity` is rejected too — `Number.isInteger(Infinity)`
 * is `false` — because an unbounded budget is exactly the untrusted case the
 * caps exist to prevent. A valid candidate passes through unchanged without
 * inspecting the fallback. When the candidate is invalid, the fallback must
 * satisfy the same finite non-negative-integer contract or this boundary
 * refuses it with a coded error instead of returning an invalid budget.
 *
 * @param value - The candidate budget value
 * @param fallback - The default to select when `value` is not a finite
 *                   non-negative integer
 * @returns A finite non-negative integer budget
 * @throws {ContractError} When the selected fallback is not a finite
 *                         non-negative integer
 *
 * @example
 * ```ts
 * sanitizeBudget(Number.NaN, INFER_DEPTH_LIMIT) // INFER_DEPTH_LIMIT
 * sanitizeBudget(-1, INFER_BREADTH_LIMIT)       // INFER_BREADTH_LIMIT
 * sanitizeBudget(4, INFER_DEPTH_LIMIT)          // 4
 * ```
 */
export function sanitizeBudget(value: number | undefined, fallback: number): number {
	return contain(() => {
		if (typeof value === 'number' && INTRINSICS.integer(value) && value >= 0) return value
		if (typeof fallback === 'number' && INTRINSICS.integer(fallback) && fallback >= 0)
			return fallback
		throw new ContractError('sanitizeBudget: fallback must be a finite non-negative integer', {
			code: 'bound',
			context: { limit: 'finite non-negative integer', received: preview(fallback) },
		})
	}, 'sanitizeBudget')
}

/**
 * Resolves a caller's depth budget to one the traversal can actually survive.
 *
 * @remarks
 * {@link sanitizeBudget} decides the SHAPE of a budget and deliberately lets any
 * finite non-negative integer through, because it must never read a fallback a
 * untrusted caller supplied. That left the depth axis unbounded from above, and
 * depth is the axis that recurses: `1e9` is a valid integer, so the walk descended
 * until the call STACK failed, at a depth that varied between runs, and the
 * refusal surfaced as an unreadable value rather than as the exhaustion the guard
 * promises. Breadth needs no such ceiling — its loop is already bounded by the
 * entries actually present.
 *
 * So {@link INFER_DEPTH_LIMIT} is the ceiling as well as the default, and
 * `limits.depth` narrows the walk rather than widening it. One bound, and the same
 * answer on every host.
 *
 * @param value - The candidate depth budget
 * @returns A finite non-negative integer no greater than `INFER_DEPTH_LIMIT`
 *
 * @example
 * ```ts
 * sanitizeDepth(4) // 4
 * sanitizeDepth(1e9) // 32
 * ```
 */
export function sanitizeDepth(value: number | undefined): number {
	return INTRINSICS.min(sanitizeBudget(value, INFER_DEPTH_LIMIT), INFER_DEPTH_LIMIT)
}

// === Reporting

/**
 * Renders a value as a bounded single-line string for a {@link Fault}'s `received` field, running
 * a `Proxy` object's `getPrototypeOf` trap.
 *
 * @remarks
 * Every preview, its quotes and its `…` included, is at most
 * {@link PREVIEW_LIMIT} UTF-16 code units long and holds no control character
 * and no line terminator.
 *
 * A string renders as its quoted JSON representation, and a narrowed symbol
 * through intrinsic `String` with the same escaping and no outer quotes. DEL
 * (U+007F), the C1 controls (U+0080 to U+009F), U+2028, and U+2029, which a
 * `JSON.stringify` call leaves raw, render as `\u` sequences. A string of at
 * most {@link PREVIEW_LIMIT} UTF-16 code units that holds none of those raw
 * characters takes its answer from one whole-string encode when that encode
 * fits the same limit. Every other string and every symbol renders through one
 * bounded indexed encoder that appends only complete escaped code-point tokens,
 * at most `PREVIEW_LIMIT - 2` UTF-16 code units between a string's quotes and
 * `PREVIEW_LIMIT - 1` of a symbol, and then closes with the quote when every
 * token fit and with `…` otherwise. Clipping therefore never retrieves the
 * mutable string iterator or splits an escape or a surrogate pair, and
 * enormous primitive text is not fully traversed. The two paths agree: one
 * `JSON.stringify` call fits the limit exactly when the escaped inner length
 * is at most `PREVIEW_LIMIT - 2`, which is when the indexed encoder closes
 * with the quote.
 *
 * A number or a boolean renders through `String`. A bigint renders through
 * `String` with a trailing `n`; when its text reaches {@link PREVIEW_LIMIT}
 * UTF-16 code units, the preview keeps the leading `PREVIEW_LIMIT - 2`, then
 * `…`, then `n`. `null` and `undefined` render as their own name.
 *
 * An array renders as `'array'`, a function as `'function'`, a plain or
 * null-prototype record as `'object'`, and every other object, such as a class
 * instance, a `Map`, a `Date`, or a revoked `Proxy`, as `'instance'`. To tell a
 * record from an instance, the {@link isRecord} guard reads the object's
 * prototype, that prototype's prototype, and, when the second is `null`, the
 * first one's own property descriptors. A `Proxy` object's `getPrototypeOf`
 * trap therefore runs, and so do the `getPrototypeOf` and
 * `getOwnPropertyDescriptor` traps of a `Proxy` object that stands as the
 * prototype; a trap that throws yields `'instance'`. Every read is a prototype
 * or descriptor read, so no accessor on the object or its prototype runs, and
 * no object is stringified.
 *
 * @param value - The value to preview
 * @returns A string of at most {@link PREVIEW_LIMIT} UTF-16 code units with no
 * control character and no line terminator
 *
 * @example
 * ```ts
 * preview('hi')        // '"hi"'
 * preview(42)           // '42'
 * preview(null)         // 'null'
 * preview({ a: 1 })     // 'object'
 * preview(new Map())    // 'instance'
 * preview([1, 2, 3])    // 'array'
 * ```
 */
export function preview(value: unknown): string {
	if (value === null) return 'null'
	if (value === undefined) return 'undefined'
	if (isString(value) || isSymbol(value)) {
		const quoted = isString(value)
		const source = INTRINSICS.text(value)
		if (
			quoted &&
			source.length <= PREVIEW_LIMIT &&
			!matchesPattern(/[\x7f-\x9f\u{2028}\u{2029}]/u, source)
		) {
			const whole = INTRINSICS.stringify(source)
			if (whole.length <= PREVIEW_LIMIT) return whole
		}
		return previewText(source, PREVIEW_LIMIT - (quoted ? 2 : 1), quoted)
	}
	if (isNumber(value) || isBoolean(value)) return INTRINSICS.text(value)
	if (isBigInt(value)) {
		const digits = INTRINSICS.text(value)
		if (digits.length < PREVIEW_LIMIT) return `${digits}n`
		return `${previewText(digits, PREVIEW_LIMIT - 2, false)}n`
	}
	if (isArray(value)) return 'array'
	if (isObject(value) && !isRecord(value)) return 'instance'
	return typeof value
}

/**
 * Encodes a bounded window of a source text as preview tokens in one pass.
 *
 * @remarks
 * Gives the answer `previewParts` gives, joined, with a quoted source's opening quote: the first
 * `capacity` UTF-16 code units are encoded through one `JSON.stringify` call, DEL, the C1
 * controls, U+2028, and U+2029 take their `\u` sequences, and the encoded text is cut at
 * `capacity` to its longest prefix of complete tokens. No token the recursion keeps lies outside
 * the window, and a surrogate pair the window splits encodes as a 6-unit sequence that cannot fit.
 *
 * @param source - The source text
 * @param capacity - The UTF-16 code units left for tokens; the closing quote or `…` takes one more
 * @param quoted - If `true`, the text opens with a string quote and closes with one when the
 * source fits; if `false`, the text carries no quote
 * @returns The encoded text, closed by `…` when the source does not fit
 *
 * @example
 * ```ts
 * previewText('abc', 2, false) // 'ab…'
 * ```
 */
export function previewText(source: string, capacity: number, quoted: boolean): string {
	const window: string = INTRINSICS.reflect.apply(INTRINSICS.slice, source, [0, capacity])
	const raw: string = INTRINSICS.reflect.apply(
		INTRINSICS.slice,
		INTRINSICS.stringify(window),
		[1, -1],
	)
	const encoded = matchesPattern(/[\x7f-\x9f\u{2028}\u{2029}]/u, raw) ? escapeControls(raw) : raw
	const open = quoted ? '"' : ''
	if (window.length === source.length && encoded.length <= capacity) {
		return `${open}${encoded}${quoted ? '"' : ''}`
	}
	const cut: string = INTRINSICS.reflect.apply(INTRINSICS.slice, encoded, [0, capacity])
	const tokens = INTRINSICS.reflect.apply(
		INTRINSICS.captures,
		/^(?:\\u[0-9a-f]{4}|\\["\\bfnrt]|[\ud800-\udbff][\udc00-\udfff]|[^\\\ud800-\udfff])*/,
		[cut],
	)
	return `${open}${tokens?.[0] ?? ''}…`
}

/**
 * Replaces each DEL, C1 control, U+2028, and U+2029 in a text with its `\u` sequence.
 *
 * @param text - The text to rewrite
 * @returns The text with those characters as lowercase `\u` sequences
 *
 * @example
 * ```ts
 * escapeControls('a\u2028b') // 'a\\u2028b'
 * ```
 */
export function escapeControls(text: string): string {
	const digits = '0123456789abcdef'
	const parts: readonly string[] = INTRINSICS.from(
		iterateIndices(() => text.length),
		(index) => {
			const character = text[index] ?? ''
			if (
				!(character >= '\x7f' && character <= '\x9f') &&
				character !== '\u2028' &&
				character !== '\u2029'
			) {
				return character
			}
			const code: number =
				character === '\u2028'
					? 0x2028
					: character === '\u2029'
						? 0x2029
						: 0x7f +
							INTRINSICS.reflect.apply(
								INTRINSICS.find,
								'\x7f\x80\x81\x82\x83\x84\x85\x86\x87\x88\x89\x8a\x8b\x8c\x8d\x8e\x8f\x90\x91\x92\x93\x94\x95\x96\x97\x98\x99\x9a\x9b\x9c\x9d\x9e\x9f',
								[(entry: unknown) => entry === character],
							)
			return `\\u${digits[INTRINSICS.floor(code / 4096)] ?? ''}${digits[INTRINSICS.floor(code / 256) % 16] ?? ''}${digits[INTRINSICS.floor(code / 16) % 16] ?? ''}${digits[code % 16] ?? ''}`
		},
	)
	return INTRINSICS.reflect.apply(INTRINSICS.join, parts, [''])
}

/**
 * Builds the refinement faults a string value has against a {@link StringShape}.
 *
 * @remarks
 * The single source of the string refinement report, shared by
 * `compileReporter` and `compileAuditor`. The two doors differ only in how they
 * OBTAIN the string — the reporter coerces through `parseString`, the auditor
 * demands a primitive string — and share every constraint afterwards through
 * this helper, so a constraint cannot drift between them.
 * Faults come out in declaration order — `date`, then `min`, then `max`, then
 * `pattern` — because a report is read top to bottom and its order is public.
 * `expected` is `'date'` on a date string shape and `'string'` otherwise, as
 * {@link buildNumberFaults} names `'integer'`.
 *
 * The declaration's pattern is applied through an OWNED stateless rebuild
 * ({@link readPattern}) asked through {@link matchesPattern}, so the shape's own
 * pattern never moves a caller's `lastIndex` and no caller-writable member
 * decides whether the value matched. The rebuild is stateless precisely because
 * `g` and `y` are stripped, so one rebuilt pattern answers identically for every
 * value and every call — which is what lets a compiled door build it once
 * ({@link ownPattern}) and hand it down through `pattern` instead of rebuilding
 * it on each answer. The `limit` text is read from the applied rebuild, so it
 * names the pattern that decided the match. Left to rebuild, the helper asks
 * the shape's `pattern` accessor once for the presence test that decides
 * whether a pattern was declared at all, and once more for the rebuild that
 * decides the match and names the `limit` when one was.
 *
 * The whole body reads the caller's SHAPE, so it runs through the same
 * {@link readValue} boundary {@link shapeToKind} uses and refuses an
 * out-of-domain declaration with the same diagnostic. The compiled doors gate a
 * non-`RegExp` `pattern` and a non-finite bound long before this helper sees
 * them, so the package's own path never arrives here off-domain — but the door
 * is PUBLISHED, and a shape a `StringShape` annotation merely vouched for
 * (parsed out of a document, say) reaches it unchecked. Publishing the host's
 * own `TypeError` from such a shape would falsify the promise this module makes
 * for every one of its doors.
 *
 * @param shape - The string shape whose refinements are checked
 * @param value - The already-obtained string to check
 * @param path - The path every produced fault is rooted at
 * @param pattern - The one-time stateless rebuild that decides the pattern
 *                  refinement. Must be a {@link readPattern} result for this
 *                  shape's own pattern; supplied, it decides the match, the
 *                  `limit` text, and whether a pattern fault is reported at
 *                  all, and `shape.pattern` is not read. A pattern carrying `g`
 *                  or `y` moves the caller's `lastIndex` and makes repeated
 *                  answers for one value disagree. Default: rebuilt from
 *                  `shape.pattern` on every call, when the shape declares one
 * @returns A fresh array of faults, empty when the value satisfies every refinement
 * @throws {ContractError} When the shape's refinement fields cannot be read
 *
 * @example
 * ```ts
 * buildStringFaults({ category: 'string', min: 3 }, 'ab', [])
 * // [{ reason: 'constraint', path: [], expected: 'string', constraint: 'min', limit: 3, received: '"ab"' }]
 * ```
 */
export function buildStringFaults(
	shape: StringShape,
	value: string,
	path: readonly string[],
	pattern?: RegExp,
): readonly Fault[] {
	return readValue(
		() => {
			const dated = INTRINSICS.own(shape, 'date') && shape.date === true
			const expected: FaultKind = dated ? 'date' : 'string'
			const faults: Fault[] = []
			if (dated && !matchesCalendarDate(value)) {
				faults[faults.length] = {
					reason: 'constraint',
					path,
					expected,
					constraint: 'date',
					received: preview(value),
				}
			}
			if (
				INTRINSICS.own(shape, 'min') &&
				shape.min !== undefined &&
				!matchesStringLength(value, shape.min, undefined)
			) {
				faults[faults.length] = {
					reason: 'constraint',
					path,
					expected,
					constraint: 'min',
					limit: shape.min,
					received: preview(value),
				}
			}
			if (
				INTRINSICS.own(shape, 'max') &&
				shape.max !== undefined &&
				!matchesStringLength(value, undefined, shape.max)
			) {
				faults[faults.length] = {
					reason: 'constraint',
					path,
					expected,
					constraint: 'max',
					limit: shape.max,
					received: preview(value),
				}
			}
			// The bounds are read from the shape on every call because a number is
			// what the fault carries. The pattern is not: rebuilding it allocates a
			// `RegExp` per answer, so a caller holding the same shape for the life of
			// a compiled door supplies the rebuild once and this reads it instead.
			// Whatever arrives is what decides the match and names the fault's `limit`,
			// so a rebuild of this shape's own pattern reports exactly what the
			// shape's own read would: `readPattern` preserves `source` exactly.
			const stateless =
				pattern ??
				(!INTRINSICS.own(shape, 'pattern') || shape.pattern === undefined
					? undefined
					: readPattern(shape.pattern))
			if (stateless !== undefined && !matchesPattern(stateless, value)) {
				const limit = readPatternSource(stateless)
				faults[faults.length] = {
					reason: 'constraint',
					path,
					expected,
					constraint: 'pattern',
					...(limit === undefined ? {} : { limit }),
					received: preview(value),
				}
			}
			return faults
		},
		'buildStringFaults',
		{ subject: 'shape' },
	)
}

/**
 * Builds the refinement faults a number value has against a {@link NumberShape}.
 *
 * @remarks
 * The numeric sibling of {@link buildStringFaults}, shared by the same two
 * doors for the same reason. `expected` is the shape's own kind — `'integer'`
 * when `integer: true`, otherwise `'number'` — so a caller reading the report
 * sees the declaration's vocabulary rather than the value's. Order is
 * `integer`, `min`, `over`, `max`, then `under`. It refuses an unreadable shape through the
 * same boundary and for the same reason {@link buildStringFaults} does.
 *
 * @param shape - The number shape whose refinements are checked
 * @param value - The already-obtained number to check
 * @param path - The path every produced fault is rooted at
 * @returns A fresh array of faults, empty when the value satisfies every refinement
 * @throws {ContractError} When the shape's refinement fields cannot be read
 *
 * @example
 * ```ts
 * buildNumberFaults({ category: 'number', integer: true }, 1.5, [])
 * // [{ reason: 'constraint', path: [], expected: 'integer', constraint: 'integer', received: '1.5' }]
 * ```
 */
export function buildNumberFaults(
	shape: NumberShape,
	value: number,
	path: readonly string[],
): readonly Fault[] {
	return readValue(
		() => {
			const expected: FaultKind =
				INTRINSICS.own(shape, 'integer') && shape.integer === true ? 'integer' : 'number'
			const faults: Fault[] = []
			if (
				INTRINSICS.own(shape, 'integer') &&
				shape.integer === true &&
				!INTRINSICS.integer(value)
			) {
				faults[faults.length] = {
					reason: 'constraint',
					path,
					expected,
					constraint: 'integer',
					received: preview(value),
				}
			}
			if (INTRINSICS.own(shape, 'min') && shape.min !== undefined && value < shape.min) {
				faults[faults.length] = {
					reason: 'constraint',
					path,
					expected,
					constraint: 'min',
					limit: shape.min,
					received: preview(value),
				}
			}
			if (INTRINSICS.own(shape, 'over') && shape.over !== undefined && value <= shape.over) {
				faults[faults.length] = {
					reason: 'constraint',
					path,
					expected,
					constraint: 'over',
					limit: shape.over,
					received: preview(value),
				}
			}
			if (INTRINSICS.own(shape, 'max') && shape.max !== undefined && value > shape.max) {
				faults[faults.length] = {
					reason: 'constraint',
					path,
					expected,
					constraint: 'max',
					limit: shape.max,
					received: preview(value),
				}
			}
			if (INTRINSICS.own(shape, 'under') && shape.under !== undefined && value >= shape.under) {
				faults[faults.length] = {
					reason: 'constraint',
					path,
					expected,
					constraint: 'under',
					limit: shape.under,
					received: preview(value),
				}
			}
			return faults
		},
		'buildNumberFaults',
		{ subject: 'shape' },
	)
}

/**
 * Checks whether no number satisfies a set of number bounds.
 *
 * @remarks
 * Compares the bounds as real numbers: `min` and `max` admit their own value, and `over` and
 * `under` admit only a value beyond theirs. With `integer: true` a whole number must also lie
 * between them. An absent bound constrains nothing.
 *
 * @param bounds - The bounds to check
 * @returns True if no number satisfies the bounds; false otherwise
 *
 * @example
 * ```ts
 * matchesEmptyRange({ over: 1, under: 1 }) // true
 * matchesEmptyRange({ min: 1, max: 1 }) // false
 * matchesEmptyRange({ over: 0, under: 1, integer: true }) // true
 * ```
 */
export function matchesEmptyRange(bounds: NumberShapeOptions): boolean {
	const { min, over, max, under } = bounds
	if (min !== undefined && max !== undefined && min > max) return true
	if (min !== undefined && under !== undefined && min >= under) return true
	if (over !== undefined && max !== undefined && over >= max) return true
	if (over !== undefined && under !== undefined && over >= under) return true
	if (bounds.integer !== true) return false
	const lowest = INTRINSICS.max(
		INTRINSICS.ceil(min ?? Number.NEGATIVE_INFINITY),
		over === undefined ? Number.NEGATIVE_INFINITY : INTRINSICS.floor(over) + 1,
	)
	const highest = INTRINSICS.min(
		INTRINSICS.floor(max ?? Number.POSITIVE_INFINITY),
		under === undefined ? Number.POSITIVE_INFINITY : INTRINSICS.ceil(under) - 1,
	)
	return lowest > highest
}

/**
 * Checks whether a shape node admits `undefined`, from its category, its union mode, and its
 * children's answers.
 *
 * @remarks
 * The `undefined` leaf admits it. A nullable node admits it when its inner shape does, an
 * `anyOf` union when an arm does, and a `oneOf` union when exactly one arm does. Every other
 * node refuses it. For a node a contract compiles at its root, the answer equals what that
 * contract's `is` answers for `undefined`.
 *
 * @param category - The node's category
 * @param mode - The node's union mode, `'oneOf'` or anything else for `anyOf`
 * @param children - Each structural child's answer, in slot order
 * @returns True if the node admits `undefined`; false otherwise
 *
 * @example
 * ```ts
 * matchesUndefinedNode('undefined', undefined, []) // true
 * matchesUndefinedNode('union', 'anyOf', [false, true]) // true
 * matchesUndefinedNode('union', 'oneOf', [true, true]) // false
 * ```
 */
export function matchesUndefinedNode(
	category: unknown,
	mode: unknown,
	children: readonly boolean[],
): boolean {
	if (category === 'undefined') return true
	if (category === 'nullable') return children[0] === true
	if (category !== 'union') return false
	const admitted: number = INTRINSICS.reflect.apply(INTRINSICS.fold, children, [
		(total: number, answer: boolean) => total + (answer ? 1 : 0),
		0,
	])
	return mode === 'oneOf' ? admitted === 1 : admitted > 0
}

/**
 * Builds the length faults an array has against an {@link ArrayShape}.
 *
 * @remarks
 * Takes the LENGTH rather than the array, because both doors have already read
 * their entries through {@link readArrayEntries} and must report the length that
 * read observed rather than re-asking the caller's value for it. `received` is
 * that count rendered through the captured `String`, matching the other length
 * diagnostics in the package. Order is `min`, then `max`. It refuses an
 * unreadable shape through the same boundary and for the same reason
 * {@link buildStringFaults} does.
 *
 * @param shape - The array shape whose bounds are checked
 * @param length - The entry count the door already observed
 * @param path - The path every produced fault is rooted at
 * @returns A fresh array of faults, empty when the length satisfies both bounds
 * @throws {ContractError} When the shape's bound fields cannot be read
 *
 * @example
 * ```ts
 * buildArrayFaults({ category: 'array', items: { category: 'string' }, min: 2 }, 1, [])
 * // [{ reason: 'constraint', path: [], expected: 'array', constraint: 'min', limit: 2, received: '1' }]
 * ```
 */
export function buildArrayFaults(
	shape: ArrayShape,
	length: number,
	path: readonly string[],
): readonly Fault[] {
	return readValue(
		() => {
			const faults: Fault[] = []
			if (INTRINSICS.own(shape, 'min') && shape.min !== undefined && length < shape.min) {
				faults[faults.length] = {
					reason: 'constraint',
					path,
					expected: 'array',
					constraint: 'min',
					limit: shape.min,
					received: INTRINSICS.text(length),
				}
			}
			if (INTRINSICS.own(shape, 'max') && shape.max !== undefined && length > shape.max) {
				faults[faults.length] = {
					reason: 'constraint',
					path,
					expected: 'array',
					constraint: 'max',
					limit: shape.max,
					received: INTRINSICS.text(length),
				}
			}
			return faults
		},
		'buildArrayFaults',
		{ subject: 'shape' },
	)
}

/**
 * Selects the report of the variant that came closest to matching.
 *
 * @remarks
 * The union summary both diagnostic doors append their closest variant's faults
 * to. "Closest" is the SHORTEST report, and an earlier variant wins a tie, so a
 * union's diagnostic follows declaration order rather than whichever variant a
 * later comparison happened to visit. The winning report is returned BY
 * IDENTITY, never copied, so the summary carries the exact fault objects the
 * variant produced. No report at all — a union whose every variant slot was
 * unreadable — yields a frozen empty collection rather than `undefined`, so the
 * caller appends nothing instead of branching.
 *
 * The scan is an indexed read of arrays this package built, so neither the
 * choice of variant nor the length comparison dispatches through a member a
 * caller can replace.
 *
 * @param reports - One report per variant, in declaration order
 * @returns The first shortest report, or a frozen empty collection when there are none
 *
 * @example
 * ```ts
 * selectClosestFaults([[fault, fault], [fault]]) // the second report
 * selectClosestFaults([])                        // []
 * ```
 */
export function selectClosestFaults<T extends AuditFault>(
	reports: ReadonlyArray<readonly T[]>,
): readonly T[] {
	const closest: readonly T[] | undefined = INTRINSICS.reflect.apply(
		INTRINSICS.reduce,
		iterateIndices(() => reports.length),
		[
			(best: readonly T[] | undefined, index: number) => {
				const report = reports[index]
				return report !== undefined && (best === undefined || report.length < best.length)
					? report
					: best
			},
			undefined,
		],
	)
	return closest ?? INTRINSICS.freeze([])
}

/**
 * Projects a {@link ContractShape} to the {@link FaultKind} it describes.
 *
 * @remarks
 * A structural mapping used by {@link compileReporter} to fill a `Fault`'s
 * `expected` field and by {@link compileAuditor} to fill an `AuditFault`'s:
 * most shapes map to their own `category` (`numberShape` maps to
 * `'integer'` when `integer: true`, else `'number'`, and `stringShape` maps to
 * `'date'` when `date: true`, else `'string'`); `optionalShape` /
 * `nullableShape` project through to their inner shape's kind, and `rawShape`
 * (an arbitrary embedded schema with no fixed kind) projects to `'json'`.
 * `functionShape` projects to `'function'`, `undefinedShape` to `'undefined'`, and
 * `interfaceShape` to `'object'`.
 *
 * A hand-authored node carrying an unrecognized discriminant is REFUSED rather
 * than answered out of type, which keeps the declared non-optional
 * {@link FaultKind} return type true at a public export; every other door in
 * this module refuses out-of-domain input, so this one does too.
 *
 * @param shape - The shape to project
 * @returns The shape's {@link FaultKind}
 * @throws {ContractError} When the node carries no recognized shape discriminant
 *
 * @example
 * ```ts
 * shapeToKind(stringShape())            // 'string'
 * shapeToKind(integerShape())           // 'integer'
 * shapeToKind(optionalShape(nullShape())) // 'null'
 * ```
 */
export function shapeToKind(shape: ContractShape): FaultKind {
	return readValue(
		() => {
			switch (shape.category) {
				case 'string':
					return INTRINSICS.own(shape, 'date') && shape.date === true ? 'date' : 'string'
				case 'number':
					return INTRINSICS.own(shape, 'integer') && shape.integer === true ? 'integer' : 'number'
				case 'boolean':
					return 'boolean'
				case 'null':
					return 'null'
				case 'literal':
					return 'literal'
				case 'array':
					return 'array'
				case 'object':
					return 'object'
				case 'union':
					return 'union'
				case 'json':
					return 'json'
				case 'shape':
					return 'shape'
				case 'function':
					return 'function'
				case 'undefined':
					return 'undefined'
				case 'interface':
					return 'object'
				case 'optional':
					return shapeToKind(shape.inner)
				case 'nullable':
					return shapeToKind(shape.inner)
				case 'raw':
					return 'json'
				default:
					throw new INTRINSICS.error('shapeToKind: unrecognized shape discriminant')
			}
		},
		'shapeToKind',
		{ subject: 'shape' },
	)
}

/**
 * Refuses a validated declaration whose compiled expansion exceeds
 * {@link COMPILE_NODE_LIMIT}.
 *
 * @remarks
 * The compilers' emitted-node bound, written once because two boundaries apply
 * it over a {@link ShapeValidatorInterface.expansion} count: the eager
 * {@link validateShape} function and the lazy {@link ContractCompiler}
 * preparation. The refusal keeps `validateShape`'s name because that gate
 * OWNS the rule and its exact diagnostic is public API — the same reason
 * `ShapeCloner` publishes the gate's depth wording rather than inventing a
 * second vocabulary for one rule. Two constructions of one refusal are two
 * messages waiting to drift apart.
 *
 * @param expansion - The node count one successful validation measured, or
 *                    `undefined` when no pass measured one
 * @returns Nothing when the count is within the limit
 * @throws {ContractError} When the count exceeds {@link COMPILE_NODE_LIMIT}, or when no successful pass measured one
 *
 * @example
 * ```ts
 * const validator = new ShapeValidator(shape)
 * validator.validate()
 * refuseExpansion(validator.expansion)
 * ```
 */
export function refuseExpansion(expansion: number | undefined): void {
	// An absent measurement is not a small one. Both boundaries call this
	// immediately after a successful pass, so `undefined` here means the pass that
	// was supposed to measure the graph did not — and letting that through would
	// publish the compilers' node bound as satisfied by a count nobody took.
	if (expansion === undefined) {
		throw new ContractError('validateShape: a validated shape measured no expansion', {
			code: 'structure',
			context: { path: [] },
		})
	}
	if (expansion <= COMPILE_NODE_LIMIT) return
	throw new ContractError('validateShape: a shape expands past the compilation node limit', {
		code: 'expansion',
		context: {
			path: [],
			limit: COMPILE_NODE_LIMIT,
			received: INTRINSICS.text(expansion),
		},
	})
}

/**
 * Encodes ordered members, stopping before the first unencodable member.
 *
 * @param members - The owned members in source order
 * @param keys - Object keys, or undefined for an array
 * @param encodings - Encodings already computed for child containers
 * @returns The encoded prefix
 *
 * @example
 * ```ts
 * Array.from(encodeParts([1, undefined, 2], undefined, new WeakMap())) // ['1']
 * ```
 */
export function* encodeParts(
	members: readonly unknown[],
	keys: readonly string[] | undefined,
	encodings: WeakMap<object, string>,
): Generator<string, void, unknown> {
	for (const index of iterateIndices(() => members.length)) {
		const member = members[index]
		const part = isObject(member)
			? (INTRINSICS.reflect.apply(INTRINSICS.recall, encodings, [member]) ?? encodeLeaf(member))
			: encodeLeaf(member)
		if (part === undefined) return
		const key = keys?.[index]
		yield key === undefined ? part : `${INTRINSICS.stringify(key)}:${part}`
	}
}

/**
 * Builds bounded escaped preview parts without splitting a surrogate pair.
 *
 * @remarks
 * Each token is one code point's escape: its `JSON.stringify` form, or a `\u` sequence for DEL
 * (U+007F), a C1 control (U+0080 to U+009F), U+2028, or U+2029. The parts end with `…` when a
 * token does not fit, and otherwise with the closing quote of a quoted source.
 *
 * @param source - The source text
 * @param index - The next UTF-16 offset
 * @param capacity - The UTF-16 code units left for tokens; the closing quote or `…` takes one more
 * @param quoted - Whether the final part closes a string quote
 * @returns The escaped parts with their closing quote or truncation mark
 *
 * @example
 * ```ts
 * previewParts('abc', 0, 2, false) // ['a', 'b', '…']
 * ```
 */
export function previewParts(
	source: string,
	index: number,
	capacity: number,
	quoted: boolean,
): readonly string[] {
	const available = INTRINSICS.min(capacity, PREVIEW_LIMIT)
	const first = source[index]
	if (index >= source.length || first === undefined) return quoted ? ['"'] : []
	const second = index + 1 < source.length ? source[index + 1] : undefined
	const paired =
		first >= '\ud800' &&
		first <= '\udbff' &&
		second !== undefined &&
		second >= '\udc00' &&
		second <= '\udfff'
	const character = paired ? `${first}${second}` : first
	// A `JSON.stringify` call leaves DEL, the C1 controls, U+2028, and U+2029 raw, so each takes its `\u` sequence here.
	const control: number =
		character >= '\x7f' && character <= '\x9f'
			? INTRINSICS.reflect.apply(
					INTRINSICS.find,
					'\x7f\x80\x81\x82\x83\x84\x85\x86\x87\x88\x89\x8a\x8b\x8c\x8d\x8e\x8f\x90\x91\x92\x93\x94\x95\x96\x97\x98\x99\x9a\x9b\x9c\x9d\x9e\x9f',
					[(entry: unknown) => entry === character],
				)
			: -1
	const code = 0x7f + control
	const encoded =
		control >= 0
			? `"\\u00${'0123456789abcdef'[INTRINSICS.floor(code / 16)] ?? ''}${'0123456789abcdef'[code % 16] ?? ''}"`
			: character === '\u{2028}'
				? '"\\u2028"'
				: character === '\u{2029}'
					? '"\\u2029"'
					: INTRINSICS.stringify(character)
	const length = encoded.length - 2
	if (length > available) return ['…']
	const characters = INTRINSICS.from(
		iterateIndices(() => length),
		(offset) => encoded[offset + 1],
	)
	const token: string = INTRINSICS.reflect.apply(INTRINSICS.join, characters, [''])
	const tail = previewParts(source, index + (paired ? 2 : 1), available - length, quoted)
	return INTRINSICS.from(
		iterateIndices(() => tail.length + 1),
		(offset) => (offset === 0 ? token : (tail[offset - 1] ?? '')),
	)
}

/**
 * Builds a null-prototype lookup from names to their last index.
 *
 * @param names - Names in declaration order
 * @returns The indexed lookup
 *
 * @example
 * ```ts
 * buildPositions(['id', '__proto__']).id // 0
 * ```
 */
export function buildPositions(names: readonly string[]): Readonly<Record<string, number>> {
	const pairs = INTRINSICS.from(
		iterateIndices(() => names.length),
		(index) => [names[index], index],
	)
	return INTRINSICS.rebase(
		INTRINSICS.record<number>({
			[Symbol.iterator]: INTRINSICS.reflect.apply(INTRINSICS.bind, INTRINSICS.iterator, [pairs]),
		}),
		null,
	)
}

/**
 * Derives the bit mask of names present in an indexed lookup.
 *
 * @remarks
 * Takes `names` as the array it declares, reads its length once, and reads each present
 * index once, in order, so a hole adds no bit and is never read. An array-like that is not an array
 * is outside this contract.
 *
 * @param names - Names to observe in order
 * @param positions - The bit position of each declared name
 * @returns The combined signed 32-bit mask
 *
 * @example
 * ```ts
 * readPresence(['id'], buildPositions(['id', 'name'])) // 1
 * ```
 */
export function readPresence(
	names: readonly string[],
	positions: Readonly<Record<string, number>>,
): number {
	// `in` asks what the captured fold asked before each read, and the loop creates no array, so
	// neither an iterator nor a species constructor takes part in the walk.
	let mask = 0
	for (let index = 0, count = names.length; index < count; index++) {
		if (!(index in names)) continue
		const name = names[index]
		if (name === undefined || !INTRINSICS.own(positions, name)) continue
		const position = positions[name]
		if (position !== undefined) mask |= 1 << position
	}
	return mask
}

// Pin the iterator protocol before any caller can reach these exported generators.
for (const generator of [iterateIndices, encodeParts]) {
	for (const key of ['next', 'return', 'throw', Symbol.iterator]) {
		INTRINSICS.define(generator.prototype, key, {
			value: INTRINSICS.reflect.read(generator.prototype, key),
		})
	}
	INTRINSICS.freeze(generator.prototype)
	INTRINSICS.freeze(generator)
}

/**
 * Extracts a fault's path as its segments, reading a string path as one segment.
 *
 * @param fault - The fault to read
 * @returns The path's segments, empty at the root
 *
 * @example
 * ```ts
 * import { extractPath } from '@orkestrel/contract'
 *
 * extractPath({ reason: 'extra', path: ['page', 'typo'] }) // ['page', 'typo']
 * ```
 */
export function extractPath(fault: AuditFault): readonly string[] {
	return isString(fault.path) ? [fault.path] : fault.path
}

/**
 * Extracts a schema's forms: the schema itself, then its union arms, so a read looks
 * through a nullable the same way everywhere.
 *
 * @param schema - The schema to read, or `undefined` where none was found
 * @returns The forms, empty when there is no schema
 *
 * @example
 * ```ts
 * import { extractForms } from '@orkestrel/contract'
 *
 * const object = { type: 'object' } as const
 * extractForms({ anyOf: [object] }) // [{ anyOf: [object] }, object]
 * ```
 */
export function extractForms(schema: JSONSchema | undefined): readonly JSONSchema[] {
	if (schema === undefined) return []
	const anyOf = INTRINSICS.own(schema, 'anyOf') ? schema.anyOf : undefined
	const oneOf = INTRINSICS.own(schema, 'oneOf') ? schema.oneOf : undefined
	const arms = isArray(anyOf) ? anyOf : isArray(oneOf) ? oneOf : []
	const members = INTRINSICS.from(
		iterateIndices(() => arms.length),
		(index) => arms[index],
	)
	const forms = INTRINSICS.from(
		iterateIndices(() => members.length + 1),
		(index) => (index === 0 ? schema : members[index - 1]),
	)
	return INTRINSICS.reflect.apply(INTRINSICS.select, readIndexView(forms), [
		(form: JSONSchema | undefined) => form !== undefined,
	])
}

/**
 * Extracts the part of a schema a path reaches, through properties, array items, record values,
 * and the arms of a union.
 *
 * @remarks
 * Each path segment takes one step, so a union that nests itself cannot hold the walk. Only a
 * schema's own `properties` keys match, so `constructor` reaches nothing. The walk keeps every
 * matching union declaration until the end; differing declarations yield no schema. Independently
 * built declarations agree when their canonical JSON encodings agree.
 *
 * @param schema - The schema to walk
 * @param path - The segments to follow
 * @returns The schema at that path, or `undefined` where no declaration or no agreement exists
 *
 * @example
 * ```ts
 * import { extractSchema } from '@orkestrel/contract'
 *
 * const schema = { type: 'object', properties: { limit: { type: 'number' } } } as const
 * extractSchema(schema, ['limit']) // { type: 'number' }
 * ```
 */
export function extractSchema(schema: JSONSchema, path: readonly string[]): JSONSchema | undefined {
	const nodes: readonly JSONSchema[] = INTRINSICS.reflect.apply(INTRINSICS.fold, path, [
		(parents: readonly JSONSchema[], key: string) => {
			const forms: readonly JSONSchema[] = INTRINSICS.reflect.apply(
				INTRINSICS.expand,
				readIndexView(parents),
				[(node: JSONSchema) => extractForms(node)],
			)
			const children: readonly JSONSchema[] = INTRINSICS.reflect.apply(
				INTRINSICS.select,
				readIndexView(
					INTRINSICS.reflect.apply(INTRINSICS.project, readIndexView(forms), [
						(form: JSONSchema) => {
							const properties = INTRINSICS.own(form, 'properties') ? form.properties : undefined
							const additional = INTRINSICS.own(form, 'additionalProperties')
								? form.additionalProperties
								: undefined
							return properties !== undefined && INTRINSICS.own(properties, key)
								? properties[key]
								: isRecord(additional)
									? additional
									: INTRINSICS.own(form, 'items')
										? form.items
										: undefined
						},
					]),
				),
				[(child: JSONSchema | undefined) => child !== undefined],
			)
			return INTRINSICS.reflect.apply(INTRINSICS.select, readIndexView(children), [
				(child: JSONSchema, index: number) =>
					INTRINSICS.reflect.apply(INTRINSICS.find, children, [
						(other: JSONSchema) => other === child,
					]) === index,
			])
		},
		[schema],
	])
	const first = nodes[0]
	if (nodes.length < 2) return first
	const encoded = canonicalStringify(first)
	return encoded !== undefined &&
		!INTRINSICS.reflect.apply(INTRINSICS.some, nodes, [
			(node: JSONSchema) => canonicalStringify(node) !== encoded,
		])
		? first
		: undefined
}

/**
 * Renders a path as text, encoding what a caller could have sent and eliding the middle of a long
 * one.
 *
 * @remarks
 * A segment that is not a plain identifier is JSON-encoded and length-capped, because a key the
 * caller sent is untrusted text. A path of more than four segments past 120 characters keeps its
 * first segment and its last three.
 *
 * @param path - The segments to render
 * @returns The segments joined with `.`, empty at the root
 *
 * @example
 * ```ts
 * import { renderPath } from '@orkestrel/contract'
 *
 * renderPath(['rows', '0', 'a b']) // 'rows.0."a b"'
 * ```
 */
export function renderPath(path: readonly string[]): string {
	const segments = INTRINSICS.from(
		iterateIndices(() => path.length),
		(index): string => {
			const segment = path[index]
			if (segment === undefined) return ''
			return matchesPattern(/^[\w$-]{1,64}$/u, segment) ? segment : preview(segment)
		},
	)
	const text: string = INTRINSICS.reflect.apply(INTRINSICS.join, segments, ['.'])
	if (segments.length <= 4 || text.length <= 120) return text
	const elided = INTRINSICS.from(
		iterateIndices(() => 5),
		(index): string =>
			index === 0
				? (segments[0] ?? '')
				: index === 1
					? '…'
					: (segments[segments.length - 5 + index] ?? ''),
	)
	return INTRINSICS.reflect.apply(INTRINSICS.join, elided, ['.'])
}

/**
 * Renders a list as text, naming at most `FAULT_LIST_LIMIT` of its entries and counting the rest.
 *
 * @param entries - The rendered entries
 * @returns The entries joined with `, `
 *
 * @example
 * ```ts
 * import { renderList } from '@orkestrel/contract'
 *
 * renderList(['city', 'units']) // 'city, units'
 * ```
 */
export function renderList(entries: readonly string[]): string {
	const listed: string = INTRINSICS.reflect.apply(
		INTRINSICS.join,
		limitEntries(entries, FAULT_LIST_LIMIT),
		[', '],
	)
	return entries.length > FAULT_LIST_LIMIT
		? `${listed} and ${INTRINSICS.text(entries.length - FAULT_LIST_LIMIT)} more`
		: listed
}

/**
 * Renders a schema as a short summary of what to send, such as `{"city": string, "note"?: string}`.
 *
 * @remarks
 * An object lists its required keys first and marks the rest with `?`, at most `FAULT_LIST_LIMIT`
 * of them. A leaf or array keeps its numeric bounds, pattern, and format, a union joins its forms with ` | `,
 * and a schema that says nothing reads `any`. Each nested form takes half the room of its parent, and
 * below 16 characters a form stops at its type, so a schema that holds itself still ends. Text past
 * `room` is cut and closes with `…`. A type word outside JSON Schema's vocabulary is encoded.
 * A schema with an own `not` reads `function` when its `format` is `'function'`, `undefined`
 * when its `format` is `'undefined'`, and `never` otherwise.
 *
 * @param schema - The schema to summarize
 * @param room - The characters the summary can take. Default: `FAULT_SCHEMA_LIMIT`
 * @returns The summary
 *
 * @example
 * ```ts
 * import { renderForm } from '@orkestrel/contract'
 *
 * renderForm({ type: 'object', properties: { zip: { type: 'number' } }, required: ['zip'] }) // '{"zip": number}'
 * ```
 */
export function renderForm(schema: JSONSchema, room: number = FAULT_SCHEMA_LIMIT): string {
	const deep = room >= 16
	const inner = INTRINSICS.floor(room / 2)
	const anyOf = INTRINSICS.own(schema, 'anyOf') ? schema.anyOf : undefined
	const oneOf = INTRINSICS.own(schema, 'oneOf') ? schema.oneOf : undefined
	const forms = isArray(anyOf) ? anyOf : isArray(oneOf) ? oneOf : undefined
	const required = collectMembers(
		(INTRINSICS.own(schema, 'required') ? schema.required : undefined) ?? [],
	)
	const properties = (INTRINSICS.own(schema, 'properties') ? schema.properties : undefined) ?? {}
	const keys = INTRINSICS.keys(properties)
	const type = INTRINSICS.own(schema, 'type') ? schema.type : undefined
	const enumeration = INTRINSICS.own(schema, 'enum') ? schema.enum : undefined
	const additional = INTRINSICS.own(schema, 'additionalProperties')
		? schema.additionalProperties
		: undefined
	const negated = INTRINSICS.own(schema, 'not')
	const format = INTRINSICS.own(schema, 'format') ? schema.format : undefined
	const ordered: readonly string[] = deep
		? INTRINSICS.reflect.apply(
				INTRINSICS.order,
				INTRINSICS.from(
					iterateIndices(() => keys.length),
					(index) => keys[index] ?? '',
				),
				[
					(left: string, right: string) =>
						INTRINSICS.numeric(matchesMember(required, right)) -
						INTRINSICS.numeric(matchesMember(required, left)),
				],
			)
		: []
	const listed: readonly string[] = INTRINSICS.reflect.apply(
		INTRINSICS.project,
		readIndexView(limitEntries(ordered, FAULT_LIST_LIMIT)),
		[
			(key: string) =>
				`${preview(key)}${matchesMember(required, key) ? '' : '?'}: ${renderForm(properties[key] ?? {}, inner)}`,
		],
	)
	const left = keys.length - listed.length
	const child =
		type === 'array'
			? INTRINSICS.own(schema, 'items')
				? schema.items
				: undefined
			: isRecord(additional)
				? additional
				: undefined
	const bounds: readonly string[] = INTRINSICS.reflect.apply(
		INTRINSICS.project,
		readIndexView(
			INTRINSICS.reflect.apply(INTRINSICS.select, readIndexView(INTRINSICS.keys(schema)), [
				(key: string) =>
					INTRINSICS.reflect.apply(
						INTRINSICS.some,
						[
							'minLength',
							'maxLength',
							'minimum',
							'maximum',
							'exclusiveMinimum',
							'exclusiveMaximum',
							'minItems',
							'maxItems',
							'pattern',
							'format',
						],
						[(name: string) => name === key],
					),
			]),
		),
		[(key: string) => `${key} ${preview(INTRINSICS.reflect.read(schema, key))}`],
	)
	const word =
		type === undefined
			? keys.length > 0
				? 'object'
				: 'any'
			: INTRINSICS.reflect.apply(INTRINSICS.some, JSON_SCHEMA_TYPES, [
						(name: string) => name === type,
				  ])
				? INTRINSICS.text(type)
				: preview(type)
	const text: string = negated
		? format === 'function' || format === 'undefined'
			? format
			: 'never'
		: forms !== undefined
			? deep
				? INTRINSICS.reflect.apply(
						INTRINSICS.join,
						INTRINSICS.reflect.apply(INTRINSICS.project, readIndexView(forms), [
							(form: JSONSchema) => renderForm(form, inner),
						]),
						[' | '],
					)
				: 'any'
			: enumeration !== undefined
				? INTRINSICS.reflect.apply(
						INTRINSICS.join,
						INTRINSICS.reflect.apply(INTRINSICS.project, readIndexView(enumeration), [
							(value: unknown) => preview(value),
						]),
						[' | '],
					)
				: listed.length > 0
					? `{${INTRINSICS.reflect.apply(INTRINSICS.join, listed, [', '])}${left > 0 ? `, and ${INTRINSICS.text(left)} more` : ''}}`
					: `${word}${deep && child !== undefined ? ` of ${renderForm(child, inner)}` : ''}${bounds.length > 0 ? ` (${INTRINSICS.reflect.apply(INTRINSICS.join, bounds, [', '])})` : ''}`
	return truncateFaultText(text, room)
}

/**
 * Describes one fault as the line a caller corrects from, naming what to send where the schema
 * says.
 *
 * @remarks
 * Each line opens with the fault's path (or `value` at the root) and reason. A `hidden` fault says
 * the member is not enumerable and to send it as a plain data member. An `extra` fault carrying
 * `symbol` names the symbol key and lists no declared key; another `extra` fault lists its
 * parent's keys only when no array form sits at the parent and the declaring arms agree. A literal names candidates only where
 * the declarations agree; lists are deduplicated and bounded. A received preview stays as written
 * within PREVIEW_LIMIT and without control or line-separator characters; otherwise it is encoded
 * through preview. Received, constraint, and limit details read only own fields. A `variant` or
 * `oneOf` fault says that the value matches none of the declared forms, or several where one must
 * match, and summarizes each form through `renderForm`. It names no fault of any one form, because
 * none of them holds for the others. Those summaries share half of `FAULT_TEXT_LIMIT`.
 *
 * @param fault - The fault to describe
 * @param schema - The compiled schema the fault's path reads
 * @returns The line, with no line break
 *
 * @example
 * ```ts
 * import { describeFaultLine } from '@orkestrel/contract'
 *
 * describeFaultLine({ reason: 'missing', path: ['left'], expected: 'number' }, {}) // 'left: missing; expected number'
 * ```
 */
export function describeFaultLine(fault: AuditFault, schema: JSONSchema): string {
	const path = extractPath(fault)
	const head = `${renderPath(path) || 'value'}: ${fault.reason}`
	if (fault.reason === 'hidden') {
		return `${head}; this member is not enumerable, send it as a plain data member`
	}
	const detail =
		'received' in fault && INTRINSICS.own(fault, 'received')
			? fault.received
			: 'symbol' in fault && INTRINSICS.own(fault, 'symbol')
				? fault.symbol
				: undefined
	const encoded =
		detail !== undefined &&
		detail.length <= PREVIEW_LIMIT &&
		!matchesPattern(/[\p{Cc}\p{Zl}\p{Zp}]/u, detail)
			? detail
			: preview(detail)
	if (fault.reason === 'extra' && detail !== undefined) {
		return `${head}; symbol key ${encoded} is not declared, remove it`
	}
	if (fault.reason === 'extra') {
		const parent = INTRINSICS.from(
			iterateIndices(() => path.length - 1),
			(index) => path[index] ?? '',
		)
		const forms = extractForms(extractSchema(schema, parent))
		// An array form reports its own keys as `extra` too, and no object form declares those.
		const arrays = INTRINSICS.reflect.apply(INTRINSICS.some, forms, [
			(form: JSONSchema) =>
				INTRINSICS.own(form, 'items') || (INTRINSICS.own(form, 'type') && form.type === 'array'),
		])
		const declarations: ReadonlyArray<readonly string[]> = arrays
			? []
			: INTRINSICS.reflect.apply(
					INTRINSICS.project,
					readIndexView(
						INTRINSICS.reflect.apply(INTRINSICS.select, readIndexView(forms), [
							(form: JSONSchema) =>
								INTRINSICS.own(form, 'properties') && form.properties !== undefined,
						]),
					),
					[(form: JSONSchema) => INTRINSICS.keys(form.properties ?? {})],
				)
		const first = declarations[0] ?? []
		const keys = INTRINSICS.reflect.apply(INTRINSICS.some, declarations, [
			(declared: readonly string[]) =>
				declared.length !== first.length ||
				INTRINSICS.reflect.apply(INTRINSICS.some, declared, [
					(key: string) =>
						!INTRINSICS.reflect.apply(INTRINSICS.some, first, [(name: string) => name === key]),
				]),
		])
			? []
			: first
		return keys.length === 0
			? `${head}; this key is not declared, remove it`
			: `${head}; this key is not declared, remove it or use a declared key: ${renderList(
					INTRINSICS.reflect.apply(INTRINSICS.project, readIndexView(keys), [
						(key: string) => renderPath([key]),
					]),
				)}`
	}
	const node = extractSchema(schema, path)
	const anyOf = node !== undefined && INTRINSICS.own(node, 'anyOf') ? node.anyOf : undefined
	const oneOf = node !== undefined && INTRINSICS.own(node, 'oneOf') ? node.oneOf : undefined
	if (fault.reason === 'variant' || fault.reason === 'oneOf') {
		const count = fault.reason === 'variant' ? fault.variants : oneOf?.length
		const forms =
			count === undefined ? 'the declared forms' : `the ${INTRINSICS.text(count)} declared forms`
		const claim =
			fault.reason === 'oneOf' && fault.matched > 0
				? `the value matches ${INTRINSICS.text(fault.matched)} of ${forms} and must match exactly one`
				: `the value matches none of ${forms}`
		const declared = anyOf ?? oneOf ?? []
		const shown = limitEntries(declared, FAULT_LIST_LIMIT)
		const room = INTRINSICS.min(
			FAULT_SCHEMA_LIMIT,
			INTRINSICS.floor(FAULT_TEXT_LIMIT / 2 / INTRINSICS.max(shown.length, 1)),
		)
		const more = declared.length - shown.length
		const summary =
			shown.length === 0
				? ''
				: `, one of: ${INTRINSICS.reflect.apply(
						INTRINSICS.join,
						INTRINSICS.reflect.apply(INTRINSICS.project, readIndexView(shown), [
							(form: JSONSchema) => renderForm(form, room),
						]),
						[' or '],
					)}${more > 0 ? ` and ${INTRINSICS.text(more)} more` : ''}`
		return `${head}; ${claim}${
			fault.key === undefined
				? ''
				: `; discriminator ${preview(fault.key)} expects ${renderList(
						INTRINSICS.reflect.apply(INTRINSICS.project, readIndexView(fault.expected ?? []), [
							(value: unknown) => preview(value),
						]),
					)}`
		}; send it exactly as the schema declares${summary}`
	}
	const candidates: readonly unknown[] =
		fault.expected === 'literal'
			? INTRINSICS.reflect.apply(INTRINSICS.expand, readIndexView(extractForms(node)), [
					(form: JSONSchema) => {
						const values = (INTRINSICS.own(form, 'enum') ? form.enum : undefined) ?? []
						const nullable = INTRINSICS.own(form, 'type') && form.type === 'null'
						return INTRINSICS.from(
							iterateIndices(() => values.length + (nullable ? 1 : 0)),
							(index) => (index < values.length ? values[index] : null),
						)
					},
				])
			: []
	const seen = new INTRINSICS.set<unknown>()
	const distinct: readonly unknown[] = INTRINSICS.reflect.apply(
		INTRINSICS.select,
		readIndexView(candidates),
		[
			(value: unknown) => {
				if (matchesMember(seen, value)) return false
				admitMember(seen, value)
				return true
			},
		],
	)
	const description =
		node !== undefined && INTRINSICS.own(node, 'description') ? node.description : undefined
	return INTRINSICS.reflect.apply(
		INTRINSICS.join,
		INTRINSICS.reflect.apply(
			INTRINSICS.select,
			readIndexView([
				head,
				`expected ${fault.expected}`,
				detail !== undefined ? `received ${encoded}` : undefined,
				'constraint' in fault && INTRINSICS.own(fault, 'constraint')
					? `constraint ${fault.constraint}`
					: undefined,
				'limit' in fault && INTRINSICS.own(fault, 'limit') && fault.limit !== undefined
					? `limit ${preview(fault.limit)}`
					: undefined,
				description === undefined ? undefined : `description ${preview(description)}`,
				distinct.length > 0
					? `send one of ${renderList(
							INTRINSICS.reflect.apply(INTRINSICS.project, readIndexView(distinct), [
								(value: unknown) => preview(value),
							]),
						)}`
					: undefined,
			]),
			[(part: string | undefined) => part !== undefined],
		),
		['; '],
	)
}

// === Constructor options

/**
 * Converts a structured {@link OptionFault} into a {@link ContractError}.
 *
 * @remarks
 * Maps `'record'`, `'read'`, `'unknown'`, and `'missing'` faults to code `'structure'`,
 * preserving any read `cause` when owned by the fault, and maps `'invalid'` faults to
 * code `'bound'` with a safe {@link preview} of the offending value.
 *
 * @param fault - The option validation fault to format
 * @param door - The public entry point named in the error message
 * @returns The constructed {@link ContractError}, ready to throw
 *
 * @example
 * ```ts
 * optionFaultToError({ reason: 'missing', path: ['size'], key: 'size' }, 'createPool')
 * ```
 */
export function optionFaultToError(fault: OptionFault, door = 'resolveOptions'): ContractError {
	const segments: readonly string[] = isString(fault.path) ? [fault.path] : fault.path
	const label = segments.length === 0 ? 'options' : renderPath(segments)
	const faultKey = INTRINSICS.own(fault, 'key') ? fault.key : undefined
	const faultKnown = INTRINSICS.own(fault, 'known') ? fault.known : undefined
	const faultLimit = INTRINSICS.own(fault, 'limit') ? fault.limit : undefined
	const faultReceived = INTRINSICS.own(fault, 'received') ? fault.received : undefined
	if (fault.reason === 'record') {
		return new ContractError(`${door}: ${label} must be a plain record`, {
			code: 'structure',
			context: { path: fault.path, received: preview(faultReceived) },
		})
	}
	if (fault.reason === 'read') {
		return new ContractError(`${door}: ${label} could not be read`, {
			code: 'structure',
			context: { path: fault.path },
			...(INTRINSICS.own(fault, 'cause') ? { cause: fault.cause } : {}),
		})
	}
	if (fault.reason === 'unknown') {
		const keyText = faultKey ?? segments[segments.length - 1] ?? ''
		const knownText =
			faultKnown !== undefined && faultKnown.length > 0
				? INTRINSICS.reflect.apply(INTRINSICS.join, faultKnown, [', '])
				: 'none'
		return new ContractError(`${door}: unknown option ${preview(keyText)}; expected ${knownText}`, {
			code: 'structure',
			context: { path: fault.path },
		})
	}
	if (fault.reason === 'missing') {
		const expectedText = faultLimit === undefined ? '' : `; expected ${faultLimit}`
		return new ContractError(`${door}: missing required option ${label}${expectedText}`, {
			code: 'structure',
			context: {
				path: fault.path,
				...(faultLimit === undefined ? {} : { limit: faultLimit }),
			},
		})
	}
	const limitText = faultLimit ?? 'a valid option'
	return new ContractError(`${door}: ${label} must be ${limitText}`, {
		code: 'bound',
		context: {
			path: fault.path,
			...(faultLimit === undefined ? {} : { limit: faultLimit }),
			received: preview(faultReceived),
		},
	})
}

/**
 * Declares a mandatory option field validated by a guard.
 *
 * @param guard - Type guard validating non-`undefined` caller input
 * @param options - Optional limit description and post-validation normalization
 * @returns An immutable required option field descriptor
 *
 * @example
 * ```ts
 * requiredOption((value): value is number => typeof value === 'number')
 * ```
 */
export function requiredOption<TValue>(
	guard: Guard<TValue>,
	options?: { readonly limit?: string },
): RequiredOptionField<TValue, TValue>
export function requiredOption<TValue, TNormalized>(
	guard: Guard<TValue>,
	options: OptionFieldOptions<TValue, TNormalized> & {
		readonly normalize: (value: TValue) => TNormalized
	},
): RequiredOptionField<TValue, TNormalized>
export function requiredOption<TValue, TNormalized = TValue>(
	guard: Guard<TValue>,
	options?: OptionFieldOptions<TValue, TNormalized>,
): RequiredOptionField<TValue, TNormalized> {
	refuseValue(guard, isFunction, 'requiredOption', {
		path: ['guard'],
		limit: 'a function',
		code: 'structure',
	})
	const limit =
		options !== undefined && INTRINSICS.own(options, 'limit') ? options.limit : undefined
	const normalize =
		options !== undefined && INTRINSICS.own(options, 'normalize') ? options.normalize : undefined
	return INTRINSICS.freeze({
		category: 'required',
		optional: false,
		guard,
		...(limit === undefined ? {} : { limit }),
		...(normalize === undefined ? {} : { normalize }),
	})
}

/**
 * Declares an optional option field omitted from resolved output when absent or `undefined`.
 *
 * @param guard - Type guard validating non-`undefined` caller input
 * @param options - Optional limit description and post-validation normalization
 * @returns An immutable optional option field descriptor
 *
 * @example
 * ```ts
 * optionalOption((value): value is string => typeof value === 'string')
 * ```
 */
export function optionalOption<TValue>(
	guard: Guard<TValue>,
	options?: { readonly limit?: string },
): OptionalOptionField<TValue, TValue>
export function optionalOption<TValue, TNormalized>(
	guard: Guard<TValue>,
	options: OptionFieldOptions<TValue, TNormalized> & {
		readonly normalize: (value: TValue) => TNormalized
	},
): OptionalOptionField<TValue, TNormalized>
export function optionalOption<TValue, TNormalized = TValue>(
	guard: Guard<TValue>,
	options?: OptionFieldOptions<TValue, TNormalized>,
): OptionalOptionField<TValue, TNormalized> {
	refuseValue(guard, isFunction, 'optionalOption', {
		path: ['guard'],
		limit: 'a function',
		code: 'structure',
	})
	const limit =
		options !== undefined && INTRINSICS.own(options, 'limit') ? options.limit : undefined
	const normalize =
		options !== undefined && INTRINSICS.own(options, 'normalize') ? options.normalize : undefined
	return INTRINSICS.freeze({
		category: 'optional',
		optional: true,
		guard,
		...(limit === undefined ? {} : { limit }),
		...(normalize === undefined ? {} : { normalize }),
	})
}

/**
 * Declares an option field with an eager static fallback used only when input is absent or `undefined`.
 *
 * @remarks
 * Validates `fallback` immediately against `guard` so invalid defaults fail at declaration time
 * with code `'structure'`. Non-`undefined` invalid caller values (including `null`) never fall
 * back to `fallback`.
 *
 * @param guard - Type guard validating caller input and `fallback`
 * @param fallback - Value used when input is absent or `undefined`
 * @param options - Optional limit description and post-validation normalization
 * @returns An immutable defaulted option field descriptor
 *
 * @example
 * ```ts
 * defaultOption((value): value is number => typeof value === 'number', 16)
 * ```
 */
export function defaultOption<TValue>(
	guard: Guard<TValue>,
	fallback: TValue,
	options?: { readonly limit?: string },
): DefaultOptionField<TValue, TValue>
export function defaultOption<TValue, TNormalized>(
	guard: Guard<TValue>,
	fallback: TValue,
	options: OptionFieldOptions<TValue, TNormalized> & {
		readonly normalize: (value: TValue) => TNormalized
	},
): DefaultOptionField<TValue, TNormalized>
export function defaultOption<TValue, TNormalized = TValue>(
	guard: Guard<TValue>,
	fallback: TValue,
	options?: OptionFieldOptions<TValue, TNormalized>,
): DefaultOptionField<TValue, TNormalized> {
	refuseValue(guard, isFunction, 'defaultOption', {
		path: ['guard'],
		limit: 'a function',
		code: 'structure',
	})
	const limit =
		options !== undefined && INTRINSICS.own(options, 'limit') ? options.limit : undefined
	const normalize =
		options !== undefined && INTRINSICS.own(options, 'normalize') ? options.normalize : undefined
	refuseValue(fallback, guard, 'defaultOption', {
		path: ['fallback'],
		limit: limit ?? 'a valid default option',
		code: 'structure',
	})
	return INTRINSICS.freeze({
		category: 'default',
		optional: false,
		guard,
		fallback,
		...(limit === undefined ? {} : { limit }),
		...(normalize === undefined ? {} : { normalize }),
	})
}

/**
 * Declares an option field whose fallback value is created lazily only when input is absent or `undefined`.
 *
 * @remarks
 * `create` does not execute when caller input is defined. When invoked, the returned value must
 * satisfy `guard`, and any domain error thrown by `create` propagates directly.
 *
 * @param guard - Type guard validating caller input and created defaults
 * @param create - Factory invoked only when input is absent or `undefined`
 * @param options - Optional limit description and post-validation normalization
 * @returns An immutable lazy option field descriptor
 *
 * @example
 * ```ts
 * lazyOption((value): value is Map<string, number> => value instanceof Map, () => new Map())
 * ```
 */
export function lazyOption<TValue>(
	guard: Guard<TValue>,
	create: () => TValue,
	options?: { readonly limit?: string },
): LazyOptionField<TValue, TValue>
export function lazyOption<TValue, TNormalized>(
	guard: Guard<TValue>,
	create: () => TValue,
	options: OptionFieldOptions<TValue, TNormalized> & {
		readonly normalize: (value: TValue) => TNormalized
	},
): LazyOptionField<TValue, TNormalized>
export function lazyOption<TValue, TNormalized = TValue>(
	guard: Guard<TValue>,
	create: () => TValue,
	options?: OptionFieldOptions<TValue, TNormalized>,
): LazyOptionField<TValue, TNormalized> {
	refuseValue(guard, isFunction, 'lazyOption', {
		path: ['guard'],
		limit: 'a function',
		code: 'structure',
	})
	refuseValue(create, isFunction, 'lazyOption', {
		path: ['create'],
		limit: 'a function',
		code: 'structure',
	})
	const limit =
		options !== undefined && INTRINSICS.own(options, 'limit') ? options.limit : undefined
	const normalize =
		options !== undefined && INTRINSICS.own(options, 'normalize') ? options.normalize : undefined
	return INTRINSICS.freeze({
		category: 'lazy',
		optional: false,
		guard,
		create,
		...(limit === undefined ? {} : { limit }),
		...(normalize === undefined ? {} : { normalize }),
	})
}

/**
 * Declares a nested plain-record option group resolved recursively even when input is `undefined`.
 *
 * @param fields - Field schema for the nested plain record
 * @param options - Optional normalization applied to the resolved nested record
 * @returns An immutable required option group descriptor
 *
 * @example
 * ```ts
 * groupOption({ retries: defaultOption((value): value is number => typeof value === 'number', 3) })
 * ```
 */
export function groupOption<TFields extends OptionFieldMap>(
	fields: TFields,
): GroupOptionField<TFields, false, ResolvedOptionMap<TFields>>
export function groupOption<TFields extends OptionFieldMap, TNormalized>(
	fields: TFields,
	options: OptionNormalizeOptions<ResolvedOptionMap<TFields>, TNormalized> & {
		readonly normalize: (value: ResolvedOptionMap<TFields>) => TNormalized
	},
): GroupOptionField<TFields, false, TNormalized>
export function groupOption<
	TFields extends OptionFieldMap,
	TNormalized = ResolvedOptionMap<TFields>,
>(
	fields: TFields,
	options?: OptionNormalizeOptions<ResolvedOptionMap<TFields>, TNormalized>,
): GroupOptionField<TFields, false, TNormalized> {
	if (!isRecord(fields)) {
		throw new ContractError('groupOption: fields must be a plain record', {
			code: 'structure',
			context: { path: ['fields'], received: preview(fields) },
		})
	}
	const normalize =
		options !== undefined && INTRINSICS.own(options, 'normalize') ? options.normalize : undefined
	return INTRINSICS.freeze({
		category: 'group',
		optional: false,
		fields,
		...(normalize === undefined ? {} : { normalize }),
	})
}

/**
 * Declares an optional nested plain-record option group omitted when input is absent or `undefined`.
 *
 * @param fields - Field schema for the nested plain record when provided
 * @param options - Optional normalization applied to the resolved nested record
 * @returns An immutable optional option group descriptor
 *
 * @example
 * ```ts
 * optionalGroupOption({ timeoutMs: requiredOption((value): value is number => typeof value === 'number') })
 * ```
 */
export function optionalGroupOption<TFields extends OptionFieldMap>(
	fields: TFields,
): GroupOptionField<TFields, true, ResolvedOptionMap<TFields>>
export function optionalGroupOption<TFields extends OptionFieldMap, TNormalized>(
	fields: TFields,
	options: OptionNormalizeOptions<ResolvedOptionMap<TFields>, TNormalized> & {
		readonly normalize: (value: ResolvedOptionMap<TFields>) => TNormalized
	},
): GroupOptionField<TFields, true, TNormalized>
export function optionalGroupOption<
	TFields extends OptionFieldMap,
	TNormalized = ResolvedOptionMap<TFields>,
>(
	fields: TFields,
	options?: OptionNormalizeOptions<ResolvedOptionMap<TFields>, TNormalized>,
): GroupOptionField<TFields, true, TNormalized> {
	if (!isRecord(fields)) {
		throw new ContractError('optionalGroupOption: fields must be a plain record', {
			code: 'structure',
			context: { path: ['fields'], received: preview(fields) },
		})
	}
	const normalize =
		options !== undefined && INTRINSICS.own(options, 'normalize') ? options.normalize : undefined
	return INTRINSICS.freeze({
		category: 'group',
		optional: true,
		fields,
		...(normalize === undefined ? {} : { normalize }),
	})
}

/**
 * Resolves and validates one level of declarative option fields into a frozen plain record.
 *
 * @remarks
 * Inspects `source` once per declared own key through {@link INTRINSICS} so prototype pollution
 * has no effect, read-only own getters run once, and proxy read failures surface as `'read'`
 * faults with the originating `cause`. Nested groups recurse up to {@link GUARD_DEPTH_LIMIT}.
 *
 * @param source - Caller-supplied options input or `undefined`
 * @param fields - Declarative field descriptor map
 * @param options - Diagnostic door, base path, and refusal mapper overrides
 * @param depth - Current nesting depth tracked across recursive group resolution
 * @returns A frozen resolved plain record with optional omitted keys left absent
 *
 * @example
 * ```ts
 * resolveOptionFields(undefined, { size: defaultOption((v): v is number => typeof v === 'number', 8) })
 * ```
 */
export function resolveOptionFields<TFields extends OptionFieldMap>(
	source: unknown,
	fields: TFields,
	options?: Pick<OptionResolutionOptions<ResolvedOptionMap<TFields>>, 'door' | 'path' | 'refuse'>,
	depth = 0,
): ResolvedOptionMap<TFields> {
	const door =
		options !== undefined && INTRINSICS.own(options, 'door') && options.door !== undefined
			? options.door
			: 'resolveOptions'
	const rawPath =
		options !== undefined && INTRINSICS.own(options, 'path') ? options.path : undefined
	const basePath: readonly string[] =
		rawPath === undefined ? [] : isString(rawPath) ? [rawPath] : rawPath
	// Only a caller's path can hold a hole, so a built path's child waits for a fault or a group.
	const builtPath = rawPath === undefined || isString(rawPath)
	const refuse: OptionRefusalHandler | undefined =
		options !== undefined && INTRINSICS.own(options, 'refuse') ? options.refuse : undefined
	if (!isRecord(fields)) {
		throw new ContractError(`${door}: fields must be a plain record`, {
			code: 'structure',
			context: { path: basePath, received: preview(fields) },
		})
	}
	if (!isInteger(depth) || depth < 0 || depth > GUARD_DEPTH_LIMIT) {
		throw new ContractError(
			`${door}: ${basePath.length === 0 ? 'options' : renderPath(basePath)} exceeded depth limit ${GUARD_DEPTH_LIMIT}`,
			{
				code: 'expansion',
				context: { path: basePath, limit: GUARD_DEPTH_LIMIT },
			},
		)
	}
	const fieldKeys: readonly string[] = INTRINSICS.keys(fields)
	const rawValues: Record<string, unknown> | undefined =
		source === undefined ? undefined : INTRINSICS.create(null)
	if (rawValues !== undefined) {
		if (!isObject(source)) {
			const fault: OptionFault = { reason: 'record', path: basePath, received: source }
			if (refuse !== undefined) throw refuse(fault)
			throw optionFaultToError(fault, door)
		}
		const inspection = attempt(() =>
			matchesRecordBrand(source) ? INTRINSICS.reflect.members(source) : undefined,
		)
		if (!isSuccess(inspection)) {
			const fault: OptionFault = { reason: 'read', path: basePath, cause: inspection.error }
			if (refuse !== undefined) throw refuse(fault)
			throw optionFaultToError(fault, door)
		}
		if (inspection.value === undefined) {
			const fault: OptionFault = { reason: 'record', path: basePath, received: source }
			if (refuse !== undefined) throw refuse(fault)
			throw optionFaultToError(fault, door)
		}
		const ownKeys = inspection.value
		for (let index = 0; index < ownKeys.length; index++) {
			const rawKey = ownKeys[index]
			if (rawKey === undefined) continue
			let declared = false
			for (let position = 0; !declared && position < fieldKeys.length; position++) {
				if (fieldKeys[position] === rawKey) declared = true
			}
			if (declared) continue
			const keyText = isString(rawKey) ? rawKey : preview(rawKey)
			const fault: OptionFault = {
				reason: 'unknown',
				path: buildChildPath(basePath, keyText),
				key: keyText,
				known: fieldKeys,
			}
			if (refuse !== undefined) throw refuse(fault)
			throw optionFaultToError(fault, door)
		}
		for (let index = 0; index < fieldKeys.length; index++) {
			const key = fieldKeys[index]
			if (key === undefined) continue
			const readOutcome = attempt(() =>
				INTRINSICS.own(source, key) ? INTRINSICS.reflect.read(source, key) : undefined,
			)
			if (!isSuccess(readOutcome)) {
				const fault: OptionFault = {
					reason: 'read',
					path: buildChildPath(basePath, key),
					key,
					cause: readOutcome.error,
				}
				if (refuse !== undefined) throw refuse(fault)
				throw optionFaultToError(fault, door)
			}
			// The record has no prototype, so the write reaches no accessor, `__proto__` included.
			rawValues[key] = readOutcome.value
		}
	}
	const snapshot: ResolvedOptionMap<TFields> & Record<string, unknown> = INTRINSICS.create(
		INTRINSICS.base,
	)
	const members: Record<string, unknown> = snapshot
	for (let index = 0; index < fieldKeys.length; index++) {
		const key = fieldKeys[index]
		if (key === undefined) continue
		const field: OptionField | undefined = fields[key]
		if (field === undefined) continue
		const childPath = builtPath ? undefined : buildChildPath(basePath, key)
		const raw = rawValues === undefined ? undefined : rawValues[key]
		const fieldNormalize = INTRINSICS.own(field, 'normalize') ? field.normalize : undefined
		if (field.category === 'group') {
			if (field.optional && raw === undefined) continue
			const resolvedGroup = resolveOptionFields(
				raw,
				field.fields,
				{
					door,
					// A one-segment path passes as its string, so the group's non-group fields build no path until a fault.
					path: rawPath === undefined ? key : (childPath ?? buildChildPath(basePath, key)),
					...(refuse === undefined ? {} : { refuse }),
				},
				depth + 1,
			)
			const normalizedGroup =
				fieldNormalize === undefined
					? resolvedGroup
					: INTRINSICS.reflect.apply(fieldNormalize, undefined, [resolvedGroup])
			if (INTRINSICS.own(INTRINSICS.base, key)) {
				const descriptor = {
					__proto__: null,
					value: normalizedGroup,
					enumerable: true,
					configurable: true,
					writable: true,
				}
				INTRINSICS.define(members, key, descriptor)
			} else members[key] = normalizedGroup
			continue
		}
		const fieldLimit = INTRINSICS.own(field, 'limit') ? field.limit : undefined
		if (field.category === 'optional' && raw === undefined) continue
		if (field.category === 'required' && raw === undefined) {
			const fault: OptionFault = {
				reason: 'missing',
				path: childPath ?? buildChildPath(basePath, key),
				key,
				...(fieldLimit === undefined ? {} : { limit: fieldLimit }),
			}
			if (refuse !== undefined) throw refuse(fault)
			throw optionFaultToError(fault, door)
		}
		const candidate =
			raw !== undefined
				? raw
				: field.category === 'default'
					? field.fallback
					: field.category === 'lazy'
						? INTRINSICS.reflect.apply(field.create, undefined, [])
						: undefined
		if (!holds(() => INTRINSICS.reflect.apply(field.guard, undefined, [candidate]) === true)) {
			const fault: OptionFault = {
				reason: 'invalid',
				path: childPath ?? buildChildPath(basePath, key),
				key,
				...(fieldLimit === undefined ? {} : { limit: fieldLimit }),
				received: candidate,
			}
			if (refuse !== undefined) throw refuse(fault)
			throw optionFaultToError(fault, door)
		}
		const normalized =
			fieldNormalize === undefined
				? candidate
				: INTRINSICS.reflect.apply(fieldNormalize, undefined, [candidate])
		// A write reaches an `Object.prototype` setter or read-only member, so a key it owns is defined.
		if (INTRINSICS.own(INTRINSICS.base, key)) {
			const descriptor = {
				__proto__: null,
				value: normalized,
				enumerable: true,
				configurable: true,
				writable: true,
			}
			INTRINSICS.define(members, key, descriptor)
		} else members[key] = normalized
	}
	INTRINSICS.freeze(snapshot)
	return snapshot
}

/**
 * Resolves declarative constructor options, applies cross-field checks, and derives computed properties.
 *
 * @remarks
 * Delegates per-field validation, read-once extraction, and nested groups to {@link resolveOptionFields},
 * then executes optional `check` and `compute` hooks with domain errors preserved untouched. The returned
 * container record is frozen; non-group field values retain caller identity and mutability.
 *
 * @param source - Caller-supplied constructor options object or `undefined`
 * @param fields - Declarative field schema describing expected option keys and behavior
 * @param options - Resolution hooks (`door`, `path`, `refuse`, `check`, `compute`)
 * @returns A frozen resolved options record combining normalized fields and computed keys
 *
 * @example
 * ```ts
 * resolveOptions({ min: 2, max: 8 }, { min: requiredOption(isFiniteNumber), max: requiredOption(isFiniteNumber) })
 * ```
 */
export function resolveOptions<
	TFields extends OptionFieldMap,
	TComputed extends object = Record<never, never>,
>(
	source: unknown,
	fields: TFields,
	options?: OptionResolutionOptions<NoInfer<ResolvedOptionMap<TFields>>, TComputed>,
): ResolvedOptions<TFields, TComputed> {
	const door =
		options !== undefined && INTRINSICS.own(options, 'door') && options.door !== undefined
			? options.door
			: 'resolveOptions'
	const path = options !== undefined && INTRINSICS.own(options, 'path') ? options.path : undefined
	const refuse =
		options !== undefined && INTRINSICS.own(options, 'refuse') ? options.refuse : undefined
	const check =
		options !== undefined && INTRINSICS.own(options, 'check') ? options.check : undefined
	const compute =
		options !== undefined && INTRINSICS.own(options, 'compute') ? options.compute : undefined
	const resolved = resolveOptionFields(source, fields, {
		door,
		...(path === undefined ? {} : { path }),
		...(refuse === undefined ? {} : { refuse }),
	})
	if (check !== undefined) {
		INTRINSICS.reflect.apply(check, undefined, [resolved])
	}
	const computed: unknown =
		compute === undefined ? undefined : INTRINSICS.reflect.apply(compute, undefined, [resolved])
	if (computed !== undefined && !isRecord(computed)) {
		throw new ContractError(`${door}: computed options must be a plain record`, {
			code: 'structure',
			context: { received: preview(computed) },
		})
	}
	const baseKeys = INTRINSICS.keys(resolved)
	const computedKeys: readonly string[] = computed === undefined ? [] : INTRINSICS.keys(computed)
	const retainedBase =
		computed === undefined
			? baseKeys
			: INTRINSICS.reflect.apply(INTRINSICS.select, readIndexView(baseKeys), [
					(key: string) => !INTRINSICS.own(computed, key),
				])
	const baseDescriptors = INTRINSICS.reflect.apply(
		INTRINSICS.project,
		readIndexView(retainedBase),
		[
			(key: string) => [
				key,
				{
					__proto__: null,
					value: INTRINSICS.reflect.read(resolved, key),
					enumerable: true,
					configurable: true,
					writable: true,
				},
			],
		],
	)
	const computedDescriptors =
		computed === undefined
			? []
			: INTRINSICS.reflect.apply(INTRINSICS.project, readIndexView(computedKeys), [
					(key: string) => [
						key,
						{
							__proto__: null,
							value: INTRINSICS.reflect.read(computed, key),
							enumerable: true,
							configurable: true,
							writable: true,
						},
					],
				])
	const mergedDescriptors = INTRINSICS.from(
		iterateIndices(() => baseDescriptors.length + computedDescriptors.length),
		(index) =>
			index < baseDescriptors.length
				? baseDescriptors[index]
				: computedDescriptors[index - baseDescriptors.length],
	)
	const merged: ResolvedOptions<TFields, TComputed> = INTRINSICS.create(
		INTRINSICS.base,
		INTRINSICS.record<PropertyDescriptor>({
			[Symbol.iterator]: INTRINSICS.reflect.apply(INTRINSICS.bind, INTRINSICS.iterator, [
				mergedDescriptors,
			]),
		}),
	)
	INTRINSICS.freeze(merged)
	return merged
}

/**
 * Copies every defined own enumerable property from a plain record into a frozen object.
 *
 * @remarks
 * Omits keys whose value is `undefined` so forwarding option bags stays compatible with
 * `exactOptionalPropertyTypes`. Returns an empty frozen record when `source` is `undefined`,
 * reads each key once inside {@link attempt}, and refuses non-record inputs.
 *
 * @param source - A plain record carrying optional properties or `undefined`
 * @returns A frozen plain record owning only non-`undefined` properties
 *
 * @example
 * ```ts
 * pickDefined({ a: 1, b: undefined }) // { a: 1 }
 * ```
 */
export function pickDefined<T extends object>(source: T | undefined): DefinedPick<T> {
	if (source === undefined) {
		const empty: DefinedPick<T> = INTRINSICS.create(INTRINSICS.base)
		INTRINSICS.freeze(empty)
		return empty
	}
	const input: unknown = source
	if (!isObject(input)) {
		throw new ContractError('pickDefined: source must be a plain record', {
			code: 'structure',
			context: { received: preview(input) },
		})
	}
	const outcome = attempt(() => {
		if (!matchesRecordBrand(input)) return undefined
		const keys = INTRINSICS.keys(input)
		const snapshot: DefinedPick<T> & Record<string, unknown> = INTRINSICS.create(INTRINSICS.base)
		const members: Record<string, unknown> = snapshot
		for (let index = 0; index < keys.length; index++) {
			const key = keys[index]
			if (key === undefined) continue
			const value = INTRINSICS.reflect.read(input, key)
			if (value === undefined) continue
			// A write reaches an `Object.prototype` setter or read-only member, so a key it owns is defined.
			if (INTRINSICS.own(INTRINSICS.base, key)) {
				const descriptor = {
					__proto__: null,
					value,
					enumerable: true,
					configurable: true,
					writable: true,
				}
				INTRINSICS.define(members, key, descriptor)
			} else members[key] = value
		}
		return snapshot
	})
	if (isFailure(outcome)) {
		throw new ContractError('pickDefined: source could not be read', {
			code: 'structure',
			cause: outcome.error,
		})
	}
	if (outcome.value === undefined) {
		throw new ContractError('pickDefined: source must be a plain record', {
			code: 'structure',
			context: { received: preview(input) },
		})
	}
	INTRINSICS.freeze(outcome.value)
	return outcome.value
}

// === Value diff, sequence diff, and structural JSON outlining

/**
 * Normalizes a {@link FieldPath} into a frozen string array and optionally refuses prototype keys.
 *
 * @remarks
 * A string path becomes a one-segment array without splitting on `.`. When `refuseUnsafe` is
 * true, `'__proto__'`, `'constructor'`, and `'prototype'` throw a `structure`
 * {@link ContractError}.
 *
 * @param path - The candidate field path
 * @param door - The calling door name used in error messages
 * @param refuseUnsafe - Whether to reject prototype-related segment names
 * @returns A frozen array of path segments
 * @throws {ContractError} When the path is malformed, unreadable, or holds a refused segment
 *
 * @example
 * ```ts
 * readValidatedPath(['items', '0'], 'truncateValue', true) // ['items', '0']
 * ```
 */
export function readValidatedPath(
	path: unknown,
	door: string,
	refuseUnsafe: boolean,
): readonly string[] {
	if (isString(path)) {
		if (refuseUnsafe && (path === '__proto__' || path === 'constructor' || path === 'prototype')) {
			throw new ContractError(`${door}: unsafe path segment ${preview(path)}`, {
				code: 'structure',
				context: { path: [path], received: preview(path) },
			})
		}
		const single: string[] = [path]
		INTRINSICS.freeze(single)
		return single
	}
	if (!isArray(path)) {
		throw new ContractError(`${door}: path must be a string or string array`, {
			code: 'structure',
			context: { received: preview(path) },
		})
	}
	const read = readArrayEntries(path)
	if (isFailure(read)) {
		throw new ContractError(`${door}: path could not be read`, {
			code: 'structure',
			cause: read.error,
		})
	}
	if (!read.value.dense || !read.value.exact) {
		throw new ContractError(`${door}: path must be a dense exact string array`, {
			code: 'structure',
			context: { received: preview(path) },
		})
	}
	const segments: string[] = []
	for (let index = 0; index < read.value.entries.length; index++) {
		const segment = read.value.entries[index]
		if (!isString(segment)) {
			throw new ContractError(`${door}: path segment must be a string`, {
				code: 'structure',
				context: { received: preview(segment) },
			})
		}
		if (
			refuseUnsafe &&
			(segment === '__proto__' || segment === 'constructor' || segment === 'prototype')
		) {
			throw new ContractError(`${door}: unsafe path segment ${preview(segment)}`, {
				code: 'structure',
				context: { path: segments, received: preview(segment) },
			})
		}
		segments[segments.length] = segment
	}
	INTRINSICS.freeze(segments)
	return segments
}

/**
 * Parses a canonical non-negative integer array index segment, or `undefined`.
 *
 * @param segment - The path segment to inspect
 * @returns The parsed array index when canonical, otherwise `undefined`
 *
 * @example
 * ```ts
 * parseIndexSegment('12') // 12
 * parseIndexSegment('01') // undefined
 * ```
 */
export function parseIndexSegment(segment: string): number | undefined {
	if (segment.length === 0) return undefined
	const value = INTRINSICS.numeric(segment)
	if (!isNonNegativeInteger(value)) return undefined
	return INTRINSICS.text(value) === segment ? value : undefined
}

/**
 * Compares two delta paths lexicographically, ordering canonical index segments numerically.
 *
 * @param left - The first path segment list
 * @param right - The second path segment list
 * @returns Negative, zero, or positive ordering number
 *
 * @example
 * ```ts
 * compareDeltaPaths(['2'], ['10']) // -8
 * ```
 */
export function compareDeltaPaths(left: readonly string[], right: readonly string[]): number {
	const shared = INTRINSICS.min(left.length, right.length)
	for (let index = 0; index < shared; index++) {
		const a = left[index] ?? ''
		const b = right[index] ?? ''
		if (a === b) continue
		const leftIndex = parseIndexSegment(a)
		const rightIndex = parseIndexSegment(b)
		if (leftIndex !== undefined && rightIndex !== undefined) return leftIndex - rightIndex
		return a < b ? -1 : 1
	}
	return left.length - right.length
}

/**
 * Validates and snapshots a strict acyclic finite non-negative-zero JSON tree.
 *
 * @remarks
 * Rejects `NaN`, `±Infinity`, `-0`, cycles, sparse or inexact arrays, symbol keys, accessors,
 * non-enumerable keys, and non-plain objects fail-closed with a coded {@link ContractError}.
 * Plain records are rebuilt with null prototypes and defined own data descriptors so keys such
 * as `'__proto__'` never touch any prototype chain.
 *
 * @param value - The value to validate and snapshot
 * @param door - The calling door name used in error messages
 * @returns An owned strict JSON tree
 * @throws {ContractError} When the value is unreadable or outside strict acyclic JSON
 *
 * @example
 * ```ts
 * snapshotStrictJSON({ a: [1, true] }, 'computeValueDiff') // { a: [1, true] }
 * ```
 */
export function snapshotStrictJSON(value: unknown, door: string): JSONValue {
	if (value === null || isString(value) || isBoolean(value)) return value
	if (isNumber(value)) {
		if (!isFiniteNumber(value) || INTRINSICS.same(value, -0)) {
			throw new ContractError(`${door}: number must be finite and not -0`, {
				code: 'bound',
				context: { received: preview(value) },
			})
		}
		return value
	}
	if (!isObject(value)) {
		throw new ContractError(`${door}: value is not strict JSON`, {
			code: 'structure',
			context: { received: preview(value) },
		})
	}
	const ancestors = new INTRINSICS.weakSet<object>()
	const stats = { nodes: 0 }
	const rootHolder: { value: JSONValue } = { value: null }
	const stack: Array<
		| {
				readonly step: 'enter'
				readonly source: unknown
				readonly depth: number
				readonly path: readonly string[]
				readonly destination:
					| { readonly slot: 'root' }
					| { readonly slot: 'array'; readonly container: JSONValue[]; readonly index: number }
					| {
							readonly slot: 'record'
							readonly container: Record<string, JSONValue>
							readonly key: string
					  }
		  }
		| { readonly step: 'exit'; readonly source: object }
	> = [{ step: 'enter', source: value, depth: 0, path: [], destination: { slot: 'root' } }]
	while (stack.length > 0) {
		const frame = stack[stack.length - 1]
		stack.length -= 1
		if (frame === undefined) continue
		if (frame.step === 'exit') {
			omitVisited(ancestors, frame.source)
			continue
		}
		stats.nodes += 1
		if (stats.nodes > CLONE_NODE_LIMIT) {
			throw new ContractError(`${door}: JSON node count exceeded ${CLONE_NODE_LIMIT}`, {
				code: 'clone',
				context: { path: frame.path, limit: CLONE_NODE_LIMIT },
			})
		}
		const current = frame.source
		const destination = frame.destination
		if (current === null || isString(current) || isBoolean(current)) {
			if (destination.slot === 'root') rootHolder.value = current
			else if (destination.slot === 'array') destination.container[destination.index] = current
			else {
				const descriptor = {
					__proto__: null,
					value: current,
					enumerable: true,
					configurable: true,
					writable: true,
				}
				INTRINSICS.define(destination.container, destination.key, descriptor)
			}
			continue
		}
		if (isNumber(current)) {
			if (!isFiniteNumber(current) || INTRINSICS.same(current, -0)) {
				throw new ContractError(`${door}: number must be finite and not -0`, {
					code: 'bound',
					context: { path: frame.path, received: preview(current) },
				})
			}
			if (destination.slot === 'root') rootHolder.value = current
			else if (destination.slot === 'array') destination.container[destination.index] = current
			else {
				const descriptor = {
					__proto__: null,
					value: current,
					enumerable: true,
					configurable: true,
					writable: true,
				}
				INTRINSICS.define(destination.container, destination.key, descriptor)
			}
			continue
		}
		if (!isObject(current)) {
			throw new ContractError(`${door}: value is not strict JSON`, {
				code: 'structure',
				context: { path: frame.path, received: preview(current) },
			})
		}
		if (frame.depth >= GUARD_DEPTH_LIMIT) {
			throw new ContractError(`${door}: JSON nesting exceeded ${GUARD_DEPTH_LIMIT}`, {
				code: 'depth',
				context: { path: frame.path, limit: GUARD_DEPTH_LIMIT },
			})
		}
		if (matchesVisited(ancestors, current)) {
			throw new ContractError(`${door}: JSON value contains a cycle`, {
				code: 'cycle',
				context: { path: frame.path },
			})
		}
		if (isArray(current)) {
			const read = readArrayEntries(current)
			if (isFailure(read)) {
				throw new ContractError(`${door}: array could not be read`, {
					code: 'structure',
					cause: read.error,
					context: { path: frame.path },
				})
			}
			if (!read.value.dense || !read.value.exact) {
				throw new ContractError(`${door}: array must be dense and exact`, {
					code: 'structure',
					context: { path: frame.path, received: preview(current) },
				})
			}
			const copy: JSONValue[] = new INTRINSICS.list(read.value.entries.length)
			if (destination.slot === 'root') rootHolder.value = copy
			else if (destination.slot === 'array') destination.container[destination.index] = copy
			else {
				const descriptor = {
					__proto__: null,
					value: copy,
					enumerable: true,
					configurable: true,
					writable: true,
				}
				INTRINSICS.define(destination.container, destination.key, descriptor)
			}
			admitVisited(ancestors, current)
			stack[stack.length] = { step: 'exit', source: current }
			for (let offset = 0; offset < read.value.entries.length; offset++) {
				const index = read.value.entries.length - 1 - offset
				stack[stack.length] = {
					step: 'enter',
					source: read.value.entries[index],
					depth: frame.depth + 1,
					path: buildChildPath(frame.path, INTRINSICS.text(index)),
					destination: { slot: 'array', container: copy, index },
				}
			}
			continue
		}
		if (!matchesRecordBrand(current)) {
			throw new ContractError(`${door}: object must be a plain record`, {
				code: 'structure',
				context: { path: frame.path, received: preview(current) },
			})
		}
		const ownKeys = INTRINSICS.reflect.members(current)
		const copy: Record<string, JSONValue> = INTRINSICS.create(null)
		if (destination.slot === 'root') rootHolder.value = copy
		else if (destination.slot === 'array') destination.container[destination.index] = copy
		else {
			const descriptor = {
				__proto__: null,
				value: copy,
				enumerable: true,
				configurable: true,
				writable: true,
			}
			INTRINSICS.define(destination.container, destination.key, descriptor)
		}
		admitVisited(ancestors, current)
		stack[stack.length] = { step: 'exit', source: current }
		for (let offset = 0; offset < ownKeys.length; offset++) {
			const key = ownKeys[ownKeys.length - 1 - offset]
			if (!isString(key)) {
				throw new ContractError(`${door}: object contains a symbol key`, {
					code: 'structure',
					context: { path: frame.path, received: preview(key) },
				})
			}
			const descriptor = INTRINSICS.describe(current, key)
			if (
				descriptor === undefined ||
				!INTRINSICS.own(descriptor, 'value') ||
				descriptor.enumerable !== true
			) {
				throw new ContractError(`${door}: object property must be enumerable own data`, {
					code: 'structure',
					context: { path: buildChildPath(frame.path, key) },
				})
			}
			stack[stack.length] = {
				step: 'enter',
				source: descriptor.value,
				depth: frame.depth + 1,
				path: buildChildPath(frame.path, key),
				destination: { slot: 'record', container: copy, key },
			}
		}
	}
	return rootHolder.value
}

/**
 * Computes a key-order-invariant recursive delta between two strict JSON values.
 *
 * @remarks
 * Rejects `NaN`, `±Infinity`, `-0`, cycles, sparse or inexact arrays, symbol keys, accessors,
 * and non-plain objects fail-closed with a coded {@link ContractError}. Reuses
 * {@link canonicalStringify} to skip equal subtrees and {@link sortValues} to align object keys.
 *
 * @param before - The source JSON value
 * @param after - The target JSON value
 * @returns Frozen ordered {@link ValueDelta} entries transforming `before` into `after`
 * @throws {ContractError} When either input is unreadable or outside strict acyclic JSON
 *
 * @example
 * ```ts
 * computeValueDiff({ b: 1, a: 2 }, { a: 2, b: 1 }) // []
 * computeValueDiff({ a: 1 }, { a: 2 }) // [{ path: ['a'], operation: 'replace', before: 1, after: 2 }]
 * ```
 */
export function computeValueDiff(before: unknown, after: unknown): readonly ValueDelta[] {
	return contain(() => {
		const leftRoot = snapshotStrictJSON(before, 'computeValueDiff')
		const rightRoot = snapshotStrictJSON(after, 'computeValueDiff')
		const deltas: ValueDelta[] = []
		const stack: Array<{
			readonly left: JSONValue
			readonly right: JSONValue
			readonly path: readonly string[]
		}> = [{ left: leftRoot, right: rightRoot, path: [] }]
		while (stack.length > 0) {
			const frame = stack[stack.length - 1]
			stack.length -= 1
			if (frame === undefined) continue
			if (canonicalStringify(frame.left) === canonicalStringify(frame.right)) continue
			if (isArray(frame.left) && isArray(frame.right)) {
				const shared = INTRINSICS.min(frame.left.length, frame.right.length)
				for (let index = frame.right.length - 1; index >= shared; index--) {
					const entryPath = buildChildPath(frame.path, INTRINSICS.text(index))
					INTRINSICS.freeze(entryPath)
					const entry: ValueDelta = {
						path: entryPath,
						operation: 'add',
						after: frame.right[index],
					}
					INTRINSICS.freeze(entry)
					deltas[deltas.length] = entry
				}
				for (let index = frame.left.length - 1; index >= shared; index--) {
					const entryPath = buildChildPath(frame.path, INTRINSICS.text(index))
					INTRINSICS.freeze(entryPath)
					const entry: ValueDelta = {
						path: entryPath,
						operation: 'remove',
						before: frame.left[index],
					}
					INTRINSICS.freeze(entry)
					deltas[deltas.length] = entry
				}
				for (let index = shared - 1; index >= 0; index--) {
					const leftEntry = frame.left[index]
					const rightEntry = frame.right[index]
					if (leftEntry === undefined || rightEntry === undefined) continue
					stack[stack.length] = {
						left: leftEntry,
						right: rightEntry,
						path: buildChildPath(frame.path, INTRINSICS.text(index)),
					}
				}
				continue
			}
			if (
				isObject(frame.left) &&
				isObject(frame.right) &&
				!isArray(frame.left) &&
				!isArray(frame.right)
			) {
				const leftRecord: Record<string, JSONValue> = frame.left
				const rightRecord: Record<string, JSONValue> = frame.right
				const seen = new INTRINSICS.set<string>()
				const combined: string[] = []
				const leftKeys = INTRINSICS.keys(leftRecord)
				const rightKeys = INTRINSICS.keys(rightRecord)
				for (let index = 0; index < leftKeys.length; index++) {
					const key = leftKeys[index]
					if (key === undefined || matchesMember(seen, key)) continue
					admitMember(seen, key)
					combined[combined.length] = key
				}
				for (let index = 0; index < rightKeys.length; index++) {
					const key = rightKeys[index]
					if (key === undefined || matchesMember(seen, key)) continue
					admitMember(seen, key)
					combined[combined.length] = key
				}
				const ordered = sortValues(combined)
				for (let offset = 0; offset < ordered.length; offset++) {
					const key = ordered[ordered.length - 1 - offset]
					if (key === undefined) continue
					const hasLeft = INTRINSICS.own(leftRecord, key)
					const hasRight = INTRINSICS.own(rightRecord, key)
					const childPath = buildChildPath(frame.path, key)
					if (hasLeft && hasRight) {
						const leftValue = leftRecord[key]
						const rightValue = rightRecord[key]
						if (leftValue !== undefined && rightValue !== undefined) {
							stack[stack.length] = { left: leftValue, right: rightValue, path: childPath }
						}
					} else if (hasRight) {
						INTRINSICS.freeze(childPath)
						const entry: ValueDelta = {
							path: childPath,
							operation: 'add',
							after: rightRecord[key],
						}
						INTRINSICS.freeze(entry)
						deltas[deltas.length] = entry
					} else if (hasLeft) {
						INTRINSICS.freeze(childPath)
						const entry: ValueDelta = {
							path: childPath,
							operation: 'remove',
							before: leftRecord[key],
						}
						INTRINSICS.freeze(entry)
						deltas[deltas.length] = entry
					}
				}
				continue
			}
			const targetPath =
				frame.path.length === 0
					? []
					: buildChildPath(
							INTRINSICS.from(
								iterateIndices(() => frame.path.length - 1),
								(index) => frame.path[index] ?? '',
							),
							frame.path[frame.path.length - 1] ?? '',
						)
			INTRINSICS.freeze(targetPath)
			const entry: ValueDelta = {
				path: targetPath,
				operation: 'replace',
				before: frame.left,
				after: frame.right,
			}
			INTRINSICS.freeze(entry)
			deltas[deltas.length] = entry
		}
		INTRINSICS.reflect.apply(INTRINSICS.order, deltas, [
			(left: ValueDelta, right: ValueDelta) => {
				const leftPath = isString(left.path) ? [left.path] : left.path
				const rightPath = isString(right.path) ? [right.path] : right.path
				return compareDeltaPaths(leftPath, rightPath)
			},
		])
		INTRINSICS.freeze(deltas)
		return deltas
	}, 'computeValueDiff')
}

/**
 * Applies a list of {@link ValueDelta} patches to a strict JSON value.
 *
 * @remarks
 * Validates the root value, every delta shape, every path segment (refusing `'__proto__'`,
 * `'constructor'`, and `'prototype'`), and every `before`/`after` payload fail-closed.
 * Applies `'replace'` operations first, `'remove'` operations deepest-first with array indices
 * descending, and `'add'` operations shallowest-first with array indices ascending so
 * {@link computeValueDiff} output always round-trips exactly.
 *
 * @param value - The source JSON value
 * @param deltas - The {@link ValueDelta} entries to apply
 * @returns The patched strict JSON snapshot
 * @throws {ContractError} When the value, a delta, a path segment, or a precondition is invalid
 *
 * @example
 * ```ts
 * const next = applyValueDiff({ a: 1 }, computeValueDiff({ a: 1 }, { a: 2, b: 3 }))
 * next // { a: 2, b: 3 }
 * ```
 */
export function applyValueDiff(value: unknown, deltas: readonly ValueDelta[]): JSONValue {
	return contain(() => {
		const state: { root: JSONValue } = {
			root: snapshotStrictJSON(value, 'applyValueDiff'),
		}
		const read = readArrayEntries(deltas)
		if (isFailure(read)) {
			throw new ContractError('applyValueDiff: deltas could not be read', {
				code: 'structure',
				cause: read.error,
			})
		}
		if (!read.value.dense || !read.value.exact) {
			throw new ContractError('applyValueDiff: deltas must be a dense exact array', {
				code: 'structure',
				context: { received: preview(deltas) },
			})
		}
		const replacements: Array<{
			readonly segments: readonly string[]
			readonly hasBefore: boolean
			readonly before: JSONValue
			readonly after: JSONValue
		}> = []
		const removals: Array<{
			readonly segments: readonly string[]
			readonly hasBefore: boolean
			readonly before: JSONValue
		}> = []
		const additions: Array<{
			readonly segments: readonly string[]
			readonly after: JSONValue
		}> = []
		for (let index = 0; index < read.value.entries.length; index++) {
			const raw: unknown = read.value.entries[index]
			if (!isRecord(raw)) {
				throw new ContractError('applyValueDiff: delta entry must be a plain record', {
					code: 'structure',
					context: { received: preview(raw) },
				})
			}
			if (!INTRINSICS.own(raw, 'operation') || !INTRINSICS.own(raw, 'path')) {
				throw new ContractError('applyValueDiff: delta entry must declare path and operation', {
					code: 'structure',
					context: { received: preview(raw) },
				})
			}
			const segments = readValidatedPath(raw.path, 'applyValueDiff', true)
			const operation = raw.operation
			const hasBefore = INTRINSICS.own(raw, 'before')
			const beforeValue: JSONValue = hasBefore
				? snapshotStrictJSON(raw.before, 'applyValueDiff')
				: null
			if (operation === 'replace') {
				if (!INTRINSICS.own(raw, 'after')) {
					throw new ContractError('applyValueDiff: replace delta must declare after', {
						code: 'structure',
						context: { path: segments },
					})
				}
				replacements[replacements.length] = {
					segments,
					hasBefore,
					before: beforeValue,
					after: snapshotStrictJSON(raw.after, 'applyValueDiff'),
				}
			} else if (operation === 'remove') {
				if (segments.length === 0) {
					throw new ContractError('applyValueDiff: cannot remove the root value', {
						code: 'structure',
					})
				}
				removals[removals.length] = { segments, hasBefore, before: beforeValue }
			} else if (operation === 'add') {
				if (segments.length === 0) {
					throw new ContractError('applyValueDiff: cannot add at the root path', {
						code: 'structure',
					})
				}
				if (!INTRINSICS.own(raw, 'after')) {
					throw new ContractError('applyValueDiff: add delta must declare after', {
						code: 'structure',
						context: { path: segments },
					})
				}
				additions[additions.length] = {
					segments,
					after: snapshotStrictJSON(raw.after, 'applyValueDiff'),
				}
			} else {
				throw new ContractError('applyValueDiff: unknown delta operation', {
					code: 'structure',
					context: { path: segments, received: preview(operation) },
				})
			}
		}
		for (let index = 0; index < replacements.length; index++) {
			const entry = replacements[index]
			if (entry === undefined) continue
			if (entry.segments.length === 0) {
				if (
					entry.hasBefore &&
					canonicalStringify(state.root) !== canonicalStringify(entry.before)
				) {
					throw new ContractError('applyValueDiff: root before value mismatch', {
						code: 'structure',
					})
				}
				state.root = entry.after
				continue
			}
			const cursor: { node: unknown } = { node: state.root }
			for (let step = 0; step < entry.segments.length - 1; step++) {
				const key = entry.segments[step] ?? ''
				if (isArray(cursor.node)) {
					const numeric = parseIndexSegment(key)
					if (numeric === undefined || numeric >= cursor.node.length) {
						throw new ContractError('applyValueDiff: delta array path out of bounds', {
							code: 'structure',
							context: { path: entry.segments },
						})
					}
					cursor.node = cursor.node[numeric]
				} else if (isRecord(cursor.node)) {
					if (!INTRINSICS.own(cursor.node, key)) {
						throw new ContractError('applyValueDiff: delta object path absent', {
							code: 'structure',
							context: { path: entry.segments },
						})
					}
					cursor.node = cursor.node[key]
				} else {
					throw new ContractError('applyValueDiff: delta path traverses a non-container', {
						code: 'structure',
						context: { path: entry.segments },
					})
				}
			}
			const leaf = entry.segments[entry.segments.length - 1] ?? ''
			if (INTRINSICS.array(cursor.node)) {
				const numeric = parseIndexSegment(leaf)
				if (numeric === undefined || numeric >= cursor.node.length) {
					throw new ContractError('applyValueDiff: replace index out of bounds', {
						code: 'structure',
						context: { path: entry.segments },
					})
				}
				if (
					entry.hasBefore &&
					canonicalStringify(cursor.node[numeric]) !== canonicalStringify(entry.before)
				) {
					throw new ContractError('applyValueDiff: replace before value mismatch', {
						code: 'structure',
						context: { path: entry.segments },
					})
				}
				cursor.node[numeric] = entry.after
			} else if (isRecord(cursor.node)) {
				if (!INTRINSICS.own(cursor.node, leaf)) {
					throw new ContractError('applyValueDiff: replace key absent', {
						code: 'structure',
						context: { path: entry.segments },
					})
				}
				if (
					entry.hasBefore &&
					canonicalStringify(cursor.node[leaf]) !== canonicalStringify(entry.before)
				) {
					throw new ContractError('applyValueDiff: replace before value mismatch', {
						code: 'structure',
						context: { path: entry.segments },
					})
				}
				const descriptor = {
					__proto__: null,
					value: entry.after,
					enumerable: true,
					configurable: true,
					writable: true,
				}
				INTRINSICS.define(cursor.node, leaf, descriptor)
			} else {
				throw new ContractError('applyValueDiff: replace parent is not a container', {
					code: 'structure',
					context: { path: entry.segments },
				})
			}
		}
		INTRINSICS.reflect.apply(INTRINSICS.order, removals, [
			(
				left: { readonly segments: readonly string[] },
				right: { readonly segments: readonly string[] },
			) => {
				if (left.segments.length !== right.segments.length) {
					return right.segments.length - left.segments.length
				}
				return compareDeltaPaths(right.segments, left.segments)
			},
		])
		for (let index = 0; index < removals.length; index++) {
			const entry = removals[index]
			if (entry === undefined) continue
			const cursor: { node: unknown } = { node: state.root }
			for (let step = 0; step < entry.segments.length - 1; step++) {
				const key = entry.segments[step] ?? ''
				if (isArray(cursor.node)) {
					const numeric = parseIndexSegment(key)
					if (numeric === undefined || numeric >= cursor.node.length) {
						throw new ContractError('applyValueDiff: delta array path out of bounds', {
							code: 'structure',
							context: { path: entry.segments },
						})
					}
					cursor.node = cursor.node[numeric]
				} else if (isRecord(cursor.node)) {
					if (!INTRINSICS.own(cursor.node, key)) {
						throw new ContractError('applyValueDiff: delta object path absent', {
							code: 'structure',
							context: { path: entry.segments },
						})
					}
					cursor.node = cursor.node[key]
				} else {
					throw new ContractError('applyValueDiff: delta path traverses a non-container', {
						code: 'structure',
						context: { path: entry.segments },
					})
				}
			}
			const leaf = entry.segments[entry.segments.length - 1] ?? ''
			if (INTRINSICS.array(cursor.node)) {
				const numeric = parseIndexSegment(leaf)
				if (numeric === undefined || numeric >= cursor.node.length) {
					throw new ContractError('applyValueDiff: remove index out of bounds', {
						code: 'structure',
						context: { path: entry.segments },
					})
				}
				if (
					entry.hasBefore &&
					canonicalStringify(cursor.node[numeric]) !== canonicalStringify(entry.before)
				) {
					throw new ContractError('applyValueDiff: remove before value mismatch', {
						code: 'structure',
						context: { path: entry.segments },
					})
				}
				cursor.node.splice(numeric, 1)
			} else if (isRecord(cursor.node)) {
				if (!INTRINSICS.own(cursor.node, leaf)) {
					throw new ContractError('applyValueDiff: remove key absent', {
						code: 'structure',
						context: { path: entry.segments },
					})
				}
				if (
					entry.hasBefore &&
					canonicalStringify(cursor.node[leaf]) !== canonicalStringify(entry.before)
				) {
					throw new ContractError('applyValueDiff: remove before value mismatch', {
						code: 'structure',
						context: { path: entry.segments },
					})
				}
				delete cursor.node[leaf]
			} else {
				throw new ContractError('applyValueDiff: remove parent is not a container', {
					code: 'structure',
					context: { path: entry.segments },
				})
			}
		}
		INTRINSICS.reflect.apply(INTRINSICS.order, additions, [
			(
				left: { readonly segments: readonly string[] },
				right: { readonly segments: readonly string[] },
			) => {
				if (left.segments.length !== right.segments.length) {
					return left.segments.length - right.segments.length
				}
				return compareDeltaPaths(left.segments, right.segments)
			},
		])
		for (let index = 0; index < additions.length; index++) {
			const entry = additions[index]
			if (entry === undefined) continue
			const cursor: { node: unknown } = { node: state.root }
			for (let step = 0; step < entry.segments.length - 1; step++) {
				const key = entry.segments[step] ?? ''
				if (isArray(cursor.node)) {
					const numeric = parseIndexSegment(key)
					if (numeric === undefined || numeric >= cursor.node.length) {
						throw new ContractError('applyValueDiff: delta array path out of bounds', {
							code: 'structure',
							context: { path: entry.segments },
						})
					}
					cursor.node = cursor.node[numeric]
				} else if (isRecord(cursor.node)) {
					if (!INTRINSICS.own(cursor.node, key)) {
						throw new ContractError('applyValueDiff: delta object path absent', {
							code: 'structure',
							context: { path: entry.segments },
						})
					}
					cursor.node = cursor.node[key]
				} else {
					throw new ContractError('applyValueDiff: delta path traverses a non-container', {
						code: 'structure',
						context: { path: entry.segments },
					})
				}
			}
			const leaf = entry.segments[entry.segments.length - 1] ?? ''
			if (INTRINSICS.array(cursor.node)) {
				const numeric = parseIndexSegment(leaf)
				if (numeric === undefined || numeric > cursor.node.length) {
					throw new ContractError('applyValueDiff: add index out of bounds', {
						code: 'structure',
						context: { path: entry.segments },
					})
				}
				cursor.node.splice(numeric, 0, entry.after)
			} else if (isRecord(cursor.node)) {
				if (INTRINSICS.own(cursor.node, leaf)) {
					throw new ContractError('applyValueDiff: add key already present', {
						code: 'structure',
						context: { path: entry.segments },
					})
				}
				const descriptor = {
					__proto__: null,
					value: entry.after,
					enumerable: true,
					configurable: true,
					writable: true,
				}
				INTRINSICS.define(cursor.node, leaf, descriptor)
			} else {
				throw new ContractError('applyValueDiff: add parent is not a container', {
					code: 'structure',
					context: { path: entry.segments },
				})
			}
		}
		return state.root
	}, 'applyValueDiff')
}

/**
 * Computes an optimal edit script between two sequences using linear-space Myers `O(ND)`.
 *
 * @remarks
 * Allocates two `Int32Array` frontier buffers sized to `O(N + M)` and executes iteratively on
 * an explicit frame stack without recursion. Defaults equality to `Object.is`.
 *
 * @param before - The source sequence
 * @param after - The target sequence
 * @param equals - Optional element equality predicate
 * @returns Frozen ordered {@link SequenceEdit} entries transforming `before` into `after`
 * @throws {ContractError} When either sequence is unreadable or sparse, or `equals` is invalid
 *
 * @example
 * ```ts
 * computeSequenceDiff(['a', 'b'], ['a', 'c', 'b'])
 * // keep 'a', insert 'c', keep 'b'
 * ```
 */
export function computeSequenceDiff<T>(
	before: readonly T[],
	after: readonly T[],
	equals?: (left: T, right: T) => boolean,
): ReadonlyArray<SequenceEdit<T>> {
	return contain(() => {
		if (equals !== undefined && !isFunction(equals)) {
			throw new ContractError('computeSequenceDiff: equals must be a function', {
				code: 'structure',
				context: { received: preview(equals) },
			})
		}
		const leftRead = readArrayEntries(before)
		if (isFailure(leftRead)) {
			throw new ContractError('computeSequenceDiff: before could not be read', {
				code: 'structure',
				cause: leftRead.error,
			})
		}
		const rightRead = readArrayEntries(after)
		if (isFailure(rightRead)) {
			throw new ContractError('computeSequenceDiff: after could not be read', {
				code: 'structure',
				cause: rightRead.error,
			})
		}
		if (!leftRead.value.dense || !rightRead.value.dense) {
			throw new ContractError('computeSequenceDiff: sequences must be dense arrays', {
				code: 'structure',
			})
		}
		const leftValues = leftRead.value.entries
		const rightValues = rightRead.value.entries
		const offset = INTRINSICS.ceil((leftValues.length + rightValues.length) / 2) + 2
		const width = offset * 2 + 1
		const forward = new INTRINSICS.int32Array(width)
		const backward = new INTRINSICS.int32Array(width)
		const plan: Array<{
			readonly operation: SequenceEditOperation
			readonly beforeIndex: number
			readonly afterIndex: number
		}> = []
		const stack: Array<
			| {
					readonly step: 'solve'
					readonly aStart: number
					readonly aEnd: number
					readonly bStart: number
					readonly bEnd: number
			  }
			| {
					readonly step: 'keep'
					readonly aStart: number
					readonly bStart: number
					readonly count: number
			  }
			| {
					readonly step: 'edit'
					readonly operation: SequenceEditOperation
					readonly beforeIndex: number
					readonly afterIndex: number
			  }
		> = [
			{
				step: 'solve',
				aStart: 0,
				aEnd: leftValues.length,
				bStart: 0,
				bEnd: rightValues.length,
			},
		]
		while (stack.length > 0) {
			const task = stack[stack.length - 1]
			stack.length -= 1
			if (task === undefined) continue
			if (task.step === 'keep') {
				for (let index = 0; index < task.count; index++) {
					plan[plan.length] = {
						operation: 'keep',
						beforeIndex: task.aStart + index,
						afterIndex: task.bStart + index,
					}
				}
				continue
			}
			if (task.step === 'edit') {
				plan[plan.length] = {
					operation: task.operation,
					beforeIndex: task.beforeIndex,
					afterIndex: task.afterIndex,
				}
				continue
			}
			const prefix = { count: 0 }
			while (
				task.aStart + prefix.count < task.aEnd &&
				task.bStart + prefix.count < task.bEnd &&
				(equals === undefined
					? INTRINSICS.same(
							leftValues[task.aStart + prefix.count],
							rightValues[task.bStart + prefix.count],
						)
					: INTRINSICS.reflect.apply(equals, undefined, [
							leftValues[task.aStart + prefix.count],
							rightValues[task.bStart + prefix.count],
						]) === true)
			) {
				prefix.count += 1
			}
			const aStart = task.aStart + prefix.count
			const bStart = task.bStart + prefix.count
			const suffix = { count: 0 }
			while (
				aStart < task.aEnd - suffix.count &&
				bStart < task.bEnd - suffix.count &&
				(equals === undefined
					? INTRINSICS.same(
							leftValues[task.aEnd - 1 - suffix.count],
							rightValues[task.bEnd - 1 - suffix.count],
						)
					: INTRINSICS.reflect.apply(equals, undefined, [
							leftValues[task.aEnd - 1 - suffix.count],
							rightValues[task.bEnd - 1 - suffix.count],
						]) === true)
			) {
				suffix.count += 1
			}
			const aEnd = task.aEnd - suffix.count
			const bEnd = task.bEnd - suffix.count
			if (suffix.count > 0) {
				stack[stack.length] = { step: 'keep', aStart: aEnd, bStart: bEnd, count: suffix.count }
			}
			if (aStart === aEnd) {
				for (let index = bEnd - 1; index >= bStart; index--) {
					stack[stack.length] = {
						step: 'edit',
						operation: 'insert',
						beforeIndex: aStart,
						afterIndex: index,
					}
				}
			} else if (bStart === bEnd) {
				for (let index = aEnd - 1; index >= aStart; index--) {
					stack[stack.length] = {
						step: 'edit',
						operation: 'delete',
						beforeIndex: index,
						afterIndex: bStart,
					}
				}
			} else {
				const n = aEnd - aStart
				const m = bEnd - bStart
				const delta = n - m
				const odd = (delta & 1) !== 0
				const maxSteps = INTRINSICS.ceil((n + m) / 2)
				forward[offset + 1] = 0
				backward[offset + 1] = 0
				const hit: {
					found: boolean
					forwardHit: boolean
					leftSplit: number
					rightSplit: number
					editOperation: SequenceEditOperation
					editBefore: number
					editAfter: number
					snakeStartLeft: number
					snakeStartRight: number
					snakeLength: number
					nextLeft: number
					nextRight: number
				} = {
					found: false,
					forwardHit: false,
					leftSplit: aStart,
					rightSplit: bStart,
					editOperation: 'delete',
					editBefore: aStart,
					editAfter: bStart,
					snakeStartLeft: aStart + 1,
					snakeStartRight: bStart,
					snakeLength: 0,
					nextLeft: aStart + 1,
					nextRight: bStart,
				}
				for (let step = 0; step <= maxSteps && !hit.found; step++) {
					for (let diagonal = -step; diagonal <= step && !hit.found; diagonal += 2) {
						const moveDown =
							diagonal === -step ||
							(diagonal !== step &&
								(forward[offset + diagonal - 1] ?? 0) < (forward[offset + diagonal + 1] ?? 0))
						const previousX = moveDown
							? (forward[offset + diagonal + 1] ?? 0)
							: (forward[offset + diagonal - 1] ?? 0)
						const previousY = moveDown ? previousX - diagonal - 1 : previousX - diagonal + 1
						const snakeX = moveDown ? previousX : previousX + 1
						const snakeY = snakeX - diagonal
						const run = { length: 0 }
						while (
							snakeX + run.length < n &&
							snakeY + run.length < m &&
							(equals === undefined
								? INTRINSICS.same(
										leftValues[aStart + snakeX + run.length],
										rightValues[bStart + snakeY + run.length],
									)
								: INTRINSICS.reflect.apply(equals, undefined, [
										leftValues[aStart + snakeX + run.length],
										rightValues[bStart + snakeY + run.length],
									]) === true)
						) {
							run.length += 1
						}
						const endX = snakeX + run.length
						const endY = snakeY + run.length
						forward[offset + diagonal] = endX
						if (odd) {
							const reverseDiagonal = delta - diagonal
							if (reverseDiagonal >= -(step - 1) && reverseDiagonal <= step - 1) {
								const reverseX = n - (backward[offset + reverseDiagonal] ?? 0)
								if (endX >= reverseX) {
									hit.found = true
									hit.forwardHit = true
									hit.leftSplit = aStart + previousX
									hit.rightSplit = bStart + previousY
									hit.editOperation = moveDown ? 'insert' : 'delete'
									hit.editBefore = aStart + previousX
									hit.editAfter = bStart + previousY
									hit.snakeStartLeft = aStart + snakeX
									hit.snakeStartRight = bStart + snakeY
									hit.snakeLength = run.length
									hit.nextLeft = aStart + endX
									hit.nextRight = bStart + endY
								}
							}
						}
					}
					for (
						let reverseDiagonal = -step;
						reverseDiagonal <= step && !hit.found;
						reverseDiagonal += 2
					) {
						const moveUp =
							reverseDiagonal === -step ||
							(reverseDiagonal !== step &&
								(backward[offset + reverseDiagonal - 1] ?? 0) <
									(backward[offset + reverseDiagonal + 1] ?? 0))
						const previousU = moveUp
							? (backward[offset + reverseDiagonal + 1] ?? 0)
							: (backward[offset + reverseDiagonal - 1] ?? 0)
						const previousV = moveUp
							? previousU - reverseDiagonal - 1
							: previousU - reverseDiagonal + 1
						const snakeU = moveUp ? previousU : previousU + 1
						const snakeV = snakeU - reverseDiagonal
						const run = { length: 0 }
						while (
							snakeU + run.length < n &&
							snakeV + run.length < m &&
							(equals === undefined
								? INTRINSICS.same(
										leftValues[aEnd - 1 - snakeU - run.length],
										rightValues[bEnd - 1 - snakeV - run.length],
									)
								: INTRINSICS.reflect.apply(equals, undefined, [
										leftValues[aEnd - 1 - snakeU - run.length],
										rightValues[bEnd - 1 - snakeV - run.length],
									]) === true)
						) {
							run.length += 1
						}
						const endU = snakeU + run.length
						const endV = snakeV + run.length
						backward[offset + reverseDiagonal] = endU
						if (!odd) {
							const forwardDiagonal = delta - reverseDiagonal
							if (forwardDiagonal >= -step && forwardDiagonal <= step) {
								const forwardX = forward[offset + forwardDiagonal] ?? 0
								if (forwardX >= n - endU) {
									hit.found = true
									hit.forwardHit = false
									hit.leftSplit = aEnd - endU
									hit.rightSplit = bEnd - endV
									hit.editOperation = moveUp ? 'insert' : 'delete'
									hit.editBefore = aEnd - snakeU
									hit.editAfter = bEnd - snakeV
									hit.snakeStartLeft = aEnd - endU
									hit.snakeStartRight = bEnd - endV
									hit.snakeLength = run.length
									hit.nextLeft = aEnd - previousU
									hit.nextRight = bEnd - previousV
								}
							}
						}
					}
				}
				stack[stack.length] = {
					step: 'solve',
					aStart: hit.nextLeft,
					aEnd,
					bStart: hit.nextRight,
					bEnd,
				}
				if (hit.forwardHit) {
					if (hit.snakeLength > 0) {
						stack[stack.length] = {
							step: 'keep',
							aStart: hit.snakeStartLeft,
							bStart: hit.snakeStartRight,
							count: hit.snakeLength,
						}
					}
					stack[stack.length] = {
						step: 'edit',
						operation: hit.editOperation,
						beforeIndex: hit.editBefore,
						afterIndex: hit.editAfter,
					}
				} else {
					stack[stack.length] = {
						step: 'edit',
						operation: hit.editOperation,
						beforeIndex: hit.editBefore,
						afterIndex: hit.editAfter,
					}
					if (hit.snakeLength > 0) {
						stack[stack.length] = {
							step: 'keep',
							aStart: hit.snakeStartLeft,
							bStart: hit.snakeStartRight,
							count: hit.snakeLength,
						}
					}
				}
				stack[stack.length] = {
					step: 'solve',
					aStart,
					aEnd: hit.leftSplit,
					bStart,
					bEnd: hit.rightSplit,
				}
			}
			if (prefix.count > 0) {
				stack[stack.length] = {
					step: 'keep',
					aStart: task.aStart,
					bStart: task.bStart,
					count: prefix.count,
				}
			}
		}
		const beforeSlots = new INTRINSICS.map<number, number>()
		const afterSlots = new INTRINSICS.map<number, number>()
		for (let slot = 0; slot < plan.length; slot++) {
			const step = plan[slot]
			if (step === undefined) continue
			if (step.operation === 'keep' || step.operation === 'delete') {
				INTRINSICS.reflect.apply(INTRINSICS.store, beforeSlots, [step.beforeIndex, slot])
			}
			if (step.operation === 'insert') {
				INTRINSICS.reflect.apply(INTRINSICS.store, afterSlots, [step.afterIndex, slot])
			}
		}
		const edits: Array<SequenceEdit<T>> = new INTRINSICS.list(plan.length)
		INTRINSICS.reflect.apply(INTRINSICS.each, before, [
			(element: T, index: number) => {
				const slot: number | undefined = INTRINSICS.reflect.apply(INTRINSICS.fetch, beforeSlots, [
					index,
				])
				if (slot === undefined) return
				const step = plan[slot]
				if (step === undefined) return
				const edit: SequenceEdit<T> =
					step.operation === 'keep'
						? { operation: 'keep', value: element, before: index, after: step.afterIndex }
						: { operation: 'delete', value: element, before: index }
				INTRINSICS.freeze(edit)
				edits[slot] = edit
			},
		])
		INTRINSICS.reflect.apply(INTRINSICS.each, after, [
			(element: T, index: number) => {
				const slot: number | undefined = INTRINSICS.reflect.apply(INTRINSICS.fetch, afterSlots, [
					index,
				])
				if (slot === undefined) return
				const edit: SequenceEdit<T> = { operation: 'insert', value: element, after: index }
				INTRINSICS.freeze(edit)
				edits[slot] = edit
			},
		])
		INTRINSICS.freeze(edits)
		return edits
	}, 'computeSequenceDiff')
}

/**
 * Outlines a strict JSON tree to bounded depth, array entries, and UTF-16 string length.
 *
 * @param node - The strict JSON node to outline
 * @param depth - The container depth budget before collapsing branches to counts
 * @param entries - The maximum number of leading elements kept in each array
 * @param text - The maximum UTF-16 length kept for each string before clipping
 * @returns A valid strict JSON outline
 *
 * @example
 * ```ts
 * renderValueOutline([1, 2, 3], 2, 1, 16) // [1, { $omitted: 2, $length: 3 }]
 * ```
 */
export function renderValueOutline(
	node: JSONValue,
	depth: number,
	entries: number,
	text: number,
): JSONValue {
	if (node === null || isBoolean(node) || isNumber(node)) return node
	if (isString(node)) {
		if (node.length <= text) return node
		const bound =
			text > 0 && (node[text - 1] ?? '') >= '\uD800' && (node[text - 1] ?? '') <= '\uDBFF'
				? text - 1
				: text
		const head: string = INTRINSICS.reflect.apply(INTRINSICS.slice, node, [0, bound])
		const clipped: Record<string, JSONValue> = INTRINSICS.create(null)
		clipped.$length = node.length
		clipped.$omitted = node.length - head.length
		clipped.value = head
		return clipped
	}
	if (isArray(node)) {
		if (node.length === 0) return []
		if (depth <= 0) {
			const summary: Record<string, JSONValue> = INTRINSICS.create(null)
			summary.$omitted = node.length
			summary.$length = node.length
			return summary
		}
		const kept = INTRINSICS.min(entries, node.length)
		const out: JSONValue[] = []
		for (let index = 0; index < kept; index++) {
			const element = node[index]
			if (element !== undefined) {
				out[out.length] = renderValueOutline(element, depth - 1, entries, text)
			}
		}
		if (node.length > kept) {
			const summary: Record<string, JSONValue> = INTRINSICS.create(null)
			summary.$omitted = node.length - kept
			summary.$length = node.length
			out[out.length] = summary
		}
		return out
	}
	const keys = INTRINSICS.keys(node)
	if (depth <= 0) {
		const summary: Record<string, JSONValue> = INTRINSICS.create(null)
		summary.$omitted = keys.length
		summary.$length = keys.length
		return summary
	}
	const out: Record<string, JSONValue> = INTRINSICS.create(null)
	for (let index = 0; index < keys.length; index++) {
		const key = keys[index]
		if (key === undefined) continue
		const child = node[key]
		if (child !== undefined) out[key] = renderValueOutline(child, depth - 1, entries, text)
	}
	return out
}

/**
 * Produces a valid JSON structural outline and optional path slice under a measured budget.
 *
 * @remarks
 * Pure, tokenizer-free, and stateless: retains root and first-level key skeletons, keeps up to
 * `entries` leading array elements with `{ $omitted, $length }` counts, and clips long strings
 * with `{ $length, $omitted, value }`. Uses `options.measure` when supplied, defaulting to
 * UTF-16 `text.length`, and falls back to bare root keys when even the compact outline exceeds
 * `limit`.
 *
 * @param value - The strict JSON value to outline
 * @param options - Budget, depth, array-entry, string-length, path, and measure settings
 * @returns A valid strict JSON outline
 * @throws {ContractError} When the value, options, or selected path is invalid
 *
 * @example
 * ```ts
 * truncateValue({ values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }, { limit: 25, entries: 2 })
 * // { values: [1, 2, { $omitted: 8, $length: 10 }] }
 * ```
 */
export function truncateValue(value: unknown, options?: TruncateValueOptions): JSONValue {
	return contain(() => {
		const resolved = resolveOptions(
			options,
			{
				limit: defaultOption(isNonNegativeInteger, FAULT_TEXT_LIMIT, {
					limit: 'a non-negative integer',
				}),
				depth: defaultOption(isNonNegativeInteger, 4, { limit: 'a non-negative integer' }),
				entries: defaultOption(isNonNegativeInteger, 4, { limit: 'a non-negative integer' }),
				text: defaultOption(isNonNegativeInteger, 128, { limit: 'a non-negative integer' }),
				path: optionalOption(
					(candidate): candidate is FieldPath => isString(candidate) || isArray(candidate),
					{ limit: 'a field path' },
				),
				measure: optionalOption(isFunction, { limit: 'a measure function' }),
			},
			{ door: 'truncateValue' },
		)
		const root = snapshotStrictJSON(value, 'truncateValue')
		const selected: { node: JSONValue } = { node: root }
		if (resolved.path !== undefined) {
			const segments = readValidatedPath(resolved.path, 'truncateValue', true)
			for (let index = 0; index < segments.length; index++) {
				const key = segments[index]
				if (key === undefined) continue
				if (isArray(selected.node)) {
					const numeric = parseIndexSegment(key)
					const child = numeric === undefined ? undefined : selected.node[numeric]
					if (child === undefined) {
						throw new ContractError('truncateValue: path index out of bounds', {
							code: 'structure',
							context: { path: segments },
						})
					}
					selected.node = child
				} else if (isObject(selected.node)) {
					const child = INTRINSICS.own(selected.node, key) ? selected.node[key] : undefined
					if (child === undefined) {
						throw new ContractError('truncateValue: path key absent', {
							code: 'structure',
							context: { path: segments },
						})
					}
					selected.node = child
				} else {
					throw new ContractError('truncateValue: path traverses a non-container', {
						code: 'structure',
						context: { path: segments },
					})
				}
			}
		}
		const state = {
			initial: true,
			depth: resolved.depth,
			entries: resolved.entries,
			text: resolved.text,
			result: selected.node,
		}
		for (let step = 0; step < 33; step++) {
			const serialized = INTRINSICS.stringify(state.result)
			if (serialized !== undefined) {
				const measured: unknown =
					resolved.measure === undefined
						? serialized.length
						: INTRINSICS.reflect.apply(resolved.measure, undefined, [serialized])
				if (!isFiniteNumber(measured) || measured < 0) {
					throw new ContractError('truncateValue: measure must return a non-negative number', {
						code: 'bound',
						context: { received: preview(measured) },
					})
				}
				if (measured <= resolved.limit) return state.result
			}
			if (state.initial) state.initial = false
			else if (state.text > 16) state.text = INTRINSICS.floor(state.text / 2)
			else if (state.text > 0) state.text = 0
			else if (state.entries > 0) state.entries = INTRINSICS.floor(state.entries / 2)
			else if (state.depth > 1) state.depth -= 1
			else break
			state.result = renderValueOutline(selected.node, state.depth, state.entries, state.text)
		}
		if (isObject(selected.node) && !isArray(selected.node)) {
			const bare: Record<string, JSONValue> = INTRINSICS.create(null)
			const keys = INTRINSICS.keys(selected.node)
			for (let index = 0; index < keys.length; index++) {
				const key = keys[index]
				if (key !== undefined) bare[key] = null
			}
			return bare
		}
		return state.result
	}, 'truncateValue')
}
