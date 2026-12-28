import type {
	ContractCode,
	ContractShape,
	FaultConstraint,
	FaultKind,
	JSONSchemaType,
} from './types.js'

/**
 * Lists the fields recognized for every contract declaration category, frozen.
 *
 * @example
 * ```ts
 * SHAPE_FIELDS.shape // ['description']
 * ```
 */
export const SHAPE_FIELDS: Readonly<Record<string, readonly string[]>> = Object.freeze({
	string: Object.freeze(['min', 'max', 'pattern', 'date', 'description']),
	number: Object.freeze(['integer', 'min', 'over', 'max', 'under', 'description']),
	boolean: Object.freeze(['description']),
	null: Object.freeze(['description']),
	literal: Object.freeze(['values', 'description']),
	array: Object.freeze(['items', 'min', 'max', 'description']),
	object: Object.freeze(['properties', 'additionalProperties', 'description']),
	union: Object.freeze(['variants', 'mode', 'description']),
	optional: Object.freeze(['inner', 'default']),
	nullable: Object.freeze(['inner']),
	json: Object.freeze(['description']),
	raw: Object.freeze(['schema']),
	shape: Object.freeze(['description']),
	function: Object.freeze(['description']),
	undefined: Object.freeze(['description']),
	interface: Object.freeze(['members', 'description']),
} satisfies Record<ContractShape['category'], readonly string[]>)

/**
 * Holds the registry-global key used to recognize {@link ContractError} values
 * across package copies.
 *
 * @remarks
 * The descriptor stores the branded value itself. Recognition compares that
 * identity, so a transparent proxy cannot forward its target's brand as its
 * own. The registry makes the key discoverable; it is a recognition mechanism,
 * not an unforgeable provenance marker.
 */
export const CONTRACT_ERROR_BRAND = Symbol.for('@orkestrel/contract.ContractError')

// === Captured host operations

/**
 * Captures every host operation this package dispatches through, while this
 * module evaluates.
 *
 * @remarks
 * THE answer to a defect class that mutated four times before anyone stated it
 * as a class. A caller can replace a global constructor, a static, a prototype
 * member, or a symbol-keyed hook, and a replacement can fail by THROWING, which
 * a boundary contains, or by LYING, which no boundary can
 * see. `Object.freeze = (value) => value` lies, and that is the
 * worse failure: every cloner succeeds, publishes a mutable graph, and the caller
 * cannot tell that the package's central guarantee evaporated.
 *
 * Containment cannot close that, because there is nothing to contain — only
 * capture can, and only capture taken while this module evaluates. A module's
 * initializers run at import, so a reference read here is whatever was
 * installed at the moment THIS module evaluated, and reading it later, at the
 * call site, is reading whatever the caller most recently installed. "Before any
 * caller code runs" is the tempting phrasing and it is false in exactly the case
 * the following limit names, so it is not used.
 *
 * The limit that follows, stated as a limit rather than as a guarantee: capture
 * is only as early as this package's own evaluation. A consumer module that
 * evaluates BEFORE `@orkestrel/contract` — ESM evaluates imports in source
 * order — chooses what this table captures, and no mechanism inside the package
 * can reach code that ran before the package existed. That precondition is
 * outside this package's control, and an adversary who holds it can replace the
 * package wholesale rather than bother with the table, so it is named here
 * instead of defended.
 *
 * Membership rule, stated so a reviewer can apply it and an added call site knows
 * where to go: **every host operation this package dispatches by name whose
 * result a published answer depends on.** That admits statics, constructors and
 * namespaces, and — this is the part the earlier wording got wrong by writing
 * the rule from the rows instead of the rows from the rule — it admits a
 * PROTOTYPE member on the same terms, including an ACCESSOR's getter,
 * dispatched onto the package's own receiver through {@link INTRINSICS.reflect.apply}.
 * A round that read `Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')`
 * per call had captured nothing: capture is decided by WHEN the reference is
 * taken, not by which reflective spelling takes it.
 *
 * Collection membership needs a data structure rather than one operation, and
 * answering it from an exported class's `has` method reproduces the whole defect
 * one prototype higher, because every consumer can rewrite that method. The rule
 * has no exception
 * for it: `Set.prototype.has` / `.add` / `.forEach`,
 * `Map.prototype.has` / `.forEach`, and
 * `WeakSet.prototype.has` / `.add` / `.delete` are ordinary rows here, dispatched
 * onto collections this package built and no caller holds, and every membership
 * and visitation answer in the package is asked through the module-scope
 * functions {@link matchesMember} / {@link admitMember} /
 * {@link matchesVisited} / {@link admitVisited} / {@link omitVisited}. A module
 * binding is not a property, so there is no member on that path to replace.
 *
 * The walk-collection exclusion the earlier wording carried — "a redirect
 * corrupts it inside a boundary and the door refuses, which is loud" — was
 * false in the direction the corpus itself installs. `WeakSet.prototype.has`
 * answering `false` does not make a cyclic clone refuse; it removes the
 * termination bound, and a door that never returns is the one failure no
 * boundary can report. Visitation state is captured here for that reason.
 *
 * @example
 * ```ts
 * INTRINSICS.freeze(snapshot) // the genuine Object.freeze, whatever the caller installed
 * ```
 */
