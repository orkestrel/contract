import type { FaultShaper } from './FaultShaper.js'

/** Describes the closed shape built for audit faults, including paired discriminator hints. */
export type AuditFaultShape = ReturnType<FaultShaper['build']>

// === Result

/**
 * Represents the discriminated success branch of a {@link Result}.
 *
 * @remarks
 * Used for operations that can succeed or fail without throwing.
 */
export interface Success<T> {
	readonly success: true
	readonly value: T
}

/**
 * Represents the discriminated failure branch of a {@link Result}.
 *
 * @remarks
 * Carries the error value when an operation does not succeed.
 */
export interface Failure<E> {
	readonly success: false
	readonly error: E
}

/**
 * Represents a discriminated union for operations that can succeed or fail
 * without throwing.
 *
 * @remarks
 * The failure channel defaults to `unknown`. Operations with a guaranteed
 * domain error name that error type explicitly.
 */
export type Result<T, E = unknown> = Success<T> | Failure<E>

/**
 * Carries a repaired value and the lossless repairs made while parsing it.
 *
 * @remarks
 * The value keeps the parser's ownership: a union may return the caller's input by identity.
 *
 * @example
 * ```ts
 * const repaired: ContractRepair<number> = { value: 3, repairs: [] }
 * ```
 */
export interface ContractRepair<T> {
	readonly value: T
	readonly repairs: readonly AuditFault[]
}

/**
 * Carries bounded admission faults and the cause of an unreadable value when present.
 *
 * @example
 * ```ts
 * const refused: ContractRefusal = { faults: [{ reason: 'extra', path: ['typo'] }] }
 * ```
 */
export interface ContractRefusal {
	readonly faults: readonly AuditFault[]
	readonly cause?: unknown
}

/**
 * Reserves a caller's text budget for a bounded fault report.
 *
 * @remarks
 * The limit is a non-negative integer of UTF-16 code units, at most 2048. Default: 2048.
 *
 * @example
 * ```ts
 * const options: FaultTextOptions = { limit: 1024 }
 * ```
 */
export interface FaultTextOptions {
	readonly limit?: number
}

// === Record access

/**
 * Addresses one field in a record: a single key, or an ordered list of keys to
 * descend through nested objects.
 *
 * @remarks
 * A single `string` is ONE key — it is never split on `.`, so keys that contain
 * dots stay safe. Use a `readonly string[]` to descend into nested objects.
 *
 * {@link resolveField} and the `parse*Field` parsers consume it.
 */
export type FieldPath = string | readonly string[]

// === Errors

/**
 * Names the machine-readable category carried by a {@link ContractError}.
 *
 * @remarks
 * The declared categories are `'bound'`, `'range'`, `'empty'`, `'placement'`,
 * `'structure'`, `'literal'`, `'cycle'`, `'pattern'`, `'generate'`, `'random'`,
 * `'clone'`, `'depth'`, and `'expansion'`. `placement` names a valid optional node in a
 * forbidden position; `structure` a corrupt node, container, or structural slot;
 * `generate` an unsatisfiable generation request; `random` a sample source that threw
 * or left `[0, 1)`; `clone` a failed ownership snapshot; `depth` nesting past {@link
 * COMPILE_DEPTH_LIMIT}; and `expansion` a declaration whose compiled tree would exceed
 * {@link COMPILE_NODE_LIMIT}.
 */
export type ContractCode =
	/** Identifies a bound contract error. */
	| 'bound'
	/** Identifies a range contract error. */
	| 'range'
	/** Identifies an empty-value contract error. */
	| 'empty'
	/** Identifies a valid optional shape used in a forbidden position. */
	| 'placement'
	/** Identifies a corrupt shape node or structural slot. */
	| 'structure'
	/** Identifies a literal contract error. */
	| 'literal'
	/** Identifies a cycle contract error. */
	| 'cycle'
	/** Identifies a pattern contract error. */
	| 'pattern'
	/** Identifies a generation contract error. */
	| 'generate'
	/** Identifies a random-source contract error. */
	| 'random'
	/** Identifies an owned-clone contract error. */
	| 'clone'
	/** Identifies a compilation-depth contract error. */
	| 'depth'
	/** Identifies a shape whose compiled expansion exceeds the emitted-node limit. */
	| 'expansion'

/**
 * Represents the optional structured details carried by a {@link ContractError}.
 *
 * @remarks
 * Every member is optional: `path` locates the offending node, `shape` names the shape
 * category, `limit` names the bound that was applied, and `received` carries a total
 * {@link preview} of the offending value.
 */
export interface ContractErrorContext {
	/** Holds the location associated with the error. */
	readonly path?: FieldPath
	/** Holds the shape label associated with the error. */
	readonly shape?: string
	/** Holds the numeric or textual limit associated with the error. */
	readonly limit?: number | string
	/** Holds the received-value description associated with the error. */
	readonly received?: string
	/**
	 * Holds the audit faults of the refused value, each located by its own path.
	 *
	 * @remarks
	 * A refusal that carries `faults` reports every fault it found, where `path` locates the first.
	 */
	readonly faults?: readonly AuditFault[]
}

/**
 * Represents the construction options for a {@link ContractError}.
 *
 * @remarks
 * `code` is required and carries the machine-readable category; `context` and `cause`
 * are optional, and each is read as an own property.
 */
export interface ContractErrorOptions {
	/** Names the machine-readable error category. */
	readonly code: ContractCode
	/** Holds optional structured error details. */
	readonly context?: ContractErrorContext
	/** Holds the optional originating thrown value. */
	readonly cause?: unknown
}

/**
 * Groups the options for `refuseValue`.
 *
 * @remarks
 * `path` locates the refused value, `limit` states what the value must be, and `code` names the
 * error category and defaults to `bound`.
 */
export interface RefuseValueOptions {
	readonly path: FieldPath
	readonly limit: string
	readonly code?: ContractCode
}

/** Represents optional diagnostic metadata for a required read. */
export interface ReadValueOptions {
	/** Names the argument/domain noun used in the refusal message. */
	readonly subject?: string
	/** Names the machine-readable refusal category. */
	readonly code?: ContractCode
	/** Holds the structured location and domain details retained by the refusal. */
	readonly context?: ContractErrorContext
}

/**
 * Represents optional diagnostic metadata for a public door's containment boundary.
 *
 * @remarks
 * Deliberately narrower than {@link ReadValueOptions}: a contained door's
 * subject IS the door, so there is no `subject` to name. This type and
 * {@link ReadValueOptions} are separate because a signature that accepts a key it silently ignores tells
 * the caller a lie the type checker will not catch.
 */
export interface ContainOptions {
	/** Names the machine-readable refusal category. */
	readonly code?: ContractCode
	/** Holds the structured location and domain details retained by the refusal. */
	readonly context?: ContractErrorContext
}

/**
 * Represents the owned result of reading one array through its reflected own-index lens.
 *
 * @remarks
 * {@link entries} is a native array with actual holes: reading a hole
 * yields `undefined`, while own membership remains absent. A length-driven
 * consumer must first require {@link dense} or carry an independent work bound.
 *
 * {@link collectArrayEntries} returns a fresh unfrozen read on every call, and
 * {@link readArrayEntries} freezes the read and its entries.
 */
export interface ArrayRead<T = unknown> {
	/** Holds the native entries in index order, retaining sparse positions as holes. */
	readonly entries: ReadonlyArray<T | undefined>
	/** Reports whether every index from zero through length minus one was reflected. */
	readonly dense: boolean
	/** Reports whether every own key is a canonical index or `length`, symbols included. */
	readonly exact: boolean
}

/**
 * Represents the owned result of reading one guard shape and its optional-key mode.
 *
 * @remarks
 * A null-prototype record plus its own key list, never a `Map`: the declared-key
 * population decides a shape combinator's answer, and map lookup and map
 * iteration are caller-writable members on that path.
 *
 * {@link readGuardShape} returns it.
 */
export interface GuardShapeRead {
	/** Holds the owned guards, keyed by their own string declaration name. */
	readonly guards: Readonly<Record<string, Guard<unknown> | undefined>>
	/** Lists the declared names in own-key order. */
	readonly names: readonly string[]
	/** Holds the membership of the keys the combinator treats as optional. */
	readonly optional: ReadonlySet<unknown>
	/** Holds the membership of every declared key, for exactness checks. */
	readonly vocabulary: ReadonlySet<unknown>
}

/**
 * Represents a derived numeric bounds pair, either member absent.
 *
 * @remarks
 * The reduced result of a JSON Schema length or range keyword pair. A malformed
 * keyword is dropped as if absent, and a contradictory pair drops both members,
 * so an absent member always widens rather than narrows.
 *
 * {@link deriveLengthBounds} and {@link deriveRangeBounds} return it.
 */
export interface BoundsRead {
	/** Holds the derived lower bound, absent when the keyword was malformed or contradictory. */
	readonly min?: number
	/** Holds the derived upper bound, absent when the keyword was malformed or contradictory. */
	readonly max?: number
}

/**
 * Represents the collector a captured `forEach` sweep invokes per entry.
 *
 * @remarks
 * Both the `Set` and `Map` sweeps hand the callback `(value, key)`; a `Set`
 * passes its entry in both positions, so one collector serves both.
 *
 * {@link collectEntries} builds it.
 */
export type EntryCollectorFunction = (value: unknown, key: unknown) => void

// === Guards

/** Represents a runtime type guard: returns `true` when `value` satisfies `T` and narrows it. */
export type Guard<T> = (value: unknown) => value is T

/** Extracts the guarded type `T` from a `Guard<T>`. */
export type GuardType<G> = G extends Guard<infer T> ? T : never

/**
 * Represents a mapping of string keys to guards.
 *
 * @remarks
 * The shape parameter for the `recordOf`, `pickOf`, and `omitOf` combinators.
 */
export type GuardsShape = Readonly<Record<string, Guard<unknown>>>

/**
 * Represents one step of a key plan: a declared key and the compiled guard its member answers to.
 *
 * @remarks
 * A compiled closed-object guard keeps one plan per accepted key order, one step per key in that
 * order, and answers a later value in the same order by asking each step's guard.
 *
 * {@link buildKeyPlan} returns a plan of these.
 */
export interface KeyStep {
	/** Holds the declared key the step reads. */
	readonly key: string
	/** Holds the compiled guard the member under the key must satisfy. */
	readonly guard: Guard<unknown>
}

/** Resolves a {@link GuardsShape} to a readonly object type of its guarded property types. */
export type FromGuards<G extends GuardsShape> = Readonly<{ [K in keyof G]: GuardType<G[K]> }>

