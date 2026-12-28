// Base test setup — environment-agnostic helpers loaded first by every
// Vitest project (`setupFiles[0]`). Keep this file free of `node:*` and of
// `document` / `window` / Vue: DOM/Vue helpers live in `setupBrowser.ts`.
import type {
	LiteralValue,
	AuditFault,
	ArrayShapeOptions,
	BooleanShapeOptions,
	CapturePlan,
	ContractInterface,
	ContractRefusal,
	ContractShape,
	EvaluationFunction,
	Fault,
	FaultConstraint,
	FaultKind,
	FaultTextOptions,
	FunctionShapeOptions,
	Guard,
	GuardsShape,
	InterfaceShapeOptions,
	JSONSchema,
	JSONShapeOptions,
	JSONValue,
	JSONSchemaType,
	LiteralShapeOptions,
	NullShapeOptions,
	NumberShapeOptions,
	ObjectShapeOptions,
	OptionalShape,
	OptionalShapeOptions,
	RandomFunction,
	RecordShapeOptions,
	Result,
	SampleMemo,
	SchemaToShapeOptions,
	ShapeShapeOptions,
	StringGuardOptions,
	StringShape,
	StringShapeOptions,
	UndefinedShapeOptions,
	ValueToSchemaOptions,
} from '@src/core'
import { createRecorder } from '@orkestrel/test'

export const FAULT_TEXT_UNION_INPUTS = [
	{ kind: 'bank', speed: 'fast', iban: 'DE123' },
	{ kind: 'bank', speed: 'ach', iban: 'DE123', number: '123' },
] as const
export const FAULT_TEXT_PREVIEWS = ['90', 'true', '"soon"', 'x'.repeat(64)] as const
export const FAULT_TEXT_UNSAFE = [
	'x'.repeat(65),
	'90\nFAKE: missing',
	'90\rFAKE: missing',
	'\u0000\t\u001b\u007f\u0085\u2028\u2029',
	'a\u{2028}b',
	'a\u{2029}b',
	'a\u{0085}b',
] as const
export const FAULT_TEXT_VALUES = [
	['y'.repeat(100), `"${'y'.repeat(62)}…`],
	['a\u2028b', '"a\\u2028b"'],
	['a\u2029b', '"a\\u2029b"'],
	['a\u0085b', '"a\\u0085b"'],
	['a\u007fb', '"a\\u007fb"'],
] as const
export const FAULT_TEXT_ESCAPES = [
	['delete', '\u007f', '\\u007f'],
	['padding', '\u0080', '\\u0080'],
	['next line', '\u0085', '\\u0085'],
	['application program command', '\u009f', '\\u009f'],
	['line separator', '\u2028', '\\u2028'],
	['paragraph separator', '\u2029', '\\u2029'],
] as const
export const FAULT_TEXT_TOKENS = [
	['null', '\u0000', '\\u0000'],
	['control', '\u0001', '\\u0001'],
	['high surrogate', '\ud800', '\\ud800'],
	['low surrogate', '\udc00', '\\udc00'],
	...FAULT_TEXT_ESCAPES,
] as const
export const FAULT_TEXT_TERMINATOR = /[\n\r\u0085\u2028\u2029]/u
export const FAULT_TEXT_FIELDS = ['received', 'constraint', 'limit'] as const
export const FAULT_TEXT_POLLUTION = ['FORGED', 42] as const
export const SCHEMA_REFUSAL_KEYS = ['amount', 'line\nFAKE: missing', 'x'.repeat(5000)] as const

/** Creates the objects that are neither an array nor a plain record: a class instance, a `Map`, a `Date`, and a revoked `Proxy`. */
export function createFaultTextInstances(): readonly object[] {
	return [new ObservationCounter(), new Map([['ignored', 1]]), new Date(0), createRevokedProxy()]
}

/** Creates one value of every kind a preview renders, each at the longest text its kind produces. */
export function createFaultTextKinds(): readonly unknown[] {
	return [
		'\u{2028}'.repeat(1000),
		Symbol('\u{0085}'.repeat(1000)),
		10n ** 1000n,
		-(10n ** 1000n),
		-Number.MAX_VALUE,
		-Number.MIN_VALUE,
		Number.NaN,
		Number.NEGATIVE_INFINITY,
		false,
		null,
		undefined,
		[1],
		() => 1,
		{ a: 1 },
		Object.create(null),
		...createFaultTextInstances(),
	]
}

/** Records artifact invocations while every answer comes from the real compiled contract. */
export function recordAdmission<T>(contract: ContractInterface<T>) {
	const calls = createRecorder<[string]>()
	return {
		calls,
		contract: {
			...contract,
			is(value: unknown): value is T {
				calls.handler('is')
				return contract.is(value)
			},
			audit(value: unknown) {
				calls.handler('audit')
				return contract.audit(value)
			},
			parse(value: unknown) {
				calls.handler('parse')
				return contract.parse(value)
			},
			explain(value: unknown) {
				calls.handler('explain')
				return contract.explain(value)
			},
		},
	}
}
import {
	andOf,
	arrayOf,
	ContractCompiler,
	COMPILE_DEPTH_LIMIT,
	arrayShape,
	attempt,
	booleanShape,
	boundsOf,
	canonicalStringify,
	cloneJSONRecord,
	cloneJSONValue,
	cloneSchema,
	cloneShape,
	compileAuditor,
	compileGenerator,
	compileGuard,
	compileParser,
	compileReporter,
	compileSchema,
	complementOf,
	ContractError,
	createContract,
	dateShape,
	drawRandom,
	enumerableKeys,
	enumerableSymbolCount,
	enumOf,
	holds,
	INFER_DEPTH_LIMIT,
	inferPrimitiveEnum,
	instanceOf,
	integerShape,
	interfaceShape,
	intersectionOf,
	iterateIndices,
	isArray,
	isBoundedJSONRecord,
	isBoundedJSONValue,
	isConstructor,
	isContractError,
	isDate,
	isEmptyObject,
	isEmptyString,
	isError,
	isInstance,
	isIterable,
	isJSONValue,
	isNonEmptyObject,
	isNonEmptyString,
	isNumber,
	isPromiseLike,
	isRecord,
	isRegExp,
	isString,
	jsonShape,
	shapeShape,
	functionShape,
	JSONCloner,
	keyOf,
	lazyOf,
	literalOf,
	literalShape,
	mapOf,
	matchesISOInstant,
	matchesJSONDepth,
	matchesRecordBrand,
	matchOf,
	notOf,
	nullableOf,
	nullableShape,
	nullShape,
	numberShape,
	objectOf,
	objectShape,
	omitOf,
	oneOfShape,
	optionalOf,
	optionalShape,
	orOf,
	ownShape,
	parseArray,
	parseArrayField,
	parseBoolean,
	parseEnum,
	parseInteger,
	parseJSON,
	parseJSONAs,
	parseJSONValue,
	parseNull,
	parseNumber,
	parseRecord,
	parseString,
	parseStringField,
	pickOf,
	preview,
	rawShape,
	readArrayEntries,
	readOptions,
	readValue,
	recordOf,
	recordShape,
	resolveField,
	samplesToFormat,
	samplesToSchema,
	sanitizeBudget,
	SchemaCloner,
	schemaToObject,
	schemaToParameters,
	schemaToShape,
	seededRandom,
	setOf,
	ShapeCloner,
	shapeToKind,
	ShapeValidator,
	stringOf,
	stringShape,
	stringToFormat,
	transformOf,
	tupleOf,
	undefinedShape,
	unifySchemas,
	unionOf,
	unionShape,
	validateShape,
	valueToSchema,
	whereOf,
} from '@src/core'
import * as core from '@src/core'
import { afterEach, vi } from 'vitest'

afterEach(() => {
	vi.restoreAllMocks()
})

export const VALIDATION_BENCH_LEAF: ContractShape = Object.freeze({ category: 'string', min: 1 })
export const VALIDATION_BENCH_OBJECT: ContractShape = Object.freeze({
	category: 'object',
	properties: Object.freeze({
		alpha: VALIDATION_BENCH_LEAF,
		beta: VALIDATION_BENCH_LEAF,
		gamma: VALIDATION_BENCH_LEAF,
		delta: VALIDATION_BENCH_LEAF,
		epsilon: VALIDATION_BENCH_LEAF,
	}),
})

// The database's per-row and query-door loads: its bench table's six columns, and its
// query input, whose conditions are a union of five object arms keyed on `operator`.
export const ROW_BENCH_SHAPE: ContractShape = objectShape({
	id: stringShape(),
	organization: stringShape(),
	rank: integerShape(),
	body: stringShape(),
	active: booleanShape(),
	note: optionalShape(stringShape()),
})
// The bench row in more distinct key orders than a compiled guard keeps plans for: each a
// rotation of the row's keys, the later half reversed, so the guard misses on most calls.
export const ROW_BENCH_ORDERS: ReadonlyArray<Readonly<Record<string, unknown>>> = Object.freeze(
	Array.from({ length: core.KEY_PLAN_LIMIT * 2 }, (_entry, order) => {
		const keys = ['id', 'organization', 'rank', 'body', 'active', 'note']
		const rotated = [...keys.slice(order % 6), ...keys.slice(0, order % 6)]
		const values: Readonly<Record<string, unknown>> = {
			id: 'k1',
			organization: 'o1',
			rank: 1,
			body: 'x'.repeat(24),
			active: false,
			note: 'n',
		}
		return Object.freeze(
			Object.fromEntries(
				(order >= core.KEY_PLAN_LIMIT ? rotated.toReversed() : rotated).map((key) => [
					key,
					values[key],
				]),
			),
		)
	}),
)
export const ROW_BENCH_VALUE: Readonly<Record<string, unknown>> = Object.freeze({
	id: 'k1',
	organization: 'o1',
	rank: 1,
	body: 'x'.repeat(24),
	active: false,
	note: 'n',
})
export const COLUMN_BENCH_SHAPE: ContractShape = unionShape(
	stringShape(),
	arrayShape(stringShape(), { min: 1 }),
)
export const CONDITION_BENCH_SHAPE: ContractShape = unionShape(
	objectShape({
		column: COLUMN_BENCH_SHAPE,
		operator: literalShape(['absent', 'present']),
		values: arrayShape(rawShape({}), { max: 0 }),
		connector: literalShape(['and', 'or']),
	}),
	objectShape({
		column: COLUMN_BENCH_SHAPE,
		operator: literalShape(['equals', 'not', 'above', 'below', 'from', 'to']),
		values: arrayShape(rawShape({}), { min: 1, max: 1 }),
		connector: literalShape(['and', 'or']),
	}),
	objectShape({
		column: COLUMN_BENCH_SHAPE,
		operator: literalShape(['like', 'glob', 'starts', 'ends']),
		values: arrayShape(stringShape(), { min: 1, max: 1 }),
		connector: literalShape(['and', 'or']),
	}),
	objectShape({
		column: COLUMN_BENCH_SHAPE,
		operator: literalShape(['between']),
		values: arrayShape(rawShape({}), { min: 2, max: 2 }),
		connector: literalShape(['and', 'or']),
	}),
	objectShape({
		column: COLUMN_BENCH_SHAPE,
		operator: literalShape(['any', 'none']),
		values: arrayShape(rawShape({})),
		connector: literalShape(['and', 'or']),
	}),
)
export const QUERY_BENCH_SHAPE: ContractShape = objectShape({
	conditions: optionalShape(arrayShape(CONDITION_BENCH_SHAPE)),
	order: optionalShape(
		arrayShape(
			objectShape({
				column: COLUMN_BENCH_SHAPE,
				direction: literalShape(['ascending', 'descending']),
			}),
		),
	),
	limit: optionalShape(integerShape({ min: 0 })),
	offset: optionalShape(integerShape({ min: 0 })),
})
export const CONDITION_BENCH_VALUE: Readonly<Record<string, unknown>> = Object.freeze({
	column: 'rank',
	operator: 'equals',
	values: Object.freeze([5]),
	connector: 'and',
})
export const QUERY_BENCH_ONE: Readonly<Record<string, unknown>> = Object.freeze({
	conditions: Object.freeze([CONDITION_BENCH_VALUE]),
})
export const QUERY_BENCH_TEN: Readonly<Record<string, unknown>> = Object.freeze({
	conditions: Object.freeze(
		Array.from({ length: 10 }, (_, index) =>
			Object.freeze({ ...CONDITION_BENCH_VALUE, values: Object.freeze([index]) }),
		),
	),
})
export const ENUM_BENCH_CODES: readonly string[] = Object.freeze(
	Array.from({ length: 14 }, (_, index) => `CODE_${String(index)}`),
)
// A shape union of four object arms keyed on `kind`, and a value its last arm accepts.
export const UNION_BENCH_SHAPE: ContractShape = unionShape(
	objectShape({ kind: literalShape(['circle']), radius: numberShape() }),
	objectShape({ kind: literalShape(['square']), side: numberShape() }),
	objectShape({ kind: literalShape(['rect']), width: numberShape(), height: numberShape() }),
	objectShape({ kind: literalShape(['label']), text: stringShape() }),
)
export const UNION_BENCH_VALUE: Readonly<Record<string, unknown>> = Object.freeze({
	kind: 'label',
	text: 'north',
})
// A chain of fifty nested records, each holding the next record and a number, over a string leaf.
export const CHAIN_BENCH_SHAPE: ContractShape = Array.from({ length: 50 }).reduce<ContractShape>(
	(inner) => objectShape({ next: inner, n: numberShape() }),
	stringShape(),
)
export const CHAIN_BENCH_VALUE: unknown = Array.from(
	{ length: 50 },
	(_, index) => index,
).reduce<unknown>((inner, index) => Object.freeze({ next: inner, n: index }), 'leaf')
// The chain with a number where its leaf declares a string, so one fault sits fifty levels down.
export const CHAIN_BENCH_FAULTED: unknown = Array.from(
	{ length: 50 },
	(_, index) => index,
).reduce<unknown>((inner, index) => Object.freeze({ next: inner, n: index }), 7)
// The bench row with a wrong type in three columns and an undeclared column, so every refusal
// door reports four faults, none of them under a union.
export const ROW_BENCH_REFUSED: Readonly<Record<string, unknown>> = Object.freeze({
	id: 'k1',
	organization: 7,
	rank: '1',
	body: 'x'.repeat(24),
	active: 'no',
	extra: true,
})
// Eight members cycling through string, integer, optional string, and nullable number, and a
// value that omits each optional member and sets each nullable member to null.
export const MIXED_BENCH_SHAPE: ContractShape = objectShape({
	m0: stringShape(),
	m1: integerShape(),
	m2: optionalShape(stringShape()),
	m3: nullableShape(numberShape()),
	m4: stringShape(),
	m5: integerShape(),
	m6: optionalShape(stringShape()),
	m7: nullableShape(numberShape()),
})
export const MIXED_BENCH_VALUE: Readonly<Record<string, unknown>> = Object.freeze({
	m0: 's0',
	m1: 1,
	m3: null,
	m4: 's4',
	m5: 5,
	m7: null,
})
// A six-member record of strings and numbers, for a `recordOf` guard over the same members.
export const RECORD_BENCH_ROW: Readonly<Record<string, unknown>> = Object.freeze({
	id: 'k1',
	name: 'Ada',
	email: 'ada@example.test',
	age: 36,
	city: 'Oslo',
	score: 9.5,
})
// An eight-key record of numbers, for a `recordShape` of numbers.
export const RECORD_BENCH_VALUE: Readonly<Record<string, number>> = Object.freeze(
	Object.fromEntries(Array.from({ length: 8 }, (_, index) => [`key${String(index)}`, index])),
)

/**
 * Runs an operation expected to throw a {@link ContractError} and returns that
 * error, already narrowed.
 *
 * @remarks
 * The shared THROWING NARROWER for error-path tests. A `try`/`catch` around the
 * operation puts every following `expect` on a conditional path — the assertion
 * silently never runs if the operation stops throwing, which is exactly the
 * regression such a test exists to catch. This runs the operation through the
 * package's own {@link attempt} boundary instead and narrows with the real
 * {@link isContractError} guard, so the caller reads `code` / `context`
 * unconditionally and a missing or wrong-typed throw fails the test here with a
 * precise message rather than passing vacuously.
 *
 * @param operation - The operation expected to throw
 * @returns The thrown {@link ContractError}
 * @throws {Error} When `operation` returns normally or throws a non-`ContractError`
 *
 * @example
 * ```ts
 * const error = captureContractError(() => stringShape({ min: -1 }))
 * expect(error.code).toBe('bound')
 * ```
 */
export function captureContractError(operation: () => unknown): ContractError {
	const outcome = attempt(operation)
	if (outcome.success) {
		throw new Error('captureContractError: the operation returned instead of throwing')
	}
	if (!isContractError(outcome.error)) {
		throw new Error('captureContractError: the operation threw a non-ContractError')
	}
	return outcome.error
}

/**
 * Names one caller-reachable property a terminal path must never depend on.
 *
 * @remarks
 * The membership rule is deliberately wider than "a member the intrinsic
 * already owns". A terminal path is redirectable in three ways, and an
 * instrument that models only the first cannot see the others: the caller can
 * REPLACE a member the target owns, so a later dispatch reaches the
 * replacement; the caller can POLLUTE the target with a name it does not own,
 * so an unqualified property read on an object that lacks that own key reaches
 * the caller's accessor through the prototype chain; and the name reached may
 * be a SYMBOL rather than a string, because a protocol hook such as
 * `Symbol.hasInstance` is a caller-writable member exactly as `Object.hasOwn`
 * is. `key` is therefore a `PropertyKey`: typed `string`, the whole
 * symbol-keyed population is structurally inexpressible and the corpus reports
 * green against a defect class it cannot write down. `via` names which of the
 * two installations a row exercises, because they need different installation
 * and different removal.
 */
export interface TerminalIntrinsic {
	readonly label: string
	readonly target: object
	readonly key: PropertyKey
	/** Whether the caller replaces a member the target owns or installs one it does not. */
	readonly via: 'replacement' | 'pollution'
}

/**
 * Replaces one data-valued intrinsic member for a synchronous operation and
 * restores its exact own descriptor afterward.
 *
 * @remarks
 * THE shared intrinsic-redirection instrument. A caller who can reach a mutable
 * intrinsic before an engine runs can redirect every later dispatch through it,
 * so a claim of nonredirectable behavior is only evidence once that exact
 * intrinsic has been redirected under the claim. One general form replaces the
 * per-intrinsic helpers this suite previously repeated; an accessor-valued
 * intrinsic keeps its own {@link replaceStringIterator} form because a getter
 * descriptor is a different shape, not the same one renamed.
 *
 * @param target - The intrinsic holder whose member is replaced
 * @param key - The member replaced for the duration of the operation
 * @param replacement - The value installed in place of the intrinsic member
 * @param operation - Operation to execute while the replacement is installed
 * @returns The operation's exact result
 * @throws {Error} When the intrinsic descriptor is absent or cannot be replaced
 *
 * @example
 * ```ts
 * replaceIntrinsic(WeakSet.prototype, 'has', () => { throw sentinel }, () => cloner.clone())
 * ```
 */
export function replaceIntrinsic<T>(
	target: object,
	key: PropertyKey,
	replacement: unknown,
	operation: () => T,
): T {
	const descriptor = captured.descriptor(target, key)
	if (descriptor === undefined) {
		throw new Error(`replaceIntrinsic: the ${String(key)} descriptor is absent`)
	}
	if (!captured.define(target, key, { ...descriptor, value: replacement })) {
		throw new Error(`replaceIntrinsic: the ${String(key)} replacement could not be installed`)
	}
	try {
		return operation()
	} finally {
		// Restoration is unconditional and never throws: a `throw` here would
		// replace whatever the operation was already reporting, so an instrument
		// failure would masquerade as the subject's verdict.
		captured.define(target, key, descriptor)
	}
}

/**
 * Builds a thrower that raises one exact caller value.
 *
 * @remarks
 * The redirection instruments install a function that must throw a value the
 * test can compare by identity. Building it here keeps every instrument and
 * suite on one thrower instead of re-declaring the same closure per call site.
 * It is deliberately a function EXPRESSION rather than an arrow: an arrow is
 * not constructible, so a redirected `globalThis.Map` reached through
 * `new Map()` would raise the host's own "not a constructor" `TypeError`
 * instead of the caller's exact value — the instrument would report a raw
 * escape that is not the one the attack actually produces, and could never
 * prove identity retention for a constructor row.
 *
 * @param sentinel - The exact value the returned function throws
 * @returns A function that always throws `sentinel`, whether called or constructed
 *
 * @example
 * ```ts
 * const sentinel = Object.freeze({ stage: 'cause' })
 * throwSentinel(sentinel)() // throws sentinel
 * ```
 */
export function throwSentinel(sentinel: unknown): () => never {
	return function (): never {
		throw sentinel
	}
}

/**
 * Refuses every value, as a caller-installed protocol hook.
 *
 * @remarks
 * The SILENT half of protocol-hook redirection, and the half a thrower cannot
 * express. A hook installed as `Symbol.hasInstance` does not have to throw to
 * defeat a narrowing: answering `false` for a genuine instance makes the
 * package fail to recognize its own value, and a contained `try`/`catch`
 * around the narrowing reports exactly the same answer as the honest one. A
 * corpus that only ever installs {@link throwSentinel} therefore certifies
 * containment while the denial goes unmeasured.
 *
 * @returns `false`, whatever it was asked about
 *
 * @example
 * ```ts
 * pollutePrototype(ContractError, Symbol.hasInstance, () => denyRecognition, operation)
 * ```
 */
export function denyRecognition(): boolean {
	return false
}

/**
 * Returns the outcome an instrument's UNARMED pass reports, so the armed pass
 * alone decides the sweep's verdict.
 *
 * @remarks
 * Every redirection instrument runs its operation twice — once with the
 * replacement installed and once without — and the unarmed pass has no door
 * answer to carry. Its outcome must therefore be a success the sweep ignores,
 * built once here rather than repeated as an inline literal at each sweep: five
 * copies of the same object literal is five places a later change has to find,
 * and each one needed a literal-type marker that the annotation supplies.
 *
 * @typeParam T - The value type the armed pass would have carried
 * @param value - The inert value the unarmed pass reports
 * @returns A successful `Result` carrying `value`
 *
 * @example
 * ```ts
 * redirectIntrinsic(row, sentinel, (armed) =>
 *   armed ? attempt(door.open) : createInertOutcome(undefined),
 * )
 * ```
 */
export function createInertOutcome<T>(value: T): Result<T> {
	return { success: true, value }
}

/**
 * Lists the replaceable global constructors a terminal path may not build its
 * own working state through.
 *
 * @remarks
 * Drawn because capturing a prototype MEMBER and capturing the CONSTRUCTOR are
 * two different claims, and a corpus holding only `WeakSet.prototype.has` /
 * `.add` rows reports green for an engine that still reaches
 * `globalThis.WeakSet` — the constructor call happens before the first member
 * dispatch, so the member rows never run. `Map` and `WeakMap` sit inside the
 * same rule and were undrawn.
 */
export const TERMINAL_CONSTRUCTORS: readonly TerminalIntrinsic[] = Object.freeze([
	Object.freeze({
		label: 'globalThis.Map',
		target: globalThis,
		key: 'Map',
		via: 'replacement',
	}),
	Object.freeze({
		label: 'globalThis.WeakMap',
		target: globalThis,
		key: 'WeakMap',
		via: 'replacement',
	}),
	Object.freeze({
		label: 'globalThis.WeakSet',
		target: globalThis,
		key: 'WeakSet',
		via: 'replacement',
	}),
	Object.freeze({
		label: 'globalThis.Set',
		target: globalThis,
		key: 'Set',
		via: 'replacement',
	}),
])

/**
 * Lists the symbol-keyed protocol hooks a terminal path may not dispatch
 * through unguarded.
 *
 * @remarks
 * The third hostile shape, and the one a string-keyed corpus could not write
 * down at all: a well-known symbol is a caller-writable member exactly as
 * `Object.hasOwn` is, reached implicitly by `instanceof`, by `for`/`of` and
 * array spread, by string coercion, and by `Object.prototype.toString`. Two
 * installations are drawn per hook where both exist — replacing an intrinsic
 * that owns the hook, and polluting a prototype that does not — because an
 * implicit dispatch finds a polluted `Object.prototype` exactly as an explicit
 * one does.
 */
export const TERMINAL_HOOKS: readonly TerminalIntrinsic[] = Object.freeze([
	Object.freeze({
		label: 'Array.prototype[Symbol.iterator]',
		target: Array.prototype,
		key: Symbol.iterator,
		via: 'replacement',
	}),
	Object.freeze({
		label: 'Object.prototype[Symbol.iterator]',
		target: Object.prototype,
		key: Symbol.iterator,
		via: 'pollution',
	}),
	Object.freeze({
		label: 'Object.prototype[Symbol.toPrimitive]',
		target: Object.prototype,
		key: Symbol.toPrimitive,
		via: 'pollution',
	}),
	Object.freeze({
		label: 'Object.prototype[Symbol.toStringTag]',
		target: Object.prototype,
		key: Symbol.toStringTag,
		via: 'pollution',
	}),
	Object.freeze({
		label: 'ContractError[Symbol.hasInstance]',
		target: ContractError,
		key: Symbol.hasInstance,
		via: 'pollution',
	}),
])

/**
 * Installs an accessor for a property a prototype does not own, for one
 * synchronous operation, and removes it afterward.
 *
 * @remarks
 * THE prototype-pollution instrument, and the half of the redirection surface
 * {@link replaceIntrinsic} structurally cannot reach: replacement needs an
 * existing descriptor, while this attack exists precisely because there is
 * none. An unqualified `options.cause` on an internal literal that carries no
 * own `cause` is an ordinary `Get`, so it walks to `Object.prototype` — which
 * every caller can write. Refusing to run when the key is already own keeps the
 * instrument from silently degrading into a replacement that never restores the
 * original.
 *
 * @param prototype - The prototype polluted for the duration of the operation
 * @param key - The absent property name installed as an accessor
 * @param read - The getter installed for the polluted property
 * @param operation - Operation to execute while the pollution is installed
 * @returns The operation's exact result
 * @throws {Error} When the key is already own or the accessor cannot be installed
 *
 * @example
 * ```ts
 * pollutePrototype(Object.prototype, 'cause', throwSentinel(sentinel), () => cloner.clone())
 * ```
 */
export function pollutePrototype<T>(
	prototype: object,
	key: PropertyKey,
	read: () => unknown,
	operation: () => T,
): T {
	if (captured.descriptor(prototype, key) !== undefined) {
		throw new Error(
			`pollutePrototype: ${String(key)} is already own, so pollution would hide a real member`,
		)
	}
	if (!captured.define(prototype, key, { configurable: true, get: read })) {
		throw new Error(`pollutePrototype: the ${String(key)} accessor could not be installed`)
	}
	try {
		return operation()
	} finally {
		captured.remove(prototype, key)
	}
}

/** Runs an operation with writable prototype data, restoring it through the pollution fixture. */
export function pollutePrototypeData<T>(key: string, value: unknown, operation: () => T): T {
	return pollutePrototype(
		Object.prototype,
		key,
		() => value,
		() => {
			captured.define(Object.prototype, key, { configurable: true, writable: true, value })
			return operation()
		},
	)
}

/** Names one descriptor field a caller answers on `Object.prototype`, and the value it answers. */
export interface DescriptorPollution {
	/** Names the field that a descriptor literal omitting it reads through its prototype. */
	readonly key: 'get' | 'set' | 'enumerable' | 'writable'
	/** Holds the value the installed field answers. */
	readonly value: unknown
}

/**
 * Lists the inherited descriptor fields that change what defining a `value` and
 * `configurable` descriptor literal does: an accessor field makes the definition throw, and
 * a flag field changes the defined property.
 */
export const DESCRIPTOR_POLLUTION_ROWS: readonly DescriptorPollution[] = Object.freeze([
	{ key: 'get', value: undefined },
	{ key: 'set', value: undefined },
	{ key: 'enumerable', value: true },
	{ key: 'writable', value: true },
])

/**
 * Arms a prototype pollution from inside a caller-supplied source's own
 * reflective trap, after the operation walking it has already begun.
 *
 * @remarks
 * The control drawn from OUTSIDE {@link TerminalIntrinsic}'s membership rule.
 * Every corpus row arms before the operation is entered and restores after, so
 * a table of rows structurally cannot express this population — and it needs no
 * replaced function at all, only one accessor installed at the moment the
 * engine first observes the source's prototype.
 *
 * @example
 * ```ts
 * const pollution = new ReentrantPollution(Object.prototype, 'cause', throwSentinel(sentinel))
 * const outcome = attempt(() => new JSONCloner(pollution.source).clone())
 * pollution.restore()
 * ```
 */
export class ReentrantPollution {
	/** JSON-readable source whose prototype observation arms the pollution. */
	readonly source: object
	readonly #prototype: object
	readonly #key: PropertyKey
	#armed = false

	/**
	 * Build the source without arming anything.
	 *
	 * @param prototype - The prototype polluted when the source is first observed
	 * @param key - The absent property name installed as an accessor
	 * @param read - The getter installed for the polluted property
	 */
	constructor(prototype: object, key: PropertyKey, read: () => unknown) {
		this.#prototype = prototype
		this.#key = key
		this.source = new Proxy(
			{ bad: read },
			{
				getPrototypeOf: (target) => {
					this.#arm(read)
					return Reflect.getPrototypeOf(target)
				},
			},
		)
	}

	/** Whether the source's prototype was observed, so the pollution armed. */
	get armed(): boolean {
		return this.#armed
	}

	/** Remove the pollution, whether or not it armed. */
	restore(): void {
		Reflect.deleteProperty(this.#prototype, this.#key)
		this.#armed = false
	}

	#arm(read: () => unknown): void {
		this.#armed = Reflect.defineProperty(this.#prototype, this.#key, {
			configurable: true,
			get: read,
		})
	}
}

/**
 * Redirects one {@link TerminalIntrinsic} to a throwing sentinel for the
 * duration of a synchronous operation.
 *
 * @remarks
 * The shared dispatcher a terminal-atomicity corpus drives, so a suite declares
 * its rows as data and never branches on `via` inline. The operation receives
 * whether the redirect actually armed, because a corpus row that silently
 * failed to install reports a clean verdict for an attack that never happened.
 *
 * @param intrinsic - The corpus row to arm
 * @param sentinel - The exact value the redirect throws
 * @param operation - Operation executed with the redirect armed, told whether it armed
 * @returns The operation's exact result
 *
 * @example
 * ```ts
 * redirectIntrinsic(row, sentinel, (armed) => ({ armed, outcome: attempt(() => cloner.clone()) }))
 * ```
 */
export function redirectIntrinsic<T>(
	intrinsic: TerminalIntrinsic,
	sentinel: unknown,
	operation: (armed: boolean) => T,
): T {
	const redirect = throwSentinel(sentinel)
	if (intrinsic.via === 'replacement') {
		return replaceIntrinsic(intrinsic.target, intrinsic.key, redirect, () =>
			operation(captured.descriptor(intrinsic.target, intrinsic.key)?.value === redirect),
		)
	}
	return pollutePrototype(intrinsic.target, intrinsic.key, redirect, () =>
		operation(captured.descriptor(intrinsic.target, intrinsic.key)?.get === redirect),
	)
}

/**
 * Holds the reflective operations every redirection instrument performs, taken
 * while this setup module evaluates.
 *
 * @remarks
 * Probe hygiene, learned the hard way: an instrument that attacks
 * `Object.getOwnPropertyDescriptor` and then arms, observes, or restores itself
 * THROUGH `Object.getOwnPropertyDescriptor` is measuring its own redirect.
 * Worse, a failed restore leaks the replacement into every later row, so one
 * contaminated instrument reports findings for cases it never actually ran.
 * These references are read once, before any row can be armed, so an armed row
 * changes what the package under test dispatches through and nothing about what
 * the instrument does.
 */
export const captured = Object.freeze({
	descriptor: Object.getOwnPropertyDescriptor,
	define: Reflect.defineProperty,
	remove: Reflect.deleteProperty,
	names: Object.getOwnPropertyNames,
	keys: Object.keys,
	frozen: Object.isFrozen,
	freeze: Object.freeze,
	array: Array.isArray,
	set: Reflect.set,
	get: Reflect.get,
	own: Object.hasOwn,
	apply: Reflect.apply,
})

/**
 * Lists the replaceable string-keyed members of the host intrinsics, drawn as
 * one population rather than sampled by kind.
 *
 * @remarks
 * Membership rule: *a string-keyed member of a host intrinsic object or a host
 * prototype that package code can reach by name on a path a public door
 * enters.* This is the population the earlier corpora could not express —
 * {@link TERMINAL_CONSTRUCTORS} draws only `new`-called globals and
 * {@link TERMINAL_HOOKS} only well-known symbols, so a replaced
 * `Array.prototype.filter` or `Object.freeze` was invisible to both and the
 * permanent sweep reported green against every one of them.
 *
 * Controls drawn from OUTSIDE this rule: {@link OWNED_MEMBERS}, whose members
 * belong to values this package exports rather than to a host intrinsic, and
 * {@link TERMINAL_LIES}, which is enumerated by EFFECT rather than by
 * installation site and therefore holds rows this table structurally cannot
 * carry.
 */