export const INTRINSICS = Object.freeze({
	/** Captures `Object.freeze` — the operation the ownership guarantee is made of. */
	freeze: Object.freeze,
	/** Captures `Object.isFrozen` — the independent check that the guarantee actually held. */
	frozen: Object.isFrozen,
	/** Captures `Object.keys` — the own enumerable string-key population of a snapshot. */
	keys: Object.keys,
	/** Captures `Object.values` — the own enumerable value population of a snapshot. */
	values: Object.values,
	/** Captures `Object.hasOwn` — own presence, so no read leaves a container for its prototype. */
	own: Object.hasOwn,
	/** Captures `Object.is` — `SameValue`, so a `NaN` or signed-zero comparison stays exact. */
	same: Object.is,
	/** Captures `Object.create` — the null-prototype and prototype-pinned accumulators. */
	create: Object.create,
	/** Captures `Proxy` for non-array indexed views. */
	proxy: Proxy,
	/** Captures `Object.getOwnPropertyDescriptor` — value observation that runs no accessor. */
	describe: Object.getOwnPropertyDescriptor,
	/** Captures `Object.defineProperty` — exact placement of an own data property. */
	define: Object.defineProperty,
	/** Captures `Object.defineProperties` — sparse snapshot construction. */
	definitions: Object.defineProperties,
	/** Captures `Object.getPrototypeOf` — the record-brand observation. */
	prototype: Object.getPrototypeOf,
	/** Captures `Object.getOwnPropertySymbols` — the own-symbol population. */
	symbols: Object.getOwnPropertySymbols,
	/** Captures `Object.getOwnPropertyNames` — the own string-key population, enumerable or not. */
	names: Object.getOwnPropertyNames,
	/** Captures `Object.prototype` — the realm-local plain-record prototype identity. */
	base: Object.prototype,
	/**
	 * Captures the proxy-visible operations, grouped because that is what separates them:
	 * each reports the trap's exact answer where `Object`'s preceding flat peer
	 * reports the target's.
	 *
	 * @remarks
	 * Frozen on its own, so the sub-entity is as immutable as the table holding
	 * it. `describe`, `define`, and `prototype` name the same operations their
	 * flat peers name, and the group is what tells a reader which of the two a
	 * call site asked for.
	 */
	reflect: Object.freeze({
		/** Captures `Reflect.get` — a proxy-visible read that reports the trap's exact answer. */
		read: Reflect.get,
		/** Captures `Reflect.set` — a proxy-visible write. */
		write: Reflect.set,
		/** Captures `Reflect.ownKeys` — the complete own-key population, strings and symbols. */
		members: Reflect.ownKeys,
		/** Captures `Reflect.has` — a proxy-visible presence observation. */
		present: Reflect.has,
		/** Captures `Reflect.getOwnPropertyDescriptor` — the reflective descriptor observation. */
		describe: Reflect.getOwnPropertyDescriptor,
		/** Captures `Reflect.defineProperty` — placement that answers instead of throwing. */
		define: Reflect.defineProperty,
		/** Captures `Reflect.getPrototypeOf` — the reflective prototype observation. */
		prototype: Reflect.getPrototypeOf,
		/** Captures `Reflect.apply` — dispatch of a captured method onto its receiver. */
		apply: Reflect.apply,
		/** Captures `Reflect.construct` — construction with an explicit new target. */
		construct: Reflect.construct,
	}),
	/** Captures `Number.isFinite` — the finite-bound test every numeric shape refuses on. */
	finite: Number.isFinite,
	/** Captures `Number.isInteger` — the integer-budget test the inference caps refuse on. */
	integer: Number.isInteger,
	/** Captures `Number.isSafeInteger` — the safe-integer test every length bound refuses on. */
	safe: Number.isSafeInteger,
	/** Captures `Number.isNaN` — the calendar-validity test for a parsed instant. */
	nan: Number.isNaN,
	/** Captures `Array.isArray` — array identity across realms. */
	array: Array.isArray,
	/** Captures `JSON.stringify` — the escaping used by previews and canonical text. */
	stringify: JSON.stringify,
	/** Captures `JSON.parse` — document decoding. */
	decode: JSON.parse,
	/** Captures `Math.floor` — index and quantity flooring. */
	floor: Math.floor,
	/** Captures `Math.ceil` — index and quantity ceiling. */
	ceil: Math.ceil,
	/** Captures `Math.max` — bound selection. */
	max: Math.max,
	/** Captures `Math.min` — bound selection. */
	min: Math.min,
	/** Captures `Math.imul` — the seeded generator's mixing step. */
	imul: Math.imul,
	/** Captures `String` — primitive text coercion. */
	text: String,
	/** Captures `Number` — primitive numeric coercion. */
	numeric: Number,
	/** Captures `RegExp` — pattern construction from captured source and flags. */
	pattern: RegExp,
	/**
	 * Captures `RegExp.prototype.exec` — THE pattern membership answer, dispatched through
	 * `apply`.
	 *
	 * @remarks
	 * `test` is deliberately absent. `RegExp.prototype.test` is spec-defined in
	 * terms of `RegExpExec`, which re-reads `exec` OFF THE RECEIVER and calls it
	 * when it is callable, so capturing `test` and dispatching it still asks
	 * whatever the caller installed on `RegExp.prototype.exec`. Only
	 * `RegExp.prototype.exec` itself is `RegExpBuiltinExec`, which reads the
	 * pattern's internal slots and no member at all. A capture that still routes
	 * through the replaced member is not a capture.
	 */
	captures: RegExp.prototype.exec,
	/** Captures the `RegExp.prototype.source` getter — the pattern text a published schema embeds, dispatched through `apply`. */
	expression: Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get,
	/** Captures the `RegExp.prototype.flags` getter — the flag text an owned pattern is rebuilt from, dispatched through `apply`. */
	modifiers: Object.getOwnPropertyDescriptor(RegExp.prototype, 'flags')?.get,
	/** Captures `Array` — array construction. */
	list: Array,
	/** Captures `Int32Array` — linear-space sequence-diff buffers. */
	int32Array: Int32Array,
	/** Captures `Array.prototype.sort` — the deterministic ordering every published schema is emitted in, dispatched through `apply`. */
	order: Array.prototype.sort,
	/** Captures `Array.prototype.some` for short-circuit membership checks. */
	some: Array.prototype.some,
	/** Captures `Array.prototype.every` for short-circuit checks that every entry passes. */
	every: Array.prototype.every,
	/** Captures `Array.prototype.findIndex`, including reads of sparse positions. */
	find: Array.prototype.findIndex,
	/** Captures `Array.prototype.forEach` for indexed visits of owned arrays. */
	each: Array.prototype.forEach,
	/** Captures `Array.from` for ordered array construction. */
	from: Array.from,
	/** Captures `Array.prototype.reduce` for derived aggregate values. */
	fold: Array.prototype.reduce,
	/** Captures `Iterator.prototype.reduce` — ordered lazy reduction. */
	reduce: Iterator.prototype.reduce,
	/** Captures `Array.prototype.filter` for derived selections. */
	select: Array.prototype.filter,
	/** Captures `Array.prototype.map` for derived projections. */
	project: Array.prototype.map,
	/** Captures `Array.prototype.flatMap` — ordered list expansion. */
	expand: Array.prototype.flatMap,
	/** Captures `Array.prototype.toReversed` — reverse-order derivation. */
	flip: Array.prototype.toReversed,
	/** Captures `Array.prototype.values` for owned iterable construction. */
	iterator: Array.prototype.values,
	/** Captures `Array.prototype.keys` — an indexed cursor that reads length per step. */
	indices: Array.prototype.keys,
	/** Captures the native array iterator advance operation. */
	advance: Object.getPrototypeOf([][Symbol.iterator]()).next,
	/** Captures `String.prototype.slice` — the window a preview encodes, dispatched through `apply`. */
	slice: String.prototype.slice,
	/** Captures `Array.prototype.join` — text assembly from derived parts. */
	join: Array.prototype.join,
	/** Captures `Function.prototype.bind` for a receiver-bound host operation. */
	bind: Function.prototype.bind,
	/** Captures `Object.fromEntries` for derived records. */
	record: Object.fromEntries,
	/** Captures `Object.setPrototypeOf` for owned record prototypes. */
	rebase: Object.setPrototypeOf,
	/** Captures `Map` — keyed working state. */
	map: Map,
	/** Captures `Map.prototype.get` — a memo read whose answer a published graph embeds, dispatched through `apply`. */
	fetch: Map.prototype.get,
	/** Captures `Map.prototype.set` — a memo write a published graph is later assembled from, dispatched through `apply`. */
	store: Map.prototype.set,
	/** Captures `Map.prototype.has` — a memo presence answer that decides whether a node is captured, dispatched through `apply`. */
	keyed: Map.prototype.has,
	/** Captures `Map.prototype.forEach` — the only full view of a caller's `Map` that runs no iterator, dispatched through `apply`. */
	pairs: Map.prototype.forEach,
	/** Captures `Set` — membership working state. */
	set: Set,
	/** Captures `Set.prototype.union` — construction without a live `add` dispatch. */
	union: Set.prototype.union,
	/** Captures `Set.prototype.has` — THE membership answer every published verdict rests on, dispatched through `apply`. */
	member: Set.prototype.has,
	/** Captures `Set.prototype.add` — collection of one more member, dispatched through `apply`. */
	admit: Set.prototype.add,
	/** Captures `Set.prototype.forEach` — the only full view of a caller's `Set` that runs no iterator, dispatched through `apply`. */
	sweep: Set.prototype.forEach,
	/** Captures `Set.prototype.delete` — settlement of an active operation. */
	remove: Set.prototype.delete,
	/** Captures the `Set.prototype.size` getter — the emptiness answer of a registry this package built, dispatched through `apply`. */
	count: Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get,
	/** Captures `Set.prototype.values` — an ordered cursor over a registry this package built, dispatched through `apply`. */
	cursor: Set.prototype.values,
	/** Captures the native set iterator advance operation. */
	step: Object.getPrototypeOf(new Set().values()).next,
	/** Captures `WeakMap` — object-keyed working state. */
	weakMap: WeakMap,
	/** Captures `WeakMap.prototype.get` — an object-keyed memo read a published graph embeds, dispatched through `apply`. */
	recall: WeakMap.prototype.get,
	/** Captures `WeakMap.prototype.set` — an object-keyed memo write, dispatched through `apply`. */
	retain: WeakMap.prototype.set,
	/** Captures `WeakSet` — object-membership working state. */
	weakSet: WeakSet,
	/** Captures `WeakSet.prototype.has` — the visitation answer every traversal's termination rests on, dispatched through `apply`. */
	tracked: WeakSet.prototype.has,
	/** Captures `WeakSet.prototype.add` — entry onto the active path, dispatched through `apply`. */
	track: WeakSet.prototype.add,
	/** Captures `WeakSet.prototype.delete` — exit from the active path, dispatched through `apply`. */
	untrack: WeakSet.prototype.delete,
	/** Captures `Error` — the internal marker an engine throws into its own contained walk. */
	error: Error,
	/** Captures `Date` — calendar validation of an ISO instant. */
	date: Date,
	/** Captures `Date.prototype.getTime` — the calendar verdict a published `format` rests on, dispatched through `apply`. */
	instant: Date.prototype.getTime,
	/** Captures `Date.now` — the wall-clock reading a default generator seed is drawn from. */
	now: Date.now,
})

