// Integration coverage for the full contract primitive matrix, against
// `.claude/rules/patterns.md` § Validation and contracts and the package guide:
// every leaf shape × variation, every container and
// wrapper, large composite contracts, and cross-pair composition with the
// guard combinators. Uses the shared factories/roundtrip helpers from
// tests/setup.ts rather than re-declaring shapes locally.
//
// Shared setup helpers exercise lockstep and JSON roundtrips while each case
// retains its own public cross-module composition boundary.
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
	appendMatrixConflict,
	collectMatrixOwed,
	dropMatrixRow,
	executeScenarios,
	replaceMatrixOutcome,
	replaceMatrixWhy,
	scanMatrix,
	scanMatrixCases,
	scanMatrixConflicts,
	scanMatrixIdle,
	scanMatrixSilent,
	scanMatrixSpoken,
	scanMatrixTransitions,
	scanMatrixUnlisted,
} from '@orkestrel/test'
import { readMatrix } from '@orkestrel/test/server'
import type { JSONSchema } from '@src/core'
import { cloneSchema, isBoundedJSONValue, isJSONValue, rawShape } from '@src/core'
import {
	buildCompilerScenarios,
	buildLazyScenarios,
	collectCompilerMatrixCases,
	collectLazyMatrixCases,
	collectShapePassMatrixCases,
	COMPILER_EVENTS,
	COMPILER_GUARDS,
	COMPILER_SPOKEN_RULES,
	COMPILER_STATES,
	CONTRACT_MATRIX_DIRECTORY,
	createCompilerScenarioContext,
	createLazyScenarioContext,
	LAZY_EVENTS,
	LAZY_HOSTS,
	LAZY_INPUTS,
	LAZY_SPOKEN_RULES,
	LAZY_STATES,
	SHAPE_PASS_CATEGORIES,
	SHAPE_PASS_FLAGS,
	SHAPE_PASS_HOSTS,
	SHAPE_PASS_SPOKEN_RULES,
	SHAPE_PASS_SURFACES,
} from '../../setupServer.js'
import { buildLawEdges, buildLawShapes, drawLawShape, perturbLawValue } from '../../setup.js'

describe('generated artifact laws', () => {
	it('agrees on stable generated, perturbed, and edge values', () => {
		const ordinary = Array.from({ length: 72 }, (_, seed) => {
			const shape = drawLawShape(seededRandom(seed), 3, seed % 18)
			const contract = createContract(shape)
			const generated = Array.from({ length: 4 }, (_entry, index) =>
				attempt(() => contract.generate(seededRandom(seed * 31 + index))),
			)
			for (const result of generated) {
				expect(
					result.success
						? contract.is(result.value)
						: isContractError(result.error) && result.error.code === 'generate',
				).toBe(true)
			}
			return {
				contract,
				values: [
					...buildLawEdges(),
					...generated.flatMap((result) =>
						result.success ? [result.value, ...perturbLawValue(result.value)] : [],
					),
				],
			}
		})
		const extended = Array.from({ length: 16 }, (_, seed) =>
			buildLawShapes(seed).map((shape) => {
				const contract = createContract(shape)
				const generated = attempt(() => contract.generate(seededRandom(seed)))
				expect(
					generated.success
						? contract.is(generated.value)
						: isContractError(generated.error) && generated.error.code === 'generate',
				).toBe(true)
				return {
					contract,
					values: [
						...buildLawEdges(),
						'\uD800',
						'😀',
						'aaa',
						'aaaa',
						{ a: ' a ' },
						...(generated.success ? [generated.value, ...perturbLawValue(generated.value)] : []),
					],
				}
			}),
		).flat()
		for (const { contract, values } of [...ordinary, ...extended]) {
			for (const value of values) {
				const parsed = contract.parse(value)
				expect(contract.audit(value).length === 0).toBe(contract.is(value))
				expect(contract.explain(value).length === 0).toBe(parsed !== undefined)
				expect(parsed === undefined || contract.is(parsed)).toBe(true)
			}
		}
		expect(ordinary.length + extended.length).toBe(184)
		expect([...ordinary, ...extended].reduce((total, row) => total + row.values.length, 0)).toBe(
			17013,
		)
	}, 30_000)
})
import type { Guard } from '@src/core'
import type { Tree } from '../../setup.js'
import {
	iterateIndices,
	arrayShape,
	attempt,
	booleanShape,
	cloneJSONValue,
	compileGenerator,
	compileSchema,
	ContractCompiler,
	ContractError,
	createContract,
	enumOf,
	integerShape,
	intersectionOf,
	isContractError,
	isNumber,
	isRegExp,
	isString,
	JSONCloner,
	jsonShape,
	keyOf,
	lazyOf,
	literalOf,
	literalShape,
	mapOf,
	matchOf,
	nullableShape,
	nullShape,
	numberShape,
	objectShape,
	oneOfShape,
	optionalShape,
	parseEnum,
	parseEnumValues,
	encodeParts,
	parseJSONAs,
	recordOf,
	recordShape,
	SchemaCloner,
	seededRandom,
	setOf,
	ShapeCloner,
	ShapeValidator,
	stringOf,
	stringShape,
	stringToFormat,
	unionShape,
	valueToSchema,
	validateShape,
} from '@src/core'
import * as core from '@src/core'
import type { TerminalIntrinsic, TerminalLie } from '../../setup.js'
import {
	throwClock,
	appendDrift,
	readPairs,
	readUnpinnedModule,
	ReachableVocabulary,
	walkUnbounded,
	acceptRecognition,
	buildTree,
	captured,
	compileWidenedContract,
	compositeShape,
	createInertOutcome,
	createWorkBound,
	buildDefaultCases,
	buildDefaultedShape,
	buildJSONRoundtrip,
	buildLockstep,
	buildDefaultedVariations,
	denyValue,
	findAgreementViolations,
	findInstallationControls,
	findVacuousControls,
	fingerprintOwnership,
	leafShapeVariations,
	lieIntrinsic,
	OWNED_MEMBERS,
	publicDoors,
	redirectIntrinsic,
	replaceAccessor,
	readStrings,
	replaceIntrinsic,
	TERMINAL_CONSTRUCTORS,
	TERMINAL_HOOKS,
	TERMINAL_LIES,
	TERMINAL_MEMBERS,
	throwSentinel,
} from '../../setup.js'

const SEEDS = [0, 1, 7, 42, 999]
const MANY_SEEDS = Array.from({ length: 10 }, (_value, index) => index * 13 + 1)

describe('per-primitive roundtrips', () => {
	describe.each(leafShapeVariations())('%s', (_label, shape) => {
		it('is lockstep-sound across seeds', () => {
			for (const seed of SEEDS) {
				const lockstep = buildLockstep(shape, seed)
				expect(lockstep.guarded).toBe(true)
				expect(lockstep.parsed).toEqual(lockstep.value)
				expect(lockstep.reparsed).toBe(true)
			}
		})

		it('roundtrips through JSON byte-for-byte across seeds', () => {
			for (const seed of SEEDS) {
				const roundtrip = buildJSONRoundtrip(shape, seed)
				expect(roundtrip.guarded).toBe(true)
				expect(roundtrip.reencoded).toBe(roundtrip.text)
			}
		})
	})
})