/**
 * Mirrors {@link FromGuards}, but every key listed in `K` becomes a true optional
 * member (`?`) rather than a required key widened with `| undefined`.
 *
 * @remarks
 * A key present in `K` may be omitted entirely; if present, its value must
 * still satisfy the key's guard — a present key holding `undefined` is not
 * accepted.
 *
 * @typeParam S - The full guard shape
 * @typeParam K - Tuple of keys to make optional
 */
export type OptionalFromGuards<S extends GuardsShape, K extends ReadonlyArray<keyof S>> = Readonly<
	{ [P in Exclude<keyof S, K[number]>]: FromGuards<S>[P] } & {
		[P in Extract<keyof S, K[number]>]?: FromGuards<S>[P]
	}
>

/** Maps a tuple of element guards to a readonly tuple of their guarded types. */
export type TupleFromGuards<Ts extends ReadonlyArray<Guard<unknown>>> = Readonly<{
	[K in keyof Ts]: GuardType<Ts[K]>
}>

/** Converts a union type to an intersection type. */
export type UnionToIntersection<U> = (U extends unknown ? (k: U) => void : never) extends (
	k: infer I,
) => void
	? I
	: never

/** Intersects the types guarded by a tuple of guards — backs `intersectionOf`. */
export type IntersectionFromGuards<Gs extends ReadonlyArray<Guard<unknown>>> = UnionToIntersection<
	GuardType<Gs[number]>
>

// === Parsers

/**
 * Coerces an unknown value to `T`, or returns `undefined`.
 *
 * @remarks
 * The runtime parallel of {@link Guard}. A parser pairs soundly with the guard
 * for its output type: a guard-valid input is returned unchanged, and every
 * non-`undefined` output satisfies that guard.
 */
export type Parser<T> = (value: unknown) => T | undefined

// === Constructors

/**
 * Represents a constructor signature that produces instances of `T`.
 *
 * @remarks
 * Uses `unknown[]` parameters to stay maximally assignable from specific
 * constructors without resorting to `any`.
 */
export type AnyConstructor<T = unknown> = new (...args: unknown[]) => T

// === Functions

/** Represents a function accepting any arguments and returning `unknown`. */
export type AnyFunction = (...args: unknown[]) => unknown

/** Represents an async function accepting any arguments and returning a `Promise`. */
export type AnyAsyncFunction = (...args: unknown[]) => Promise<unknown>

/** Represents a function accepting zero arguments and returning `unknown`. */
export type ZeroArgFunction = () => unknown

/** Represents an async function accepting zero arguments and returning a `Promise`. */
export type ZeroArgAsyncFunction = () => Promise<unknown>

// === Literal values

/**
 * Represents a string, number, or boolean literal.
 *
 * @remarks
 * The shared structural literal domain behind `JSONSchema.enum`, {@link LiteralShape},
 * {@link literalOf}, {@link parseEnum}, and shape compilation. It deliberately admits
 * every JavaScript number, including `NaN` and `±Infinity`; finite-schema policy is
 * applied separately where a contract requires it.
 */
export type LiteralValue = string | number | boolean

// === JSON

/**
 * Represents a primitive JSON value — the flat leaf of any JSON document.
 *
 * @remarks
 * The recursive {@link JSONValue} tree type is shipped for consumers that need a
 * reusable JSON metadata contract. {@link JSONRecord} supplies the record-root
 * contract needed by persistence and metadata consumers; a dedicated
 * `JSONArray` alias remains unnecessary because `readonly JSONValue[]` already
 * expresses that branch directly.
 */
export type JSONPrimitive = string | number | boolean | null

/**
 * Represents a readonly string-keyed JSON object record.
 *
 * @remarks
 * Runtime ownership through
 * {@link import('./cloners.js').cloneJSONRecord} normalizes records to a frozen
 * null-prototype object after exact descriptor validation.
 *
 * @example
 * ```ts
 * const metadata: JSONRecord = { attempt: 1, labels: ['ready'] }
 * ```
 */
export type JSONRecord = { readonly [key: string]: JSONValue }

/**
 * Represents a recursive JSON value — primitives, arrays, and object records.
 *
 * @remarks
 * The static type admits any `number` because TypeScript cannot express
 * finiteness. The {@link isJSONValue} guard rejects `NaN` and `±Infinity` because
 * they have no JSON representation.
 *
 * @example
 * ```ts
 * const value: JSONValue = { nested: [1, 'x', null] }
 * ```
 */
export type JSONValue = JSONPrimitive | readonly JSONValue[] | JSONRecord

/**
 * Settles one exact JSON snapshot of a retained source, then replays it.
 *
 * @remarks
 * Construction retains the source without observing it. The first
 * {@link clone} call settles once; later calls replay the exact same frozen
 * value or exact same owned {@link ContractError}. Terminal failure releases
 * partial traversal working state while retaining the source and exact error.
 */
export interface JSONClonerInterface {
	/**
	 * Clones the retained source into exact, deeply frozen JSON data.
	 *
	 * @remarks
	 * Executes once and replays the terminal result. Success returns the exact same deeply
	 * frozen root without another source read; failure releases partial traversal working
	 * state while retaining the source and the exact same class-owned {@link
	 * ContractError}. Both outcomes publish through intrinsics captured while the module
	 * loaded and read every diagnostic option as an own property, so terminal settlement
	 * stays nonredirectable against a replaced intrinsic and against a polluted prototype
	 * alike. Active reentry permanently settles the instance with one exact cause-free
	 * `clone` refusal shared by the nested call, the outer call, and every later call.
	 *
	 * @param budget - Remaining nodes shared with an enclosing ownership operation; omitted for an independent snapshot
	 * @returns The settled JSON snapshot
	 * @throws {ContractError} When the source is inexact, cyclic, unreadable, or cloning is reentered
	 */
	clone(budget?: { left: number }): JSONValue
}

/**
 * Settles one JSON Schema snapshot of a retained schema, then replays it.
 *
 * @remarks
 * Construction retains the schema without observing it. The first
 * {@link clone} call settles once; later calls replay the exact same frozen
 * schema or exact same owned {@link ContractError}. Nonredirectable terminal
 * settlement releases populated traversal state before publishing that exact
 * result, while retaining the source and result afterward.
 */
export interface SchemaClonerInterface {
	/**
	 * Clones the retained schema into a deeply frozen identity-preserving graph.
	 *
	 * @remarks
	 * Executes one identity-memoized schema snapshot and replays the terminal result.
	 * Success returns the exact same deeply frozen graph without another source read.
	 * Success and failure both release traversal frames and the active memo through
	 * preconstructed references before nonredirectable terminal publication, while
	 * retaining the source and the exact root or class-owned error. Active reentry
	 * permanently settles the instance with one exact cause-free `clone` refusal shared by
	 * the nested call, the outer call, and every later call, and a property-read cause
	 * stays exact.
	 *
	 * @returns The settled JSON Schema snapshot
	 * @throws {ContractError} When traversal is unreadable or cloning is reentered
	 */
	clone(): JSONSchema
}

/**
 * Represents one captured property of an object shape, held as an ordered entry
 * rather than as a `Map` pair.
 *
 * @remarks
 * The published property population of a cloned object shape is decided by
 * walking these entries. A `Map` would be the natural carrier and the wrong
 * one: iterating it dispatches through `Map.prototype[Symbol.iterator]` and
 * destructuring each pair through `Array.prototype[Symbol.iterator]`, both
 * caller-writable, and an arity-preserving substitution there renames a
 * property inside a snapshot the package publishes as exact.
 */
export interface ShapeProperty {
	/** Holds the own enumerable key the property was captured under. */
	readonly key: string
	/** Holds the captured child shape, absent when the declaration held no shape. */
	readonly child: ContractShape | undefined
}

/**
 * Settles one contract-shape snapshot of a retained shape, then replays it.
 *
 * @remarks
 * Construction retains the shape without observing it. The first
 * {@link clone} call settles once; later calls replay the exact same frozen
 * shape or exact same owned {@link ContractError}. Nonredirectable terminal
 * settlement releases populated traversal state before publishing that exact
 * result, while retaining the source and result afterward.
 * Reentry permanently invalidates the active operation with one shared error.
 */
export interface ShapeClonerInterface {
	/**
	 * Clones the retained shape into a deeply frozen identity-preserving graph.
	 *
	 * @remarks
	 * Executes once and replays the terminal result. Each node's plain-record brand is
	 * required before discriminant observation; the retained declaration is captured and
	 * wired through descriptor-first stable reads and primitive `RegExp` scalar ownership,
	 * raw schemas are composed directly, the completed root is frozen and validated, and
	 * deferred fidelity is applied last. Success returns the exact deeply frozen root;
	 * failure rethrows the exact class-owned or adopted {@link ContractError}. Both
	 * release graph-working state through preconstructed references before nonredirectable
	 * terminal publication. Active reentry permanently settles the instance with one exact
	 * cause-free refusal shared by the nested call, the outer call, and every later call.
	 *
	 * @returns The settled contract-shape snapshot
	 * @throws {ContractError} When the declaration is malformed, unreadable, cyclic, too deep, or cloning is reentered
	 */
	clone(): ContractShape
}

/** Lists the seven standard JSON Schema `type` names. */
export type JSONSchemaType =
	| 'null'
	| 'boolean'
	| 'object'
	| 'array'
	| 'number'
	| 'integer'
	| 'string'

/**
 * Represents a JSON Schema fragment — the supported keyword vocabulary the
 * contract compiler emits and {@link RawShape} validates before embedding.
 *
 * @remarks
 * Intentionally lean (not the full ~50-keyword vocabulary): it carries only the
 * keywords `compileSchema` emits and the `format` the {@link stringToFormat} /
 * {@link samplesToFormat} inference heuristics (`valueToSchema` / `samplesToSchema`)
 * emit. `compileSchema` emits `format` for a date string (`'date'`) and a function
 * shape (`'function'`), and `not` only as the empty schema `{}`, which no JSON
 * instance satisfies; {@link RawShape} admits `not` in that form alone.
 * Recursive through `items` / `properties` / `additionalProperties` / `anyOf` /
 * `oneOf`. {@link createContract} owns and validates developer-authored shape
 * graphs; cycles and nesting past {@link COMPILE_DEPTH_LIMIT} fail with a coded
 * {@link ContractError} before artifact compilation.
 */