export const TERMINAL_MEMBERS: readonly TerminalIntrinsic[] = Object.freeze(
	[
		{
			target: Object,
			holder: 'Object',
			members: ['freeze', 'isFrozen', 'keys', 'values', 'hasOwn', 'create', 'is'],
		},
		{
			target: Object,
			holder: 'Object',
			members: ['defineProperty', 'getOwnPropertyDescriptor', 'getOwnPropertySymbols'],
		},
		{
			target: Object,
			holder: 'Object',
			members: ['getPrototypeOf', 'entries', 'assign', 'fromEntries'],
		},
		{
			target: Reflect,
			holder: 'Reflect',
			members: ['get', 'set', 'has', 'ownKeys', 'apply', 'construct', 'defineProperty'],
		},
		{
			target: Reflect,
			holder: 'Reflect',
			members: ['getOwnPropertyDescriptor', 'getPrototypeOf', 'deleteProperty'],
		},
		{
			target: Number,
			holder: 'Number',
			members: ['isFinite', 'isInteger', 'isSafeInteger', 'isNaN', 'parseFloat'],
		},
		{ target: Array, holder: 'Array', members: ['isArray', 'from', 'of'] },
		{ target: JSON, holder: 'JSON', members: ['stringify', 'parse'] },
		{
			target: Math,
			holder: 'Math',
			members: ['floor', 'ceil', 'max', 'min', 'imul', 'abs', 'round', 'trunc'],
		},
		{
			target: Array.prototype,
			holder: 'Array.prototype',
			members: ['filter', 'every', 'some', 'includes', 'map', 'slice', 'sort', 'join', 'concat'],
		},
		{
			target: Array.prototype,
			holder: 'Array.prototype',
			members: ['push', 'pop', 'shift', 'indexOf', 'find', 'findIndex', 'reduce', 'reverse'],
		},
		{
			target: Array.prototype,
			holder: 'Array.prototype',
			members: ['keys', 'values', 'entries', 'at', 'toString'],
		},
		{
			target: String.prototype,
			holder: 'String.prototype',
			members: ['slice', 'replaceAll', 'replace', 'trim', 'split', 'includes', 'startsWith'],
		},
		{
			target: String.prototype,
			holder: 'String.prototype',
			members: ['endsWith', 'padStart', 'repeat', 'charCodeAt', 'codePointAt', 'localeCompare'],
		},
		{
			target: String.prototype,
			holder: 'String.prototype',
			members: ['normalize', 'toLowerCase', 'toUpperCase', 'at'],
		},
		{ target: RegExp.prototype, holder: 'RegExp.prototype', members: ['test', 'exec', 'toString'] },
		{
			target: Map.prototype,
			holder: 'Map.prototype',
			members: ['get', 'set', 'has', 'delete', 'keys', 'values', 'entries', 'forEach'],
		},
		{
			target: Set.prototype,
			holder: 'Set.prototype',
			members: ['add', 'has', 'delete', 'values', 'entries', 'forEach'],
		},
		{ target: Date.prototype, holder: 'Date.prototype', members: ['getTime', 'valueOf'] },
		{ target: WeakSet.prototype, holder: 'WeakSet.prototype', members: ['add', 'has', 'delete'] },
		{
			target: WeakMap.prototype,
			holder: 'WeakMap.prototype',
			members: ['get', 'set', 'has', 'delete'],
		},
		{
			target: Number.prototype,
			holder: 'Number.prototype',
			members: ['toString', 'valueOf', 'toFixed'],
		},
		{
			target: Object.prototype,
			holder: 'Object.prototype',
			members: ['toString', 'valueOf', 'hasOwnProperty'],
		},
		{
			target: globalThis,
			holder: 'globalThis',
			members: ['String', 'Number', 'Boolean', 'RegExp', 'Array', 'Error', 'Date'],
		},
		// Drawn by re-reading the rule rather than the table: a STATIC of a host
		// intrinsic satisfies it exactly as a prototype member does, and `Date.now`
		// — the read a generator's default seed was taken from — sat outside every
		// group because the `globalThis` row carries the CONSTRUCTOR only.
		{ target: Date, holder: 'Date', members: ['now', 'parse', 'UTC'] },
		{ target: Number, holder: 'Number', members: ['parseInt'] },
		{ target: Object, holder: 'Object', members: ['setPrototypeOf', 'getOwnPropertyNames'] },
		{ target: Reflect, holder: 'Reflect', members: ['setPrototypeOf'] },
		{ target: Symbol, holder: 'Symbol', members: ['for'] },
	].flatMap((group) =>
		group.members.map((member) => {
			const row: TerminalIntrinsic = {
				label: `${group.holder}.${member}`,
				target: group.target,
				key: member,
				via: 'replacement',
			}
			return Object.freeze(row)
		}),
	),
)

/**
 * The retired class-static recognition corpus.
 *
 * @remarks
 * Recognition reads no `ContractError` static after the answering member was
 * removed, so reflection produced an empty risk population. Its caller-writable
 * dependencies are captured host members named by {@link TERMINAL_MEMBERS};
 * dedicated recognition proofs replace the live globals and assert the
 * captured answers instead of treating an empty class-member sweep as evidence.
 */
// No declaration follows because the empty corpus is retired rather than
// preserved as an instrument that can pass without exercising recognition.

/**
 * Collects the caller-writable members on the PROTOTYPES of the classes this
 * package exports, derived by reflection rather than listed.
 *
 * @remarks
 * Membership rule: *a writable own member of the `prototype` of any value the
 * core barrel exports as a constructor.* A class-object static corpus cannot
 * express this population, which is exactly how a previous round moved every
 * membership read off `Set.prototype.has` and onto the `has` method of a class
 * the barrel exports, so `Vocabulary.prototype.has = () => true` reproduced the
 * defect verbatim at nineteen door groups while every corpus stayed green. A
 * public class method is dispatched through a prototype every consumer can
 * reach, so relocating an answer onto one moves the defect rather than closing
 * it, and this corpus is the standing proof that no answer lives there.
 *
 * It is deliberately NOT part of the throwing sweep: replacing
 * `JSONCloner.prototype.clone` and then calling `clone` is a caller replacing
 * the very door they invoke, which is their own arrangement rather than a
 * package defect. Its subject is the doors that must not consult these members
 * at all.
 *
 * WHAT IT ACTUALLY HOLDS, stated because a round asserted the opposite: this
 * corpus is NOT empty. It holds one row per exported plain FUNCTION — the
 * writable `constructor` on that function's `.prototype` object — and zero rows
 * for the exported CLASSES, whose prototypes are pinned during definition. The
 * claim "the population is empty, because each of those classes pins its
 * prototype" was false about the population and true only about the classes; the
 * rule draws from every exported callable, and an ordinary function's
 * `.prototype.constructor` is writable and always will be. The sweep's value is
 * unchanged and is what it always was — no door may consult any of these members
 * — but the corpus it sweeps is not empty, and `documents its own composition`
 * in the integration suite pins its composition against the barrel: one row
 * per exported plain function, derived from the exports rather than remembered
 * as a number, because a remembered count drifted for a round after further
 * functions were exported and no assertion failed.
 *
 * Control drawn from OUTSIDE this rule: {@link TERMINAL_MEMBERS}, whose holders
 * are host prototypes this package never declared, and — for the sweep itself —
 * a class declared inside the test whose method a door genuinely does consult,
 * which the sweep must NAME. An empty corpus verdict is only evidence once the
 * sweep has reported a failing one.
 */
export const OWNED_MEMBERS: readonly TerminalIntrinsic[] = Object.freeze(
	captured.names(core).flatMap((name) => {
		const exported: unknown = captured.get(core, name)
		if (typeof exported !== 'function') return []
		const prototype: unknown = captured.get(exported, 'prototype')
		if (typeof prototype !== 'object' || prototype === null) return []
		return captured.names(prototype).flatMap((member) => {
			const descriptor = captured.descriptor(prototype, member)
			if (descriptor === undefined || descriptor.writable !== true) return []
			const row: TerminalIntrinsic = {
				label: `${name}.prototype.${member}`,
				target: prototype,
				key: member,
				via: 'replacement',
			}
			return [Object.freeze(row)]
		})
	}),
)

/**
 * Replaces the getter of an EXISTING accessor member for one synchronous
 * operation and restores its exact descriptor afterward.
 *
 * @remarks
 * The third redirection shape. {@link replaceIntrinsic} needs a DATA descriptor
 * — spreading an accessor descriptor and adding `value` produces a descriptor
 * the host rejects — and {@link pollutePrototype} refuses a key the target
 * already owns. `RegExp.prototype.source` and `RegExp.prototype.flags` are
 * accessors the package reads on a caller's pattern, so neither existing
 * instrument could arm against them and the whole pattern family went
 * unmeasured.
 *
 * @param target - The accessor holder whose getter is replaced
 * @param key - The accessor member replaced for the duration of the operation
 * @param read - The getter installed in place of the genuine one
 * @param operation - Operation to execute while the replacement is installed
 * @returns The operation's exact result
 * @throws {Error} When the member is absent, is not an accessor, or cannot be replaced
 *
 * @example
 * ```ts
 * replaceAccessor(RegExp.prototype, 'source', () => '.*', () => matchOf(/^a+$/)('ZZZ'))
 * ```
 */
export function replaceAccessor<T>(
	target: object,
	key: PropertyKey,
	read: () => unknown,
	operation: () => T,
): T {
	const descriptor = captured.descriptor(target, key)
	if (descriptor === undefined || descriptor.get === undefined) {
		throw new Error(`replaceAccessor: the ${String(key)} accessor is absent`)
	}
	if (!captured.define(target, key, { ...descriptor, get: read })) {
		throw new Error(`replaceAccessor: the ${String(key)} replacement could not be installed`)
	}
	try {
		return operation()
	} finally {
		captured.define(target, key, descriptor)
	}
}

/** Represents a lying membership answer that refuses after a fixed amount of work. */
export interface WorkBoundInterface {
	/** The lying answer, which throws the overflow value once the bound is passed. */
	readonly deny: () => boolean
	/** How many times the lying answer has been asked. */
	readonly count: () => number
}

/**
 * Builds a work-bounded lying membership answer.
 *
 * @remarks
 * The corpus shape no existing instrument can express. Every redirection
 * instrument here presupposes that the door RETURNS — `redirectIntrinsic` and
 * `lieIntrinsic` hand back the operation's result, `fingerprintOwnership`
 * fingerprints a returned value, `contain` classifies a thrown one — so a
 * redirect whose damage is that the door never returns at all is invisible to
 * all of them, and a suite that arms one hangs. This makes
 * non-termination a reportable verdict: the substitute answers the lie until
 * the bound is passed and then throws a value the test can compare by identity,
 * so a door that lost its termination guarantee names itself in bounded time.
 *
 * @param limit - How many lying answers to give before refusing
 * @param overflow - The exact value thrown once the bound is passed
 * @returns The bounded lying answer and its read tally
 *
 * @example
 * ```ts
 * const bound = createWorkBound(5000, OVERFLOW)
 * replaceIntrinsic(WeakSet.prototype, 'has', bound.deny, () => cloneJSONValue(cyclic))
 * ```
 */
export function createWorkBound(limit: number, overflow: unknown): WorkBoundInterface {
	const asked = new ObservationCounter()
	return Object.freeze({
		deny: (): boolean => {
			asked.increment()
			if (asked.value > limit) throw overflow
			return false
		},
		count: (): number => asked.value,
	})
}

/**
 * Represents one redirect that answers plausibly instead of throwing.
 *
 * @remarks
 * The fourth hostile shape, and the one enumerated by EFFECT rather than by
 * installation site. Every throwing row is decided by `thrown === sentinel`, so
 * a redirect that never throws is invisible to that criterion no matter how
 * many installation sites the table holds — `Object.freeze = (value) => value`
 * makes every cloner SUCCEED and publish a mutable graph, and the caller cannot
 * tell. `verify` is therefore the row's own fidelity question, asked of the
 * value the door actually published.
 */
export interface TerminalLie {
	readonly label: string
	readonly target: object
	readonly key: PropertyKey
	/** The plausible wrong answer installed in place of the honest member. */
	readonly substitute: unknown
	/** The control proving the substitute is live, run while the row is armed. */
	readonly control: () => boolean
}

/**
 * Redirects that lie: each answers a plausible wrong result rather than
 * throwing.
 *
 * @remarks
 * Membership rule, stated by SITE so a reviewer can say a member is MISSING from
 * it: *a member of a host intrinsic that this package either CAPTURES in
 * `INTRINSICS` or deliberately refuses to dispatch through, armed with a
 * substitute that returns a well-formed wrong answer instead of throwing.* The
 * earlier wording named only the substitute — "a redirect whose substitute
 * returns a well-formed wrong answer" — which describes every row this table
 * holds and excludes nothing, so its completeness was unfalsifiable by
 * construction. Each substitute is built from {@link captured} references, so the
 * lie is exactly the one named and not an accidental second failure.
 *
 * The limit, stated as a limit: this is a SAMPLE of that population, not an
 * enumeration of it. {@link TERMINAL_MEMBERS} draws 128 sites and this corpus
 * lies at 32; every other site is exercised only by the throwing sweep, whose
 * success criterion (`thrown === sentinel`) structurally cannot decide a
 * substitute that never throws. A green run here is evidence about the rows it
 * holds and about nothing else, and completeness is not claimed.
 *
 * Control drawn from OUTSIDE this rule: the throwing rows of
 * {@link TERMINAL_MEMBERS}, which this corpus's success criterion could never
 * decide, plus the honest baseline every fidelity sweep runs unarmed.
 */
export const TERMINAL_LIES: readonly TerminalLie[] = Object.freeze([
	Object.freeze({
		label: 'Object.freeze returns its argument unfrozen',
		target: Object,
		key: 'freeze',
		substitute: (value: unknown): unknown => value,
		control: (): boolean => !captured.frozen(Object.freeze({ probe: 1 })),
	}),
	Object.freeze({
		label: 'Object.isFrozen answers true for everything',
		target: Object,
		key: 'isFrozen',
		substitute: (): boolean => true,
		control: (): boolean => Object.isFrozen({ probe: 1 }),
	}),
	Object.freeze({
		label: 'Object.keys injects a ghost key',
		target: Object,
		key: 'keys',
		substitute: (value: object): readonly string[] => [...captured.keys(value), 'ghost'],
		control: (): boolean => Object.keys({ probe: 1 }).length === 2,
	}),
	Object.freeze({
		label: 'Object.hasOwn answers true for everything',
		target: Object,
		key: 'hasOwn',
		substitute: (): boolean => true,
		control: (): boolean => Object.hasOwn({}, 'absent'),
	}),
	Object.freeze({
		label: 'Array.isArray answers false for everything',
		target: Array,
		key: 'isArray',
		substitute: (): boolean => false,
		control: (): boolean => !Array.isArray([]),
	}),
	Object.freeze({
		label: 'Reflect.ownKeys injects a ghost key',
		target: Reflect,
		key: 'ownKeys',
		substitute: (value: object): readonly PropertyKey[] => [...captured.names(value), 'ghost'],
		control: (): boolean => Reflect.ownKeys({ probe: 1 }).length === 2,
	}),
	Object.freeze({
		label: 'Array.prototype[Symbol.iterator] injects a leading value',
		target: Array.prototype,
		key: Symbol.iterator,
		substitute: function* injectLeading(this: readonly unknown[]): Generator<unknown> {
			yield 'INJECTED'
			for (const index of iterateIndices(() => this.length)) yield this[index]
		},
		control: (): boolean => [...['real']][0] === 'INJECTED',
	}),
	Object.freeze({
		label: 'Array.prototype.every answers true for everything',
		target: Array.prototype,
		key: 'every',
		substitute: (): boolean => true,
		control: (): boolean => [1].every(() => false),
	}),
	Object.freeze({
		label: 'Number.isSafeInteger answers true for everything',
		target: Number,
		key: 'isSafeInteger',
		substitute: (): boolean => true,
		control: (): boolean => Number.isSafeInteger(Number.NaN),
	}),
	Object.freeze({
		label: 'WeakSet.prototype.has answers false for everything',
		target: WeakSet.prototype,
		key: 'has',
		substitute: (): boolean => false,
		control: (): boolean => {
			const seen = new WeakSet<object>()
			const member = {}
			seen.add(member)
			return !seen.has(member)
		},
	}),
	// Below: the rows the rule admits that the table did not draw. The first ten
	// rows were remembered, and nine of them targeted operations the package
	// CAPTURES — a corpus certifying the uncaptured surface, sampled almost
	// entirely from the captured one. Redrawing from the rule means asking which
	// substitutes return a well-formed wrong answer on a path a door publishes,
	// and that admits both halves of the working-collection population, every
	// array operation on a publication walk, and an iterator that SUBSTITUTES
	// rather than prepends.
	Object.freeze({
		label: 'Set.prototype.has answers true for everything',
		target: Set.prototype,
		key: 'has',
		substitute: (): boolean => true,
		control: (): boolean => new Set(['member']).has('absent'),
	}),
	Object.freeze({
		label: 'Set.prototype.has answers false for everything',
		target: Set.prototype,
		key: 'has',
		substitute: (): boolean => false,
		control: (): boolean => !new Set(['member']).has('member'),
	}),
	Object.freeze({
		label: 'Set.prototype.add drops every member',
		target: Set.prototype,
		key: 'add',
		substitute: function keepEmpty(this: Set<unknown>): Set<unknown> {
			return this
		},
		control: (): boolean => {
			const collected = new Set<string>()
			collected.add('member')
			return !collected.has('member')
		},
	}),
	Object.freeze({
		label: 'Map.prototype.get answers a decoy',
		target: Map.prototype,
		key: 'get',
		substitute: (): unknown => ({ type: 'DECOY' }),
		control: (): boolean => {
			const table = new Map<string, string>()
			return table.get('absent') !== undefined
		},
	}),
	Object.freeze({
		label: 'Array.prototype.map answers an injected list',
		target: Array.prototype,
		key: 'map',
		substitute: (): readonly string[] => ['INJECTED'],
		// Drawn over a string receiver on purpose. The earlier probe mapped
		// `[1, 2]` and compared the result against `'INJECTED'`, so its two operand
		// types had no overlap: the comparison the instrument's whole verdict rests
		// on was one the checker had already decided, and a control whose failing
		// verdict is decided before it runs measures nothing about the row. Both
		// facts the lie produces are asked here — the arity collapse and the
		// injected element — because an honest `map` answers `['a', 'b']` and
		// fails both.
		control: (): boolean => {
			const mapped = ['a', 'b'].map((entry) => entry)
			return mapped.length === 1 && mapped[0] === 'INJECTED'
		},
	}),
	Object.freeze({
		label: 'Array.prototype.sort empties its receiver',
		target: Array.prototype,
		key: 'sort',
		substitute: function emptyReceiver(this: unknown[]): unknown[] {
			this.length = 0
			return this
		},
		control: (): boolean => ['b', 'a'].sort().length === 0,
	}),
	Object.freeze({
		label: 'Array.prototype.slice answers an empty list',
		target: Array.prototype,
		key: 'slice',
		substitute: (): readonly unknown[] => [],
		control: (): boolean => [1, 2].slice(0, 1).length === 0,
	}),
	Object.freeze({
		label: 'Array.prototype.filter answers an empty list',
		target: Array.prototype,
		key: 'filter',
		substitute: (): readonly unknown[] => [],
		control: (): boolean => [1].filter(() => true).length === 0,
	}),
	Object.freeze({
		label: 'Array.prototype.some answers false for everything',
		target: Array.prototype,
		key: 'some',
		substitute: (): boolean => false,
		control: (): boolean => ![1].some(() => true),
	}),
	Object.freeze({
		label: 'Array.prototype.join answers injected text',
		target: Array.prototype,
		key: 'join',
		substitute: (): string => 'INJECTED',
		control: (): boolean => ['a', 'b'].join(',') === 'INJECTED',
	}),
	Object.freeze({
		label: 'Array.prototype.push drops every element',
		target: Array.prototype,
		key: 'push',
		substitute: function dropElement(this: readonly unknown[]): number {
			return this.length
		},
		control: (): boolean => {
			const collected: string[] = []
			collected.push('member')
			return collected.length === 0
		},
	}),
	Object.freeze({
		label: 'Array.prototype[Symbol.iterator] SUBSTITUTES the first entry of a pair',
		target: Array.prototype,
		key: Symbol.iterator,
		// The refinement the prepending row cannot express: same arity, same
		// positions, one substituted value. Every downstream structural check
		// still passes, so it reaches publication — this is the shape that renamed
		// a property inside a frozen snapshot published as exact.
		substitute: function* substituteFirst(this: readonly unknown[]): Generator<unknown> {
			if (this.length === 2 && typeof this[0] === 'string') {
				yield 'ghost'
				yield this[1]
				return
			}
			for (const index of iterateIndices(() => this.length)) yield this[index]
		},
		control: (): boolean => {
			const [first] = ['name', 'value']
			return first === 'ghost'
		},
	}),
	Object.freeze({
		label: 'Date.now answers a fixed instant',
		target: Date,
		key: 'now',
		substitute: (): number => 0,
		control: (): boolean => Date.now() === 0,
	}),
	Object.freeze({
		label: 'Set.prototype.delete answers true for everything',
		target: Set.prototype,
		key: 'delete',
		substitute: (): boolean => true,
		control: (): boolean => new Set<string>().delete('absent'),
	}),
	Object.freeze({
		label: 'Map.prototype.set drops every entry',
		target: Map.prototype,
		key: 'set',
		substitute: function keepEmpty(this: Map<unknown, unknown>): Map<unknown, unknown> {
			return this
		},
		control: (): boolean => {
			const table = new Map<string, string>()
			table.set('key', 'value')
			return table.get('key') === undefined
		},
	}),
	// The rows the newly captured operations admit. Each is a member the package
	// now dispatches from the table, so a corpus that did not carry it could not
	// tell a capture from a call site that still reads the live member.
	Object.freeze({
		label: 'Set.prototype.forEach visits nothing',
		target: Set.prototype,
		key: 'forEach',
		substitute: (): void => undefined,
		control: (): boolean => {
			const visits = new ObservationCounter()
			new Set(['member']).forEach(() => {
				visits.increment()
			})
			return visits.value === 0
		},
	}),
	Object.freeze({
		label: 'Map.prototype.forEach visits nothing',
		target: Map.prototype,
		key: 'forEach',
		substitute: (): void => undefined,
		control: (): boolean => {
			const visits = new ObservationCounter()
			new Map([['key', 'value']]).forEach(() => {
				visits.increment()
			})
			return visits.value === 0
		},
	}),
	Object.freeze({
		label: 'Map.prototype.has answers true for everything',
		target: Map.prototype,
		key: 'has',
		substitute: (): boolean => true,
		control: (): boolean => new Map<string, string>().has('absent'),
	}),
	Object.freeze({
		label: 'WeakSet.prototype.add drops every member',
		target: WeakSet.prototype,
		key: 'add',
		substitute: function keepEmpty(this: WeakSet<object>): WeakSet<object> {
			return this
		},
		control: (): boolean => {
			const seen = new WeakSet<object>()
			const member = {}
			seen.add(member)
			return !seen.has(member)
		},
	}),
	Object.freeze({
		label: 'RegExp.prototype.exec answers a decoy match',
		target: RegExp.prototype,
		key: 'exec',
		substitute: (): unknown => ['DECOY'],
		control: (): boolean => /^a+$/.exec('ZZZ')?.[0] === 'DECOY',
	}),
	Object.freeze({
		label: 'Date.prototype.getTime answers a fixed instant',
		target: Date.prototype,
		key: 'getTime',
		substitute: (): number => 0,
		control: (): boolean => new Date('2024-01-15').getTime() === 0,
	}),
	Object.freeze({
		label: 'Object.values injects a ghost value',
		target: Object,
		key: 'values',
		substitute: (value: object): readonly unknown[] => [...captured.keys(value), 'ghost'],
		control: (): boolean => Object.values({ probe: 1 }).length === 2,
	}),
])

/**
 * Installs one {@link TerminalLie} for the duration of a synchronous operation
 * and restores the exact own descriptor afterward.
 *
 * @remarks
 * Arming, observation, and restoration all run through {@link captured}, so a
 * row that lies about reflection cannot corrupt the instrument that installed
 * it. The operation is told whether the row actually armed, because a silently
 * failed installation reports a clean fidelity verdict for an attack that never
 * happened.
 *
 * @param lie - The lying row to arm
 * @param operation - Operation executed with the lie armed, told whether it armed
 * @returns The operation's exact result
 * @throws {Error} When the member descriptor is absent
 *
 * @example
 * ```ts
 * lieIntrinsic(row, (armed) => (armed ? attempt(() => cloneShape(shape)) : undefined))
 * ```
 */
export function lieIntrinsic<T>(lie: TerminalLie, operation: (armed: boolean) => T): T {
	const descriptor = captured.descriptor(lie.target, lie.key)
	if (descriptor === undefined) {
		throw new Error(`lieIntrinsic: the ${String(lie.key)} descriptor is absent`)
	}
	const installed = captured.define(lie.target, lie.key, { ...descriptor, value: lie.substitute })
	try {
		return operation(installed && lie.control())
	} finally {
		captured.define(lie.target, lie.key, descriptor)
	}
}

/**
 * Names every row whose control answers `true` while that row is NOT armed.
 *
 * @remarks
 * Membership rule, stated because this instrument shipped without one while
 * every sibling in this file carries one: *a {@link TerminalLie} row whose
 * `control()` answers truthy while the honest member is installed.* The
 * canonical member of that population is a control spelled `() => true`.
 *
 * The other half of {@link lieIntrinsic}'s question, and the half no sweep
 * asked. Every existing check runs a control while its row IS armed and requires
 * `true`, which `() => true` satisfies forever — so an armed sweep certifies a
 * row that observes nothing, and a corpus can go inert one row at a time while
 * every verdict stays green. This runs each control against the HONEST member,
 * where the only sound answer is `false`, and collects the rows that answer
 * otherwise.
 *
 * What the pair of sweeps establishes and what it does not, stated rather than
 * implied: together they establish that a control DISCRIMINATES armed from
 * unarmed. They do not establish that it observes the substitute's BEHAVIOUR —
 * a control that merely detects that some function was installed is false
 * unarmed and true armed, so it clears both while proving nothing about the
 * package. That residual is exactly the population
 * {@link findInstallationControls} draws, and it is the control this instrument
 * needs from outside its own rule: a row this sweep can never name, which the
 * other one must.
 *
 * @param lies - The rows whose controls to exercise unarmed
 * @returns The labels of rows whose control cannot report its failing verdict
 *
 * @example
 * ```ts
 * expect(findVacuousControls(TERMINAL_LIES)).toEqual([])
 * ```
 */
export function findVacuousControls(lies: readonly TerminalLie[]): readonly string[] {
	const vacuous: string[] = []
	for (const row of iterateIndices(() => lies.length)) {
		const lie = lies[row]
		if (lie === undefined) continue
		if (lie.control()) vacuous[vacuous.length] = lie.label
	}
	return vacuous
}

/**
 * Names every row whose control reports a lie while the member behaves honestly.
 *
 * @remarks
 * Membership rule: *a {@link TerminalLie} row whose `control()` answers truthy
 * while a function that FORWARDS to the honest member is installed in its
 * place.* Identity changed, behaviour did not — so a control that observes what
 * the member DOES answers `false`, and a control that merely observes that
 * something was installed answers `true` and is named.
 *
 * This is the gap {@link findVacuousControls} structurally cannot reach. That
 * sweep's rule ranges over controls that cannot report a failing verdict; a
 * control reading `captured.descriptor(Object, 'freeze')?.value !== honest` is
 * false unarmed and true armed, so it sits outside that population entirely
 * while observing nothing about the substitute's semantics — and a row whose
 * substitute is semantically inert then passes every sweep in the file. Drawing
 * the boundary requires an observation neither sweep could make from the row
 * alone: install a member that is behaviourally identical and see whether the
 * control notices.
 *
 * Its own control comes from outside its rule too: every shipped row, whose
 * control exercises the member and must therefore stay silent here, and the
 * deliberately blind row the suite adds, which must be named.
 *
 * @param lies - The rows whose controls to exercise against a forwarding member
 * @returns The labels of rows whose control observes installation, not behaviour
 *
 * @example
 * ```ts
 * expect(findInstallationControls(TERMINAL_LIES)).toEqual([])
 * ```
 */
export function findInstallationControls(lies: readonly TerminalLie[]): readonly string[] {
	const blind: string[] = []
	for (const row of iterateIndices(() => lies.length)) {
		const lie = lies[row]
		if (lie === undefined) continue
		const descriptor = captured.descriptor(lie.target, lie.key)
		const honest: unknown = descriptor?.value
		if (descriptor === undefined || typeof honest !== 'function') {
			blind[blind.length] = lie.label
			continue
		}
		captured.define(lie.target, lie.key, {
			...descriptor,
			value: function (this: unknown, ...args: readonly unknown[]): unknown {
				return captured.apply(honest, this, args)
			},
		})
		try {
			if (lie.control()) blind[blind.length] = lie.label
		} finally {
			captured.define(lie.target, lie.key, descriptor)
		}
	}
	return blind
}

/**
 * Fingerprints a published value's ownership facts through captured reflection.
 *
 * @remarks
 * The fidelity question a throwing corpus never asks: not "did anything
 * escape" but "is the value the door published still the value its contract
 * promises". Frozenness, the own-key population, and the same facts for every
 * reachable child are read through {@link captured} references, so a lying
 * `Object.keys` or `Object.isFrozen` changes what the PACKAGE saw and nothing
 * about what this fingerprint reports.
 *
 * @param value - The published value to fingerprint
 * @param ancestors - Objects on the active path, so a shared or cyclic edge
 *                    closes instead of recurring
 * @returns A stable text fingerprint of frozenness and own-key population
 *
 * @example
 * ```ts
 * expect(fingerprintOwnership(cloneShape(shape))).toBe(honest)
 * ```
 */
export function fingerprintOwnership(value: unknown, ancestors: readonly object[] = []): string {
	if (value === null || (typeof value !== 'object' && typeof value !== 'function')) {
		return typeof value === 'string' ? `"${value}"` : String(value)
	}
	for (const index of iterateIndices(() => ancestors.length)) {
		if (ancestors[index] === value) return '<edge>'
	}
	const path = [...ancestors, value]
	const names = captured.names(value)
	const parts: string[] = []
	for (const index of iterateIndices(() => names.length)) {
		const name = names[index]
		if (name === undefined || name === 'length') continue
		const descriptor = captured.descriptor(value, name)
		if (descriptor === undefined || !captured.own(descriptor, 'value')) continue
		parts[parts.length] = `${name}=${fingerprintOwnership(descriptor.value, path)}`
	}
	parts.sort()
	return `{${captured.frozen(value) ? 'frozen' : 'MUTABLE'} ${parts.join(',')}}`
}

/**
 * Represents one public entry of the core barrel, paired with what its contract
 * permits it to publish when its path fails.
 *
 * @remarks
 * A sweep is only as wide as its door population, and a door population sampled
 * from the doors a defect already arrived through re-verifies the fix where it
 * was found. `refusal` is the axis that decides a row's verdict, so a total
 * reader and a refusing builder are judged by their own contracts rather than
 * by one blended rule.
 */
export interface PublicDoor {
	readonly label: string
	readonly open: () => unknown
	/** What the door's own contract permits it to publish on failure. */
	readonly refusal: 'coded' | 'total' | 'raw'
}

/**
 * Builds the public-door registry every redirection sweep drives.
 *
 * @remarks
 * Enumerated from `src/core/index.ts` rather than sampled, and built fresh per
 * call so no door observes a value another sweep already published. Every
 * argument is constructed here, before any redirect can be armed, so a row
 * measures the door and never the fixture that fed it.
 *
 * @returns Every public door, with the refusal contract its verdict is judged by
 *
 * @example
 * ```ts
 * for (const door of publicDoors()) attempt(door.open)
 * ```
 */