describe('container / wrapper roundtrips', () => {
	it('`arrayShape` roundtrips over several leaf kinds, including bounds', () => {
		const shapes = [
			arrayShape(stringShape(), { min: 1, max: 4 }),
			arrayShape(integerShape({ min: 0, max: 10 }), { max: 0 }),
			arrayShape(booleanShape()),
			arrayShape(nullShape(), { min: 2, max: 2 }),
		]
		for (const shape of shapes) {
			for (const seed of SEEDS) {
				const lockstep = buildLockstep(shape, seed)
				expect(lockstep.guarded).toBe(true)
				expect(lockstep.parsed).toEqual(lockstep.value)
				expect(lockstep.reparsed).toBe(true)
				const roundtrip = buildJSONRoundtrip(shape, seed)
				expect(roundtrip.guarded).toBe(true)
				expect(roundtrip.reencoded).toBe(roundtrip.text)
			}
		}
	})

	it('`recordShape` roundtrips dictionaries', () => {
		const shapes = [recordShape(integerShape({ min: 0 })), recordShape(stringShape({ max: 5 }))]
		for (const shape of shapes) {
			for (const seed of SEEDS) {
				const lockstep = buildLockstep(shape, seed)
				expect(lockstep.guarded).toBe(true)
				expect(lockstep.parsed).toEqual(lockstep.value)
				expect(lockstep.reparsed).toBe(true)
				const roundtrip = buildJSONRoundtrip(shape, seed)
				expect(roundtrip.guarded).toBe(true)
				expect(roundtrip.reencoded).toBe(roundtrip.text)
			}
		}
	})

	it('`unionShape` roundtrips mixed variants alongside `oneOfShape`', () => {
		const shapes = [
			unionShape(stringShape(), integerShape(), booleanShape()),
			oneOfShape(nullShape(), stringShape({ min: 1 })),
		]
		for (const shape of shapes) {
			for (const seed of SEEDS) {
				const lockstep = buildLockstep(shape, seed)
				expect(lockstep.guarded).toBe(true)
				expect(lockstep.parsed).toEqual(lockstep.value)
				expect(lockstep.reparsed).toBe(true)
				const roundtrip = buildJSONRoundtrip(shape, seed)
				expect(roundtrip.guarded).toBe(true)
				expect(roundtrip.reencoded).toBe(roundtrip.text)
			}
		}
	})

	it('`nullableShape` roundtrips over leaves', () => {
		const shapes = [nullableShape(stringShape()), nullableShape(integerShape({ min: 0, max: 5 }))]
		for (const shape of shapes) {
			for (const seed of SEEDS) {
				const lockstep = buildLockstep(shape, seed)
				expect(lockstep.guarded).toBe(true)
				expect(lockstep.parsed).toEqual(lockstep.value)
				expect(lockstep.reparsed).toBe(true)
				const roundtrip = buildJSONRoundtrip(shape, seed)
				expect(roundtrip.guarded).toBe(true)
				expect(roundtrip.reencoded).toBe(roundtrip.text)
			}
		}
	})

	it('`optionalShape` omits absent keys and preserves present keys inside `objectShape`', () => {
		const shape = objectShape({ name: stringShape({ min: 1 }), bio: optionalShape(stringShape()) })
		const contract = createContract(shape)
		// Present.
		expect(contract.parse({ name: 'Ada', bio: 'hi' })).toEqual({ name: 'Ada', bio: 'hi' })
		// Absent — key genuinely missing from the parsed result, not `undefined`-valued.
		const parsed = contract.parse({ name: 'Ada' })
		expect(parsed).toEqual({ name: 'Ada' })
		expect(parsed !== undefined && Object.hasOwn(parsed, 'bio')).toBe(false)
		for (const seed of SEEDS) {
			const lockstep = buildLockstep(shape, seed)
			expect(lockstep.guarded).toBe(true)
			expect(lockstep.parsed).toEqual(lockstep.value)
			expect(lockstep.reparsed).toBe(true)
			const roundtrip = buildJSONRoundtrip(shape, seed)
			expect(roundtrip.guarded).toBe(true)
			expect(roundtrip.reencoded).toBe(roundtrip.text)
		}
	})

	it('`additionalProperties` validates open objects', () => {
		const shape = objectShape(
			{ id: stringShape() },
			{ additionalProperties: integerShape({ min: 0 }) },
		)
		const contract = createContract(shape)
		expect(contract.is({ id: 'a', extra: 1 })).toBe(true)
		expect(contract.is({ id: 'a', extra: 'nope' })).toBe(false)
		for (const seed of SEEDS) {
			const lockstep = buildLockstep(shape, seed)
			expect(lockstep.guarded).toBe(true)
			expect(lockstep.parsed).toEqual(lockstep.value)
			expect(lockstep.reparsed).toBe(true)
			const roundtrip = buildJSONRoundtrip(shape, seed)
			expect(roundtrip.guarded).toBe(true)
			expect(roundtrip.reencoded).toBe(roundtrip.text)
		}
	})
})

describe('large composite contracts', () => {
	it('`compositeShape(2)` is lockstep-sound and byte-for-byte across seeds', () => {
		const shape = compositeShape(2)
		for (const seed of MANY_SEEDS) {
			const lockstep = buildLockstep(shape, seed)
			expect(lockstep.guarded).toBe(true)
			expect(lockstep.parsed).toEqual(lockstep.value)
			expect(lockstep.reparsed).toBe(true)
			const roundtrip = buildJSONRoundtrip(shape, seed)
			expect(roundtrip.guarded).toBe(true)
			expect(roundtrip.reencoded).toBe(roundtrip.text)
		}
	})

	it('`compositeShape(3)` is lockstep-sound and byte-for-byte across seeds', () => {
		const shape = compositeShape(3)
		for (const seed of MANY_SEEDS) {
			const lockstep = buildLockstep(shape, seed)
			expect(lockstep.guarded).toBe(true)
			expect(lockstep.parsed).toEqual(lockstep.value)
			expect(lockstep.reparsed).toBe(true)
			const roundtrip = buildJSONRoundtrip(shape, seed)
			expect(roundtrip.guarded).toBe(true)
			expect(roundtrip.reencoded).toBe(roundtrip.text)
		}
	})

	it('is lockstep-sound and byte-for-byte for a kitchen-sink contract combining every shape kind', () => {
		const shape = objectShape({
			str: stringShape({ min: 1, max: 10, description: 'a string' }),
			num: numberShape({ min: -50, max: 50 }),
			int: integerShape({ min: 0, max: 50 }),
			bool: booleanShape(),
			nul: nullShape(),
			lit: literalShape(['x', 1, false]),
			arr: arrayShape(stringShape(), { min: 0, max: 3 }),
			obj: objectShape({ inner: integerShape({ min: 0 }) }),
			uni: unionShape(stringShape(), integerShape()),
			one: oneOfShape(booleanShape(), nullShape()),
			opt: optionalShape(stringShape()),
			nullable: nullableShape(stringShape()),
			rec: recordShape(booleanShape()),
			json: jsonShape(),
		})
		for (const seed of MANY_SEEDS) {
			const lockstep = buildLockstep(shape, seed)
			expect(lockstep.guarded).toBe(true)
			expect(lockstep.parsed).toEqual(lockstep.value)
			expect(lockstep.reparsed).toBe(true)
			const roundtrip = buildJSONRoundtrip(shape, seed)
			expect(roundtrip.guarded).toBe(true)
			expect(roundtrip.reencoded).toBe(roundtrip.text)
		}
	})

	it('produces deep-equal output across contracts of the same shape from the same seed', () => {
		const shape = compositeShape(2)
		// `compileWidenedContract` (not `createContract` directly) — `shape`'s
		// static type is the widened `ContractShape` union, and letting
		// `createContract`'s generic `Infer<S>` overload resolve against that
		// union is excessively deep for the type checker (TS2589).
		const first = compileWidenedContract(shape).generate(seededRandom(55))
		const second = compileWidenedContract(shape).generate(seededRandom(55))
		expect(first).toEqual(second)
	})

	it('produces `contract.schema` deep-equal to `compileSchema(shape)`', () => {
		const shape = compositeShape(3)
		// See the note above — `shape` is a widened `ContractShape`.
		const contract = compileWidenedContract(shape)
		expect(contract.schema).toEqual(compileSchema(shape))
	})

	it('compiles a representative composite to a hand-authored expected JSON Schema', () => {
		const shape = objectShape(
			{
				name: stringShape({ min: 1 }),
				age: optionalShape(integerShape({ min: 0 })),
				active: nullableShape(booleanShape()),
				roles: arrayShape(literalShape(['admin', 'guest'])),
			},
			{ additionalProperties: numberShape() },
		)
		expect(compileSchema(shape)).toEqual({
			type: 'object',
			properties: {
				name: { type: 'string', minLength: 1 },
				age: { type: 'integer', minimum: 0 },
				active: { anyOf: [{ type: 'boolean' }, { type: 'null' }] },
				roles: { type: 'array', items: { enum: ['admin', 'guest'] } },
			},
			required: ['name', 'active', 'roles'],
			additionalProperties: { type: 'number' },
		})
	})
})