export interface JSONSchema {
	readonly type?: JSONSchemaType
	readonly description?: string
	readonly default?: JSONValue
	readonly enum?: readonly LiteralValue[]
	readonly minLength?: number
	readonly maxLength?: number
	readonly pattern?: string
	readonly format?: string
	readonly minimum?: number
	readonly maximum?: number
	readonly exclusiveMinimum?: number
	readonly exclusiveMaximum?: number
	readonly minItems?: number
	readonly maxItems?: number
	readonly items?: JSONSchema
	readonly properties?: Readonly<Record<string, JSONSchema>>
	readonly required?: readonly string[]
	readonly additionalProperties?: boolean | JSONSchema
	readonly anyOf?: readonly JSONSchema[]
	readonly oneOf?: readonly JSONSchema[]
	readonly not?: JSONSchema
}

/**
 * Lists the closed set of string formats {@link stringToFormat} recognizes.
 *
 * @remarks
 * Lowercase spec literals, matching the JSON Schema `format` vocabulary for
 * the subset the inferers detect: `'date-time'` / `'date'` / `'time'` are
 * ISO-8601 (validity-checked through `Date`, not pattern-only), `'uuid'` matches
 * RFC-4122 hex layout, `'email'` and `'uri'` are pragmatic (not full-spec)
 * shape checks. See {@link FORMAT_PATTERNS}.
 */
export type SchemaFormat = 'date-time' | 'date' | 'time' | 'uuid' | 'email' | 'uri'

/**
 * Holds the per-walk budgets {@link ValueToSchemaOptions} groups under `limits`.
 *
 * @remarks
 * `depth` is held at {@link INFER_DEPTH_LIMIT} through {@link sanitizeDepth},
 * so it NARROWS the walk and cannot widen it. `properties` caps the keys and
 * elements sampled per container and defaults to {@link INFER_BREADTH_LIMIT}
 * through {@link sanitizeBudget}, so a non-finite, negative, or fractional
 * value falls back to that default rather than flowing through.
 */
export interface ValueToSchemaLimits {
	readonly depth?: number
	readonly properties?: number
}

/**
 * Groups the options for {@link valueToSchema} / {@link samplesToSchema}.
 *
 * @remarks
 * The reverse direction of {@link compileSchema}: instead of emitting a
 * `JSONSchema` from a developer-authored `ContractShape`, these bounds tame
 * inference from an unknown runtime value (or a set of example values), which
 * — unlike a shape tree — may be arbitrarily deep, wide, or cyclic.
 *
 * @remarks
 * `limits` groups the two walk budgets; see {@link ValueToSchemaLimits}.
 * `format` (default `false`) emits a `format` keyword on a string leaf whose
 * value(s) unanimously match one {@link SchemaFormat} through {@link stringToFormat}
 * / {@link samplesToFormat}. `enum` (default `false`, multi-sample paths only)
 * emits an `enum` keyword for a low-cardinality, repeated primitive slot
 * instead of a bare `type`.
 */
export interface ValueToSchemaOptions {
	readonly limits?: ValueToSchemaLimits
	readonly closed?: boolean
	readonly format?: boolean
	readonly enum?: boolean
}

/**
 * Holds the per-walk memo the multi-sample walk behind {@link samplesToSchema}
 * owns, keyed by the ORDERED identities of the rows a slot collected.
 *
 * @remarks
 * `rows` is one step of a prefix chain: following the slot's rows in order
 * lands on the node that owns that exact row list, so two slots collecting the
 * same rows in the same order share one entry and two slots collecting
 * different rows never do. `schemas` holds that row list's already-inferred
 * results, keyed by EVERY budget and flag the emitted schema depends on
 * (remaining depth, breadth, `closed`, `format`, `enum`) — so the memo can
 * only ever return the schema a fresh call would have produced, and two
 * ordinary calls that differ in one flag cannot be served each other's answer.
 *
 * Build one with {@link buildSampleMemo} and give it to ONE walk. It is
 * traversal state, not a cache to keep: nothing is invalidated when a sample
 * row is later mutated.
 *
 * @example
 * ```ts
 * const memo = buildSampleMemo()
 * memo.rows.has({}) // false — a fresh node records nothing
 * ```
 */
export interface SampleMemo {
	readonly rows: WeakMap<object, SampleMemo>
	readonly schemas: Map<string, JSONSchema>
}

// === Contract shapes

/**
 * Describes a value declaratively — a declaration the shape builders build and
 * the compilers turn into a guard, a parser, a JSON Schema, and a generator.
 *
 * @remarks
 * A discriminated union keyed on `category`. Shapes nest (an `ArrayShape` holds an
 * element shape, an `ObjectShape` a map of them). {@link validateShape}
 * enforces an acyclic graph within {@link COMPILE_DEPTH_LIMIT}.
 */
export type ContractShape =
	| StringShape
	| NumberShape
	| BooleanShape
	| NullShape
	| LiteralShape
	| ArrayShape
	| ObjectShape
	| UnionShape
	| OptionalShape
	| NullableShape
	| JSONShape
	| ShapeShape
	| FunctionShape
	| UndefinedShape
	| InterfaceShape
	| RawShape

/**
 * Describes a string with optional length, pattern, and calendar-date constraints.
 *
 * @remarks
 * `min` and `max` count code points, as the `minLength` and `maxLength` the shape
 * emits do, so one astral character has a length of one. `date` restricts the string
 * to a calendar-valid `YYYY-MM-DD` and emits `format: 'date'`; a shape that declares
 * `date` declares no `pattern`.
 */
export interface StringShape {
	readonly category: 'string'
	readonly min?: number
	readonly max?: number
	/**
	 * Holds an unflagged pattern constraint; use inline pattern constructs for flag-like behavior.
	 * Builders and cloners expose an owned fresh frozen zero-state copy per read.
	 */
	readonly pattern?: RegExp
	readonly date?: boolean
	readonly description?: string
}

/**
 * Describes a number with optional bounds; `integer` restricts to whole numbers.
 *
 * @remarks
 * `min` and `max` are inclusive and emit `minimum` and `maximum`; `over` and `under` are
 * exclusive and emit `exclusiveMinimum` and `exclusiveMaximum`. Every bound is finite, and
 * bounds that no number satisfies refuse with code `range`.
 */
export interface NumberShape {
	readonly category: 'number'
	readonly min?: number
	readonly over?: number
	readonly max?: number
	readonly under?: number
	readonly integer?: boolean
	readonly description?: string
}

/** Describes a boolean — accepts only `true` or `false`. */
export interface BooleanShape {
	readonly category: 'boolean'
	readonly description?: string
}

/** Describes a null value — accepts only `null`. */
export interface NullShape {
	readonly category: 'null'
	readonly description?: string
}

/** Describes a literal — accepts exactly one of a fixed set of primitive values. */
export interface LiteralShape<T extends readonly LiteralValue[] = readonly LiteralValue[]> {
	readonly category: 'literal'
	readonly values: T
	readonly description?: string
}

/** Describes an array with an element shape and optional length bounds. */
export interface ArrayShape<S extends ContractShape = ContractShape> {
	readonly category: 'array'
	readonly items: S
	readonly min?: number
	readonly max?: number
	readonly description?: string
}

/**
 * Describes an object — a map of property names to child shapes.
 *
 * @remarks
 * A property whose shape is an {@link OptionalShape} may be absent; all others
 * are required. `additionalProperties` controls unknown keys, and each compiled
 * artifact acts on that setting in its own way. Closed (`undefined` / `false`):
 * the compiled guard rejects the object, the compiled auditor reports one
 * `'extra'` fault at the offending key, and the emitted schema sets
 * `additionalProperties: false` — while the compiled parser drops the key and
 * the compiled reporter stays silent, mirroring that parser. `true` accepts
 * unknown keys as-is, and a `ContractShape` validates them, in every artifact.
 *
 * A closed object, and one whose `additionalProperties` is a `ContractShape`, also
 * refuses an own member outside the enumerable view: a non-enumerable string key or
 * a symbol key. The guard answers `false`; the auditor reports a declared such member
 * as `'hidden'` in place of `'missing'`, an undeclared one as `'extra'` when closed and
 * `'hidden'` under a tail shape, and each symbol key as `'extra'` at the object with
 * its preview in `symbol`. The parser and the reporter keep the enumerable view, so
 * `explain` reports `'missing'` where `audit` reports `'hidden'`. An object with
 * `additionalProperties: true` runs no own-key count: it admits an undeclared
 * non-enumerable or symbol member, while a declared member outside the enumerable
 * view still reads as absent, so `is` answers `false` for a required one and `audit`
 * and `explain` report it `'missing'`.
 *
 * The `A` parameter carries the open-value shape into {@link Infer}, so a constrained
 * tail keeps its type in the inferred index signature.
 */
export interface ObjectShape<
	P extends Readonly<Record<string, ContractShape>> = Readonly<Record<string, ContractShape>>,
	A extends boolean | ContractShape = boolean | ContractShape,
> {
	readonly category: 'object'
	readonly properties: P
	readonly additionalProperties?: A
	readonly description?: string
}

/**
 * Describes a union — accepts a value matching any one variant (first match wins).
 *
 * @remarks
 * `mode` selects the emitted JSON Schema keyword and runtime matching rule:
 * `'anyOf'` (default) accepts the first matching variant, while `'oneOf'`
 * requires exactly one variant to match. When every variant is an object
 * declaring one required literal property and a value's own data property
 * equals a literal only one variant holds, that variant answers alone in both
 * modes, at the guard as at the parser, the auditor, and the reporter.
 */
export interface UnionShape<V extends readonly ContractShape[] = readonly ContractShape[]> {
	readonly category: 'union'
	readonly variants: V
	readonly mode?: 'anyOf' | 'oneOf'
	readonly description?: string
}

/**
 * Wraps an inner shape that may be absent (`undefined`).
 *
 * @remarks
 * `default` holds the JSON value the compiled parser fills when the property is
 * absent or `undefined`. It leaves `is`, `audit`, `explain`, and `generate`
 * unchanged, because an absent optional stays canonical. It must satisfy `inner`,
 * and it may sit only on a property of a closed object with no union or interface
 * ancestor, over an `inner` that refuses `undefined`.
 */
export interface OptionalShape<S extends ContractShape = ContractShape> {
	readonly category: 'optional'
	readonly inner: S
	readonly default?: JSONValue
}

/** Wraps an inner shape that may be `null`. */
export interface NullableShape<S extends ContractShape = ContractShape> {
	readonly category: 'nullable'
	readonly inner: S
}

/**
 * Describes a JSON passthrough — accepts any JSON value.
 *
 * @remarks
 * The compiled guard is a sound {@link isJSONValue} check (rejecting cycles,
 * functions, `NaN`, and `±Infinity`); the parser gates through that guard; the
 * schema is the empty schema `{}` (matches any JSON instance); the generator
 * emits a small deterministic {@link JSONValue}. Unlike {@link RawShape}, whose
 * guard accepts every defined value, this shape validates that a value is real JSON.
 */