/**
 * Lists the canonical text of each array index from `0` through `255`, frozen.
 *
 * @remarks
 * {@link collectArrayEntries} compares a reflected own-key population against these texts
 * instead of coercing each index per call. A reader bounds its index by the list's `length`
 * and coerces past it, because a read past the end answers from `Array.prototype`.
 *
 * @example
 * ```ts
 * INDEX_TEXTS[7] // '7'
 * ```
 */
export const INDEX_TEXTS: readonly string[] = Object.freeze(
	Array.from({ length: 256 }, (_entry, index) => String(index)),
)

// JSON-related constants. Kept as plain frozen data so the shipped combinators
// and parsers operate on them directly — there is deliberately no bespoke
// JSON-Schema guard (`.claude/rules/patterns.md` § Validation and contracts — the
// deep recursive validators stay out by design).

/**
 * Lists the seven standard JSON Schema `type` names, frozen.
 *
 * @remarks
 * The runtime source of truth for the {@link JSONSchemaType} vocabulary. Compose
 * it with the shipped primitives instead of reaching for a bespoke guard:
 * `literalOf(...JSON_SCHEMA_TYPES)` is the guard, and
 * `parseEnum(value, JSON_SCHEMA_TYPES)` / `parseEnumField(record, path, JSON_SCHEMA_TYPES)`
 * is the parser.
 *
 * @example
 * ```ts
 * import { JSON_SCHEMA_TYPES, literalOf, parseEnumField } from '@orkestrel/contract'
 *
 * const isSchemaType = literalOf(...JSON_SCHEMA_TYPES) // Guard<JSONSchemaType>
 * parseEnumField(schema, 'type', JSON_SCHEMA_TYPES)    // JSONSchemaType | undefined
 * ```
 */