describe('caller-reachable dispatch on a path whose contract forbids failure', () => {
	// SCOPE, stated first because it decides what a failure here MEANS. The
	// same-realm intrinsic-modification threat model is out of scope for this
	// package: an adversary who can rewrite `String.prototype.trim` in this realm
	// already has arbitrary code execution and can replace the package outright,
	// so defending is impossible in principle and no comparable validation library
	// attempts it. Everything in this block is a REGRESSION GUARD over hardening
	// that is already paid for and that raises attacker cost. It is not an
	// acceptance gate: a NEW hostile-intrinsic vector found later is recorded as a
	// boundary case, not treated as a release blocker. What remains in scope, and
	// what the rest of the suite gates, is every defect reachable with HONEST
	// intrinsics — hostile DATA, not a hostile realm.
	//
	// The defect class, not its instances. Four rounds fixed the sites they were
	// shown and were defeated by the same class arriving through a door nobody
	// enumerated: a replaceable prototype MEMBER, a prototype-chain READ, a
	// symbol-keyed protocol HOOK, and finally a redirect that LIES instead of
	// throwing. The corpora below are therefore drawn by rule rather than by
	// recollection — one rule per corpus, each with a control drawn from outside
	// the population that rule defines — and the doors are enumerated from the
	// barrel, because the engine that wrote a fix is the least able to see that
	// it verified the fix only where the defect was found.
	const doors = publicDoors()
	const throwing: readonly TerminalIntrinsic[] = [
		...TERMINAL_CONSTRUCTORS,
		...TERMINAL_HOOKS,
		...TERMINAL_MEMBERS,
	]

	it('lets no public door escape with a raw caller value while any member is redirected', () => {
		const guardedDoors = doors.filter((door) => door.refusal !== 'raw')
		const escaped: string[] = []

		for (const row of iterateIndices(() => throwing.length)) {
			const intrinsic = throwing[row]
			if (intrinsic === undefined) throw new Error('expected intrinsic at index')
			const sentinel = Object.freeze({ stage: intrinsic.label })
			for (const index of iterateIndices(() => guardedDoors.length)) {
				const door = guardedDoors[index]
				if (door === undefined) throw new Error('expected door at index')
				const outcome = redirectIntrinsic(intrinsic, sentinel, (armed) =>
					armed ? attempt(door.open) : createInertOutcome(undefined),
				)
				const failed =
					!outcome.success && (door.refusal === 'total' || !isContractError(outcome.error))
				escaped.push(...(failed ? [`${intrinsic.label} at ${door.label}`] : []))
			}
		}

		expect(escaped).toEqual([])
	})

	it('proves every redirected member arms, so a clean sweep is not a silent no-op', () => {
		// The negative control the sweep above is worthless without: each row is
		// installed and then reached THROUGH the member it replaced, so a row that
		// silently failed to install reports as inert rather than as clean.
		const inert: string[] = []

		for (const row of iterateIndices(() => throwing.length)) {
			const intrinsic = throwing[row]
			if (intrinsic === undefined) throw new Error('expected intrinsic at index')
			const sentinel = Object.freeze({ stage: intrinsic.label })
			const outcome = redirectIntrinsic(intrinsic, sentinel, (armed) =>
				armed
					? attempt(() => {
							const member = captured.get(intrinsic.target, intrinsic.key)
							return typeof member === 'function'
								? captured.apply(member, intrinsic.target, [])
								: member
						})
					: createInertOutcome(undefined),
			)
			inert.push(...(outcome.success || outcome.error !== sentinel ? [intrinsic.label] : []))
		}

		expect(inert).toEqual([])
	})

	it('keeps every ownership guarantee it publishes while a redirect lies instead of throwing', () => {
		// The fourth shape, and the only one no earlier instrument could express:
		// `Object.freeze = (value) => value` makes every cloner SUCCEED and publish
		// a mutable graph, so a corpus deciding escapes by `thrown === sentinel`
		// reports green forever. The population asserted here is DERIVED from the
		// honest run rather than listed: a door that publishes a deeply frozen,
		// marker-free value in an honest realm must publish one or refuse.
		const honest = new Map<string, string>()
		for (const index of iterateIndices(() => doors.length)) {
			const door = doors[index]
			if (door === undefined) throw new Error('expected door at index')
			const outcome = attempt(door.open)
			honest.set(door.label, outcome.success ? fingerprintOwnership(outcome.value) : 'refused')
		}
		const checkedDoors = doors.filter((door) => {
			const baseline = honest.get(door.label)
			return door.refusal !== 'raw' && baseline !== undefined && baseline !== 'refused'
		})
		const unfaithful: string[] = []

		for (const row of iterateIndices(() => TERMINAL_LIES.length)) {
			const lie = TERMINAL_LIES[row]
			if (lie === undefined) throw new Error('expected lie at index')
			for (const index of iterateIndices(() => checkedDoors.length)) {
				const door = checkedDoors[index]
				if (door === undefined) throw new Error('expected door at index')
				const baseline = honest.get(door.label)
				if (baseline === undefined) throw new Error('expected honest baseline for door')
				const outcome = lieIntrinsic(lie, (armed) =>
					armed ? attempt(door.open) : createInertOutcome(undefined),
				)
				const site = `${lie.label} at ${door.label}`
				// Fidelity is asked of a REFUSAL too, not only of a success. A
				// diagnostic is a published value: the round that fixed an injected
				// `context.path` at one door left it open at two others, and this
				// sweep could not see it because it inspected `outcome.value` alone.
				const diagnosed =
					!outcome.success && door.refusal !== 'total' && isContractError(outcome.error)
						? `${outcome.error.message} ${fingerprintOwnership(outcome.error.context)}`
						: ''
				const refusalReason = outcome.success
					? []
					: door.refusal === 'total' || !isContractError(outcome.error)
						? [`${site}: refused rawly`]
						: diagnosed.includes('ghost') || diagnosed.includes('INJECTED')
							? [`${site}: published an injected diagnostic`]
							: []
				const published = outcome.success ? fingerprintOwnership(outcome.value) : ''
				const mutableReason =
					outcome.success && !baseline.includes('MUTABLE') && published.includes('MUTABLE')
						? [`${site}: published a mutable graph`]
						: []
				const injectedReason =
					outcome.success && (published.includes('ghost') || published.includes('INJECTED'))
						? [`${site}: published an injected member`]
						: []
				unfaithful.push(...refusalReason, ...mutableReason, ...injectedReason)
			}
		}

		expect(unfaithful).toEqual([])
	})

	it('publishes a marker-free diagnostic while a lying iterator injects into published paths', () => {
		// The lie that never touches a snapshot and still reaches the caller: a
		// diagnostic path is built by array spread, so an iterator yielding one
		// extra value writes the caller's text into a refusal this package
		// authored.
		const hostile = Object.freeze({
			category: 'object',
			properties: Object.freeze({ a: Object.freeze({ category: 'string', min: -1 }) }),
		})
		const lie = TERMINAL_LIES.find((row) => row.key === Symbol.iterator)
		expect(lie).toBeDefined()
		if (lie === undefined) throw new Error('expected Symbol.iterator lie')

		const outcome = lieIntrinsic(lie, (armed) =>
			armed ? attempt(() => validateShape(hostile)) : createInertOutcome(undefined),
		)

		expect(outcome.success).toBe(false)
		if (outcome.success) throw new Error('expected validateShape to fail')
		expect(isContractError(outcome.error)).toBe(true)
		if (!isContractError(outcome.error)) throw new Error('expected ContractError')
		expect(fingerprintOwnership(outcome.error.context)).not.toContain('INJECTED')
	})
})