export interface JSONShape {
	readonly category: 'json'
	readonly description?: string
}

/**
 * Describes a value that is a structurally valid contract declaration.
 *
 * @remarks
 * Acceptance is a successful {@link validateShape}, including its expansion bound.
 * Parsing preserves identity and never compiles the value or fills its defaults.
 * The shallow schema over-approximates declarations whose JSON projection preserves
 * their own enumerable data. Values with a different projection or no JSON projection
 * fall outside this schema, including custom `toJSON`, hidden keys, proxy omissions,
 * and extra members containing a BigInt or a cycle. Structural acceptance is unchanged.
 * It describes only the category and cannot
 * teach a language model to author a complete nested declaration. The guard decides.
 *
 * @example
 * ```ts
 * const declaration: ShapeShape = { category: 'shape' }
 * createContract(declaration).is(numberShape()) // true
 * ```
 */
export interface ShapeShape {
	readonly category: 'shape'
	readonly description?: string
}

/**
 * Configures the description of a shape-valued declaration.
 *
 * @example
 * ```ts
 * const options: ShapeShapeOptions = { description: 'A question declaration' }
 * shapeShape(options).description // 'A question declaration'
 * ```
 */
export interface ShapeShapeOptions {
	readonly description?: string
}

/**
 * Describes a callable value — accepts every function, a class constructor included.
 *
 * @remarks
 * The compiled guard is `isFunction` and the parser returns the value by identity. JSON
 * carries no function, so the emitted schema `{ not: {}, format: 'function' }` admits no
 * JSON instance; `format` names the member for a reader, and `description` appears only
 * when one is authored. The generator returns one frozen function that returns
 * `undefined`. {@link Infer} resolves the shape to `(...args: never[]) => unknown`, which
 * accepts every function and refuses a call that passes an argument; a call with no
 * argument still typechecks.
 *
 * @example
 * ```ts
 * const declaration: FunctionShape = { category: 'function' }
 * createContract(declaration).is(encodeURI) // true
 * ```
 */
export interface FunctionShape {
	readonly category: 'function'
	readonly description?: string
}

/**
 * Configures the description of a function-valued declaration.
 *
 * @example
 * ```ts
 * const options: FunctionShapeOptions = { description: 'Runs the schema migration' }
 * functionShape(options).description // 'Runs the schema migration'
 * ```
 */
export interface FunctionShapeOptions {
	readonly description?: string
}

/**
 * Describes the `undefined` value — accepts only `undefined`.
 *
 * @remarks
 * The compiled guard is `isUndefined`. A container keeps a present `undefined` member wherever
 * its child admits `undefined`: this leaf, a union with such an arm, or a nullable over such an
 * inner. An object property present as `undefined` keeps its key in the parsed record, and an
 * absent one stays absent. JSON carries no `undefined`, so the emitted schema
 * `{ not: {}, format: 'undefined' }` admits no JSON instance. The generator returns `undefined`.
 *
 * @example
 * ```ts
 * const declaration: UndefinedShape = { category: 'undefined' }
 * createContract(declaration).is(undefined) // true
 * ```
 */
export interface UndefinedShape {
	readonly category: 'undefined'
	readonly description?: string
}

/**
 * Configures the description of an `undefined`-valued declaration.
 *
 * @example
 * ```ts
 * const options: UndefinedShapeOptions = { description: 'No limit set' }
 * undefinedShape(options).description // 'No limit set'
 * ```
 */
export interface UndefinedShapeOptions {
	readonly description?: string
}

/**
 * Describes an implementation — a non-array object or a function that carries each declared member.
 *
 * @remarks
 * The compiled walk reads each declared member one time through `Reflect.get`, so an inherited
 * member and a prototype accessor satisfy the shape, and it never enumerates an undeclared
 * member. A member wrapped in {@link OptionalShape} passes when it reads `undefined`; every
 * other member that reads `undefined` faults `'missing'` unless its shape admits `undefined`.
 * The guard is the audit returning no fault, and the parser returns the value by identity when
 * the guard holds, so no member is copied, coerced, or filled. The emitted schema is
 * `{ type: 'object', format: 'interface', properties, required, additionalProperties: true }`.
 * The generator returns a frozen plain record of generated members. A member may not carry a
 * `default`, and the shape may not sit under a union at any depth; both refuse with code
 * `placement`.
 *
 * @example
 * ```ts
 * const declaration: InterfaceShape = {
 * 	category: 'interface',
 * 	members: { get: { category: 'function' } },
 * }
 * createContract(declaration).is(new Map()) // true
 * ```
 */
export interface InterfaceShape<
	P extends Readonly<Record<string, ContractShape>> = Readonly<Record<string, ContractShape>>,
> {
	readonly category: 'interface'
	readonly members: P
	readonly description?: string
}

/**
 * Configures the description of an implementation declaration.
 *
 * @example
 * ```ts
 * const options: InterfaceShapeOptions = { description: 'The session store' }
 * interfaceShape({}, options).description // 'The session store'
 * ```
 */
export interface InterfaceShapeOptions {
	readonly description?: string
}

/**
 * Describes a validated raw JSON Schema passthrough — embeds a supported schema fragment directly.
 *
 * @remarks
 * For values the shape DSL can't express. The fragment is checked recursively
 * against the lean {@link JSONSchema} vocabulary before it is accepted or
 * emitted; unsupported keywords and malformed keyword values throw a coded
 * {@link ContractError}. This is structural and keyword-domain validation,
 * not a full JSON Schema solver: it does not resolve cross-keyword
 * contradictions, `required`/`properties` membership, keyword/type coherence,
 * `enum`/`type` compatibility, or a closed `format` vocabulary. The compiled guard accepts every
 * top-level value except `undefined`, which is reserved as the parser failure
 * sentinel. Wrap the shape with {@link OptionalShape} to admit absence. Defined
 * values pass through unchanged, and the schema is emitted structurally
 * verbatim as an owned deeply frozen copy.
 */
export interface RawShape {
	readonly category: 'raw'
	readonly schema: JSONSchema
}

/**
 * Resolves the static TypeScript type a {@link ContractShape} describes.
 *
 * @remarks
 * Structural and recursive: optional object fields surface as optional
 * properties, nullable wrappers add `| null`, and a literal tuple becomes a
 * string/number/boolean-literal union.
 *
 * The first, non-distributive branch bails out to `unknown` when `S` is the
 * full widened {@link ContractShape} union. Several members of that union recurse
 * back into the whole union through their defaulted generics, so inferring the
 * full union is a fixed point that can never shrink — the compiler would fan
 * out until it aborts with TS2589. Bailing out lazily short-circuits that
 * fixed point (the untaken branch is never instantiated) while every narrow
 * shape and every partial union still flows through the exact following chain.
 *
 * The `ObjectShape` branch's `additionalProperties` guard (`[A] extends
 * [boolean | ContractShape]`) is likewise wrapped in a tuple to stay
 * non-distributive: a naked `A extends boolean | ContractShape` distributes
 * over a union `A`, fanning a wide `additionalProperties` type into one
 * {@link InferObject} instantiation per union member instead of one
 * instantiation over the whole union — the same TS2589 risk under repeated
 * nesting. {@link InferIndex} and {@link InferOpenIndex} apply the identical
 * tuple guard to their own `A` parameter for the same reason.
 */
export type Infer<S extends ContractShape> = [ContractShape] extends [S]
	? unknown
	: S extends ShapeShape
		? ContractShape
		: S extends FunctionShape
			? (...args: never[]) => unknown
			: S extends StringShape
				? string
				: S extends NumberShape
					? number
					: S extends BooleanShape
						? boolean
						: S extends NullShape
							? null
							: S extends { readonly category: 'literal'; readonly values: infer V }
								? V extends ReadonlyArray<infer L>
									? L
									: never
								: S extends { readonly category: 'array'; readonly items: infer I }
									? I extends ContractShape
										? ReadonlyArray<Infer<I>>
										: never
									: S extends ObjectShape<infer P, infer A>
										? P extends Readonly<Record<string, ContractShape>>
											? [A] extends [boolean | ContractShape]
												? InferObject<P, A>
												: never
											: never
										: S extends { readonly category: 'union'; readonly variants: infer V }
											? V extends readonly ContractShape[]
												? InferUnion<V>
												: never
											: S extends { readonly category: 'optional'; readonly inner: infer I }
												? I extends ContractShape
													? Infer<I> | undefined
													: never
												: S extends { readonly category: 'nullable'; readonly inner: infer I }
													? I extends ContractShape
														? Infer<I> | null
														: never
													: S extends JSONShape
														? JSONValue
														: S extends UndefinedShape
															? undefined
															: S extends InterfaceShape<infer P>
																? Readonly<
																		{
																			[
																				K in keyof P as P[K] extends {
																					readonly category: 'optional'
																				}
																					? never
																					: K
																			]: Infer<P[K]>
																		} & {
																			[
																				K in keyof P as P[K] extends {
																					readonly category: 'optional'
																				}
																					? K
																					: never
																			]?: P[K] extends {
																				readonly category: 'optional'
																				readonly inner: infer I
																			}
																				? I extends ContractShape
																					? Infer<I> | undefined
																					: never
																				: never
																		}
																	>
																: unknown

/**
 * Resolves {@link Infer} of an object shape's `properties` — the required keys, plus the
 * `optional`-wrapped keys as optional members, plus the index-signature
 * contribution of `additionalProperties` (see {@link InferIndex}).
 *
 * @remarks
 * The `[keyof P] extends [never]` split is hoisted to the front (rather than
 * folded into the intersection's second operand) so a pure record shape
 * (`P` empty) short-circuits straight to {@link InferIndex} without ever
 * building the `Readonly<{} & {}>` intersection shell — the clean
 * `Readonly<Record<string, V>>` {@link InferIndex} already returns. A closed
 * empty object (`P` empty, `A` `false`/absent) still resolves through
 * {@link InferIndex}'s own `[A] extends [false]` branch to
 * `Readonly<Record<never, never>>`, preserving the empty-closed-object result.
 * A shape with fixed properties always routes through {@link InferOpenIndex}.
 */
export type InferObject<
	P extends Readonly<Record<string, ContractShape>>,
	A extends boolean | ContractShape = false,