export const JSON_SCHEMA_TYPES: readonly JSONSchemaType[] = Object.freeze([
	'null',
	'boolean',
	'object',
	'array',
	'number',
	'integer',
	'string',
])

/**
 * Lists the JSON Schema annotations a strict `schemaToShape` conversion admits on any node, frozen.
 *
 * @remarks
 * Each asserts nothing about a value, so a converted shape drops it without loss, except
 * `description`, which the shape keeps. A strict conversion admits them beside every
 * keyword it reads, the function leaf `{ not: {}, format: 'function' }` and the undefined
 * leaf `{ not: {}, format: 'undefined' }` included.
 *
 * @example
 * ```ts
 * SCHEMA_ANNOTATIONS.includes('title') // true
 * SCHEMA_ANNOTATIONS.at(-1) // 'examples'
 * ```
 */
export const SCHEMA_ANNOTATIONS = Object.freeze([
	'title',
	'description',
	'$schema',
	'$id',
	'$comment',
	'deprecated',
	'readOnly',
	'writeOnly',
	'examples',
] as const)

/**
 * Lists the JSON Schema keywords a strict `schemaToShape` conversion reads, frozen.
 *
 * @remarks
 * The keywords a shape can honour, plus {@link SCHEMA_ANNOTATIONS}. Every other keyword
 * refuses. `pattern`, `format`, and `not` are absent because no compiled shape asserts
 * them, so a schema holding one would convert to a shape wider than the schema it came
 * from. The exceptions are `format: 'date'` on a string node, which a strict conversion
 * reads as a date string shape, `format: 'interface'` on an object node, which it reads
 * as an interface shape, the function leaf `{ not: {}, format: 'function' }`,
 * which it reads as a function shape, and the undefined leaf
 * `{ not: {}, format: 'undefined' }`, which it reads as an undefined shape.
 *
 * @example
 * ```ts
 * STRICT_SCHEMA_KEYWORDS.includes('title') // true
 * STRICT_SCHEMA_KEYWORDS.includes('pattern') // false
 * ```
 */