describe('error recognition', () => {
	// Recognition is the package's own must-not-fail path: every engine routes
	// its authored-versus-adopted decision through it, so a caller who can deny
	// it makes the package rewrap an error it authored as an unreadable failure,
	// and a caller who can make it throw puts a raw value through fifteen doors.
	it('recognizes a genuine error while live descriptor lookup denies it', () => {
		const authored = new ContractError('authored', { code: 'structure' })
		const control = Object.freeze({ brand: true })
		const answers = replaceIntrinsic(
			Object,
			'getOwnPropertyDescriptor',
			() => undefined,
			() => ({
				descriptor: Object.getOwnPropertyDescriptor(control, 'brand'),
				recognized: isContractError(authored),
			}),
		)

		expect(answers.descriptor).toBeUndefined()
		expect(answers.recognized).toBe(true)
	})

	it('refuses a forgery while live descriptor lookup supplies the old brand', () => {
		const forgery = Reflect.construct(Error, ['forged'], class extends Error {})
		Reflect.set(forgery, 'name', 'ContractError')
		Reflect.set(forgery, 'code', 'structure')
		const control = Object.freeze({ brand: false })
		const answers = replaceIntrinsic(
			Object,
			'getOwnPropertyDescriptor',
			() => ({ value: true }),
			() => ({
				descriptor: Object.getOwnPropertyDescriptor(control, 'brand'),
				recognized: isContractError(forgery),
			}),
		)

		expect(answers.descriptor?.value).toBe(true)
		expect(answers.recognized).toBe(false)
	})

	it('recognizes a genuine error while live prototype lookup lies', () => {
		const authored = new ContractError('authored', { code: 'structure' })
		const control = Object.freeze({})
		const answers = replaceIntrinsic(
			Object,
			'getPrototypeOf',
			() => Error.prototype,
			() => ({
				prototype: Object.getPrototypeOf(control),
				recognized: isContractError(authored),
			}),
		)

		expect(answers.prototype).toBe(Error.prototype)
		expect(answers.recognized).toBe(true)
	})

	it('recognizes a genuine error while live symbol lookup lies', () => {
		const authored = new ContractError('authored', { code: 'structure' })
		const liar = Symbol('liar')
		const answers = replaceIntrinsic(
			Symbol,
			'for',
			() => liar,
			() => ({
				key: Symbol.for('@orkestrel/contract.ContractError'),
				recognized: isContractError(authored),
			}),
		)

		expect(answers.key).toBe(liar)
		expect(answers.recognized).toBe(true)
	})

	it('installs its brand through the captured property definition', () => {
		const original = captured.descriptor(Object, 'defineProperty')
		if (original === undefined) throw new Error('Object.defineProperty descriptor is absent')
		const sentinel = Object.freeze({ stage: 'defineProperty' })

		try {
			captured.define(Object, 'defineProperty', {
				...original,
				value: throwSentinel(sentinel),
			})
			const control = attempt(() => Object.defineProperty({}, 'brand', { value: true }))
			const authored = new ContractError('authored', { code: 'structure' })

			expect(control.success).toBe(false)
			expect(control.success ? undefined : control.error).toBe(sentinel)
			expect(isContractError(authored)).toBe(true)
		} finally {
			captured.define(Object, 'defineProperty', original)
		}
	})

	it('exposes no member of the class that answers the recognition question', () => {
		// Exactly one public spelling. Publishing the brand test as a writable
		// static would give callers a second surface that can decide recognition.
		const answering: string[] = []
		const authored = new ContractError('authored', { code: 'structure' })
		const callableMembers = Object.getOwnPropertyNames(ContractError).filter((member) => {
			const descriptor = Object.getOwnPropertyDescriptor(ContractError, member)
			return (
				member !== 'prototype' && descriptor !== undefined && typeof descriptor.value === 'function'
			)
		})

		for (const member of callableMembers) {
			const descriptor = Object.getOwnPropertyDescriptor(ContractError, member)
			if (descriptor === undefined || typeof descriptor.value !== 'function') {
				throw new Error(`expected callable descriptor for ${member}`)
			}
			const answered = attempt(() => descriptor.value(authored) === true)
			answering.push(...(answered.success && answered.value ? [member] : []))
		}

		expect(answering).toEqual([])
	})
})

describe('cross-pair composition', () => {
	it('`parseJSONAs` round-trips a generated value through its own compiled guard', () => {
		const shape = objectShape({
			name: stringShape({ min: 1 }),
			age: integerShape({ min: 0, max: 120 }),
			tags: arrayShape(stringShape(), { max: 3 }),
		})
		const contract = createContract(shape)
		for (const seed of SEEDS) {
			const value = contract.generate(seededRandom(seed))
			const text = JSON.stringify(value)
			expect(parseJSONAs(text, contract.is)).toEqual(value)
		}
		// A malformed document never throws, even against a live compiled guard.
		expect(parseJSONAs('{not json', contract.is)).toBeUndefined()
	})

	it('`lazyOf` validates a nested tree built from contract-generated leaves', () => {
		const isTree: Guard<Tree<number>> = recordOf({
			value: isNumber,
			children: (input: unknown): input is ReadonlyArray<Tree<number>> =>
				Array.isArray(input) && input.every((entry) => lazyOf(() => isTree)(entry)),
		})

		const valueContract = createContract(integerShape({ min: 0, max: 1000 }))
		const random = seededRandom(3)
		const tree = buildTree(() => valueContract.generate(random), 3)
		expect(isTree(tree)).toBe(true)
		// A depth-mismatched shape (a string where a number is expected) fails.
		expect(isTree({ value: 'x', children: [] })).toBe(false)
	})
})

describe('the redirection instruments can report a failure', () => {
	// An instrument is not evidence until it has failed. Each control below feeds
	// the instrument a subject that IS unfaithful and requires the failing
	// verdict, so a clean sweep above distinguishes a sound package from a blind
	// probe.
	it('`fingerprintOwnership` reports a mutable graph and an injected member', () => {
		const faithful = fingerprintOwnership(Object.freeze({ real: 'a' }))
		const mutable = fingerprintOwnership({ real: 'a' })
		const injected = fingerprintOwnership(Object.freeze({ real: 'a', ghost: 'b' }))

		expect(faithful).not.toContain('MUTABLE')
		expect(mutable).toContain('MUTABLE')
		expect(injected).toContain('ghost')
		expect(faithful).not.toContain('ghost')
	})

	it('`fingerprintOwnership` reports a nested mutable child', () => {
		const shallow = Object.freeze({ child: { real: 'a' } })

		expect(fingerprintOwnership(shallow)).toContain('MUTABLE')
	})

	it('installs every lying row and answers every control while armed', () => {
		// The liveness half, and the sole spelling of it in this file: a substitute
		// that failed to install answers honestly, and an honest answer is exactly
		// what the fidelity sweep above expects to see, so an unarmed row would
		// report a clean verdict for an attack that never happened. Collected rather
		// than asserted per row, so one silent installation failure names itself
		// instead of stopping the sweep at the first row.
		const inert: string[] = []
		for (const row of iterateIndices(() => TERMINAL_LIES.length)) {
			const lie = TERMINAL_LIES[row]
			if (lie === undefined) throw new Error('expected lie at index')
			inert.push(...(lieIntrinsic(lie, (armed) => armed) ? [] : [lie.label]))
		}

		expect(inert).toEqual([])
	})

	it('names a control that cannot report its failing verdict, and clears every shipped row', () => {
		// The half the liveness sweep above structurally cannot ask. It requires
		// `true` while a row is armed, and `control: () => true` satisfies that
		// forever while observing nothing — which is how `Array.prototype.map`
		// shipped a control comparing a `number | undefined` element against
		// `'INJECTED'`. So each control is run against the HONEST member, where the
		// only sound answer is `false`, and the instrument doing the running is
		// itself controlled: a deliberately vacuous row, substituting the honest
		// member for itself and answering `true` regardless, must be NAMED. Without
		// that second expectation this test passes equally well when the sweep is
		// broken and finds nothing.
		const vacuous: TerminalLie = Object.freeze({
			label: 'a control that answers true against the honest member',
			target: Object,
			key: 'freeze',
			substitute: Object.freeze,
			control: (): boolean => true,
		})

		expect(findVacuousControls(TERMINAL_LIES)).toEqual([])
		expect(findVacuousControls([...TERMINAL_LIES, vacuous])).toEqual([vacuous.label])
	})

	it('names a control that observes installation rather than behaviour', () => {
		// The control drawn from OUTSIDE the vacuity sweep's rule, and the reason it
		// needed one. This row is false unarmed and true armed, so the vacuity sweep
		// can never name it — and it observes only that SOMETHING was installed, so
		// a semantically inert substitute would clear every sweep in the file while
		// proving nothing about the package. The discriminator is a member that is
		// behaviourally identical and identity-distinct: a control watching what the
		// member DOES stays silent; a control watching the descriptor speaks.
		const honest = Object.freeze
		const blind: TerminalLie = Object.freeze({
			label: 'a control that observes only that something was installed',
			target: Object,
			key: 'freeze',
			substitute: (value: unknown): unknown => value,
			control: (): boolean => captured.descriptor(Object, 'freeze')?.value !== honest,
		})

		expect(findVacuousControls([blind])).toEqual([])
		expect(lieIntrinsic(blind, (armed) => armed)).toBe(true)
		expect(findInstallationControls(TERMINAL_LIES)).toEqual([])
		expect(findInstallationControls([blind])).toEqual([blind.label])
	})

	it('reaches the members the repaired door rows were armed against', () => {
		// The gap this closes: a row that arms and a row that REACHES are different
		// facts. `compileGenerator` was driven with an explicit random source, so
		// the default seed it was armed against never evaluated; `enumOf` was driven
		// with a record, so the membership read short-circuited before the armed
		// member. Each row below is answered THROUGH the code the sweep attacks.
		const doors = publicDoors()
		const required = [
			'compileGenerator/default',
			'enumOf/stranger',
			'literalOf/stranger',
			'parseEnum/stranger',
		]
		const labels: string[] = []
		for (const index of iterateIndices(() => doors.length)) {
			const door = doors[index]
			if (door === undefined) throw new Error('expected door at index')
			labels[labels.length] = door.label
		}
		for (const label of required) expect(labels).toContain(label)

		const membership = replaceIntrinsic(Set.prototype, 'has', acceptRecognition, () => ({
			enumerated: enumOf({ red: 'r' })('NOT-A-MEMBER'),
			literal: literalOf('a', 'b')('NOT-A-MEMBER'),
		}))
		const clock = replaceIntrinsic(Date, 'now', throwClock, () =>
			attempt(() => compileGenerator(stringShape())),
		)

		expect(membership).toEqual({ enumerated: false, literal: false })
		expect(clock.success).toBe(true)
	})
})