> = [keyof P] extends [never]
	? [A] extends [false]
		? Readonly<Record<never, never>>
		: InferIndex<A>
	: Readonly<
			{
				[K in keyof P as P[K] extends { readonly category: 'optional' } ? never : K]: Infer<P[K]>
			} & {
				[
					K in keyof P as P[K] extends { readonly category: 'optional' } ? K : never
				]?: P[K] extends {
					readonly category: 'optional'
					readonly inner: infer I
				}
					? I extends ContractShape
						? Infer<I>
						: never
					: never
			}
		> &
			InferOpenIndex<A>

/**
 * Computes the index-signature contribution of a pure record shape's `additionalProperties`
 * — the `recordShape` case, where `properties` is empty.
 *
 * @remarks
 * `false` (closed) contributes `unknown`, which collapses away in an
 * intersection — a closed object's {@link Infer} is unaffected. `true` (open,
 * unconstrained) contributes an `unknown`-valued index signature. A
 * {@link ContractShape} (open, constrained) contributes an index signature
 * typed to that shape's own `Infer` — sound here because there are no fixed
 * properties for the index to collide with.
 *
 * @remarks
 * The final `[A] extends [ContractShape]` guard is tuple-wrapped to stay
 * non-distributive, matching {@link Infer}'s own object-branch guard — see
 * that type's remarks for why a naked `extends` here would fan a wide `A`
 * into a union of `InferIndex` instantiations instead of one.
 */
export type InferIndex<A extends boolean | ContractShape> = [A] extends [false]
	? unknown
	: [A] extends [true]
		? { readonly [k: string]: unknown }
		: [A] extends [ContractShape]
			? { readonly [k: string]: Infer<A> }
			: unknown

/**
 * Computes the index-signature contribution of a MIXED object shape's
 * `additionalProperties` — one with both fixed `properties` and an open tail.
 *
 * @remarks
 * A typed index (`{ readonly [k: string]: Infer<A> }`) collapses any
 * differently-typed fixed property to `never` on intersection and makes the
 * object type unconstructable — TypeScript rejects assigning any property
 * whose type differs from the index value type. So when `A` is a
 * {@link ContractShape} here, the index is deliberately widened to
 * `{ readonly [k: string]: unknown }`: the static type stops over-claiming the
 * extra-key type while the runtime guard still validates extras against `A`.
 * `false` / `true` behave exactly as {@link InferIndex}.
 *
 * @remarks
 * The final `[A] extends [ContractShape]` guard is tuple-wrapped to stay
 * non-distributive, matching {@link Infer}'s own object-branch guard and
 * {@link InferIndex}'s tail — see {@link Infer}'s remarks for why a naked
 * `extends` here would fan a wide `A` into a union of instantiations.
 */
export type InferOpenIndex<A extends boolean | ContractShape> = [A] extends [false]
	? unknown
	: [A] extends [true]
		? { readonly [k: string]: unknown }
		: [A] extends [ContractShape]
			? { readonly [k: string]: unknown }
			: unknown

/** Resolves {@link Infer} of a union shape's `variants` — the union of each variant's inferred type. */
export type InferUnion<V extends readonly ContractShape[]> =
	V extends ReadonlyArray<infer U> ? (U extends ContractShape ? Infer<U> : never) : never

/** Strips the TOP-LEVEL `readonly` modifiers from {@link Infer} (a shallow strip — nested object/array properties stay readonly) — for consumers writing the parsed value's own fields. */
export type InferMutable<S extends ContractShape> = { -readonly [K in keyof Infer<S>]: Infer<S>[K] }

// === Shape builder options

/** Groups the options for {@link StringShape} (through `stringShape`). */
export interface StringShapeOptions {
	readonly min?: number
	readonly max?: number
	readonly pattern?: RegExp
	readonly date?: boolean
	readonly description?: string
}

/**
 * Groups the options for the `stringOf` guard builder.
 *
 * @remarks
 * The refinement half of {@link StringShapeOptions}: the same `min`, `max`, and
 * `pattern` members, without the `date` flag and the `description` a shape
 * carries for its emitted schema. A compiled date shape composes this guard with
 * {@link matchesCalendarDate}.
 */
export interface StringGuardOptions {
	readonly min?: number
	readonly max?: number
	readonly pattern?: RegExp
}

/**
 * Groups the options for {@link NumberShape} (through `numberShape` / `integerShape`).
 *
 * @remarks
 * `min` and `max` admit their own value; `over` admits a value greater than it and `under` a
 * value less than it.
 */
export interface NumberShapeOptions {
	readonly min?: number
	readonly over?: number
	readonly max?: number
	readonly under?: number
	readonly integer?: boolean
	readonly description?: string
}

/** Groups the options for {@link BooleanShape} (through `booleanShape`). */
export interface BooleanShapeOptions {
	readonly description?: string
}

/** Groups the options for {@link NullShape} (through `nullShape`). */
export interface NullShapeOptions {
	readonly description?: string
}

/** Groups the options for {@link JSONShape} (through `jsonShape`). */
export interface JSONShapeOptions {
	readonly description?: string
}

/** Groups the options for {@link LiteralShape} (through `literalShape`). */
export interface LiteralShapeOptions {
	readonly description?: string
}

/** Groups the options for {@link ArrayShape} (through `arrayShape`). */
export interface ArrayShapeOptions {
	readonly min?: number
	readonly max?: number
	readonly description?: string
}

/**
 * Groups the options for {@link ObjectShape} (through `objectShape`).
 *
 * @remarks
 * The `additionalProperties` key mirrors the JSON Schema `additionalProperties`
 * keyword and keeps that wording so a declaration and the schema it emits read
 * the same.
 */
export interface ObjectShapeOptions<A extends boolean | ContractShape = boolean | ContractShape> {
	readonly additionalProperties?: A
	readonly description?: string
}

/** Groups the options for record shapes (through `recordShape`). */
export interface RecordShapeOptions {
	readonly description?: string
}

/** Groups the options for {@link OptionalShape} (through `optionalShape`). */
export interface OptionalShapeOptions {
	readonly default?: JSONValue
}

/**
 * Groups the options for converting a JSON Schema (through `schemaToShape`).
 *
 * @remarks
 * `strict` (default `false`) refuses what the lenient conversion widens or
 * ignores, and closes an object with no `additionalProperties`.
 */
export interface SchemaToShapeOptions {
	readonly strict?: boolean
}

// === Contract reporting

/**
 * Names the kind of value a {@link Fault} expected — the shape-projected counterpart of
 * a `ContractShape`'s `category`.
 *
 * @remarks
 * The vocabulary is `'string'`, `'date'`, `'number'`, `'integer'`, `'boolean'`, `'null'`,
 * `'literal'`, `'array'`, `'object'`, `'union'`, `'json'`, `'shape'`, `'function'`, and
 * `'undefined'`.
 */
export type FaultKind =
	| 'string'
	| 'date'
	| 'number'
	| 'integer'
	| 'boolean'
	| 'null'
	| 'literal'
	| 'array'
	| 'object'
	| 'union'
	| 'json'
	| 'shape'
	| 'function'
	| 'undefined'

/**
 * Names the refinement a {@link Fault} of reason `'constraint'` violates.
 *
 * @remarks
 * The vocabulary is `'min'`, `'over'`, `'max'`, `'under'`, `'pattern'`, `'date'`, and `'integer'`.
 */
export type FaultConstraint = 'min' | 'over' | 'max' | 'under' | 'pattern' | 'date' | 'integer'

/**
 * Represents a single structured parse-failure diagnostic — one entry of an
 * {@link ContractInterface.explain} report.
 *
 * @remarks
 * A discriminated union on `reason`:
 * - `'type'` — the value could not coerce to `expected` at all.
 * - `'missing'` — a required object property was absent, a required interface member
 *   read `undefined`, or an array held a hole where its element shape admits `undefined`.
 * - `'constraint'` — the value coerced to `expected` but violated one
 *   refinement (`min` / `max` / `pattern` / `date` / `integer`); `limit` carries the
 *   violated bound/pattern when applicable.
 * - `'variant'` — an `anyOf`-mode union matched no variant; `variants` is the
 *   variant count, followed (in the report) by the closest variant's own faults.
 * - `'oneOf'` — a `oneOf`-mode union matched zero or two-or-more variants;
 *   `matched` is the raw match count.
 *
 * A union whose arms a required literal property can tell apart reports the named
 * arm's own faults in place of either, and when the value names no one arm, `key`
 * and `expected` on these two say which property would and what it may hold.
 */
export type Fault =
	| {
			readonly reason: 'type'
			readonly path: FieldPath
			readonly expected: FaultKind
			readonly received: string
	  }
	| { readonly reason: 'missing'; readonly path: FieldPath; readonly expected: FaultKind }
	| {
			readonly reason: 'constraint'
			readonly path: FieldPath
			readonly expected: FaultKind
			readonly constraint: FaultConstraint
			readonly limit?: number | string
			readonly received: string
	  }
	| {
			readonly reason: 'variant'
			readonly path: FieldPath
			readonly variants: number
			readonly key?: string
			readonly expected?: readonly LiteralValue[]
	  }
	| {
			readonly reason: 'oneOf'
			readonly path: FieldPath
			readonly matched: number
			readonly key?: string
			readonly expected?: readonly LiteralValue[]
	  }

/**
 * Represents a key present on a value that its closed object shape does not declare, or an own
 * key other than an index or `length` on a value its array shape describes.
 *
 * @remarks
 * The final path segment is the offending key, or `symbol` names it: a symbol key adds no
 * segment, so its fault sits at the object or the array and `symbol` holds the key's preview. No value is
 * read or carried — an undeclared key faults on its presence alone.
 */
export interface ExtraFault {
	readonly reason: 'extra'
	readonly path: FieldPath
	readonly symbol?: string
}

/**
 * Represents an own member outside the enumerable view that a closed or tail-shaped object
 * refuses.
 *
 * @remarks
 * The final path segment is the non-enumerable string key. A declared member reports this
 * fault in place of `missing`, and a tail-shaped object reports it for an undeclared one. The
 * correction is always to send the member as plain data; no value is read or carried.
 */
export interface HiddenFault {
	readonly reason: 'hidden'
	readonly path: FieldPath
}

/** Covers every fault an audit reports — the parse faults plus undeclared and hidden keys. */
export type AuditFault = Fault | ExtraFault | HiddenFault

// === Contract compilation

/**
 * Represents a deterministic random source returning a value in `[0, 1)`.
 *
 * @remarks
 * The seed source `generate` draws from. A source that throws, or returns a value
 * outside `[0, 1)`, fails as a `random` {@link ContractError} raised by {@link
 * drawRandom}, never as a silently skewed value.
 */
export type RandomFunction = () => number