export const STRICT_SCHEMA_KEYWORDS: readonly string[] = Object.freeze([
	'type',
	...SCHEMA_ANNOTATIONS,
	'default',
	'enum',
	'minLength',
	'maxLength',
	'minimum',
	'maximum',
	'exclusiveMinimum',
	'exclusiveMaximum',
	'minItems',
	'maxItems',
	'items',
	'properties',
	'required',
	'additionalProperties',
	'anyOf',
	'oneOf',
])

/**
 * Lists every declared {@link ContractCode} refusal category, frozen.
 *
 * @remarks
 * The runtime source of truth for the {@link ContractCode} vocabulary, and the
 * one list every membership test over it reads: `readValue` decides from it
 * whether a caller-supplied code is declared, and `isContractError` decides
 * from it whether a candidate error carries a declared one. A code added to the
 * union is added here, so neither test can drift from the type or from the
 * other.
 *
 * @example
 * ```ts
 * import { CONTRACT_CODES, literalOf } from '@orkestrel/contract'
 *
 * const isContractCode = literalOf(...CONTRACT_CODES) // Guard<ContractCode>
 * ```
 */
export const CONTRACT_CODES: readonly ContractCode[] = Object.freeze([
	'bound',
	'range',
	'empty',
	'placement',
	'structure',
	'literal',
	'cycle',
	'pattern',
	'generate',
	'random',
	'clone',
	'depth',
	'expansion',
])

/**
 * Lists every {@link FaultKind}, frozen.
 *
 * @remarks
 * The runtime source of truth for the vocabulary, which {@link isFault} reads.
 *
 * @example
 * ```ts
 * FAULT_KINDS.includes('string') // true
 * ```
 */
export const FAULT_KINDS: readonly FaultKind[] = Object.freeze([
	'string',
	'date',
	'number',
	'integer',
	'boolean',
	'null',
	'literal',
	'array',
	'object',
	'union',
	'json',
	'shape',
	'function',
	'undefined',
])

/**
 * Lists every {@link FaultConstraint}, frozen.
 *
 * @remarks
 * The runtime source of truth for the vocabulary, which {@link isFault} reads.
 *
 * @example
 * ```ts
 * FAULT_CONSTRAINTS.includes('min') // true
 * ```
 */