describe('no caller-reachable member decides a membership answer', () => {
	// Every door and every fixture is built HERE, before any redirect can arm,
	// exactly as a consumer builds a guard at import time and calls it later. A
	// door built inside the armed window measures its own construction rather
	// than the answer, which is how three rounds of this corpus armed an attack
	// they never reached.
	const literalGuard = literalOf('a', 'b')
	const enumGuard = enumOf({ up: 'up', down: 'down' })
	const keyGuard = keyOf({ red: '#f00', green: '#0f0' })
	const shapeGuard = recordOf({ name: isString })
	const hexGuard = matchOf(/^[0-9a-f]+$/)
	const refinedGuard = stringOf({ pattern: /^a+$/ })
	const stringSetGuard = setOf(isString)
	const numberMapGuard = mapOf(isString, isNumber)
	const bothGuard = intersectionOf(isString)
	const literalContract = createContract(literalShape(['a', 'b']))
	const patternShape = stringShape({ pattern: /^a+$/ })
	const patternContract = createContract(patternShape)
	const mixedSet = new Set<unknown>(['a', 42])
	const mixedMap = new Map<unknown, unknown>([['a', 'not-a-number']])
	const reachable = new ReachableVocabulary(['a', 'b'])

	const answers: ReadonlyArray<readonly [string, () => unknown, unknown]> = Object.freeze([
		['literalOf/stranger', () => literalGuard('NOT-A-MEMBER'), false],
		['literalOf/member', () => literalGuard('a'), true],
		['enumOf/stranger', () => enumGuard('NOT-A-MEMBER'), false],
		['enumOf/member', () => enumGuard('up'), true],
		['keyOf/stranger', () => keyGuard('purple'), false],
		['keyOf/member', () => keyGuard('red'), true],
		['recordOf/undeclared', () => shapeGuard({ name: 'x', UNDECLARED: 1 }), false],
		['recordOf/member', () => shapeGuard({ name: 'x' }), true],
		['parseEnum/stranger', () => parseEnum('NOT-A-MEMBER', ['a', 'b']), undefined],
		['parseEnum/member', () => parseEnum('a', ['a', 'b']), 'a'],
		['contract.is/literal', () => literalContract.is('NOT-A-MEMBER'), false],
		['contract.parse/literal', () => literalContract.parse('NOT-A-MEMBER'), undefined],
		['matchOf/stranger', () => hexGuard('THIS-IS-NOT-HEX'), false],
		['matchOf/member', () => hexGuard('1a2f'), true],
		// Built INSIDE the armed window on purpose: a pattern guard reads its
		// source and flags while it is constructed, so a lying `source` getter, a
		// lying `flags` getter, and a lying `replaceAll` are only reachable here.
		['matchOf/built', () => matchOf(/^abc$/)('ABC'), false],
		['stringOf/built', () => stringOf({ pattern: /^a+$/ })('ZZZ'), false],
		['stringOf/stranger', () => refinedGuard('ZZZ'), false],
		['stringOf/member', () => refinedGuard('aaa'), true],
		['contract.is/pattern', () => patternContract.is('ZZZ'), false],
		['contract.parse/pattern', () => patternContract.parse('ZZZ'), undefined],
		['contract.audit/pattern', () => patternContract.audit('ZZZ').length > 0, true],
		['contract.explain/pattern', () => patternContract.explain('ZZZ').length > 0, true],
		['setOf/stranger', () => stringSetGuard(mixedSet), false],
		['mapOf/stranger', () => numberMapGuard(mixedMap), false],
		['intersectionOf/stranger', () => bothGuard(42), false],
		['intersectionOf/member', () => bothGuard('a'), true],
		['stringToFormat/stranger', () => stringToFormat('NOT-A-UUID'), undefined],
		['stringToFormat/member', () => stringToFormat('550e8400-e29b-41d4-a716-446655440000'), 'uuid'],
		[
			'valueToSchema/format',
			() => JSON.stringify(valueToSchema('NOT-A-UUID', { format: true })),
			'{"type":"string"}',
		],
		[
			'compileSchema/pattern',
			() => JSON.stringify(compileSchema(patternShape)),
			'{"type":"string","pattern":"^a+$"}',
		],
		['isRegExp/stranger', () => isRegExp('x'), false],
	])

	const control: readonly [string, () => unknown, unknown] = Object.freeze([
		'ReachableVocabulary/stranger',
		() => reachable.has('NOT-A-MEMBER'),
		false,
	])

	it('answers every membership question honestly in an honest realm', () => {
		const wrong: string[] = []
		for (const index of iterateIndices(() => answers.length)) {
			const door = answers[index]
			if (door === undefined) throw new Error('expected door at index')
			appendDrift(door, 'honest', wrong)
		}
		appendDrift(control, 'honest', wrong)

		expect(wrong).toEqual([])
	})

	it('answers every membership question honestly while a host member lies', () => {
		const lies = Object.freeze<ReadonlyArray<readonly [string, object, PropertyKey, unknown]>>([
			['Set.prototype.has answers true', Set.prototype, 'has', (): boolean => true],
			['Set.prototype.has answers false', Set.prototype, 'has', (): boolean => false],
			['WeakSet.prototype.has answers true', WeakSet.prototype, 'has', (): boolean => true],
			['WeakSet.prototype.has answers false', WeakSet.prototype, 'has', (): boolean => false],
			['Map.prototype.has answers true', Map.prototype, 'has', (): boolean => true],
			['Array.prototype.every answers true', Array.prototype, 'every', (): boolean => true],
			['Array.prototype.some answers true', Array.prototype, 'some', (): boolean => true],
			['Array.prototype.includes answers true', Array.prototype, 'includes', (): boolean => true],
			['RegExp.prototype.test answers true', RegExp.prototype, 'test', (): boolean => true],
			['RegExp.prototype.test answers false', RegExp.prototype, 'test', (): boolean => false],
			['RegExp.prototype.exec answers a decoy', RegExp.prototype, 'exec', (): unknown => ['D']],
			['RegExp.prototype.exec answers null', RegExp.prototype, 'exec', (): unknown => null],
			['String.prototype.replaceAll answers a flag', String.prototype, 'replaceAll', () => 'i'],
			[
				'Set.prototype[Symbol.iterator] hides a stranger',
				Set.prototype,
				Symbol.iterator,
				readStrings,
			],
			[
				'Map.prototype[Symbol.iterator] hides a stranger',
				Map.prototype,
				Symbol.iterator,
				readPairs,
			],
		])
		const drift: string[] = []
		const named: string[] = []

		for (const row of iterateIndices(() => lies.length)) {
			const lie = lies[row]
			if (lie === undefined) throw new Error('expected lie at index')
			for (const index of iterateIndices(() => answers.length)) {
				const door = answers[index]
				if (door === undefined) throw new Error('expected door at index')
				replaceIntrinsic(lie[1], lie[2], lie[3], () => appendDrift(door, lie[0], drift))
			}
			replaceIntrinsic(lie[1], lie[2], lie[3], () => appendDrift(control, lie[0], named))
		}
		const accessors: ReadonlyArray<'source' | 'flags'> = ['source', 'flags']
		for (const accessor of accessors) {
			for (const index of iterateIndices(() => answers.length)) {
				const door = answers[index]
				if (door === undefined) throw new Error('expected door at index')
				replaceAccessor(
					RegExp.prototype,
					accessor,
					() => '.*',
					() => appendDrift(door, `RegExp.prototype.${accessor} answers a decoy`, drift),
				)
			}
		}

		expect(drift).toEqual([])
		// The control the sweep is worthless without: a membership answer that IS
		// reachable must be named, or an empty verdict means only that nothing ran.
		expect(named.length).toBeGreaterThan(0)
	})

	it('answers every membership question honestly while any exported class member lies', () => {
		const vocabularyMember: TerminalIntrinsic = {
			label: 'ReachableVocabulary.prototype.has',
			target: ReachableVocabulary.prototype,
			key: 'has',
			via: 'replacement',
		}
		const rows: readonly TerminalIntrinsic[] = [...OWNED_MEMBERS, Object.freeze(vocabularyMember)]
		const substitutes: ReadonlyArray<() => boolean> = Object.freeze([
			(): boolean => true,
			(): boolean => false,
		])
		const drift: string[] = []
		const named: string[] = []

		for (const row of iterateIndices(() => rows.length)) {
			const member = rows[row]
			if (member === undefined) throw new Error('expected member at index')
			for (const choice of iterateIndices(() => substitutes.length)) {
				const substitute = substitutes[choice]
				for (const index of iterateIndices(() => answers.length)) {
					const door = answers[index]
					if (door === undefined) throw new Error('expected door at index')
					replaceIntrinsic(member.target, member.key, substitute, () =>
						appendDrift(door, member.label, drift),
					)
				}
				replaceIntrinsic(member.target, member.key, substitute, () =>
					appendDrift(control, member.label, named),
				)
			}
		}

		expect(drift).toEqual([])
		expect(named).toContain('ReachableVocabulary.prototype.has at ReachableVocabulary/stranger')
	})

	it('documents its own composition, because a round asserted this corpus was empty', () => {
		// The claim under repair: "every writable prototype member of every class
		// this package exports — a population that is empty, because each of those
		// classes pins its prototype while it is defined." The second half is true;
		// the first is not, and the two were run together into a false universal.
		// The rule draws from every exported CALLABLE, and an ordinary function's
		// `.prototype.constructor` is writable, so the corpus is one row per
		// exported plain function and zero rows per exported class.
		expect(OWNED_MEMBERS.length).toBeGreaterThan(0)
		// The COMPOSITION, not a remembered size. A literal here went stale for a
		// round after further functions were exported, and the guide's copy of the
		// same number drifted with it: a count nobody derives is a count that
		// drifts. Derive it instead. Every exported plain function — every exported
		// function that is not one of the package's classes — contributes exactly
		// one row, so the corpus is as large as that set and no larger.
		const owners = [
			ContractCompiler,
			ContractError,
			core.EvaluationScope,
			core.FaultShaper,
			JSONCloner,
			core.KeyPlanCache,
			core.LazyContract,
			core.LazyGuard,
			core.RandomSource,
			core.SampleInferer,
			SchemaCloner,
			core.SchemaShaper,
			ShapeCloner,
			core.ShapePass,
			ShapeValidator,
			core.ValueCloner,
			core.ValueInferer,
			iterateIndices,
			encodeParts,
			parseEnumValues,
		]
		for (const generator of [iterateIndices, encodeParts, parseEnumValues]) {
			expect(Object.isFrozen(generator.prototype)).toBe(true)
			for (const key of ['next', 'return', 'throw', Symbol.iterator]) {
				const descriptor = Object.getOwnPropertyDescriptor(generator.prototype, key)
				expect(descriptor?.writable).toBe(false)
				expect(descriptor?.configurable).toBe(false)
			}
		}
		const plain = captured.names(core).filter((name) => {
			const exported: unknown = captured.get(core, name)
			return (
				typeof exported === 'function' &&
				Object.hasOwn(exported, 'prototype') &&
				!owners.some((owner) => owner === exported)
			)
		})
		expect(OWNED_MEMBERS.length).toBe(plain.length)
		expect(
			OWNED_MEMBERS.filter((member) => !member.label.endsWith('.prototype.constructor')).map(
				(member) => member.label,
			),
		).toEqual([])
		for (const owner of owners) {
			expect(OWNED_MEMBERS.some((member) => member.label.startsWith(`${owner.name}.`))).toBe(false)
		}
	})

	it('refuses a cyclic clone in bounded time while the visitation member lies', () => {
		// The shape every other instrument presupposes away: the damage here is the
		// ABSENCE of an answer, so the substitute carries its own work bound and a
		// door that stopped terminating names itself instead of hanging the suite.
		const overflow = Object.freeze({ stage: 'unbounded' })
		const cyclic: Record<string, unknown> = { name: 'root' }
		cyclic.self = cyclic
		const bound = createWorkBound(2000, overflow)
		const outcome = replaceIntrinsic(WeakSet.prototype, 'has', bound.deny, () =>
			attempt(() => cloneJSONValue(cyclic)),
		)
		// The control: a walk whose termination genuinely rests on the lying member
		// must overflow, so an in-bounds verdict above is evidence rather than an
		// instrument that could never report one.
		const naive = createWorkBound(2000, overflow)
		const naiveOutcome = replaceIntrinsic(WeakSet.prototype, 'has', naive.deny, () =>
			attempt(() => walkUnbounded(cyclic)),
		)

		const refusal: unknown = outcome.success ? undefined : outcome.error
		const naiveRefusal: unknown = naiveOutcome.success ? undefined : naiveOutcome.error

		expect(outcome.success).toBe(false)
		expect(refusal).not.toBe(overflow)
		expect(isContractError(refusal) ? refusal.message : 'not a ContractError').toBe(
			'cloneJSONValue: cycle detected at self',
		)
		expect(naiveOutcome.success).toBe(false)
		expect(naiveRefusal).toBe(overflow)
	})

	it('refuses to define its error class when a prototype pin cannot be installed', async () => {
		// The sabotage targets the placement the class actually dispatches through:
		// `pinMembers` and the copy of it `errors.ts` inlines both place through the
		// ANSWERING `Reflect.defineProperty`, so a `defineProperty` that reports
		// success without installing anything is the silent failure the corroborating
		// descriptor read exists to catch.
		const outcome = await readUnpinnedModule()

		expect(outcome.success).toBe(false)
	})
})