/** Reads the current upper bound of an indexed walk. */
export type LengthReader = () => number

/**
 * Evaluates a compiled node at one diagnostic path.
 *
 * @remarks
 * `built` is true when this package built `path`, and absent or false for a caller's path.
 */
export type EvaluationFunction<T> = (value: unknown, path: readonly string[], built?: boolean) => T

/**
 * Represents a compiled strict-domain diagnostic — the shape of `compileAuditor`
 * bound to one shape.
 *
 * @remarks
 * The optional `path` is the prefix every fault this call reports is rooted at,
 * so a nested walk can name where it started. A contract's
 * {@link ContractInterface.audit} takes only the value, because no contract
 * consumer injects a root path; a function of this type is assignable to that
 * property, so one compiled function can serve both surfaces.
 */
export type AuditorFunction = (value: unknown, path?: readonly string[]) => readonly AuditFault[]

/**
 * Represents a compiled coercive-domain diagnostic — the shape of
 * `compileReporter` bound to one shape.
 *
 * @remarks
 * The counterpart of {@link AuditorFunction} for the wider preimage `parse`
 * maps into the domain, with the same optional root-path prefix and the same
 * assignability to {@link ContractInterface.explain}.
 */
export type ReporterFunction = (value: unknown, path?: readonly string[]) => readonly Fault[]

/**
 * Represents a compiled seed-data source — the shape of `compileGenerator` bound
 * to one shape.
 *
 * @remarks
 * An absent `random` selects the invocation's own wall-clock-seeded source, so
 * a generator retains no randomness between calls.
 *
 * @remarks
 * Named for the SEED DATA it produces rather than for the `generator` getter it
 * serves, which is the one place this package's compiled-diagnostic types
 * break their own symmetry with {@link AuditorFunction} and
 * {@link ReporterFunction}. `GeneratorFunction` is already taken twice over: it
 * is a realm global (the constructor every `function*` reports), and it is the
 * exact string {@link isGeneratorFunction} compares against. Publishing a type
 * of that name beside that guard would put two contradictory meanings of one
 * word in one barrel, where `isGeneratorFunction(contract.generate)` answers
 * `false` for a value the types call a `GeneratorFunction`.
 */
export type SeederFunction<T> = (random?: RandomFunction) => T

/**
 * Represents a compiled owning admission — the `own` member of a {@link ContractInterface}.
 *
 * @remarks
 * The generic call returns the owned value at the argument's static type, because `Infer` types a
 * function member as `(...args: never[]) => unknown`; the unannotated call returns the contract's type.
 */
export interface OwnerFunction<T> {
	<V extends T>(value: V): Result<V, ContractRefusal>
	(value: unknown): Result<T, ContractRefusal>
}

/**
 * Represents where an owned snapshot holds a value by identity instead of copying it.
 *
 * @remarks
 * A compiler derives one plan per declaration node below which an interface sits; absence means
 * that no interface sits below the position, so every plain record and array there is copied.
 * `held` marks an interface position. `properties` holds every declared object key, each with
 * its plan or `undefined`, `tail` the plan of an undeclared key, and `items` the plan of an array
 * element.
 *
 * @example
 * ```ts
 * const plan: CapturePlan = {
 * 	held: false,
 * 	properties: { store: { held: true, properties: {}, tail: undefined, items: undefined } },
 * 	tail: undefined,
 * 	items: undefined,
 * }
 * ```
 */
export interface CapturePlan {
	readonly held: boolean
	readonly properties: Readonly<Record<string, CapturePlan | undefined>>
	readonly tail: CapturePlan | undefined
	readonly items: CapturePlan | undefined
}

/**
 * Validates one retained contract-shape source on demand.
 *
 * @remarks
 * Construction does not observe the source. Every {@link validate} call is an
 * independent live validation pass over its current state.
 *
 * Its one readonly data property is {@link expansion}. {@link validateShape} reads it
 * to apply {@link COMPILE_NODE_LIMIT}, and `refuseExpansion` refuses an absent
 * measurement rather than reading it as a small count.
 */
export interface ShapeValidatorInterface {
	/**
	 * Reports the number of nodes the last successful {@link validate} found the
	 * retained declaration expands into, counting one per node per incoming
	 * edge — the size of the TREE every compiled artifact would build from this
	 * DAG.
	 * `undefined` before the first successful pass and after a failed one, because
	 * no pass measured one.
	 */
	readonly expansion: number | undefined

	/**
	 * Validates the retained shape declaration.
	 *
	 * @remarks
	 * Runs one fresh live declaration pass over the source's current state; construction
	 * observed nothing. A malformed declaration throws a coded {@link ContractError}, and
	 * reentry throws `ShapeValidator.validate: shape validation may not be reentered` with
	 * code `structure` at the root path.
	 *
	 * @returns Nothing when the declaration is valid
	 * @throws {ContractError} When the declaration is malformed, cyclic, or too deep
	 */
	validate(): void
}

/**
 * Represents a compiled contract — the lockstep outputs derived from one shape.
 *
 * @remarks
 * Built by `createContract`: `is` narrows, `audit` diagnoses strict rejection,
 * `parse` coerces (returning the typed value or `undefined`), `schema` is an
 * owned deeply frozen emitted JSON Schema, `explain` reports the structured
 * faults behind a failed `parse`, `generate` produces deterministic seed
 * data from a {@link RandomFunction} (defaulting to a wall-clock-seeded source
 * when none is supplied), and `own` admits an owned snapshot of a value.
 *
 * LOCKSTEP means derived from one owned snapshot of the shape, not agreeing on
 * which values to accept: `is` and `schema` describe the contract's canonical
 * domain, while `parse` is a map into that domain whose preimage is
 * deliberately larger (it coerces leaves and drops a closed object's undeclared
 * keys). `audit` diagnoses the domain; `explain` diagnoses the map.
 *
 * READ STABILITY is the precondition on both soundness laws — `audit` against
 * `is`, `explain` against `parse`. Each law relates two separate calls, and
 * every call reads the value it is handed, so both hold for a STABLE value: one
 * whose observable reads do not change between calls. A getter that answers a
 * declared string on its first read and a number on its second, or a `Proxy`
 * whose traps change behavior mid-flight, can leave `audit` empty and still
 * fail `is`; no law spanning two calls can promise otherwise, and no artifact
 * re-reads a value to close the gap. This is a statement of scope, not a hedge:
 * for primitives and data-only structures whose entire observable read surface
 * stays stable across both calls, both laws hold exactly as written.
 * `Object.freeze` alone does not establish that condition because it is shallow
 * and does not stabilize accessors.
 */
export interface ContractInterface<T> {
	readonly schema: JSONSchema
	readonly is: Guard<T>
	/**
	 * Coerces a readable value to the contract's type, or returns `undefined`.
	 *
	 * @remarks
	 * Coercion (`'36'` → `36`) and every leaf refinement (`min` / `max` /
	 * `pattern`) both apply, so every non-`undefined` result satisfies `is`.
	 * Honest invalidity answers `undefined`, while a failed required object,
	 * interface member, JSON, or dense-array index read throws the shared coded
	 * refusal — the two outcomes stay distinguishable.
	 *
	 * @param value - The value to coerce
	 * @returns The typed value, or `undefined` when the value is readable and invalid
	 * @throws {ContractError} When a required read fails
	 */
	parse(value: unknown): T | undefined
	/**
	 * Reports every strict fault a value has against this contract.
	 *
	 * @remarks
	 * An empty report means the value is strictly valid. Soundness invariant:
	 * `audit(v).length === 0` if and only if `is(v)`, for a value whose reads are
	 * stable across calls (see the read-stability precondition on
	 * {@link ContractInterface}). It is the report for the stricter of the two
	 * domains, so a coercible leaf and a closed object's undeclared key both
	 * fault here and neither faults in `explain`. An own member outside the
	 * enumerable view of a closed or tail-shaped object faults here as `'hidden'`
	 * or `'extra'`, while `explain` reads the enumerable view and reports a
	 * declared such member as `'missing'`.
	 *
	 * @param value - The value to check
	 * @returns The faults found, empty when the value is strictly valid
	 */
	audit(value: unknown): readonly AuditFault[]
	/**
	 * Reports every structured parse fault a value has against this contract.
	 *
	 * @remarks
	 * An empty report means the value is valid. Soundness invariant:
	 * `explain(v).length === 0` if and only if `parse(v) !== undefined`, for a
	 * value whose reads are stable across calls (see the read-stability
	 * precondition on {@link ContractInterface}) — explain mirrors `parse`'s
	 * coercion, not the stricter `is`, and `audit` is the report that mirrors
	 * `is`. An `undefined` that `is` admits parses to itself, so its report is
	 * empty. Faults are listed in stable pre-order (declared key/index order).
	 *
	 * @param value - The value to check
	 * @returns The faults found, empty when the value parses successfully
	 */
	explain(value: unknown): readonly Fault[]
	/**
	 * Produces deterministic seed data for this contract.
	 *
	 * @remarks
	 * Compiled with the contract, so a call draws rather than recompiles, and an
	 * absent `random` selects a source seeded inside the door's own boundary. The
	 * generator retains no randomness between calls.
	 *
	 * @param random - The sample source, defaulting to a wall-clock-seeded one
	 * @returns A value satisfying this contract
	 * @throws {ContractError} When the declaration cannot be satisfied, or when the sample source fails
	 */
	generate(random?: RandomFunction): T
	/**
	 * Admits an owned snapshot of a value and returns the parser's value, at the argument's static type.
	 *
	 * @remarks
	 * Reads each own enumerable string member and each present index of a plain record or array one
	 * time, into a frozen copy, and admits that copy as {@link admitValue} would. A value at an
	 * interface position, any other object, and every function are held by identity.
	 *
	 * @param value - The value to own
	 * @returns The parser's value over the snapshot, or the refusal
	 */
	own<V extends T>(value: V): Result<V, ContractRefusal>
	// The unannotated call: the parser's value at the contract's type.
	own(value: unknown): Result<T, ContractRefusal>
}