export const FAULT_CONSTRAINTS: readonly FaultConstraint[] = Object.freeze([
	'min',
	'over',
	'max',
	'under',
	'pattern',
	'date',
	'integer',
])

// Reporting-surface bounds (`compileReporter` / `compileAuditor` —
// `ContractInterface.explain` / `ContractInterface.audit`).

/**
 * Caps at `64` the number of {@link Fault} / {@link AuditFault} entries a single
 * `explain` or `audit` report ever returns, frozen.
 *
 * @remarks
 * Bounds BOTH reports against untrusted input (a giant array, a wide record)
 * — `compileReporter` and `compileAuditor` each collect faults in stable
 * pre-order and stop after this cap is reached, and every recursive call slices
 * to it, so the report size (and the work to build it) stays finite and
 * deterministic at every nesting level regardless of the input's size. Size a
 * diagnostic surface off this constant and it bounds `audit` exactly as it
 * bounds `explain`.
 */
export const FAULT_LIMIT = 64

/**
 * Caps at `64` the length in UTF-16 code units of every {@link preview} result, frozen.
 *
 * @remarks
 * The cap covers the whole preview, its quotes, its trailing `…`, and a
 * bigint's `n` included, for every input. A longer rendering is clipped with `…`, so a
 * {@link Fault}'s `received` field never embeds an unbounded amount of
 * untrusted text, and the {@link describeFaultLine} function prints it as
 * written.
 */
export const PREVIEW_LIMIT = 64

// Runtime recursion and generation bounds.

/**
 * Caps the active recursion or JSON container depth for runtime guards, frozen.
 *
 * @remarks
 * Bounds explicitly recursive guards before the JavaScript call stack becomes
 * the limiting mechanism. It also caps array/plain-record containers on each
 * active path inspected by {@link matchesJSONDepth}: noncontainers are depth
 * zero, an empty container is depth one, 512 containers pass, and the 513th
 * fails. Active cycle edges do not add a level.
 *
 * @example
 * ```ts
 * GUARD_DEPTH_LIMIT // 512
 * ```
 */
export const GUARD_DEPTH_LIMIT = 512

/**
 * Caps at `512` the supported nesting depth of a compiled contract shape, frozen.
 *
 * @remarks
 * {@link validateShape} rejects the next level
 * with a depth-coded {@link ContractError} before recursive artifact
 * compilation begins, so a finite but pathologically deep developer-authored
 * shape fails predictably instead of reaching the JavaScript call-stack limit.
 *
 * @example
 * ```ts
 * COMPILE_DEPTH_LIMIT // 512
 * ```
 */
export const COMPILE_DEPTH_LIMIT = 512

/**
 * Caps at `16384` the number of nodes a compiled artifact may expand a shape into,
 * frozen.
 *
 * @remarks
 * A shape graph is a DAG; every compiled artifact is a TREE. A declaration may
 * therefore be tiny and its schema, guard, parser, reporter, auditor and
 * generated value enormous: `objectShape({ left: node, right: node })` nested
 * thirty times is thirty-one authored nodes that expand into more than a
 * billion emitted ones. Sharing one child is ordinary authoring, not an attack,
 * and the compilers cannot fold the expansion away without publishing a schema
 * whose members alias each other.
 *
 * So the cost is BOUNDED rather than paid. {@link validateShape} and
 * {@link ContractCompiler} preparation both count the nodes the declaration
 * expands into (one per node, summed over every incoming edge) and refuse past
 * this cap through {@link refuseExpansion}, with an `expansion`-coded
 * {@link ContractError}. Ownership is deliberately NOT bounded by it:
 * {@link cloneShape} and {@link ownShape} preserve shared-child identity, so
 * they answer a shared-child graph in time proportional to its authored nodes
 * and keep working above this cap.
 *
 * This cap does not bound compilation, because the compilers do not expand a
 * DAG. Every artifact family is one entry per unique node, so the boundary
 * preceding declaration compiles its unique nodes in about a millisecond.
 * What does expand is what a CONSUMER materializes from the artifacts: the
 * value `generate` builds, and the document a compiled schema serializes to,
 * are trees of exactly this size. The cap survives as a bound on what a caller
 * can be handed, not on what the compiler pays.
 *
 * @example
 * ```ts
 * COMPILE_NODE_LIMIT // 16384
 * ```
 */
export const COMPILE_NODE_LIMIT = 16_384