describe('the contract laws over shapes that carry a default', () => {
	it.each(buildDefaultedVariations())('holds for %s', (_label, shape) => {
		expect(findAgreementViolations(shape, undefined, buildDefaultCases(shape))).toEqual([])
	})

	it('holds over seeded shapes whose defaults their own generators drew', () => {
		const shapes = Array.from({ length: 64 }, (_entry, seed) =>
			buildDefaultedShape(seededRandom(seed)),
		)
		const violations = shapes.flatMap((shape) =>
			findAgreementViolations(shape, undefined, buildDefaultCases(shape)),
		)

		expect(violations).toEqual([])
	})

	it('reaches a fill, a clean absence, and a refusal on the seeded population', () => {
		const shapes = Array.from({ length: 64 }, (_entry, seed) =>
			buildDefaultedShape(seededRandom(seed)),
		)
		const carried = shapes.filter((shape) => JSON.stringify(shape).includes('"default"'))
		const readings = carried.flatMap((shape) => {
			const contract = compileWidenedContract(shape)
			return buildDefaultCases(shape).map((value) => {
				const parsed = contract.parse(value)
				return {
					refused: parsed === undefined,
					filled: JSON.stringify(parsed) !== JSON.stringify(value) && contract.is(value),
				}
			})
		})

		expect(carried.length).toBeGreaterThan(32)
		expect(readings.filter((reading) => reading.filled).length).toBeGreaterThan(0)
		expect(readings.filter((reading) => reading.refused).length).toBeGreaterThan(0)
		expect(readings.filter((reading) => !reading.refused).length).toBeGreaterThan(0)
	})

	it('reports a violation when the guard they compare is wrong', () => {
		const shape = objectShape({ a: optionalShape(numberShape(), { default: 3 }) })
		const violations = findAgreementViolations(shape, denyValue, buildDefaultCases(shape))

		expect(violations.length).toBeGreaterThan(0)
	})

	it('generates only values the guard accepts', () => {
		const shapes = [
			...buildDefaultedVariations()
				.filter(([label]) => label !== 'a raw value')
				.map(([, shape]) => shape),
			...Array.from({ length: 64 }, (_entry, seed) => buildDefaultedShape(seededRandom(seed))),
		]
		const refused = shapes.flatMap((shape) => {
			const contract = compileWidenedContract(shape)
			return Array.from({ length: 16 }, (_entry, seed) =>
				contract.generate(seededRandom(seed)),
			).filter((value) => !contract.is(value))
		})

		expect(refused).toEqual([])
	})
})