/**
 * Owns one contract shape's compiled artifacts plus their bundle, lazily.
 *
 * @remarks
 * Construction observes nothing. The FIRST getter read owns the declaration
 * once, validates that owned graph once, and indexes each unique node and
 * structural edge once into children-before-parent order; every artifact family
 * is then one postorder pass over that index, so a shared child costs its
 * authored nodes rather than its paths. A getter builds its own family and no
 * other, except where an artifact genuinely consumes another — `parser`,
 * `reporter` and `generator` resolve union membership through the compiled
 * guard, so they build it too, and `guard`, `parser` and `reporter` answer an
 * interface node from its audit, so they plan the audits when the graph holds
 * one, and `owner` builds the guard, the auditor, and the parser it judges with. `contract`
 * requests every root in getter order.
 *
 * Every getter REPLAYS its exact artifact: reading one twice returns the same
 * function or graph by identity, and {@link contract}'s members are those
 * exact values. One terminal lifecycle covers preparation and every family, so
 * a failure anywhere settles the compiler permanently — later getters rethrow
 * that exact error while an artifact already handed out stays usable, because
 * each one is self-contained. Cross-getter reentry (only reachable through a
 * caller accessor the declaration exposes) invalidates the nested read, the
 * interrupted outer read, and every later read with one shared cause-free
 * error.
 *
 * After every family exists, the compiler releases its working set — the owned
 * graph, the node index, the order, and every family plan. A compiler read for
 * one artifact and then kept holds that whole set for as long as you keep the
 * compiler. A compiled artifact is the opposite: each one closes over the child
 * entries its family needed while that family was built, so it answers on its
 * own and outlives the compiler that produced it. When one artifact is what you
 * want, keep the artifact and let the compiler go.
 *
 * It declares no call-signature member, so its whole surface is the readonly data
 * properties: `schema` (a {@link JSONSchema}), `guard` (a `Guard<Infer<S>>`), `parser`
 * (a `Parser<Infer<S>>`), `auditor` (an {@link AuditorFunction}), `reporter` (a {@link
 * ReporterFunction}), `generator` (a `SeederFunction<Infer<S>>`), `owner` (an {@link
 * OwnerFunction}), and `contract` (a `ContractInterface<Infer<S>>`). `contract` is the frozen
 * bundle whose own enumerable keys are `schema`, `is`, `parse`, `audit`, `explain`,
 * `generate`, and `own` in that order, each holding the exact value the corresponding getter
 * publishes — `contract.is` is exactly `compiler.guard`, by identity rather than as a copy.
 *
 * @example
 * ```ts
 * const compiler = new ContractCompiler(stringShape({ min: 1 }))
 * compiler.guard('Ada') // true
 * ```
 */
export interface ContractCompilerInterface<S extends ContractShape> {
	/** Returns the emitted JSON Schema, deeply frozen and shared-identity preserving. */
	readonly schema: JSONSchema
	/** Returns the compiled strict guard. */
	readonly guard: Guard<Infer<S>>
	/** Returns the compiled coercive parser. */
	readonly parser: Parser<Infer<S>>
	/** Returns the compiled strict-domain diagnostic. */
	readonly auditor: AuditorFunction
	/** Returns the compiled coercive-domain diagnostic. */
	readonly reporter: ReporterFunction
	/** Returns the compiled seed-data source. */
	readonly generator: SeederFunction<Infer<S>>
	/** Returns the compiled owning admission. */
	readonly owner: OwnerFunction<Infer<S>>
	/** Returns the frozen bundle whose values are the artifacts declared earlier. */
	readonly contract: ContractInterface<Infer<S>>
}

// === Constructor options

/** Classifies a field declaration handled by option resolution. */
export type OptionCategory = 'required' | 'optional' | 'default' | 'lazy' | 'group'

/** Classifies why option resolution refused an input. */
export type OptionFaultReason = 'record' | 'read' | 'unknown' | 'missing' | 'invalid'

/** Describes a single failure observed while resolving constructor options. */
export interface OptionFault {
	/** Names the structural or value failure reason. */
	readonly reason: OptionFaultReason
	/** Locates the failing option path relative to the root object. */
	readonly path: FieldPath
	/** Names the option key involved when applicable. */
	readonly key?: string
	/** States the descriptive limit applied to the field when supplied. */
	readonly limit?: string
	/** Lists the declared keys when an unknown option key is reported. */
	readonly known?: readonly string[]
	/** Carries the raw observed value when a value check failed. */
	readonly received?: unknown
	/** Carries the originating error thrown while reading a container or key. */
	readonly cause?: unknown
}

/** Configures an optional post-validation normalization step on an option field. */
export interface OptionNormalizeOptions<TValue, TNormalized = TValue> {
	/** Transforms a validated value before storing it in the resolved record. */
	readonly normalize?: (value: TValue) => TNormalized
}

/** Configures validation metadata and normalization for one option field. */
export interface OptionFieldOptions<TValue, TNormalized = TValue> extends OptionNormalizeOptions<
	TValue,
	TNormalized
> {
	/** States the descriptive constraint included in invalid-option diagnostics. */
	readonly limit?: string
}

/** Maps an option fault to the domain error that resolution throws. */
export type OptionRefusalHandler = (fault: OptionFault) => Error

/** Validates cross-field invariants on an already resolved options record. */
export type OptionCheckHandler<TResolved extends object> = (resolved: TResolved) => void

/** Derives additional immutable properties from an already resolved options record. */
export type OptionComputeHandler<TResolved extends object, TComputed extends object> = (
	resolved: TResolved,
) => TComputed

/** Configures resolution diagnostics, cross-field checks, and computed properties. */
export interface OptionResolutionOptions<
	TResolved extends object,
	TComputed extends object = Record<never, never>,
> {
	/** Names the public entry point used in default error messages. */
	readonly door?: string
	/** Prefixes fault paths when resolving a sub-structure. */
	readonly path?: FieldPath
	/** Overrides default fault-to-error mapping with a domain error builder. */
	readonly refuse?: OptionRefusalHandler
	/** Validates relationships across resolved fields after individual resolution. */
	readonly check?: OptionCheckHandler<TResolved>
	/** Computes derived properties added to the returned frozen options object. */
	readonly compute?: OptionComputeHandler<TResolved, TComputed>
}

/** Describes a mandatory option field validated by a guard. */
export interface RequiredOptionField<TValue, TNormalized = TValue, TParam = TValue> {
	/** Identifies this descriptor as a required field. */
	readonly category: 'required'
	/** Marks the field as always present when resolved. */
	readonly optional: false
	/** Validates raw input supplied for this option. */
	readonly guard: Guard<TValue>
	/** States the optional descriptive limit shown on failure. */
	readonly limit?: string
	/** Transforms a validated value before inclusion. */
	readonly normalize?: (value: TParam) => TNormalized
}

/** Describes an optional option field omitted from the output when `undefined`. */
export interface OptionalOptionField<TValue, TNormalized = TValue, TParam = TValue> {
	/** Identifies this descriptor as an optional field. */
	readonly category: 'optional'
	/** Marks the field as omitted when absent or `undefined`. */
	readonly optional: true
	/** Validates non-`undefined` input supplied for this option. */
	readonly guard: Guard<TValue>
	/** States the optional descriptive limit shown on failure. */
	readonly limit?: string
	/** Transforms a validated value before inclusion. */
	readonly normalize?: (value: TParam) => TNormalized
}

/** Describes an option field with an eager fallback applied only when `undefined`. */
export interface DefaultOptionField<TValue, TNormalized = TValue, TParam = TValue> {
	/** Identifies this descriptor as a statically defaulted field. */
	readonly category: 'default'
	/** Marks the field as always present when resolved. */
	readonly optional: false
	/** Validates caller input as well as the eagerly checked fallback. */
	readonly guard: Guard<TValue>
	/** Supplies the fallback value used when input is absent or `undefined`. */
	readonly fallback: TValue
	/** States the optional descriptive limit shown on failure. */
	readonly limit?: string
	/** Transforms a validated value before inclusion. */
	readonly normalize?: (value: TParam) => TNormalized
}

/** Describes an option field whose fallback is created lazily on `undefined`. */
export interface LazyOptionField<TValue, TNormalized = TValue, TParam = TValue> {
	/** Identifies this descriptor as a lazily defaulted field. */
	readonly category: 'lazy'
	/** Marks the field as always present when resolved. */
	readonly optional: false
	/** Validates caller input as well as values produced by `create`. */
	readonly guard: Guard<TValue>
	/** Produces the default value only when caller input is absent or `undefined`. */
	readonly create: () => TValue
	/** States the optional descriptive limit shown on failure. */
	readonly limit?: string
	/** Transforms a validated value before inclusion. */
	readonly normalize?: (value: TParam) => TNormalized
}

/** Describes a nested plain-record option group resolved recursively by field schema. */
export interface GroupOptionField<
	TFields extends OptionFieldMap = OptionFieldMap,
	TOptional extends boolean = boolean,
	TNormalized = ResolvedOptionMap<TFields>,
	TParam = ResolvedOptionMap<TFields>,
> {
	/** Identifies this descriptor as a nested group field. */
	readonly category: 'group'
	/** Marks whether absent or `undefined` group input omits the entire group key. */
	readonly optional: TOptional
	/** Declares the field schema resolved recursively for this group. */
	readonly fields: TFields
	/** Transforms the resolved nested record before storing it under the group key. */
	readonly normalize?: (value: TParam) => TNormalized
}

/** Unites all option field descriptor forms recognized by option resolution. */
export type OptionField =
	| RequiredOptionField<unknown, unknown, never>
	| OptionalOptionField<unknown, unknown, never>
	| DefaultOptionField<unknown, unknown, never>
	| LazyOptionField<unknown, unknown, never>
	| GroupOptionField<OptionFieldMap, boolean, unknown, never>

/** Maps option names to their declared field descriptors. */
export type OptionFieldMap = Readonly<Record<string, OptionField>>

/** Accepts a partial or undefined source record whose own keys may hold `undefined`. */
export type OptionSource<TOptions extends object> =
	| {
			readonly [K in keyof TOptions]?: TOptions[K] | undefined
	  }
	| undefined

/** Extracts the resolved value type produced by one field descriptor. */
export type ResolvedOptionField<TField> =
	TField extends RequiredOptionField<unknown, infer TNormalized, never>
		? TNormalized
		: TField extends OptionalOptionField<unknown, infer TNormalized, never>
			? TNormalized
			: TField extends DefaultOptionField<unknown, infer TNormalized, never>
				? TNormalized
				: TField extends LazyOptionField<unknown, infer TNormalized, never>
					? TNormalized
					: TField extends GroupOptionField<OptionFieldMap, boolean, infer TNormalized, never>
						? TNormalized
						: never

/** Selects keys from a field map whose descriptors yield optional properties. */
export type OptionalOptionKeys<TFields extends OptionFieldMap> = {
	[K in keyof TFields]-?: TFields[K] extends { readonly optional: true } ? K : never
}[keyof TFields]