/**
 * Caps at `31` the number of object keys one compiled presence mask carries, frozen.
 *
 * @remarks
 * A compiled object plan decides which declared keys a value carries. The keys
 * it asks about are fixed when the plan is built, so the plan assigns each one a
 * bit position once and a call ORs one bit per own key it finds and compares the
 * result against the full mask — no per-call collection, and one integer compare
 * instead of one membership dispatch per declared key.
 *
 * The bound is the width a JavaScript bitwise operand has: `1 << position`
 * evaluates on a 32-bit signed integer, so positions run `0` through `30` and a
 * mask stays positive. A declaration with more keys than this is ordinary
 * authoring rather than an attack, so it is answered rather than refused:
 * {@link ContractCompiler} builds no position record for it and its compiled
 * guard, parser, auditor, and reporter decide presence from a collected key
 * vocabulary instead. Both branches answer identically; only the cost differs.
 *
 * @example
 * ```ts
 * PRESENCE_MASK_LIMIT // 31
 * ```
 */
export const PRESENCE_MASK_LIMIT = 31

/**
 * Caps at `4` the number of key plans one compiled closed-object guard keeps, frozen.
 *
 * @remarks
 * A compiled closed-object guard answers a value through the full key walk and,
 * after a walk that accepts, keeps that value's key order as a plan: one
 * {@link KeyStep} entry per key, in order. A later value whose own enumerable keys
 * arrive in a kept order is answered by asking each step's guard in turn, with
 * no presence or vocabulary question. The guard learns only from an accepted
 * walk, never evicts, and stops learning at this count, so the plans it keeps
 * are those of the earliest accepted key orders. Every other key order takes the
 * full walk. Both paths answer identically; only the cost differs.
 *
 * @example
 * ```ts
 * KEY_PLAN_LIMIT // 4
 * ```
 */
export const KEY_PLAN_LIMIT = 4

/**
 * Caps at `262144` the number of nodes one JSON snapshot may produce, frozen.
 *
 * @remarks
 * JSON persistence is a TREE, so `cloneJSONValue` / `cloneJSONRecord`
 * deliberately duplicate a repeated noncyclic alias into distinct equal
 * branches — `clone.primary !== clone.fallback` is a documented guarantee, not
 * an accident, and a memo would silently take it away. The price of that
 * guarantee is that output size is exponential in the number of shared aliases:
 * an ordinary in-memory graph of twenty-one objects, a few hundred bytes,
 * produced two million nodes and took seconds, and thirty aliases took hours.
 * No attacker is needed — shared references are normal data.
 *
 * So the cost is BOUNDED rather than paid: the walk counts the nodes it
 * produces and refuses past this cap with the ordinary cause-free `clone`
 * refusal, which makes the door's worst case a function of this constant
 * instead of the caller's input. Size a snapshot against it: a document with
 * more than this many nodes — counting every array, record, and leaf the
 * snapshot would contain AFTER alias duplication — is refused rather than
 * cloned.
 *
 * @example
 * ```ts
 * CLONE_NODE_LIMIT // 262144
 * ```
 */
export const CLONE_NODE_LIMIT = 262_144

/**
 * Caps at `32` the number of candidate-generation attempts for a constrained generated
 * value, frozen.
 *
 * @remarks
 * Provides one deterministic work bound for generators that must retry a
 * candidate against a contract constraint.
 *
 * @example
 * ```ts
 * GENERATION_ATTEMPT_LIMIT // 32
 * ```
 */
export const GENERATION_ATTEMPT_LIMIT = 32

// Value-to-schema inference bounds (`valueToSchema` / `samplesToSchema`).

/**
 * Caps at `32` the object/array nesting depth {@link valueToSchema} walks, frozen.
 *
 * @remarks
 * Bounds inference against untrusted or cyclic runtime input — after the
 * remaining depth budget reaches zero, inference stops descending and emits
 * the empty accept-anything schema `{}` for that branch instead of recursing
 * further. LOWERABLE per call through {@link ValueToSchemaLimits.depth}; a
 * higher value is held here.
 *
 * A ceiling rather than a default, because the walk recurses: what a deeper
 * walk spends is the JavaScript call stack rather than this budget, and that
 * stack is not a fixed quantity. The survivable depth measured on one host rose
 * across repeated calls within a single process as the engine optimized, and
 * fell to roughly this number under a reduced stack size. Any larger constant
 * therefore has a host where it fails, which is why none is published.
 */
export const INFER_DEPTH_LIMIT = 32

/**
 * Caps by default at `256` the number of object properties / array elements {@link
 * valueToSchema} samples per container, frozen.
 *
 * @remarks
 * Bounds the work (and the emitted schema's size) against a wide record or a
 * huge array — properties/elements beyond this cap are never inspected.
 * Overridable per call through {@link ValueToSchemaLimits.properties}.
 */