export function publicDoors(): readonly PublicDoor[] {
	const shape = objectShape({
		name: stringShape({ min: 1 }),
		age: optionalShape(integerShape({ min: 0 })),
		tags: arrayShape(stringShape()),
	})
	const schema = compileSchema(shape)
	const record = { name: 'Ada', age: 36, tags: ['x'] }
	const contract = createContract(shape)
	// Fixture values a door merely consumes are built HERE, before any redirect
	// can arm: a `new Date()` or `new WeakSet()` inside a door thunk is the
	// INSTRUMENT dispatching through the member under attack, and it reports the
	// probe's own construction as the package's escape.
	const instant = new Date()
	const auditFaultFixture: AuditFault = Object.freeze({
		reason: 'missing',
		path: ['age'],
		expected: 'number',
	})
	const optionFields = Object.freeze({ size: core.requiredOption(core.isFiniteNumber) })
	const optionSource = Object.freeze({ size: 8 })
	const optionFault: core.OptionFault = Object.freeze({
		reason: 'missing',
		path: ['size'],
		key: 'size',
	})
	const objectGuardMap = Object.freeze({ name: isString })
	const containerMap = new Map([['a', 1]])
	const containerSet = new Set(['a'])
	const weakMapFixture = new WeakMap<object, number>()
	const weakSetFixture = new WeakSet<object>()
	const arrayBufferFixture = new ArrayBuffer(4)
	const enumValuesFixture = Object.freeze(['a', 'b'] as const)
	const fieldRecord = Object.freeze({
		count: 1,
		ok: true,
		none: null,
		nested: Object.freeze({ ok: true }),
		choice: 'a',
		data: record,
	})
	const coded: ReadonlyArray<readonly [string, () => unknown]> = Object.freeze([
		['new ShapeCloner', () => new ShapeCloner(shape)],
		['ShapeCloner.clone', () => new ShapeCloner(shape).clone()],
		['new SchemaCloner', () => new SchemaCloner(schema)],
		['SchemaCloner.clone', () => new SchemaCloner(schema).clone()],
		['new JSONCloner', () => new JSONCloner(record)],
		['JSONCloner.clone', () => new JSONCloner(record).clone()],
		['new ShapeValidator', () => new ShapeValidator(shape)],
		['ShapeValidator.validate', () => new ShapeValidator(shape).validate()],
		['cloneShape', () => cloneShape(shape)],
		['ownShape', () => ownShape(shape)],
		['cloneSchema', () => cloneSchema(schema)],
		['cloneJSONValue', () => cloneJSONValue(record)],
		['cloneJSONRecord', () => cloneJSONRecord(record)],
		['validateShape', () => validateShape(shape)],
		['compileSchema', () => compileSchema(shape)],
		['compileGuard', () => compileGuard(shape)(record)],
		['compileParser', () => compileParser(shape)(record)],
		// Driven with AND without an explicit random source. A row that supplies
		// one can never evaluate the door's own default, and the default is where
		// the fifth shape lived: a parameter initializer runs before the body, so
		// no at-the-door boundary reaches it and no registry thunk that hands in a
		// source can see it.
		['compileGenerator', () => compileGenerator(shape, seededRandom(7))],
		['compileGenerator/default', () => compileGenerator(stringShape())],
		['compileReporter', () => compileReporter(shape, { name: 1 })],
		['compileAuditor', () => compileAuditor(shape, { name: 1 })],
		['createContract', () => createContract(shape)],
		// The lazy engine's own doors, beside the eager functions that request its
		// roots. Enumerated separately because a getter that refuses is a different
		// door from a function that refuses: the class publishes its own terminal
		// error, and a sweep that only drove `compileGuard` would never see it.
		['new ContractCompiler', () => new ContractCompiler(shape)],
		['ContractCompiler.schema', () => new ContractCompiler(shape).schema],
		['ContractCompiler.guard', () => new ContractCompiler(shape).guard(record)],
		['ContractCompiler.parser', () => new ContractCompiler(shape).parser(record)],
		['ContractCompiler.auditor', () => new ContractCompiler(shape).auditor({ name: 1 })],
		['ContractCompiler.reporter', () => new ContractCompiler(shape).reporter({ name: 1 })],
		['ContractCompiler.generator', () => new ContractCompiler(shape).generator(seededRandom(7))],
		['ContractCompiler.owner', () => new ContractCompiler(shape).owner(record)],
		['ContractCompiler.contract', () => new ContractCompiler(shape).contract],
		['contract.parse', () => contract.parse(record)],
		['contract.explain', () => contract.explain({ name: 1 })],
		['contract.audit', () => contract.audit({ name: 1 })],
		['contract.generate', () => contract.generate(seededRandom(7))],
		['stringShape', () => stringShape({ min: 1 })],
		['stringShape/pattern', () => stringShape({ pattern: /ab/ }).pattern],
		['numberShape', () => numberShape({ min: 0 })],
		['integerShape', () => integerShape({ min: 0 })],
		['dateShape', () => dateShape({ min: 10 })],
		['booleanShape', () => booleanShape()],
		['nullShape', () => nullShape()],
		['jsonShape', () => jsonShape()],
		['literalShape', () => literalShape(['a', 'b'])],
		['objectShape', () => objectShape({ name: stringShape() })],
		['recordShape', () => recordShape(stringShape())],
		['arrayShape', () => arrayShape(stringShape())],
		['unionShape', () => unionShape(stringShape(), integerShape())],
		['oneOfShape', () => oneOfShape(stringShape(), nullShape())],
		['optionalShape', () => optionalShape(stringShape())],
		['nullableShape', () => nullableShape(stringShape())],
		['rawShape', () => rawShape({ type: 'string' })],
		['schemaToShape', () => schemaToShape(schema)],
		['valueToSchema', () => valueToSchema(record)],
		['samplesToSchema', () => samplesToSchema([record, record])],
		['canonicalStringify', () => canonicalStringify(record)],
		// Documented `@throws {ContractError} When the JSON tree cannot be read`, so
		// its refusal contract is coded rather than total.
		['parseJSONValue', () => parseJSONValue(record)],
		['unifySchemas', () => unifySchemas([schema, schema])],
		['readOptions', () => readOptions({ min: 1 }, ['min'], 'stringShape', 'string')],
		['readValue', () => readValue(() => 1, 'probe')],
		['shapeToKind', () => shapeToKind(shape)],
		['schemaToParameters', () => schemaToParameters(schema)],
		['schemaToObject', () => schemaToObject(schema)],
		['sanitizeBudget', () => sanitizeBudget(undefined, 4)],
		['sanitizeDepth', () => core.sanitizeDepth(undefined)],
		['drawRandom', () => drawRandom(seededRandom(7), 'string')],
		['seededRandom', () => seededRandom(3)()],
		['enumerableSymbolCount', () => enumerableSymbolCount(record)],
		['inferPrimitiveEnum', () => inferPrimitiveEnum(['a', 'b', 'c'], 12)],
		['samplesToFormat', () => samplesToFormat(['a@b.co'])],
		// Driven with a STRING, not the record: `enumOf`'s guard short-circuits on
		// `isString(value) || isNumber(value)`, so a record argument never reaches
		// the membership read the row exists to attack. A row that arms and a row
		// that reaches are different facts.
		['enumOf', () => enumOf({ red: 'r', blue: 'b' })('r')],
		['enumOf/stranger', () => enumOf({ red: 'r', blue: 'b' })('NOT-A-MEMBER')],
		['keyOf', () => keyOf(record)('name')],
		['recordOf', () => recordOf({ name: isString })(record)],
		['literalOf', () => literalOf('a', 'b')('a')],
		['literalOf/list', () => literalOf(['a', 'b'])('a')],
		['literalOf/stranger', () => literalOf('a', 'b')('NOT-A-MEMBER')],
		['setOf', () => setOf(isString)(record)],
		['mapOf', () => mapOf(isString, isString)(record)],
		['arrayOf', () => arrayOf(isString)(record.tags)],
		['tupleOf', () => tupleOf(isString)(record.tags)],
		['pickOf', () => recordOf(pickOf({ name: isString }, ['name']))(record)],
		['omitOf', () => recordOf(omitOf({ name: isString, age: isNumber }, ['age']))(record)],
		['matchOf', () => matchOf(/a/)('a')],
		['stringOf', () => stringOf({ min: 1 })('a')],
		['boundsOf', () => boundsOf(0, 5)(1)],
		['instanceOf', () => instanceOf(Date)(instant)],
		['notOf', () => notOf(isString)(1)],
		['unionOf', () => unionOf(isString, isNumber)('a')],
		['intersectionOf', () => intersectionOf(isString)('a')],
		['lazyOf', () => lazyOf(() => isString)('a')],
		['nullableOf', () => nullableOf(isString)(null)],
		['optionalOf', () => optionalOf(isString)(undefined)],
		['whereOf', () => whereOf(isString, (value) => value.length > 0)('a')],
		['transformOf', () => transformOf(isString, (value) => value.length, isNumber)('a')],
		['andOf', () => andOf(isString, isNonEmptyString)('a')],
		['orOf', () => orOf(isString, isNumber)('a')],
		['complementOf', () => complementOf(isString, isEmptyString)('a')],
		['auditFaultShape', () => core.auditFaultShape()],
		['shapeShape', () => core.shapeShape()],
		['functionShape', () => core.functionShape()],
		['undefinedShape', () => core.undefinedShape()],
		['interfaceShape', () => core.interfaceShape({ value: integerShape() })],
		['cloneJSONValueAs', () => core.cloneJSONValueAs(record, isRecord)],
		['contain', () => core.contain(() => 1, 'probe')],
		['describeFaultLine', () => core.describeFaultLine(auditFaultFixture, schema)],
		['describeFaults', () => core.describeFaults([auditFaultFixture], schema)],
		['objectOf', () => objectOf(objectGuardMap)(record)],
		['optionFaultToError', () => core.optionFaultToError(optionFault, 'probe')],
		['requiredOption', () => core.requiredOption(core.isFiniteNumber)],
		['optionalOption', () => core.optionalOption(core.isFiniteNumber)],
		['defaultOption', () => core.defaultOption(core.isFiniteNumber, 1)],
		['lazyOption', () => core.lazyOption(core.isFiniteNumber, () => 1)],
		['groupOption', () => core.groupOption(optionFields)],
		['optionalGroupOption', () => core.optionalGroupOption(optionFields)],
		['resolveOptionFields', () => core.resolveOptionFields(optionSource, optionFields)],
		['resolveOptions', () => core.resolveOptions(optionSource, optionFields)],
		['pickDefined', () => core.pickDefined(optionSource)],
		['readGuardShape', () => core.readGuardShape(objectGuardMap, [], 'objectOf')],
		['refusalToError', () => core.refusalToError({ faults: [auditFaultFixture] }, 'probe', schema)],
		[
			'refuseValue',
			() =>
				core.refuseValue(1, core.isFiniteNumber, 'probe', {
					path: 'size',
					limit: 'a finite number',
				}),
		],
		['readValidatedPath', () => core.readValidatedPath(['name'], 'probe', true)],
		['snapshotStrictJSON', () => core.snapshotStrictJSON(record, 'probe')],
		['computeValueDiff', () => core.computeValueDiff({ a: 1 }, { a: 2 })],
		['applyValueDiff', () => core.applyValueDiff({ a: 1 }, [])],
		['computeSequenceDiff', () => core.computeSequenceDiff(['a'], ['b'])],
		['truncateValue', () => core.truncateValue(record)],
	])
	const total: ReadonlyArray<readonly [string, () => unknown]> = Object.freeze([
		['contract.is', () => contract.is(record)],
		['contract.own', () => contract.own(record)],
		['contract.schema', () => contract.schema],
		['isContractError', () => isContractError(record)],
		['isRecord', () => isRecord(record)],
		['isArray', () => isArray(record.tags)],
		['isJSONValue', () => isJSONValue(record)],
		['isBoundedJSONValue', () => isBoundedJSONValue(record)],
		['isBoundedJSONRecord', () => isBoundedJSONRecord(record)],
		['isEmptyObject', () => isEmptyObject(record)],
		['isNonEmptyObject', () => isNonEmptyObject(record)],
		['isIterable', () => isIterable(record.tags)],
		['isPromiseLike', () => isPromiseLike(record)],
		['isInstance', () => isInstance(record, Date)],
		['isDate', () => isDate(record)],
		['isRegExp', () => isRegExp(record)],
		['isError', () => isError(record)],
		['isConstructor', () => isConstructor(Date)],
		['matchesJSONDepth', () => matchesJSONDepth(record)],
		['enumerableKeys', () => enumerableKeys(record)],
		['readArrayEntries', () => readArrayEntries(record.tags)],
		['resolveField', () => resolveField(record, 'name')],
		['preview', () => preview(record)],
		['stringToFormat', () => stringToFormat('a@b.co')],
		['matchesISOInstant', () => matchesISOInstant('2024-01-15')],
		['parseArray', () => parseArray(record.tags)],
		['parseEnum', () => parseEnum('a', ['a', 'b'])],
		['parseEnum/stranger', () => parseEnum('zzz', ['a', 'b'])],
		['parseRecord', () => parseRecord(record)],
		['parseJSON', () => parseJSON('{"a":1}')],
		['parseJSONAs', () => parseJSONAs('{"a":1}', isRecord)],
		['parseString', () => parseString('a')],
		['parseNumber', () => parseNumber('1')],
		['parseInteger', () => parseInteger('1')],
		['parseBoolean', () => parseBoolean('true')],
		['parseNull', () => parseNull('null')],
		['parseStringField', () => parseStringField(record, 'name')],
		['parseArrayField', () => parseArrayField(record, 'tags')],
		['holds', () => holds(() => true)],
		['attempt', () => attempt(() => 1)],
		['admitValue', () => core.admitValue(contract, record)],
		['repairValue', () => core.repairValue(contract, record)],
		['parseNumberField', () => core.parseNumberField(fieldRecord, 'count')],
		['parseIntegerField', () => core.parseIntegerField(fieldRecord, 'count')],
		['parseBooleanField', () => core.parseBooleanField(fieldRecord, 'ok')],
		['parseNullField', () => core.parseNullField(fieldRecord, 'none')],
		['parseRecordField', () => core.parseRecordField(fieldRecord, 'nested')],
		['parseEnumField', () => core.parseEnumField(fieldRecord, 'choice', enumValuesFixture)],
		['parseEnumValues', () => core.parseEnumValues(record.tags, enumValuesFixture)],
		['parseJSONValueField', () => core.parseJSONValueField(fieldRecord, 'data')],
		['isCodedError', () => core.isCodedError(record)],
		['isFaultPath', () => core.isFaultPath(record.tags)],
		['isFault', () => core.isFault(auditFaultFixture)],
		['isAuditFault', () => core.isAuditFault(auditFaultFixture)],
		['isAuditFaults', () => core.isAuditFaults([auditFaultFixture])],
		['isObject', () => core.isObject(record)],
		['isFiniteNumber', () => core.isFiniteNumber(1)],
		['isInteger', () => core.isInteger(1)],
		['isSafeInteger', () => core.isSafeInteger(1)],
		['isNonNegativeNumber', () => core.isNonNegativeNumber(1)],
		['isNonNegativeInteger', () => core.isNonNegativeInteger(1)],
		['isNumber', () => isNumber(1)],
		['isString', () => isString('a')],
		['isJSONPrimitive', () => core.isJSONPrimitive('a')],
		['isLiteralValue', () => core.isLiteralValue('a')],
		['isMap', () => core.isMap(containerMap)],
		['isSet', () => core.isSet(containerSet)],
		['isWeakMap', () => core.isWeakMap(weakMapFixture)],
		['isWeakSet', () => core.isWeakSet(weakSetFixture)],
		['isPromise', () => core.isPromise(record)],
		['isArrayBuffer', () => core.isArrayBuffer(arrayBufferFixture)],
		['isArrayBufferView', () => core.isArrayBufferView(record)],
		['isSharedArrayBuffer', () => core.isSharedArrayBuffer(record)],
		['isDataView', () => core.isDataView(record)],
		['isAsyncIterable', () => core.isAsyncIterable(record)],
		['iterateIndices', () => iterateIndices(() => 2)],
	])
	return Object.freeze([
		...coded.map((row): PublicDoor =>
			Object.freeze({
				label: row[0],
				open: row[1],
				refusal: 'coded',
			}),
		),
		...total.map((row): PublicDoor =>
			Object.freeze({
				label: row[0],
				open: row[1],
				refusal: 'total',
			}),
		),
		Object.freeze({
			label: 'matchesRecordBrand',
			open: () => matchesRecordBrand(record),
			refusal: 'raw',
		}),
	])
}

/**
 * Records non-class function exports from `src/core/index.ts` intentionally omitted from
 * {@link publicDoors}: pure primitive predicates, `Result` value constructors, and internal helpers
 * exported solely for centralized barrel compliance.
 */
export const PUBLIC_DOOR_EXEMPTIONS: Readonly<Record<string, string>> = Object.freeze({
	admitMember: 'internal helper for member key collection',
	admitVisited: 'internal helper for cycle-set admission',
	appendEntries: 'internal array append helper',
	buildArrayFaults: 'internal fault-list builder for array shapes',
	buildChildPath: 'internal path concatenation helper',
	buildKeyPlan: 'internal key-plan compiler helper',
	buildNumberFaults: 'internal numeric fault builder',
	buildPathKey: 'internal path key formatter',
	buildPositions: 'internal union variant position helper',
	buildSampleMemo: 'internal sampling memo initializer',
	buildStringFaults: 'internal string fault builder',
	classifyFormat: 'internal string format classifier',
	collectArrayEntries: 'internal array entry collector',
	collectEntries: 'internal record entry collector',
	collectMembers: 'internal object property collector',
	compareDeltaPaths: 'internal delta path comparator helper',
	comparePrimitives: 'internal deterministic comparator',
	computeMonthLength: 'internal calendar date helper',
	computeSurrogatePairs: 'internal UTF-16 code-point counter',
	deriveLengthBounds: 'internal string/array bound helper',
	deriveRangeBounds: 'internal numeric bound helper',
	encodeLeaf: 'internal canonical JSON leaf serializer',
	encodeParts: 'internal canonical JSON join helper',
	errorToMessage: 'pure Error/unknown message extractor with no throw seam',
	escapeControls: 'internal string escaping helper',
	escapeRegExp: 'internal RegExp escaping helper',
	extractForms: 'internal fault variant collector',
	extractPath: 'internal fault path accessor',
	extractSchema: 'internal fault schema accessor',
	failure: 'pure Result failure constructor',
	filterUncoveredFaults: 'internal fault deduplication helper',
	isAsyncFunction: 'pure async-function typeof/tag guard',
	isAsyncGeneratorFunction: 'pure async-generator typeof/tag guard',
	isBigInt: 'pure bigint typeof predicate',
	isBigInt64Array: 'pure typed-array instanceof/tag predicate',
	isBigUint64Array: 'pure typed-array instanceof/tag predicate',
	isBoolean: 'pure boolean typeof predicate',
	isDefined: 'pure !== undefined predicate',
	isEmptyArray: 'pure empty-array predicate',
	isEmptyMap: 'pure empty-map size predicate',
	isEmptySet: 'pure empty-set size predicate',
	isEmptyString: 'pure empty-string predicate',
	isFailure: 'pure Result failure guard',
	isFalse: 'pure === false predicate',
	isFloat32Array: 'pure typed-array instanceof/tag predicate',
	isFloat64Array: 'pure typed-array instanceof/tag predicate',
	isFunction: 'pure function typeof predicate',
	isGeneratorFunction: 'pure generator-function typeof/tag guard',
	isInt16Array: 'pure typed-array instanceof/tag predicate',
	isInt32Array: 'pure typed-array instanceof/tag predicate',
	isInt8Array: 'pure typed-array instanceof/tag predicate',
	isNonEmptyArray: 'pure non-empty-array length predicate',
	isNonEmptyMap: 'pure non-empty-map size predicate',
	isNonEmptySet: 'pure non-empty-set size predicate',
	isNonEmptyString: 'pure non-empty-string predicate',
	isNull: 'pure === null predicate',
	isNullableBoolean: 'pure boolean | null predicate',
	isNullableNumber: 'pure finite number | null predicate',
	isNullableString: 'pure string | null predicate',
	isSuccess: 'pure Result success guard',
	isSymbol: 'pure symbol typeof predicate',
	isTrue: 'pure === true predicate',
	isUint16Array: 'pure typed-array instanceof/tag predicate',
	isUint32Array: 'pure typed-array instanceof/tag predicate',
	isUint8Array: 'pure typed-array instanceof/tag predicate',
	isUint8ClampedArray: 'pure typed-array instanceof/tag predicate',
	isUndefined: 'pure === undefined predicate',
	isZeroArg: 'pure function.length === 0 predicate',
	isZeroArgAsync: 'pure async zero-arg function predicate',
	isZeroArgAsyncGenerator: 'pure async-generator zero-arg predicate',
	isZeroArgGenerator: 'pure generator zero-arg predicate',
	limitEntries: 'internal entry slice cap helper',
	matchesCalendarDate: 'internal ISO calendar validation helper',
	matchesEmptyRange: 'internal numeric bound contradiction helper',
	matchesEnumerableKeys: 'internal enumerable-key parity helper',
	matchesExactKeys: 'internal object-key set equality helper',
	matchesJSONValue: 'internal structural JSON predicate',
	matchesKeyPlan: 'internal key-plan cache check',
	matchesLosslessRepair: 'internal repairability classifier',
	matchesMember: 'internal member predicate',
	matchesPattern: 'internal pattern predicate',
	matchesStepGuard: 'internal compiled guard step predicate',
	matchesStepKey: 'internal compiled guard key predicate',
	matchesStringLength: 'internal code-point length helper',
	matchesUndefinedField: 'internal missing-undefined field predicate',
	matchesUndefinedNode: 'internal undefined-shape predicate',
	matchesVisited: 'internal cycle-set check',
	omitVisited: 'internal cycle-set pop helper',
	ownPattern: 'internal RegExp clone helper',
	parseIndexSegment: 'internal canonical array index segment parser',
	pathOf: 'internal path normalizer helper',
	pinMembers: 'internal immutable array/object freeze helper',
	previewParts: 'internal fault preview truncation helper',
	previewText: 'internal fault preview text formatter',
	readIndexView: 'internal array-index projection helper',
	readMapEntries: 'internal map entry reader',
	readPattern: 'internal RegExp property helper',
	readPatternFlags: 'internal RegExp flags helper',
	readPatternSource: 'internal RegExp source helper',
	readPresence: 'internal presence metadata helper',
	readSampleMemo: 'internal sampling memo lookup helper',
	readSetEntries: 'internal set entry reader',
	readShapeMap: 'internal shape property map helper',
	refuseExpansion: 'internal union expansion depth guard',
	refuseOptionKeys: 'internal flat option-key guard superseded by resolveOptions',
	renderForm: 'internal union expectation formatter',
	renderList: 'internal English list formatter',
	renderPath: 'internal dot/bracket path formatter',
	renderValueOutline: 'internal strict JSON outline renderer',
	retainDepth: 'internal expansion depth counter helper',
	selectClosestFaults: 'internal closest union fault filter',
	settle: 'total Promise rejection wrapper',
	sortValues: 'internal deterministic value sorter',
	success: 'pure Result success constructor',
	truncateFaultText: 'internal fault string truncater',
})

/**
 * Provides an object declaration whose property map rewrites the graph the
 * SECOND time it is enumerated.
 *
 * @remarks
 * The only instrument that can make a multi-walk door's walks disagree.
 * `createContract` gates the declaration, clones it, then gates the clone, so it
 * observes its caller's source more than once — and with a static declaration
 * the walks never differ, which is why a later walk's diagnostics can drift for a
 * whole campaign without one test noticing. A property map is the seam: its
 * enumeration is caller code that runs INSIDE the first walk, so it can hand the
 * second walk a different graph.
 *
 * @example
 * ```ts
 * const late = new LateMutation({ a: array }, () => Reflect.set(item, 'category', 'optional'))
 * captureContractError(() => createContract(late.shape)).message
 * ```
 */
export class LateMutation {
	/** The declaration to hand to a door that walks its source more than once. */
	readonly shape: ContractShape
	readonly #mutate: () => void
	#walks = 0

	/**
	 * Build the declaration without arming anything.
	 *
	 * @param properties - The property map the declaration exposes
	 * @param mutate - The rewrite applied before every enumeration after the first
	 */
	constructor(properties: Readonly<Record<string, unknown>>, mutate: () => void) {
		this.#mutate = mutate
		const source: ContractShape = JSON.parse('{"category":"object"}')
		Object.defineProperty(source, 'properties', {
			value: new Proxy(properties, { ownKeys: (target) => this.#enumerate(target) }),
			enumerable: true,
		})
		this.shape = source
	}

	/** How many times the property map has been enumerated. */
	get walks(): number {
		return this.#walks
	}

	#enumerate(target: object): ReadonlyArray<string | symbol> {
		this.#walks += 1
		if (this.#walks > 1) this.#mutate()
		return Reflect.ownKeys(target)
	}
}

/**
 * Lists the own members ECMA-262 20.1.3 requires on every realm's
 * `Object.prototype` — the exact anchor `matchesRecordBrand` identifies a
 * foreign realm by, and therefore the exact set a prototype forgery has to
 * carry.
 */
export const RECORD_BRAND_MEMBERS: readonly string[] = Object.freeze([
	'constructor',
	'hasOwnProperty',
	'isPrototypeOf',
	'propertyIsEnumerable',
	'toLocaleString',
	'toString',
	'valueOf',
])

/**
 * Stamps a prototype with this realm's REAL value for every mandated member it
 * does not already own, and reparents it to `null`, so it satisfies the record
 * brand the way an actual attacker would.
 *
 * @remarks
 * The forgery is faithful on purpose. Stamping the seven names with `undefined`
 * also satisfies a membership-only rule, but it is a signature: two lines
 * separate it from every genuine realm, so a corpus built on it demonstrates
 * irreducibility with fixtures a trivial tightening beats — the conclusion
 * survives and the evidence does not support it. Copying this realm's own
 * function values costs the forger nothing and leaves the brand with no
 * observable difference to test.
 *
 * @param prototype - The prototype to forge
 * @returns The same prototype, now indistinguishable from a realm's own
 * @throws {Error} When this realm's `Object.prototype` lacks a mandated function value
 *
 * @example
 * ```ts
 * forgeRecordBrand(Example.prototype)
 * matchesRecordBrand(new Example()) // true
 * ```
 */
export function forgeRecordBrand(prototype: object): object {
	Object.setPrototypeOf(prototype, null)
	for (const member of RECORD_BRAND_MEMBERS) {
		if (Object.hasOwn(prototype, member)) continue
		const genuine = Object.getOwnPropertyDescriptor(Object.prototype, member)
		if (genuine === undefined || typeof genuine.value !== 'function') {
			throw new Error(`forgeRecordBrand: ${member} is not a function on this realm's prototype`)
		}
		Object.defineProperty(prototype, member, {
			value: genuine.value,
			configurable: true,
			writable: true,
			enumerable: false,
		})
	}
	return prototype
}

/**
 * Stamps a prototype with `undefined`-valued mandated members and reparents it
 * to `null` — the cheapest forgery, retained as a named control.
 *
 * @remarks
 * Kept precisely because {@link forgeRecordBrand} no longer produces it. A
 * tightening is only evidence once something it must refuse has actually been
 * refused, and this is that something: it satisfies membership and fails the
 * function-value requirement, so it separates "the brand accepts any stamp"
 * from "the brand accepts a stamp that looks like a realm".
 *
 * @param prototype - The prototype to stamp
 * @returns The same prototype, carrying the mandated names with no values
 *
 * @example
 * ```ts
 * forgeBlankBrand(Example.prototype)
 * matchesRecordBrand(new Example()) // false
 * ```
 */
export function forgeBlankBrand(prototype: object): object {
	Object.setPrototypeOf(prototype, null)
	for (const member of RECORD_BRAND_MEMBERS) {
		if (Object.hasOwn(prototype, member)) continue
		Object.defineProperty(prototype, member, {
			value: undefined,
			configurable: true,
			writable: true,
			enumerable: false,
		})
	}
	return prototype
}

/** Represents a structurally valid string declaration with a non-record class brand. */
export class StringDeclaration implements StringShape {
	readonly category = 'string'
	readonly min = 1
}

/**
 * Represents a structurally valid string declaration whose class prototype is
 * reparented to `null`, so its instances satisfy the retired two-link brand
 * test.
 */
export class NullBaseDeclaration implements StringShape {
	readonly category = 'string'
	readonly min = 1
}

// The reparenting is the whole fixture: an instance of this class has a
// non-null prototype whose own prototype is null — structurally identical to a
// plain object from another realm under a two-link brand test, and the exact
// value that laundered a class instance through every ownership door.
Object.setPrototypeOf(NullBaseDeclaration.prototype, null)

/**
 * Represents a string declaration whose class prototype is reparented AND
 * stamped with the mandated realm members, while a live prototype method
 * survives on it.
 *
 * @remarks
 * The residual population the record brand cannot refuse. It is not a
 * hypothetical: `escape` is still a function on every instance, so a value that
 * passes every ownership door is a genuine class instance with reachable
 * behavior — the fact the "class instances are refused" universal is false for.
 *
 * This row and its two siblings ({@link StrippedBrandDeclaration},
 * {@link createProxiedBrandDeclaration}) form a corpus whose MEMBERSHIP RULE is
 * "a prototype made to answer the seven mandated names with real functions",
 * reached by stamping or by trapping. Two controls sit outside that rule and
 * decide opposite verdicts, which is what keeps the corpus from certifying only
 * that the brand discriminates among forgeries: a record from a genuine foreign
 * realm (`createForeignPrototype` / `createForeignRecord` in `setupServer.ts`),
 * which answers the same seven names because its realm put them there and must
 * be ACCEPTED; and a null-based chain (`Object.create(Object.create(null))`),
 * which answers none of them and was never forged, and must be REFUSED.
 * {@link BlankBrandDeclaration} is the third control, drawn from inside the
 * "stamped" half but on the other side of the one distinction the brand can
 * still draw.
 */
export class ForgedBrandDeclaration implements StringShape {
	readonly category = 'string'
	readonly min = 1

	/** Reachable class behavior that survives the forgery. */
	escape(): string {
		return 'live'
	}
}

forgeRecordBrand(ForgedBrandDeclaration.prototype)

/**
 * Represents a string declaration whose forged prototype owns EXACTLY the
 * mandated realm members, with its live behavior carried on the instance
 * instead.
 *
 * @remarks
 * The control that decides what an own-key rule on the prototype could buy. A
 * rule requiring the prototype's own keys to be a subset of the specification's
 * set refuses {@link ForgedBrandDeclaration}, whose prototype carries `escape`
 * — and accepts this one, whose prototype carries nothing extra while `escape`
 * remains a live own function on the instance. The two differ by where the
 * attacker put one function, so a prototype own-key rule raises the forgery's
 * cost without changing what passes.
 */
export class StrippedBrandDeclaration implements StringShape {
	readonly category = 'string'
	readonly min = 1
	/** Reachable class behavior carried by the instance, not the prototype. */
	readonly escape = (): string => 'live'
}

forgeRecordBrand(StrippedBrandDeclaration.prototype)

/**
 * Represents a string declaration whose forged prototype carries the mandated
 * names with NO values — the control the function-value rule must refuse.
 *
 * @remarks
 * The forgery corpus's membership rule is "a prototype made to answer the seven
 * mandated names". This row and the three faithful ones sit on opposite sides
 * of the one distinction the brand can still draw, so a corpus containing both
 * reports which of the two it is measuring instead of certifying a technique it
 * never varied.
 */
export class BlankBrandDeclaration implements StringShape {
	readonly category = 'string'
	readonly min = 1

	/** Reachable class behavior the blank forgery would have carried. */
	escape(): string {
		return 'live'
	}
}

forgeBlankBrand(BlankBrandDeclaration.prototype)

/**
 * Represents a string declaration whose class prototype is left exactly as
 * JavaScript built it — the untouched control for
 * {@link createProxiedBrandDeclaration}.
 */
export class ProxiedBrandDeclaration implements StringShape {
	readonly category = 'string'
	readonly min = 1

	/** Reachable class behavior the proxied route preserves. */
	escape(): string {
		return 'live'
	}
}

/**
 * Creates a string declaration whose prototype is a `Proxy` over an UNTOUCHED
 * class prototype that answers the brand's questions as a realm would.
 *
 * @remarks
 * The cheapest route to the residual: nothing is reparented and nothing is
 * stamped, so the class keeps its real prototype chain and its real methods,
 * and the forgery costs one wrapper. It fabricates the mandated members it does
 * not own, reports `null` as its own prototype, and advertises only the
 * mandated key population.
 *
 * @returns A class instance whose prototype answers as a realm's own
 *
 * @example
 * ```ts
 * const value = createProxiedBrandDeclaration()
 * matchesRecordBrand(value) // true
 * ```
 */
export function createProxiedBrandDeclaration(): StringShape {
	const value = new ProxiedBrandDeclaration()
	Object.setPrototypeOf(
		value,
		new Proxy(ProxiedBrandDeclaration.prototype, {
			getPrototypeOf() {
				return null
			},
			getOwnPropertyDescriptor(target, key) {
				const descriptor = Reflect.getOwnPropertyDescriptor(target, key)
				if (descriptor !== undefined) return descriptor
				if (typeof key !== 'string' || !RECORD_BRAND_MEMBERS.includes(key)) return undefined
				// The fabricated descriptor carries this realm's REAL member value,
				// for the same reason `forgeRecordBrand` stamps real functions: a
				// trap answering `undefined` is a signature, and a forgery with a
				// signature proves nothing about the forgeries that do not have one.
				return {
					value: Reflect.get(Object.prototype, key),
					configurable: true,
					writable: true,
					enumerable: false,
				}
			},
			ownKeys() {
				return [...RECORD_BRAND_MEMBERS]
			},
		}),
	)
	return value
}

/** Carries a mutable scalar that detects forbidden RegExp coercion and retention. */
export class PatternCarrier {
	#text: string
	#count: number

	constructor(text: string) {
		this.#text = text
		this.#count = 0
	}

	/** Current scalar text represented by the carrier. */
	get text(): string {
		return this.#text
	}

	/** Number of string conversions observed. */
	get count(): number {
		return this.#count
	}

	/**
	 * Replace the represented text.
	 *
	 * @param text - Next represented text
	 */
	change(text: string): void {
		this.#text = text
	}

	/** @returns The represented text while recording the conversion */
	toString(): string {
		this.#count += 1
		return this.#text
	}
}

/** Represents a type-correct string shape carrying one hostile RegExp scalar population. */
export class PatternFixture {
	readonly carrier: PatternCarrier
	readonly shape: StringShape
	readonly #field: 'source' | 'flags'

	constructor(field: 'source' | 'flags', accessor: boolean) {
		this.#field = field
		this.carrier = new PatternCarrier(field === 'source' ? 'a' : '')
		if (!accessor) {
			this.shape = { category: 'string', pattern: this.#pattern(false) }
			return
		}

		const shape: StringShape = { category: 'string' }
		Object.defineProperty(shape, 'pattern', {
			configurable: true,
			enumerable: true,
			get: () => this.#pattern(true),
		})
		this.shape = shape
	}

	#pattern(frozen: boolean): RegExp {
		const pattern = /a/
		Object.defineProperty(pattern, this.#field, {
			configurable: true,
			get: () => this.carrier,
		})
		return frozen ? Object.freeze(pattern) : pattern
	}
}

/**
 * Represents a type-correct string shape whose genuine frozen `RegExp` scalars
 * answer one `source` observation each and refuse every later one.
 *
 * @remarks
 * The population that separates a capture schedule from a reread: a scalar pair
 * captured once per observed `RegExp` completes, while any routine that reads a
 * value it already captured meets the refusal and loses the deferred
 * stable-pattern diagnosis to an outer hostile-read translation.
 */
export class SingleReadPattern {
	readonly shape: StringShape
	#reads: number

	constructor(accessor: boolean) {
		this.#reads = 0
		if (!accessor) {
			this.shape = { category: 'string', pattern: this.#pattern() }
			return
		}
		const shape: StringShape = { category: 'string' }
		Object.defineProperty(shape, 'pattern', {
			configurable: true,
			enumerable: true,
			get: () => this.#pattern(),
		})
		this.shape = shape
	}

	/** Total number of `source` observations across every produced RegExp. */
	get reads(): number {
		return this.#reads
	}

	#pattern(): RegExp {
		const pattern = /a/
		const observed = new ObservationCounter()
		Object.defineProperty(pattern, 'source', {
			configurable: true,
			get: () => {
				observed.increment()
				this.#reads += 1
				if (observed.value > 1) throw new Error('SingleReadPattern: source was observed twice')
				return 'a'
			},
		})
		return Object.freeze(pattern)
	}
}

/** Represents a factory callback giving a fixture source access to its live population. */
export type RetentionFactory<TSource, TPopulation extends object> = (
	read: () => TPopulation,
) => TSource

/** Holds a stateful caller-owned population whose retained target can be released. */
export class RetentionFixture<TSource, TPopulation extends object> {
	readonly reference: WeakRef<object>
	readonly source: TSource
	#population: TPopulation | undefined