/** Computes the frozen object type resolved from a field descriptor map. */
export type ResolvedOptionMap<TFields extends OptionFieldMap> = {
	readonly [K in Exclude<keyof TFields, OptionalOptionKeys<TFields>>]: ResolvedOptionField<
		TFields[K]
	>
} & {
	readonly [K in OptionalOptionKeys<TFields>]?: ResolvedOptionField<TFields[K]>
}

/** Combines a resolved field map with any derived properties returned by `compute`. */
export type ResolvedOptions<
	TFields extends OptionFieldMap,
	TComputed extends object = Record<never, never>,
> = keyof TComputed extends never
	? ResolvedOptionMap<TFields>
	: Omit<ResolvedOptionMap<TFields>, keyof TComputed> & {
			readonly [K in keyof TComputed]: TComputed[K]
		}

/** Constrains a field map so every key and resolved output aligns with `TOptions`. */
export type OptionFieldsFor<TOptions extends object> = {
	readonly [K in keyof TOptions]-?:
		| RequiredOptionField<unknown, Exclude<TOptions[K], undefined>, never>
		| DefaultOptionField<unknown, Exclude<TOptions[K], undefined>, never>
		| LazyOptionField<unknown, Exclude<TOptions[K], undefined>, never>
		| GroupOptionField<OptionFieldMap, false, Exclude<TOptions[K], undefined>, never>
		| (undefined extends TOptions[K]
				? | OptionalOptionField<unknown, Exclude<TOptions[K], undefined>, never>
					| GroupOptionField<OptionFieldMap, true, Exclude<TOptions[K], undefined>, never>
				: never)
}

/** Verifies at the type level that `TFields` declares the exact keys of `TOptions`. */
export type ExactOptionKeys<TFields extends OptionFieldMap, TOptions extends object> =
	Exclude<keyof TFields, keyof TOptions> extends never
		? Exclude<keyof TOptions, keyof TFields> extends never
			? TFields
			: never
		: never

/** Produces a partial readonly record with `undefined` value possibilities stripped. */
export type DefinedPick<T extends object> = {
	readonly [K in keyof T as Exclude<T[K], undefined> extends never ? never : K]?: Exclude<
		T[K],
		undefined
	>
}

/**
 * Memoizes compiled-node evaluations by plan and object identity for one synchronous call.
 *
 * @remarks
 * Primitive values pass directly to the `plan` function without caching; object and function
 * values memoize per `(plan, value)` pair, caching only empty-array answers when the `clean`
 * flag is true.
 */
export interface EvaluationScopeInterface {
	/**
	 * Evaluates a node plan within this scope, memoizing object and function answers by identity.
	 *
	 * @param plan - The compiled node evaluator to call on a cache miss
	 * @param value - The value being evaluated
	 * @param path - The diagnostic path passed to the `plan` function; defaults to an empty path
	 * @param clean - If true, memoizes only empty-array answers; if false, memoizes every answer. Default: false
	 * @param built - If true, signals that this package built the `path` array; if false, signals a caller path. Default: false
	 * @returns The evaluated or memoized answer
	 * @throws {ContractError} Thrown when the `plan` parameter is not a function
	 */
	evaluate<T>(
		plan: EvaluationFunction<T>,
		value: unknown,
		path?: readonly string[],
		clean?: boolean,
		built?: boolean,
	): T
}

/**
 * Builds closed contract shapes describing the audit-fault union.
 */
export interface FaultShaperInterface {
	/**
	 * Builds a closed fault union whose inferred values satisfy the audit fault contract.
	 *
	 * @returns A fresh closed union shape matching every audit fault variant
	 */
	build(): AuditFaultShape
}

/**
 * Retains and recalls key-order validation plans for one compiled closed-object guard.
 */
export interface KeyPlanCacheInterface {
	/**
	 * Returns the plan kept for a key order, or `undefined` value when none answers it.
	 *
	 * @param keys - The ordered own enumerable keys observed on a candidate record
	 * @returns The matching frozen key-plan steps, or `undefined` value on a cache miss
	 */
	recall(keys: readonly string[]): readonly KeyStep[] | undefined
	/**
	 * Keeps the frozen plan for an accepted key order while room remains and every key is declared.
	 *
	 * @param keys - The accepted key order to cache
	 */
	retain(keys: readonly string[]): void
}

/**
 * Publishes a frozen contract bundle whose function members compile together on first use.
 */
export interface LazyContractInterface {
	/**
	 * Compiles the schema from the owned declaration and publishes the deferred contract bundle.
	 *
	 * @returns The frozen contract bundle, in the key order the `ContractCompiler` class uses
	 * @throws {ContractError} Thrown when the owned declaration cannot emit a valid schema
	 */
	publish(): ContractInterface<unknown>
}

/**
 * Tracks active recursion depth for one deferred guard thunk.
 */
export interface LazyGuardInterface<T> {
	/**
	 * Tests one value within the guard's shared recursion allowance.
	 *
	 * @param value - The unknown value to test
	 * @returns True if the deferred guard accepts the value within the `GUARD_DEPTH_LIMIT` cap; false otherwise
	 */
	test(value: unknown): value is T
}

/**
 * Produces a deterministic mulberry32 sequence of unit-interval numbers in the `[0, 1)` range.
 */
export interface RandomSourceInterface {
	/**
	 * Advances the generator and returns its next unit-interval value.
	 *
	 * @returns A deterministic number in the `[0, 1)` range
	 */
	next(): number
}

/**
 * Infers one JSON Schema over a retained sample list.
 */
export interface SampleInfererInterface {
	/**
	 * Infers one JSON Schema over the retained sample list.
	 *
	 * @returns The inferred schema
	 * @throws {ContractError} Thrown when a sample row cannot be read
	 */
	infer(): JSONSchema
}

/**
 * Converts a retained JSON Schema into a validating contract shape.
 */
export interface SchemaShaperInterface {
	/**
	 * Converts the retained schema into a validating contract shape.
	 *
	 * @returns The built shape, widened wherever a lenient schema is inexpressible
	 * @throws {ContractError} Thrown when schema traversal fails, or when a strict conversion refuses
	 */
	shape(): ContractShape
}

/**
 * Runs one contract-shape validation pass and handles reentry invalidation.
 */
export interface ShapePassInterface {
	/**
	 * Invalidates this pass and throws the same refusal on every reentry.
	 *
	 * @throws {ContractError} Thrown on every call with the pass's shared cause-free reentry refusal
	 */
	interrupt(): never
	/**
	 * Validates the captured source and returns its expansion.
	 *
	 * @returns The number of expanded nodes in the validated declaration
	 * @throws {ContractError} Thrown when the declaration is malformed, cyclic, too deep, unreadable, or reentered
	 */
	validate(): number
}

/**
 * Groups the construction options for the {@link ValueCloner} class.
 */
export interface ValueClonerOptions {
	/** Declares where the snapshot holds values by identity instead of copying them. */
	readonly plan?: CapturePlan
}

/**
 * Settles one frozen snapshot of a value according to an optional capture plan, then replays it.
 */
export interface ValueClonerInterface {
	/**
	 * Returns the settled snapshot of the retained value.
	 *
	 * @returns The snapshot
	 * @throws {ContractError} Thrown when the snapshot passes the `CLONE_NODE_LIMIT` cap, or a member or the value cannot be read
	 */
	clone(): unknown
}

/**
 * Names the edit operation carried by a {@link ValueDelta}.
 *
 * @remarks
 * `'add'` introduces a key or trailing array element, `'remove'` deletes one, and `'replace'`
 * swaps the value at a path.
 */
export type ValueDeltaOperation = 'add' | 'remove' | 'replace'

/**
 * Represents one key-aligned JSON difference between two finite acyclic values.
 *
 * @remarks
 * `path` reuses {@link FieldPath}: the root uses `[]`, and nested object keys and array indices
 * appear as ordered string segments.
 *
 * @example
 * ```ts
 * const delta: ValueDelta = { path: ['count'], operation: 'replace', before: 1, after: 2 }
 * ```
 */
export interface ValueDelta {
	/** Holds the path where the difference occurs. */
	readonly path: FieldPath
	/** Names the edit applied at the path. */
	readonly operation: ValueDeltaOperation
	/** Holds the prior value for `'remove'` and `'replace'` entries. */
	readonly before?: unknown
	/** Holds the next value for `'add'` and `'replace'` entries. */
	readonly after?: unknown
}

/**
 * Names the edit operation carried by a {@link SequenceEdit}.
 *
 * @remarks
 * `'keep'` marks an equal pair, `'insert'` marks a target-only element, and `'delete'` marks a
 * source-only element.
 */
export type SequenceEditOperation = 'keep' | 'insert' | 'delete'

/**
 * Represents one linear-space Myers edit between two ordered sequences.
 *
 * @remarks
 * `'keep'` carries both `before` and `after` indices, `'delete'` carries `before`, and `'insert'`
 * carries `after`.
 *
 * @example
 * ```ts
 * const edit: SequenceEdit<string> = { operation: 'insert', value: 'b', after: 1 }
 * ```
 */
export interface SequenceEdit<T> {
	/** Names the sequence edit operation. */
	readonly operation: SequenceEditOperation
	/** Holds the element value carried by the edit. */
	readonly value: T
	/** Holds the zero-based source index for `'keep'` and `'delete'` edits. */
	readonly before?: number
	/** Holds the zero-based target index for `'keep'` and `'insert'` edits. */
	readonly after?: number
}

/**
 * Configures structural JSON outlining and path selection for {@link truncateValue}.
 *
 * @remarks
 * `measure` defaults to UTF-16 `text.length`, and `limit` defaults to `FAULT_TEXT_LIMIT`.
 *
 * @example
 * ```ts
 * const options: TruncateValueOptions = { limit: 256, entries: 3, text: 40 }
 * ```
 */
export interface TruncateValueOptions {
	/** Caps the measured size of the serialized JSON outline. */
	readonly limit?: number
	/** Caps container depth before deeper branches collapse to counts. */
	readonly depth?: number
	/** Caps the number of leading elements kept in each array. */
	readonly entries?: number
	/** Caps the UTF-16 length kept for each string when clipped. */
	readonly text?: number
	/** Selects a nested branch to outline instead of the root value. */
	readonly path?: FieldPath
	/** Measures serialized JSON text; defaults to UTF-16 string length. */
	readonly measure?: (text: string) => number
}

/**
 * Infers a JSON Schema fragment for one retained value.
 */
export interface ValueInfererInterface {
	/**
	 * Infers a JSON Schema fragment for the retained value.
	 *
	 * @returns The inferred schema fragment
	 * @throws {ContractError} Thrown when a traversed container cannot be read
	 */
	infer(): JSONSchema
}