export const INFER_BREADTH_LIMIT = 256

/**
 * Caps by default at `12` the number of distinct values a multi-sample slot may hold
 * before enum inference gives up and falls back to a bare `type`, frozen.
 *
 * @remarks
 * Bounds how large an `enum` list {@link samplesToSchema} will emit — a slot with distinct-value count at or above this limit is
 * treated as unbounded (an ID column, not a category) and never gets an
 * `enum` keyword. Overridable per call through {@link ValueToSchemaOptions.enum}
 * (which gates whether enum inference runs at all).
 */
export const INFER_ENUM_LIMIT = 12

/**
 * Caps at `128` the string length {@link stringToFormat} attempts to classify, frozen.
 *
 * @remarks
 * Bounds per-string format-detection work: a value longer than this returns
 * `undefined` immediately, before any pattern match runs. 128 sits
 * comfortably above the longest real format token — an RFC 3339 date-time
 * with fractional seconds and a UTC offset — so no legitimate classification
 * changes; only pathologically long strings (a multi-megabyte payload passed
 * as a candidate email/URI) are skipped.
 */
export const FORMAT_MAX_LENGTH = 128

/**
 * Holds the pure-regex matchers backing {@link stringToFormat}'s pattern-only
 * formats (`uuid` / `email` / `uri`), frozen as data.
 *
 * @remarks
 * The ISO-8601 date/time formats are NOT listed here — they additionally
 * require an attempt-guarded `Date` validity check, so their pattern lives
 * inline in `stringToFormat` rather than as reusable standalone data.
 */
export const FORMAT_PATTERNS: Readonly<Record<'uuid' | 'email' | 'uri', RegExp>> = Object.freeze({
	uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
	email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
	uri: /^[a-z][a-z0-9+.-]*:\/\//i,
})

/**
 * Holds `10`, the length of every `YYYY-MM-DD` date a date string shape admits.
 *
 * @remarks
 * A date string shape whose `min` or `max` excludes this length admits no value, so
 * building one refuses with code `range`.
 *
 * @example
 * ```ts
 * DATE_LENGTH // 10
 * ```
 */
export const DATE_LENGTH = 10

// Schema retention limits, declared for a package whose schema retains authored data.

/**
 * Caps at `1024` the number of choices one schema field may offer, frozen.
 *
 * @remarks
 * A retention limit that a declaring package, such as a form or table schema
 * package, enforces; this package enforces none of the retention limits itself.
 *
 * @example
 * ```ts
 * CHOICE_LIMIT // 1024
 * ```
 */
export const CHOICE_LIMIT = 1024

/**
 * Caps at `128` the length, in UTF-16 code units, of one name a schema declares, frozen:
 * a schema, group, or field name, or a column key.
 *
 * @remarks
 * A retention limit that a declaring package enforces, as {@link CHOICE_LIMIT} states.
 *
 * @example
 * ```ts
 * NAME_LIMIT // 128
 * ```
 */
export const NAME_LIMIT = 128

/**
 * Caps at `65536` the length, in UTF-16 code units, of any single string one schema
 * retains, frozen.
 *
 * @remarks
 * A retention limit that a declaring package enforces, as {@link CHOICE_LIMIT} states.
 *
 * @example
 * ```ts
 * STRING_LIMIT // 65536
 * ```
 */
export const STRING_LIMIT = 65_536

/**
 * Caps at `1048576` the total length, in UTF-16 code units, of every string one schema
 * retains, frozen.
 *
 * @remarks
 * A retention limit that a declaring package enforces, as {@link CHOICE_LIMIT} states.
 *
 * @example
 * ```ts
 * TEXT_LIMIT // 1048576
 * ```
 */
export const TEXT_LIMIT = 1_048_576

/**
 * Caps at `16384` the total number of records, arrays, and leaves one schema retains,
 * frozen.
 *
 * @remarks
 * A retention limit that a declaring package enforces, as {@link CHOICE_LIMIT} states.
 *
 * @example
 * ```ts
 * NODE_LIMIT // 16384
 * ```
 */
export const NODE_LIMIT = 16_384

/** Caps a fault message at 2048 UTF-16 code units. */
export const FAULT_TEXT_LIMIT = 2048

/** Caps the keys or literal candidates named in a fault line. */
export const FAULT_LIST_LIMIT = 12

/** Caps a schema summary's UTF-16 code units. */
export const FAULT_SCHEMA_LIMIT = 160