const MATRIX_DIRECTORY = fileURLToPath(CONTRACT_MATRIX_DIRECTORY)
const COMPILER_MATRIX = readMatrix(MATRIX_DIRECTORY, 'compiler')
const LAZY_MATRIX = readMatrix(MATRIX_DIRECTORY, 'lazy')
const SHAPE_PASS_MATRIX = readMatrix(MATRIX_DIRECTORY, 'shape-pass')

const COMPILER_TRANSITION_GUARDS = COMPILER_GUARDS.map((guard) => ({ guard }))
const LAZY_TRANSITION_GUARDS = LAZY_HOSTS.flatMap((host) =>
	LAZY_INPUTS.map((input) => ({ host, input })),
)

describe('integration — compiler lifecycle matrix', () => {
	it('passes structural and static conflict scans across ruled and today views', () => {
		expect(COMPILER_MATRIX.rows).toHaveLength(10)
		expect(COMPILER_MATRIX.findings).toEqual([])
		expect(scanMatrix(COMPILER_MATRIX)).toEqual([])
		expect(scanMatrixConflicts(COMPILER_MATRIX.rows, 'ruled')).toEqual([])
		expect(scanMatrixConflicts(COMPILER_MATRIX.rows, 'today')).toEqual([])
		expect(collectMatrixOwed([COMPILER_MATRIX])).toEqual([])
	})

	it('proves state-event completeness, determinism, reachability, and zero sinks', () => {
		expect(
			scanMatrixTransitions(COMPILER_MATRIX, {
				states: COMPILER_STATES,
				events: COMPILER_EVENTS,
				initial: ['uncompiled'],
				terminal: ['settled', 'failed'],
				guards: COMPILER_TRANSITION_GUARDS,
				time: 'ruled',
			}),
		).toEqual([])
		expect(
			scanMatrixTransitions(COMPILER_MATRIX, {
				states: COMPILER_STATES,
				events: COMPILER_EVENTS,
				initial: ['uncompiled'],
				terminal: ['settled', 'failed'],
				guards: COMPILER_TRANSITION_GUARDS,
				time: 'today',
			}),
		).toEqual([])
	})

	it('covers every compiler state, event, and slot guard value', () => {
		expect(scanMatrixUnlisted(COMPILER_MATRIX, 'from', COMPILER_STATES)).toEqual([])
		expect(scanMatrixUnlisted(COMPILER_MATRIX, 'event', COMPILER_EVENTS)).toEqual([])
		expect(scanMatrixUnlisted(COMPILER_MATRIX, 'guard', COMPILER_GUARDS)).toEqual([])
	})

	it('matches real ContractCompiler executions with zero silent or idle rows', () => {
		const cases = collectCompilerMatrixCases()
		const subjects = cases.map((entry) => entry.subject)

		expect(scanMatrixCases(COMPILER_MATRIX, cases, 'today')).toEqual([])
		expect(scanMatrixCases(COMPILER_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(COMPILER_MATRIX, subjects, 'to', 'today')).toEqual([])
		expect(scanMatrixSilent(COMPILER_MATRIX, subjects, 'outcome', 'today')).toEqual([])
		expect(scanMatrixIdle(COMPILER_MATRIX, subjects, 'today')).toEqual([])
		expect(scanMatrixIdle(COMPILER_MATRIX, subjects, 'ruled')).toEqual([])
	})

	it('grounds every compiler prose rationale concept in checked condition columns', () => {
		expect(scanMatrixSpoken(COMPILER_MATRIX, COMPILER_SPOKEN_RULES)).toEqual([])
	})

	it('executes sequential ContractCompiler transition scenarios without drift', async () => {
		await expect(
			executeScenarios(buildCompilerScenarios(), createCompilerScenarioContext),
		).resolves.toBeUndefined()
	})
})

describe('integration — lazy contract multi-door matrix', () => {
	it('passes structural and static conflict scans across ruled and today views', () => {
		expect(LAZY_MATRIX.rows).toHaveLength(26)
		expect(LAZY_MATRIX.findings).toEqual([])
		expect(scanMatrix(LAZY_MATRIX)).toEqual([])
		expect(scanMatrixConflicts(LAZY_MATRIX.rows, 'ruled')).toEqual([])
		expect(scanMatrixConflicts(LAZY_MATRIX.rows, 'today')).toEqual([])
		expect(collectMatrixOwed([LAZY_MATRIX])).toEqual([])
	})

	it('proves lazy settlement completeness, determinism, reachability, and zero sinks', () => {
		expect(
			scanMatrixTransitions(LAZY_MATRIX, {
				states: LAZY_STATES,
				events: LAZY_EVENTS,
				initial: ['pending'],
				terminal: ['settled'],
				guards: LAZY_TRANSITION_GUARDS,
				time: 'ruled',
			}),
		).toEqual([])
		expect(
			scanMatrixTransitions(LAZY_MATRIX, {
				states: LAZY_STATES,
				events: LAZY_EVENTS,
				initial: ['pending'],
				terminal: ['settled'],
				guards: LAZY_TRANSITION_GUARDS,
				time: 'today',
			}),
		).toEqual([])
	})

	it('covers every lazy state, door event, host state, and input value', () => {
		expect(scanMatrixUnlisted(LAZY_MATRIX, 'from', LAZY_STATES)).toEqual([])
		expect(scanMatrixUnlisted(LAZY_MATRIX, 'event', LAZY_EVENTS)).toEqual([])
		expect(scanMatrixUnlisted(LAZY_MATRIX, 'host', LAZY_HOSTS)).toEqual([])
		expect(scanMatrixUnlisted(LAZY_MATRIX, 'input', LAZY_INPUTS)).toEqual([])
	})

	it('matches real LazyContract executions with zero silent or idle rows', () => {
		const cases = collectLazyMatrixCases()
		const subjects = cases.map((entry) => entry.subject)

		expect(scanMatrixCases(LAZY_MATRIX, cases, 'today')).toEqual([])
		expect(scanMatrixCases(LAZY_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(LAZY_MATRIX, subjects, 'to', 'today')).toEqual([])
		expect(scanMatrixSilent(LAZY_MATRIX, subjects, 'outcome', 'today')).toEqual([])
		expect(scanMatrixIdle(LAZY_MATRIX, subjects, 'today')).toEqual([])
		expect(scanMatrixIdle(LAZY_MATRIX, subjects, 'ruled')).toEqual([])
	})

	it('grounds every lazy prose rationale concept in checked condition columns', () => {
		expect(scanMatrixSpoken(LAZY_MATRIX, LAZY_SPOKEN_RULES)).toEqual([])
	})

	it('executes sequential LazyContract tamper and settlement scenarios cleanly', async () => {
		await expect(
			executeScenarios(buildLazyScenarios(), createLazyScenarioContext),
		).resolves.toBeUndefined()
	})
})

describe('integration — shape pass precedence and dispatch matrix', () => {
	it('passes structural and static conflict scans across ruled and today views', () => {
		expect(SHAPE_PASS_MATRIX.rows).toHaveLength(11)
		expect(SHAPE_PASS_MATRIX.findings).toEqual([])
		expect(scanMatrix(SHAPE_PASS_MATRIX)).toEqual([])
		expect(scanMatrixConflicts(SHAPE_PASS_MATRIX.rows, 'ruled')).toEqual([])
		expect(scanMatrixConflicts(SHAPE_PASS_MATRIX.rows, 'today')).toEqual([])
		expect(collectMatrixOwed([SHAPE_PASS_MATRIX])).toEqual([])
	})

	it('covers every shape-pass surface, precedence flag, category, and host catalog value', () => {
		expect(scanMatrixUnlisted(SHAPE_PASS_MATRIX, 'surface', SHAPE_PASS_SURFACES)).toEqual([])
		expect(scanMatrixUnlisted(SHAPE_PASS_MATRIX, 'reentered', SHAPE_PASS_FLAGS)).toEqual([])
		expect(scanMatrixUnlisted(SHAPE_PASS_MATRIX, 'structure', SHAPE_PASS_FLAGS)).toEqual([])
		expect(scanMatrixUnlisted(SHAPE_PASS_MATRIX, 'cycle', SHAPE_PASS_FLAGS)).toEqual([])
		expect(scanMatrixUnlisted(SHAPE_PASS_MATRIX, 'domain', SHAPE_PASS_FLAGS)).toEqual([])
		expect(scanMatrixUnlisted(SHAPE_PASS_MATRIX, 'sealed', SHAPE_PASS_FLAGS)).toEqual([])
		expect(scanMatrixUnlisted(SHAPE_PASS_MATRIX, 'category', SHAPE_PASS_CATEGORIES)).toEqual([])
		expect(scanMatrixUnlisted(SHAPE_PASS_MATRIX, 'host', SHAPE_PASS_HOSTS)).toEqual([])
	})

	it('matches all 16 precedence subsets and all 18 seal-dispatch combinations cleanly', () => {
		const cases = collectShapePassMatrixCases()
		const subjects = cases.map((entry) => entry.subject)

		expect(cases).toHaveLength(34)
		expect(scanMatrixCases(SHAPE_PASS_MATRIX, cases, 'today')).toEqual([])
		expect(scanMatrixCases(SHAPE_PASS_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(SHAPE_PASS_MATRIX, subjects, 'verdict', 'today')).toEqual([])
		expect(scanMatrixIdle(SHAPE_PASS_MATRIX, subjects, 'today')).toEqual([])
		expect(scanMatrixIdle(SHAPE_PASS_MATRIX, subjects, 'ruled')).toEqual([])
	})

	it('grounds every shape-pass prose rationale concept in checked condition columns', () => {
		expect(scanMatrixSpoken(SHAPE_PASS_MATRIX, SHAPE_PASS_SPOKEN_RULES)).toEqual([])
	})
})

describe('integration — matrix planted-fault negative controls', () => {
	it('catches a dropped transition row through transition and case scanners', () => {
		const mutated = dropMatrixRow(COMPILER_MATRIX, 'compiler-1')
		const transitionFindings = scanMatrixTransitions(mutated, {
			states: COMPILER_STATES,
			events: COMPILER_EVENTS,
			initial: ['uncompiled'],
			terminal: ['settled', 'failed'],
			guards: COMPILER_TRANSITION_GUARDS,
			time: 'ruled',
		})
		const caseFindings = scanMatrixCases(mutated, collectCompilerMatrixCases(), 'today')

		expect(transitionFindings.some((finding) => finding.id.includes('uncompiled'))).toBe(true)
		expect(caseFindings.some((finding) => finding.rule === 'outcome')).toBe(true)
	})

	it('catches a planted conflicting outcome through scanMatrix', () => {
		const mutated = appendMatrixConflict(LAZY_MATRIX, 'lazy-5', 'outcome', 'rejected', 'lazy-999')
		const findings = scanMatrix(mutated)

		expect(findings.some((finding) => finding.rule === 'conflict')).toBe(true)
	})

	it('catches an unlisted catalog value through scanMatrixUnlisted', () => {
		const findings = scanMatrixUnlisted(SHAPE_PASS_MATRIX, 'host', [
			...SHAPE_PASS_HOSTS,
			'corrupted',
		])

		expect(findings.map((finding) => finding.id)).toEqual(['corrupted'])
	})

	it('catches an unreachable state through scanMatrixTransitions', () => {
		const findings = scanMatrixTransitions(COMPILER_MATRIX, {
			states: [...COMPILER_STATES, 'orphaned'],
			events: COMPILER_EVENTS,
			initial: ['uncompiled'],
			terminal: ['settled', 'failed'],
			guards: COMPILER_TRANSITION_GUARDS,
			time: 'ruled',
		})

		expect(
			findings.some(
				(finding) =>
					finding.id === 'orphaned' && finding.detail === 'state is unreachable from initial',
			),
		).toBe(true)
	})

	it('catches a terminal-state exit through scanMatrixTransitions', () => {
		const mutated = replaceMatrixOutcome(COMPILER_MATRIX, 'compiler-9', 'to', 'partial')
		const findings = scanMatrixTransitions(mutated, {
			states: COMPILER_STATES,
			events: COMPILER_EVENTS,
			initial: ['uncompiled'],
			terminal: ['settled', 'failed'],
			guards: COMPILER_TRANSITION_GUARDS,
			time: 'ruled',
		})

		expect(
			findings.some(
				(finding) =>
					finding.id.includes('settled') &&
					finding.detail.includes('terminal state transitions to partial'),
			),
		).toBe(true)
	})

	it('catches a non-terminal deadlock sink through scanMatrixTransitions', () => {
		const trapped = replaceMatrixOutcome(
			replaceMatrixOutcome(
				replaceMatrixOutcome(
					replaceMatrixOutcome(COMPILER_MATRIX, 'compiler-7', 'to', 'partial'),
					'compiler-8',
					'to',
					'partial',
				),
				'compiler-3',
				'to',
				'partial',
			),
			'compiler-4',
			'to',
			'partial',
		)
		const findings = scanMatrixTransitions(trapped, {
			states: COMPILER_STATES,
			events: COMPILER_EVENTS,
			initial: ['uncompiled'],
			terminal: ['settled', 'failed'],
			guards: COMPILER_TRANSITION_GUARDS,
			time: 'ruled',
		})

		expect(
			findings.some(
				(finding) =>
					finding.id === 'partial' &&
					finding.detail === 'reachable non-terminal state has no outgoing exit',
			),
		).toBe(true)
	})

	it('catches an ungrounded prose concept through scanMatrixSpoken', () => {
		const mutated = replaceMatrixWhy(
			COMPILER_MATRIX,
			'compiler-1',
			'Triggers reentry without reading guard.',
		)
		const findings = scanMatrixSpoken(mutated, COMPILER_SPOKEN_RULES)

		expect(
			findings.some((finding) => finding.id === 'compiler-1' && finding.rule === 'condition'),
		).toBe(true)
	})
})

describe('integration — non-throwing Array.prototype.pop resistance', () => {
	it('survives non-throwing Array.prototype.pop replacement across validation, cloning, and JSON checks', () => {
		const raw = rawShape({ type: 'object', properties: { a: { type: 'string' } } })
		const sample = { a: [1, { b: true }] }
		const schemaInput: JSONSchema = {
			type: 'object',
			properties: { list: { type: 'array', items: { type: 'number' } } },
		}
		const observed = replaceIntrinsic(
			Array.prototype,
			'pop',
			() => undefined,
			() => ({
				validated: validateShape(raw),
				contractOk: createContract(raw).is({ a: 'hi' }),
				clonedSchema: cloneSchema(schemaInput),
				clonedJson: cloneJSONValue(sample),
				jsonValid: isJSONValue(sample),
				boundedJsonValid: isBoundedJSONValue(sample),
			}),
		)

		expect(observed.validated).toBeUndefined()
		expect(observed.contractOk).toBe(true)
		expect(observed.clonedSchema).toEqual(schemaInput)
		expect(observed.clonedJson).toEqual(sample)
		expect(observed.jsonValid).toBe(true)
		expect(observed.boundedJsonValid).toBe(true)
	})
})