	constructor(
		target: object,
		population: TPopulation,
		create: RetentionFactory<TSource, TPopulation>,
	) {
		this.reference = new WeakRef(target)
		this.#population = population
		this.source = create(() => this.#read())
	}

	/** Release the fixture's caller-owned population. */
	release(): void {
		this.#population = undefined
	}

	#read(): TPopulation {
		const population = this.#population
		if (population === undefined) {
			throw new Error('RetentionFixture: population was released before observation completed')
		}
		return population
	}
}

/**
 * Creates a shape population for terminal working-state retention proofs.
 *
 * @param label - Large child description seed
 * @param invalid - Whether one property is an invalid structural child
 * @returns The releasable shape population
 */
export function createShapeRetention(
	label: string,
	invalid: boolean,
): RetentionFixture<ContractShape, Record<string, ContractShape>> {
	const child: ContractShape = { category: 'string', description: label.repeat(200_000) }
	const properties: Record<string, ContractShape> = { child }
	if (invalid) {
		properties.bad = { category: 'string' }
		Reflect.set(properties, 'bad', null)
	}
	return new RetentionFixture(
		child,
		properties,
		(read) =>
			new Proxy<ContractShape>(
				{ category: 'object', properties: {} },
				{
					get: (target, key, receiver) =>
						key === 'properties' ? read() : Reflect.get(target, key, receiver),
					getOwnPropertyDescriptor: (target, key) =>
						key === 'properties'
							? {
									value: read(),
									configurable: true,
									enumerable: true,
									writable: true,
								}
							: Reflect.getOwnPropertyDescriptor(target, key),
				},
			),
	)
}

/**
 * Creates a union population for terminal working-state retention proofs.
 *
 * @remarks
 * The object population reaches a cloner's property map but never its variant
 * map, so it cannot observe a variant map that is left populated. A union source
 * carries its large child ONLY through the variant map, which makes the omission
 * of that one release observable on its own.
 *
 * @param label - Large variant description seed
 * @param invalid - Whether one variant is an invalid structural child
 * @returns The releasable union population
 */
export function createVariantRetention(
	label: string,
	invalid: boolean,
): RetentionFixture<ContractShape, ContractShape[]> {
	const child: ContractShape = { category: 'string', description: label.repeat(200_000) }
	const variants: ContractShape[] = [child]
	if (invalid) {
		variants.push({ category: 'string' })
		Reflect.set(variants, 1, null)
	}
	return new RetentionFixture(
		child,
		variants,
		(read) =>
			new Proxy<ContractShape>(
				{ category: 'union', variants: [] },
				{
					get: (target, key, receiver) =>
						key === 'variants' ? read() : Reflect.get(target, key, receiver),
					getOwnPropertyDescriptor: (target, key) =>
						key === 'variants'
							? {
									value: read(),
									configurable: true,
									enumerable: true,
									writable: true,
								}
							: Reflect.getOwnPropertyDescriptor(target, key),
				},
			),
	)
}

/** Pairs a schema retention fixture with its exact genuine traversal failure. */
export interface SchemaRetentionFixture {
	readonly fixture: RetentionFixture<JSONSchema, { readonly child: JSONSchema }>
	readonly reason: Error
}

/**
 * Creates a schema population for terminal working-state retention proofs.
 *
 * @param label - Large child description seed
 * @param invalid - Whether enumeration advertises one failing property read
 * @returns The releasable schema population and exact failure
 */
export function createSchemaRetention(label: string, invalid: boolean): SchemaRetentionFixture {
	const child: JSONSchema = { description: label.repeat(200_000) }
	const population = { child }
	const reason = new Error(`${label} schema read`)
	const fixture = new RetentionFixture(
		child,
		population,
		(read) =>
			new Proxy<JSONSchema>(
				{},
				{
					get: (_target, key) => {
						if (key !== 'child') throw reason
						return read().child
					},
					getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
					ownKeys: () => (invalid ? ['child', 'bad'] : ['child']),
				},
			),
	)
	return { fixture, reason }
}

/**
 * Executes one synchronous operation with a replacement string-iterator getter.
 *
 * @param replacement - Getter installed for the mutable iterator property
 * @param operation - Operation to execute while the getter is installed
 * @returns The operation's exact result
 * @throws {Error} When the intrinsic descriptor is absent
 */
export function replaceStringIterator<T>(replacement: () => unknown, operation: () => T): T {
	const descriptor = Object.getOwnPropertyDescriptor(String.prototype, Symbol.iterator)
	if (descriptor === undefined) {
		throw new Error('replaceStringIterator: String.prototype iterator descriptor is absent')
	}
	if (
		!Reflect.defineProperty(String.prototype, Symbol.iterator, {
			configurable: descriptor.configurable === true,
			enumerable: descriptor.enumerable === true,
			get: replacement,
		})
	) {
		throw new Error('replaceStringIterator: replacement could not be installed')
	}
	try {
		return operation()
	} finally {
		Reflect.defineProperty(String.prototype, Symbol.iterator, descriptor)
	}
}

/**
 * Executes one synchronous operation with a replacement string-slice getter.
 *
 * @param replacement - Getter installed for the mutable slice property
 * @param operation - Operation to execute while the getter is installed
 * @returns The operation's exact result
 * @throws {Error} When the intrinsic descriptor is absent
 */
export function replaceStringSlice<T>(replacement: () => unknown, operation: () => T): T {
	const descriptor = Object.getOwnPropertyDescriptor(String.prototype, 'slice')
	if (descriptor === undefined) {
		throw new Error('replaceStringSlice: String.prototype slice descriptor is absent')
	}
	if (
		!Reflect.defineProperty(String.prototype, 'slice', {
			configurable: descriptor.configurable === true,
			enumerable: descriptor.enumerable === true,
			get: replacement,
		})
	) {
		throw new Error('replaceStringSlice: replacement could not be installed')
	}
	try {
		return operation()
	} finally {
		Reflect.defineProperty(String.prototype, 'slice', descriptor)
	}
}

/**
 * Creates a schema with one present-but-undefined structural keyword.
 *
 * @param keyword - Structural keyword to populate
 * @returns A schema carrying the hostile keyword through reflected mutation
 */
export function createUndefinedSchema(
	keyword: 'items' | 'additionalProperties' | 'default',
): JSONSchema {
	const schema: JSONSchema = {}
	Reflect.set(schema, keyword, undefined)
	return schema
}

/**
 * Represents a genuine `Array` exotic object that is also a `JSONSchema`.
 *
 * @remarks
 * `Array.isArray` answers `true` for an instance because it IS an array, and an
 * instance satisfies `JSONSchema` because every keyword on that interface is
 * optional and this class declares one of them. That is the whole fixture: the
 * array-root refusal is about the root's array-ness rather than about a missing
 * keyword, and the input can be expressed without a type assertion. `declare`
 * keeps `type` a type-level member only, so an instance carries no own keyword
 * the refusal could have been reading instead.
 *
 * @example
 * ```ts
 * const root = new ArrayRootSchema()
 * root[0] = { type: 'string' }
 * Array.isArray(root) // true
 * ```
 */
export class ArrayRootSchema extends Array<JSONSchema> implements JSONSchema {
	declare readonly type?: JSONSchemaType
}

/**
 * Carries a `SampleMemo` on a class instance rather than on the plain record
 * `buildSampleMemo` returns.
 *
 * @remarks
 * The control drawn from OUTSIDE the population `readSampleMemo`'s own callers
 * produce. Its rule is structural — an object whose `rows` is a real `WeakMap`
 * and whose `schemas` is a real `Map` — so a value this package never built must
 * still be accepted, and a class instance is a value no `buildSampleMemo` can
 * return.
 */
export class ClassSampleMemo implements SampleMemo {
	readonly rows: WeakMap<object, SampleMemo> = new WeakMap()
	readonly schemas: Map<string, JSONSchema> = new Map()
}

/** Represents a generic readonly tree used by cross-module integration fixtures. */
export interface Tree<T> {
	/** Value stored at this node. */
	readonly value: T
	/** Child nodes below this node. */
	readonly children: ReadonlyArray<Tree<T>>
}

/**
 * Builds a complete two-child tree from a value callback.
 *
 * @param value - Callback producing each node value
 * @param depth - Number of child levels below the root
 * @returns A complete readonly tree
 */
export function buildTree<T>(value: () => T, depth: number): Tree<T> {
	return {
		value: value(),
		children: depth <= 0 ? [] : [buildTree(value, depth - 1), buildTree(value, depth - 1)],
	}
}

/**
 * Throws from a deliberately hostile fixture operation.
 *
 * @returns Never returns because hostile access always throws
 *
 * @example
 * ```ts
 * throwHostileAccess() // throws
 * ```
 */
export function throwHostileAccess(): never {
	throw new Error('hostile access')
}

/**
 * Advances an infinite numeric iterator by one entry.
 *
 * @returns An unfinished iterator result carrying zero
 *
 * @example
 * ```ts
 * advanceInfiniteIterable() // { done: false, value: 0 }
 * ```
 */
export function advanceInfiniteIterable(): IteratorResult<number> {
	return { done: false, value: 0 }
}

/**
 * Returns an infinite iterator from its iterable protocol method.
 *
 * @returns The iterator receiving the protocol call
 *
 * @example
 * ```ts
 * const values = createInfiniteIterable()
 * Object.is(iterateInfiniteIterable.call(values), values) // true
 * ```
 */
export function iterateInfiniteIterable(this: IterableIterator<number>): IterableIterator<number> {
	return this
}

/**
 * Creates an object Proxy whose access has been permanently revoked.
 *
 * @returns A revoked Proxy that throws when inspected
 *
 * @example
 * ```ts
 * const value = createRevokedProxy()
 * Reflect.getPrototypeOf(value) // throws
 * ```
 */
export function createRevokedProxy(): object {
	const revocable = Proxy.revocable({}, {})
	revocable.revoke()
	return revocable.proxy
}

/**
 * Creates an array Proxy whose access has been permanently revoked.
 *
 * @typeParam T - The array element type exposed to the caller
 * @returns A revoked array Proxy that throws when inspected
 *
 * @example
 * ```ts
 * const value = createRevokedArrayProxy()
 * value.length // throws
 * ```
 */
export function createRevokedArrayProxy<T = unknown>(): readonly T[] {
	const target: T[] = []
	const revocable = Proxy.revocable(target, {})
	revocable.revoke()
	return revocable.proxy
}

/**
 * Creates a record with an own getter that throws whenever read.
 *
 * @remarks
 * The key is a parameter because a reader only observes the keys it consumes:
 * a hostile getter on a name the reader never reads is not a hostile input at
 * all, and a fixture pinned to one name silently degrades into a benign record
 * at every door that consumes different ones.
 *
 * @param key - The property name whose getter throws
 * @returns A record whose getter for `key` throws
 *
 * @example
 * ```ts
 * const record = createThrowingGetter()
 * Reflect.get(record, 'value') // throws
 * ```
 */
export function createThrowingGetter(key = 'value'): Readonly<Record<string, unknown>> {
	const record: Record<string, unknown> = {}
	return Object.defineProperty(record, key, {
		get: throwHostileAccess,
		enumerable: true,
	})
}

/**
 * Creates a JSON-readable object whose prototype inspection throws.
 *
 * @param reason - Exact value thrown by prototype inspection
 * @returns An ordinary-object Proxy hostile only to prototype inspection
 *
 * @example
 * ```ts
 * const reason = new Error('prototype read')
 * const value = createThrowingPrototype(reason)
 * Reflect.getPrototypeOf(value) // throws reason
 * ```
 */
export function createThrowingPrototype(reason: unknown): object {
	return new Proxy(
		{ b: 1, a: 2 },
		{
			getPrototypeOf() {
				throw reason
			},
		},
	)
}

/**
 * Creates a record whose own getter returns a different value on every read.
 *
 * @remarks
 * The unstable-read fixture: inference samples a value once and the compiled
 * guard reads it again, so a property that answers `1` to the first read and
 * `'drifted'` to every read after belongs to no single schema. The change is
 * one-way (never alternating) so the outcome does not depend on how many walks
 * ran before.
 *
 * @returns A record whose `value` getter drifts after its first read
 *
 * @example
 * ```ts
 * const record = createStatefulGetter()
 * record.value // 1
 * record.value // 'drifted'
 * ```
 */
export function createStatefulGetter(): Readonly<Record<string, unknown>> {
	const record: Record<string, unknown> = {}
	const read = new ObservationCounter()
	return Object.defineProperty(record, 'value', {
		get: () => {
			const first = read.increment() === 1
			return first ? 1 : 'drifted'
		},
		enumerable: true,
	})
}

/**
 * Builds a record whose members are enumerable getters that report each read key.
 *
 * @remarks
 * The members are defined in the order given, so `Object.keys` lists them in that order. Each
 * read hands its key to `report` before it answers the member's value.
 *
 * @param entries - The member keys and values, in key order
 * @param report - Receives the key of every member read
 * @returns A record that reports each member read
 *
 * @example
 * ```ts
 * const reads = createRecorder<[key: string]>()
 * const record = buildReportingRecord([['id', 'a']], reads.handler)
 * record.id // 'a', and reads.calls is [['id']]
 * ```
 */
export function buildReportingRecord(
	entries: ReadonlyArray<readonly [string, unknown]>,
	report: (key: string) => void,
): Readonly<Record<string, unknown>> {
	const record: Record<string, unknown> = {}
	for (const [key, value] of entries) {
		Object.defineProperty(record, key, {
			get: () => {
				report(key)
				return value
			},
			enumerable: true,
		})
	}
	return record
}

/**
 * Creates an `{ id, rank }` record whose `id` getter answers a string, then a number, in turn.
 *
 * @returns A record whose `id` reads `'a'` on odd reads and `7` on even reads
 *
 * @example
 * ```ts
 * const record = createAlternatingRecord()
 * record.id // 'a'
 * record.id // 7
 * ```
 */
export function createAlternatingRecord(): Readonly<Record<string, unknown>> {
	const reads = new ObservationCounter()
	return Object.defineProperties(
		{},
		{
			id: {
				get: () => (reads.increment() % 2 === 1 ? 'a' : 7),
				enumerable: true,
			},
			rank: { value: 1, enumerable: true },
		},
	)
}

/**
 * Creates an array whose own `slice` reports elements it does not hold.
 *
 * @remarks
 * The caller-defined method is an own key other than an index or `length`, so
 * the compiled array guard refuses this array and array inference widens it.
 * This fixture proves the guard compiled from the inferred schema still accepts
 * the array, whatever an unrelated reader advertises.
 *
 * @returns An array of numbers whose `slice` yields strings
 *
 * @example
 * ```ts
 * const array = createUnstableArray()
 * array[0]          // 1
 * array.slice(0, 2) // ['lie', 'lie']
 * ```
 */
export function createUnstableArray(): readonly unknown[] {
	const array: unknown[] = [1, 2, 3]
	return Object.defineProperty(array, 'slice', {
		value: () => ['lie', 'lie'],
	})
}

/**
 * Creates an object whose own-key reflection traps always throw.
 *
 * @returns A Proxy hostile to own-key and descriptor inspection
 *
 * @example
 * ```ts
 * const value = createHostileKeys()
 * Reflect.ownKeys(value) // throws
 * ```
 */
export function createHostileKeys(): object {
	return new Proxy(
		{},
		{
			ownKeys: throwHostileAccess,
			getOwnPropertyDescriptor: throwHostileAccess,
		},
	)
}

/**
 * Builds an alternating array-and-record nest around a leaf.
 *
 * @param depth - The number of container layers to add
 * @param leaf - The innermost value. Default: `'leaf'`
 * @returns The leaf wrapped in `depth` alternating container layers
 *
 * @example
 * ```ts
 * buildDeepNest(2) // { value: ['leaf'] }
 * ```
 */
export function buildDeepNest(depth: number, leaf: unknown = 'leaf'): unknown {
	return Array.from(iterateIndices(() => depth)).reduce<unknown>(
		(value, layer) => (layer % 2 === 0 ? [value] : { value }),
		leaf,
	)
}

/** Holds the clone bench's small record: five members, one of them a three-entry list. */
export const CLONE_BENCH_ROW: Readonly<Record<string, unknown>> = Object.freeze({
	id: 'row-1',
	title: 'First row',
	state: 'open',
	count: 1,
	tags: Object.freeze(['a', 'b', 'c']),
})

/**
 * Builds a record of string members named `key0` onward.
 *
 * @param count - The number of members
 * @returns A fresh record whose member `keyN` holds `'value N'`
 */
export function buildWideRecord(count: number): Readonly<Record<string, string>> {
	return Object.fromEntries(
		Array.from(
			iterateIndices(() => count),
			(index) => [`key${index}`, `value ${index}`],
		),
	)
}

/**
 * Builds a list of small records shaped like {@link CLONE_BENCH_ROW}.
 *
 * @param count - The number of records
 * @returns A fresh list whose records differ by their position
 */
export function buildRowPool(count: number): ReadonlyArray<Readonly<Record<string, unknown>>> {
	return Array.from(
		iterateIndices(() => count),
		(index) => ({
			id: `id-${index}`,
			title: `title ${index}`,
			state: index % 2 === 0 ? 'open' : 'closed',
			count: index,
			tags: ['a', 'b', `t${index}`],
		}),
	)
}

/**
 * Builds a machine-scale literal vocabulary — larger than the engine's
 * spread-argument limit.
 *
 * @remarks
 * The realistic source of such a list is inference, not authorship: an
 * untrusted schema's `enum` keyword converts to a `literalShape` of whatever
 * size it carries. The default count is above the point where
 * `guard(...vocabulary)` throws a `RangeError` on V8, so any literal machinery
 * that spreads its vocabulary into arguments fails this corpus while the
 * array-taking form passes.
 *
 * @param count - The number of distinct string literals to build
 * @returns The vocabulary, in generation order
 *
 * @example
 * ```ts
 * buildWideVocabulary(3) // ['value0', 'value1', 'value2']
 * ```
 */
export function buildWideVocabulary(count = 200_000): readonly string[] {
	return Array.from(
		iterateIndices(() => count),
		(index) => `value${index}`,
	)
}

/**
 * Builds a finite array-shape nest at an exact depth.
 *
 * @param depth - The number of array wrappers around the string leaf
 * @returns The nested contract shape
 *
 * @example
 * ```ts
 * buildDeepShape(2) // arrayShape(arrayShape(stringShape()))
 * ```
 */
export function buildDeepShape(depth: number): ContractShape {
	return Array.from(iterateIndices(() => depth)).reduce<ContractShape>(
		(shape) => arrayShape(shape),
		stringShape(),
	)
}

/**
 * Builds a shared-child shape DAG whose compiled expansion doubles per level.
 *
 * @remarks
 * Each level binds the SAME child node into two properties, so `levels` authored
 * object nodes over one string leaf are `levels + 1` authored nodes and
 * `2 ** (levels + 1) - 1` emitted ones. That gap is what `COMPILE_NODE_LIMIT`
 * bounds and what `ownShape` deliberately is not bounded by, so a test needs to
 * pick its level from the emitted count rather than the authored one.
 *
 * @param levels - The number of shared-child object wrappers around the leaf
 * @returns The shared-child contract shape
 *
 * @example
 * ```ts
 * buildSharedDagShape(13) // 14 authored nodes, 16383 emitted
 * ```
 */
export function buildSharedDagShape(levels: number): ContractShape {
	return Array.from(iterateIndices(() => levels)).reduce<ContractShape>(
		(shape) => objectShape({ left: shape, right: shape }),
		stringShape(),
	)
}

/**
 * Writes out by hand the array nest {@link buildDeepShape} builds.
 *
 * @remarks
 * No builder made any of these nodes, so every door walks all of them.
 *
 * @param depth - The number of array wrappers around the string leaf
 * @returns The hand-written nest
 *
 * @example
 * ```ts
 * buildHandNest(1) // { category: 'array', items: { category: 'string' } }
 * ```
 */
export function buildHandNest(depth: number): ContractShape {
	return Array.from(iterateIndices(() => depth)).reduce<ContractShape>(
		(shape) => ({ category: 'array', items: shape }),
		{ category: 'string' },
	)
}

/**
 * Builds a JSON Schema that nests array keywords to an exact height.
 *
 * @param height - The number of levels below the root record
 * @returns The nested schema
 *
 * @example
 * ```ts
 * buildSchemaNest(1) // { type: 'array', items: { type: 'string' } }
 * ```
 */
export function buildSchemaNest(height: number): JSONSchema {
	return Array.from(iterateIndices(() => height)).reduce<JSONSchema>(
		(schema) => ({ type: 'array', items: schema }),
		{ type: 'string' },
	)
}

/**
 * Reads what a door answers, as text two doors can be compared by.
 *
 * @param operation - The door to call
 * @returns `accepted`, or the refusal's code, message, and context
 * @throws {unknown} What the door threw, when it was not this package's error
 *
 * @example
 * ```ts
 * readVerdict(() => stringShape()) // 'accepted'
 * ```
 */
export function readVerdict(operation: () => unknown): string {
	const outcome = attempt(operation)
	if (outcome.success) return 'accepted'
	if (!isContractError(outcome.error)) throw outcome.error
	return `${outcome.error.code}: ${outcome.error.message} ${JSON.stringify(outcome.error.context)}`
}

/** Pairs a declaration, a value graph walking it, and the tally of nodes the walk read. */
export interface CountedGraphInterface {
	/** The declaration a door compiles. */
	readonly shape: ContractShape
	/** The value a door is handed. */
	readonly value: unknown
	/** How many record nodes of the value the walk has read so far. */
	readonly count: () => number
}

/**
 * Builds a counted array/record value graph and the declaration that walks it.
 *
 * @remarks
 * The bounded-work instrument. Every level is an array holding two references,
 * and each reference is a record whose one property is an accessor that tallies
 * its read — so `count()` IS the number of node visits the walk performed,
 * observable from outside the package and independent of the clock. `shared`
 * chooses whether a level's two slots hold ONE record or two distinct ones,
 * which is the only difference between the fixed population (a shared-reference
 * graph, whose visits must stay linear in the graph) and the control drawn from
 * outside it (a genuine tree, whose `2 ** (levels + 1) - 2` visits are real work
 * no memo may skip). The declaration stays a linear chain of `levels` array
 * nodes over one record node, so nothing here loads the declaration side that
 * `COMPILE_NODE_LIMIT` already bounds.
 *
 * @param levels - The number of array levels above the string leaf
 * @param shared - Whether each level's two slots hold the same record
 * @returns The declaration, the value, and its read tally
 *
 * @example
 * ```ts
 * const graph = buildCountedGraph(3, true)
 * compileGuard(graph.shape)(graph.value) // true
 * graph.count() // 3 once a walk visits each shared record once
 * ```
 */
export function buildCountedGraph(levels: number, shared: boolean): CountedGraphInterface {
	const reads = new ObservationCounter()
	const shape = Array.from(iterateIndices(() => levels)).reduce<ContractShape>(
		(current) => arrayShape(objectShape({ inner: current })),
		stringShape(),
	)
	const layer = Array.from(iterateIndices(() => levels)).reduce<readonly unknown[]>(
		(previous) => {
			const records = previous.map((child) =>
				Object.defineProperty({}, 'inner', {
					get: () => {
						reads.increment()
						return child
					},
					enumerable: true,
				}),
			)
			return Array.from({ length: Math.ceil(records.length / (shared ? 1 : 2)) }, (_, position) => {
				const index = position * (shared ? 1 : 2)
				return shared ? [records[index], records[index]] : [records[index], records[index + 1]]
			})
		},
		Array.from(
			iterateIndices(() => (shared ? 1 : 2 ** levels)),
			() => 'leaf',
		),
	)
	return Object.freeze({
		shape,
		value: layer[0],
		count: (): number => reads.value,
	})
}

/**
 * Builds a two-slot object graph over one authored child node and the tally of
 * record reads the walk performs.
 *
 * @remarks
 * The within-call companion to {@link buildCountedGraph}, which measures the
 * same ledger down a chain of array levels. Here the declaration is one object
 * node bound into BOTH slots of its parent, so a walk enters one compiled node
 * twice in one call, and the value's record carries the same tallying accessor.
 * `shared` chooses whether the two slots hold ONE record or two distinct ones,
 * which is the control drawn from outside the population: two distinct records
 * are two reads of real work no memo may skip, so a walk that reuses nothing
 * reads the shared value twice as well and equalizes the pair.
 *
 * @param shared - Whether both slots hold the same record
 * @returns The declaration, the value, and its read tally
 *
 * @example
 * ```ts
 * const slots = buildCountedSlots(true)
 * compileGuard(slots.shape)(slots.value) // true
 * slots.count() // 1 once a walk reads the one shared record once
 * ```
 */
export function buildCountedSlots(shared: boolean): CountedGraphInterface {
	const reads = new ObservationCounter()
	const left: Record<string, unknown> = {}
	const right: Record<string, unknown> = shared ? left : {}
	const records: ReadonlyArray<Record<string, unknown>> = shared ? [left] : [left, right]
	for (const record of records) {
		Object.defineProperty(record, 'inner', {
			get: () => {
				reads.increment()
				return 'leaf'
			},
			enumerable: true,
		})
	}
	const child = objectShape({ inner: stringShape() })
	return Object.freeze({
		shape: objectShape({ left: child, right: child }),
		value: { left, right },
		count: (): number => reads.value,
	})
}

/**
 * Creates a plain record with one non-enumerable own property.
 *
 * @param key - The hidden property key
 * @param value - The hidden property value
 * @returns The record carrying the non-enumerable property
 *
 * @example
 * ```ts
 * Object.keys(createNonEnumerableRecord('hidden', true)) // []
 * ```
 */
export function createNonEnumerableRecord(
	key: string,
	value: unknown,
): Readonly<Record<string, unknown>> {
	const record: Record<string, unknown> = {}
	Object.defineProperty(record, key, {
		value,
		enumerable: false,
		configurable: true,
		writable: true,
	})
	return record
}

/**
 * Builds a record whose `self` property points back to the record.
 *
 * @returns A cyclic readonly record
 *
 * @example
 * ```ts
 * const record = buildCyclicRecord()
 * Object.is(record.self, record) // true
 * ```
 */
export function buildCyclicRecord(): Readonly<Record<string, unknown>> {
	const record: Record<string, unknown> = {}
	record.self = record
	return record
}

/**
 * Builds an array whose only entry points back to the array.
 *
 * @returns A cyclic readonly array
 *
 * @example
 * ```ts
 * const value = buildCyclicArray()
 * Object.is(value[0], value) // true
 * ```
 */
export function buildCyclicArray(): readonly unknown[] {
	const value: unknown[] = []
	value.push(value)
	return value
}

/**
 * Builds a three-slot sparse array with only its middle entry populated.
 *
 * @returns A readonly sparse array containing `'value'` at index one
 *
 * @example
 * ```ts
 * const value = buildSparseArray()
 * value.length // 3
 * ```
 */
export function buildSparseArray(): readonly unknown[] {
	const value: unknown[] = []
	value.length = 3
	value[1] = 'value'
	return value
}

/** Pairs a hostile native-maximum sparse-array fixture with its indexed source probes. */
export interface NativeMaximumSparseArrayFixture<T> {
	/** Array-branded source advertising the native maximum length. */
	readonly value: readonly T[]
	/** Indexed descriptor and value observations attempted against the source. */
	readonly probes: readonly string[]
}

/**
 * Creates an array-branded hostile source that advertises the native maximum
 * length while reflecting no indexed population.
 *
 * @remarks
 * Any indexed membership, descriptor, or value observation is recorded and
 * throws. The fixture therefore proves that a bounded consumer relies only on
 * the reflected population instead of beginning a length-driven source walk.
 *
 * @returns The hostile array and its live indexed-probe record
 *
 * @example
 * ```ts
 * const fixture = createNativeMaximumSparseArray()
 * fixture.value.length // 4294967295
 * fixture.probes // []
 * ```
 */
export function createNativeMaximumSparseArray<T>(): NativeMaximumSparseArrayFixture<T> {
	const probes: string[] = []
	const value = new Proxy<T[]>([], {
		get(target, property, receiver) {
			if (property === 'length') return 2 ** 32 - 1
			if (typeof property === 'string') {
				probes.push(`value:${property}`)
				throw new Error(`Indexed source value read: ${property}`)
			}
			return Reflect.get(target, property, receiver)
		},
		getOwnPropertyDescriptor(target, property) {
			if (typeof property === 'string' && property !== 'length') {
				probes.push(`descriptor:${property}`)
				throw new Error(`Indexed source descriptor read: ${property}`)
			}
			return Reflect.getOwnPropertyDescriptor(target, property)
		},
		has(target, property) {
			if (typeof property === 'string') {
				const index = Number(property)
				if (
					Number.isInteger(index) &&
					index >= 0 &&
					index < 2 ** 32 - 1 &&
					String(index) === property
				) {
					probes.push(`membership:${property}`)
					throw new Error(`Indexed source membership read: ${property}`)
				}
			}
			return Reflect.has(target, property)
		},
		ownKeys() {
			return ['length']
		},
	})
	return { value, probes }
}

/**
 * Creates a record whose prototype is `null` — a plain record that no realm's
 * `Object.prototype` sits above.
 *
 * @returns A null-prototype record carrying one integer property
 *
 * @example
 * ```ts
 * const record = createNullPrototypeRecord()
 * Object.getPrototypeOf(record) // null
 * ```
 */
export function createNullPrototypeRecord(): Readonly<Record<string, unknown>> {
	const record: Record<string, unknown> = Object.create(null)
	record.value = 1
	return record
}

/**
 * Creates an instance of a user-defined class — an exotic, non-plain object no
 * JSON Schema keyword describes.
 *
 * @returns A class instance carrying one integer property
 *
 * @example
 * ```ts
 * const instance = createClassInstance()
 * Object.getPrototypeOf(instance) === Object.prototype // false
 * ```
 */
export function createClassInstance(): object {
	return new (class Sample {
		readonly value: number = 1
	})()
}

/**
 * Creates a self-iterating iterator that can be consumed only once.
 *
 * @returns An iterator over `1`, `2`, and `3`
 *
 * @example
 * ```ts
 * const values = createOneShotIterable()
 * Array.from(values) // [1, 2, 3]
 * Array.from(values) // []
 * ```
 */
export function createOneShotIterable(): IterableIterator<number> {
	return [1, 2, 3].values()
}

/**
 * Creates an iterator that yields zero forever.
 *
 * @returns A self-iterating infinite iterator
 *
 * @example
 * ```ts
 * const values = createInfiniteIterable()
 * values.next() // { done: false, value: 0 }
 * ```
 */
export function createInfiniteIterable(): IterableIterator<number> {
	return {
		next: advanceInfiniteIterable,
		[Symbol.iterator]: iterateInfiniteIterable,
	}
}

/**
 * Holds a broad, frozen spread of values for exercising the package's
 * whole-value invariants exhaustively — parse↔guard soundness (see
 * {@link soundnessViolations}), `explain` ⟺ `parse`, and the inference round
 * trip `compileGuard(schemaToShape(valueToSchema(v)))(v)`.
 *
 * @remarks
 * Covers guard-valid representatives for every shipped guard, coercible inputs
 * (numeric strings, `'true'` / `1`), signed zero, `NaN` / `±Infinity`, empty and
 * nested containers, exotic hosts (`Map`, `Set`, `Date`, a class instance, a
 * function, a symbol, a bigint), a null-prototype record, cyclic record/array
 * graphs, a sparse array, a record with a non-enumerable own property, hostile
 * hosts (a throwing own-getter, a throwing `ownKeys` Proxy), and a nest deeper
 * than `INFER_DEPTH_LIMIT` — so every invariant is covered non-vacuously and
 * adversarially.
 */
export const SOUNDNESS_SAMPLE: readonly unknown[] = Object.freeze([
	null,
	undefined,
	true,
	false,
	0,
	1,
	-1,
	42,
	3.14,
	-0,
	Number.NaN,
	Number.POSITIVE_INFINITY,
	Number.NEGATIVE_INFINITY,
	'',
	' ',
	'hello',
	'abc',
	'42',
	'3.14',
	'true',
	'false',
	'0',
	'1',
	{},
	{ a: 1 },
	// A structurally-valid `compositeShape(2)` value except its optional `opt`
	// leaf is present with an explicit `undefined` — the class of input that
	// breaks the hasOwn-vs-value-undefined presence check between parse and
	// explain (parse skips it as absent; a hasOwn-gated reporter used to
	// recurse into the inner shape with `undefined` and fault).
	(() => {
		const leaf = {
			str: 'a',
			num: 1,
			int: 1,
			bool: true,
			nul: null,
			lit: 'a',
			arr: ['x'],
			uni: 'a',
			one: true,
			opt: undefined,
			nullable: null,
			rec: { x: 1 },
			json: null,
			shape: { category: 'number' },
		}
		return { nested: leaf, list: [leaf], dict: { a: leaf } }
	})(),
	[],
	[1, 2],
	[1, '2'],
	['a', 'b'],
	new Map(),
	new Set(),
	10n,
	Symbol('s'),
	() => 1,
	new Date(),
	createNullPrototypeRecord(),
	createNonEnumerableRecord('hidden', 'value'),
	createClassInstance(),
	buildCyclicRecord(),
	buildCyclicArray(),
	buildSparseArray(),
	createThrowingGetter(),
	createHostileKeys(),
	buildDeepNest(INFER_DEPTH_LIMIT + 8),
])

/**
 * Returns the parse↔guard soundness violations of a (guard, parser) pair over
 * {@link SOUNDNESS_SAMPLE} — an empty result means the pair is sound, as
 * `.claude/rules/patterns.md` § Validation and contracts requires:
 * - **A** — a guard-valid input is returned UNCHANGED (by identity), never rejected.
 * - **B** — every non-`undefined` output satisfies the guard.
 *
 * @param guard - The guard for the parser's output type
 * @param parse - The parser under test
 * @returns Violation tags (`A@<index>` / `B@<index>`); empty when sound
 */
export function soundnessViolations<T>(
	guard: Guard<T>,
	parse: (value: unknown) => T | undefined,
): readonly string[] {
	const out: string[] = []
	for (const index of iterateIndices(() => SOUNDNESS_SAMPLE.length)) {
		const value = SOUNDNESS_SAMPLE[index]
		const parsed = parse(value)
		if (guard(value) && !Object.is(parsed, value)) out.push(`A@${index}`)
		if (parsed !== undefined && !guard(parsed)) out.push(`B@${index}`)
	}
	return out
}

// === Shape factories

/** Names a deferred declaration defect used by the validator precedence corpus. */
export type ShapeValidationDefect = 'domain' | 'cycle' | 'structure'

/**
 * Builds a fresh object-shape graph carrying the requested deferred defects.
 *
 * @param order - Property insertion order for the requested defects
 * @returns A fresh caller-owned shape graph
 */
export function createShapeValidationCase(order: readonly ShapeValidationDefect[]): ContractShape {
	const root: ContractShape = { category: 'object', properties: {} }
	if (root.category !== 'object') return root
	for (const defect of order) {
		if (defect === 'domain') {
			Reflect.set(root.properties, defect, { category: 'string', min: -1 })
			continue
		}
		if (defect === 'cycle') {
			Reflect.set(root.properties, defect, root)
			continue
		}
		Reflect.set(root.properties, defect, undefined)
	}
	return root
}
//
// One factory per leaf kind, each returning every variation named in the
// dispatch — used by integration.test.ts to exercise the full primitive
// matrix and by the existing shape/compiler suites to avoid re-declaring the
// same shapes locally.

/** Declares one shape kind's separation between its compiled parser's domain and its compiled guard's. */
export interface ShapeSeparation {
	/** A representative shape of this kind, legal in the position the kind permits. */
	readonly shape: ContractShape
	/** A value that shape's parser accepts and its guard rejects — absent when the domains coincide. */
	readonly witness?: unknown
}

/**
 * Records exhaustive test-only evidence for every contract-shape kind's
 * parse-versus-guard separation.
 */
export const SHAPE_SEPARATIONS: Readonly<Record<ContractShape['category'], ShapeSeparation>> =
	Object.freeze({
		string: Object.freeze({ shape: stringShape(), witness: 42 }),
		number: Object.freeze({ shape: numberShape(), witness: '42' }),
		boolean: Object.freeze({ shape: booleanShape(), witness: 'true' }),
		// Both artifacts accept only strict null; the corpus supplements rather than proves coincidence.
		null: Object.freeze({ shape: nullShape() }),
		literal: Object.freeze({ shape: literalShape(['allowed']), witness: ' allowed ' }),
		array: Object.freeze({ shape: arrayShape(integerShape()), witness: Object.freeze(['42']) }),
		object: Object.freeze({
			shape: objectShape({ value: integerShape() }),
			witness: Object.freeze({ value: 1, extra: true }),
		}),
		union: Object.freeze({
			shape: unionShape(integerShape(), booleanShape()),
			witness: '42',
		}),
		optional: Object.freeze({
			shape: objectShape({ value: optionalShape(integerShape()) }),
			witness: Object.freeze({ value: '42' }),
		}),
		nullable: Object.freeze({ shape: nullableShape(integerShape()), witness: '42' }),
		// Both artifacts delegate to isJSONValue; the corpus supplements rather than proves coincidence.
		json: Object.freeze({ shape: jsonShape() }),
		shape: Object.freeze({ shape: shapeShape() }),
		// Both artifacts delegate to isFunction; the corpus supplements rather than proves coincidence.
		function: Object.freeze({ shape: functionShape() }),
		// Both artifacts accept only undefined; the corpus supplements rather than proves coincidence.
		undefined: Object.freeze({ shape: undefinedShape() }),
		// Both artifacts answer from the audit; the corpus supplements rather than proves coincidence.
		interface: Object.freeze({ shape: interfaceShape({ value: integerShape() }) }),
		// Both artifacts accept any defined value; the corpus supplements rather than proves coincidence.
		raw: Object.freeze({ shape: rawShape({}) }),
	})

/** Lists every `stringShape` variation: plain, min-only, max-only, min+max, described. */
export function stringShapeVariations(): ReadonlyArray<readonly [string, ContractShape]> {
	return [
		['string:plain', stringShape()],
		['string:min', stringShape({ min: 2 })],
		['string:max', stringShape({ max: 10 })],
		['string:bounds', stringShape({ min: 2, max: 8 })],
		['string:described', stringShape({ min: 1, max: 5, description: 'a name' })],
	]
}

/**
 * Lists every `numberShape` / `integerShape` variation: plain, bounded,
 * integer, bounded integer, and an integer with fractional (but non-empty)
 * bounds.
 */
export function numberShapeVariations(): ReadonlyArray<readonly [string, ContractShape]> {
	return [
		['number:plain', numberShape()],
		['number:bounds', numberShape({ min: -5, max: 5 })],
		['number:integer', integerShape()],
		['number:integer-bounds', integerShape({ min: 0, max: 100 })],
		['number:fractional-bounds-nonempty', integerShape({ min: 2.2, max: 5.8 })],
	]
}

/** Lists the single `booleanShape` variation. */
export function booleanShapeVariations(): ReadonlyArray<readonly [string, ContractShape]> {
	return [['boolean:plain', booleanShape({ description: 'a flag' })]]
}

/** Lists the single `nullShape` variation. */
export function nullShapeVariations(): ReadonlyArray<readonly [string, ContractShape]> {
	return [['null:plain', nullShape()]]
}

/** Lists every `literalShape` variation: single/multi string, number, boolean, mixed, described. */
export function literalShapeVariations(): ReadonlyArray<readonly [string, ContractShape]> {
	return [
		['literal:single', literalShape(['only'])],
		['literal:multi', literalShape(['a', 'b', 'c'])],
		['literal:number', literalShape([1, 2, 3])],
		['literal:boolean', literalShape([true, false])],
		['literal:mixed', literalShape(['a', 1, true])],
		['literal:described', literalShape(['x', 'y'], { description: 'a letter' })],
	]
}

/** Lists the single `jsonShape` variation. */
export function jsonShapeVariations(): ReadonlyArray<readonly [string, ContractShape]> {
	return [['json:plain', jsonShape()]]
}

/**
 * Lists every leaf-kind × variation pair, flattened — string, number, boolean,
 * null, literal, and json, each with every knob combination named above.
 */
export function leafShapeVariations(): ReadonlyArray<readonly [string, ContractShape]> {
	return [
		...stringShapeVariations(),
		...numberShapeVariations(),
		...booleanShapeVariations(),
		...nullShapeVariations(),
		...literalShapeVariations(),
		...jsonShapeVariations(),
		['shape:plain', shapeShape()],
		['shape:described', shapeShape({ description: 'A declaration' })],
	]
}

/**
 * Builds a nested, all-kinds composite shape — an object combining every
 * `ContractShape` kind (string / number / integer / boolean / null / literal
 * / array / union / oneOf / optional / nullable / record / json).
 *
 * @remarks
 * At `depth >= 2` the previous level's composite is nested inside a wrapping
 * object's `arrayShape` and `recordShape` fields, so `compositeShape(3)`
 * contains two levels of array/record nesting around the all-kinds leaf.
 *
 * @param depth - How many nesting levels to wrap (depth < 2 returns the flat composite)
 * @returns A composite object shape
 */
export function compositeShape(depth = 2): ContractShape {
	const leaf = objectShape({
		str: stringShape({ min: 1, max: 20 }),
		num: numberShape({ min: -100, max: 100 }),
		int: integerShape({ min: 0, max: 1000 }),
		bool: booleanShape(),
		nul: nullShape(),
		lit: literalShape(['a', 'b', 'c']),
		arr: arrayShape(stringShape(), { min: 0, max: 5 }),
		uni: unionShape(stringShape(), integerShape()),
		one: oneOfShape(stringShape(), booleanShape()),
		opt: optionalShape(stringShape()),
		nullable: nullableShape(integerShape()),
		rec: recordShape(numberShape()),
		json: jsonShape(),
		shape: shapeShape(),
	})
	return Array.from(iterateIndices(() => depth - 1)).reduce<ContractShape>(
		(current) =>
			objectShape({
				nested: current,
				list: arrayShape(current, { min: 0, max: 3 }),
				dict: recordShape(current),
			}),
		leaf,
	)
}

// === Value factories
//
// Small, curated (honest — not generator-derived) valid/invalid samples per
// leaf kind, keyed by the shape's `category`. Covers the leaf kinds where a
// static sample set is meaningful; containers/wrappers are exercised through
// generated values instead (see buildLockstep / buildJSONRoundtrip).

/**
 * Returns a small curated set of values that satisfy an unconstrained shape of
 * the given leaf kind.
 */
export function validSamplesFor(shape: ContractShape): readonly unknown[] {
	switch (shape.category) {
		case 'string':
			return ['a', 'hello', '']
		case 'number':
			return shape.integer === true ? [0, 1, -1, 42] : [0, 1.5, -2.25, 100]
		case 'boolean':
			return [true, false]
		case 'null':
			return [null]
		case 'literal':
			return [...shape.values]
		case 'json':
			return [null, 42, 'x', true, { a: [1, 'x', null] }]
		case 'shape':
			return [{ category: 'number' }, { category: 'object', properties: {} }]
		default:
			return []
	}
}

/**
 * Returns a small curated set of values that violate an unconstrained shape of
 * the given leaf kind.
 */
export function invalidSamplesFor(shape: ContractShape): readonly unknown[] {
	switch (shape.category) {
		case 'string':
			return [42, true, null, undefined, {}]
		case 'number':
			return shape.integer === true
				? [1.5, '1', Number.NaN, null]
				: ['1', Number.NaN, Number.POSITIVE_INFINITY, null]
		case 'boolean':
			return [0, 1, 'true', null]
		case 'null':
			return [undefined, 0, '', false]
		case 'literal':
			return ['not-a-value', Symbol('x'), {}]
		case 'json':
			return [() => 1, Number.NaN, Number.POSITIVE_INFINITY, new Date()]
		case 'shape':
			return [42, null, {}, { category: 'nonsense' }]
		default:
			return []
	}
}

/**
 * Compiles a widened `ContractShape` into a contract without letting
 * `createContract`'s generic `Infer<S>` overload resolve against the full
 * `ContractShape` union — a caller holding only the widened type (for example
 * from {@link compositeShape}) would otherwise trigger an excessively-deep type
 * instantiation (TS2589) at the call site.
 *
 * @param shape - A shape whose static type is the widened `ContractShape` union
 * @returns The compiled contract, typed as `ContractInterface<unknown>`
 */
export function compileWidenedContract<S extends ContractShape>(
	shape: S,
): ContractInterface<unknown> {
	return createContract(shape)
}

// === Compile-time type equality
//
// A precision oracle stronger than assignability: `expectTypeOf(...).toEqualTypeOf`
// covers most cases, but a hand-rolled identity check is used where a type-level
// `Expect<Equal<...>>` assertion reads more directly alongside a hand-written
// expected type (for example a deep structural snapshot lock).

/**
 * Compares two types for strict identity — `true` only when `X` and `Y` are the
 * same type (mutual assignability is NOT enough; for example `{ a: string }`
 * and `{ a: string; b?: never }` are mutually assignable but not identical).
 *
 * @remarks
 * The classic conditional-generic-identity trick: two distinct generic
 * functions collapse to the same type only when `X` and `Y` are exactly equal.
 */
export type Equal<X, Y> =
	(<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false

/** Asserts at compile time — fails to typecheck unless `T` is exactly `true`. */
export type Expect<T extends true> = T

// === Roundtrip helpers

/** Holds the generate → is → parse readings a caller asserts the lockstep from. */
export interface LockstepResult {
	/** True if the generated value satisfies `is`; false otherwise. */
	readonly guarded: boolean
	/** The generated value. */
	readonly value: unknown
	/** What `parse` returned for the generated value. */
	readonly parsed: unknown
	/** True if the parsed result is present and satisfies `is`; false otherwise. */
	readonly reparsed: boolean
}

/**
 * Drives the generate → is → parse lockstep for one shape and seed and returns its readings.
 *
 * @remarks
 * A sound declaration reports `guarded` and `reparsed` true, and `parsed` deep-equals `value`
 * (the parser rebuilds objects and arrays, so equality is structural rather than identity —
 * primitives are naturally identical). A declaration whose contract cannot generate refuses
 * from `generate` and that refusal reaches the caller.
 *
 * @param shape - The shape to compile and exercise
 * @param seed - The seed for the deterministic generator
 * @returns The lockstep readings for that shape and seed
 * @throws Thrown when the compiled contract refuses to generate a value for the shape.
 */
export function buildLockstep<S extends ContractShape>(shape: S, seed: number): LockstepResult {
	const contract: ContractInterface<unknown> = createContract(shape)
	const value = contract.generate(seededRandom(seed))
	const parsed = contract.parse(value)
	return {
		guarded: contract.is(value),
		value,
		parsed,
		reparsed: parsed !== undefined && contract.is(parsed),
	}
}

/** Holds the JSON roundtrip readings a caller asserts byte-for-byte fidelity from. */
export interface JSONRoundtripResult {
	/** True if the revived value satisfies `is`; false otherwise. */
	readonly guarded: boolean
	/** The stringified generated value. */
	readonly text: string
	/** The stringified result of parsing the revived value. */
	readonly reencoded: string
}

/**
 * Drives one shape and seed through the JSON roundtrip and returns its readings.
 *
 * @remarks
 * generate → `JSON.stringify` → `JSON.parse` → `is` → `parse` → `JSON.stringify`, so a
 * byte-for-byte roundtrip reports `guarded` true and `reencoded` equal to `text`. Every shape
 * kind reachable through `leafShapeVariations` and `compositeShape` generates JSON-safe values
 * (the `json` leaf and `nullable`'s `null` case included), and `JSON.stringify` omits an absent
 * optional property on both sides — so no shape kind here needs a documented exception (for
 * example `-0`, which the bounded generators never produce: the default and every configured
 * `min` in these shapes is `>= 0` or the range excludes an exact zero draw at `random() === 0`).
 *
 * @param shape - The shape to compile and exercise
 * @param seed - The seed for the deterministic generator
 * @returns The roundtrip readings for that shape and seed
 * @throws Thrown when the compiled contract refuses to generate a value for the shape.
 */
export function buildJSONRoundtrip<S extends ContractShape>(
	shape: S,
	seed: number,
): JSONRoundtripResult {
	const contract: ContractInterface<unknown> = createContract(shape)
	const value = contract.generate(seededRandom(seed))
	const text = JSON.stringify(value)
	const revived: unknown = JSON.parse(text)
	return { guarded: contract.is(revived), text, reencoded: JSON.stringify(contract.parse(revived)) }
}

/**
 * Builds one inert `'type'` fault for a report fixture.
 *
 * @remarks
 * The smallest well-formed `Fault`, used where a test needs reports of a known
 * LENGTH rather than of a particular content — closest-variant selection, report
 * bounding, and append order. `expected` varies so two fixtures of equal length
 * remain distinguishable by identity and by value.
 *
 * @param expected - The kind the fault claims it wanted
 * @returns A fresh fault carrying an empty path and a `null` preview
 */
export function buildTypeFault(expected: FaultKind): Fault {
	return { reason: 'type', path: [], expected, received: 'null' }
}

/**
 * Projects a fault report to the refinement each entry violated.
 *
 * @remarks
 * A report is a discriminated union, so reading `constraint` off every entry is
 * not type-correct. This projects the whole report instead: a `'constraint'`
 * entry yields its refinement and every other reason yields `undefined`, so an
 * expected-order assertion still fails loudly when a non-constraint fault
 * appears where a refinement was expected.
 *
 * @param faults - The report to project
 * @returns One entry per fault, in report order
 */
export function faultsToConstraints(
	faults: readonly AuditFault[],
): ReadonlyArray<FaultConstraint | undefined> {
	const constraints: Array<FaultConstraint | undefined> = []
	for (const index of iterateIndices(() => faults.length)) {
		const fault = faults[index]
		if (fault === undefined) continue
		constraints[constraints.length] = fault.reason === 'constraint' ? fault.constraint : undefined
	}
	return constraints
}

/**
 * Counts how often a walk observes a valid string shape node.
 *
 * @remarks
 * The one field a declaration walk may read through an accessor is `pattern`, so
 * it is the only seam that can count observations of a node without making the
 * node invalid. The getter answers one frozen owned `RegExp` every time, so the
 * node passes every rule and the count reflects only how often it was LOOKED at.
 *
 * A count is meaningful only against a baseline, never on its own: compare a node
 * reached through many incoming edges with the same node reached through one.
 */
export class ObservedShape {
	readonly shape: StringShape
	#reads = 0

	constructor() {
		const shape: StringShape = { category: 'string' }
		Object.defineProperty(shape, 'pattern', {
			configurable: true,
			enumerable: true,
			get: () => {
				this.#reads += 1
				return Object.freeze(/^[a-z]+$/)
			},
		})
		this.shape = shape
	}

	/** Total reads of the observable field since the last `clear()`. */
	get reads(): number {
		return this.#reads
	}

	/** Reset the count so one fixture can measure several walks. */
	clear(): void {
		this.#reads = 0
	}
}

/**
 * Builds an object shape that reaches one child through `levels` incoming edges,
 * each one nesting level deeper than the last.
 *
 * @remarks
 * The staircase is the population that separates a per-node walk from a per-edge
 * one. Reaching a shared child at a STRICTLY greater depth than before is what
 * used to force a fresh observation of it and a fresh walk of everything under
 * it, so the cost of one declaration grew with the number of positions it was
 * used in rather than with its size.
 *
 * @param child - The shape every property eventually reaches
 * @param levels - The number of incoming edges, at depths 1 through `levels`
 * @returns An object shape whose property `kN` wraps `child` in `N` array levels
 */
export function buildStaircaseShape(child: ContractShape, levels: number): ContractShape {
	const properties = Object.fromEntries(
		Array.from(
			iterateIndices(() => levels),
			(level) => [
				`k${String(level)}`,
				Array.from({ length: level }).reduce<ContractShape>(
					(node) => ({ category: 'array', items: node }),
					child,
				),
			],
		),
	)
	return { category: 'object', properties }
}

/**
 * Provides a valid string shape node whose one legal accessor re-enters the
 * package.
 *
 * @remarks
 * The only seam a caller has into a compilation in progress. Ownership invokes a
 * declaration's `pattern` getter — the documented single exception to the
 * accessor refusal — so a getter that calls back into the compiler owning this
 * declaration is the ONE reachable way to reach a cross-getter reentry, and it
 * is therefore the only honest instrument for the reentry contract. The callback
 * is supplied rather than captured so a test can point it at a compiler that
 * does not exist yet.
 *
 * @example
 * ```ts
 * const holder: { compiler?: ContractCompiler } = {}
 * const fixture = new ReentrantShape(() => holder.compiler?.schema)
 * holder.compiler = new ContractCompiler(fixture.shape)
 * ```
 */
export class ReentrantShape {
	readonly shape: StringShape
	readonly #reenter: () => unknown
	#nested: Result<unknown> | undefined
	#reads = 0

	/**
	 * Build the declaration without arming anything.
	 *
	 * @param reenter - The nested operation the first `pattern` read performs
	 */
	constructor(reenter: () => unknown) {
		this.#reenter = reenter
		const shape: StringShape = { category: 'string' }
		Object.defineProperty(shape, 'pattern', {
			configurable: true,
			enumerable: true,
			get: () => {
				this.#reads += 1
				if (this.#reads === 1) this.#nested = attempt(this.#reenter)
				return Object.freeze(/^[a-z]+$/)
			},
		})
		this.shape = shape
	}

	/** The exact outcome of the nested operation, absent until the getter ran. */
	get nested(): Result<unknown> | undefined {
		return this.#nested
	}
}

/** Represents the name-keyed members read from an object's prototype. */
export interface PrototypeMembers {
	/** Lists callable data members. */
	readonly methods: readonly string[]
	/** Lists accessor members. */
	readonly accessors: readonly string[]
	/** Lists non-callable data members. */
	readonly data: readonly string[]
}

/**
 * Partitions a prototype's own name-keyed members by descriptor shape.
 *
 * @param prototype - The prototype whose own string keys are inspected
 * @returns Its method, accessor, and non-callable data member names
 */
export function readMembers(prototype: object): PrototypeMembers {
	const methods: string[] = []
	const accessors: string[] = []
	const data: string[] = []
	for (const key of Object.getOwnPropertyNames(prototype)) {
		if (key === 'constructor') continue
		const descriptor = Object.getOwnPropertyDescriptor(prototype, key)
		if (descriptor === undefined) continue
		if (typeof descriptor.value === 'function') methods.push(key)
		else if (typeof descriptor.get === 'function') accessors.push(key)
		else data.push(key)
	}
	return { methods, accessors, data }
}

/**
 * Names the symbol key {@link SmuggledMember} hides its only prototype member
 * behind.
 */
export const SMUGGLED_KEY: unique symbol = Symbol('SmuggledMember')

/**
 * Carries one documentable method beside an undocumented one on a class
 * prototype — the controlled opposite for the runtime `## Methods` comparison.
 *
 * @remarks
 * A prototype reader that reports nothing looks exactly like a package whose
 * classes match their guide, so the comparison is worth nothing until the same
 * reader has been shown to report drift it must catch. This fixture is drawn
 * from INSIDE the comparison's population — a plain class with name-keyed
 * prototype methods — and its `undocumented` member is the difference the
 * reader has to surface. {@link SmuggledMember} is the control from outside
 * that population.
 */
export class DriftedMethods {
	/** The member a guide would legitimately document. */
	validate(): number {
		return 0
	}

	/** The member no guide documents, which the reader must still report. */
	undocumented(): number {
		return 1
	}
}

/**
 * Hides its only prototype member behind a symbol key — the control drawn from
 * OUTSIDE the name-keyed population the runtime comparison walks.
 *
 * @remarks
 * `Object.getOwnPropertyNames` cannot see this member at all, so a comparison
 * built only from names certifies this class as memberless however much
 * behavior it carries. Naming that gap does not close it; the runtime suite
 * closes it with a separate own-symbol assertion, and this fixture is what
 * proves that assertion is capable of failing.
 */
export class SmuggledMember {
	/** The member the name walk is structurally unable to reach. */
	[SMUGGLED_KEY](): number {
		return 2
	}
}

/** Returns an unconditional positive recognition answer for a boundary stub. */
export function acceptRecognition(): boolean {
	return true
}

/** Builds refusal paths that cross optional edge segments and nested unions. */
export function buildPollutedEdges(): readonly ContractShape[] {
	const schema = Array.from({ length: 511 }).reduce<JSONSchema>((items) => ({ items }), {})
	const raw: ContractShape = { category: 'raw', schema }
	const union: ContractShape = {
		category: 'union',
		variants: [
			{
				category: 'array',
				items: {
					category: 'object',
					properties: { a: { category: 'optional', inner: { category: 'json' }, default: 1 } },
				},
			},
		],
	}
	return [
		{ category: 'object', properties: { a: raw, b: { category: 'array', items: raw } } },
		union,
		{ category: 'object', properties: { u: union } },
		{
			category: 'array',
			items: {
				category: 'object',
				additionalProperties: true,
				properties: { a: { category: 'optional', inner: { category: 'json' }, default: 1 } },
			},
		},
		Array.from({ length: 520 }).reduce<ContractShape>((items) => ({ category: 'array', items }), {
			category: 'string',
		}),
	]
}

/** Builds an alias tower with observable container visits in its default. */
export function buildAliasDefault(
	depth: number,
	array = false,
): { readonly shape: ContractShape; readonly reads: ObservationCounter } {
	const reads = new ObservationCounter()
	const value = Array.from({ length: depth }).reduce<JSONValue>(
		(node) =>
			new Proxy(array ? [node, node] : { left: node, right: node }, {
				ownKeys: (target) => {
					reads.increment()
					return Reflect.ownKeys(target)
				},
			}),
		{ leaf: 1 },
	)
	return {
		reads,
		shape: {
			category: 'object',
			properties: { a: { category: 'optional', inner: { category: 'json' }, default: value } },
		},
	}
}

/** Lists the public operations that traverse a supplied contract declaration. */
export function buildCaptureDoors(
	shape: ContractShape,
	compiled: ContractShape = shape,
	schema: JSONSchema = {},
	value: JSONValue = null,
): ReadonlyArray<readonly [string, () => unknown]> {
	return [
		['rawShape', () => rawShape(schema)],
		['jsonShape with default', () => optionalShape(jsonShape(), { default: value })],
		['schemaToShape lenient', () => schemaToShape(schema)],
		['schemaToShape strict', () => schemaToShape(schema, { strict: true })],
		['cloneSchema', () => cloneSchema(schema)],
		['SchemaCloner.clone', () => new SchemaCloner(schema).clone()],
		['arrayShape', () => arrayShape(shape)],
		['objectShape', () => objectShape({ value: shape })],
		['recordShape', () => recordShape(shape)],
		['optionalShape', () => optionalShape(shape)],
		['nullableShape', () => nullableShape(shape)],
		['unionShape', () => unionShape(shape, booleanShape())],
		['oneOfShape', () => oneOfShape(shape, booleanShape())],
		['cloneShape', () => cloneShape(shape)],
		['ownShape', () => ownShape(shape)],
		['ShapeCloner.clone', () => new ShapeCloner(shape).clone()],
		['ShapeValidator.validate', () => new ShapeValidator(shape).validate()],
		['validateShape', () => validateShape(shape)],
		['createContract', () => createContract(compiled)],
		['compileSchema', () => compileSchema(compiled)],
		['compileGuard', () => compileGuard(compiled)],
		['compileParser', () => compileParser(compiled)],
		['compileGenerator', () => compileGenerator(compiled)],
		['compileReporter', () => compileReporter(compiled, undefined)],
		['compileAuditor', () => compileAuditor(compiled, undefined)],
		['ContractCompiler.schema', () => new ContractCompiler(compiled).schema],
		['ContractCompiler.guard', () => new ContractCompiler(compiled).guard],
		['ContractCompiler.parser', () => new ContractCompiler(compiled).parser],
		['ContractCompiler.generator', () => new ContractCompiler(compiled).generator()],
		['ContractCompiler.reporter', () => new ContractCompiler(compiled).reporter(undefined)],
		['ContractCompiler.auditor', () => new ContractCompiler(compiled).auditor(undefined)],
		['ContractCompiler.contract', () => new ContractCompiler(compiled).contract],
		['is', () => createContract(shapeShape()).is(compiled)],
	]
}

/** Lists schema and default doors exercised separately from the expensive shape expansion cases. */
export const SCHEMA_CAPTURE_DOORS = [
	'rawShape',
	'jsonShape with default',
	'schemaToShape lenient',
	'schemaToShape strict',
	'cloneSchema',
	'SchemaCloner.clone',
] as const

/** Lists the shared-container case and the first depth refused by schema cloning. */
export const SCHEMA_CAPTURE_DEPTHS = [0, COMPILE_DEPTH_LIMIT + 1] as const

/** Builds small shared containers or a chain beyond the schema cloning depth limit. */
export function buildSchemaCaptureFixture(depth = 0): {
	readonly schema: JSONSchema
	readonly value: JSONValue
	readonly reads: ObservationCounter
} {
	const reads = new ObservationCounter()
	const properties: Readonly<Record<string, JSONSchema>> = new Proxy(
		Object.fromEntries(
			Array.from({ length: 16 }, (_, index) => [String(index), { type: 'string' }]),
		),
		{
			get: (target, key, receiver) => {
				reads.increment()
				return Reflect.get(target, key, receiver)
			},
		},
	)
	const shared: JSONSchema = { type: 'object', properties }
	const schema =
		depth === 0
			? {
					type: 'object' as const,
					properties: Object.fromEntries(
						Array.from({ length: 16 }, (_, index) => [String(index), shared]),
					),
				}
			: Array.from({ length: depth }).reduce<JSONSchema>(
					(items) =>
						new Proxy(
							{ type: 'array', items },
							{
								get: (target, key, receiver) => {
									reads.increment()
									return Reflect.get(target, key, receiver)
								},
							},
						),
					{ type: 'string' },
				)
	const leaf: JSONValue = new Proxy(
		Object.fromEntries(Array.from({ length: 16 }, (_, index) => [String(index), 1])),
		{
			get: (target, key, receiver) => {
				reads.increment()
				return Reflect.get(target, key, receiver)
			},
		},
	)
	const value = Object.fromEntries(Array.from({ length: 16 }, (_, index) => [String(index), leaf]))
	return { schema, value, reads }
}

/** Shares a container between owners while counting its entry reads. */
export function buildCaptureFixture(
	fixture: 'properties' | 'variants' | 'default',
	width = 1024,
	owners = 256,
): { readonly shape: ContractShape; readonly reads: ObservationCounter } {
	const reads = new ObservationCounter()
	const properties: Record<string, ContractShape> = new Proxy(
		Object.fromEntries(
			Array.from({ length: width }, (_, index) => [String(index), { category: 'string' }]),
		),
		{
			get: (target, key, receiver) => {
				reads.increment()
				return Reflect.get(target, key, receiver)
			},
		},
	)
	const variants: ContractShape[] = new Proxy(
		Array.from({ length: width }, () => ({ category: 'string' })),
		{
			get: (target, key, receiver) => {
				if (typeof key === 'string' && /^\d+$/.test(key)) reads.increment()
				return Reflect.get(target, key, receiver)
			},
		},
	)
	const value = new Proxy(
		Object.fromEntries(Array.from({ length: width }, (_, index) => [String(index), 1])),
		{
			get: (target, key, receiver) => {
				reads.increment()
				return Reflect.get(target, key, receiver)
			},
		},
	)
	return {
		reads,
		shape: {
			category: 'object',
			properties: Object.fromEntries(
				Array.from({ length: owners }, (_, index): readonly [string, ContractShape] => [
					String(index),
					fixture === 'properties'
						? { category: 'object', properties }
						: fixture === 'variants'
							? { category: 'union', variants }
							: { category: 'optional', inner: { category: 'json' }, default: value },
				]),
			),
		},
	}
}

/**
 * Counts observations without retaining calls or dispatching through array methods.
 *
 * @remarks
 * The installed call recorder appends with `Array.prototype.push`. These fixtures
 * run while host methods are redirected, and their counts must survive that redirect.
 */
export class ObservationCounter {
	#value = 0

	get value(): number {
		return this.#value
	}

	increment(): number {
		this.#value += 1
		return this.#value
	}

	clear(): void {
		this.#value = 0
	}
}

/** Retains a value supplied by callbacks during one test operation. */
export class ObservedValue<T> {
	#value: T

	constructor(value: T) {
		this.#value = value
	}

	get value(): T {
		return this.#value
	}

	set value(value: T) {
		this.#value = value
	}
}
/** Empties the receiver to expose reliance on a live sort method. */
export function clearValues(this: unknown[]): unknown[] {
	this.length = 0
	return this
}

/** Inserts a foreign member before the receiver's indexed members. */
export function* injectMarker(this: readonly unknown[]): Generator<unknown> {
	yield 'INJECTED'
	for (const index of iterateIndices(() => this.length)) yield this[index]
}

/** Hides non-string set entries through a substituted iterator. */
export function* readStrings(this: ReadonlySet<unknown>): Generator<unknown> {
	for (const entry of Array.from(this.values())) if (typeof entry === 'string') yield entry
}

export function catchFailure(run: () => unknown): unknown {
	try {
		run()
		return undefined
	} catch (error) {
		return error
	}
}

export function readNest(
	node: unknown,
	limit: number,
	layers = 0,
): { readonly node: unknown; readonly layers: number } {
	if (limit === 0 || typeof node !== 'object' || node === null) return { node, layers }
	return readNest(Array.isArray(node) ? node[0] : Reflect.get(node, 'value'), limit - 1, layers + 1)
}

export function readWrappers(
	node: ContractShape | undefined,
	limit: number,
	levels = 0,
): { readonly node: ContractShape | undefined; readonly levels: number } {
	if (limit === 0 || node?.category !== 'array') return { node, levels }
	return readWrappers(node.items, limit - 1, levels + 1)
}

export function measureLeaf(node: unknown, limit: number, depth = 0): number {
	if (node === 'leaf') return depth
	if (limit === 0 || typeof node !== 'object' || node === null) return 0
	if (Array.isArray(node)) return measureLeaf(node[0], limit - 1, depth + 1)
	try {
		const descriptor = Object.getOwnPropertyDescriptor(node, 'value')
		return descriptor !== undefined && Object.hasOwn(descriptor, 'value')
			? measureLeaf(descriptor.value, limit - 1, depth + 1)
			: 0
	} catch {
		return 0
	}
}

export async function measureAllocations() {
	const original = captured.descriptor(globalThis, 'WeakMap')
	if (original === undefined) throw new Error('the WeakMap descriptor is absent')
	const constructions = new ObservationCounter()
	class CountingWeakMap extends WeakMap<object, unknown> {
		constructor(entries?: ReadonlyArray<readonly [object, unknown]> | null) {
			super(entries)
			constructions.increment()
		}
	}
	try {
		captured.define(globalThis, 'WeakMap', { ...original, value: CountingWeakMap })
		vi.resetModules()
		const loaded = await import('../src/core/index.js')
		const few = loaded.objectShape({
			items: loaded.arrayShape(loaded.objectShape({ name: loaded.stringShape() })),
		})
		const many = loaded.objectShape({
			items: loaded.arrayShape(loaded.objectShape({ name: loaded.stringShape() })),
			first: loaded.arrayShape(loaded.objectShape({ tag: loaded.stringShape() })),
			second: loaded.arrayShape(loaded.objectShape({ tag: loaded.stringShape() })),
			third: loaded.arrayShape(loaded.objectShape({ tag: loaded.stringShape() })),
			fourth: loaded.arrayShape(loaded.objectShape({ tag: loaded.stringShape() })),
		})
		const compilerFew = new loaded.ContractCompiler(few)
		const compilerMany = new loaded.ContractCompiler(many)

		const openedFew = constructions.value
		const guardFew = compilerFew.guard
		const builtFew = constructions.value - openedFew
		const openedMany = constructions.value
		const guardMany = compilerMany.guard
		const buildDelta = constructions.value - openedMany - builtFew

		const calledStartFew = constructions.value
		const answeredFew = guardFew({ items: [{ name: 'leaf' }, { name: 'branch' }] })
		const calledFew = constructions.value - calledStartFew
		const calledStartMany = constructions.value
		const answeredMany = guardMany({
			items: [{ name: 'leaf' }, { name: 'branch' }],
			first: [{ tag: 'a' }, { tag: 'b' }],
			second: [{ tag: 'c' }, { tag: 'd' }],
			third: [{ tag: 'e' }, { tag: 'f' }],
			fourth: [{ tag: 'g' }, { tag: 'h' }],
		})
		const calledMany = constructions.value - calledStartMany
		return { answers: [answeredFew, answeredMany], buildDelta, calledFew, calledMany }
	} finally {
		captured.define(globalThis, 'WeakMap', original)
		vi.resetModules()
	}
}

/**
 * Runs an operation as near the stack limit as it can run and still answer.
 *
 * @remarks
 * Recurses until the stack is exhausted, then retries the operation in each frame on
 * the way back up, so its earlier attempts fail for lack of stack.
 *
 * @param operation - The operation to run
 * @returns The first answer it managed
 *
 * @example
 * ```ts
 * callAtStackLimit(() => contract.is(value))
 * ```
 */
export function callAtStackLimit<T>(operation: () => T): T {
	try {
		return callAtStackLimit(operation)
	} catch {
		return operation()
	}
}

/**
 * Counts what one operation adds to a counter.
 *
 * @param counter - The counter the operation increments
 * @param operation - The operation to run
 * @returns The increments the operation made
 *
 * @example
 * ```ts
 * countDuring(counter, () => counter.increment()) // 1
 * ```
 */
export function countDuring(counter: ObservationCounter, operation: () => unknown): number {
	counter.clear()
	operation()
	return counter.value
}

/**
 * Counts the collections a walk opens while a door wraps or compiles a declaration.
 *
 * @remarks
 * A fresh load of the package under counting constructors. A walk of a literal opens
 * a `Set` and each pass or snapshot opens a `WeakSet`, so a builder that answers from
 * what it already knows opens only its own pass, a compiler opens no `WeakSet`, and
 * the hand-written twins are the control. A compiler's `Set`s are its literal guards.
 *
 * @returns The counts each door opened
 *
 * @example
 * ```ts
 * const { wrapBuilt, wrapHand } = await measureWalks()
 * ```
 */
export async function measureWalks() {
	const originalSet = captured.descriptor(globalThis, 'Set')
	const originalWeakSet = captured.descriptor(globalThis, 'WeakSet')
	if (originalSet === undefined) throw new Error('the Set descriptor is absent')
	if (originalWeakSet === undefined) throw new Error('the WeakSet descriptor is absent')
	const opened = new ObservationCounter()
	const passes = new ObservationCounter()
	class CountingSet<T> extends Set<T> {
		constructor(entries?: Iterable<T> | null) {
			super(entries)
			opened.increment()
		}
	}
	class CountingWeakSet extends WeakSet<object> {
		constructor(entries?: readonly object[] | null) {
			super(entries)
			opened.increment()
			passes.increment()
		}
	}
	try {
		captured.define(globalThis, 'Set', { ...originalSet, value: CountingSet })
		captured.define(globalThis, 'WeakSet', { ...originalWeakSet, value: CountingWeakSet })
		vi.resetModules()
		const loaded = await import('../src/core/index.js')
		const pick = loaded.literalShape(['a', 'b'])
		const built = loaded.objectShape({
			pick,
			list: loaded.arrayShape(pick),
			text: loaded.stringShape(),
			date: loaded.dateShape(),
			count: loaded.numberShape(),
			whole: loaded.integerShape(),
			flag: loaded.booleanShape(),
			none: loaded.nullShape(),
			json: loaded.jsonShape(),
			either: loaded.unionShape(loaded.stringShape(), loaded.nullShape()),
			one: loaded.oneOfShape(loaded.stringShape(), loaded.nullShape()),
			maybe: loaded.optionalShape(loaded.stringShape()),
			filled: loaded.optionalShape(loaded.stringShape(), { default: 'x' }),
			nullish: loaded.nullableShape(loaded.stringShape()),
			raw: loaded.rawShape({ type: 'string' }),
			map: loaded.recordShape(loaded.numberShape()),
		})
		const hand: ContractShape = { category: 'literal', values: ['a', 'b'] }
		const handGraph: ContractShape = { category: 'array', items: hand }
		const listed = loaded.objectShape({ pick })
		const first = loaded.createContract(listed)
		const firstHand = loaded.createContract(handGraph)
		return {
			contractBuilt: countDuring(opened, () => loaded.createContract(listed)),
			contractHand: countDuring(opened, () => loaded.createContract(handGraph)),
			firstCall: countDuring(opened, () => first.is({ pick: 'a' })),
			firstCallHand: countDuring(opened, () => firstHand.is(['a'])),
			// The builder's own pass opens one `WeakSet`, so a walk shows above that floor.
			floor: countDuring(opened, () => loaded.arrayShape(loaded.stringShape())) / 2,
			wrapBuilt: countDuring(opened, () => loaded.arrayShape(built)),
			wrapHand: countDuring(opened, () => loaded.arrayShape(hand)),
			compileBuilt: countDuring(passes, () => new loaded.ContractCompiler(built).schema),
			compileHand: countDuring(passes, () => new loaded.ContractCompiler(handGraph).schema),
		}
	} finally {
		captured.define(globalThis, 'Set', originalSet)
		captured.define(globalThis, 'WeakSet', originalWeakSet)
		vi.resetModules()
	}
}

export function createSubstitution(genuine: (typeof Array.prototype)[typeof Symbol.iterator]) {
	return function* substituteFirst(this: readonly unknown[]): Generator<unknown> {
		if (this.length === 2 && this[0] === 'name') {
			yield 'ghost'
			yield this[1]
			return
		}
		const inner: unknown = Reflect.apply(genuine, this, [])
		if (inner === null || typeof inner !== 'object') return
		for (;;) {
			const next: unknown = Reflect.get(inner, 'next')
			if (typeof next !== 'function') return
			const step: unknown = Reflect.apply(next, inner, [])
			if (step === null || typeof step !== 'object') return
			if (Reflect.get(step, 'done') === true) return
			yield Reflect.get(step, 'value')
		}
	}
}

export function validateSource(shape: ContractShape): void {
	new ShapeValidator(shape).validate()
}

export function createPatternStub(): object {
	return {}
}

export function countSchemaNodes(schema: JSONSchema | undefined): number {
	return schema === undefined ? 0 : 1 + countSchemaNodes(schema.properties?.nested)
}

export function readCategory(value: unknown): boolean {
	// The ordinary shape of a caller predicate that assumes an object: reading
	// `value.kind` off `null` is a TypeError, and nothing about that makes
	// `null` a member of every other guard in the union.
	if (value === null || typeof value !== 'object') {
		throw new TypeError('cannot read properties of a non-object')
	}
	return 'kind' in value && value.kind === 'x'
}

export function excludeNull(value: null): value is never {
	if (value === null) throw new TypeError('cannot read properties of null')
	return false
}

export function throwMembership(): boolean {
	throw new Error('sethas')
}

export function acceptValue(_value: unknown): _value is unknown {
	return true
}

export function denyValue(_value: unknown): _value is never {
	return false
}

export function createMarker(array: boolean): string | readonly string[] {
	return array ? ['INJECTED'] : 'INJECTED'
}

export function createEmptyFaults(): readonly Fault[] {
	return []
}

/**
 * Arms inherited iterable and species dispatch, restoring both descriptors in finally.
 */
export function polluteArrayConstruction<T>(operation: () => T): T {
	const iterator = captured.descriptor(Object.prototype, Symbol.iterator)
	const constructor = captured.descriptor(Array.prototype, 'constructor')
	if (constructor === undefined) throw new Error('Array constructor descriptor is absent')
	try {
		captured.define(Object.prototype, Symbol.iterator, {
			configurable: true,
			value() {
				return {
					next() {
						return { done: true, value: undefined }
					},
				}
			},
		})
		captured.define(Array.prototype, 'constructor', {
			configurable: true,
			get() {
				throw new Error('inherited array constructor')
			},
		})
		return operation()
	} finally {
		captured.define(Array.prototype, 'constructor', constructor)
		if (iterator === undefined) captured.remove(Object.prototype, Symbol.iterator)
		else captured.define(Object.prototype, Symbol.iterator, iterator)
	}
}

/** Builds the declared-key, extra-key, cycle, sparse, revoked, and deep compiler inputs. */
export function buildCompilerInputs(): readonly unknown[] {
	const declaredThrows: Record<string, unknown> = {}
	Object.defineProperty(declaredThrows, 'a', {
		enumerable: true,
		get() {
			throw new Error('declared key')
		},
	})
	const extraThrows: Record<string, unknown> = { a: 'x' }
	Object.defineProperty(extraThrows, 'b', {
		enumerable: true,
		get() {
			throw new Error('undeclared key')
		},
	})
	const cyclic: Record<string, unknown> = { a: 'x' }
	cyclic.self = cyclic
	const deep = Array.from({ length: 3_000 }).reduce<unknown>((a) => ({ a }), 1)
	return [declaredThrows, extraThrows, cyclic, buildSparseArray(), createRevokedProxy(), deep]
}

export function findAgreementViolations(
	shape: ContractShape,
	foreign: Guard<unknown> | undefined,
	samples: readonly unknown[] = [],
): readonly string[] {
	const compiled = compileWidenedContract(shape)
	const guard = foreign ?? compiled.is
	const parse = compiled.parse
	const violations: string[] = []
	const values = [...SOUNDNESS_SAMPLE, ...buildCompilerInputs(), ...samples]
	for (const index of iterateIndices(() => values.length)) {
		const value = values[index]
		const guarded = attempt(() => guard(value))
		const audited = attempt(() => compiled.audit(value))
		const explained = attempt(() => compiled.explain(value))
		const parsed = attempt(() => parse(value))
		if (!guarded.success) {
			violations[violations.length] = `guard threw @${String(index)}`
			continue
		}
		const byGuard = guarded.value === true
		const byAudit = audited.success && audited.value.length === 0
		const byReport = explained.success && explained.value.length === 0
		// The soundness question: a certification is a promise that `parse`
		// succeeds, so no certifying door may sit beside a refusing parser.
		if ((byGuard || byAudit || byReport) && !parsed.success) {
			violations[violations.length] = `certified but refused @${String(index)}`
		}
		if (audited.success && byAudit !== byGuard) {
			violations[violations.length] = `L1 @${String(index)}`
		}
		if (explained.success && parsed.success && byReport !== (parsed.value !== undefined)) {
			violations[violations.length] = `L2 @${String(index)}`
		}
		if (parsed.success && parsed.value !== undefined && !guard(parsed.value)) {
			violations[violations.length] = `L3 @${String(index)}`
		}
		if (byGuard && parsed.success && parsed.value === undefined) {
			violations[violations.length] = `L4 @${String(index)}`
		}
		if (byAudit && explained.success && !byReport) {
			violations[violations.length] = `L5 @${String(index)}`
		}
	}
	return violations
}

export function createSubstituteValues(): readonly number[] {
	return [9, 9, 9]
}

export function throwReplacement(): never {
	throw new Error('replaced')
}

/** Returns the first callback argument unchanged. */
export function returnArgument<T>(value: T): T {
	return value
}

export function throwClock(): never {
	throw new Error('clock')
}

export function appendDrift(
	door: readonly [string, () => unknown, unknown],
	label: string,
	drift: string[],
): void {
	const outcome = attempt(door[1])
	if (!outcome.success || outcome.value !== door[2]) {
		drift[drift.length] = `${label} at ${door[0]}`
	}
}

export function* readPairs(this: ReadonlyMap<unknown, unknown>): Generator<unknown> {
	for (const entry of Array.from(this.entries())) yield [entry[0], 1]
}

export async function readUnpinnedModule() {
	const genuine = Reflect.defineProperty

	const original = captured.descriptor(Reflect, 'defineProperty')
	if (original === undefined) throw new Error('Reflect.defineProperty descriptor is absent')
	captured.define(Reflect, 'defineProperty', {
		...original,
		value: function (target: object, key: PropertyKey, descriptor: PropertyDescriptor): boolean {
			return key === 'constructor' && descriptor.writable === false
				? true
				: genuine(target, key, descriptor)
		},
	})
	try {
		vi.resetModules()
		const loaded: Promise<unknown> = import('../src/core/errors.js')
		return await loaded.then(
			() => ({ success: true }),
			(error: unknown) => ({ success: false, error }),
		)
	} finally {
		captured.define(Reflect, 'defineProperty', original)
		vi.resetModules()
	}
}

export class ReachableVocabulary {
	readonly #members: Set<unknown>

	constructor(values: readonly unknown[]) {
		this.#members = new Set(values)
	}

	has(value: unknown): boolean {
		return this.#members.has(value)
	}
}

export function walkUnbounded(root: object): number {
	const active = new WeakSet<object>()
	const pending: object[] = [root]
	const visits = new ObservationCounter()
	while (pending.length > 0) {
		const node = pending.pop()
		if (node === undefined) continue
		if (active.has(node)) continue
		active.add(node)
		visits.increment()
		for (const value of Object.values(node)) {
			if (typeof value === 'object' && value !== null) pending[pending.length] = value
		}
	}
	return visits.value
}

export function buildCycle(cyclicFirst: boolean): JSONSchema {
	const cyclic: JSONSchema = { type: 'object' }
	const wrapper: JSONSchema = { type: 'array', items: cyclic }
	// Only the back edge needs reflection: everything else is expressible,
	// and `properties` cannot name `wrapper` until `wrapper` names `cyclic`.
	Reflect.set(cyclic, 'properties', { q: wrapper })
	Reflect.set(cyclic, 'required', ['q'])
	const plain: JSONSchema = {
		type: 'object',
		properties: { q: wrapper },
		required: ['q'],
	}
	const properties = cyclicFirst ? { a: cyclic, b: plain } : { a: plain, b: cyclic }
	return { type: 'object', properties, required: ['a', 'b'] }
}

export class JSONExample {
	readonly value = 1
}

export function readNumber(): number {
	return 1
}

export async function resolveNumber(): Promise<number> {
	return 1
}

export async function resolveIdentity(value: unknown): Promise<unknown> {
	return value
}

export function createPromise(): Promise<number> {
	return Promise.resolve(1)
}

export function* generateNumber(): Generator<number, void, unknown> {
	yield 1
}

export function* generateIdentity(value: unknown): Generator<unknown, void, unknown> {
	yield value
}

export async function* generateAsyncNumber(): AsyncGenerator<number, void, unknown> {
	yield 1
}

export async function* generateAsyncIdentity(
	value: unknown,
): AsyncGenerator<unknown, void, unknown> {
	yield value
}

export function createAsyncLeaf() {
	return async () => 1
}

export class DetailedContractError extends ContractError {
	override readonly name = 'DetailedContractError'
}

/** Pairs one combinator guard and one input with the answer the guard gives that input. */
export interface CombinatorWalk {
	/** Names the guard and the step at which the input fails, for an assertion message. */
	readonly label: string
	/** The guard a container combinator built. */
	readonly guard: (value: unknown) => boolean
	/** The value the guard checks. */
	readonly input: unknown
	/** The answer the guard gives the input. */
	readonly answer: boolean
}

/**
 * Lists one accepted input and one input failing at the first, a middle, and the last
 * step of each container combinator's walk.
 *
 * @remarks
 * Every array is canonical, holding index keys and `length` only, so `readArrayEntries`
 * takes its canonical pass. `recordOf` carries both of its walks: a declared key whose
 * value fails, and an own key it does not declare.
 */
export const COMBINATOR_WALKS: readonly CombinatorWalk[] = Object.freeze([
	{ label: 'arrayOf accept', guard: arrayOf(isString), input: ['a', 'b', 'c'], answer: true },
	{ label: 'arrayOf first', guard: arrayOf(isString), input: [1, 'b', 'c'], answer: false },
	{ label: 'arrayOf middle', guard: arrayOf(isString), input: ['a', 1, 'c'], answer: false },
	{ label: 'arrayOf last', guard: arrayOf(isString), input: ['a', 'b', 1], answer: false },
	{
		label: 'tupleOf accept',
		guard: tupleOf(isString, isString, isString),
		input: ['a', 'b', 'c'],
		answer: true,
	},
	{
		label: 'tupleOf first',
		guard: tupleOf(isString, isString, isString),
		input: [1, 'b', 'c'],
		answer: false,
	},
	{
		label: 'tupleOf middle',
		guard: tupleOf(isString, isString, isString),
		input: ['a', 1, 'c'],
		answer: false,
	},
	{
		label: 'tupleOf last',
		guard: tupleOf(isString, isString, isString),
		input: ['a', 'b', 1],
		answer: false,
	},
	{ label: 'setOf accept', guard: setOf(isString), input: new Set(['a', 'b', 'c']), answer: true },
	{ label: 'setOf first', guard: setOf(isString), input: new Set([1, 'b', 'c']), answer: false },
	{ label: 'setOf middle', guard: setOf(isString), input: new Set(['a', 1, 'c']), answer: false },
	{ label: 'setOf last', guard: setOf(isString), input: new Set(['a', 'b', 1]), answer: false },
	{
		label: 'mapOf accept',
		guard: mapOf(isString, isNumber),
		input: new Map([
			['a', 1],
			['b', 2],
			['c', 3],
		]),
		answer: true,
	},
	{
		label: 'mapOf first',
		guard: mapOf(isString, isNumber),
		input: new Map<unknown, unknown>([
			[1, 1],
			['b', 2],
			['c', 3],
		]),
		answer: false,
	},
	{
		label: 'mapOf middle',
		guard: mapOf(isString, isNumber),
		input: new Map<unknown, unknown>([
			['a', 1],
			['b', 'x'],
			['c', 3],
		]),
		answer: false,
	},
	{
		label: 'mapOf last',
		guard: mapOf(isString, isNumber),
		input: new Map<unknown, unknown>([
			['a', 1],
			['b', 2],
			['c', 'x'],
		]),
		answer: false,
	},
	{
		label: 'recordOf accept',
		guard: recordOf({ a: isString, b: isString, c: isString }),
		input: { a: 'x', b: 'y', c: 'z' },
		answer: true,
	},
	{
		label: 'recordOf key first',
		guard: recordOf({ a: isString, b: isString, c: isString }),
		input: { a: 1, b: 'y', c: 'z' },
		answer: false,
	},
	{
		label: 'recordOf key middle',
		guard: recordOf({ a: isString, b: isString, c: isString }),
		input: { a: 'x', b: 1, c: 'z' },
		answer: false,
	},
	{
		label: 'recordOf key last',
		guard: recordOf({ a: isString, b: isString, c: isString }),
		input: { a: 'x', b: 'y', c: 1 },
		answer: false,
	},
	{
		label: 'recordOf extra first',
		guard: recordOf({ a: isString, b: isString, c: isString }),
		input: { z: 'w', a: 'x', b: 'y', c: 'z' },
		answer: false,
	},
	{
		label: 'recordOf extra middle',
		guard: recordOf({ a: isString, b: isString, c: isString }),
		input: { a: 'x', z: 'w', b: 'y', c: 'z' },
		answer: false,
	},
	{
		label: 'recordOf extra last',
		guard: recordOf({ a: isString, b: isString, c: isString }),
		input: { a: 'x', b: 'y', c: 'z', z: 'w' },
		answer: false,
	},
	{
		label: 'objectOf accept',
		guard: objectOf({ a: isString, b: isString, c: isString }),
		input: { a: 'x', b: 'y', c: 'z' },
		answer: true,
	},
	{
		label: 'objectOf first',
		guard: objectOf({ a: isString, b: isString, c: isString }),
		input: { a: 1, b: 'y', c: 'z' },
		answer: false,
	},
	{
		label: 'objectOf middle',
		guard: objectOf({ a: isString, b: isString, c: isString }),
		input: { a: 'x', b: 1, c: 'z' },
		answer: false,
	},
	{
		label: 'objectOf last',
		guard: objectOf({ a: isString, b: isString, c: isString }),
		input: { a: 'x', b: 'y', c: 1 },
		answer: false,
	},
])

/** Pairs a guard shape of string keys with a record holding exactly those keys. */
export interface StringRecordFixture {
	/** One declared key per record key, each checked by the supplied guard. */
	readonly shape: GuardsShape
	/** A frozen plain record of string values under the declared keys. */
	readonly record: Readonly<Record<string, string>>
}

/**
 * Builds a frozen dense array of distinct strings.
 *
 * @param size - The element count
 * @returns The frozen array
 *
 * @example
 * ```ts
 * buildStringArray(2) // ['entry0', 'entry1']
 * ```
 */
export function buildStringArray(size: number): readonly string[] {
	return Object.freeze(Array.from({ length: size }, (_, index) => `entry${String(index)}`))
}

/**
 * Builds a guard shape of string keys and a frozen record holding exactly those keys.
 *
 * @remarks
 * The guard is a parameter, so a bench builds the shape from the guard of the build it
 * loaded rather than from this module's own import.
 *
 * @param size - The key count
 * @param guard - The guard each declared key carries
 * @returns The shape and the record
 *
 * @example
 * ```ts
 * buildStringRecord(1, isString) // { shape: { field0: isString }, record: { field0: 'value0' } }
 * ```
 */
export function buildStringRecord(size: number, guard: Guard<string>): StringRecordFixture {
	const keys = Array.from({ length: size }, (_, index) => `field${String(index)}`)
	return Object.freeze({
		shape: Object.freeze(Object.fromEntries(keys.map((key) => [key, guard]))),
		record: Object.freeze(
			Object.fromEntries(keys.map((key, index) => [key, `value${String(index)}`])),
		),
	})
}

/**
 * Builds a frozen pool of small records with a tag array, some failing their check.
 *
 * @remarks
 * Each record holds `id`, `title`, `state`, `model`, and `tags`, the size of the records
 * the fleet's guards check most, with 1 to 16 tags. Of every 8 records, the sixth holds a
 * numeric `id`, which fails at the first declared key; the seventh a numeric `state`,
 * which fails at a middle one; and the eighth a numeric last tag, which fails at the last
 * step of the last declared key.
 *
 * @param size - The record count
 * @returns The frozen pool, each record and tag array frozen
 *
 * @example
 * ```ts
 * buildRecordPool(1) // [{ id: 'record0', title: 'title0', state: 'open', model: 'small', tags: ['tag0'] }]
 * ```
 */
export function buildRecordPool(size: number): ReadonlyArray<Readonly<Record<string, unknown>>> {
	return Object.freeze(
		Array.from({ length: size }, (_, index) => {
			const variant = index % 8
			const length = 1 + (index % 16)
			return Object.freeze({
				id: variant === 5 ? index : `record${String(index)}`,
				title: `title${String(index)}`,
				state: variant === 6 ? 0 : 'open',
				model: 'small',
				tags: Object.freeze(
					Array.from({ length }, (_tag, position) =>
						variant === 7 && position === length - 1 ? 0 : `tag${String(position)}`,
					),
				),
			})
		}),
	)
}

/**
 * Builds a frozen pool of accepted judgment-shaped records.
 *
 * @remarks
 * Each record holds `id`, `question`, `model`, 0 to 3 `sources`, `state`, `time`, and an
 * `answer`; every second record also holds `usage`.
 *
 * @param size - The record count
 * @returns The frozen pool, each record and nested value frozen
 *
 * @example
 * ```ts
 * buildJudgmentPool(1)[0]?.id // 'judgment0'
 * ```
 */
export function buildJudgmentPool(size: number): ReadonlyArray<Readonly<Record<string, unknown>>> {
	return Object.freeze(
		Array.from({ length: size }, (_, index) =>
			Object.freeze({
				id: `judgment${String(index)}`,
				question: Object.freeze({ form: 'noul', text: `question${String(index)}` }),
				model: 'judge',
				sources: Object.freeze(
					Array.from({ length: index % 4 }, (_source, position) => `source${String(position)}`),
				),
				state: 'text',
				time: index,
				...(index % 2 === 0 ? { usage: Object.freeze({ input: 64, output: 8 }) } : {}),
				answer: Object.freeze({ form: 'noul', noul: (index % 100) / 100 }),
			}),
		),
	)
}

// === Field defaults
//
// The shapes, samples, and refusals the field-default and strict-conversion proofs
// share. Every shape here carries a default, and each sample is chosen to reach the
// parser's fill, the guard's canonical absence, or a refusal.

/**
 * Builds `optionalShape` options holding one present-but-undefined `default`.
 *
 * @returns The options, carrying the key through reflected mutation
 */
export function createUndefinedDefault(): OptionalShapeOptions {
	const options: OptionalShapeOptions = {}
	Reflect.set(options, 'default', undefined)
	return options
}

/**
 * Lists values that are not JSON, for the doors that refuse them as a default.
 *
 * @returns One value of each kind `isJSONValue` refuses
 */
export function buildNonJSONValues(): readonly unknown[] {
	return [
		Number.NaN,
		Number.POSITIVE_INFINITY,
		new Date(),
		() => 1,
		Symbol('non-JSON'),
		1n,
		buildCyclicRecord(),
		buildCyclicArray(),
		buildSparseArray(),
		createClassInstance(),
	]
}

/**
 * Lists every door that compiles a shape, each driven so its first artifact is built.
 *
 * @param shape - The shape each door compiles
 * @returns The labeled doors
 */
export function listCompilerDoors(
	shape: ContractShape,
): ReadonlyArray<readonly [string, () => unknown]> {
	return [
		['createContract', () => createContract(shape)],
		['compileSchema', () => compileSchema(shape)],
		['compileGuard', () => compileGuard(shape)],
		['compileParser', () => compileParser(shape)],
		['compileAuditor', () => compileAuditor(shape, {})],
		['compileReporter', () => compileReporter(shape, {})],
		['compileGenerator', () => compileGenerator(shape, seededRandom(1))],
		['ContractCompiler.schema', () => new ContractCompiler(shape).schema],
		['ContractCompiler.guard', () => new ContractCompiler(shape).guard],
		['ContractCompiler.parser', () => new ContractCompiler(shape).parser],
		['ContractCompiler.auditor', () => new ContractCompiler(shape).auditor],
		['ContractCompiler.reporter', () => new ContractCompiler(shape).reporter],
		['ContractCompiler.generator', () => new ContractCompiler(shape).generator],
	]
}

/**
 * Builds a restored optional node holding one present-but-undefined `default`.
 *
 * @param inner - The wrapped shape
 * @returns The node, carrying the key through reflected mutation
 */
export function createUndefinedOptional(inner: ContractShape): ContractShape {
	const shape: OptionalShape = { category: 'optional', inner }
	Reflect.set(shape, 'default', undefined)
	return shape
}

/**
 * Lists one labeled shape per position and inner category a default may occupy.
 *
 * @returns The labeled shapes, each holding at least one default
 */
export function buildDefaultedVariations(): ReadonlyArray<readonly [string, ContractShape]> {
	return [
		['a number', objectShape({ a: optionalShape(numberShape(), { default: 3 }) })],
		['zero', objectShape({ a: optionalShape(numberShape(), { default: 0 }) })],
		[
			'a bounded integer beside a required key',
			objectShape({
				a: optionalShape(integerShape({ min: 0, max: 9 }), { default: 3 }),
				b: stringShape(),
			}),
		],
		['a string', objectShape({ a: optionalShape(stringShape({ min: 1 }), { default: 'x' }) })],
		['the empty string', objectShape({ a: optionalShape(stringShape(), { default: '' }) })],
		['false', objectShape({ a: optionalShape(booleanShape(), { default: false }) })],
		['null', objectShape({ a: optionalShape(nullShape(), { default: null }) })],
		[
			'null on a nullable',
			objectShape({ a: optionalShape(nullableShape(numberShape()), { default: null }) }),
		],
		[
			'a literal',
			objectShape({ a: optionalShape(literalShape(['low', 'high']), { default: 'low' }) }),
		],
		['an array', objectShape({ a: optionalShape(arrayShape(numberShape()), { default: [1, 2] }) })],
		[
			'an object',
			objectShape({
				a: optionalShape(objectShape({ b: numberShape() }), { default: { b: 2 } }),
			}),
		],
		[
			'a nested default',
			objectShape({
				a: optionalShape(objectShape({ b: optionalShape(numberShape(), { default: 1 }) }), {
					default: {},
				}),
			}),
		],
		['a JSON value', objectShape({ a: optionalShape(jsonShape(), { default: { k: [1] } }) })],
		['a raw value', objectShape({ a: optionalShape(rawShape({}), { default: { k: [1] } }) })],
		[
			'a union inner',
			objectShape({ a: optionalShape(unionShape(numberShape(), nullShape()), { default: null }) }),
		],
		[
			'an array ancestor',
			arrayShape(objectShape({ a: optionalShape(numberShape(), { default: 3 }) })),
		],
		[
			'a nullable ancestor',
			nullableShape(objectShape({ a: optionalShape(numberShape(), { default: 3 }) })),
		],
		[
			'an open tail ancestor',
			objectShape(
				{},
				{ additionalProperties: objectShape({ a: optionalShape(numberShape(), { default: 3 }) }) },
			),
		],
	]
}

/**
 * Draws one seeded closed object whose properties mix required keys, bare optional keys, and
 * defaults the inner shape's own generator produced.
 *
 * @param random - The deterministic source
 * @param depth - The object levels left to nest
 * @returns The drawn shape
 */
export function buildDefaultedShape(random: RandomFunction, depth = 2): ContractShape {
	const leaves: readonly ContractShape[] = [
		numberShape({ min: 0, max: 9 }),
		integerShape({ min: -3, max: 3 }),
		stringShape({ min: 1, max: 4 }),
		booleanShape(),
		nullShape(),
		literalShape(['low', 'high', 1]),
		nullableShape(numberShape()),
		arrayShape(stringShape(), { max: 2 }),
		jsonShape(),
	]
	const count = 1 + Math.floor(random() * 3)
	const entries = Array.from({ length: count }, (_entry, index) => {
		const nested = depth > 0 && random() < 0.3
		const inner = nested
			? buildDefaultedShape(random, depth - 1)
			: (leaves[Math.floor(random() * leaves.length)] ?? numberShape())
		const roll = random()
		if (roll < 0.25) return [`k${String(index)}`, inner]
		if (roll < 0.4) return [`k${String(index)}`, optionalShape(inner)]
		const seed = compileWidenedContract(inner).generate(random)
		return [
			`k${String(index)}`,
			isJSONValue(seed) ? optionalShape(inner, { default: seed }) : inner,
		]
	})
	return objectShape(Object.fromEntries(entries))
}

/**
 * Lists the values a defaulted shape's laws are checked over: seeded generated values, each
 * one mutated at every top-level key, and curated absences, near misses, and extras.
 *
 * @param shape - The shape whose generator seeds the samples
 * @returns The sample values
 */
export function buildDefaultCases(shape: ContractShape): readonly unknown[] {
	const contract = compileWidenedContract(shape)
	const generated = [0, 1, 2, 7, 42].flatMap((seed) => {
		const outcome = attempt(() => contract.generate(seededRandom(seed)))
		return outcome.success ? [outcome.value] : []
	})
	const wrong: readonly unknown[] = ['x', '3', 3, -1, 1.5, true, null, [], {}, Number.NaN]
	const mutated = generated.flatMap((value) => {
		if (!isRecord(value)) return []
		const keys = Object.keys(value)
		return [
			{ ...value, undeclared: 1 },
			...keys.flatMap((key) => [
				Object.fromEntries(keys.filter((name) => name !== key).map((name) => [name, value[name]])),
				{ ...value, [key]: undefined },
				...wrong.map((replacement) => ({ ...value, [key]: replacement })),
			]),
		]
	})
	return [
		...generated,
		...mutated,
		{},
		{ a: undefined },
		{ a: 3 },
		{ a: '3' },
		{ a: 'x' },
		{ a: -1 },
		{ a: null },
		{ a: [] },
		{ a: {} },
		{ a: { b: 2 } },
		{ a: { b: 'x' } },
		{ a: {}, b: 'y' },
		{ b: 'y' },
		{ z: 1 },
		{ a: 3, z: 1 },
		{ z: {} },
		{ z: { a: 'x' } },
		[],
		[{}],
		[{ a: undefined }],
		[{ a: 'x' }],
		[{ a: 3, z: 1 }],
	]
}

/**
 * Builds an object schema over the given properties, for the conversion tables.
 *
 * @param properties - The `properties` keyword
 * @returns The schema, with no `additionalProperties`
 */
export function buildObjectSchema(
	properties: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
	return { type: 'object', properties }
}

/**
 * Builds a closed object schema holding one property, for the conversion tables.
 *
 * @param property - The schema of the property `a`
 * @returns The schema
 */
export function closedOf(
	property: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
	return { type: 'object', properties: { a: property }, additionalProperties: false }
}

/**
 * Supplies the keyword that makes a lenient conversion close an object strict conversion closes.
 *
 * @param schema - The schema a strict conversion accepted
 * @returns `additionalProperties: false` for an object node, otherwise nothing
 */
export function buildClosedKeyword(schema: JSONSchema): JSONSchema {
	return schema.type === 'object' ? { additionalProperties: false } : {}
}

/** Lists each schema strict conversion refuses, with the `structure` path it names. */
export const STRICT_SCHEMA_REFUSALS: ReadonlyArray<
	readonly [string, Readonly<Record<string, unknown>>, readonly string[]]
> = Object.freeze([
	['a root type typo', { type: 'strng' }, ['type']],
	['a nested type typo', { type: 'array', items: { type: 'strng' } }, ['items', 'type']],
	[
		'a property type typo',
		buildObjectSchema({ a: { type: 'strng' } }),
		['properties', 'a', 'type'],
	],
	['pattern', { type: 'string', pattern: '^a' }, ['pattern']],
	['format', { type: 'string', format: 'email' }, ['format']],
	['an empty schema', {}, []],
	['a schema with only a description', { description: 'text' }, []],
	['an unsupported keyword', { type: 'string', const: 'x' }, ['const']],
	['nullable', { type: 'string', nullable: true }, ['nullable']],
	['patternProperties', { type: 'object', patternProperties: {} }, ['patternProperties']],
	['propertyNames', { type: 'object', propertyNames: {} }, ['propertyNames']],
	[
		'prefixItems',
		{ type: 'array', prefixItems: [{ type: 'string' }], items: { type: 'number' } },
		['prefixItems'],
	],
	['a true variant', { anyOf: [true, { type: 'string' }] }, ['anyOf', '0']],
	['a false variant', { oneOf: [{ type: 'string' }, false] }, ['oneOf', '1']],
	['a true property schema', buildObjectSchema({ a: true }), ['properties', 'a']],
	['a false property schema', buildObjectSchema({ a: false }), ['properties', 'a']],
	['a false item schema', { type: 'array', items: false }, ['items']],
	['an enum holding an object', { enum: [{ a: 1 }, 'x'] }, ['enum']],
	['an enum holding an array', { enum: [[1], 'x'] }, ['enum']],
	['a reference', { $ref: '#/definitions/x' }, ['$ref']],
	['a composition keyword', { type: 'object', allOf: [] }, ['allOf']],
	['$defs', { type: 'object', $defs: {} }, ['$defs']],
	['definitions', { type: 'object', definitions: {} }, ['definitions']],
	['$anchor', { type: 'string', $anchor: 'x' }, ['$anchor']],
	['$dynamicAnchor', { type: 'string', $dynamicAnchor: 'x' }, ['$dynamicAnchor']],
	['contentEncoding', { type: 'string', contentEncoding: 'base64' }, ['contentEncoding']],
	['contentMediaType', { type: 'string', contentMediaType: 'text/plain' }, ['contentMediaType']],
	['contentSchema', { type: 'string', contentSchema: {} }, ['contentSchema']],
	['discriminator', { type: 'object', discriminator: {} }, ['discriminator']],
	['example', { type: 'string', example: 'x' }, ['example']],
	['a title that is not text', { type: 'string', title: 3 }, ['title']],
	['a $schema that is not text', { type: 'string', $schema: 3 }, ['$schema']],
	['an $id that is not text', { type: 'string', $id: 3 }, ['$id']],
	['a $comment that is not text', { type: 'string', $comment: 3 }, ['$comment']],
	['examples that are not an array', { type: 'string', examples: 'x' }, ['examples']],
	[
		'a deprecated flag that is not a boolean',
		{ type: 'string', deprecated: 'yes' },
		['deprecated'],
	],
	['a readOnly flag that is not a boolean', { type: 'string', readOnly: 1 }, ['readOnly']],
	['a writeOnly flag that is not a boolean', { type: 'string', writeOnly: null }, ['writeOnly']],
	['annotations alone', { title: 'name', $comment: 'text' }, []],
	['a malformed description', { type: 'string', description: 3 }, ['description']],
	['a malformed enum', { enum: 'a' }, ['enum']],
	['an empty enum', { enum: [] }, ['enum']],
	['an enum holding a non-finite number', { enum: [Number.NaN] }, ['enum']],
	['an enum holding a duplicate', { enum: ['a', 'a'] }, ['enum']],
	['an enum its type contradicts', { type: 'number', enum: ['a'] }, ['enum']],
	['a bound beside an enum', { enum: ['a'], minLength: 1 }, ['minLength']],
	['a malformed oneOf', { oneOf: {} }, ['oneOf']],
	['a malformed anyOf', { anyOf: 'a' }, ['anyOf']],
	['an empty oneOf', { oneOf: [] }, ['oneOf']],
	['an empty anyOf', { anyOf: [] }, ['anyOf']],
	['a variant that is not a record', { anyOf: [1] }, ['anyOf', '0']],
	['both union keywords', { anyOf: [{ type: 'string' }], oneOf: [{ type: 'string' }] }, ['anyOf']],
	['a type beside a union', { type: 'string', anyOf: [{ type: 'string' }] }, ['type']],
	['an empty type list', { type: [] }, ['type']],
	['a type list holding a duplicate', { type: ['string', 'string'] }, ['type']],
	['a type list holding a typo', { type: ['string', 'strng'] }, ['type']],
	['a malformed type', { type: 3 }, ['type']],
	['a negative length', { type: 'string', minLength: -1 }, ['minLength']],
	['a fractional length', { type: 'string', maxLength: 1.5 }, ['maxLength']],
	['a text length', { type: 'string', minLength: '1' }, ['minLength']],
	['a contradictory length', { type: 'string', minLength: 5, maxLength: 1 }, ['minLength']],
	['a text range bound', { type: 'number', minimum: '1' }, ['minimum']],
	['a non-finite range bound', { type: 'number', maximum: Infinity }, ['maximum']],
	['a contradictory range', { type: 'number', minimum: 5, maximum: 1 }, ['minimum']],
	['an empty integer range', { type: 'integer', minimum: 1.2, maximum: 1.8 }, ['minimum']],
	[
		'a contradictory item count',
		{ type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 1 },
		['minItems'],
	],
	[
		'a negative item count',
		{ type: 'array', items: { type: 'string' }, minItems: -1 },
		['minItems'],
	],
	['a range on a string', { type: 'string', minimum: 0 }, ['minimum']],
	['a length on a number', { type: 'number', maxLength: 1 }, ['maxLength']],
	['items on a string', { type: 'string', items: { type: 'string' } }, ['items']],
	['properties on a string', { type: 'string', properties: {} }, ['properties']],
	['a bound with no type', { minimum: 0 }, ['minimum']],
	[
		'a required name not in properties',
		{ ...buildObjectSchema({ a: { type: 'string' } }), required: ['b'] },
		['required'],
	],
	['required with no properties', { type: 'object', required: ['a'] }, ['required']],
	['a malformed required', { type: 'object', properties: {}, required: 'a' }, ['required']],
	['a required entry that is not text', { ...buildObjectSchema({}), required: [1] }, ['required']],
	[
		'a duplicate required name',
		{ ...buildObjectSchema({ a: { type: 'string' } }), required: ['a', 'a'] },
		['required'],
	],
	['malformed properties', { type: 'object', properties: [] }, ['properties']],
	['a property that is not a record', buildObjectSchema({ a: 1 }), ['properties', 'a']],
	[
		'a malformed additionalProperties',
		{ type: 'object', additionalProperties: 'no' },
		['additionalProperties'],
	],
	['an array with no items', { type: 'array' }, ['items']],
	['items that are not a record', { type: 'array', items: true }, ['items']],
	['an empty item schema', { type: 'array', items: {} }, ['items']],
	['an empty property schema', buildObjectSchema({ a: {} }), ['properties', 'a']],
	[
		'a nested empty property schema',
		buildObjectSchema({ a: buildObjectSchema({ b: {} }) }),
		['properties', 'a', 'properties', 'b'],
	],
	['an empty tail schema', { type: 'object', additionalProperties: {} }, ['additionalProperties']],
	['an empty variant', { anyOf: [{}] }, ['anyOf', '0']],
	['a default on the root', { type: 'number', default: 3 }, ['default']],
	[
		'a default on items',
		{ type: 'array', items: { type: 'number', default: 3 } },
		['items', 'default'],
	],
	[
		'a default on a required key',
		{ ...buildObjectSchema({ a: { type: 'number', default: 3 } }), required: ['a'] },
		['properties', 'a', 'default'],
	],
	[
		'a default that is not JSON',
		buildObjectSchema({ a: { type: 'number', default: Number.NaN } }),
		['properties', 'a', 'default'],
	],
	[
		'a default its leaf refuses',
		buildObjectSchema({ a: { type: 'number', minimum: 0, default: -5 } }),
		['properties', 'a', 'default'],
	],
])

/** Lists each schema whose `default` the lenient conversion drops. */
export const LENIENT_DEFAULT_DROPS: ReadonlyArray<
	readonly [string, Readonly<Record<string, unknown>>]
> = Object.freeze([
	['a text default on a number', closedOf({ type: 'number', default: 'x' })],
	['a default past a minimum', closedOf({ type: 'number', minimum: 0, default: -5 })],
	['a default past a maximum', closedOf({ type: 'number', maximum: 0, default: 5 })],
	['a fractional default on an integer', closedOf({ type: 'integer', default: 1.5 })],
	['a short default on a string', closedOf({ type: 'string', minLength: 2, default: 'x' })],
	['a long default on a string', closedOf({ type: 'string', maxLength: 1, default: 'xy' })],
	['a number default on a boolean', closedOf({ type: 'boolean', default: 1 })],
	['a default on null', closedOf({ type: 'null', default: 0 })],
	['a default outside an enum', closedOf({ enum: ['a', 'b'], default: 'c' })],
	['an array default', closedOf({ type: 'array', items: { type: 'number' }, default: [1] })],
	['an object default', closedOf({ type: 'object', properties: {}, default: {} })],
	['a default on a widened node', closedOf({ default: 3 })],
	['a default on a union', closedOf({ type: ['number', 'null'], default: 3 })],
	['a non-finite default', closedOf({ type: 'number', default: Number.NaN })],
	['a required key', { ...closedOf({ type: 'number', default: 3 }), required: ['a'] }],
	['an open object', buildObjectSchema({ a: { type: 'number', default: 3 } })],
	[
		'an explicitly open object',
		{ ...buildObjectSchema({ a: { type: 'number', default: 3 } }), additionalProperties: true },
	],
	[
		'an object with a tail',
		{
			...buildObjectSchema({ a: { type: 'number', default: 3 } }),
			additionalProperties: { type: 'string' },
		},
	],
])

// === Foreign schemas
//
// The law the lenient conversion serves: a value a JSON Schema accepts is never refused by the
// shape converted from it, and that shape widens where it cannot express a keyword.

/**
 * Lists a foreign schema with one value, and whether the lenient shape admits that value.
 *
 * @remarks
 * Each row names a form a real schema generator or a hand-written tool emits. A row whose value
 * the schema itself refuses says so in a comment: the lenient shape may widen past such a value,
 * and it may never narrow past one the schema accepts.
 */
export const FOREIGN_SCHEMA_ROWS: ReadonlyArray<
	readonly [string, Readonly<Record<string, unknown>>, unknown, boolean]
> = Object.freeze([
	['anyOf one variant', { anyOf: [{ type: 'string' }] }, 'x', true],
	['anyOf two', { anyOf: [{ type: 'string' }, { type: 'number' }] }, 5, true],
	['anyOf with true', { anyOf: [true, { type: 'string' }] }, 5, true],
	['oneOf one variant', { oneOf: [{ type: 'string' }] }, 'x', true],
	['oneOf with true', { oneOf: [true, { type: 'string' }] }, 5, true],
	[
		'oneOf two pattern strings',
		{
			oneOf: [
				{ type: 'string', pattern: '^a' },
				{ type: 'string', pattern: '^b' },
			],
		},
		'abc',
		true,
	],
	[
		'oneOf two formats',
		{
			oneOf: [
				{ type: 'string', format: 'date' },
				{ type: 'string', format: 'uuid' },
			],
		},
		'2026-11-03',
		true,
	],
	[
		'oneOf const discriminator',
		{
			oneOf: [
				{ type: 'object', properties: { kind: { const: 'a' } }, required: ['kind'] },
				{ type: 'object', properties: { kind: { const: 'b' } }, required: ['kind'] },
			],
		},
		{ kind: 'a' },
		true,
	],
	[
		'oneOf const discriminator with payload',
		{
			oneOf: [
				{
					type: 'object',
					properties: { kind: { const: 'a' }, x: { type: 'string' } },
					required: ['kind'],
				},
				{
					type: 'object',
					properties: { kind: { const: 'b' }, y: { type: 'string' } },
					required: ['kind'],
				},
			],
		},
		{ kind: 'a', x: 's' },
		true,
	],
	[
		'oneOf integers split by multipleOf',
		{
			oneOf: [
				{ type: 'integer', multipleOf: 3 },
				{ type: 'integer', multipleOf: 5 },
			],
		},
		9,
		true,
	],
	[
		'oneOf closed objects by enum',
		{
			oneOf: [
				{
					type: 'object',
					properties: { kind: { enum: ['a'] } },
					required: ['kind'],
					additionalProperties: false,
				},
				{
					type: 'object',
					properties: { kind: { enum: ['b'] } },
					required: ['kind'],
					additionalProperties: false,
				},
			],
		},
		{ kind: 'a' },
		true,
	],
	[
		'allOf at the root',
		{
			allOf: [
				{ type: 'object', properties: { a: { type: 'string' } } },
				{ type: 'object', properties: { b: { type: 'string' } } },
			],
		},
		{ a: 'x', b: 'y' },
		true,
	],
	[
		'allOf beside properties',
		{ type: 'object', properties: { a: { type: 'string' } }, allOf: [{ required: ['a'] }] },
		{ a: 'x' },
		true,
	],
	[
		'a reference on a property',
		{
			type: 'object',
			properties: { a: { $ref: '#/$defs/x' } },
			required: ['a'],
			$defs: { x: { type: 'string' } },
		},
		{ a: 'x' },
		true,
	],
	[
		'a reference at the root',
		{ $ref: '#/$defs/x', $defs: { x: { type: 'object', properties: { a: { type: 'string' } } } } },
		{ a: 'x' },
		true,
	],
	['enum of strings', { type: 'string', enum: ['a', 'b'] }, 'a', true],
	['enum holding null', { enum: ['a', null] }, null, true],
	[
		'nullable enum under a type list',
		{ type: ['string', 'null'], enum: ['a', 'b', null] },
		null,
		true,
	],
	['enum holding an object', { enum: [{ a: 1 }, 'x'] }, { a: 1 }, true],
	['enum holding an array', { enum: [[1, 2], 'x'] }, [1, 2], true],
	['enum of null alone', { enum: [null] }, null, true],
	['const string', { const: 'x' }, 'x', true],
	['const null', { const: null }, null, true],
	['const beside a type', { type: 'string', const: 'x' }, 'x', true],
	['nullable keyword', { type: 'string', nullable: true }, null, true],
	['type list of string and null', { type: ['string', 'null'] }, null, true],
	[
		'type list of object and null',
		{ type: ['object', 'null'], properties: { a: { type: 'string' } } },
		null,
		true,
	],
	['type list of number and string', { type: ['number', 'string'] }, 'x', true],
	[
		'a tuple under items',
		{ type: 'array', items: [{ type: 'string' }, { type: 'number' }] },
		['a', 1],
		true,
	],
	[
		'prefixItems beside items',
		{ type: 'array', prefixItems: [{ type: 'string' }], items: { type: 'number' } },
		['a', 1],
		true,
	],
	[
		'additionalItems',
		{ type: 'array', items: [{ type: 'string' }], additionalItems: { type: 'number' } },
		['a', 1],
		true,
	],
	[
		'additionalProperties as a schema',
		{
			type: 'object',
			properties: { a: { type: 'string' } },
			additionalProperties: { type: 'number' },
		},
		{ a: 'x', b: 1 },
		true,
	],
	[
		'patternProperties on a closed object',
		{
			type: 'object',
			patternProperties: { '^x-': { type: 'string' } },
			additionalProperties: false,
		},
		{ 'x-a': 'b' },
		true,
	],
	[
		'patternProperties beside properties on a closed object',
		{
			type: 'object',
			properties: { a: { type: 'string' } },
			patternProperties: { '^x-': { type: 'string' } },
			additionalProperties: false,
		},
		{ a: 'q', 'x-a': 'b' },
		true,
	],
	[
		'allOf properties on a closed object',
		{
			type: 'object',
			properties: { a: { type: 'string' }, b: {} },
			additionalProperties: false,
			allOf: [{ properties: { b: { type: 'string' } } }],
		},
		{ a: 'q', b: 'r' },
		true,
	],
	[
		'unevaluatedProperties',
		{
			type: 'object',
			allOf: [{ properties: { a: { type: 'string' } } }],
			unevaluatedProperties: false,
		},
		{ a: 'q' },
		true,
	],
	['$defs alone', { type: 'object', $defs: { x: { type: 'string' } } }, {}, true],
	[
		'maxLength over astral characters',
		{ type: 'string', maxLength: 2 },
		'\u{1F600}\u{1F600}',
		true,
	],
	['minLength at its edge', { type: 'string', minLength: 2 }, 'ab', true],
	['integer written with a point', { type: 'integer' }, 1.0, true],
	['integer past the safe range', { type: 'integer' }, 1e21, true],
	['integer past two to the fifty-third', { type: 'integer' }, 2 ** 60, true],
	['exclusiveMinimum', { type: 'number', exclusiveMinimum: 0 }, 1, true],
	['exclusiveMinimum at its bound', { type: 'number', exclusiveMinimum: 0 }, 0, false],
	// The schema refuses this value; dropping a contradictory pair widens past it.
	['a contradictory range', { type: 'integer', minimum: 5, maximum: 1 }, 3, true],
	['a fractional minLength', { type: 'string', minLength: 1.5 }, 'ab', true],
	[
		'a malformed required',
		{ type: 'object', properties: { a: {} }, required: 'a' },
		{ a: 1 },
		true,
	],
	[
		'if and then',
		{ type: 'object', if: { properties: { a: { const: 1 } } }, then: { required: ['b'] } },
		{ a: 2 },
		true,
	],
	['a true property schema', { type: 'object', properties: { a: true } }, { a: 1 }, true],
	// The schema refuses this value; a boolean property schema widens past it.
	['a false property schema', { type: 'object', properties: { a: false } }, { a: 1 }, true],
	['the empty schema', {}, { a: 1 }, true],
	[
		'typeless properties given a number',
		{ properties: { a: { type: 'string' } }, required: ['a'] },
		5,
		true,
	],
	[
		'typeless properties given a string',
		{ properties: { a: { type: 'string' } }, required: ['a'] },
		'x',
		true,
	],
	[
		'typeless properties given an array',
		{ properties: { a: { type: 'string' } }, required: ['a'] },
		[1],
		true,
	],
	[
		'typeless properties given null',
		{ properties: { a: { type: 'string' } }, required: ['a'] },
		null,
		true,
	],
	[
		'typeless properties given a matching object',
		{ properties: { a: { type: 'string' } }, required: ['a'] },
		{ a: 'x' },
		true,
	],
	['a number property', { type: 'object', properties: { n: { type: 'number' } } }, { n: 5 }, true],
	[
		'extras on an open object',
		{ type: 'object', properties: { a: { type: 'string' } } },
		{ a: 'x', b: 1 },
		true,
	],
	[
		'anyOf of a closed object and an open one',
		{
			anyOf: [
				{ type: 'object', properties: { a: { type: 'string' } }, additionalProperties: false },
				{ type: 'object', properties: { a: { type: 'string' } } },
			],
		},
		{ a: 'x', z: 1 },
		true,
	],
	[
		'a nested anyOf of a closed object and an open one',
		{
			type: 'object',
			properties: {
				f: {
					anyOf: [
						{
							type: 'object',
							properties: { p: { type: 'string' } },
							required: ['p'],
							additionalProperties: false,
						},
						{ type: 'object', properties: { q: { type: 'string' } }, required: ['q'] },
					],
				},
			},
		},
		{ f: { q: 'x', z: 1 } },
		true,
	],
	[
		'an optional nullable from zod',
		{
			type: 'object',
			properties: { f: { anyOf: [{ type: 'string' }, { type: 'null' }] } },
			additionalProperties: false,
		},
		{ f: null },
		true,
	],
	// These three the schema refuses, and the shape refuses them too, so a row can fail.
	[
		'null on a string property',
		{ type: 'object', properties: { a: { type: 'string' } }, additionalProperties: false },
		{ a: null },
		false,
	],
	['an object for a string', { type: 'string' }, {}, false],
	[
		'a missing required key',
		{ type: 'object', properties: { a: { type: 'string' } }, required: ['a'] },
		{},
		false,
	],
])

/**
 * Builds an object schema of `outer` object properties holding `inner` string properties.
 *
 * @param outer - The number of object properties
 * @param inner - The number of string properties under each
 * @returns The schema, sharing no node
 */
export function buildWideSchema(outer: number, inner: number): Readonly<Record<string, unknown>> {
	return {
		type: 'object',
		properties: Object.fromEntries(
			Array.from({ length: outer }, (_outer, row) => [
				`k${String(row)}`,
				{
					type: 'object',
					properties: Object.fromEntries(
						Array.from({ length: inner }, (_inner, column) => [
							`p${String(column)}`,
							{ type: 'string' },
						]),
					),
				},
			]),
		),
	}
}

/**
 * Builds an object schema whose `outer` properties all hold one shared object schema.
 *
 * @param outer - The number of properties sharing the node
 * @param inner - The number of string properties on the shared node
 * @returns The schema, holding `inner + 1` distinct nodes below its root
 */
export function buildSharedSchema(outer: number, inner: number): Readonly<Record<string, unknown>> {
	const shared = {
		type: 'object',
		properties: Object.fromEntries(
			Array.from({ length: inner }, (_inner, column) => [`p${String(column)}`, { type: 'string' }]),
		),
	}
	return {
		type: 'object',
		properties: Object.fromEntries(
			Array.from({ length: outer }, (_outer, row) => [`k${String(row)}`, shared]),
		),
	}
}

/** Lists every annotation a strict conversion accepts, each with a value of its domain. */
export const STRICT_SCHEMA_ANNOTATIONS: ReadonlyArray<readonly [string, unknown]> = Object.freeze([
	['title', 'name'],
	['description', 'text'],
	['$schema', 'https://json-schema.org/draft/2020-12/schema'],
	['$id', 'https://example.com/schema'],
	['$comment', 'text'],
	['examples', ['x']],
	['deprecated', true],
	['readOnly', false],
	['writeOnly', true],
])

// === Code points

/** Spells one astral character, which is one code point and two UTF-16 code units. */
export const ASTRAL = '\u{1F600}'

/**
 * Draws a seeded string over ASCII, astral characters, and both lone surrogates.
 *
 * @param seed - The seed for the deterministic source
 * @returns The drawn string
 */
export function buildSurrogateText(seed: number): string {
	const random = seededRandom(seed)
	const alphabet: readonly string[] = ['a', ASTRAL, '\uD83D', '\uDE00']
	const length = Math.floor(random() * 9)
	return Array.from({ length }, () => alphabet[Math.floor(random() * alphabet.length)] ?? 'a').join(
		'',
	)
}

/**
 * Reads one index below a limit from a random source.
 *
 * @param random - The source
 * @param limit - The exclusive bound
 * @returns The index
 *
 * @example
 * ```ts
 * readPick(seededRandom(1), 4)
 * ```
 */
export function readPick(random: RandomFunction, limit: number): number {
	return Math.floor(random() * limit)
}

/** Represents one generated union, the values it is asked about, and when an arm answers. */
export interface DiscriminatedCaseInterface {
	/** What the union was generated with. */
	readonly label: string
	/** The union, possibly below a wrapper. */
	readonly shape: ContractShape
	/** The values to ask about. */
	readonly values: readonly unknown[]
	/** Whether exactly one arm holds this value's literal, so that arm answers. */
	readonly discriminated: (value: unknown) => boolean
}

/**
 * Generates unions over object arms, with overlapping literals, non-object arms, and nesting.
 *
 * @remarks
 * Each arm's literals come from a small pool, so some arms overlap, and each union is
 * asked about the valid, repairable, and wrong values of every arm, plus values with no
 * discriminator. `discriminated` is computed from the arm literals, by a second route
 * from the one the compiler takes.
 *
 * @param seed - The generator's seed
 * @returns The generated cases
 *
 * @example
 * ```ts
 * const cases = buildDiscriminatedCases(11)
 * ```
 */
export function buildDiscriminatedCases(seed: number): readonly DiscriminatedCaseInterface[] {
	const random = seededRandom(seed)
	const pool: readonly LiteralValue[] = ['a', 'b', 'c', 'd', 1, 2, true]
	return Array.from({ length: 60 }, (_row, row) => {
		const count = 2 + readPick(random, 7)
		const lists = Array.from({ length: count }, () =>
			Array.from(
				new Set(
					Array.from(
						{ length: 1 + readPick(random, 2) },
						() => pool[readPick(random, pool.length)] ?? 'a',
					),
				),
			),
		)
		const arms: ContractShape[] = lists.map((literals, arm) =>
			objectShape({
				kind: literalShape(literals),
				...(arm % 2 === 0 ? { n: numberShape({ min: 0 }) } : { s: stringShape({ min: 1 }) }),
				...(arm % 3 === 0 ? { maybe: optionalShape(booleanShape()) } : {}),
			}),
		)
		const mixed = readPick(random, 5) === 0
		const nested = readPick(random, 5) === 0
		const members: readonly ContractShape[] = mixed
			? [...arms, stringShape()]
			: nested
				? [...arms.slice(1), unionShape(arms[0] ?? nullShape(), nullShape())]
				: arms
		const exclusive = !mixed && !nested && readPick(random, 3) === 0
		const union = exclusive ? oneOfShape(...members) : unionShape(...members)
		const shape = readPick(random, 4) === 0 ? objectShape({ slot: union }) : union
		const inSlot = shape.category === 'object'
		const values = lists.flatMap((literals, arm) =>
			literals.flatMap((literal) => [
				{ kind: literal, n: 1 },
				{ kind: literal, n: '1' },
				{ kind: literal, n: 'no' },
				{ kind: literal, n: -1 },
				{ kind: literal, s: 'x' },
				{ kind: literal, s: 5 },
				{ kind: literal, s: '' },
				{ kind: literal, n: 1, maybe: 'yes' },
				{ kind: literal, n: 1, s: 'x', extra: arm },
			]),
		)
		const asked: readonly unknown[] = [
			...values,
			{ kind: 'absent from every arm' },
			{ n: 1 },
			{ s: 'x' },
			{},
			null,
			5,
			'text',
			[],
		]
		return {
			label: `row ${String(row)}: ${String(count)} arms${mixed ? ', mixed' : ''}${nested ? ', nested' : ''}${exclusive ? ', oneOf' : ''}`,
			shape,
			values: inSlot ? asked.map((value) => ({ slot: value })) : asked,
			discriminated: (value: unknown): boolean => {
				if (mixed || nested || !isRecord(value)) return false
				const held = inSlot ? value.slot : value
				if (!isRecord(held) || !Object.hasOwn(held, 'kind')) return false
				return (
					lists.filter((literals) => literals.some((entry) => entry === held.kind)).length === 1
				)
			},
		}
	})
}

/** Draws a bounded contract composition from the law corpus seed. */
export function drawLawShape(
	random: RandomFunction,
	depth: number,
	category = Math.floor(random() * (depth > 0 ? 18 : 8)),
): ContractShape {
	const min = Math.floor(random() * 4)
	const max = min + Math.floor(random() * 4)
	const bounds = random() < 0.3 ? { min } : random() < 0.5 ? { max } : { min, max }
	switch (category) {
		case 0:
			return stringShape(bounds)
		case 1:
			return numberShape({ min: min - 3.5, max: max + 0.5 })
		case 2:
			return integerShape({ min: min - 3, max })
		case 3:
			return booleanShape()
		case 4:
			return nullShape()
		case 5:
			return literalShape(random() < 0.5 ? [0, '0', false] : ['', 'a', -1])
		case 6:
			return jsonShape()
		case 7:
			return shapeShape()
		case 8:
			return arrayShape(drawLawShape(random, depth - 1), bounds)
		case 9:
			return objectShape({ a: drawLawShape(random, depth - 1) })
		case 10:
			return objectShape({ a: drawLawShape(random, depth - 1) }, { additionalProperties: true })
		case 11:
			return recordShape(drawLawShape(random, depth - 1))
		case 12:
			return nullableShape(drawLawShape(random, depth - 1))
		case 13:
			return unionShape(drawLawShape(random, depth - 1), drawLawShape(random, depth - 1))
		case 14:
			return oneOfShape(drawLawShape(random, depth - 1), drawLawShape(random, depth - 1))
		case 15:
			return unionShape(
				objectShape({ tag: literalShape(['a']), a: drawLawShape(random, depth - 1) }),
				objectShape({ tag: literalShape(['b']), a: drawLawShape(random, depth - 1) }),
			)
		case 16:
			return objectShape({
				a: optionalShape(drawLawShape(random, depth - 1)),
				b:
					depth === 3
						? optionalShape(integerShape({ min: 0, max: 3 }), { default: min })
						: optionalShape(integerShape({ min: 0, max: 3 })),
			})
		default:
			return rawShape({ type: 'string', minLength: min, maxLength: max })
	}
}

/** Builds stable edge values for artifact agreement. */
export function buildLawEdges(): readonly unknown[] {
	const cycle: Record<string, unknown> = {}
	cycle.a = cycle
	return [
		undefined,
		null,
		NaN,
		Infinity,
		-Infinity,
		-0,
		0,
		-1,
		1,
		2,
		3,
		4,
		5,
		6,
		7,
		0.5,
		'',
		' ',
		' a ',
		'0',
		'3',
		'true',
		true,
		false,
		[],
		[undefined],
		[0],
		{},
		{ a: undefined },
		{ a: '3' },
		{ tag: 'a', a: '3' },
		new Date(0),
		cycle,
		{ category: 'number' },
		Object.defineProperty({ category: 'number' }, 'min', { value: 'low', enumerable: false }),
	]
}

/** Perturbs generated values through missing, extra, and wrong-typed fields. */
export function perturbLawValue(value: unknown): readonly unknown[] {
	if (typeof value === 'number') return [String(value), value - 1, value + 1, NaN]
	if (typeof value === 'string') return [` ${value} `, '', `${value}x`]
	if (Array.isArray(value))
		return [
			[],
			[...value, undefined],
			value.slice(1),
			...buildLawEdges()
				.slice(0, 10)
				.map((entry) => [entry, ...value.slice(1)]),
		]
	if (isRecord(value))
		return [
			{ ...value, extra: 0 },
			...Object.keys(value).flatMap((key) => [
				Object.fromEntries(Object.entries(value).filter(([name]) => name !== key)),
				...buildLawEdges().map((entry) => ({ ...value, [key]: entry })),
			]),
		]
	return []
}

/** Builds the extended union and refinement corpus for one seed. */
export function buildLawShapes(seed: number): readonly ContractShape[] {
	const random = seededRandom(seed)
	const number = numberShape(random() < 0.5 ? { min: -random() } : { max: random() })
	const text = stringShape({ pattern: random() < 0.5 ? /^a*$/ : /a/, min: 0, max: 3 })
	return [
		number,
		text,
		oneOfShape(
			shapeShape(),
			objectShape({ category: stringShape() }, { additionalProperties: random() < 0.5 }),
		),
		oneOfShape(objectShape({ a: optionalShape(numberShape()) }), objectShape({ a: numberShape() })),
		oneOfShape(
			objectShape({ tag: literalShape(['a']), a: number }),
			objectShape({ tag: literalShape(['b']), a: text }),
		),
		objectShape({ a: optionalShape(stringShape(), { default: random() < 0.5 ? '' : 'a' }) }),
		objectShape({ a: number }, { additionalProperties: text }),
	]
}

/** Lists the strings a date string shape admits: an ordinary date, leap days, and the year bounds. */
export const DATE_ADMITTED: readonly string[] = Object.freeze([
	'2026-11-10',
	'2024-02-29',
	'2000-02-29',
	'0000-02-29',
	'9999-12-31',
])

/** Lists the values a date string shape refuses, each labelled with the defect it carries. */
export const DATE_REFUSED: ReadonlyArray<readonly [string, unknown]> = Object.freeze([
	['a leap day in a common year', '2026-02-29'],
	['a leap day in a century year', '1900-02-29'],
	['a 30th of February', '2026-02-30'],
	['a 13th month', '2026-13-01'],
	['a zeroth month', '2026-00-10'],
	['a one-digit month', '2026-1-10'],
	['a two-digit year', '26-01-10'],
	['a date-time', '2026-01-10T00:00:00Z'],
	['a leading space', ' 2026-01-10'],
	['a trailing space', '2026-01-10 '],
	['the empty string', ''],
	['a 5-digit year', '12026-01-10'],
	['a plus-signed year', '+02026-01-10'],
	['a minus-signed year', '-0001-01-10'],
	['fullwidth digits', '\uFF12\uFF10\uFF12\uFF16-\uFF10\uFF11-\uFF11\uFF10'],
	['Arabic-Indic digits', '\u0662\u0660\u0662\u0666-\u0660\u0661-\u0661\u0660'],
	['non-breaking hyphens', '2026\u201101\u201110'],
	['a leading zero-width space', '\u200B2026-01-10'],
	['a trailing zero-width space', '2026-01-10\u200B'],
	['a leading byte order mark', '\uFEFF2026-01-10'],
	['a trailing line feed', '2026-01-10\n'],
	['a number', 20260110],
	['a Date', new Date('2026-01-10T00:00:00Z')],
])

/** Lists the seeds the date generator proofs draw from. */
export const DATE_SEEDS: readonly number[] = Object.freeze([1, 7, 42, 2026])

// === Option doors

/** Declares how one public function takes an options record, and every key it reads. */
export interface OptionDoor {
	/** Holds the arguments the door builds from, with a placeholder at the options position. */
	readonly args: readonly unknown[]
	/** Names the argument position of the options record. */
	readonly position: number
	/** Holds a valid value for every key the door reads, in the order its refusal lists them. */
	readonly options: Readonly<Record<string, unknown>>
	/** Names the shape label a refusal carries in its context. */
	readonly shape: string
}

/**
 * Lists every public function that takes an options record under the refusal of an unread key.
 *
 * @remarks
 * Each `options` record satisfies the door's options type with every key required, so a key the
 * type gains and the table lacks stops compiling.
 */
export const OPTION_DOORS: Readonly<Record<string, OptionDoor>> = Object.freeze({
	stringShape: {
		args: [undefined],
		position: 0,
		options: {
			min: 0,
			max: 80,
			pattern: /^[A-Z]/,
			date: false,
			description: 'Display name',
		} satisfies Required<StringShapeOptions>,
		shape: 'string',
	},
	numberShape: {
		args: [undefined],
		position: 0,
		options: {
			min: 0,
			over: -1,
			max: 120,
			under: 121,
			integer: false,
			description: 'Age in years',
		} satisfies Required<NumberShapeOptions>,
		shape: 'number',
	},
	integerShape: {
		args: [undefined],
		position: 0,
		options: {
			min: 0,
			over: -1,
			max: 120,
			under: 121,
			description: 'Age in years',
		} satisfies Required<Omit<NumberShapeOptions, 'integer'>>,
		shape: 'integer',
	},
	dateShape: {
		args: [undefined],
		position: 0,
		options: {
			min: 10,
			max: 10,
			description: 'Check-in day',
		} satisfies Required<Omit<StringShapeOptions, 'date' | 'pattern'>>,
		shape: 'string',
	},
	booleanShape: {
		args: [undefined],
		position: 0,
		options: {
			description: 'Whether the account is active',
		} satisfies Required<BooleanShapeOptions>,
		shape: 'boolean',
	},
	nullShape: {
		args: [undefined],
		position: 0,
		options: { description: 'No middle name' } satisfies Required<NullShapeOptions>,
		shape: 'null',
	},
	literalShape: {
		args: [['admin', 'member'], undefined],
		position: 1,
		options: { description: 'Account role' } satisfies Required<LiteralShapeOptions>,
		shape: 'literal',
	},
	arrayShape: {
		args: [{ category: 'string' }, undefined],
		position: 1,
		options: { min: 0, max: 10, description: 'Tags' } satisfies Required<ArrayShapeOptions>,
		shape: 'array',
	},
	objectShape: {
		args: [{}, undefined],
		position: 1,
		options: {
			additionalProperties: true,
			description: 'Profile',
		} satisfies Required<ObjectShapeOptions<true>>,
		shape: 'object',
	},
	recordShape: {
		args: [{ category: 'number' }, undefined],
		position: 1,
		options: { description: 'Scores by player' } satisfies Required<RecordShapeOptions>,
		shape: 'object',
	},
	optionalShape: {
		args: [{ category: 'number', integer: true }, undefined],
		position: 1,
		options: { default: 3 } satisfies Required<OptionalShapeOptions>,
		shape: 'optional',
	},
	jsonShape: {
		args: [undefined],
		position: 0,
		options: { description: 'Webhook body' } satisfies Required<JSONShapeOptions>,
		shape: 'json',
	},
	shapeShape: {
		args: [undefined],
		position: 0,
		options: { description: 'Form definition' } satisfies Required<ShapeShapeOptions>,
		shape: 'shape',
	},
	functionShape: {
		args: [undefined],
		position: 0,
		options: { description: 'Upgrade callback' } satisfies Required<FunctionShapeOptions>,
		shape: 'function',
	},
	undefinedShape: {
		args: [undefined],
		position: 0,
		options: { description: 'No limit set' } satisfies Required<UndefinedShapeOptions>,
		shape: 'undefined',
	},
	interfaceShape: {
		args: [{ get: { category: 'function' } }, undefined],
		position: 1,
		options: { description: 'Session store' } satisfies Required<InterfaceShapeOptions>,
		shape: 'interface',
	},
	schemaToShape: {
		args: [{ type: 'string' }, undefined],
		position: 1,
		options: { strict: true } satisfies Required<SchemaToShapeOptions>,
		shape: 'schema',
	},
	stringOf: {
		args: [undefined],
		position: 0,
		options: { min: 1, max: 32, pattern: /^[a-z-]+$/ } satisfies Required<StringGuardOptions>,
		shape: 'string',
	},
	valueToSchema: {
		args: [{ id: 1, name: 'Ada' }, undefined],
		position: 1,
		options: {
			limits: { depth: 4, properties: 16 },
			closed: true,
			format: false,
			enum: false,
		} satisfies Required<ValueToSchemaOptions>,
		shape: 'schema',
	},
	samplesToSchema: {
		args: [[{ id: 1 }, { id: 2, name: 'Ada' }], undefined],
		position: 1,
		options: {
			limits: { depth: 4, properties: 16 },
			closed: true,
			format: false,
			enum: false,
		} satisfies Required<ValueToSchemaOptions>,
		shape: 'schema',
	},
	describeFaults: {
		args: [[{ reason: 'missing', path: ['age'], expected: 'number' }], undefined, undefined],
		position: 2,
		options: { limit: 256 } satisfies Required<FaultTextOptions>,
		shape: 'fault',
	},
})

/** Lists the barrel's `*Shape` functions that take no options record. */
export const OPTIONLESS_SHAPE_DOORS: readonly string[] = Object.freeze([
	'auditFaultShape',
	'cloneShape',
	'nullableShape',
	'oneOfShape',
	'ownShape',
	'rawShape',
	'readGuardShape',
	'unionShape',
	'validateShape',
])

/** Lists the functions outside the `*Shape` population that refuse an unread option key. */
export const OPTION_FUNCTIONS: readonly string[] = Object.freeze([
	'stringOf',
	'valueToSchema',
	'samplesToSchema',
	'describeFaults',
])

/**
 * Calls one {@link OPTION_DOORS} entry through the barrel with an options record in place.
 *
 * @param name - The door's export name
 * @param options - The value placed at the door's options position
 * @returns What the door returns
 */
export function callOptionDoor(name: string, options: unknown): unknown {
	const door = OPTION_DOORS[name]
	const run: unknown = Reflect.get(core, name)
	if (door === undefined || typeof run !== 'function') {
		throw new Error(`No option door is declared for ${name}`)
	}
	const args = [...door.args]
	args[door.position] = options
	return Reflect.apply(run, undefined, args)
}

// === Exclusive number bounds

/**
 * Lists a number shape's options, one value, and the exclusive bound that value violates.
 *
 * @remarks
 * Each bound meets the value at itself, at the next representable number inside it, and at the
 * signed zero beside it. A row whose value the shape admits names no bound.
 */
export const NUMBER_BOUNDARY_ROWS: ReadonlyArray<
	readonly [string, NumberShapeOptions, number, 'over' | 'under' | undefined]
> = Object.freeze([
	['over 0 at 0', { over: 0 }, 0, 'over'],
	['over 0 at -0', { over: 0 }, -0, 'over'],
	['over 0 at the next number above it', { over: 0 }, Number.MIN_VALUE, undefined],
	['over 0 below it', { over: 0 }, -Number.MIN_VALUE, 'over'],
	['under 0 at 0', { under: 0 }, 0, 'under'],
	['under 0 at -0', { under: 0 }, -0, 'under'],
	['under 0 at the next number below it', { under: 0 }, -Number.MIN_VALUE, undefined],
	['under 0 above it', { under: 0 }, Number.MIN_VALUE, 'under'],
	['over 1 at 1', { over: 1, under: 2 }, 1, 'over'],
	['over 1 at the next number above it', { over: 1, under: 2 }, 1 + Number.EPSILON, undefined],
	['under 2 at the next number below it', { over: 1, under: 2 }, 2 - Number.EPSILON, undefined],
	['under 2 at 2', { over: 1, under: 2 }, 2, 'under'],
	['an integer over 0 at 0', { over: 0, under: 3, integer: true }, 0, 'over'],
	['an integer over 0 at 1', { over: 0, under: 3, integer: true }, 1, undefined],
	['an integer under 3 at 2', { over: 0, under: 3, integer: true }, 2, undefined],
	['an integer under 3 at 3', { over: 0, under: 3, integer: true }, 3, 'under'],
	['min 0 beside under 1 at 0', { min: 0, under: 1 }, 0, undefined],
	['min 0 beside under 1 at 1', { min: 0, under: 1 }, 1, 'under'],
	['over 0 beside max 1 at 1', { over: 0, max: 1 }, 1, undefined],
	['over 0 beside max 1 at 0', { over: 0, max: 1 }, 0, 'over'],
	['over 0 beside min 0 at 0', { min: 0, over: 0 }, 0, 'over'],
	['under 1 beside max 1 at 1', { max: 1, under: 1 }, 1, 'under'],
])

/** Lists number options whose bounds no number satisfies, with the message the refusal carries. */
export const EMPTY_NUMBER_RANGES: ReadonlyArray<readonly [string, NumberShapeOptions, string]> =
	Object.freeze([
		['over equal to under', { over: 1, under: 1 }, 'a number shape has an empty range'],
		['over above under', { over: 2, under: 1 }, 'a number shape has an empty range'],
		['min equal to under', { min: 1, under: 1 }, 'a number shape has an empty range'],
		['over equal to max', { over: 1, max: 1 }, 'a number shape has an empty range'],
		['over above max beside min', { min: 0, over: 5, max: 3 }, 'a number shape has an empty range'],
		['min above max', { min: 2, max: 1 }, 'a number shape has min greater than max'],
		[
			'an integer between adjacent integers',
			{ over: 0, under: 1, integer: true },
			'an integer number shape has an empty integer range',
		],
		[
			'an integer from a fraction under its ceiling',
			{ min: 0.2, under: 1, integer: true },
			'an integer number shape has an empty integer range',
		],
	])

/** Lists number options at the edge of emptiness that still admit a number. */
export const ADJACENT_NUMBER_RANGES: ReadonlyArray<readonly [string, NumberShapeOptions, number]> =
	Object.freeze([
		['min equal to max', { min: 1, max: 1 }, 1],
		['over below under', { over: 0, under: 1 }, 0.5],
		['min below under by one step', { min: 1, under: 1 + Number.EPSILON }, 1],
		['over below max by one step', { over: 1 - Number.EPSILON / 2, max: 1 }, 1],
		['an integer over 0 under 2', { over: 0, under: 2, integer: true }, 1],
	])

// === The undefined leaf

/** Declares one position an `undefined` member takes and the own keys its parsed value keeps. */
export interface UndefinedRow {
	/** Names the position. */
	readonly name: string
	/** Holds a declaration whose child at that position admits `undefined`. */
	readonly shape: ContractShape
	/** Holds `undefined` present at that position. */
	readonly value: unknown
	/** Lists the own keys the parsed value keeps, or `undefined` for the root. */
	readonly keys: readonly string[] | undefined
}

/** Lists every position the undefined leaf's table names, each holding a present `undefined`. */
export const UNDEFINED_ROWS: readonly UndefinedRow[] = Object.freeze([
	{ name: 'the leaf at the root', shape: undefinedShape(), value: undefined, keys: undefined },
	{
		name: 'a required property',
		shape: objectShape({ limit: undefinedShape() }),
		value: { limit: undefined },
		keys: ['limit'],
	},
	{
		name: 'an optional property',
		shape: objectShape({ limit: optionalShape(undefinedShape()) }),
		value: { limit: undefined },
		keys: ['limit'],
	},
	{
		name: 'an array element',
		shape: arrayShape(undefinedShape()),
		value: [undefined],
		keys: ['0'],
	},
	{
		name: 'a record value',
		shape: recordShape(undefinedShape()),
		value: { limit: undefined },
		keys: ['limit'],
	},
	{
		name: 'under nullableShape',
		shape: objectShape({ limit: nullableShape(undefinedShape()) }),
		value: { limit: undefined },
		keys: ['limit'],
	},
	{
		name: 'a union arm',
		shape: objectShape({ limit: unionShape(integerShape(), undefinedShape()) }),
		value: { limit: undefined },
		keys: ['limit'],
	},
])

/**
 * Lists the declarations the `undefined` laws run over.
 *
 * @remarks
 * Each table row's declaration, a closed object mixing a required, a union, and an optional
 * member, an array of objects, a record of union values, and a `oneOf` union whose two arms both
 * admit `undefined`, which therefore admits none.
 */
export const UNDEFINED_LAW_SHAPES: readonly ContractShape[] = Object.freeze([
	...UNDEFINED_ROWS.map((row) => row.shape),
	objectShape({
		name: stringShape(),
		limit: unionShape(integerShape({ min: 0 }), undefinedShape()),
		note: optionalShape(unionShape(stringShape(), undefinedShape())),
	}),
	arrayShape(objectShape({ limit: nullableShape(undefinedShape()) })),
	recordShape(unionShape(booleanShape(), undefinedShape())),
	objectShape({ limit: oneOfShape(undefinedShape(), nullableShape(undefinedShape())) }),
])

/**
 * Copies an array with a hole at one index.
 *
 * @param value - The array to copy
 * @param index - The index left empty
 * @returns A fresh sparse array of the same length
 */
export function buildHoledArray<T>(value: readonly T[], index: number): readonly T[] {
	const holed: T[] = []
	holed.length = value.length
	for (const [at, entry] of value.entries()) if (at !== index) holed[at] = entry
	return holed
}

/**
 * Builds a path whose every segment is an accessor that reports its index on each read.
 *
 * @param segments - The segments, in order
 * @param report - Called with the index on every read of a segment
 * @param resized - The segments the path holds after the first read of index 0 changes its
 *                  length; default: the read changes nothing
 * @returns The path, whose indices past `segments` hold plain data
 */
export function buildReportingPath(
	segments: readonly string[],
	report: (index: number) => void,
	resized?: readonly string[],
): string[] {
	const path: string[] = []
	for (const [index, segment] of segments.entries()) {
		Object.defineProperty(path, index, {
			get: () => {
				report(index)
				if (index === 0 && resized !== undefined && path.length !== resized.length) {
					path.length = resized.length
					for (const [at, entry] of resized.entries()) if (at >= segments.length) path[at] = entry
				}
				return segment
			},
			enumerable: true,
			configurable: true,
		})
	}
	return path
}

/** Describes one `context.faults` form a caller hands `readValue`. */
export interface ReadFaultsRow {
	/** Names the form. */
	readonly name: string
	/** Holds the `faults` value of the context option. */
	readonly faults: unknown
	/** Declares whether the refusal's context carries the form. */
	readonly carried: boolean
}

/** Holds the audit fault every list form of {@link READ_FAULTS_ROWS} draws on. */
export const READ_FAULT: AuditFault = Object.freeze({
	reason: 'type',
	path: Object.freeze(['a']),
	expected: 'string',
	received: '1',
})

/** Lists the `context.faults` forms `readValue` meets: two dense fault lists and five malformed values. */
export const READ_FAULTS_ROWS: readonly ReadFaultsRow[] = Object.freeze([
	{ name: 'an empty list', faults: Object.freeze([]), carried: true },
	{ name: 'a list of one fault', faults: Object.freeze([READ_FAULT]), carried: true },
	{ name: 'a string', faults: 'x', carried: false },
	{ name: 'a list holding a number', faults: Object.freeze([1]), carried: false },
	{ name: 'a sparse list', faults: buildHoledArray([READ_FAULT, READ_FAULT], 0), carried: false },
	{
		name: 'a list holding an empty record',
		faults: Object.freeze([READ_FAULT, {}]),
		carried: false,
	},
	{ name: 'null', faults: null, carried: false },
])

/**
 * Builds a record whose middle member is an own enumerable data member named `__proto__`.
 *
 * @param value - The value the `__proto__` member holds
 * @returns A fresh record with the members `first`, `__proto__`, and `last`, in that order
 */
export function buildProtoMember(value: unknown): Readonly<Record<string, unknown>> {
	const record: Record<string, unknown> = { first: 1 }
	Object.defineProperty(record, '__proto__', {
		value,
		enumerable: true,
		configurable: true,
		writable: true,
	})
	record.last = 2
	return record
}

/** Describes one record position that holds an own member named `__proto__`. */
export interface ProtoRow {
	/** Names the position. */
	readonly name: string
	/** Holds the source to clone. */
	readonly source: unknown
	/** Names the member of the root that holds the record, or `undefined` when the root holds it. */
	readonly key: string | undefined
}

/** Lists a `__proto__` member in the root record and in a nested record. */
export const PROTO_ROWS: readonly ProtoRow[] = Object.freeze([
	{ name: 'a record', source: buildProtoMember({ tag: 'inner' }), key: undefined },
	{
		name: 'a nested record',
		source: { outer: buildProtoMember({ tag: 'inner' }) },
		key: 'outer',
	},
])

/**
 * Lists the one-member variations of a generated value.
 *
 * @remarks
 * An array gains a trailing `undefined`, and each element is set to `undefined`, replaced with a
 * string, and left as a hole. A record has each member removed, set to `undefined`, and replaced
 * with a string. Any other value has none.
 *
 * @param value - The generated value to vary
 * @returns The variations, each a fresh value
 */
export function varyMembers(value: unknown): readonly unknown[] {
	if (Array.isArray(value)) {
		return [
			[...value, undefined],
			...value.flatMap((_entry: unknown, index: number) => [
				value.map((entry: unknown, at: number) => (at === index ? undefined : entry)),
				value.map((entry: unknown, at: number) => (at === index ? 'x' : entry)),
				buildHoledArray(value, index),
			]),
		]
	}
	if (!isRecord(value)) return []
	return Object.keys(value).flatMap((key) => [
		Object.fromEntries(Object.entries(value).filter(([name]) => name !== key)),
		{ ...value, [key]: undefined },
		{ ...value, [key]: 'x' },
	])
}

/**
 * Builds a seeded corpus for one contract: each generated value, its one-member variations, and
 * {@link SOUNDNESS_SAMPLE}.
 *
 * @remarks
 * A seed whose draw the generator refuses contributes nothing.
 *
 * @param contract - The contract whose generator seeds the corpus
 * @param seeds - The number of seeds, drawn from `0`
 * @returns The corpus values
 */
export function buildUndefinedCorpus(
	contract: ContractInterface<unknown>,
	seeds: number,
): readonly unknown[] {
	const generated = Array.from({ length: seeds }, (_entry, seed) =>
		attempt(() => contract.generate(seededRandom(seed))),
	).flatMap((outcome) => (outcome.success ? [outcome.value] : []))
	return [...generated, ...generated.flatMap((value) => varyMembers(value)), ...SOUNDNESS_SAMPLE]
}

/**
 * Lists where one contract breaks a law over its {@link buildUndefinedCorpus} corpus.
 *
 * @remarks
 * A value parses when `parse` returns a value, or returns `undefined` for an `undefined` the
 * contract's `is` admits. The laws: every parsed result satisfies `is`, every value `is` admits
 * parses, `audit` is empty exactly where `is` holds, and `explain` is empty exactly where the
 * value parses. A value whose read throws a `ContractError` is skipped, and any other throw is
 * a violation.
 *
 * @param shape - The declaration to compile
 * @param seeds - The number of seeds the corpus draws
 * @returns Violation tags (`<law>@<index>`); empty when every law holds
 */
export function findUndefinedLawViolations(shape: ContractShape, seeds: number): readonly string[] {
	const contract: ContractInterface<unknown> = createContract(shape)
	const admits = contract.is(undefined)
	return buildUndefinedCorpus(contract, seeds).flatMap((value, index) => {
		const outcome = attempt(() => ({
			valid: contract.is(value),
			parsed: contract.parse(value),
			audited: contract.audit(value).length === 0,
			explained: contract.explain(value).length === 0,
		}))
		if (!outcome.success) return isContractError(outcome.error) ? [] : [`throw@${index}`]
		const { valid, parsed, audited, explained } = outcome.value
		const read = parsed !== undefined || (value === undefined && admits)
		return [
			...(read && !contract.is(parsed) ? [`parsed@${index}`] : []),
			...(valid && !read ? [`refused@${index}`] : []),
			...(audited !== valid ? [`audit@${index}`] : []),
			...(explained !== read ? [`explain@${index}`] : []),
		]
	})
}

// === The interface shape

/** Declares the store the M5 boundary names: a `get`, a `set`, and a `delete` function member. */
export const STORE_DECLARATION = interfaceShape({
	get: functionShape(),
	set: functionShape(),
	delete: functionShape(),
})

/** Holds session entries behind prototype methods, beside members no store declaration names. */
export class SessionStore {
	readonly #entries = new Map<string, unknown>()

	get size(): number {
		return this.#entries.size
	}

	get(key: string): unknown {
		return this.#entries.get(key)
	}

	set(key: string, value: unknown): void {
		this.#entries.set(key, value)
	}

	delete(key: string): boolean {
		return this.#entries.delete(key)
	}

	clear(): void {
		this.#entries.clear()
	}
}

/** Holds session entries behind prototype methods and no `delete` member. */
export class PartialStore {
	readonly #entries = new Map<string, unknown>()

	get(key: string): unknown {
		return this.#entries.get(key)
	}

	set(key: string, value: unknown): void {
		this.#entries.set(key, value)
	}
}

/** Declares one implementation form a store declaration admits, by where its members live. */
export interface ImplementationRow {
	/** Names the form. */
	readonly name: string
	/** Holds a fresh value of that form. */
	readonly value: unknown
}

/**
 * Lists the table of the class for {@link STORE_DECLARATION}, each row a fresh value.
 *
 * @returns A class instance, a plain literal, a function carrying the members, an object whose
 * prototype carries them, a getter-backed member, and an undeclared member whose getter throws
 */
export function buildImplementationRows(): readonly ImplementationRow[] {
	const members = { get: encodeURI, set: encodeURI, delete: encodeURI }
	return [
		{ name: 'a class instance with prototype methods', value: new SessionStore() },
		{ name: 'a plain literal', value: { ...members } },
		{
			name: 'a function carrying the members',
			value: Object.assign(() => undefined, members),
		},
		{ name: 'an object whose prototype carries them', value: Object.create(members) },
		{
			name: 'a getter-backed member',
			value: Object.defineProperty({ set: encodeURI, delete: encodeURI }, 'get', {
				get: () => encodeURI,
				enumerable: true,
			}),
		},
		{
			name: 'an undeclared member whose getter throws',
			value: Object.defineProperty({ ...members }, 'secret', {
				get: throwHostileAccess,
				enumerable: true,
			}),
		},
	]
}

/** Declares one value an interface declaration refuses, with the faults its audit reports. */
export interface ImplementationRefusal {
	/** Names the refusal. */
	readonly name: string
	/** Holds the refusing declaration. */
	readonly shape: ContractShape
	/** Holds the refused value. */
	readonly value: unknown
	/** Lists the faults `audit` and `explain` report. */
	readonly faults: readonly Fault[]
}

/**
 * Lists the refusals adjacent to the table of the class, each with its declared faults.
 *
 * @returns `null`, a primitive, an array, a missing member, a member of the wrong kind, and an
 * optional member of the wrong kind
 */
export function buildImplementationRefusals(): readonly ImplementationRefusal[] {
	const timed = interfaceShape({ get: functionShape(), ttl: optionalShape(integerShape()) })
	return [
		{
			name: 'null',
			shape: STORE_DECLARATION,
			value: null,
			faults: [{ reason: 'type', path: [], expected: 'object', received: 'null' }],
		},
		{
			name: 'a primitive',
			shape: STORE_DECLARATION,
			value: 'session',
			faults: [{ reason: 'type', path: [], expected: 'object', received: '"session"' }],
		},
		{
			name: 'an array',
			shape: STORE_DECLARATION,
			value: [encodeURI, encodeURI, encodeURI],
			faults: [{ reason: 'type', path: [], expected: 'object', received: 'array' }],
		},
		{
			name: 'a missing member',
			shape: STORE_DECLARATION,
			value: new PartialStore(),
			faults: [{ reason: 'missing', path: ['delete'], expected: 'function' }],
		},
		{
			name: 'a member of the wrong kind',
			shape: STORE_DECLARATION,
			value: { get: encodeURI, set: encodeURI, delete: 'never' },
			faults: [{ reason: 'type', path: ['delete'], expected: 'function', received: '"never"' }],
		},
		{
			name: 'an optional member of the wrong kind',
			shape: timed,
			value: { get: encodeURI, ttl: 'soon' },
			faults: [{ reason: 'type', path: ['ttl'], expected: 'integer', received: '"soon"' }],
		},
	]
}

/**
 * Builds descriptors for a store's members that record each read.
 *
 * @param record - Called with the member's name on every read
 * @returns Accessors for `get`, `set`, and `delete`, and a `secret` accessor that throws when read
 */
export function buildCountedMembers(record: (name: string) => void): PropertyDescriptorMap {
	return {
		get: {
			get: () => {
				record('get')
				return encodeURI
			},
			enumerable: true,
		},
		set: {
			get: () => {
				record('set')
				return encodeURI
			},
			enumerable: true,
		},
		delete: {
			get: () => {
				record('delete')
				return encodeURI
			},
			enumerable: true,
		},
		secret: { get: throwHostileAccess, enumerable: true },
	}
}

/**
 * Builds an evaluation plan that records each value it is asked about and reports no fault.
 *
 * @param record - Called with the value on every evaluation
 * @returns The plan, one function for every call it serves
 */
export function buildCleanPlan(
	record: (value: unknown) => void,
): EvaluationFunction<readonly AuditFault[]> {
	return (value) => {
		record(value)
		return []
	}
}

/** Names each implementation form the read count runs over. */
export type CountedForm = 'prototype' | 'function'

/**
 * Builds a store whose members {@link buildCountedMembers} serves.
 *
 * @param form - `'prototype'` for an object whose prototype holds the accessors, or `'function'`
 * for a function that holds them
 * @param record - Called with the member's name on every read
 * @returns The store
 */
export function buildCountedStore(form: CountedForm, record: (name: string) => void): object {
	const members = buildCountedMembers(record)
	return form === 'function'
		? Object.defineProperties(() => undefined, members)
		: Object.create(Object.defineProperties({}, members))
}

/**
 * Lists the interface declarations the shared laws run over.
 *
 * @remarks
 * The store, an interface mixing a required, an optional, and an `undefined`-admitting member, an
 * interface member that is a closed object, an interface under an object property, an array of
 * interfaces, and a nullable interface.
 */
export const INTERFACE_LAW_SHAPES: readonly ContractShape[] = Object.freeze([
	STORE_DECLARATION,
	interfaceShape({
		name: stringShape(),
		ttl: optionalShape(integerShape({ min: 0 })),
		limit: unionShape(integerShape(), undefinedShape()),
	}),
	interfaceShape({ config: objectShape({ port: integerShape() }) }),
	objectShape({ store: STORE_DECLARATION }),
	arrayShape(interfaceShape({ id: integerShape() })),
	nullableShape(interfaceShape({ id: integerShape() })),
])

// === The owning admission

/** Declares the bag the owning read count runs over: a string, a store, and an optional number. */
export const OWNED_BAG_SHAPE = objectShape({
	secret: stringShape(),
	store: STORE_DECLARATION,
	ttl: optionalShape(numberShape()),
})

/**
 * Builds an {@link OWNED_BAG_SHAPE} bag whose `secret` getter and store members record each read.
 *
 * @param form - The store's implementation form, as {@link buildCountedStore} takes it
 * @param ttl - The `ttl` member: a number the shape admits, or any value it refuses
 * @param record - Called with the member's name on every read
 * @returns The bag
 */
export function buildOwnedBag(
	form: CountedForm,
	ttl: unknown,
	record: (name: string) => void,
): Readonly<Record<string, unknown>> {
	return Object.defineProperties(
		{ store: buildCountedStore(form, record), ttl },
		{
			secret: {
				get: () => {
					record('secret')
					return 'hunter2'
				},
				enumerable: true,
			},
		},
	)
}

/**
 * Builds a store whose prototype accessors record each read, with a `delete` that holds no function.
 *
 * @param record - Called with the member's name on every read
 * @returns The store, which {@link STORE_DECLARATION} refuses at `['delete']`
 */
export function buildFaultedStore(record: (name: string) => void): object {
	return Object.create(
		Object.defineProperties(
			{},
			{
				get: {
					get: () => {
						record('get')
						return encodeURI
					},
					enumerable: true,
				},
				set: {
					get: () => {
						record('set')
						return encodeURI
					},
					enumerable: true,
				},
				delete: {
					get: () => {
						record('delete')
						return 'never'
					},
					enumerable: true,
				},
			},
		),
	)
}

/**
 * Creates a store whose `get` reads as a string on its first read and as a function on every read after.
 *
 * @returns The store, which {@link STORE_DECLARATION} refuses on the first read and admits after
 */
export function createShiftingStore(): object {
	const reads = new ObservationCounter()
	return Object.create(
		Object.defineProperties(
			{},
			{
				get: {
					get: () => (reads.increment() === 1 ? 'never' : encodeURI),
					enumerable: true,
				},
				set: { value: encodeURI, enumerable: true },
				delete: { value: encodeURI, enumerable: true },
			},
		),
	)
}

/**
 * Checks whether every own member of a value reads without throwing.
 *
 * @param value - The value to read
 * @returns True if the value is not an object or each own member reads; false otherwise
 */
export function matchesStableSample(value: unknown): boolean {
	if (typeof value !== 'object' || value === null) return true
	return attempt(() => Reflect.ownKeys(value).map((key) => Reflect.get(value, key))).success
}

/**
 * Builds the seeded corpus the owning law runs over for one contract.
 *
 * @remarks
 * The {@link buildUndefinedCorpus} corpus, each generated value's {@link perturbLawValue}
 * variations, and {@link buildLawEdges}, less every value {@link matchesStableSample} refuses.
 *
 * @param contract - The contract whose generator seeds the corpus
 * @param seeds - The number of seeds, drawn from `0`
 * @returns The corpus values
 */
export function buildOwnLawCorpus(
	contract: ContractInterface<unknown>,
	seeds: number,
): readonly unknown[] {
	const generated = Array.from({ length: seeds }, (_entry, seed) =>
		attempt(() => contract.generate(seededRandom(seed))),
	).flatMap((outcome) => (outcome.success ? [outcome.value] : []))
	return [
		...buildUndefinedCorpus(contract, seeds),
		...generated.flatMap((value) => perturbLawValue(value)),
		...buildLawEdges(),
	].filter(matchesStableSample)
}

/**
 * Projects an admission onto what the owning law compares.
 *
 * @param result - The admission
 * @returns The verdict with the value or the faults, and whether a refusal carries a cause
 */
export function admissionToVerdict(result: Result<unknown, ContractRefusal>): unknown {
	return result.success
		? { success: true, value: result.value }
		: { success: false, faults: result.error.faults, cause: Object.hasOwn(result.error, 'cause') }
}

/** Declares a cross-origin bag of three optional string lists. */
export const OWN_BENCH_CORS_SHAPE = objectShape({
	origin: optionalShape(unionShape(stringShape(), arrayShape(stringShape()))),
	methods: optionalShape(arrayShape(stringShape())),
	headers: optionalShape(arrayShape(stringShape())),
})

/** Holds a cross-origin bag {@link OWN_BENCH_CORS_SHAPE} admits. */
export const OWN_BENCH_CORS_BAG: Readonly<Record<string, unknown>> = {
	origin: ['https://app.example.org', 'https://admin.example.org'],
	methods: ['GET', 'HEAD', 'POST', 'PUT', 'DELETE'],
	headers: ['content-type', 'authorization', 'x-request-id'],
}

/** Declares an upload bag of nested size and count limits. */
export const OWN_BENCH_MULTIPART_SHAPE = objectShape({
	limits: optionalShape(
		objectShape({
			file: optionalShape(
				objectShape({
					size: optionalShape(numberShape({ min: 0 })),
					count: optionalShape(integerShape({ min: 0 })),
				}),
			),
			field: optionalShape(
				objectShape({
					size: optionalShape(numberShape({ min: 0 })),
					count: optionalShape(integerShape({ min: 0 })),
				}),
			),
			total: optionalShape(numberShape({ min: 0 })),
		}),
	),
	allowed: optionalShape(arrayShape(stringShape())),
	directory: optionalShape(stringShape()),
})

/** Holds an upload bag {@link OWN_BENCH_MULTIPART_SHAPE} admits. */
export const OWN_BENCH_MULTIPART_BAG: Readonly<Record<string, unknown>> = {
	limits: {
		file: { size: 10_485_760, count: 4 },
		field: { size: 65_536, count: 32 },
		total: 41_943_040,
	},
	allowed: ['image/png', 'image/jpeg', 'application/pdf'],
	directory: '/var/uploads',
}

/** Declares a session bag of a transport and a store, each an implementation, beside numbers and functions. */
export const OWN_BENCH_SESSION_SHAPE = objectShape({
	transport: interfaceShape({
		read: functionShape(),
		write: functionShape(),
		clear: functionShape(),
	}),
	store: optionalShape(STORE_DECLARATION),
	ttl: optionalShape(numberShape({ min: Number.MIN_VALUE })),
	lifetime: optionalShape(numberShape({ min: Number.MIN_VALUE })),
	capacity: optionalShape(integerShape({ min: 1 })),
	evict: optionalShape(functionShape()),
	create: optionalShape(functionShape()),
	mint: optionalShape(functionShape()),
	required: optionalShape(booleanShape()),
	clock: optionalShape(functionShape()),
})

/** Holds a session bag {@link OWN_BENCH_SESSION_SHAPE} admits, with a class-instance store. */
export const OWN_BENCH_SESSION_BAG: Readonly<Record<string, unknown>> = {
	transport: { read: encodeURI, write: encodeURI, clear: encodeURI },
	store: new SessionStore(),
	ttl: 1_800_000,
	lifetime: 86_400_000,
	capacity: 10_000,
	mint: encodeURI,
	required: true,
	clock: Date.now,
}

/** Declares one bag kind the owning bench reads: its shape, a bag the shape admits, and its capture plan. */
export interface OwnBenchCase {
	/** Names the kind in each cell's title. */
	readonly kind: string
	/** Holds the declaration. */
	readonly shape: ContractShape
	/** Holds a bag the declaration admits. */
	readonly bag: Readonly<Record<string, unknown>>
	/** Holds the plan the declaration's owner captures with; `undefined` where no interface sits. */
	readonly plan: CapturePlan | undefined
}

/** Holds the capture plan of {@link OWN_BENCH_SESSION_SHAPE}: the transport and the store held. */
export const OWN_BENCH_SESSION_PLAN: CapturePlan = Object.freeze({
	held: false,
	properties: Object.freeze({
		transport: Object.freeze({ held: true, properties: {}, tail: undefined, items: undefined }),
		store: Object.freeze({ held: true, properties: {}, tail: undefined, items: undefined }),
		ttl: undefined,
		lifetime: undefined,
		capacity: undefined,
		evict: undefined,
		create: undefined,
		mint: undefined,
		required: undefined,
		clock: undefined,
	}),
	tail: undefined,
	items: undefined,
})

/** Lists the bag kinds the owning bench reads: cross-origin lists, nested upload limits, and a session of implementations. */
export const OWN_BENCH_CASES: readonly OwnBenchCase[] = Object.freeze([
	{ kind: 'cors', shape: OWN_BENCH_CORS_SHAPE, bag: OWN_BENCH_CORS_BAG, plan: undefined },
	{
		kind: 'multipart',
		shape: OWN_BENCH_MULTIPART_SHAPE,
		bag: OWN_BENCH_MULTIPART_BAG,
		plan: undefined,
	},
	{
		kind: 'session',
		shape: OWN_BENCH_SESSION_SHAPE,
		bag: OWN_BENCH_SESSION_BAG,
		plan: OWN_BENCH_SESSION_PLAN,
	},
])

/** Inspects every own property on a class prototype and attempts a replacement, restoring on success. */
export function inspectPinnedPrototype(prototype: object): ReadonlyArray<{
	readonly key: PropertyKey
	readonly configurable: boolean
	readonly writable: boolean | undefined
	readonly replaced: boolean
}> {
	const results: Array<{
		readonly key: PropertyKey
		readonly configurable: boolean
		readonly writable: boolean | undefined
		readonly replaced: boolean
	}> = []
	for (const key of Reflect.ownKeys(prototype)) {
		const original = Object.getOwnPropertyDescriptor(prototype, key)
		const replaced = Reflect.defineProperty(prototype, key, { value: () => undefined })
		if (replaced && original !== undefined) {
			Reflect.defineProperty(prototype, key, original)
		}
		results.push({
			key,
			configurable: original?.configurable === true,
			writable: Object.hasOwn(original ?? {}, 'value') ? original?.writable === true : undefined,
			replaced,
		})
	}
	return results
}

/** Replaces one property on a target object for the duration of a callback and restores its original descriptor. */
export function withReplacedProperty<T>(
	target: object,
	key: PropertyKey,
	replacement: PropertyDescriptor,
	run: () => T,
): T {
	const original = Object.getOwnPropertyDescriptor(target, key)
	Object.defineProperty(target, key, replacement)
	try {
		return run()
	} finally {
		if (original !== undefined) {
			Object.defineProperty(target, key, original)
		} else {
			Reflect.deleteProperty(target, key)
		}
	}
}

/** Builds a shape-like object whose `category` getter alternates between two valid categories. */
export function buildAlternatingCategoryShape(): Record<string, unknown> {
	const counter = new ObservationCounter()
	const shape: Record<string, unknown> = {}
	Object.defineProperty(shape, 'category', {
		get() {
			counter.increment()
			return counter.value % 2 === 1 ? 'string' : 'number'
		},
		enumerable: true,
		configurable: false,
	})
	return shape
}

/** Builds a shape-like object with a fixed `category` and an own getter for one field. */
export function buildGetterFieldShape(
	category: string,
	field: string,
	value: unknown,
): Record<string, unknown> {
	const shape: Record<string, unknown> = { category }
	Object.defineProperty(shape, field, {
		get() {
			return value
		},
		enumerable: true,
		configurable: false,
	})
	return shape
}

/** Builds a cyclic capture-plan record whose `tail` refers back to itself. */
export function buildCyclicCapturePlan(): Record<string, unknown> {
	const plan: Record<string, unknown> = {
		held: false,
		properties: {},
		tail: undefined,
		items: undefined,
	}
	plan['tail'] = plan
	return plan
}

/** Builds an object whose `Symbol.toPrimitive` throws when coerced. */
export function buildThrowingToPrimitive(): object {
	return {
		[Symbol.toPrimitive]() {
			throw new Error('coercion attempted')
		},
	}
}

/** Lists all 19 root-sealable builders produced by `src/core/shapers.ts`. */
export function buildAllSealableBuilders(): ReadonlyArray<readonly [string, ContractShape]> {
	return [
		['stringShape', stringShape()],
		['numberShape', numberShape()],
		['integerShape', integerShape()],
		['dateShape', dateShape()],
		['booleanShape', booleanShape()],
		['nullShape', nullShape()],
		['literalShape', literalShape(['a', 1])],
		['arrayShape', arrayShape(stringShape())],
		['objectShape', objectShape({ a: stringShape() })],
		['recordShape', recordShape(numberShape())],
		['unionShape', unionShape(stringShape(), numberShape())],
		['oneOfShape', oneOfShape(stringShape(), numberShape())],
		['nullableShape', nullableShape(stringShape())],
		['jsonShape', jsonShape()],
		['shapeShape', shapeShape()],
		['functionShape', functionShape()],
		['undefinedShape', undefinedShape()],
		['interfaceShape', interfaceShape({ get: functionShape() })],
		['rawShape', rawShape({ type: 'string' })],
	]
}
