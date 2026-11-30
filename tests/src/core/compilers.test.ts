import type {
	ContractShape,
	Fault,
	JSONSchema,
	LiteralValue,
	NumberShape,
	RawShape,
} from '@src/core'
import type { TerminalIntrinsic } from '../../setup.js'
import {
	iterateIndices,
	arrayShape,
	attempt,
	booleanShape,
	buildStringFaults,
	buildNumberFaults,
	buildArrayFaults,
	shapeToKind,
	cloneShape,
	cloneSchema,
	COMPILE_DEPTH_LIMIT,
	COMPILE_NODE_LIMIT,
	compileAuditor,
	compileGenerator,
	compileGuard,
	compileParser,
	compileReporter,
	compileSchema,
	ContractCompiler,
	ContractError,
	createContract,
	dateShape,
	FAULT_LIMIT,
	integerShape,
	isContractError,
	KEY_PLAN_LIMIT,
	isFault,
	isRecord,
	isRegExp,
	jsonShape,
	literalShape,
	nullableShape,
	nullShape,
	numberShape,
	objectShape,
	oneOfShape,
	optionalShape,
	ownShape,
	PRESENCE_MASK_LIMIT,
	preview,
	rawShape,
	recordShape,
	seededRandom,
	schemaToShape,
	schemaToObject,
	shapeShape,
	SHAPE_FIELDS,
	ShapeValidator,
	stringShape,
	unionShape,
	validateShape,
} from '@src/core'
import {
	acceptValue,
	ASTRAL,
	DATE_ADMITTED,
	DATE_REFUSED,
	faultsToConstraints,
	NUMBER_BOUNDARY_ROWS,
	DATE_SEEDS,
	buildSurrogateText,
	buildReportingRecord,
	createAlternatingRecord,
	denyValue,
	createMarker,
	createEmptyFaults,
	findAgreementViolations,
	acceptRecognition,
	injectMarker,
	ObservationCounter,
	pollutePrototypeData,
	pollutePrototype,
	throwSentinel,
	buildDeepShape,
	buildHandNest,
	buildSharedDagShape,
	buildWideVocabulary,
	captureContractError,
	compileWidenedContract,
	compositeShape,
	createHostileKeys,
	createNativeMaximumSparseArray,
	createProxiedBrandDeclaration,
	createRevokedArrayProxy,
	createNonEnumerableRecord,
	createRevokedProxy,
	createStatefulGetter,
	createThrowingGetter,
	createThrowingPrototype,
	ForgedBrandDeclaration,
	LateMutation,
	leafShapeVariations,
	NullBaseDeclaration,
	ObservedShape,
	PatternFixture,
	replaceIntrinsic,
	replaceStringIterator,
	replaceStringSlice,
	redirectIntrinsic,
	SHAPE_SEPARATIONS,
	SOUNDNESS_SAMPLE,
	StrippedBrandDeclaration,
	StringDeclaration,
	TERMINAL_CONSTRUCTORS,
	throwHostileAccess,
	readPick,
} from '../../setup.js'
import {
	createForeignPrototype,
	createForeignRegExp,
	createForeignStringShape,
} from '../../setupServer.js'
import * as core from '@src/core'
import { createRecorder } from '@orkestrel/test'
import { describe, expect, expectTypeOf, it } from 'vitest'

describe('shape-valued contracts', () => {
	it('ignores inherited schema keywords at conversion boundaries', () => {
		const rows: ReadonlyArray<{
			readonly key: string
			readonly value: unknown
			readonly schema: JSONSchema
		}> = [
			{ key: 'type', value: 'object', schema: {} },
			{ key: 'enum', value: ['x'], schema: {} },
			{ key: 'oneOf', value: [{ type: 'string' }], schema: {} },
			{ key: 'anyOf', value: [{ type: 'string' }], schema: {} },
			{ key: 'nullable', value: true, schema: { type: 'string' } },
			{ key: 'minimum', value: 7, schema: { type: 'number' } },
			{ key: 'maximum', value: 7, schema: { type: 'number' } },
			{ key: 'minLength', value: 7, schema: { type: 'string' } },
			{ key: 'maxLength', value: 7, schema: { type: 'string' } },
			{ key: 'minItems', value: 7, schema: { type: 'array', items: {} } },
			{ key: 'maxItems', value: 7, schema: { type: 'array', items: {} } },
			{
				key: 'required',
				value: ['a'],
				schema: {
					type: 'object',
					properties: { a: { type: 'string' } },
					additionalProperties: false,
				},
			},
			{ key: 'title', value: 42, schema: { type: 'string' } },
			{ key: 'deprecated', value: 'bad', schema: { type: 'string' } },
			{ key: 'examples', value: 42, schema: { type: 'string' } },
		]
		for (const row of rows) {
			for (const strict of [false, true]) {
				const expected = attempt(() => schemaToShape(row.schema, { strict }))
				const actual = pollutePrototypeData(row.key, row.value, () =>
					attempt(() => schemaToShape(row.schema, { strict })),
				)
				expect({ key: row.key, strict, actual }).toEqual({ key: row.key, strict, actual: expected })
			}
		}
		const schema = {}
		const expected = schemaToObject(schema)
		expect(pollutePrototypeData('type', 'object', () => schemaToObject(schema))).toEqual(expected)
		expect(
			pollutePrototype(Object.prototype, 'type', throwSentinel('inherited type'), () =>
				schemaToShape(schema),
			),
		).toEqual(schemaToShape(schema))
	})
	it('reads only own bounds in declaration fault helpers', () => {
		for (const key of ['min', 'max', 'integer', 'pattern']) {
			const actual = pollutePrototypeData(
				key,
				key === 'integer' ? true : key === 'pattern' ? /^z$/ : 3,
				() => [
					buildStringFaults({ category: 'string' }, 'a', []),
					buildNumberFaults({ category: 'number' }, 1.5, []),
					buildArrayFaults({ category: 'array', items: { category: 'number' } }, 1, []),
					shapeToKind({ category: 'number' }),
				],
			)
			expect(actual).toEqual([[], [], [], 'number'])
		}
	})
	it('prefixes schema clone failures at raw roots and nested raw nodes', () => {
		for (const nested of [false, true]) {
			const reads = new ObservationCounter()
			const sentinel = new Error('second type read')
			const leaf = Object.defineProperty({}, 'type', {
				enumerable: true,
				get: () => {
					reads.increment()
					if (reads.value === 2) throw sentinel
					return 'string'
				},
			})
			const raw: ContractShape = { category: 'raw', schema: { properties: { a: leaf } } }
			const shape: ContractShape = nested ? { category: 'array', items: raw } : raw
			const error = captureContractError(() => cloneShape(shape))
			expect(error.context?.path).toEqual([
				...(nested ? ['items'] : []),
				'schema',
				'properties',
				'a',
				'type',
			])
			expect(error.cause).toBe(sentinel)
			expect(error.message).toBe('cloneSchema: property access failed')
			expect(error.context?.shape).toBe('schema')
		}
	})
	it('preserves the observable identity of ordinary oneOf data', () => {
		const contract = createContract(
			oneOfShape(objectShape({ a: numberShape(), b: numberShape() }), booleanShape()),
		)
		const input = Object.assign(Object.create(null), { b: 2, a: 1 })
		const output = contract.parse(input)
		expect(output).toBe(input)
		expect(Object.keys(output ?? {})).toEqual(['b', 'a'])
		expect(Object.getPrototypeOf(output)).toBeNull()
		if (!isRecord(output)) throw new Error('Expected record output')
		Reflect.set(output, 'a', 3)
		expect(input.a).toBe(3)
		const marked = Object.assign(Object.create(null), {
			b: 2,
			a: 1,
			[Symbol('retained')]: 'symbol',
		})
		Object.defineProperty(marked, 'hidden', { value: 'hidden' })
		expect(contract.is(marked)).toBe(false)
		expect(contract.parse(marked)).toBeUndefined()
		const frozen = Object.freeze({ a: 1, b: 2 })
		expect(contract.parse(frozen)).toBe(frozen)
		expect(Object.isFrozen(contract.parse(frozen))).toBe(true)
		expect(contract.parse(true)).toBe(true)
		expect(contract.parse(42)).toBeUndefined()
		expect(createContract(oneOfShape(numberShape(), numberShape())).parse(1)).toBeUndefined()
		const json = { a: [1] }
		expect(createContract(oneOfShape(jsonShape())).parse(json)).toBe(json)
		expect(() =>
			oneOfShape(objectShape({ a: optionalShape(numberShape(), { default: 1 }) })),
		).toThrow(/default may not sit under a union/)
	})
	it('returns only the input or undefined for the changing oneOf accessor', () => {
		const sibling = objectShape({ category: stringShape() })
		for (const declaration of [
			oneOfShape(shapeShape(), sibling),
			oneOfShape(sibling, shapeShape()),
		]) {
			const reads = new ObservationCounter()
			const value = Object.defineProperty({}, 'category', {
				enumerable: true,
				get: () => {
					reads.increment()
					return reads.value === 2 ? 42 : 'number'
				},
			})
			const contract = createContract(declaration)
			const parsed = contract.parse(value)
			expect(parsed === undefined || parsed === value).toBe(true)
		}
	})
	it('keeps the enclosing raw path at every declaration door', () => {
		const refused: JSONSchema = { type: 'string' }
		Reflect.set(refused, 'type', 'nonsense')
		const shape: ContractShape = {
			category: 'array',
			items: { category: 'raw', schema: { properties: { a: refused } } },
		}
		for (const entry of [
			validateShape,
			createContract,
			compileGuard,
			cloneShape,
			compileSchema,
			ownShape,
			compileParser,
			compileAuditor,
			compileReporter,
			compileGenerator,
		]) {
			const error = captureContractError(() => entry(shape, undefined))
			expect(error.code).toBe('structure')
			expect(error.context?.path).toEqual(['items', 'schema', 'properties', 'a', 'type'])
		}
	})
	it('reports missing declarations with the shape kind', () => {
		const contract = createContract(objectShape({ declaration: shapeShape() }))
		const expected = [{ reason: 'missing', path: ['declaration'], expected: 'shape' }]
		expect(contract.audit({})).toEqual(expected)
		expect(contract.explain({})).toEqual(expected)
	})
	it('keeps an empty caller description', () => {
		expect(createContract(shapeShape({ description: '' })).schema.description).toBe('')
	})
	it('generates the declared empty closed object', () => {
		expect(createContract(shapeShape()).generate()).toEqual({
			category: 'object',
			properties: {},
			additionalProperties: false,
		})
	})
	it('freezes every category field list and shares the complete vocabulary with the schema', () => {
		const categories = [
			'string',
			'number',
			'boolean',
			'null',
			'literal',
			'array',
			'object',
			'union',
			'optional',
			'nullable',
			'json',
			'raw',
			'shape',
			'function',
			'undefined',
			'interface',
		]
		expect(Object.keys(SHAPE_FIELDS)).toEqual(categories)
		expect(Object.isFrozen(SHAPE_FIELDS)).toBe(true)
		for (const fields of Object.values(SHAPE_FIELDS)) expect(Object.isFrozen(fields)).toBe(true)
		expect(createContract(shapeShape()).schema.properties?.category?.enum).toEqual(categories)
	})
	it('holds parser laws under each declaration wrapper', () => {
		const leaf = shapeShape()
		const declaration = numberShape()
		const rows: ReadonlyArray<readonly [ContractShape, unknown]> = [
			[objectShape({ value: optionalShape(leaf) }), { value: declaration }],
			[nullableShape(leaf), declaration],
			[arrayShape(leaf), [declaration]],
			[recordShape(leaf), { value: declaration }],
			[unionShape(leaf, booleanShape()), declaration],
			[oneOfShape(leaf, booleanShape()), declaration],
			[leaf, objectShape({ value: leaf })],
		]
		for (const [shape, value] of rows) {
			const contract = createContract(shape)
			expect(contract.is(value)).toBe(true)
			const parsed = contract.parse(value)
			expect(parsed).toBeDefined()
			expect(contract.is(parsed)).toBe(true)
			const leafOutput = Array.isArray(parsed)
				? parsed[0]
				: isRecord(parsed) && Object.hasOwn(parsed, 'value')
					? parsed.value
					: parsed
			const leafInput = Array.isArray(value)
				? value[0]
				: isRecord(value) && Object.hasOwn(value, 'value')
					? value.value
					: value
			expect(leafOutput).toBe(leafInput)
			for (const input of [42, null, {}, value]) {
				const output = contract.parse(input)
				expect(!contract.is(input) || output !== undefined).toBe(true)
				expect(output === undefined || contract.is(output)).toBe(true)
			}
		}
		const nullable = createContract(nullableShape(leaf))
		const expected = [{ reason: 'type', path: [], expected: 'shape', received: '42' }]
		expect(nullable.audit(42)).toEqual(expected)
		expect(nullable.explain(42)).toEqual(expected)
	})
	it('limits the schema promise to declarations as JSON carries them', () => {
		const cyclic: Record<string, unknown> = { category: 'number' }
		cyclic.extra = cyclic
		const rows = [
			{ value: Object.defineProperty({}, 'category', { value: 'number' }), serialized: '{}' },
			{ value: Object.assign({ category: 'number' }, { toJSON: () => 42 }), serialized: '42' },
			{ value: Object.assign({ category: 'number' }, { toJSON: () => ({}) }), serialized: '{}' },
			{ value: new Proxy({ category: 'number' }, { ownKeys: () => [] }), serialized: '{}' },
			{ value: { category: 'number', extra: 1n }, serialized: undefined },
			{ value: cyclic, serialized: undefined },
		]
		const contract = createContract(shapeShape())
		const schema = createContract(schemaToShape(contract.schema))
		for (const row of rows) {
			expect(contract.is(row.value)).toBe(true)
			expect(() => validateShape(row.value)).not.toThrow()
			const projection = attempt(() => JSON.stringify(row.value))
			expect(projection.success).toBe(row.serialized !== undefined)
			expect(projection.success ? projection.value : undefined).toBe(row.serialized)
			expect(schema.is(projection.success ? JSON.parse(projection.value) : undefined)).toBe(false)
		}
		expect(contract.schema.description).toBe(
			'Over-approximates declarations whose JSON projection preserves their own enumerable data; values without that projection are outside this schema. is decides whether the complete shape is valid.',
		)
	})
	it('keeps oneOf identity for accessor declarations, and for hidden declarations beside an open sibling, in either arm order', () => {
		const hidden = Object.defineProperty({ category: 'number' }, 'min', { value: 'low' })
		const accessor = Object.defineProperty({}, 'category', {
			enumerable: true,
			get: () => 'number',
		})
		const closed = objectShape({ category: stringShape() })
		const open = objectShape({ category: stringShape() }, { additionalProperties: true })
		for (const sibling of [closed, open]) {
			for (const declaration of [
				oneOfShape(shapeShape(), sibling),
				oneOfShape(sibling, shapeShape()),
			]) {
				const contract = createContract(declaration)
				expect(contract.is(accessor)).toBe(true)
				expect(contract.parse(accessor)).toBe(accessor)
				expect(contract.is(contract.parse(accessor))).toBe(true)
			}
		}
		for (const declaration of [oneOfShape(shapeShape(), open), oneOfShape(open, shapeShape())]) {
			const contract = createContract(declaration)
			expect(contract.is(hidden)).toBe(true)
			expect(contract.parse(hidden)).toBe(hidden)
			expect(contract.is(contract.parse(hidden))).toBe(true)
		}
		for (const declaration of [
			oneOfShape(shapeShape(), closed),
			oneOfShape(closed, shapeShape()),
		]) {
			const contract = createContract(declaration)
			expect(contract.is(hidden)).toBe(false)
			expect(contract.parse(hidden)).toBeUndefined()
		}
	})
	it('reports a shape type fault at the containing field', () => {
		const contract = createContract(objectShape({ shape: shapeShape() }))
		const expected = [{ reason: 'type', path: ['shape'], expected: 'shape', received: '42' }]
		expect(contract.audit({ shape: 42 })).toEqual(expected)
		expect(contract.explain({ shape: 42 })).toEqual(expected)
		expect(expected.every(isFault)).toBe(true)
	})
	it('emits the shallow shape schema and preserves caller descriptions', () => {
		const schema = createContract(shapeShape()).schema
		expect(schema).toEqual({
			type: 'object',
			description:
				'Over-approximates declarations whose JSON projection preserves their own enumerable data; values without that projection are outside this schema. is decides whether the complete shape is valid.',
			properties: {
				category: {
					enum: [
						'string',
						'number',
						'boolean',
						'null',
						'literal',
						'array',
						'object',
						'union',
						'optional',
						'nullable',
						'json',
						'raw',
						'shape',
						'function',
						'undefined',
						'interface',
					],
				},
			},
			required: ['category'],
			additionalProperties: true,
		})
		expect(
			createContract(shapeShape({ description: 'A declared question' })).schema.description,
		).toBe('A declared question')
		expect(cloneSchema(schema)).toEqual(schema)
		expect(rawShape(schema).schema).toEqual(schema)
	})

	it.each([false, true])(
		'keeps shallow schema semantics through strict=%s conversion',
		(strict) => {
			const contract = createContract(shapeShape())
			const converted = createContract(schemaToShape(contract.schema, { strict }))
			expect(converted.is({ category: 'number', min: 1 })).toBe(true)
			expect(converted.is(42)).toBe(false)
			expect(converted.is({})).toBe(false)
			const incoherent = { category: 'number', min: 5, max: 1 }
			expect(converted.is(incoherent)).toBe(true)
			expect(contract.is(incoherent)).toBe(false)
		},
	)
	it.each([
		['number', 42, false],
		['null', null, false],
		['empty record', {}, false],
		['schema typo', { type: 'nonsense' }, false],
		['object declaration', objectShape({ age: numberShape() }), true],
		['optional default', objectShape({ age: optionalShape(numberShape(), { default: 3 }) }), true],
		['pattern', stringShape({ pattern: /age/ }), true],
		[
			'structural default',
			{
				category: 'object',
				properties: {
					n: { category: 'optional', inner: { category: 'number', min: 0 }, default: -1 },
				},
			},
			true,
		],
		['depth 512', buildHandNest(512), true],
		['depth 513', buildHandNest(513), false],
		['expansion 16383', buildSharedDagShape(13), true],
		['expansion 32767', buildSharedDagShape(14), false],
		['throwing category', createThrowingGetter('category'), false],
		['revoked proxy', createRevokedProxy(), false],
	])('agrees with validation for %s', (_name, value, accepted) => {
		const contract = createContract(shapeShape())
		const definition = createContract(objectShape({ shape: shapeShape() }))
		expect(contract.is(value)).toBe(accepted)
		expect(contract.parse(value)).toBe(accepted ? value : undefined)
		const expected = accepted
			? []
			: [{ reason: 'type', path: [], expected: 'shape', received: preview(value) }]
		expect(contract.audit(value)).toEqual(expected)
		expect(contract.explain(value)).toEqual(expected)
		expect(definition.is({ shape: value })).toBe(accepted)
		expect(attempt(() => validateShape(value)).success).toBe(accepted)
	})

	it('refuses a structural cycle through every artifact', () => {
		const cycle = Object.assign({}, { category: 'array' })
		Object.defineProperty(cycle, 'items', { value: cycle, enumerable: true })
		const contract = createContract(shapeShape())
		expect(contract.is(cycle)).toBe(false)
		expect(contract.parse(cycle)).toBeUndefined()
		const expected = [{ reason: 'type', path: [], expected: 'shape', received: preview(cycle) }]
		expect(contract.audit(cycle)).toEqual(expected)
		expect(contract.explain(cycle)).toEqual(expected)
		expect(createContract(objectShape({ shape: shapeShape() })).is({ shape: cycle })).toBe(false)
		expect(attempt(() => validateShape(cycle)).success).toBe(false)
	})

	it('reads a mutable declaration again on every call', () => {
		const declaration = { category: 'number', min: 0 }
		const contract = createContract(shapeShape())
		expect(contract.is(declaration)).toBe(true)
		Object.assign(declaration, { min: 'low' })
		expect(contract.is(declaration)).toBe(false)
		expect(contract.parse(declaration)).toBeUndefined()
		Object.assign(declaration, { min: 0 })
		expect(contract.parse(declaration)).toBe(declaration)
	})

	it('generates fresh valid declarations and keeps the definition shape key', () => {
		const contract = createContract(shapeShape())
		const definition = createContract(objectShape({ shape: shapeShape() }))
		for (const seed of iterateIndices(() => 40)) {
			const value = contract.generate(seededRandom(seed))
			expect(() => validateShape(value)).not.toThrow()
			expect(value).not.toBe(contract.generate(seededRandom(seed)))
			const generated = definition.generate(seededRandom(seed))
			expect(Object.hasOwn(generated, 'shape')).toBe(true)
			expect(() => validateShape(generated.shape)).not.toThrow()
		}
	})
})

type ShapeByType<T extends ContractShape['category']> = Extract<
	ContractShape,
	{ readonly category: T }
>

type CompleteShape<T extends ContractShape['category']> = {
	readonly [K in keyof ShapeByType<T>]-?: ShapeByType<T>[K]
}

const COMPLETE_RAW_SCHEMA: JSONSchema = {
	type: 'object',
	description: 'complete',
	enum: ['x', 1, true],
	minLength: 0,
	maxLength: 1,
	pattern: '^x$',
	format: 'custom',
	minimum: 0,
	maximum: 1,
	exclusiveMinimum: -1,
	exclusiveMaximum: 2,
	minItems: 0,
	maxItems: 1,
	items: { type: 'string' },
	properties: { value: { type: 'string' } },
	required: ['value'],
	additionalProperties: { type: 'string' },
	anyOf: [{ type: 'string' }],
	oneOf: [{ type: 'number' }],
}

const COMPLETE_SHAPES = {
	string: {
		category: 'string',
		min: 0,
		max: 10,
		pattern: /^x$/,
		date: false,
		description: 'complete',
	},
	number: {
		category: 'number',
		min: 0,
		over: -1,
		max: 1,
		under: 2,
		integer: true,
		description: 'complete',
	},
	boolean: { category: 'boolean', description: 'complete' },
	null: { category: 'null', description: 'complete' },
	literal: { category: 'literal', values: ['x', 1, true], description: 'complete' },
	array: {
		category: 'array',
		items: { category: 'string' },
		min: 0,
		max: 1,
		description: 'complete',
	},
	object: {
		category: 'object',
		properties: { value: { category: 'string' } },
		additionalProperties: { category: 'string' },
		description: 'complete',
	},
	union: {
		category: 'union',
		variants: [{ category: 'string' }, { category: 'number' }],
		mode: 'anyOf',
		description: 'complete',
	},
	optional: { category: 'optional', inner: { category: 'string' }, default: 'complete' },
	nullable: { category: 'nullable', inner: { category: 'string' } },
	json: { category: 'json', description: 'complete' },
	shape: { category: 'shape', description: 'complete' },
	function: { category: 'function', description: 'complete' },
	undefined: { category: 'undefined', description: 'complete' },
	interface: {
		category: 'interface',
		members: { value: { category: 'string' } },
		description: 'complete',
	},
	raw: { category: 'raw', schema: COMPLETE_RAW_SCHEMA },
} satisfies { readonly [T in ContractShape['category']]: CompleteShape<T> }

describe('validator consolidation (R6-A)', () => {
	it('publishes one eager shape-validation function over the public ShapeValidator', () => {
		const surface: object = core

		expect(Object.hasOwn(surface, 'ShapeValidator')).toBe(true)
		expect(Object.hasOwn(surface, 'validateShape')).toBe(true)
		// ONE door, asked as a population rather than as a list of names a removed
		// spelling could fall off. A second name for one rule set is a second
		// contract waiting to drift apart from the first, so any further export
		// whose name opens with `validate` fails this row.
		expect(Object.keys(surface).filter((name) => name.startsWith('validate'))).toEqual([
			'validateShape',
		])
	})

	it('keeps every rule the removed prepass rechecked, at the remaining door', () => {
		// The three the removed body walked the graph a second time for.
		expect(
			captureContractError(() => validateShape(buildDeepShape(COMPILE_DEPTH_LIMIT + 1))),
		).toMatchObject({
			code: 'depth',
			message: 'validateShape: a shape exceeds the compilation depth limit',
		})
		expect(
			captureContractError(() =>
				validateShape({ category: 'number', integer: true, min: 2.5, max: 2.6 }),
			),
		).toMatchObject({
			code: 'range',
			message: 'validateShape: an integer number shape has an empty integer range',
		})
		expect(
			captureContractError(() =>
				validateShape({ category: 'array', items: optionalShape(stringShape()) }),
			),
		).toMatchObject({
			code: 'placement',
			message:
				'validateShape: an optional shape may only appear as a direct object-property or interface-member value',
		})
	})

	it('keeps every rule the removed prepass rechecked, at createContract', () => {
		// `createContract` ran the prepass on its OWNED snapshot, so the snapshot is
		// where the loss would show if the gate were now weaker than the prepass.
		expect(
			captureContractError(() => createContract(buildDeepShape(COMPILE_DEPTH_LIMIT + 1))).code,
		).toBe('depth')
		expect(
			captureContractError(() =>
				createContract({ category: 'number', integer: true, min: 2.5, max: 2.6 }),
			).code,
		).toBe('range')
		expect(
			captureContractError(() =>
				createContract({ category: 'array', items: optionalShape(stringShape()) }),
			).code,
		).toBe('placement')
		// Control: the legal placement still compiles, so the rule above is a
		// placement rule rather than a ban on `optionalShape`.
		expect(() => createContract(objectShape({ bio: optionalShape(stringShape()) }))).not.toThrow()
	})
})

describe('validateShape', () => {
	it.each(
		Object.freeze<ReadonlyArray<readonly [string, (shape: ContractShape) => unknown, string]>>([
			[
				'cloneShape',
				(shape: ContractShape) => cloneShape(shape),
				'validateShape: every structural child must be a shape',
			],
			[
				'ownShape',
				(shape: ContractShape) => ownShape(shape),
				'validateShape: every structural child must be a shape',
			],
			[
				'validateShape',
				(shape: ContractShape) => validateShape(shape),
				'validateShape: every structural child must be a shape',
			],
			[
				'compileSchema',
				(shape: ContractShape) => compileSchema(shape),
				'validateShape: every structural child must be a shape',
			],
			[
				'compileGuard',
				(shape: ContractShape) => compileGuard(shape),
				'validateShape: every structural child must be a shape',
			],
			[
				'compileParser',
				(shape: ContractShape) => compileParser(shape),
				'validateShape: every structural child must be a shape',
			],
			[
				'compileGenerator',
				(shape: ContractShape) => compileGenerator(shape, () => 0),
				'validateShape: every structural child must be a shape',
			],
			[
				'compileReporter',
				(shape: ContractShape) => compileReporter(shape, undefined),
				'validateShape: every structural child must be a shape',
			],
			[
				'compileAuditor',
				(shape: ContractShape) => compileAuditor(shape, undefined),
				'validateShape: every structural child must be a shape',
			],
			[
				'createContract',
				(shape: ContractShape) => createContract(shape),
				'validateShape: every structural child must be a shape',
			],
		]),
	)(
		'refuses an accessor-backed property entry without invoking it (%s)',
		(_name, entry, message) => {
			const reads = new ObservationCounter()
			const properties: Record<string, ContractShape> = {}
			Object.defineProperty(properties, 'value', {
				enumerable: true,
				get() {
					reads.increment()
					return stringShape()
				},
			})
			const error = captureContractError(() => entry({ category: 'object', properties }))

			expect(reads.value).toBe(0)
			expect(error.code).toBe('structure')
			expect(error.message).toBe(message)
			expect(error.context?.path).toEqual(['properties', 'value'])
		},
	)

	it.each(
		Object.freeze<ReadonlyArray<readonly [string, (shape: ContractShape) => unknown, boolean]>>([
			['cloneShape', (shape: ContractShape) => cloneShape(shape), true],
			['ownShape', (shape: ContractShape) => ownShape(shape), true],
			['validateShape', (shape: ContractShape) => validateShape(shape), false],
			['compileSchema', (shape: ContractShape) => compileSchema(shape), true],
			['compileGuard', (shape: ContractShape) => compileGuard(shape), true],
			['compileParser', (shape: ContractShape) => compileParser(shape), true],
			['compileGenerator', (shape: ContractShape) => compileGenerator(shape, () => 0), true],
			['compileReporter', (shape: ContractShape) => compileReporter(shape, undefined), true],
			['compileAuditor', (shape: ContractShape) => compileAuditor(shape, undefined), true],
			// `createContract` reaches the declaration through OWNERSHIP now, exactly
			// like the six standalone compilers beside it. It used to gate the caller's
			// live source first and answer in the gate's vocabulary; that pass was
			// discarded work over a population the artifacts never saw, and removing it
			// leaves one population with one refusal vocabulary at every entry.
			['createContract', (shape: ContractShape) => createContract(shape), true],
		]),
	)(
		'applies descriptor-first accessor policy across all 49 node fields (%s)',
		(_name, entry, ownership) => {
			const cases = Object.values(COMPLETE_SHAPES).flatMap((source) =>
				Object.keys(source).map((field) => ({ source, field })),
			)
			const outcomes = cases.map(({ source, field }) => {
				const category = source.category
				const reads = new ObservationCounter()
				const node: ContractShape = structuredClone(source)
				const root: ContractShape =
					category === 'optional' ? { category: 'object', properties: { value: node } } : node
				const captured: unknown = Reflect.get(source, field)
				Object.defineProperty(node, field, {
					enumerable: true,
					configurable: true,
					get() {
						reads.increment()
						return field === 'pattern' ? Object.freeze(new RegExp('')) : captured
					},
				})
				return { category, field, reads, outcome: attempt(() => entry(root)) }
			})
			for (const { category, field, reads, outcome } of outcomes) {
				expect(outcome.success, `${category}.${field}`).toBe(field === 'pattern')
				expect(
					field === 'pattern' ? reads.value >= 2 : reads.value === 0,
					`${category}.${field}`,
				).toBe(true)
			}
			for (const { category, field, outcome } of outcomes.filter(
				(item) => item.field !== 'pattern',
			)) {
				if (outcome.success) throw new Error(`Expected refusal for ${category}.${field}`)
				expect(isContractError(outcome.error), `${category}.${field}`).toBe(true)
				if (!isContractError(outcome.error)) {
					throw new Error(`Expected ContractError for ${category}.${field}`)
				}
				const prefix = category === 'optional' ? ['properties', 'value'] : []
				const path = field === 'category' ? prefix : [...prefix, field]
				const message =
					field === 'category'
						? ownership
							? 'cloneShape: every node needs an own data discriminant'
							: 'validateShape: every node must be a recognized shape'
						: ownership
							? 'cloneShape: shape accessors cannot be owned faithfully'
							: 'validateShape: every node must be a recognized shape'
				expect(outcome.error.code, `${category}.${field}`).toBe('structure')
				expect(outcome.error.message, `${category}.${field}`).toBe(message)
				expect(outcome.error.context?.path, `${category}.${field}`).toEqual(path)
			}
			expect(cases.map(({ source, field }) => `${source.category}.${field}`).sort()).toEqual(
				Object.entries(SHAPE_FIELDS)
					.flatMap(([category, fields]) =>
						['category', ...fields].map((field) => `${category}.${field}`),
					)
					.sort(),
			)
		},
	)

	it.each(
		Object.freeze<ReadonlyArray<readonly [string, (shape: ContractShape) => unknown]>>([
			['cloneShape', (shape: ContractShape) => cloneShape(shape)],
			['ownShape', (shape: ContractShape) => ownShape(shape)],
			['compileSchema', (shape: ContractShape) => compileSchema(shape)],
			['compileGuard', (shape: ContractShape) => compileGuard(shape)],
			['compileParser', (shape: ContractShape) => compileParser(shape)],
			['compileGenerator', (shape: ContractShape) => compileGenerator(shape, () => 0)],
			['compileReporter', (shape: ContractShape) => compileReporter(shape, undefined)],
			['compileAuditor', (shape: ContractShape) => compileAuditor(shape, undefined)],
		]),
	)('performs two present-data node-field reads and none after capture (%s)', (_name, entry) => {
		const reads = new ObservationCounter()
		const source = new Proxy({ category: 'string', min: 1 } satisfies ContractShape, {
			get(target, property, receiver) {
				if (property !== 'min') return Reflect.get(target, property, receiver)
				reads.increment()
				return reads.value <= 2 ? 1 : 3
			},
		})

		entry(source)

		expect(reads.value).toBe(2)
	})

	it('compiles the one population createContract captured, in ownership reads alone', () => {
		// The single-population contract, bound by a source that would ANSWER
		// differently on a later read. `createContract` used to gate the caller's
		// live declaration, throw that reading away, and then capture a second,
		// possibly different one — so a shape's own schema could describe a
		// population no walk had validated. It now performs exactly ownership's
		// reads and compiles exactly what ownership captured, so the phase this
		// source would have offered a third and fourth reader is never reached and
		// cannot appear in an artifact.
		const reads = new ObservationCounter()
		const descriptors = new ObservationCounter()
		const source = new Proxy({ category: 'string', min: 1 } satisfies ContractShape, {
			get(target, property, receiver) {
				if (property !== 'min') return Reflect.get(target, property, receiver)
				reads.increment()
				if (reads.value <= 2) return 1
				return 3
			},
			getOwnPropertyDescriptor(target, property) {
				const descriptor = Reflect.getOwnPropertyDescriptor(target, property)
				if (property !== 'min' || descriptor === undefined) return descriptor
				descriptors.increment()
				return { ...descriptor, value: descriptors.value === 1 ? 1 : 3 }
			},
		})

		const contract = createContract(source)

		expect(contract.schema.minLength).toBe(1)
		expect(contract.is('x')).toBe(true)
		expect(contract.is('')).toBe(false)
		expect(reads.value).toBe(2)
		expect(descriptors.value).toBe(1)
	})

	it.each(
		Object.freeze<ReadonlyArray<readonly [string, (shape: ContractShape) => unknown]>>([
			['cloneShape', (shape: ContractShape) => cloneShape(shape)],
			['ownShape', (shape: ContractShape) => ownShape(shape)],
			['compileSchema', (shape: ContractShape) => compileSchema(shape)],
			['compileGuard', (shape: ContractShape) => compileGuard(shape)],
			['compileParser', (shape: ContractShape) => compileParser(shape)],
			['compileGenerator', (shape: ContractShape) => compileGenerator(shape, () => 0)],
			['compileReporter', (shape: ContractShape) => compileReporter(shape, undefined)],
			['compileAuditor', (shape: ContractShape) => compileAuditor(shape, undefined)],
			// The row this table gained when `createContract`'s discarded pre-ownership
			// walk was removed: it now reads a property entry exactly as often as the
			// eight doors above it, because it reaches the declaration the same way.
			['createContract', (shape: ContractShape) => createContract(shape)],
		]),
	)('retains the two-read property-entry population without a third read (%s)', (_name, entry) => {
		const captured = numberShape()
		const later = stringShape()
		const reads = new ObservationCounter()
		const properties = new Proxy(
			{ value: captured },
			{
				get(target, property, receiver) {
					if (property !== 'value') return Reflect.get(target, property, receiver)
					reads.increment()
					return reads.value <= 2 ? captured : later
				},
			},
		)

		entry({ category: 'object', properties })

		expect(reads.value).toBe(2)
	})

	it('compiles every artifact from the two-read createContract property population', () => {
		// The control for the refusal below, and the positive half of the
		// single-population claim: whatever the entry answers on a THIRD read
		// cannot appear in a schema, a guard, or a parser, because no reader
		// arrives to ask.
		const captured = numberShape()
		const later = stringShape()
		const reads = new ObservationCounter()
		const properties = new Proxy(
			{ value: captured },
			{
				get(target, property, receiver) {
					if (property !== 'value') return Reflect.get(target, property, receiver)
					reads.increment()
					return reads.value <= 2 ? captured : later
				},
			},
		)

		const contract = createContract({ category: 'object', properties })

		expect(contract.schema.properties?.value).toEqual({ type: 'number' })
		expect(contract.is({ value: 1 })).toBe(true)
		expect(contract.is({ value: 'x' })).toBe(false)
		expect(contract.parse({ value: 1 })).toEqual({ value: 1 })
		expect(contract.parse({ value: 'x' })).toBeUndefined()
		expect(reads.value).toBe(2)
	})

	it('refuses an invalid captured property population rather than compiling it', () => {
		// The population ownership CAPTURES is the population that is validated —
		// one walk, one verdict. The earlier two-population arrangement could
		// validate a legal entry and then capture an illegal one, which is why this
		// case needed a fourth-read instrument to reach at all; it is now reachable
		// on the entry's own first reads and refused there.
		const invalid: ContractShape = JSON.parse('{"category":"string","min":"invalid"}')
		const reads = new ObservationCounter()
		const properties = new Proxy(
			{ value: invalid },
			{
				get(target, property, receiver) {
					if (property !== 'value') return Reflect.get(target, property, receiver)
					reads.increment()
					return invalid
				},
			},
		)

		const error = captureContractError(() => createContract({ category: 'object', properties }))

		expect(reads.value).toBe(2)
		expect(error.code).toBe('structure')
		expect(error.message).toBe('validateShape: string min must be a number')
		expect(error.context?.path).toEqual(['properties', 'value', 'min'])
	})

	it('carries every exhaustive category-field population and certifies membership', () => {
		const alternates = new Map<string, unknown>([
			['string.category', 'boolean'],
			['string.min', 1],
			['string.max', 2],
			['string.pattern', /^y$/],
			['string.date', true],
			['string.description', 'alternate'],
			['number.category', 'boolean'],
			['number.min', -1],
			['number.over', -2],
			['number.max', 2],
			['number.under', 3],
			['number.integer', false],
			['number.description', 'alternate'],
			['boolean.category', 'null'],
			['boolean.description', 'alternate'],
			['null.category', 'boolean'],
			['null.description', 'alternate'],
			['literal.category', 'boolean'],
			['literal.values', ['alternate']],
			['literal.description', 'alternate'],
			['array.category', 'boolean'],
			['array.items', { category: 'number' }],
			['array.min', 1],
			['array.max', 2],
			['array.description', 'alternate'],
			['object.category', 'boolean'],
			['object.properties', { alternate: { category: 'number' } }],
			['object.additionalProperties', { category: 'number' }],
			['object.description', 'alternate'],
			['union.category', 'boolean'],
			['union.variants', [{ category: 'boolean' }, { category: 'null' }]],
			['union.mode', 'oneOf'],
			['union.description', 'alternate'],
			['optional.category', 'nullable'],
			['optional.inner', { category: 'string', min: 1 }],
			['optional.default', 'alternate'],
			['nullable.category', 'boolean'],
			['nullable.inner', { category: 'number' }],
			['json.category', 'boolean'],
			['json.description', 'alternate'],
			['shape.category', 'boolean'],
			['shape.description', 'alternate'],
			['function.category', 'boolean'],
			['function.description', 'alternate'],
			['undefined.category', 'boolean'],
			['undefined.description', 'alternate'],
			['interface.category', 'boolean'],
			['interface.members', { alternate: { category: 'number' } }],
			['interface.description', 'alternate'],
			['raw.category', 'boolean'],
			['raw.schema', { type: 'number' }],
		])
		const members: string[] = []

		for (const source of Object.values(COMPLETE_SHAPES)) {
			const category = source.category
			for (const field of Object.keys(source)) {
				const name = `${category}.${field}`
				members.push(name)
				expect(alternates.has(name)).toBe(true)
				const alternate = alternates.get(name)

				const stableRoot: ContractShape =
					category === 'optional'
						? { category: 'object', properties: { value: structuredClone(source) } }
						: structuredClone(source)
				const stableSchema = compileSchema(stableRoot)

				const laterNode: ContractShape = structuredClone(source)
				const laterRoot: ContractShape =
					category === 'optional'
						? { category: 'object', properties: { value: laterNode } }
						: laterNode
				Reflect.set(laterNode, field, alternate)
				// A date shape declares no pattern, so the date opposite drops it.
				expect(name !== 'string.date' || Reflect.deleteProperty(laterNode, 'pattern')).toBe(true)
				const laterSchema = compileSchema(laterRoot)
				expect(laterSchema, `${name} observable opposite`).not.toEqual(stableSchema)

				const target: ContractShape = structuredClone(source)
				const captured: unknown = Reflect.get(target, field)
				const reads = new ObservationCounter()
				const changing = new Proxy(target, {
					get(current, property, receiver) {
						if (property !== field) return Reflect.get(current, property, receiver)
						reads.increment()
						return reads.value <= 2 ? captured : alternate
					},
				})
				const changingRoot: ContractShape =
					category === 'optional'
						? { category: 'object', properties: { value: changing } }
						: changing

				const clone = cloneShape(changingRoot)
				expect(compileSchema(clone), `${name} carried population`).toEqual(stableSchema)
				expect(reads.value, `${name} read schedule`).toBe(2)

				const prefix = category === 'optional' ? ['properties', 'value'] : []
				const path = field === 'category' ? prefix : [...prefix, field]
				const disagreementMessage =
					field === 'category'
						? 'cloneShape: every node needs an own data discriminant'
						: 'cloneShape: shape fields must be stable data'

				const describedTarget: ContractShape = structuredClone(source)
				const described = new Proxy(describedTarget, {
					get(current, property, receiver) {
						if (property !== field) return Reflect.get(current, property, receiver)
						return alternate
					},
				})
				const describedRoot: ContractShape =
					category === 'optional'
						? { category: 'object', properties: { value: described } }
						: described
				const describedError = captureContractError(() => cloneShape(describedRoot))
				expect(describedError.code, `${name} descriptor disagreement`).toBe('structure')
				expect(describedError.message, `${name} descriptor disagreement`).toBe(disagreementMessage)
				expect(describedError.context?.path, `${name} descriptor disagreement`).toEqual(path)

				const disagreementReads = new ObservationCounter()
				const repeatedTarget: ContractShape = structuredClone(source)
				const repeatedCaptured: unknown = Reflect.get(repeatedTarget, field)
				const repeated = new Proxy(repeatedTarget, {
					get(current, property, receiver) {
						if (property !== field) return Reflect.get(current, property, receiver)
						disagreementReads.increment()
						return disagreementReads.value === 1 ? repeatedCaptured : alternate
					},
				})
				const repeatedRoot: ContractShape =
					category === 'optional'
						? { category: 'object', properties: { value: repeated } }
						: repeated
				const repeatedError = captureContractError(() => cloneShape(repeatedRoot))
				expect(repeatedError.code, `${name} repeated disagreement`).toBe('structure')
				expect(repeatedError.message, `${name} repeated disagreement`).toBe(disagreementMessage)
				expect(repeatedError.context?.path, `${name} repeated disagreement`).toEqual(path)

				const inheritedNode: ContractShape = structuredClone(source)
				Reflect.deleteProperty(inheritedNode, field)
				const inheritedReads = new ObservationCounter()
				// A genuine foreign realm's own `Object.prototype`, polluted only in
				// that realm: the node stays a plain record whose declared field is
				// reachable but inherited, which is the population this case exists
				// to refuse.
				const prototype = createForeignPrototype()
				Object.defineProperty(prototype, field, {
					get() {
						inheritedReads.increment()
						return captured
					},
				})
				Object.setPrototypeOf(inheritedNode, prototype)
				const inheritedRoot: ContractShape =
					category === 'optional'
						? { category: 'object', properties: { value: inheritedNode } }
						: inheritedNode
				const inheritedError = captureContractError(() => cloneShape(inheritedRoot))
				expect(inheritedReads.value, `${name} inherited invocation`).toBe(0)
				expect(inheritedError.code, `${name} inherited code`).toBe('structure')
				expect(inheritedError.message, `${name} inherited message`).toBe(
					field === 'category'
						? 'cloneShape: every node needs an own data discriminant'
						: 'cloneShape: inherited shape fields cannot be owned',
				)
				expect(inheritedError.context?.path, `${name} inherited path`).toEqual(path)

				const absentNode: ContractShape = structuredClone(source)
				Reflect.deleteProperty(absentNode, field)
				const absentRoot: ContractShape =
					category === 'optional'
						? { category: 'object', properties: { value: absentNode } }
						: absentNode
				const required =
					field === 'category' ||
					(category === 'literal' && field === 'values') ||
					(category === 'array' && field === 'items') ||
					(category === 'object' && field === 'properties') ||
					(category === 'interface' && field === 'members') ||
					(category === 'union' && field === 'variants') ||
					((category === 'optional' || category === 'nullable') && field === 'inner') ||
					(category === 'raw' && field === 'schema')
				const absentOutcome = attempt(() => cloneShape(absentRoot))
				const absentError = absentOutcome.success ? undefined : absentOutcome.error
				expect(absentOutcome.success, `${name} absence`).toBe(!required)
				expect(isContractError(absentError), `${name} absence`).toBe(required)
				expect(isContractError(absentError) ? absentError.code : undefined).toBe(
					required ? 'structure' : undefined,
				)
				expect(isContractError(absentError) ? absentError.context?.path : undefined).toEqual(
					required ? path : undefined,
				)

				const descriptorTarget: ContractShape = structuredClone(source)
				const descriptorTrap = new Proxy(descriptorTarget, {
					getOwnPropertyDescriptor(current, property) {
						if (property === field) throw new Error('descriptor trap')
						return Reflect.getOwnPropertyDescriptor(current, property)
					},
				})
				const descriptorRoot: ContractShape =
					category === 'optional'
						? { category: 'object', properties: { value: descriptorTrap } }
						: descriptorTrap
				const descriptorError = captureContractError(() => cloneShape(descriptorRoot))
				expect(descriptorError.code, `${name} descriptor trap`).toBe('clone')
				expect(descriptorError.message, `${name} descriptor trap`).toBe(
					'cloneShape: failed to create an owned shape snapshot',
				)

				const getTarget: ContractShape = structuredClone(source)
				const getTrap = new Proxy(getTarget, {
					get(current, property, receiver) {
						if (property === field) throw new Error('get trap')
						return Reflect.get(current, property, receiver)
					},
				})
				const getRoot: ContractShape =
					category === 'optional' ? { category: 'object', properties: { value: getTrap } } : getTrap
				const getError = captureContractError(() => cloneShape(getRoot))
				expect(getError.code, `${name} get trap`).toBe('clone')
				expect(getError.message, `${name} get trap`).toBe(
					'cloneShape: failed to create an owned shape snapshot',
				)

				const presenceErrors: ContractError[] = (field === 'category' ? [] : [field]).map(
					(presentField) => {
						const presenceTarget: ContractShape = structuredClone(source)
						Reflect.deleteProperty(presenceTarget, presentField)
						const presenceTrap = new Proxy(presenceTarget, {
							has(current, property) {
								if (property === presentField) throw new Error('presence trap')
								return Reflect.has(current, property)
							},
						})
						const presenceRoot: ContractShape =
							category === 'optional'
								? { category: 'object', properties: { value: presenceTrap } }
								: presenceTrap
						return captureContractError(() => cloneShape(presenceRoot))
					},
				)
				expect(presenceErrors.map((error) => error.code)).toEqual(
					field === 'category' ? [] : ['clone'],
				)
				expect(presenceErrors.map((error) => error.message)).toEqual(
					field === 'category' ? [] : ['cloneShape: failed to create an owned shape snapshot'],
				)
			}
		}

		expect([...members].sort()).toEqual(
			Object.entries(SHAPE_FIELDS)
				.flatMap(([category, fields]) =>
					['category', ...fields].map((field) => `${category}.${field}`),
				)
				.sort(),
		)
		expect([...alternates.keys()].sort()).toEqual([...members].sort())
		const incomplete = new Set(members)
		const omitted = incomplete.values().next().value
		if (omitted === undefined) throw new Error('Expected at least one member')
		incomplete.delete(omitted)
		expect([...incomplete].sort()).not.toEqual([...alternates.keys()].sort())
	})

	it('refuses explicit raw populations and flagged patterns at all twelve declaration doors', () => {
		const properties: Record<string, JSONSchema> = {}
		Reflect.set(properties, 'value', undefined)
		const anyOf: JSONSchema[] = []
		Reflect.set(anyOf, '0', undefined)
		const oneOf: JSONSchema[] = []
		Reflect.set(oneOf, '0', undefined)
		const entries: ReadonlyArray<{
			readonly name: string
			readonly shape: ContractShape
			readonly message: string
			readonly code: 'structure' | 'pattern'
			readonly context: Readonly<Record<string, unknown>>
		}> = [
			{
				name: 'raw properties undefined',
				shape: { category: 'raw', schema: { properties } },
				message: 'validateShape: every raw schema child must be a plain record',
				code: 'structure',
				context: { path: ['schema', 'properties', 'value'] },
			},
			{
				name: 'raw anyOf undefined',
				shape: { category: 'raw', schema: { anyOf } },
				message: 'validateShape: every raw schema child must be a plain record',
				code: 'structure',
				context: { path: ['schema', 'anyOf', '0'] },
			},
			{
				name: 'raw oneOf undefined',
				shape: { category: 'raw', schema: { oneOf } },
				message: 'validateShape: every raw schema child must be a plain record',
				code: 'structure',
				context: { path: ['schema', 'oneOf', '0'] },
			},
			{
				name: 'flagged string',
				shape: { category: 'string', pattern: /a/i },
				message:
					'validateShape: a string shape pattern must not use flags; use inline pattern constructs instead',
				code: 'pattern',
				context: { path: [], shape: 'string', received: '/a/i' },
			},
		]
		const randomReads = new ObservationCounter()

		for (const entry of entries) {
			const outcomes = [
				{ name: 'ownShape', outcome: attempt(() => ownShape(entry.shape)) },
				{ name: 'cloneShape', outcome: attempt(() => cloneShape(entry.shape)) },
				{
					name: 'ShapeValidator.validate',
					outcome: attempt(() => new ShapeValidator(entry.shape).validate()),
				},
				{
					name: 'validateShape',
					outcome: attempt(() => validateShape(entry.shape)),
				},
				{ name: 'compileSchema', outcome: attempt(() => compileSchema(entry.shape)) },
				{ name: 'compileGuard', outcome: attempt(() => compileGuard(entry.shape)) },
				{ name: 'compileParser', outcome: attempt(() => compileParser(entry.shape)) },
				{
					name: 'compileGenerator',
					outcome: attempt(() =>
						compileGenerator(entry.shape, () => {
							randomReads.increment()
							return 0
						}),
					),
				},
				{
					name: 'compileReporter',
					outcome: attempt(() => compileReporter(entry.shape, undefined)),
				},
				{
					name: 'compileAuditor',
					outcome: attempt(() => compileAuditor(entry.shape, undefined)),
				},
				{ name: 'createContract', outcome: attempt(() => createContract(entry.shape)) },
			]
			expect(outcomes.map((result) => result.name)).toEqual([
				'ownShape',
				'cloneShape',
				'ShapeValidator.validate',
				'validateShape',
				'compileSchema',
				'compileGuard',
				'compileParser',
				'compileGenerator',
				'compileReporter',
				'compileAuditor',
				'createContract',
			])
			for (const result of outcomes) {
				expect(result.outcome.success, `${entry.name} at ${result.name}`).toBe(false)
				if (result.outcome.success) {
					throw new Error(`Expected refusal for ${entry.name} at ${result.name}`)
				}
				expect(isContractError(result.outcome.error), `${entry.name} at ${result.name}`).toBe(true)
				if (!isContractError(result.outcome.error)) {
					throw new Error(`Expected ContractError for ${entry.name} at ${result.name}`)
				}
				expect(result.outcome.error.message, `${entry.name} at ${result.name}`).toBe(entry.message)
				expect(result.outcome.error.code, `${entry.name} at ${result.name}`).toBe(entry.code)
				expect(result.outcome.error.context, `${entry.name} at ${result.name}`).toEqual(
					entry.context,
				)
				expect(Object.hasOwn(result.outcome.error, 'cause')).toBe(false)
			}
		}
		expect(randomReads.value).toBe(0)

		for (const schema of [
			{},
			{ properties: {} },
			{ properties: { value: {} } },
			{ anyOf: [{}] },
			{ oneOf: [{}] },
		]) {
			const error = captureContractError(() =>
				compileGenerator({ category: 'raw', schema }, () => {
					randomReads.increment()
					return 0
				}),
			)
			expect(error.code).toBe('generate')
			expect(error.message).toContain('cannot be auto-generated')
		}
		expect(randomReads.value).toBe(0)

		const plain = { category: 'string', pattern: /a/ } satisfies ContractShape
		const inline = { category: 'string', pattern: /[aA]/ } satisfies ContractShape
		expect(compileSchema(plain).pattern).toBe('a')
		expect(compileGuard(plain)('A')).toBe(false)
		expect(compileParser(plain)('A')).toBeUndefined()
		expect(compileSchema(inline).pattern).toBe('[aA]')
		expect(compileGuard(inline)('A')).toBe(true)
		expect(compileParser(inline)('A')).toBe('A')
	})

	it('reports an unrecognized shape identically at the root and every structural slot', () => {
		const unknown: ContractShape = structuredClone(COMPLETE_SHAPES.string)
		Reflect.set(unknown, 'category', 'nope')
		const shapes = [
			unknown,
			{ category: 'array', items: unknown },
			{ category: 'object', properties: { value: unknown } },
			{ category: 'object', properties: {}, additionalProperties: unknown },
			{ category: 'union', variants: [unknown] },
			{ category: 'optional', inner: unknown },
			{ category: 'nullable', inner: unknown },
		] satisfies readonly ContractShape[]
		for (const shape of shapes) {
			const outcomes = [
				attempt(() => ownShape(shape)),
				attempt(() => cloneShape(shape)),
				attempt(() => validateShape(shape)),
				attempt(() => compileSchema(shape)),
				attempt(() => compileGuard(shape)),
				attempt(() => compileParser(shape)),
				attempt(() => compileGenerator(shape, () => 0)),
				attempt(() => compileReporter(shape, undefined)),
				attempt(() => compileAuditor(shape, undefined)),
				attempt(() => createContract(shape)),
			]
			expect(outcomes).toHaveLength(10)
			for (const outcome of outcomes) {
				expect(outcome.success).toBe(false)
				if (outcome.success) throw new Error('Expected refusal')
				expect(isContractError(outcome.error)).toBe(true)
				if (!isContractError(outcome.error)) throw new Error('Expected ContractError')
				expect(outcome.error.code).toBe('structure')
				expect(outcome.error.message).toBe('validateShape: every node must be a recognized shape')
			}
		}
	})

	it('rejects the six measured laundering inputs while accepting their controls', () => {
		const literalString = structuredClone(COMPLETE_SHAPES.literal)
		Reflect.set(literalString, 'values', 'abc')
		const literalObject = structuredClone(COMPLETE_SHAPES.literal)
		Reflect.set(literalObject, 'values', new String('ab'))
		const literalTyped = structuredClone(COMPLETE_SHAPES.literal)
		Reflect.set(literalTyped, 'values', new Uint8Array([1, 2]))
		const rawProperties = structuredClone(COMPLETE_SHAPES.raw)
		Reflect.set(rawProperties.schema, 'properties', new Date())
		const rawItems = structuredClone(COMPLETE_SHAPES.raw)
		Reflect.set(rawItems.schema, 'items', new Date())
		const rawAdditional = structuredClone(COMPLETE_SHAPES.raw)
		Reflect.set(rawAdditional.schema, 'additionalProperties', new Map())
		const cases: ReadonlyArray<{
			readonly malformed: ContractShape
			readonly control: ContractShape
		}> = [
			{
				malformed: literalString,
				control: { category: 'literal', values: ['a', 'b', 'c'] },
			},
			{
				malformed: literalObject,
				control: { category: 'literal', values: ['a', 'b'] },
			},
			{
				malformed: literalTyped,
				control: { category: 'literal', values: [1, 2] },
			},
			{
				malformed: rawProperties,
				control: {
					category: 'union',
					variants: [{ category: 'raw', schema: { properties: {} } }, { category: 'string' }],
				},
			},
			{
				malformed: rawItems,
				control: {
					category: 'union',
					variants: [{ category: 'raw', schema: { items: {} } }, { category: 'string' }],
				},
			},
			{
				malformed: rawAdditional,
				control: {
					category: 'union',
					variants: [
						{ category: 'raw', schema: { additionalProperties: {} } },
						{ category: 'string' },
					],
				},
			},
		]
		for (const entry of cases) {
			const malformed = [
				attempt(() => ownShape(entry.malformed)),
				attempt(() => cloneShape(entry.malformed)),
				attempt(() => validateShape(entry.malformed)),
				attempt(() => compileSchema(entry.malformed)),
				attempt(() => compileGuard(entry.malformed)),
				attempt(() => compileParser(entry.malformed)),
				attempt(() => compileGenerator(entry.malformed, () => 0)),
				attempt(() => compileReporter(entry.malformed, undefined)),
				attempt(() => compileAuditor(entry.malformed, undefined)),
				attempt(() => createContract(entry.malformed)),
			]
			const controls = [
				attempt(() => ownShape(entry.control)),
				attempt(() => cloneShape(entry.control)),
				attempt(() => validateShape(entry.control)),
				attempt(() => compileSchema(entry.control)),
				attempt(() => compileGuard(entry.control)),
				attempt(() => compileParser(entry.control)),
				attempt(() => compileGenerator(entry.control, () => 0)),
				attempt(() => compileReporter(entry.control, undefined)),
				attempt(() => compileAuditor(entry.control, undefined)),
				attempt(() => createContract(entry.control)),
			]
			expect(malformed.every((outcome) => !outcome.success)).toBe(true)
			expect(controls.every((outcome) => outcome.success)).toBe(true)
		}
	})

	it('rejects integer-empty ranges and misplaced optionals at all eleven shape entries', () => {
		const malformed: ReadonlyArray<{
			readonly shape: ContractShape
			readonly code: 'range' | 'placement'
		}> = [
			{
				shape: JSON.parse('{"category":"number","integer":true,"min":1.2,"max":1.8}'),
				code: 'range',
			},
			{
				shape: JSON.parse('{"category":"optional","inner":{"category":"string"}}'),
				code: 'placement',
			},
		]

		for (const entry of malformed) {
			const outcomes = [
				{ name: 'ownShape', outcome: attempt(() => ownShape(entry.shape)) },
				{ name: 'cloneShape', outcome: attempt(() => cloneShape(entry.shape)) },
				{
					name: 'validateShape',
					outcome: attempt(() => validateShape(entry.shape)),
				},
				{ name: 'compileSchema', outcome: attempt(() => compileSchema(entry.shape)) },
				{ name: 'compileGuard', outcome: attempt(() => compileGuard(entry.shape)) },
				{ name: 'compileParser', outcome: attempt(() => compileParser(entry.shape)) },
				{
					name: 'compileGenerator',
					outcome: attempt(() => compileGenerator(entry.shape, () => 0)),
				},
				{
					name: 'compileReporter',
					outcome: attempt(() => compileReporter(entry.shape, undefined)),
				},
				{
					name: 'compileAuditor',
					outcome: attempt(() => compileAuditor(entry.shape, undefined)),
				},
				{ name: 'createContract', outcome: attempt(() => createContract(entry.shape)) },
			]

			expect(outcomes.map((result) => result.name)).toEqual([
				'ownShape',
				'cloneShape',
				'validateShape',
				'compileSchema',
				'compileGuard',
				'compileParser',
				'compileGenerator',
				'compileReporter',
				'compileAuditor',
				'createContract',
			])
			for (const result of outcomes) {
				expect(result.outcome.success, `${result.name} accepted ${entry.code}`).toBe(false)
				if (result.outcome.success) {
					throw new Error(`${result.name} accepted ${entry.code}`)
				}
				expect(isContractError(result.outcome.error)).toBe(true)
				if (!isContractError(result.outcome.error)) throw new Error('Expected ContractError')
				expect(result.outcome.error.code).toBe(entry.code)
			}
		}

		const controls: readonly ContractShape[] = [
			integerShape({ min: 1.2, max: 2 }),
			objectShape({ value: optionalShape(stringShape()) }),
		]
		for (const control of controls) {
			const outcomes = [
				attempt(() => ownShape(control)),
				attempt(() => cloneShape(control)),
				attempt(() => validateShape(control)),
				attempt(() => compileSchema(control)),
				attempt(() => compileGuard(control)),
				attempt(() => compileParser(control)),
				attempt(() => compileGenerator(control, () => 0)),
				attempt(() => compileReporter(control, undefined)),
				attempt(() => compileAuditor(control, undefined)),
				attempt(() => createContract(control)),
			]
			expect(outcomes).toHaveLength(10)
			expect(outcomes.every((outcome) => outcome.success)).toBe(true)
		}
	})

	it('rejects malformed raw-schema keywords recursively before emission', () => {
		const malformedSchemas: readonly JSONSchema[] = JSON.parse(`[
			{"enum":[]},
			{"pattern":"["},
			{"type":"bogus"},
			{"description":5},
			{"minLength":-1},
			{"maxLength":1.5},
			{"format":5},
			{"minimum":null},
			{"maximum":"x"},
			{"minItems":-1},
			{"maxItems":1.5},
			{"items":[]},
			{"properties":[]},
			{"required":"x"},
			{"required":["x","x"]},
			{"additionalProperties":1},
			{"anyOf":[]},
			{"oneOf":[]}
		]`)

		for (const schema of malformedSchemas) {
			const shape: RawShape = { category: 'raw', schema }
			const compilation = captureContractError(() => compileSchema(shape))
			const construction = captureContractError(() => rawShape(schema))
			expect(compilation.code).toBe('structure')
			expect(construction.code).toBe('structure')
		}

		const nested: JSONSchema = JSON.parse(
			'{"type":"object","properties":{"value":{"items":{"type":"bogus"}}}}',
		)
		expect(
			captureContractError(() => compileSchema({ category: 'raw', schema: nested })).code,
		).toBe('structure')
		const unsupported: JSONSchema = JSON.parse('{"const":"x"}')
		expect(
			captureContractError(() => compileSchema({ category: 'raw', schema: unsupported })).code,
		).toBe('structure')

		const control: JSONSchema = {
			type: 'object',
			description: 'supported vocabulary',
			properties: {
				value: {
					type: 'array',
					minItems: 0,
					maxItems: 2,
					items: {
						type: 'string',
						minLength: 1,
						maxLength: 3,
						pattern: '^x+$',
						format: 'custom',
					},
				},
			},
			required: ['value'],
			additionalProperties: {
				anyOf: [{ enum: ['x', 1, true] }, { oneOf: [{ type: 'null' }] }],
			},
		}
		expect(() => compileSchema(rawShape(control))).not.toThrow()
	})

	it('rejects every malformed string and array length bound before contract compilation', () => {
		const shapes: readonly ContractShape[] = [
			{ category: 'string', min: Number.NaN },
			{ category: 'string', max: Number.POSITIVE_INFINITY },
			{ category: 'string', min: -1 },
			{ category: 'string', max: 1.5 },
			{ category: 'array', items: stringShape(), min: Number.NaN },
			{
				category: 'array',
				items: stringShape(),
				max: Number.POSITIVE_INFINITY,
			},
			{ category: 'array', items: stringShape(), min: -1 },
			{ category: 'array', items: stringShape(), max: 1.5 },
		]

		for (const shape of shapes) {
			const error = captureContractError(() => createContract(shape))
			expect(error.code).toBe('bound')
			expect(error.context?.limit).toBe('non-negative safe integer')
		}
	})

	it('throws coded ContractError categories for every malformed-shape policy', () => {
		const malformedInteger: ContractShape = JSON.parse(
			'{"category":"number","integer":true,"min":2.5,"max":2.6}',
		)
		const cases: ReadonlyArray<{
			readonly shape: ContractShape
			readonly code: 'range' | 'empty' | 'placement' | 'literal'
		}> = [
			{ shape: { category: 'string', min: 5, max: 1 }, code: 'range' },
			{ shape: malformedInteger, code: 'range' },
			{ shape: JSON.parse('{"category":"literal","values":[]}'), code: 'empty' },
			{ shape: JSON.parse('{"category":"union","variants":[]}'), code: 'empty' },
			{ shape: optionalShape(stringShape()), code: 'placement' },
			{ shape: { category: 'literal', values: [Number.NaN] }, code: 'literal' },
		]

		for (const entry of cases) {
			expect(() => validateShape(entry.shape)).toThrow(ContractError)
			const error = captureContractError(() => validateShape(entry.shape))
			expect(isContractError(error)).toBe(true)
			expect(error.code).toBe(entry.code)
		}
	})

	it('raises a cycle ContractError with the item path for a self-referential array shape', () => {
		const raw = JSON.parse('{"category":"array","items":{"category":"string"}}')
		raw.items = raw
		const shape: ContractShape = raw

		expect(() => validateShape(shape)).toThrow(ContractError)
		const error = captureContractError(() => validateShape(shape))
		expect(error).toBeInstanceOf(ContractError)
		expect(error.code).toBe('cycle')
		expect(error.message).toBe('validateShape: a shape graph may not contain a cycle')
		expect(error.context?.path).toEqual(['items'])
	})

	it('raises a cycle ContractError with the property path for a self-referential object shape', () => {
		const raw = JSON.parse('{"category":"object","properties":{}}')
		raw.properties.self = raw
		const shape: ContractShape = raw

		expect(() => validateShape(shape)).toThrow(ContractError)
		const error = captureContractError(() => validateShape(shape))
		expect(error).toBeInstanceOf(ContractError)
		expect(error.code).toBe('cycle')
		expect(error.context?.path).toEqual(['properties', 'self'])
	})

	it('raises a cycle ContractError with the variant path for a self-referential union shape', () => {
		const raw = JSON.parse('{"category":"union","variants":[]}')
		raw.variants.push(raw)
		const shape: ContractShape = raw

		expect(() => validateShape(shape)).toThrow(ContractError)
		const error = captureContractError(() => validateShape(shape))
		expect(error).toBeInstanceOf(ContractError)
		expect(error.code).toBe('cycle')
		expect(error.context?.path).toEqual(['variants', '0'])
	})

	it('allows a shared child reached through separate non-cyclic paths', () => {
		const child = objectShape({ value: stringShape() })
		expect(() => validateShape(objectShape({ first: child, second: child }))).not.toThrow()
	})

	it('throws on an optional shape used as an array item', () => {
		expect(() => validateShape(arrayShape(optionalShape(stringShape())))).toThrow(
			'validateShape: an optional shape may only appear as a direct object-property or interface-member value',
		)
	})

	it('throws on an optional shape used as a union variant', () => {
		expect(() => validateShape(unionShape(optionalShape(stringShape()), integerShape()))).toThrow(
			'validateShape: an optional shape may only appear as a direct object-property or interface-member value',
		)
	})

	it('throws on an optional shape used as a nullable inner', () => {
		expect(() => validateShape(nullableShape(optionalShape(stringShape())))).toThrow(
			'validateShape: an optional shape may only appear as a direct object-property or interface-member value',
		)
	})

	it('throws on an optional shape used as another optional inner', () => {
		expect(() => validateShape(optionalShape(optionalShape(stringShape())))).toThrow(
			'validateShape: an optional shape may only appear as a direct object-property or interface-member value',
		)
	})

	it('throws on an optional shape used as additionalProperties', () => {
		expect(() =>
			validateShape(objectShape({}, { additionalProperties: optionalShape(stringShape()) })),
		).toThrow(
			'validateShape: an optional shape may only appear as a direct object-property or interface-member value',
		)
	})

	it('throws on a top-level optional shape', () => {
		expect(() => validateShape(optionalShape(stringShape()))).toThrow(
			'validateShape: an optional shape may only appear as a direct object-property or interface-member value',
		)
	})

	it('throws on an empty union', () => {
		expect(() => validateShape(unionShape())).toThrow(
			'validateShape: a union shape needs at least one variant',
		)
	})

	it('throws on an empty literal', () => {
		expect(() => validateShape(literalShape([]))).toThrow(
			'validateShape: a literal shape needs at least one value',
		)
	})

	it('refuses an impossible literal length before indexed work', () => {
		const reads = new ObservationCounter()
		const values = new Proxy(['value'], {
			get(target, key, receiver) {
				if (key === 'length') return 2 ** 32
				return Reflect.get(target, key, receiver)
			},
			getOwnPropertyDescriptor(target, key) {
				if (key === '0') {
					reads.increment()
					throw new Error('index descriptor must not be read')
				}
				return Reflect.getOwnPropertyDescriptor(target, key)
			},
		})
		const shape: ContractShape = { category: 'literal', values }

		const error = captureContractError(() => validateShape(shape))

		expect(error.code).toBe('structure')
		expect(error.message).toContain('validateShape: values must be a finite literal array')
		expect(reads.value).toBe(0)
	})

	it('refuses an impossible union length before indexed work', () => {
		const reads = new ObservationCounter()
		const variants = new Proxy([stringShape()], {
			get(target, key, receiver) {
				if (key === 'length') return 2 ** 32
				return Reflect.get(target, key, receiver)
			},
			getOwnPropertyDescriptor(target, key) {
				if (key === '0') {
					reads.increment()
					throw new Error('index descriptor must not be read')
				}
				return Reflect.getOwnPropertyDescriptor(target, key)
			},
		})
		const shape: ContractShape = { category: 'union', variants }

		const error = captureContractError(() => validateShape(shape))

		expect(error.code).toBe('structure')
		expect(error.message).toContain('validateShape: variants must be a finite array')
		expect(reads.value).toBe(0)
	})

	it('refuses sparse literal and union populations at the shared declaration gate', () => {
		const values: LiteralValue[] = []
		values.length = 2
		values[0] = 'present'
		const literalError = captureContractError(() => validateShape({ category: 'literal', values }))
		expect(literalError.code).toBe('structure')
		expect(literalError.message).toBe('validateShape: values must be a dense data array')

		const variants: ContractShape[] = []
		variants.length = 2
		variants[0] = stringShape()
		const unionError = captureContractError(() => validateShape({ category: 'union', variants }))
		expect(unionError.code).toBe('structure')
		expect(unionError.message).toBe('validateShape: variants must be a dense data array')
		expect(unionError.context?.path).toEqual(['variants'])
	})

	it('throws on a literal shape containing a non-finite number value', () => {
		expect(() => validateShape(literalShape([Number.NaN]))).toThrow(
			'validateShape: a literal shape may not contain non-finite number values',
		)
		expect(() => validateShape(literalShape([Number.POSITIVE_INFINITY]))).toThrow(
			'validateShape: a literal shape may not contain non-finite number values',
		)
		expect(() => validateShape(literalShape([Number.NEGATIVE_INFINITY]))).toThrow(
			'validateShape: a literal shape may not contain non-finite number values',
		)
		// A finite number literal alongside other values still passes.
		expect(() => validateShape(literalShape([1, 'a', 2.5]))).not.toThrow()
	})

	it('throws on a string shape with min greater than max', () => {
		expect(() => validateShape({ category: 'string', min: 5, max: 1 })).toThrow(
			'validateShape: a string shape has min greater than max',
		)
	})

	it('throws on a number shape with min greater than max', () => {
		expect(() => validateShape(numberShape({ min: 5, max: 1 }))).toThrow(
			'validateShape: a number shape has min greater than max',
		)
	})

	it('rejects non-finite hand-authored number and integer bounds with bound errors', () => {
		const shapes: readonly ContractShape[] = [
			{ category: 'number', min: Number.NaN },
			{ category: 'number', integer: true, max: Number.POSITIVE_INFINITY },
		]

		for (const shape of shapes) {
			const error = captureContractError(() => validateShape(shape))
			expect(error.code).toBe('bound')
			expect(error.context?.limit).toBe('finite number')
		}
	})

	it('accepts the compilation depth boundary and rejects the next level without RangeError', () => {
		expect(() => createContract(buildDeepShape(COMPILE_DEPTH_LIMIT))).not.toThrow()

		const error = captureContractError(() =>
			createContract(buildDeepShape(COMPILE_DEPTH_LIMIT + 1)),
		)
		expect(error.code).toBe('depth')
		expect(error).not.toBeInstanceOf(RangeError)
		expect(error.context?.limit).toBe(COMPILE_DEPTH_LIMIT)
	})

	it('publishes the established compilation depth limit', () => {
		expect(COMPILE_DEPTH_LIMIT).toBe(512)
	})

	it('reports depth from the structural gate before validateShape reaches its duplicate branch', () => {
		const error = captureContractError(() => validateShape(buildDeepShape(COMPILE_DEPTH_LIMIT + 1)))

		expect(error.code).toBe('depth')
		expect(error.message).toBe('validateShape: a shape exceeds the compilation depth limit')
	})

	it('rejects excessive depth at every standalone compiler entry before recursion', () => {
		const shape = Array.from({ length: 5_000 }).reduce<ContractShape>(
			(items) => ({ category: 'array', items }),
			stringShape(),
		)
		const schemaError = captureContractError(() => compileSchema(shape))
		const guardError = captureContractError(() => compileGuard(shape))
		const parserError = captureContractError(() => compileParser(shape))
		const generatorError = captureContractError(() => compileGenerator(shape, () => 0))
		const reporterError = captureContractError(() => compileReporter(shape, undefined))

		for (const error of [schemaError, guardError, parserError, generatorError, reporterError]) {
			expect(error.code).toBe('depth')
			expect(error).not.toBeInstanceOf(RangeError)
			expect(error.context?.limit).toBe(COMPILE_DEPTH_LIMIT)
		}
	})

	it('publishes the established compilation node limit', () => {
		expect(COMPILE_NODE_LIMIT).toBe(16_384)
	})

	it('refuses a declaration whose compiled expansion exceeds the node limit, at every compiler entry', () => {
		// The bound is on the EMITTED tree, not on the authored graph: fourteen
		// shared-child object nodes over one leaf are fifteen authored nodes and
		// 2 ** 15 - 1 emitted ones. The level below it is the control that makes
		// this instrument discriminating rather than uniformly refusing — it
		// expands to 2 ** 14 - 1, one under the cap, and must COMPILE.
		const accepted = buildSharedDagShape(13)
		const measured = new ShapeValidator(accepted)
		measured.validate()
		expect(measured.expansion).toBe(16_383)
		expect(() => createContract(accepted)).not.toThrow()

		const refused = buildSharedDagShape(14)
		const doors = Object.freeze([
			() => compileSchema(refused),
			() => compileGuard(refused),
			() => compileParser(refused),
			() => compileGenerator(refused, () => 0),
			() => compileReporter(refused, undefined),
			() => compileAuditor(refused, undefined),
			() => validateShape(refused),
			() => validateShape(refused),
			() => createContract(refused),
		])
		for (const door of doors) {
			const error = captureContractError(door)
			expect(error.code).toBe('expansion')
			expect(error.message).toBe('validateShape: a shape expands past the compilation node limit')
			expect(error.context?.limit).toBe(COMPILE_NODE_LIMIT)
			expect(error.context?.received).toBe('32767')
			expect(error.context?.path).toEqual([])
		}
	})

	it('leaves ownership unbounded by the node limit, so a wide DAG still clones', () => {
		// The stated asymmetry: ownership preserves shared-child identity, so it
		// costs authored nodes and keeps answering far above the emitted-node cap
		// that stops compilation. Thirty levels expand to 2 ** 31 - 1 emitted
		// nodes; the clone is thirty-one nodes and returns immediately.
		const wide = buildSharedDagShape(30)
		const started = performance.now()
		const owned = ownShape(wide)

		expect(performance.now() - started).toBeLessThan(1_000)
		expect(owned.category).toBe('object')
		expect(Object.isFrozen(owned)).toBe(true)
		expect(captureContractError(() => compileSchema(owned)).code).toBe('expansion')
	})

	it('throws on an array shape with min greater than max', () => {
		expect(() => validateShape(arrayShape(stringShape(), { min: 5, max: 1 }))).toThrow(
			'validateShape: an array shape has min greater than max',
		)
	})

	it('throws on an integer shape with an empty integer range', () => {
		expect(() => validateShape(integerShape({ min: 2.5, max: 2.6 }))).toThrow(
			'validateShape: an integer number shape has an empty integer range',
		)
	})

	it('never throws on legal placements', () => {
		// optional as a direct object property
		expect(() => validateShape(objectShape({ bio: optionalShape(stringShape()) }))).not.toThrow()
		// bounds where min === max
		expect(() => validateShape(stringShape({ min: 3, max: 3 }))).not.toThrow()
		expect(() => validateShape(numberShape({ min: 3, max: 3 }))).not.toThrow()
		expect(() => validateShape(arrayShape(stringShape(), { min: 2, max: 2 }))).not.toThrow()
		expect(() => validateShape(integerShape({ min: 2, max: 3 }))).not.toThrow()
		// null / json / raw / boolean leaves
		expect(() => validateShape(nullShape())).not.toThrow()
		expect(() => validateShape(jsonShape())).not.toThrow()
		expect(() => validateShape(rawShape({}))).not.toThrow()
		expect(() => validateShape(booleanShape())).not.toThrow()
		// nested legal composites
		expect(() =>
			validateShape(
				objectShape({
					tags: arrayShape(
						objectShape({
							id: stringShape(),
							note: optionalShape(stringShape()),
						}),
					),
					kind: unionShape(nullShape(), jsonShape(), rawShape({})),
					meta: nullableShape(objectShape({ value: optionalShape(integerShape()) })),
					extra: optionalShape(recordShape(jsonShape())),
				}),
			),
		).not.toThrow()
	})
})

describe('malformed shape children', () => {
	it('contains a revoked Proxy root at every compiler and contract entry point', () => {
		const source: { readonly shape: ContractShape } = JSON.parse('{}')
		Object.defineProperty(source, 'shape', { value: createRevokedProxy() })
		const shape = source.shape
		const errors = Object.freeze([
			() => compileSchema(shape),
			() => compileGuard(shape),
			() => compileParser(shape),
			() => compileGenerator(shape, () => 0),
			() => compileReporter(shape, undefined),
			() => compileAuditor(shape, undefined),
			() => createContract(shape),
		]).map((operation) => captureContractError(operation).code)

		// Seven doors, one code. `createContract` used to answer `structure` here
		// because a discarded pre-ownership walk met the revoked proxy first; it now
		// meets it where the other six do, so an unreadable root is an ownership
		// refusal at every entry rather than at six of seven.
		expect(errors).toEqual(['clone', 'clone', 'clone', 'clone', 'clone', 'clone', 'clone'])
	})

	it('contains hostile roots across ownership, validation, compilation, and contracts', () => {
		const revokedSource: { readonly shape: ContractShape } = JSON.parse('{}')
		Object.defineProperty(revokedSource, 'shape', {
			value: createRevokedProxy(),
		})

		const throwing: ContractShape = JSON.parse('{"category":"string"}')
		Object.defineProperty(throwing, 'category', {
			enumerable: true,
			get() {
				throw 'caller getter'
			},
		})

		const revokedCodes = Object.freeze([
			() => ownShape(revokedSource.shape),
			() => cloneShape(revokedSource.shape),
			() => validateShape(revokedSource.shape),
			() => validateShape(revokedSource.shape),
		]).map((operation) => captureContractError(operation).code)

		expect(revokedCodes).toEqual(['clone', 'clone', 'structure', 'structure'])

		const throwingCodes = Object.freeze([
			() => ownShape(throwing),
			() => cloneShape(throwing),
			() => validateShape(throwing),
			() => validateShape(throwing),
			() => compileSchema(throwing),
			() => compileGuard(throwing),
			() => compileParser(throwing),
			() => compileGenerator(throwing, () => 0),
			() => compileReporter(throwing, undefined),
			() => compileAuditor(throwing, undefined),
			() => createContract(throwing),
		]).map((operation) => captureContractError(operation).code)

		expect(throwingCodes).toEqual([
			'structure',
			'structure',
			'structure',
			'structure',
			'structure',
			'structure',
			'structure',
			'structure',
			'structure',
			'structure',
			'structure',
		])

		const primitive: ContractShape = JSON.parse('{"category":"string"}')
		Object.defineProperty(primitive, Symbol.toPrimitive, {
			value() {
				throw new Error('primitive trap')
			},
		})
		expect(() => String(primitive)).toThrow('primitive trap')
		const outcomes = [
			attempt(() => ownShape(primitive)),
			attempt(() => cloneShape(primitive)),
			attempt(() => validateShape(primitive)),
			attempt(() => compileSchema(primitive)),
			attempt(() => compileGuard(primitive)),
			attempt(() => compileParser(primitive)),
			attempt(() => compileGenerator(primitive, () => 0)),
			attempt(() => compileReporter(primitive, '')),
			attempt(() => compileAuditor(primitive, '')),
			attempt(() => createContract(primitive)),
		]

		expect(outcomes.every((outcome) => outcome.success)).toBe(true)
	})

	it('rejects non-primitive scalar fields before any standalone compiler uses them', () => {
		const trap = Object.freeze({
			[Symbol.toPrimitive]() {
				throw new Error('symbol trap')
			},
		})
		const fields: ReadonlyArray<{
			readonly shape: ContractShape
			readonly field: string
			readonly path: readonly string[]
		}> = [
			{
				shape: JSON.parse('{"category":"string"}'),
				field: 'min',
				path: ['min'],
			},
			{
				shape: JSON.parse('{"category":"string"}'),
				field: 'max',
				path: ['max'],
			},
			{
				shape: JSON.parse('{"category":"string"}'),
				field: 'pattern',
				path: ['pattern'],
			},
			{
				shape: JSON.parse('{"category":"number"}'),
				field: 'min',
				path: ['min'],
			},
			{
				shape: JSON.parse('{"category":"number"}'),
				field: 'max',
				path: ['max'],
			},
			{
				shape: JSON.parse('{"category":"number"}'),
				field: 'integer',
				path: ['integer'],
			},
			{
				shape: JSON.parse('{"category":"array","items":{"category":"string"}}'),
				field: 'min',
				path: ['min'],
			},
			{
				shape: JSON.parse('{"category":"array","items":{"category":"string"}}'),
				field: 'max',
				path: ['max'],
			},
			{
				shape: JSON.parse('{"category":"union","variants":[{"category":"string"}]}'),
				field: 'mode',
				path: ['mode'],
			},
			{
				shape: JSON.parse('{"category":"string"}'),
				field: 'description',
				path: ['description'],
			},
			{
				shape: JSON.parse('{"category":"number"}'),
				field: 'description',
				path: ['description'],
			},
			{
				shape: JSON.parse('{"category":"boolean"}'),
				field: 'description',
				path: ['description'],
			},
			{
				shape: JSON.parse('{"category":"null"}'),
				field: 'description',
				path: ['description'],
			},
			{
				shape: JSON.parse('{"category":"literal","values":["ok"]}'),
				field: 'description',
				path: ['description'],
			},
			{
				shape: JSON.parse('{"category":"array","items":{"category":"string"}}'),
				field: 'description',
				path: ['description'],
			},
			{
				shape: JSON.parse('{"category":"object","properties":{}}'),
				field: 'description',
				path: ['description'],
			},
			{
				shape: JSON.parse('{"category":"union","variants":[{"category":"string"}]}'),
				field: 'description',
				path: ['description'],
			},
			{
				shape: JSON.parse('{"category":"json"}'),
				field: 'description',
				path: ['description'],
			},
		]

		for (const entry of fields) {
			Object.defineProperty(entry.shape, entry.field, {
				value: trap,
				enumerable: true,
			})
			Object.freeze(entry.shape)
			const errors = Object.freeze([
				captureContractError(() => validateShape(entry.shape)),
				captureContractError(() => compileSchema(entry.shape)),
				captureContractError(() => compileGuard(entry.shape)),
				captureContractError(() => compileParser(entry.shape)),
				captureContractError(() => compileGenerator(entry.shape, () => 0)),
				captureContractError(() => compileReporter(entry.shape, '')),
				captureContractError(() => compileAuditor(entry.shape, '')),
				captureContractError(() => createContract(entry.shape)),
			])
			for (const error of errors) {
				expect(error.code).toBe('structure')
				expect(error.context?.path).toEqual(entry.path)
			}
		}

		const literal: ContractShape = JSON.parse('{"category":"literal","values":[null]}')
		if (literal.category !== 'literal') throw new Error('test setup: expected a literal shape')
		Object.defineProperty(literal.values, '0', {
			value: trap,
			enumerable: true,
		})
		Object.freeze(literal.values)
		Object.freeze(literal)
		for (const error of [
			captureContractError(() => validateShape(literal)),
			captureContractError(() => compileSchema(literal)),
			captureContractError(() => compileGuard(literal)),
			captureContractError(() => compileParser(literal)),
			captureContractError(() => compileGenerator(literal, () => 0)),
			captureContractError(() => compileReporter(literal, '')),
			captureContractError(() => compileAuditor(literal, '')),
			captureContractError(() => createContract(literal)),
		]) {
			expect(error.code).toBe('structure')
			expect(error.context?.path).toEqual(['values', '0'])
		}
	})

	it('distinguishes corrupt nodes, structural children, property maps, and variant arrays', () => {
		const missing: { readonly child: ContractShape } = JSON.parse('{}')
		const cases: ReadonlyArray<{
			readonly shape: ContractShape
			readonly message: string
		}> = [
			{
				shape: JSON.parse('{}'),
				message: 'validateShape: every node must be a recognized shape',
			},
			{
				shape: { category: 'array', items: missing.child },
				message: 'validateShape: every structural child must be a shape',
			},
			{
				shape: JSON.parse('{"category":"object"}'),
				message: 'validateShape: properties must be a plain property map',
			},
			{
				shape: JSON.parse('{"category":"union"}'),
				message: 'validateShape: variants must be a finite array',
			},
		]

		for (const entry of cases) {
			const error = captureContractError(() => validateShape(entry.shape))
			expect(error.code).toBe('structure')
			expect(error.message).toBe(entry.message)
		}
	})

	it('contains hostile structural reflection and rejects inherited discriminants', () => {
		const revocable = Proxy.revocable({}, {})
		revocable.revoke()
		const revokedSource: { readonly child: ContractShape } = JSON.parse('{}')
		Object.defineProperty(revokedSource, 'child', {
			value: revocable.proxy,
		})

		const throwing: ContractShape = JSON.parse('{"category":"string"}')
		Object.defineProperty(throwing, 'category', {
			get() {
				throw new Error('boom from getter')
			},
		})

		const inheritedSource: { readonly child: ContractShape } = JSON.parse('{}')
		Object.setPrototypeOf(inheritedSource, {
			child: Object.freeze(Object.create({ category: 'string' })),
		})
		const revokedArray: ContractShape = { category: 'array', items: revokedSource.child }
		const throwingArray: ContractShape = { category: 'array', items: throwing }
		const cases: readonly ContractShape[] = [
			Object.freeze(revokedArray),
			Object.freeze(throwingArray),
			inheritedSource.child,
		]

		for (const shape of cases) {
			const errors = Object.freeze([
				captureContractError(() => validateShape(shape)),
				captureContractError(() => compileSchema(shape)),
				captureContractError(() => compileGuard(shape)),
				captureContractError(() => compileParser(shape)),
				captureContractError(() => compileGenerator(shape, () => 0)),
				captureContractError(() => compileReporter(shape, undefined)),
				captureContractError(() => compileAuditor(shape, undefined)),
			])
			for (const error of errors) {
				expect(error.code).toBe('structure')
				expect(error).not.toBeInstanceOf(TypeError)
			}
		}
	})

	it('contains hostile fields and revoked proxies in every structural slot at depth', () => {
		const reads = new ObservationCounter()
		const secondRead: ContractShape = JSON.parse('{"category":"string"}')
		Object.defineProperty(secondRead, 'description', {
			enumerable: true,
			get() {
				reads.increment()
				if (reads.value % 2 === 0) throw new Error('second read')
				return 'stable once'
			},
		})
		Object.freeze(secondRead)

		// A genuine pattern with a throwing OWN `source` accessor is NOT in the
		// refusal corpus any more: source and flags are read through the accessor
		// captured from `RegExp.prototype`, which answers from the internal slots, so
		// the own decoy is never consulted and the honest schema is available.
		const pattern = /safe/
		Object.defineProperty(pattern, 'source', {
			get() {
				throw new Error('pattern source')
			},
		})
		Object.freeze(pattern)
		const hostilePattern: ContractShape = Object.freeze({
			category: 'string',
			pattern,
		})
		expect(compileSchema(hostilePattern)).toEqual({ type: 'string', pattern: 'safe' })
		expect(compileGuard(hostilePattern)('safe')).toBe(true)
		expect(compileGuard(hostilePattern)('other')).toBe(false)

		const hostileProperties = new Proxy<Record<string, ContractShape>>(
			{},
			{
				ownKeys() {
					throw new Error('property keys')
				},
			},
		)
		const propertiesShape: ContractShape = Object.freeze({
			category: 'object',
			properties: hostileProperties,
		})

		const pollutedSource: { readonly child: ContractShape } = JSON.parse('{}')
		Object.defineProperty(pollutedSource, 'child', {
			value: Object.freeze(Object.create({ category: 'string' })),
		})

		const items = Proxy.revocable<ContractShape>(JSON.parse('{"category":"string"}'), {})
		const properties = Proxy.revocable<Record<string, ContractShape>>({}, {})
		const additional = Proxy.revocable<ContractShape>(JSON.parse('{"category":"string"}'), {})
		const variants = Proxy.revocable<ContractShape[]>([stringShape()], {})
		const values = Proxy.revocable<LiteralValue[]>(['ok'], {})
		const optional = Proxy.revocable<ContractShape>(JSON.parse('{"category":"string"}'), {})
		const nullable = Proxy.revocable<ContractShape>(JSON.parse('{"category":"string"}'), {})
		const schema = Proxy.revocable<JSONSchema>({}, {})
		items.revoke()
		properties.revoke()
		additional.revoke()
		variants.revoke()
		values.revoke()
		optional.revoke()
		nullable.revoke()
		schema.revoke()

		const revokedShapes: ContractShape[] = [
			Object.freeze({ category: 'array', items: items.proxy }),
			Object.freeze({ category: 'object', properties: properties.proxy }),
			Object.freeze({
				category: 'object',
				properties: Object.freeze({}),
				additionalProperties: additional.proxy,
			}),
			Object.freeze({ category: 'union', variants: variants.proxy }),
			Object.freeze({ category: 'literal', values: values.proxy }),
			Object.freeze({ category: 'optional', inner: optional.proxy }),
			Object.freeze({ category: 'nullable', inner: nullable.proxy }),
			Object.freeze({ category: 'raw', schema: schema.proxy }),
		]
		const nested: ContractShape = {
			category: 'object',
			properties: {
				outer: {
					category: 'array',
					items: {
						category: 'object',
						properties: { inner: revokedShapes[0] ?? stringShape() },
					},
				},
			},
		}
		Object.freeze(nested)
		const polluted: ContractShape = { category: 'array', items: pollutedSource.child }
		const cases = [secondRead, propertiesShape, Object.freeze(polluted), nested, ...revokedShapes]

		for (const shape of cases) {
			for (const error of [
				captureContractError(() => validateShape(shape)),
				captureContractError(() => compileSchema(shape)),
				captureContractError(() => compileGuard(shape)),
				captureContractError(() => compileParser(shape)),
				captureContractError(() => compileGenerator(shape, () => 0)),
				captureContractError(() => compileReporter(shape, undefined)),
				captureContractError(() => compileAuditor(shape, undefined)),
				captureContractError(() => createContract(shape)),
			]) {
				expect(error.code).toBe('structure')
				expect(error).not.toBeInstanceOf(TypeError)
				expect(error).not.toBeInstanceOf(RangeError)
			}
		}
	})

	it('rejects a structural array whose reported length is not finite', () => {
		const shape: ContractShape = JSON.parse('{"category":"union","variants":[]}')
		const variants = new Proxy([], {
			get(target, key, receiver) {
				return key === 'length' ? Number.POSITIVE_INFINITY : Reflect.get(target, key, receiver)
			},
		})
		Object.defineProperty(shape, 'variants', { value: variants })

		const error = captureContractError(() => validateShape(shape))
		expect(error.code).toBe('structure')
		expect(error.context?.path).toEqual(['variants'])
	})

	it('reports structural corruption before cycles regardless of property insertion order', () => {
		const codes: string[] = []
		for (const order of [
			['cycle', 'bad'],
			['bad', 'cycle'],
		]) {
			const cycle: ContractShape = JSON.parse('{"category":"array","items":{}}')
			Object.defineProperty(cycle, 'items', { value: cycle })
			const properties: Record<string, ContractShape> = Object.create(null)
			const missing: { readonly child: ContractShape } = JSON.parse('{}')
			for (const key of order) properties[key] = key === 'cycle' ? cycle : missing.child
			const error = captureContractError(() => validateShape({ category: 'object', properties }))
			codes.push(error.code)
		}

		expect(codes).toEqual(['structure', 'structure'])
	})

	it('rejects every non-shape child with a structure ContractError at every entry point', () => {
		const source: { readonly child: ContractShape } = JSON.parse('{}')
		const child = source.child
		const cases: ReadonlyArray<{
			readonly shape: ContractShape
			readonly path: readonly string[]
		}> = [
			{
				shape: { category: 'object', properties: { k: child } },
				path: ['properties', 'k'],
			},
			{ shape: { category: 'array', items: child }, path: ['items'] },
			{
				shape: { category: 'union', variants: [stringShape(), child] },
				path: ['variants', '1'],
			},
			{
				shape: { category: 'union', variants: [stringShape(), child], mode: 'oneOf' },
				path: ['variants', '1'],
			},
			{ shape: { category: 'optional', inner: child }, path: ['inner'] },
			{ shape: { category: 'nullable', inner: child }, path: ['inner'] },
		]

		for (const entry of cases) {
			const depth = captureContractError(() => validateShape(entry.shape))
			const schema = captureContractError(() => compileSchema(entry.shape))
			const guard = captureContractError(() => compileGuard(entry.shape))
			const parser = captureContractError(() => compileParser(entry.shape))
			const generator = captureContractError(() => compileGenerator(entry.shape, () => 0))
			const reporter = captureContractError(() => compileReporter(entry.shape, undefined))
			const auditor = captureContractError(() => compileAuditor(entry.shape, undefined))

			for (const error of [depth, schema, guard, parser, generator, reporter, auditor]) {
				expect(error.code).toBe('structure')
				expect(error.context?.path).toEqual(entry.path)
				expect(error).not.toBeInstanceOf(TypeError)
			}
		}
	})

	it('rejects every structural slot before ownership can erase an unfrozen malformed child', () => {
		const missing: ContractShape = JSON.parse('{"category":"object","properties":{}}')
		if (missing.category !== 'object') throw new Error('test setup: expected an object shape')
		Object.defineProperty(missing.properties, 'missing', {
			value: undefined,
			enumerable: true,
		})
		const cases: ReadonlyArray<{
			readonly shape: ContractShape
			readonly path: readonly string[]
		}> = [
			{
				shape: JSON.parse('{"category":"array","items":42}'),
				path: ['items'],
			},
			{
				shape: JSON.parse('{"category":"object","properties":{"value":42}}'),
				path: ['properties', 'value'],
			},
			{
				shape: missing,
				path: ['properties', 'missing'],
			},
			{
				shape: JSON.parse('{"category":"object","properties":{},"additionalProperties":42}'),
				path: ['additionalProperties'],
			},
			{
				shape: JSON.parse('{"category":"union","variants":[{"category":"string"},42]}'),
				path: ['variants', '1'],
			},
			{
				shape: JSON.parse('{"category":"optional","inner":42}'),
				path: ['inner'],
			},
			{
				shape: JSON.parse('{"category":"nullable","inner":42}'),
				path: ['inner'],
			},
		]

		for (const entry of cases) {
			const errors = Object.freeze([
				captureContractError(() => cloneShape(entry.shape)),
				captureContractError(() => ownShape(entry.shape)),
				captureContractError(() => validateShape(entry.shape)),
				captureContractError(() => compileSchema(entry.shape)),
				captureContractError(() => compileGuard(entry.shape)),
				captureContractError(() => compileParser(entry.shape)),
				captureContractError(() => compileGenerator(entry.shape, () => 0)),
				captureContractError(() => compileReporter(entry.shape, undefined)),
				captureContractError(() => compileAuditor(entry.shape, undefined)),
				captureContractError(() => createContract(entry.shape)),
			])

			for (const error of errors) {
				expect(error.code).toBe('structure')
				expect(error.context?.path).toEqual(entry.path)
			}
			const frozen = captureContractError(() => ownShape(Object.freeze(entry.shape)))
			expect(frozen.code).toBe('structure')
			expect(frozen.context?.path).toEqual(entry.path)
		}
	})

	it('rejects every declared bound domain at all eleven shape entry points', () => {
		const integral = [
			Number.NaN,
			Number.POSITIVE_INFINITY,
			Number.NEGATIVE_INFINITY,
			-1,
			1.5,
			Number.MAX_SAFE_INTEGER + 1,
		]
		const finite = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]
		const cases: Array<{ readonly shape: ContractShape; readonly code: 'bound' | 'range' }> = []

		for (const boundary of ['min', 'max']) {
			for (const value of integral) {
				const string: ContractShape = { category: 'string', [boundary]: value }
				const array: ContractShape = {
					category: 'array',
					items: { category: 'string' },
					[boundary]: value,
				}
				cases.push({ shape: string, code: 'bound' }, { shape: array, code: 'bound' })
			}
			for (const value of finite) {
				const number: ContractShape = { category: 'number', [boundary]: value }
				cases.push({ shape: number, code: 'bound' })
			}
		}
		cases.push(
			{ shape: { category: 'string', min: 2, max: 1 }, code: 'range' },
			{
				shape: { category: 'array', items: { category: 'string' }, min: 2, max: 1 },
				code: 'range',
			},
			{ shape: { category: 'number', min: 2, max: 1 }, code: 'range' },
		)

		for (const entry of cases) {
			const errors = Object.freeze([
				captureContractError(() => cloneShape(entry.shape)),
				captureContractError(() => ownShape(entry.shape)),
				captureContractError(() => validateShape(entry.shape)),
				captureContractError(() => compileSchema(entry.shape)),
				captureContractError(() => compileGuard(entry.shape)),
				captureContractError(() => compileParser(entry.shape)),
				captureContractError(() => compileGenerator(entry.shape, () => 0)),
				captureContractError(() => compileReporter(entry.shape, undefined)),
				captureContractError(() => compileAuditor(entry.shape, undefined)),
				captureContractError(() => createContract(entry.shape)),
			])

			for (const error of errors) expect(error.code).toBe(entry.code)
			expect(captureContractError(() => ownShape(Object.freeze(entry.shape))).code).toBe(entry.code)
		}
	})

	it('rejects malformed scalar snapshots instead of normalizing them', () => {
		const cases: ReadonlyArray<{
			readonly shape: ContractShape
			readonly path: readonly string[]
		}> = [
			{ shape: JSON.parse('{"category":"string","pattern":"x"}'), path: ['pattern'] },
			{ shape: JSON.parse('{"category":"raw","schema":[]}'), path: ['schema'] },
		]

		for (const entry of cases) {
			const errors = Object.freeze([
				captureContractError(() => cloneShape(entry.shape)),
				captureContractError(() => ownShape(entry.shape)),
				captureContractError(() => validateShape(entry.shape)),
				captureContractError(() => compileSchema(entry.shape)),
				captureContractError(() => compileGuard(entry.shape)),
				captureContractError(() => compileParser(entry.shape)),
				captureContractError(() => compileGenerator(entry.shape, () => 0)),
				captureContractError(() => compileReporter(entry.shape, undefined)),
				captureContractError(() => compileAuditor(entry.shape, undefined)),
				captureContractError(() => createContract(entry.shape)),
			])

			for (const error of errors) {
				expect(error.code).toBe('structure')
				expect(error.context?.path).toEqual(entry.path)
			}
			const frozen = captureContractError(() => ownShape(Object.freeze(entry.shape)))
			expect(frozen.code).toBe('structure')
			expect(frozen.context?.path).toEqual(entry.path)
		}
	})

	it('gives one declaration rule one message at every door, across every policy family', () => {
		// The prefix rule, swept rather than sampled. The corpus above asserts a
		// message only where a case supplies one, so it could not see a door that
		// answered a shared-gate rule under its OWN name — and five did, all in the
		// declaration-POLICY families that corpus never reaches. Every code family
		// the shared gate owns is drawn here, and every message is compared against
		// the first door's rather than against itself.
		const cyclic: ContractShape = { category: 'array', items: { category: 'string' } }
		Reflect.set(cyclic, 'items', cyclic)
		const deep = Array.from({ length: COMPILE_DEPTH_LIMIT + 1 + 1 }).reduce<ContractShape>(
			(items) => ({ category: 'array', items }),
			{ category: 'string' },
		)
		const cases: ReadonlyArray<{ readonly name: string; readonly shape: ContractShape }> = [
			{
				name: 'optional placement',
				shape: { category: 'array', items: optionalShape(stringShape()) },
			},
			{ name: 'integer range', shape: { category: 'number', integer: true, min: 0.2, max: 0.8 } },
			{ name: 'string min domain', shape: { category: 'string', min: -1 } },
			{ name: 'string range', shape: { category: 'string', min: 3, max: 1 } },
			{
				name: 'array min domain',
				shape: { category: 'array', items: { category: 'string' }, min: -1 },
			},
			{ name: 'number min domain', shape: { category: 'number', min: Number.POSITIVE_INFINITY } },
			{ name: 'flagged pattern', shape: { category: 'string', pattern: /a/i } },
			{ name: 'empty union', shape: { category: 'union', variants: [] } },
			{ name: 'empty literal', shape: { category: 'literal', values: [] } },
			{
				name: 'non-finite literal',
				shape: { category: 'literal', values: [Number.POSITIVE_INFINITY] },
			},
			{
				name: 'union mode',
				shape: JSON.parse('{"category":"union","variants":[],"mode":"allOf"}'),
			},
			{ name: 'raw keyword', shape: { category: 'raw', schema: JSON.parse('{"nope":1}') } },
			{ name: 'cycle', shape: cyclic },
			{ name: 'depth', shape: deep },
		]
		const disobedient: string[] = []

		for (const entry of cases) {
			const doors = Object.freeze([
				{ name: 'cloneShape', outcome: attempt(() => cloneShape(entry.shape)) },
				{ name: 'ownShape', outcome: attempt(() => ownShape(entry.shape)) },
				{ name: 'validateShape', outcome: attempt(() => validateShape(entry.shape)) },
				{
					name: 'ShapeValidator.validate',
					outcome: attempt(() => new ShapeValidator(entry.shape).validate()),
				},
				{ name: 'compileSchema', outcome: attempt(() => compileSchema(entry.shape)) },
				{ name: 'compileGuard', outcome: attempt(() => compileGuard(entry.shape)) },
				{ name: 'compileParser', outcome: attempt(() => compileParser(entry.shape)) },
				{
					name: 'compileGenerator',
					outcome: attempt(() => compileGenerator(entry.shape, () => 0)),
				},
				{ name: 'compileReporter', outcome: attempt(() => compileReporter(entry.shape, '')) },
				{ name: 'compileAuditor', outcome: attempt(() => compileAuditor(entry.shape, '')) },
				{ name: 'createContract', outcome: attempt(() => createContract(entry.shape)) },
			])
			const observed = doors.map((door) => {
				if (door.outcome.success) return `${door.name}: accepted`
				if (!isContractError(door.outcome.error)) return `${door.name}: not a ContractError`
				return `${door.name}: ${door.outcome.error.code} ${door.outcome.error.message}`
			})
			const first = observed[0] ?? ''
			const rule = first.slice(first.indexOf(': ') + 2)
			disobedient.push(
				...observed
					.filter((line) => line.slice(line.indexOf(': ') + 2) !== rule)
					.map((line) => `${entry.name} — ${line}`),
				// The prefix names the boundary that OWNS the rule: every case here is a
				// declaration rule the shared gate enforces.
				...(rule.includes('validateShape: ') ? [] : [`${entry.name} — wrong owner: ${rule}`]),
			)
		}

		expect(disobedient).toEqual([])
	})

	it('refuses under one vocabulary when a live source changes between ownership enumerations', () => {
		// One population does not mean one READ. Ownership enumerates a property
		// map twice, because two equal ordered key populations are what make the
		// capture faithful, and a live source can still make those two enumerations
		// disagree — this is the only instrument that reaches the disagreement.
		// Every disagreement must land on the SHARED rule vocabulary, named by the
		// boundary that owns the rule rather than by whichever enumeration tripped
		// on it: a rewrite the capture cannot copy is an ownership refusal, and one
		// that lands in the captured graph is a declaration refusal from the gate
		// that owns the rule.
		const misplaced: Record<string, unknown> = { category: 'string' }
		const misplacedHost: Record<string, unknown> = { category: 'array', items: misplaced }
		const placement = new LateMutation({ a: misplacedHost }, () => {
			Reflect.set(misplaced, 'category', 'optional')
			Reflect.set(misplaced, 'inner', { category: 'string' })
		})
		const looped: Record<string, unknown> = { category: 'string' }
		const loopedHost: Record<string, unknown> = { category: 'array', items: looped }
		const cycle = new LateMutation({ a: loopedHost }, () => {
			Reflect.set(looped, 'category', 'array')
			Reflect.set(looped, 'items', loopedHost)
		})
		const narrowed: Record<string, unknown> = { category: 'number' }
		const range = new LateMutation({ a: narrowed }, () => {
			Reflect.set(narrowed, 'integer', true)
			Reflect.set(narrowed, 'min', 0.2)
			Reflect.set(narrowed, 'max', 0.8)
		})
		const unreadableHost: Record<string, unknown> = {
			category: 'array',
			items: { category: 'string' },
		}
		const unreadable = new LateMutation({ a: unreadableHost }, () => {
			Reflect.set(unreadableHost, 'items', createRevokedProxy())
		})
		const tower = Array.from({ length: COMPILE_DEPTH_LIMIT + 1 }).reduce<ContractShape>(
			(items) => ({ category: 'array', items }),
			{ category: 'string' },
		)
		const deepHost: Record<string, unknown> = { category: 'array', items: { category: 'string' } }
		const depth = new LateMutation({ a: deepHost }, () => {
			Reflect.set(deepHost, 'items', tower)
		})
		const observed = [placement, cycle, range, unreadable, depth].map((late) => {
			const error = captureContractError(() => createContract(late.shape))
			return { walks: late.walks, code: error.code, message: error.message }
		})

		expect(observed).toEqual([
			{
				walks: 2,
				code: 'placement',
				message:
					'validateShape: an optional shape may only appear as a direct object-property or interface-member value',
			},
			{
				walks: 2,
				code: 'cycle',
				message: 'validateShape: a shape graph may not contain a cycle',
			},
			{
				walks: 2,
				code: 'range',
				message: 'validateShape: an integer number shape has an empty integer range',
			},
			// The one whose rewrite lands where the capture cannot copy it: the
			// refusal belongs to ownership and says so, rather than borrowing the
			// gate's vocabulary for a rule the gate never evaluated.
			{ walks: 2, code: 'clone', message: 'cloneShape: failed to create an owned shape snapshot' },
			// The tower arrives inside the captured graph, so the rule that refuses
			// it is the gate's and the third enumeration is ownership's own depth
			// diagnosis re-walking what it captured.
			{
				walks: 3,
				code: 'depth',
				message: 'validateShape: a shape exceeds the compilation depth limit',
			},
		])

		// The control the observation above is worthless without: a source that does
		// NOT change between enumerations compiles, so the five findings are the
		// mutation's doing rather than the instrument's.
		const stable = new LateMutation({ a: { category: 'string' } }, () => undefined)
		expect(() => createContract(stable.shape)).not.toThrow()
	})

	it('refuses every launderable declaration at all eleven named shape entry points', () => {
		const mapped: ContractShape = JSON.parse('{"category":"object","properties":{}}')
		Object.defineProperty(mapped, 'properties', { value: new Map(), enumerable: true })
		const inherited: ContractShape = JSON.parse('{}')
		Object.setPrototypeOf(inherited, { category: 'string' })
		const accessorType: ContractShape = JSON.parse('{}')
		Object.defineProperty(accessorType, 'category', {
			enumerable: true,
			get() {
				return 'string'
			},
		})
		const accessorMin: ContractShape = JSON.parse('{"category":"string"}')
		Object.defineProperty(accessorMin, 'min', {
			enumerable: true,
			get() {
				return 1
			},
		})
		const dataSource = new PatternFixture('source', false)
		const dataFlags = new PatternFixture('flags', false)
		const accessorSource = new PatternFixture('source', true)
		const accessorFlags = new PatternFixture('flags', true)
		const cases: ReadonlyArray<{
			readonly name: string
			readonly shape: ContractShape
			readonly path?: readonly string[]
			readonly message?: string
		}> = [
			{
				name: 'array properties',
				shape: JSON.parse('{"category":"object","properties":[]}'),
			},
			{ name: 'Map properties', shape: mapped },
			{ name: 'record variants', shape: JSON.parse('{"category":"union","variants":{}}') },
			{
				name: 'array-like variants',
				shape: JSON.parse('{"category":"union","variants":{"length":0}}'),
			},
			{ name: 'inherited type', shape: inherited },
			{ name: 'accessor type', shape: accessorType },
			{ name: 'accessor min', shape: accessorMin },
			{
				name: 'class root',
				shape: new StringDeclaration(),
				path: [],
				message: 'validateShape: every structural child must be a shape',
			},
			{
				name: 'class child',
				shape: { category: 'array', items: new StringDeclaration() },
				path: ['items'],
				message: 'validateShape: every structural child must be a shape',
			},
			{
				name: 'reparented class root',
				shape: new NullBaseDeclaration(),
				path: [],
				message: 'validateShape: every structural child must be a shape',
			},
			{
				name: 'reparented class child',
				shape: { category: 'array', items: new NullBaseDeclaration() },
				path: ['items'],
				message: 'validateShape: every structural child must be a shape',
			},
		]
		// The four RegExp-scalar decoys are no longer launderable declarations,
		// because there is no longer anything to launder: a pattern's source and
		// flags are read through the captured `RegExp.prototype` accessors, so an
		// own data property or accessor carrying a `PatternCarrier` is never
		// consulted and never coerced. Asserted here, beside the corpus they left,
		// so their removal is a recorded outcome rather than a quiet deletion.
		for (const decoy of [dataSource, dataFlags, accessorSource, accessorFlags]) {
			expect(compileSchema(decoy.shape)).toEqual({ type: 'string', pattern: 'a' })
			expect(decoy.carrier.count).toBe(0)
		}

		for (const entry of cases) {
			const outcomes = [
				{ name: 'cloneShape', outcome: attempt(() => cloneShape(entry.shape)) },
				{ name: 'ownShape', outcome: attempt(() => ownShape(entry.shape)) },
				{
					name: 'validateShape',
					outcome: attempt(() => validateShape(entry.shape)),
				},
				{ name: 'compileSchema', outcome: attempt(() => compileSchema(entry.shape)) },
				{ name: 'compileGuard', outcome: attempt(() => compileGuard(entry.shape)) },
				{ name: 'compileParser', outcome: attempt(() => compileParser(entry.shape)) },
				{
					name: 'compileGenerator',
					outcome: attempt(() => compileGenerator(entry.shape, () => 0)),
				},
				{
					name: 'compileReporter',
					outcome: attempt(() => compileReporter(entry.shape, '')),
				},
				{
					name: 'compileAuditor',
					outcome: attempt(() => compileAuditor(entry.shape, '')),
				},
				{ name: 'createContract', outcome: attempt(() => createContract(entry.shape)) },
			]

			expect(outcomes.map((outcome) => outcome.name)).toEqual([
				'cloneShape',
				'ownShape',
				'validateShape',
				'compileSchema',
				'compileGuard',
				'compileParser',
				'compileGenerator',
				'compileReporter',
				'compileAuditor',
				'createContract',
			])
			for (const result of outcomes) {
				expect(result.outcome.success, `${entry.name} at ${result.name}`).toBe(false)
				if (result.outcome.success) {
					throw new Error(`Expected refusal for ${entry.name} at ${result.name}`)
				}
				expect(isContractError(result.outcome.error), `${entry.name} at ${result.name}`).toBe(true)
				if (!isContractError(result.outcome.error)) {
					throw new Error(`Expected ContractError for ${entry.name} at ${result.name}`)
				}
				expect(result.outcome.error.code, `${entry.name} at ${result.name}`).toBe('structure')
				expect(result.outcome.error.context?.path, `${entry.name} at ${result.name}`).toEqual(
					entry.path ?? result.outcome.error.context?.path,
				)
				// One declaration rule, one diagnostic, at every door: the reader
				// prefix names the boundary that OWNS the rule, not the engine that
				// happened to run it, so a caller reads the same message whichever
				// entry point they called.
				expect(result.outcome.error.message, `${entry.name} at ${result.name}`).toBe(
					entry.message ?? result.outcome.error.message,
				)
			}
		}

		const nullPrototype: ContractShape = { category: 'string' }
		Object.setPrototypeOf(nullPrototype, null)
		const stable = /a/
		Object.defineProperties(stable, {
			flags: { get: () => '' },
			source: { get: () => 'a' },
		})
		const foreignPattern = createForeignRegExp('a')
		if (!isRegExp(foreignPattern)) throw new Error('expected a genuine foreign RegExp')
		for (const control of [
			stringShape(),
			nullPrototype,
			createForeignStringShape(),
			{ category: 'string', pattern: /a/ },
			{ category: 'string', pattern: stable },
			{ category: 'string', pattern: foreignPattern },
			stringShape({ pattern: /a/ }),
		]) {
			const controls = [
				attempt(() => Reflect.apply(cloneShape, undefined, [control])),
				attempt(() => Reflect.apply(ownShape, undefined, [control])),
				attempt(() => Reflect.apply(validateShape, undefined, [control])),
				attempt(() => Reflect.apply(compileSchema, undefined, [control])),
				attempt(() => Reflect.apply(compileGuard, undefined, [control])),
				attempt(() => Reflect.apply(compileParser, undefined, [control])),
				attempt(() => Reflect.apply(compileGenerator, undefined, [control, () => 0])),
				attempt(() => Reflect.apply(compileReporter, undefined, [control, ''])),
				attempt(() => Reflect.apply(compileAuditor, undefined, [control, ''])),
				attempt(() => Reflect.apply(createContract, undefined, [control])),
			]
			expect(controls.every((outcome) => outcome.success)).toBe(true)
		}
	})

	it('refuses a malformed declaration as a ContractError at every door under every redirection', () => {
		// The repaired-claim re-ask. The declaration gate was fixed where the
		// defect arrived — `ShapeValidator` — so the same claim is asked again at
		// every entry point that reaches the same rule, with the same corpus, and
		// with a declaration that must be refused BEFORE any artifact recursion
		// begins, so what is measured is the gate rather than a compiler's own
		// array work.
		const intrinsics: readonly TerminalIntrinsic[] = [
			...TERMINAL_CONSTRUCTORS,
			{ label: 'WeakSet.prototype.has', target: WeakSet.prototype, key: 'has', via: 'replacement' },
			{ label: 'WeakSet.prototype.add', target: WeakSet.prototype, key: 'add', via: 'replacement' },
			{
				label: 'WeakSet.prototype.delete',
				target: WeakSet.prototype,
				key: 'delete',
				via: 'replacement',
			},
			{ label: 'Array.prototype.push', target: Array.prototype, key: 'push', via: 'replacement' },
			{ label: 'Array.prototype.pop', target: Array.prototype, key: 'pop', via: 'replacement' },
			{ label: 'Object.hasOwn', target: Object, key: 'hasOwn', via: 'replacement' },
			{ label: 'Object.prototype.cause', target: Object.prototype, key: 'cause', via: 'pollution' },
			{
				label: 'Object.prototype.context',
				target: Object.prototype,
				key: 'context',
				via: 'pollution',
			},
			{ label: 'Object.prototype.path', target: Object.prototype, key: 'path', via: 'pollution' },
			// The symbol-keyed row the corpus could not previously express: a
			// protocol hook is a caller-writable member exactly as `Object.hasOwn`
			// is, and error recognition runs on every one of these doors.
			{
				label: 'ContractError[Symbol.hasInstance]',
				target: ContractError,
				key: Symbol.hasInstance,
				via: 'pollution',
			},
		]
		const malformed: ContractShape = { category: 'object', properties: {} }
		Reflect.set(malformed.category === 'object' ? malformed.properties : {}, 'name', null)
		const escaped: string[] = []

		for (const intrinsic of intrinsics) {
			const sentinel = Object.freeze({ stage: intrinsic.label })
			const outcomes = redirectIntrinsic(intrinsic, sentinel, (armed) => {
				if (!armed) return [{ name: 'armed', outcome: attempt(throwHostileAccess) }]
				return [
					{ name: 'cloneShape', outcome: attempt(() => cloneShape(malformed)) },
					{ name: 'ownShape', outcome: attempt(() => ownShape(malformed)) },
					{ name: 'validateShape', outcome: attempt(() => validateShape(malformed)) },
					{
						name: 'ShapeValidator',
						outcome: attempt(() => new ShapeValidator(malformed).validate()),
					},
					{ name: 'compileSchema', outcome: attempt(() => compileSchema(malformed)) },
					{ name: 'compileGuard', outcome: attempt(() => compileGuard(malformed)) },
					{ name: 'compileParser', outcome: attempt(() => compileParser(malformed)) },
					{
						name: 'compileGenerator',
						outcome: attempt(() => compileGenerator(malformed, () => 0)),
					},
					{ name: 'compileReporter', outcome: attempt(() => compileReporter(malformed, '')) },
					{ name: 'compileAuditor', outcome: attempt(() => compileAuditor(malformed, '')) },
					{ name: 'createContract', outcome: attempt(() => createContract(malformed)) },
				]
			})
			escaped.push(
				...outcomes.flatMap((door) =>
					door.outcome.success
						? [`${intrinsic.label} accepted at ${door.name}`]
						: isContractError(door.outcome.error)
							? []
							: [`${intrinsic.label} at ${door.name}`],
				),
			)
		}

		expect(escaped).toEqual([])
	})

	it('accepts a forged record brand at every named shape entry point while owning only plain data', () => {
		// The residual, on the record, at every door it reaches. The brand is a
		// STRUCTURAL rule, so a forged prototype satisfies it and every documented
		// refusal of a class instance is qualified rather than universal. What the
		// pass buys is acceptance and nothing else: the published snapshot is an
		// owned frozen plain record built from captured data, and no class
		// instance, class behavior, or forged prototype survives into it.
		const subjects: ReadonlyArray<{ readonly name: string; readonly value: ContractShape }> = [
			{ name: 'stamped prototype', value: new ForgedBrandDeclaration() },
			{ name: 'stripped prototype', value: new StrippedBrandDeclaration() },
			{ name: 'proxied prototype', value: createProxiedBrandDeclaration() },
		]
		const refused: string[] = []

		for (const subject of subjects) {
			const shape = subject.value
			const doors = Object.freeze([
				{
					name: 'cloneShape',
					outcome: attempt(() => Reflect.apply(cloneShape, undefined, [shape])),
				},
				{ name: 'ownShape', outcome: attempt(() => Reflect.apply(ownShape, undefined, [shape])) },
				{
					name: 'validateShape',
					outcome: attempt(() => Reflect.apply(validateShape, undefined, [shape])),
				},
				{
					name: 'compileSchema',
					outcome: attempt(() => Reflect.apply(compileSchema, undefined, [shape])),
				},
				{
					name: 'compileGuard',
					outcome: attempt(() => Reflect.apply(compileGuard, undefined, [shape])),
				},
				{
					name: 'compileParser',
					outcome: attempt(() => Reflect.apply(compileParser, undefined, [shape])),
				},
				{
					name: 'compileGenerator',
					outcome: attempt(() => Reflect.apply(compileGenerator, undefined, [shape, () => 0])),
				},
				{
					name: 'compileReporter',
					outcome: attempt(() => Reflect.apply(compileReporter, undefined, [shape, ''])),
				},
				{
					name: 'compileAuditor',
					outcome: attempt(() => Reflect.apply(compileAuditor, undefined, [shape, ''])),
				},
				{
					name: 'createContract',
					outcome: attempt(() => Reflect.apply(createContract, undefined, [shape])),
				},
				{ name: 'ShapeValidator', outcome: attempt(() => new ShapeValidator(shape).validate()) },
			])
			refused.push(
				...doors
					.filter((door) => !door.outcome.success)
					.map((door) => `${subject.name} at ${door.name}`),
			)

			const owned = cloneShape(shape)
			refused.push(
				...(Object.getPrototypeOf(owned) !== Object.prototype
					? [`${subject.name} published a forged prototype`]
					: []),
				...(Object.hasOwn(owned, 'escape') ? [`${subject.name} published class behavior`] : []),
				...(!Object.isFrozen(owned) ? [`${subject.name} published an unfrozen root`] : []),
			)
			expect(owned).toEqual({ category: 'string', min: 1 })
		}

		expect(refused).toEqual([])
	})

	it('carries a genuine foreign pattern through validation, all six compilers, and contract ownership', () => {
		const pattern = createForeignRegExp('^a+$')
		if (!isRegExp(pattern)) throw new Error('expected a genuine foreign RegExp')
		const shape: ContractShape = { category: 'string', pattern }

		expect(() => validateShape(shape)).not.toThrow()
		const schema = compileSchema(shape)
		const guard = compileGuard(shape)
		const parser = compileParser(shape)
		const generated = compileGenerator(shape, () => 0)
		const report = compileReporter(shape, 'aaa')
		const audit = compileAuditor(shape, 'aaa')
		const contract = createContract(shape)

		Reflect.apply(RegExp.prototype.compile, pattern, ['^b+$'])

		expect(schema.pattern).toBe('^a+$')
		expect(guard('aaa')).toBe(true)
		expect(guard('bbb')).toBe(false)
		expect(parser('aaa')).toBe('aaa')
		expect(parser('bbb')).toBeUndefined()
		expect(generated).toMatch(/^a+$/)
		expect(report).toEqual([])
		expect(audit).toEqual([])
		expect(contract.schema.pattern).toBe('^a+$')
		expect(contract.is('aaa')).toBe(true)
		expect(contract.is('bbb')).toBe(false)
		expect(contract.parse('aaa')).toBe('aaa')
		expect(contract.generate(() => 0)).toMatch(/^a+$/)
	})

	it('rejects forged and proxied patterns at validator, cloner, compiler, and contract doors', () => {
		const reads = new ObservationCounter()
		const accessor = {}
		for (const field of ['source', 'flags']) {
			Object.defineProperty(accessor, field, {
				get() {
					reads.increment()
					throw new Error('advertised pattern field')
				},
			})
		}
		const forged = { source: '^a+$', flags: '' }
		Object.defineProperty(forged, Symbol.toStringTag, { value: 'RegExp' })
		const revoked = Proxy.revocable(/revoked/, {})
		revoked.revoke()

		for (const pattern of [
			Object.freeze({ source: '^a+$', flags: '', test() {} }),
			forged,
			accessor,
			new Proxy(/proxied/, {}),
			revoked.proxy,
		]) {
			const shape: ContractShape = JSON.parse('{"category":"string"}')
			Object.defineProperty(shape, 'pattern', { value: pattern, enumerable: true })
			const validation = captureContractError(() => validateShape(shape))
			const clone = captureContractError(() => cloneShape(shape))
			const compiler = captureContractError(() => compileSchema(shape))
			const contract = captureContractError(() => createContract(shape))

			expect(validation.code).toBe('structure')
			expect(validation.message).toBe('validateShape: string pattern must be a RegExp')
			expect(clone.code).toBe('structure')
			expect(clone.message).toBe('validateShape: string pattern must be a RegExp')
			expect(compiler.code).toBe('structure')
			expect(compiler.message).toBe('validateShape: string pattern must be a RegExp')
			expect(contract.code).toBe('structure')
			expect(contract.message).toBe('validateShape: string pattern must be a RegExp')
		}
		expect(reads.value).toBe(0)
	})

	it('refuses only an unfrozen accessor result among valid pattern declaration forms', () => {
		const data: ContractShape = { category: 'string', pattern: /^[a-z0-9]*$/ }
		const ownedAccessor: ContractShape = JSON.parse('{"category":"string"}')
		Object.defineProperty(ownedAccessor, 'pattern', {
			enumerable: true,
			get() {
				return Object.freeze(/^[a-z0-9]*$/)
			},
		})
		const unownedAccessor: ContractShape = JSON.parse('{"category":"string"}')
		Object.defineProperty(unownedAccessor, 'pattern', {
			enumerable: true,
			get() {
				return /^unowned$/
			},
		})

		for (const shape of [data, ownedAccessor]) {
			const outcomes = [
				attempt(() => cloneShape(shape)),
				attempt(() => ownShape(shape)),
				attempt(() => validateShape(shape)),
				attempt(() => compileSchema(shape)),
				attempt(() => compileGuard(shape)),
				attempt(() => compileParser(shape)),
				attempt(() => compileGenerator(shape, () => 0)),
				attempt(() => compileReporter(shape, 'owned')),
				attempt(() => compileAuditor(shape, 'owned')),
				attempt(() => createContract(shape)),
			]
			expect(outcomes.every((outcome) => outcome.success)).toBe(true)
		}

		const errors = Object.freeze([
			captureContractError(() => cloneShape(unownedAccessor)),
			captureContractError(() => ownShape(unownedAccessor)),
			captureContractError(() => validateShape(unownedAccessor)),
			captureContractError(() => compileSchema(unownedAccessor)),
			captureContractError(() => compileGuard(unownedAccessor)),
			captureContractError(() => compileParser(unownedAccessor)),
			captureContractError(() => compileGenerator(unownedAccessor, () => 0)),
			captureContractError(() => compileReporter(unownedAccessor, 'unowned')),
			captureContractError(() => compileAuditor(unownedAccessor, 'unowned')),
			captureContractError(() => createContract(unownedAccessor)),
		])
		for (const error of errors) {
			expect(error.code).toBe('structure')
			expect(error.context?.path).toEqual(['pattern'])
		}
	})

	it('rejects malformed children nested under legal parents and additional properties', () => {
		const source: { readonly child: ContractShape } = JSON.parse('{}')
		const missing = source.child
		const malformed: ContractShape = JSON.parse('{}')
		const malformedObject: ContractShape = JSON.parse('{"category":"object"}')
		const malformedUnion: ContractShape = JSON.parse('{"category":"union"}')
		const deep = Array.from({ length: 64 }).reduce<ContractShape>(
			(items) => ({ category: 'array', items }),
			{ category: 'nullable', inner: missing },
		)

		const nested = captureContractError(() =>
			compileGuard({
				category: 'object',
				properties: { values: { category: 'array', items: missing } },
			}),
		)
		const additional = captureContractError(() =>
			compileAuditor({ category: 'object', properties: {}, additionalProperties: malformed }, {}),
		)
		const discriminant = captureContractError(() =>
			compileParser({ category: 'object', properties: { value: malformed } }),
		)
		const properties = captureContractError(() =>
			compileSchema({ category: 'object', properties: { value: malformedObject } }),
		)
		const variants = captureContractError(() =>
			compileGenerator({ category: 'object', properties: { value: malformedUnion } }, () => 0),
		)
		const depth = captureContractError(() => compileReporter(deep, undefined))

		expect(nested.code).toBe('structure')
		expect(nested.context?.path).toEqual(['properties', 'values', 'items'])
		expect(additional.code).toBe('structure')
		expect(additional.context?.path).toEqual(['additionalProperties'])
		expect(discriminant.code).toBe('structure')
		expect(discriminant.context?.path).toEqual(['properties', 'value'])
		expect(properties.code).toBe('structure')
		expect(properties.context?.path).toEqual(['properties', 'value', 'properties'])
		expect(variants.code).toBe('structure')
		expect(variants.context?.path).toEqual(['properties', 'value', 'variants'])
		expect(depth.code).toBe('structure')
		expect(depth.context?.path).toEqual([...Array.from({ length: 64 }, () => 'items'), 'inner'])
		const undefinedAdditional = captureContractError(() => recordShape(missing))
		expect(undefinedAdditional.code).toBe('structure')
		expect(undefinedAdditional.context?.path).toEqual(['additionalProperties'])
		expect(() => validateShape(objectShape({}))).not.toThrow()
	})
})

describe('JSON Schema vocabulary safety', () => {
	it('refuses empty applicator vocabularies and non-finite literal members at the shared gate', () => {
		const cases: ReadonlyArray<{
			readonly shape: ContractShape
			readonly code: 'empty' | 'literal'
		}> = [
			{ shape: JSON.parse('{"category":"union","variants":[]}'), code: 'empty' },
			{ shape: JSON.parse('{"category":"union","variants":[],"mode":"oneOf"}'), code: 'empty' },
			{ shape: JSON.parse('{"category":"literal","values":[]}'), code: 'empty' },
			{ shape: { category: 'literal', values: [Number.NaN] }, code: 'literal' },
			{ shape: { category: 'literal', values: [Number.POSITIVE_INFINITY] }, code: 'literal' },
			{ shape: { category: 'literal', values: [Number.NEGATIVE_INFINITY] }, code: 'literal' },
		]

		for (const entry of cases) {
			const errors = Object.freeze([
				captureContractError(() => validateShape(entry.shape)),
				captureContractError(() => compileSchema(entry.shape)),
				captureContractError(() => compileGuard(entry.shape)),
				captureContractError(() => compileParser(entry.shape)),
				captureContractError(() => compileGenerator(entry.shape, () => 0)),
				captureContractError(() => compileReporter(entry.shape, undefined)),
				captureContractError(() => compileAuditor(entry.shape, undefined)),
				captureContractError(() => createContract(entry.shape)),
			])
			for (const error of errors) expect(error.code).toBe(entry.code)
		}
	})

	it('emits applicator, enum, and numeric keywords inside their vocabulary domains', () => {
		const anyOf = compileSchema(unionShape(stringShape()))
		const oneOf = compileSchema(oneOfShape(booleanShape()))
		const enumeration = compileSchema(literalShape(['ready', 1, true]))
		const bounded = compileSchema(numberShape({ min: 0, max: 1 }))

		expect(Array.isArray(anyOf.anyOf) && anyOf.anyOf.length >= 1).toBe(true)
		expect(Array.isArray(oneOf.oneOf) && oneOf.oneOf.length >= 1).toBe(true)
		expect(
			enumeration.enum?.every((value) => typeof value !== 'number' || Number.isFinite(value)),
		).toBe(true)
		expect(bounded.minimum).toBe(0)
		expect(bounded.maximum).toBe(1)
		expect(JSON.stringify(bounded)).not.toContain('null')
	})
})

describe('null / json compileSchema', () => {
	it('emits { type: "null" } with optional description', () => {
		expect(compileSchema(nullShape())).toEqual({ type: 'null' })
		expect(compileSchema(nullShape({ description: 'nothing' }))).toEqual({
			type: 'null',
			description: 'nothing',
		})
	})

	it('emits the empty schema for json, with optional description', () => {
		expect(compileSchema(jsonShape())).toEqual({})
		expect(compileSchema(jsonShape({ description: 'any JSON value' }))).toEqual({
			description: 'any JSON value',
		})
	})
})

describe('compileSchema', () => {
	it('emits string / number constraints', () => {
		expect(
			compileSchema(
				stringShape({
					min: 1,
					max: 8,
					pattern: /^a+$/,
					description: 'd',
				}),
			),
		).toEqual({
			type: 'string',
			minLength: 1,
			maxLength: 8,
			pattern: '^a+$',
			description: 'd',
		})
		expect(compileSchema(integerShape({ min: 0 }))).toEqual({
			type: 'integer',
			minimum: 0,
		})
		expect(compileSchema(numberShape({ max: 9 }))).toEqual({
			type: 'number',
			maximum: 9,
		})
	})

	it('emits literals as enum and arrays with items + bounds', () => {
		expect(compileSchema(literalShape(['a', 'b']))).toEqual({
			enum: ['a', 'b'],
		})
		expect(compileSchema(arrayShape(stringShape(), { max: 2 }))).toEqual({
			type: 'array',
			items: { type: 'string' },
			maxItems: 2,
		})
	})

	it('emits objects with required (optional excluded) + additionalProperties:false', () => {
		expect(
			compileSchema(
				objectShape({
					name: stringShape(),
					bio: optionalShape(stringShape()),
				}),
			),
		).toEqual({
			type: 'object',
			properties: { name: { type: 'string' }, bio: { type: 'string' } },
			required: ['name'],
			additionalProperties: false,
		})
		expect(compileSchema(recordShape(numberShape()))).toEqual({
			type: 'object',
			additionalProperties: { type: 'number' },
		})
	})

	it('emits union anyOf / oneOf, nullable anyOf+null, and raw passthrough', () => {
		expect(compileSchema(unionShape(stringShape(), integerShape()))).toEqual({
			anyOf: [{ type: 'string' }, { type: 'integer' }],
		})
		expect(compileSchema(oneOfShape(stringShape(), booleanShape()))).toEqual({
			oneOf: [{ type: 'string' }, { type: 'boolean' }],
		})
		expect(compileSchema(nullableShape(stringShape()))).toEqual({
			anyOf: [{ type: 'string' }, { type: 'null' }],
		})
		expect(compileSchema(rawShape({ type: 'string', description: 'x' }))).toEqual({
			type: 'string',
			description: 'x',
		})
	})

	it('emits a __proto__ property as schema data', () => {
		const properties: Record<string, ContractShape> = Object.create(null)
		properties['__proto__'] = integerShape()
		const schema = compileSchema(objectShape(properties))

		expect(schema.properties).toBeDefined()
		expect(Object.hasOwn(schema.properties ?? {}, '__proto__')).toBe(true)
		expect(schema.properties?.['__proto__']).toEqual({ type: 'integer' })
		expect(schema.required).toEqual(['__proto__'])
	})

	it('owns and deeply freezes a raw schema even when the root shape is caller-frozen', () => {
		const child: JSONSchema = { type: 'string' }
		const schema: JSONSchema = {
			type: 'object',
			properties: { value: child },
		}
		const shape: RawShape = Object.freeze({ category: 'raw', schema })
		const compiled = compileSchema(shape)

		Reflect.set(schema, 'type', 'number')
		Reflect.set(child, 'type', 'integer')
		expect(compiled).not.toBe(schema)
		expect(compiled).toEqual({
			type: 'object',
			properties: { value: { type: 'string' } },
		})
		expect(Object.isFrozen(compiled)).toBe(true)
		expect(Object.isFrozen(compiled.properties)).toBe(true)
		expect(Object.isFrozen(compiled.properties?.value)).toBe(true)
	})
})

describe('null / json compileGuard', () => {
	it('`nullShape` accepts only null', () => {
		const guard = compileGuard(nullShape())
		expect(guard(null)).toBe(true)
		expect(guard(undefined)).toBe(false)
		expect(guard(0)).toBe(false)
		expect(guard('null')).toBe(false)
	})

	it('`jsonShape` accepts nested JSON trees and rejects functions, NaN, Infinity, cycles, Date', () => {
		const guard = compileGuard(jsonShape())
		expect(guard(null)).toBe(true)
		expect(guard(42)).toBe(true)
		expect(guard('hello')).toBe(true)
		expect(guard(true)).toBe(true)
		expect(guard({ a: [1, 'x', { b: null }] })).toBe(true)
		expect(guard(() => 1)).toBe(false)
		expect(guard(Number.NaN)).toBe(false)
		expect(guard(Number.POSITIVE_INFINITY)).toBe(false)
		expect(guard(new Date())).toBe(false)
		const cyclic: Record<string, unknown> = {}
		cyclic.self = cyclic
		expect(guard(cyclic)).toBe(false)
	})
})

describe('compileGuard', () => {
	it('enforces string and number constraints', () => {
		const name = compileGuard(stringShape({ min: 2, max: 4 }))
		expect(name('abc')).toBe(true)
		expect(name('a')).toBe(false)
		expect(name('abcde')).toBe(false)
		expect(name(5)).toBe(false)
		const age = compileGuard(integerShape({ min: 0 }))
		expect(age(3)).toBe(true)
		expect(age(-1)).toBe(false)
		expect(age(3.5)).toBe(false)
	})

	it('validates a closed object with an optional field', () => {
		const guard = compileGuard(
			objectShape({
				name: stringShape(),
				bio: optionalShape(stringShape()),
			}),
		)
		expect(guard({ name: 'Ada' })).toBe(true)
		expect(guard({ name: 'Ada', bio: 'hi' })).toBe(true)
		expect(guard({ name: 'Ada', extra: 1 })).toBe(false)
		expect(guard({ bio: 'hi' })).toBe(false)
	})

	it('validates an open object (recordShape)', () => {
		const guard = compileGuard(recordShape(numberShape()))
		expect(guard({ a: 1, b: 2 })).toBe(true)
		expect(guard({ a: 1, b: 'x' })).toBe(false)
		expect(guard({})).toBe(true)
	})

	it('validates union, nullable, literal, and array shapes', () => {
		const id = compileGuard(unionShape(stringShape(), integerShape()))
		expect(id('x')).toBe(true)
		expect(id(3)).toBe(true)
		expect(id(true)).toBe(false)
		expect(compileGuard(nullableShape(stringShape()))(null)).toBe(true)
		expect(compileGuard(literalShape(['a', 'b']))('a')).toBe(true)
		expect(compileGuard(literalShape(['a', 'b']))('c')).toBe(false)
		const arr = compileGuard(arrayShape(integerShape(), { min: 1 }))
		expect(arr([1, 2])).toBe(true)
		expect(arr([])).toBe(false)
		expect(arr([1, 'x'])).toBe(false)
	})

	it('uses SameValueZero for a compiled signed-zero literal round trip', () => {
		const shape = literalShape([-0])
		const guard = compileGuard(shape)
		const parse = compileParser(shape)
		const parsed = parse(+0)

		expect(guard(+0)).toBe(true)
		expect(parsed).toBe(0)
		expect(parsed !== undefined && guard(parsed)).toBe(true)
	})

	it('compiles a machine-scale literal vocabulary that no spread could carry', () => {
		// An untrusted schema's `enum` converts to a literalShape of whatever size
		// it declares, so every compiled literal artifact must match membership
		// without spreading the vocabulary into arguments.
		const vocabulary = buildWideVocabulary()
		const shape = literalShape(vocabulary)
		const contract = createContract(shape)

		expect(contract.is('value0')).toBe(true)
		expect(contract.is('absent')).toBe(false)
		expect(contract.parse(' value1 ')).toBe('value1')
		expect(contract.explain('absent')).toHaveLength(1)
		expect(contract.schema.enum).toHaveLength(vocabulary.length)
	})

	it('rejects top-level undefined for a raw shape in guard/parser agreement', () => {
		const shape = rawShape({})
		const guard = compileGuard(shape)
		const parse = compileParser(shape)

		expect(guard(undefined)).toBe(false)
		expect(parse(undefined)).toBeUndefined()
	})

	it('`oneOfShape` rejects a value matching more than one variant (exactly-one semantics)', () => {
		const guard = compileGuard(oneOfShape(numberShape(), integerShape()))
		// 3 is guard-valid against BOTH numberShape and integerShape — the emitted
		// JSON Schema `oneOf` requires EXACTLY one match, so the compiled guard
		// must reject it even though unionShape's anyOf semantics would accept it.
		expect(guard(3)).toBe(false)
		expect(guard(3.5)).toBe(true) // matches numberShape only
		expect(guard('x')).toBe(false) // matches neither
	})

	it('`raw` accepts defined values and stays total on adversarial input', () => {
		expect(compileGuard(rawShape({}))(Symbol('x'))).toBe(true)
		const guard = compileGuard(objectShape({ name: stringShape() }))
		expect(() => guard(null)).not.toThrow()
		expect(guard(null)).toBe(false)
	})

	it('keeps an open object guard total on hostile keys without pollution', () => {
		const guard = compileGuard(recordShape(integerShape()))
		const parse = compileParser(recordShape(integerShape()))
		const fromJSON: unknown = JSON.parse('{"__proto__":1}')
		// The '__proto__' key is validated like any other own key (value 1 passes
		// integerShape) — no throw, and guard/parse agree.
		expect(() => guard(fromJSON)).not.toThrow()
		expect(guard(fromJSON)).toBe(true)
		expect(parse(fromJSON)).not.toBeUndefined()
		// Object.prototype itself must be untouched by the walk.
		expect(Object.getPrototypeOf({})).toBe(Object.prototype)

		// 'constructor' is likewise another own key — its value ('x') fails
		// integerShape, so the object is rejected, not treated specially.
		expect(guard({ constructor: 'x' })).toBe(false)
		expect(parse({ constructor: 'x' })).toBeUndefined()

		// A throwing getter remains false for the total guard, while the parser
		// distinguishes unreadability from an honest invalid result.
		const hostile: Record<string, unknown> = {}
		Object.defineProperty(hostile, 'bad', {
			enumerable: true,
			get() {
				throw new Error('hostile getter')
			},
		})
		expect(() => guard(hostile)).not.toThrow()
		expect(guard(hostile)).toBe(false)
		const error = captureContractError(() => parse(hostile))
		expect(error.code).toBe('structure')
		// The compiled object parser owns this refusal: it no longer routes through
		// `parseRecord`, whose eager whole-record probe read keys the shape drops.
		expect(error.message).toBe('compileParser: object could not be read')
	})

	it('agrees between open object guard and parse that a __proto__ own key round-trips faithfully', () => {
		const parse = compileParser(recordShape(integerShape()))
		const fromJSON: unknown = JSON.parse('{"__proto__":5}')
		const parsed = parse(fromJSON)
		expect(isRecord(parsed)).toBe(true)
		const record = isRecord(parsed) ? parsed : {}
		expect(Object.hasOwn(record, '__proto__')).toBe(true)
		expect(record['__proto__']).toBe(5)
		expect(JSON.stringify(record)).toBe('{"__proto__":5}')
	})

	it('shares the own-enumerable-string property view across compiled object artifacts', () => {
		const shape = objectShape({ x: booleanShape() }, { additionalProperties: true })
		const value = createNonEnumerableRecord('x', 'bad')
		const guard = compileGuard(shape)
		const parse = compileParser(shape)

		expect(guard(value)).toBe(false)
		expect(parse(value)).toBeUndefined()
		expect(compileReporter(shape, value)).toEqual([
			{ reason: 'missing', path: ['x'], expected: 'boolean' },
		])
	})

	it('round-trips a __proto__-keyed object through schema, guard, parser, and generator', () => {
		const properties: Record<string, ContractShape> = Object.create(null)
		properties['__proto__'] = literalShape(['safe'])
		const shape = objectShape(properties)
		const schema = compileSchema(shape)
		const guard = compileGuard(shape)
		const parse = compileParser(shape)
		const generated = compileGenerator(shape, seededRandom(1))
		const input: unknown = JSON.parse('{"__proto__":"safe"}')

		expect(Object.hasOwn(schema.properties ?? {}, '__proto__')).toBe(true)
		expect(guard(input)).toBe(true)
		expect(parse(input)).toEqual(input)
		expect(Object.hasOwn(generated, '__proto__')).toBe(true)
		expect(guard(generated)).toBe(true)
	})

	it('refuses a closed object that holds a non-enumerable or symbol member', () => {
		const guard = compileGuard(objectShape({ id: stringShape() }))
		const marked = Object.defineProperty({ id: 'a', [Symbol('marker')]: 1 }, 'hidden', {
			value: 1,
			enumerable: false,
		})

		expect(guard(marked)).toBe(false)
		expect(guard(createNonEnumerableRecord('id', 'a'))).toBe(false)
		expect(compileGuard(objectShape({ constructor: rawShape({}) }))({})).toBe(false)
	})
})

describe('compileGuard — a discriminated union', () => {
	const count = objectShape({ operation: literalShape(['count']), limit: integerShape() })
	const find = objectShape({ operation: literalShape(['find']), text: stringShape() })
	// The own descriptor names `count`, while a read of the member yields `find`.
	const divergent = new Proxy(
		{ operation: 'find', text: 'needle' },
		{
			getOwnPropertyDescriptor(target, key) {
				const descriptor = Reflect.getOwnPropertyDescriptor(target, key)
				return key === 'operation' && descriptor !== undefined
					? { ...descriptor, value: 'count' }
					: descriptor
			},
		},
	)

	it('answers a discriminated union from the arm its discriminant names', () => {
		const guard = compileGuard(unionShape(count, find))

		expect(guard({ operation: 'count', limit: 3 })).toBe(true)
		expect(guard({ operation: 'find', text: 'needle' })).toBe(true)
		expect(guard({ operation: 'count', text: 'needle' })).toBe(false)
		expect(guard(divergent)).toBe(false)
	})

	it('agrees on every door for a unionShape value whose discriminant descriptor and read differ', () => {
		const contract = createContract(unionShape(count, find))
		const named = createContract(count)

		expect(contract.is(divergent)).toBe(false)
		expect(contract.parse(divergent)).toBeUndefined()
		expect(contract.audit(divergent)).not.toEqual([])
		expect(contract.audit(divergent)).toEqual(named.audit(divergent))
		expect(contract.explain(divergent)).not.toEqual([])
		expect(contract.explain(divergent)).toEqual(named.explain(divergent))
	})

	it('agrees on every door for a oneOfShape value whose discriminant descriptor and read differ', () => {
		const contract = createContract(oneOfShape(count, find))
		const named = createContract(count)

		expect(contract.is(divergent)).toBe(false)
		expect(contract.parse(divergent)).toBeUndefined()
		expect(contract.audit(divergent)).not.toEqual([])
		expect(contract.audit(divergent)).toEqual(named.audit(divergent))
		expect(contract.explain(divergent)).not.toEqual([])
		expect(contract.explain(divergent)).toEqual(named.explain(divergent))
	})

	it('answers as every arm in declaration order over data, accessor, and throwing discriminants', () => {
		const random = seededRandom(17)
		const operations = ['count', 'find', 'other']
		const arms = [compileGuard(count), compileGuard(find)]
		const anyOf = compileGuard(unionShape(count, find))
		const oneOf = compileGuard(oneOfShape(count, find))
		// Each maker builds a fresh record per call, because an accessor discriminant counts its reads.
		const makers = Array.from({ length: 256 }, (_entry, index) => {
			const named = operations[readPick(random, operations.length)]
			const later = operations[readPick(random, operations.length)]
			const members = {
				...(random() < 0.6 ? { limit: random() < 0.5 ? 3 : 'many' } : {}),
				...(random() < 0.6 ? { text: random() < 0.5 ? 'needle' : 7 } : {}),
			}
			const thrown = random() < 0.5 ? 'limit' : 'text'
			const form = index % 4
			return () => {
				const reads = new ObservationCounter()
				if (form === 0) return { operation: named, ...members }
				if (form === 1) {
					return Object.defineProperties(
						{ ...members },
						{
							operation: {
								get: () => (reads.increment() === 1 ? named : later),
								enumerable: true,
							},
						},
					)
				}
				if (form === 2) {
					return Object.defineProperties(
						{ ...members },
						{ operation: { get: throwHostileAccess, enumerable: true } },
					)
				}
				return Object.defineProperties(
					{ operation: named, ...members },
					{ [thrown]: { get: throwHostileAccess, enumerable: true } },
				)
			}
		})
		const rows = makers.map((make) => {
			const [union, every, exclusive, exactly] = Array.from({ length: 4 }, make)
			return {
				union: anyOf(union),
				every: arms.some((guard) => guard(every)),
				exclusive: oneOf(exclusive),
				exactly: arms.filter((guard) => guard(exactly)).length === 1,
			}
		})

		expect(rows.map(({ union }) => union)).toEqual(rows.map(({ every }) => every))
		expect(rows.map(({ exclusive }) => exclusive)).toEqual(rows.map(({ exactly }) => exactly))
		expect(new Set(rows.map(({ union }) => union))).toEqual(new Set([true, false]))
		expect(new Set(rows.map(({ exclusive }) => exclusive))).toEqual(new Set([true, false]))
	})
})

describe('compiled objects — members outside the enumerable view', () => {
	const shape = objectShape({
		id: stringShape(),
		rank: integerShape(),
		note: optionalShape(stringShape()),
	})

	it('refuses a closed object by every own member, enumerable or not', () => {
		const guard = compileGuard(shape)
		expect(guard({ id: 'a', rank: 1, note: 'n' })).toBe(true)
		expect(guard(Object.defineProperty({ id: 'a', rank: 1 }, 'secret', { value: 1 }))).toBe(false)
		expect(guard(Object.defineProperty({ id: 'a', rank: 1 }, 'note', { value: 'n' }))).toBe(false)
		expect(guard(Object.defineProperty({ rank: 1 }, 'id', { value: 'a' }))).toBe(false)
		expect(guard({ id: 'a', rank: 1, [Symbol('tag')]: 1 })).toBe(false)
		expect(guard({ id: 'a', rank: 1 })).toBe(true)
	})

	it('refuses a hidden or symbol member under a tail shape and admits both under an open one', () => {
		const tail = createContract(recordShape(integerShape()))
		const open = createContract(objectShape({ a: integerShape() }, { additionalProperties: true }))
		for (const value of [
			Object.defineProperty({ a: 1 }, 'b', { value: 2 }),
			{ a: 1, [Symbol('tag')]: 2 },
		]) {
			expect(tail.is(value)).toBe(false)
			expect(open.is(value)).toBe(true)
			expect(open.audit(value)).toEqual([])
		}
		expect(tail.is({ a: 1, b: 2 })).toBe(true)
	})

	it('refuses a key a Proxy lists with no descriptor and reports it as extra', () => {
		const contract = createContract(shape)
		const ghost = new Proxy({ id: 'a', rank: 1 }, { ownKeys: () => ['id', 'rank', 'ghost'] })
		expect(contract.is(ghost)).toBe(false)
		expect(contract.audit(ghost)).toEqual([{ reason: 'extra', path: ['ghost'] }])
	})

	it('admits a hidden member through the open arm of a oneOf', () => {
		const contract = createContract(
			oneOfShape(
				objectShape({ id: stringShape() }),
				objectShape({ id: stringShape() }, { additionalProperties: true }),
			),
		)
		const value = Object.defineProperty({ id: 'a' }, 'h', { value: 1 })
		expect(contract.is(value)).toBe(true)
		expect(contract.parse(value)).toBe(value)
		expect(contract.audit(value)).toEqual([])
	})

	it('reports an undeclared hidden member as extra and a declared one as hidden alone', () => {
		const contract = createContract(shape)
		expect(
			contract.audit(Object.defineProperty({ id: 'a', rank: 1 }, 'secret', { value: 1 })),
		).toEqual([{ reason: 'extra', path: ['secret'] }])
		expect(
			contract.audit(Object.defineProperty({ id: 'a', rank: 1 }, 'note', { value: 'n' })),
		).toEqual([{ reason: 'hidden', path: ['note'] }])
		expect(contract.audit(Object.defineProperty({ rank: 1 }, 'id', { value: 7 }))).toEqual([
			{ reason: 'hidden', path: ['id'] },
		])
		expect(contract.explain(Object.defineProperty({ rank: 1 }, 'id', { value: 7 }))).toEqual([
			{ reason: 'missing', path: ['id'], expected: 'string' },
		])
	})

	it('reports each symbol key at the object with its preview', () => {
		const contract = createContract(shape)
		expect(contract.audit({ id: 'a', rank: 1, [Symbol('tag')]: 1 })).toEqual([
			{ reason: 'extra', path: [], symbol: 'Symbol(tag)' },
		])
		expect(contract.audit({ id: 'a', rank: 1, [Symbol('tag')]: 1, [Symbol('tag')]: 2 })).toEqual([
			{ reason: 'extra', path: [], symbol: 'Symbol(tag)' },
			{ reason: 'extra', path: [], symbol: 'Symbol(tag)' },
		])
		expect(contract.audit({ id: 'a', rank: 1, 'Symbol(tag)': 1 })).toEqual([
			{ reason: 'extra', path: ['Symbol(tag)'] },
		])
		expect(
			createContract(objectShape({ row: shape })).audit({
				row: { id: 'a', rank: 1, [Symbol('tag')]: 1 },
			}),
		).toEqual([{ reason: 'extra', path: ['row'], symbol: 'Symbol(tag)' }])
	})

	it('reports a hidden member under a tail shape without reading it', () => {
		const contract = createContract(recordShape(integerShape()))
		expect(contract.audit(Object.defineProperty({ a: 1 }, 'b', { value: 2 }))).toEqual([
			{ reason: 'hidden', path: ['b'] },
		])
		const reads = createRecorder<[key: string]>()
		const accessor = Object.defineProperty({ a: 1 }, 'b', {
			get: () => {
				reads.handler('b')
				return 2
			},
		})
		expect(contract.audit(accessor)).toEqual([{ reason: 'hidden', path: ['b'] }])
		expect(contract.is(accessor)).toBe(false)
		expect(reads.calls).toEqual([])
	})

	it('keeps audit empty exactly where the guard accepts', () => {
		const tail = recordShape(integerShape())
		for (const [declaration, value] of [
			[shape, { id: 'a', rank: 1 }],
			[shape, Object.defineProperty({ id: 'a', rank: 1 }, 'secret', { value: 1 })],
			[shape, Object.defineProperty({ rank: 1 }, 'id', { value: 'a' })],
			[shape, { id: 'a', rank: 1, [Symbol('tag')]: 1 }],
			[tail, Object.defineProperty({ a: 1 }, 'b', { value: 2 })],
			[tail, { a: 1, [Symbol('tag')]: 2 }],
			[tail, { a: 1 }],
		] as const) {
			const contract = createContract(declaration)
			expect(contract.audit(value).length === 0).toBe(contract.is(value))
		}
	})
})

describe('compiled arrays — own keys outside the index view', () => {
	it('refuses an array that carries an own key other than an index or length', () => {
		const guard = compileGuard(arrayShape(stringShape()))
		const bounded = compileGuard(arrayShape(stringShape(), { min: 1, max: 2 }))
		for (const value of [
			Object.assign(['a'], { then: () => {} }),
			Object.defineProperty(['a'], 'note', { value: 'n' }),
			Object.assign(['a'], { [Symbol('s')]: 1 }),
		]) {
			expect(guard(value)).toBe(false)
			expect(bounded(value)).toBe(false)
		}
		expect(guard(['a'])).toBe(true)
		expect(bounded(['a'])).toBe(true)
	})

	it('audits each such string key as extra at that key and a symbol key as extra at the array', () => {
		const contract = createContract(arrayShape(stringShape()))
		expect(contract.audit(Object.assign(['a'], { then: () => {} }))).toEqual([
			{ reason: 'extra', path: ['then'] },
		])
		expect(contract.audit(Object.defineProperty(['a'], 'note', { value: 'n' }))).toEqual([
			{ reason: 'extra', path: ['note'] },
		])
		expect(contract.audit(Object.assign(['a'], { [Symbol('s')]: 1 }))).toEqual([
			{ reason: 'extra', path: [], symbol: 'Symbol(s)' },
		])
		expect(contract.audit(['a'])).toEqual([])
		const nested = createContract(objectShape({ tags: arrayShape(stringShape()) }))
		expect(nested.audit({ tags: Object.assign(['a', 1], { note: 'n' }) })).toEqual([
			{ reason: 'type', path: ['tags', '1'], expected: 'string', received: '1' },
			{ reason: 'extra', path: ['tags', 'note'] },
		])
	})

	it('reports an empty audit exactly when the guard holds', () => {
		const contract = createContract(arrayShape(stringShape()))
		const sparse = ['a', 'b', 'c']
		Reflect.deleteProperty(sparse, '1')
		const reads: string[] = []
		const observed = Object.defineProperties(['a', 'b'], {
			0: {
				get: () => {
					reads[reads.length] = '0'
					return 'a'
				},
				enumerable: true,
			},
			1: {
				get: () => {
					reads[reads.length] = '1'
					return 'b'
				},
				enumerable: true,
			},
		})
		for (const value of [
			['a'],
			Object.assign(['a'], { then: () => {} }),
			Object.defineProperty(['a'], 'note', { value: 'n' }),
			Object.assign(['a'], { [Symbol('s')]: 1 }),
			sparse,
		]) {
			expect(contract.audit(value).length === 0).toBe(contract.is(value))
		}
		expect(contract.is(observed)).toBe(true)
		expect(reads).toEqual(['0', '1'])
		expect(contract.audit(observed)).toEqual([])
		expect(reads).toEqual(['0', '1', '0', '1'])
		const throwing = Object.defineProperty(['a'], '0', {
			get: throwHostileAccess,
			enumerable: true,
		})
		expect(contract.is(throwing)).toBe(false)
		expect(captureContractError(() => contract.audit(throwing)).code).toBe('structure')
	})

	it('bounds an array by the length its one read observed', () => {
		const guard = compileGuard(arrayShape(stringShape(), { max: 1 }))
		const reads: number[] = []
		const drifting = new Proxy(['a'], {
			get(target, key, receiver) {
				if (key !== 'length') return Reflect.get(target, key, receiver)
				reads[reads.length] = reads.length
				return reads.length === 1 ? 1 : 5
			},
		})

		expect(guard(drifting)).toBe(true)
		expect(reads).toEqual([0])
	})
})

describe('compiled closed objects — key plans', () => {
	const shape = objectShape({ id: stringShape(), rank: integerShape() })

	it('reads a learned order in its own order', () => {
		const contract = createContract(shape)
		expect(contract.is({ id: 'a', rank: 1 })).toBe(true)
		const reads = createRecorder<[key: string]>()
		const value = buildReportingRecord(
			[
				['rank', 1],
				['id', 'a'],
			],
			reads.handler,
		)
		expect(contract.is(value)).toBe(true)
		expect(contract.is(value)).toBe(true)
		expect(reads.calls).toEqual([['rank'], ['id'], ['rank'], ['id']])
	})

	it('learns nothing from a refused call', () => {
		const guard = compileGuard(shape)
		expect(guard({ id: 'a' })).toBe(false)
		expect(guard({ id: 'a' })).toBe(false)
		expect(guard({ id: 'a', rank: 'x' })).toBe(false)
		expect(guard({ id: 'a', rank: 'x' })).toBe(false)
	})

	it('reads the same members on a hit as on the first walk, and none past an undeclared key', () => {
		const contract = createContract(
			objectShape({ id: stringShape(), rank: integerShape(), note: optionalShape(stringShape()) }),
		)
		const entries: ReadonlyArray<readonly [string, unknown]> = [
			['id', 'a'],
			['rank', 1],
		]
		const first = createRecorder<[key: string]>()
		expect(contract.is(buildReportingRecord(entries, first.handler))).toBe(true)
		const second = createRecorder<[key: string]>()
		expect(contract.is(buildReportingRecord(entries, second.handler))).toBe(true)
		expect(first.calls).toEqual([['id'], ['rank']])
		expect(second.calls).toEqual(first.calls)
		const refused = createRecorder<[key: string]>()
		const undeclared = buildReportingRecord(
			[
				['id', 'a'],
				['extra', 1],
				['rank', 1],
			],
			refused.handler,
		)
		expect(contract.is(undeclared)).toBe(false)
		expect(refused.calls).toEqual([['id']])
	})

	it('refuses a non-enumerable member beside a learned key order', () => {
		const guard = compileGuard(shape)
		expect(guard({ id: 'a', rank: 1 })).toBe(true)
		const hidden = Object.defineProperty({ id: 'a', rank: 1 }, 'secret', { value: 1 })
		expect(Object.keys(hidden)).toEqual(['id', 'rank'])
		expect(guard(hidden)).toBe(false)
	})

	it('refuses a symbol member beside a learned key order', () => {
		const guard = compileGuard(shape)
		expect(guard({ id: 'a', rank: 1 })).toBe(true)
		const symbol = { id: 'a', rank: 1, [Symbol('tag')]: 1 }
		expect(Object.keys(symbol)).toEqual(['id', 'rank'])
		expect(guard(symbol)).toBe(false)
	})

	it('answers a learned key order through captured array members alone', () => {
		const guard = compileGuard(shape)
		expect(guard({ id: 'a', rank: 1 })).toBe(true)
		const answers = replaceIntrinsic(Array.prototype, 'every', acceptRecognition, () =>
			replaceIntrinsic(Array.prototype, 'findIndex', acceptRecognition, () =>
				replaceIntrinsic(Array.prototype, 'some', acceptRecognition, () => ({
					wrong: guard({ id: 7, rank: 1 }),
					clean: guard({ id: 'a', rank: 1 }),
				})),
			),
		)
		expect(answers).toEqual({ wrong: false, clean: true })
	})

	it('answers each call from its own reads under a learned order', () => {
		const contract = createContract(shape)
		expect(contract.is({ id: 'a', rank: 1 })).toBe(true)
		expect(contract.is({ id: 7, rank: 1 })).toBe(false)
		expect(contract.is({ id: 'a', rank: 'x' })).toBe(false)
		const alternating = createAlternatingRecord()
		expect([contract.is(alternating), contract.is(alternating), contract.is(alternating)]).toEqual([
			true,
			false,
			true,
		])
	})

	it('answers every key order past KEY_PLAN_LIMIT through the full walk', () => {
		const guard = compileGuard(
			objectShape({
				a: integerShape(),
				b: integerShape(),
				c: integerShape(),
				d: optionalShape(integerShape()),
			}),
		)
		const orders = [
			['a', 'b', 'c'],
			['b', 'a', 'c'],
			['c', 'b', 'a'],
			['a', 'c', 'b'],
			['b', 'c', 'a'],
			['c', 'a', 'b'],
			['d', 'a', 'b', 'c'],
		]
		expect(orders.length).toBeGreaterThan(KEY_PLAN_LIMIT)
		for (const order of [...orders, ...orders]) {
			expect(guard(Object.fromEntries(order.map((key) => [key, 1])))).toBe(true)
			expect(guard(Object.fromEntries(order.map((key) => [key, 'x'])))).toBe(false)
		}
	})
})

describe('compileAuditor — strict soundness matrix', () => {
	const shapes: ReadonlyArray<readonly [string, ContractShape]> = [
		...leafShapeVariations(),
		['composite', compositeShape(2)],
	]

	it('agrees between audit emptiness and guard acceptance across every leaf/composite shape and sample', () => {
		const observed = shapes.flatMap(([label, shape]) => {
			const guard = compileGuard(shape)
			return SOUNDNESS_SAMPLE.map((value, index) => {
				const audited = attempt(() => compileAuditor(shape, value))
				if (!audited.success)
					return { refusal: true, uncoded: !isContractError(audited.error), violation: undefined }
				return {
					refusal: false,
					uncoded: false,
					violation:
						(audited.value.length === 0) !== guard(value) ? `${label}@${String(index)}` : undefined,
				}
			})
		})
		const comparisons = observed.filter((result) => !result.refusal).length
		const refusals = observed.filter((result) => result.refusal).length
		const uncoded = observed.filter((result) => result.uncoded).length
		const violations = observed.flatMap((result) =>
			result.violation === undefined ? [] : [result.violation],
		)
		expect(violations).toEqual([])
		expect(uncoded).toBe(0)
		expect(refusals).toBeGreaterThan(0)
		expect(comparisons + refusals).toBe(shapes.length * SOUNDNESS_SAMPLE.length)
	})
})

describe('compileAuditor — object exactness', () => {
	it('reports nested closed-object extras at the offending key without reading the value', () => {
		const shape = objectShape({ nested: objectShape({ id: stringShape() }) })
		const nested: Record<string, unknown> = { id: 'a' }
		Object.defineProperty(nested, 'extra', {
			get() {
				throw new Error('must not read an extra value')
			},
			enumerable: true,
		})

		expect(compileAuditor(shape, { nested })).toEqual([
			{ reason: 'extra', path: ['nested', 'extra'] },
		])
	})

	it('accepts a readable unconstrained extra and adds no fault for it', () => {
		const shape = objectShape({ id: stringShape() }, { additionalProperties: true })
		expect(compileAuditor(shape, { id: 'a', extra: { anything: [1, 2] } })).toEqual([])
		expect(compileGuard(shape)({ id: 'a', extra: { anything: [1, 2] } })).toBe(true)
	})

	it('reads an open object unconstrained extra, because the parser copies it', () => {
		// The carrier of the H9 tier-1 soundness defect, re-pinned. `is`, `audit`
		// and `explain` all certified this value clean while `parse` threw, because
		// only the parser read the extra it copies. `additionalProperties: true`
		// declares an undeclared key unconstrained, not unobserved.
		const shape = objectShape({ id: stringShape() }, { additionalProperties: true })
		const value: Record<string, unknown> = { id: 'a' }
		Object.defineProperty(value, 'extra', {
			get() {
				throw new Error('unreadable unconstrained extra')
			},
			enumerable: true,
		})

		expect(compileGuard(shape)(value)).toBe(false)
		expect(captureContractError(() => compileAuditor(shape, value)).code).toBe('structure')
		expect(compileReporter(shape, value)).not.toEqual([])
		expect(captureContractError(() => compileParser(shape)(value)).code).toBe('structure')
	})

	it('recurses through a shape-valued tail and record shapes', () => {
		const tailed = objectShape(
			{ id: stringShape() },
			{ additionalProperties: integerShape({ min: 0 }) },
		)
		expect(compileAuditor(tailed, { id: 'a', count: 1 })).toEqual([])
		expect(compileAuditor(tailed, { id: 'a', count: -1 })).toEqual([
			{
				reason: 'constraint',
				path: ['count'],
				expected: 'integer',
				constraint: 'min',
				limit: 0,
				received: '-1',
			},
		])

		const record = recordShape(integerShape())
		expect(compileAuditor(record, { first: 1, second: 2 })).toEqual([])
		expect(compileAuditor(record, { first: 1, second: '2' })).toEqual([
			{ reason: 'type', path: ['second'], expected: 'integer', received: '"2"' },
		])
	})
})

describe('compileAuditor — strict coercion delta', () => {
	it('faults every coercive leaf while explain stays clean and parse succeeds', () => {
		const cases: ReadonlyArray<readonly [string, ContractShape, unknown]> = [
			['string-number', stringShape(), 42],
			['number-string', numberShape(), '42'],
			['boolean-word', booleanShape(), 'true'],
			['boolean-digit', booleanShape(), '0'],
			['literal-trim', literalShape(['ready']), ' ready '],
			['array-element', arrayShape(numberShape()), ['1']],
			[
				'nested-field',
				objectShape({ nested: objectShape({ count: numberShape() }) }),
				{
					nested: { count: '1' },
				},
			],
			['optional-inner', objectShape({ count: optionalShape(numberShape()) }), { count: '1' }],
			['nullable-inner', nullableShape(numberShape()), '1'],
		]

		for (const [label, shape, value] of cases) {
			const contract = compileWidenedContract(shape)
			expect([
				label,
				contract.is(value),
				contract.audit(value).length > 0,
				contract.explain(value).length,
				contract.parse(value) !== undefined,
			]).toEqual([label, false, true, 0, true])
		}
	})
})

describe('compileAuditor — strict unions', () => {
	it('`anyOf` reports empty when one strict variant accepts the value', () => {
		const shape = unionShape(
			objectShape({ name: stringShape() }),
			objectShape({ name: stringShape(), count: integerShape() }),
		)
		const value = { name: 'a', count: 1 }

		expect(compileAuditor(shape, value)).toEqual([])
		expect(compileGuard(shape)(value)).toBe(true)
	})

	it('`oneOf` reports empty only for exactly one strict match', () => {
		const exclusive = oneOfShape(stringShape(), booleanShape())
		expect(compileAuditor(exclusive, 'a')).toEqual([])
		expect(compileAuditor(exclusive, 1).length).toBeGreaterThan(0)

		const overlapping = oneOfShape(stringShape(), stringShape({ min: 0 }))
		expect(compileAuditor(overlapping, 'a')).toEqual([{ reason: 'oneOf', path: [], matched: 2 }])
	})

	it('`anyOf` accepts at the first clean variant so a later variant raises no refusal', () => {
		// An object variant probes the prototype before it reads anything, and this
		// value's probe throws. Declared behind a variant that already accepts the
		// value, that probe is never reached: `is` stops at the first accepting
		// variant, and the diagnostic doors make the same stop rather than
		// publishing a refusal for a value the guard calls valid.
		const hostile = createThrowingPrototype(new Error('prototype read'))
		const shape = unionShape(rawShape({ type: 'object' }), objectShape({ b: numberShape() }))

		expect(compileGuard(shape)(hostile)).toBe(true)
		expect(compileParser(shape)(hostile)).toBe(hostile)
		expect(compileAuditor(shape, hostile)).toEqual([])
		expect(compileReporter(shape, hostile)).toEqual([])

		// The gate is non-exclusivity rather than the union: a `oneOf` verdict is
		// the match count over every variant, not the first acceptance, so the same
		// declaration still reaches the same coded refusal.
		const exclusive = oneOfShape(rawShape({ type: 'object' }), objectShape({ b: numberShape() }))
		const error = captureContractError(() => compileAuditor(exclusive, hostile))
		expect(error.code).toBe('structure')
		expect(error.context).toEqual({ path: [], shape: 'object' })
	})

	it('`anyOf` keeps the refusal and the report it publishes when no variant is clean', () => {
		const hostile = createThrowingPrototype(new Error('prototype read'))
		const shape = unionShape(stringShape(), objectShape({ b: numberShape() }))

		expect(compileGuard(shape)(hostile)).toBe(false)
		const error = captureContractError(() => compileAuditor(shape, hostile))
		expect(error.code).toBe('structure')
		expect(error.context).toEqual({ path: [], shape: 'object' })
		expect(compileReporter(shape, hostile)).toEqual([
			{ reason: 'variant', path: [], variants: 2 },
			{ reason: 'type', path: [], expected: 'string', received: 'instance' },
		])
	})
})

describe('compileAuditor — totality and cap', () => {
	it('refuses hostile reads with their container context', () => {
		const shape = objectShape({ value: stringShape() })
		for (const value of [createThrowingGetter(), createHostileKeys(), createRevokedProxy()]) {
			const error = captureContractError(() => compileAuditor(shape, value))
			expect(error.code).toBe('structure')
			expect(error.context).toEqual({ path: [], shape: 'object' })
		}

		const arrayError = captureContractError(() =>
			compileAuditor(arrayShape(stringShape()), createRevokedArrayProxy()),
		)
		expect(arrayError.code).toBe('structure')
		expect(arrayError.context).toEqual({ path: [], shape: 'array' })
	})

	it('bounds native-maximum owned holes without reading source indices', () => {
		const fixture = createNativeMaximumSparseArray<unknown>()
		const faults = compileAuditor(arrayShape(stringShape()), fixture.value)

		expect(faults).toHaveLength(FAULT_LIMIT)
		expect(faults[0]).toEqual({
			reason: 'type',
			path: ['0'],
			expected: 'string',
			received: 'undefined',
		})
		expect(fixture.probes).toEqual([])
	})

	it('reports an honest array as an array when an object shape rejects it', () => {
		expect(compileAuditor(objectShape({}), [])).toEqual([
			{ reason: 'type', path: [], expected: 'object', received: 'array' },
		])
	})

	it('caps non-empty faults at every nesting level without truncating to empty', () => {
		const properties = Object.fromEntries(
			Array.from({ length: FAULT_LIMIT * 2 }, (_, index) => [
				`field${String(index)}`,
				stringShape(),
			]),
		)
		const object = objectShape(properties)
		const array = arrayShape(object)
		const nested = arrayShape(array)

		for (const [shape, value] of [
			[object, {}],
			[array, [{}]],
			[nested, [[{}]]],
		] satisfies ReadonlyArray<readonly [ContractShape, unknown]>) {
			const faults = compileAuditor(shape, value)
			expect(faults.length).toBe(FAULT_LIMIT)
			expect(faults.length).toBeGreaterThan(0)
		}

		const extras = Object.fromEntries(
			Array.from({ length: FAULT_LIMIT * 2 }, (_, index) => [`extra${String(index)}`, index]),
		)
		expect(compileAuditor(objectShape({}), extras).length).toBe(FAULT_LIMIT)
		expect(compileAuditor(arrayShape(stringShape()), ['valid'])).toEqual([])
	})
})

describe('createContract — audit wiring', () => {
	it('delegates audit to the strict auditor independently of explain', () => {
		const shape = objectShape({ count: integerShape() })
		const contract = compileWidenedContract(shape)
		const coercive = { count: '1' }
		const extra = { count: 1, extra: true }

		expect(contract.audit(coercive)).toEqual(compileAuditor(shape, coercive))
		expect(contract.audit(coercive).length).toBeGreaterThan(0)
		expect(contract.explain(coercive)).toEqual([])
		expect(contract.audit(extra)).toEqual([{ reason: 'extra', path: ['extra'] }])
		expect(contract.explain(extra)).toEqual([])
	})
})

describe('null / json compileParser', () => {
	it('`nullShape` acts as an identity on null and returns undefined otherwise', () => {
		const parse = compileParser(nullShape())
		expect(parse(null)).toBeNull()
		expect(parse('null')).toBeUndefined()
		expect(parse(undefined)).toBeUndefined()
	})

	it('`jsonShape` acts as an identity for valid JSON and returns undefined for invalid', () => {
		const parse = compileParser(jsonShape())
		expect(parse({ a: 1 })).toEqual({ a: 1 })
		expect(parse(42)).toBe(42)
		expect(parse(() => 1)).toBeUndefined()
		expect(parse(Number.NaN)).toBeUndefined()
		expect(parse(undefined)).toBeUndefined()
	})
})

describe('compileParser', () => {
	it('refuses failed dense-index reads at the root and through object parsing', () => {
		const hostile = new Proxy([1, 2], {
			get(target, key, receiver) {
				if (key === '1') throw new Error('hostile index')
				return Reflect.get(target, key, receiver)
			},
		})
		const direct = createContract(arrayShape(numberShape()))
		const nested = createContract(objectShape({ values: arrayShape(numberShape()) }))

		for (const callback of Object.freeze([
			() => direct.parse(hostile),
			() => nested.parse({ values: hostile }),
		])) {
			const error = captureContractError(callback)
			expect(error.code).toBe('structure')
			expect(error.message).toBe('compileParser: array could not be read')
			expect(error.context).toEqual({ shape: 'array' })
		}
	})

	it('parses array indices without iteration, while is and audit refuse an own iterator key', () => {
		const iteratorThrow = [1, 2]
		Object.defineProperty(iteratorThrow, Symbol.iterator, {
			value() {
				throw new Error('iterator must not run')
			},
		})
		const divergent = [1, 2, 3]
		Object.defineProperty(divergent, Symbol.iterator, {
			value: () => ['x', 'y', 'z'][Symbol.iterator](),
		})
		const contract = createContract(arrayShape(numberShape()))

		expect(contract.is(iteratorThrow)).toBe(false)
		expect(contract.parse(iteratorThrow)).toEqual([1, 2])
		expect(contract.audit(iteratorThrow)).toEqual([
			{ reason: 'extra', path: [], symbol: 'Symbol(Symbol.iterator)' },
		])
		expect(contract.explain(iteratorThrow)).toEqual([])
		expect(contract.is([1, 2])).toBe(true)
		expect(contract.parse(divergent)).toEqual([1, 2, 3])
		expect(contract.explain(divergent)).toEqual([])
	})

	it('refuses a malformed array length instead of accepting an empty view', () => {
		const hostile = new Proxy([1, 2, 3], {
			get(target, key, receiver) {
				return key === 'length' ? -1 : Reflect.get(target, key, receiver)
			},
		})
		const contract = createContract(arrayShape(numberShape()))

		expect(contract.is(hostile)).toBe(false)
		expect(captureContractError(() => contract.parse(hostile)).code).toBe('structure')
		expect(captureContractError(() => contract.audit(hostile)).code).toBe('structure')
	})

	it('refuses an unreadable json leaf instead of returning honest invalidity', () => {
		const hostile = new Proxy(
			{ value: 1 },
			{
				getOwnPropertyDescriptor() {
					throw new Error('hostile descriptor')
				},
			},
		)
		const error = captureContractError(() => createContract(jsonShape()).parse(hostile))

		expect(error.code).toBe('structure')
		expect(error.message).toBe('parseJSONValue: value could not be read')
		expect(error.context).toEqual({ shape: 'json' })
	})

	it('coerces whole objects and fails on a missing required field', () => {
		const parse = compileParser(objectShape({ name: stringShape(), age: integerShape() }))
		expect(parse({ name: 'Ada', age: '36' })).toEqual({
			name: 'Ada',
			age: 36,
		})
		expect(parse({ name: 'Ada' })).toBeUndefined()
	})

	it('skips absent optional fields and coerces nullable', () => {
		const parse = compileParser(
			objectShape({
				name: stringShape(),
				bio: optionalShape(stringShape()),
			}),
		)
		expect(parse({ name: 'Ada' })).toEqual({ name: 'Ada' })
		expect(compileParser(nullableShape(integerShape()))(null)).toBeNull()
		expect(compileParser(nullableShape(integerShape()))('7')).toBe(7)
	})

	it('`union` returns the first variant that both parses and guards', () => {
		const parse = compileParser(unionShape(integerShape(), stringShape()))
		// '36' is already guard-valid as a string (clause A), so it is returned
		// unchanged rather than coerced by the integer variant.
		expect(parse('36')).toBe('36')
		expect(parse('hello')).toBe('hello')
	})

	it('`union` returns a guard-valid value unchanged rather than coerced by an earlier variant', () => {
		const parse = compileParser(unionShape(stringShape(), integerShape()))
		expect(parse(37)).toBe(37) // guard-valid through the integer variant — not coerced to '37'
		expect(parse('37')).toBe('37') // already guard-valid through the string variant — unchanged
		expect(parse(true)).toBeUndefined() // guard-invalid against every variant
	})

	it('`oneOfShape` rejects an input matching more than one variant', () => {
		const parse = compileParser(oneOfShape(numberShape(), integerShape()))
		expect(parse(3)).toBeUndefined() // matches both variants — ambiguous, rejected
		expect(parse(3.5)).toBe(3.5) // matches numberShape only
		expect(parse('x')).toBeUndefined() // matches neither
	})

	it('`union` returns a guard-valid object by reference through the identity pass', () => {
		const parse = compileParser(
			unionShape(
				objectShape({ name: stringShape() }),
				objectShape({ name: stringShape(), age: integerShape() }),
			),
		)
		const input = { name: 'Ada', age: 36 }
		expect(parse(input)).toBe(input)
	})

	it('enforces string length + pattern refinements (rejects out-of-bounds)', () => {
		const parse = compileParser(stringShape({ min: 1, max: 3, pattern: /^a+$/ }))
		expect(parse('aa')).toBe('aa') // in-bounds
		expect(parse('')).toBeUndefined() // empty under min:1
		expect(parse('aaaa')).toBeUndefined() // over max:3
		expect(parse('xy')).toBeUndefined() // pattern miss
	})

	it('enforces number bounds, even on a coerced numeric string', () => {
		const parse = compileParser(integerShape({ min: 1, max: 5 }))
		expect(parse(3)).toBe(3) // in-bounds
		expect(parse('4')).toBe(4) // coerced and in-bounds
		expect(parse(0)).toBeUndefined() // under min:1
		expect(parse(6)).toBeUndefined() // over max:5
		expect(parse('0')).toBeUndefined() // coerces, then fails min:1
	})

	it('enforces array length bounds after coercing elements', () => {
		const parse = compileParser(arrayShape(integerShape(), { min: 1, max: 2 }))
		expect(parse(['1', '2'])).toEqual([1, 2]) // coerces + in-bounds
		expect(parse([])).toBeUndefined() // under min:1
		expect(parse([1, 2, 3])).toBeUndefined() // over max:2
	})

	it('enforces a refinement on a leaf nested inside an object', () => {
		const parse = compileParser(
			objectShape({
				name: stringShape({ min: 1 }),
				age: integerShape({ min: 0 }),
			}),
		)
		expect(parse({ name: 'Ada', age: '36' })).toEqual({
			name: 'Ada',
			age: 36,
		})
		expect(parse({ name: '', age: 36 })).toBeUndefined() // name under min:1
		expect(parse({ name: 'Ada', age: -1 })).toBeUndefined() // age under min:0
	})

	// Parse↔guard soundness for REFINED leaves, per `.claude/rules/patterns.md`
	// § Validation and contracts: the compiled guard and
	// parser are derived from one combinator source (`stringOf` / `boundsOf`), so every non-`undefined` parse
	// must satisfy the guard — refinements included. (Clause B of soundness; the
	// compiler intentionally rebuilds containers to coerce contents, so the leaf
	// parsers' by-identity clause A does not apply to compiled array/object parsers —
	// hence the focused B-only check rather than `soundnessViolations`.) Violations
	// are gathered into one array and asserted empty (no conditional `expect`).
	it('satisfies the guard for every non-undefined compiled parse of refined leaves', () => {
		const shapes = [
			stringShape({ min: 2, max: 4, pattern: /^[a-z]+$/ }),
			numberShape({ min: -1, max: 1 }),
			integerShape({ min: 0, max: 10 }),
			arrayShape(integerShape(), { min: 1, max: 2 }),
			objectShape({
				tag: stringShape({ min: 1 }),
				score: integerShape({ min: 0, max: 100 }),
			}),
		]
		const violations: string[] = []
		for (const [shapeIndex, shape] of shapes.entries()) {
			const parse = compileParser(shape)
			const guard = compileGuard(shape)
			violations.push(
				...iterateIndices(() => SOUNDNESS_SAMPLE.length).flatMap((index) => {
					const outcome = attempt(() => parse(SOUNDNESS_SAMPLE[index]))
					return !outcome.success
						? isContractError(outcome.error)
							? []
							: [`raw@shape${shapeIndex}@${index}`]
						: outcome.value !== undefined && !guard(outcome.value)
							? [`shape${shapeIndex}@${index}`]
							: []
				}),
			)
		}
		expect(violations).toEqual([])
	})

	it('round-trips an in-bounds value through createContract.parse and is', () => {
		const contract = createContract(
			objectShape({
				name: stringShape({ min: 1, max: 5 }),
				age: integerShape({ min: 0 }),
			}),
		)
		const parsed = contract.parse({ name: 'Ada', age: '36' })
		expect(parsed).toEqual({ name: 'Ada', age: 36 })
		expect(parsed !== undefined && contract.is(parsed)).toBe(true)
		// An out-of-bounds field makes the whole contract parse fail.
		expect(contract.parse({ name: '', age: 36 })).toBeUndefined()
	})
})

describe('compileReporter — soundness matrix', () => {
	const shapes: ReadonlyArray<readonly [string, ContractShape]> = [
		...leafShapeVariations(),
		['composite', compositeShape(2)],
	]

	it('agrees between empty explain faults and defined parse across the readable sample corpus', () => {
		const violations: string[] = []
		for (const [label, shape] of shapes) {
			const parse = compileParser(shape)
			violations.push(
				...iterateIndices(() => SOUNDNESS_SAMPLE.length).flatMap((index) => {
					const value = SOUNDNESS_SAMPLE[index]
					const empty = compileReporter(shape, value).length === 0
					const outcome = attempt(() => parse(value))
					return !outcome.success
						? isContractError(outcome.error)
							? []
							: [`raw@${label}@${index}`]
						: empty !== (outcome.value !== undefined)
							? [`${label}@${index}`]
							: []
				}),
			)
		}
		expect(violations).toEqual([])
	})
})

describe('compileReporter — object faults', () => {
	it('reports a nested deep path for a failing nested-object leaf', () => {
		const shape = objectShape({
			profile: objectShape({ name: stringShape({ min: 1 }) }),
		})
		const faults = compileReporter(shape, { profile: { name: '' } })
		expect(faults).toEqual([
			{
				reason: 'constraint',
				path: ['profile', 'name'],
				expected: 'string',
				constraint: 'min',
				limit: 1,
				received: '""',
			},
		])
	})

	it('reports one missing fault per absent required key', () => {
		const shape = objectShape({ name: stringShape(), age: integerShape() })
		const faults = compileReporter(shape, {})
		expect(faults).toEqual([
			{ reason: 'missing', path: ['name'], expected: 'string' },
			{ reason: 'missing', path: ['age'], expected: 'integer' },
		])
	})

	it('produces no fault for an absent optional key', () => {
		const shape = objectShape({ bio: optionalShape(stringShape()) })
		expect(compileReporter(shape, {})).toEqual([])
	})

	it('reports per-key faults for a record shape', () => {
		const shape = recordShape(integerShape({ min: 0 }))
		const faults = compileReporter(shape, { a: -1, b: 'x', c: 5 })
		expect(faults).toEqual([
			{
				reason: 'constraint',
				path: ['a'],
				expected: 'integer',
				constraint: 'min',
				limit: 0,
				received: '-1',
			},
			{ reason: 'type', path: ['b'], expected: 'integer', received: '"x"' },
		])
	})

	it('never faults on extra keys in a closed object (parse silently drops them)', () => {
		const shape = objectShape({ id: stringShape() })
		const faults = compileReporter(shape, { id: 'a', extra: 1, another: 2 })
		expect(faults).toEqual([])
		expect(compileParser(shape)({ id: 'a', extra: 1 })).toEqual({ id: 'a' })
	})

	it('recurses extras and faults for a constraining additionalProperties shape', () => {
		const shape = objectShape({ id: stringShape() }, { additionalProperties: integerShape() })
		const faults = compileReporter(shape, { id: 'a', extra: 'not-a-number' })
		expect(faults).toEqual([
			{ reason: 'type', path: ['extra'], expected: 'integer', received: '"not-a-number"' },
		])
	})
})

describe('compileReporter — array faults', () => {
	it('reports owned holes without reading native-maximum source indices', () => {
		const fixture = createNativeMaximumSparseArray<unknown>()
		const faults = compileReporter(arrayShape(stringShape()), fixture.value)

		expect(faults).toHaveLength(FAULT_LIMIT)
		expect(faults[0]).toEqual({
			reason: 'type',
			path: ['0'],
			expected: 'string',
			received: 'undefined',
		})
		expect(fixture.probes).toEqual([])
	})

	it('reports per-index faults with the index in the path', () => {
		const shape = arrayShape(stringShape())
		// A finite number coerces to a string (parseString mirrors bidirectional
		// number<->string coercion), so only the genuinely non-coercible entries
		// (a boolean) fault — index 1 ('1' through coercion) stays clean.
		const faults = compileReporter(shape, ['a', 1, 'c', true])
		expect(faults).toEqual([{ reason: 'type', path: ['3'], expected: 'string', received: 'true' }])
	})

	it('reports length constraint faults', () => {
		const shape = arrayShape(stringShape(), { min: 2, max: 3 })
		expect(compileReporter(shape, ['a'])).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'array',
				constraint: 'min',
				limit: 2,
				received: '1',
			},
		])
		expect(compileReporter(shape, ['a', 'b', 'c', 'd'])).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'array',
				constraint: 'max',
				limit: 3,
				received: '4',
			},
		])
	})
})

describe('compileReporter — string constraint faults', () => {
	it('reports min / max / pattern faults with their limits', () => {
		const shape = stringShape({ min: 3, max: 5, pattern: /^[a-z]+$/ })
		expect(compileReporter(shape, 'ab')).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'string',
				constraint: 'min',
				limit: 3,
				received: '"ab"',
			},
		])
		expect(compileReporter(shape, 'abcdef')).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'string',
				constraint: 'max',
				limit: 5,
				received: '"abcdef"',
			},
		])
		expect(compileReporter(shape, 'AB')).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'string',
				constraint: 'min',
				limit: 3,
				received: '"AB"',
			},
			{
				reason: 'constraint',
				path: [],
				expected: 'string',
				constraint: 'pattern',
				limit: '^[a-z]+$',
				received: '"AB"',
			},
		])
	})

	it('reports no fault for a coercible number-as-string (mirrors parse, not is)', () => {
		const shape = stringShape({ min: 1 })
		expect(compileReporter(shape, 42)).toEqual([])
		expect(compileParser(shape)(42)).toBe('42')
	})
})

describe('compiled string leaves — the pattern fault both doors publish', () => {
	it('reports one pattern fault with the same limit and path from both auditor and reporter', () => {
		const shape = stringShape({ pattern: /^[a-z]+$/ })
		const fault = {
			reason: 'constraint',
			path: ['properties', 'name'],
			expected: 'string',
			constraint: 'pattern',
			limit: '^[a-z]+$',
			received: '"A1"',
		}

		expect(compileAuditor(shape, 'A1', ['properties', 'name'])).toEqual([fault])
		expect(compileReporter(shape, 'A1', ['properties', 'name'])).toEqual([fault])
	})

	it('answers every value alike from one compiled plan however many answers came before', () => {
		// The plan reads the declaration's `pattern` accessor once and carries the
		// stateless rebuild into every answer, so a value's report must not depend on
		// which values the same plan answered earlier.
		const contract = createContract(stringShape({ min: 2, pattern: /^[a-z]+$/ }))
		const clean: readonly Fault[] = []
		const dirty = [
			{
				reason: 'constraint',
				path: [],
				expected: 'string',
				constraint: 'pattern',
				limit: '^[a-z]+$',
				received: '"AB"',
			},
		]

		expect(contract.audit('abc')).toEqual(clean)
		expect(contract.audit('AB')).toEqual(dirty)
		expect(contract.audit('abc')).toEqual(clean)
		expect(contract.audit('AB')).toEqual(dirty)
		expect(contract.explain('abc')).toEqual(clean)
		expect(contract.explain('AB')).toEqual(dirty)
		expect(contract.explain('abc')).toEqual(clean)
	})
})

describe('compileReporter — number/integer faults', () => {
	it('reports no fault for a coercible numeric string', () => {
		const shape = integerShape({ min: 0, max: 10 })
		expect(compileReporter(shape, '42' /* out of range but coerces */)).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'integer',
				constraint: 'max',
				limit: 10,
				received: '42',
			},
		])
		expect(compileReporter(integerShape(), '7')).toEqual([])
		expect(compileParser(integerShape())('7')).toBe(7)
	})

	it('reports an integer constraint fault for a fractional value against an integer shape', () => {
		expect(compileReporter(integerShape(), 3.5)).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'integer',
				constraint: 'integer',
				received: '3.5',
			},
		])
	})
})

describe('compileReporter — union / oneOf', () => {
	it('`anyOf` reports empty when any variant matches', () => {
		const shape = unionShape(stringShape(), integerShape())
		expect(compileReporter(shape, 'x')).toEqual([])
		expect(compileReporter(shape, 5)).toEqual([])
	})

	it('`anyOf` reports a variant summary plus the closest variant faults when no variant matches', () => {
		const shape = unionShape(stringShape({ min: 10 }), integerShape({ min: 0 }))
		const faults = compileReporter(shape, -1)
		expect(faults[0]).toEqual({ reason: 'variant', path: [], variants: 2 })
		// The integer variant is closer (a type fault vs. a constraint fault would
		// tie on count here, so this asserts against the actual closest — the
		// number variant, since -1 fails string's type check and integer's min
		// constraint: 1 fault each, ties broken by lowest index — string wins the
		// tie, so its type fault follows.
		expect(faults.length).toBe(2)
	})

	it('`oneOf` reports matched:0 plus the closest variant faults on zero matches', () => {
		const shape = oneOfShape(stringShape({ pattern: /^a/ }), stringShape({ pattern: /^b/ }))
		const faults = compileReporter(shape, 'x')
		expect(faults[0]).toEqual({ reason: 'oneOf', path: [], matched: 0 })
		expect(faults.length).toBeGreaterThan(1)
	})

	it('`oneOf` reports empty on exactly one match', () => {
		const shape = oneOfShape(stringShape({ pattern: /^a/ }), stringShape({ pattern: /^b/ }))
		expect(compileReporter(shape, 'apple')).toEqual([])
	})

	it('`oneOf` reports matched >= 2 alone on two-or-more matches', () => {
		const shape = oneOfShape(stringShape(), stringShape({ min: 0 }))
		expect(compileReporter(shape, 'x')).toEqual([{ reason: 'oneOf', path: [], matched: 2 }])
	})

	it('`anyOf` leaves every later variant plan unrun on a clean variant', () => {
		// The drifting getter answers `1` to its first read and `'drifted'` to
		// every read after, so the value itself records whether a later variant's
		// object plan read it. An empty report proves nothing on its own here,
		// because the pre-short-circuit reporter published the same empty report
		// after running every plan.
		const shape = unionShape(rawShape({ type: 'object' }), objectShape({ value: numberShape() }))
		const drifting = createStatefulGetter()

		expect(compileReporter(shape, drifting)).toEqual([])
		expect(drifting.value).toBe(1)

		// The control sits outside the union population: the same object plan
		// reached directly does read the value, so the assertion preceding it can
		// fail.
		const read = createStatefulGetter()
		expect(compileReporter(objectShape({ value: numberShape() }), read)).toEqual([])
		expect(read.value).toBe('drifted')
	})
})

describe('compileReporter — hostile input containment', () => {
	it('bounds a cyclic object value against a finite shape and JSON.stringify(faults) succeeds', () => {
		const shape = objectShape({ id: stringShape() })
		// The shape tree is finite (never cyclic, per `.claude/rules/patterns.md`
		// § Validation and contracts), so recursion
		// depth follows the SHAPE, not the value — a self-referencing value poses
		// no infinite-recursion risk. `id` is a non-coercible object, so it faults.
		const cyclic: Record<string, unknown> = { id: {} }
		cyclic.self = cyclic
		const faults = compileReporter(shape, cyclic)
		expect(faults).toEqual([
			{ reason: 'type', path: ['id'], expected: 'string', received: 'object' },
		])
		expect(() => JSON.stringify(faults)).not.toThrow()
	})

	it('caps a 5000-element hostile array at FAULT_LIMIT', () => {
		const shape = arrayShape(stringShape())
		// Objects never coerce to a string, so every element faults.
		const hostile = new Array(5000).fill({})
		const faults = compileReporter(shape, hostile)
		expect(faults.length).toBeLessThanOrEqual(64)
		expect(faults.length).toBeGreaterThan(0)
	})

	it('clips a giant string preview', () => {
		const shape = stringShape({ pattern: /^a+$/ })
		const giant = 'b'.repeat(1000)
		const faults = compileReporter(shape, giant)
		expect(faults.length).toBe(1)
		const fault = faults[0]
		expect(fault !== undefined && fault.reason === 'constraint').toBe(true)
		expect(fault?.reason === 'constraint' && fault.received).toBe(`"${'b'.repeat(62)}…`)
	})

	it('contains a throwing Proxy getter — returns faults, never throws', () => {
		const hostile = new Proxy(
			{ id: 'x' },
			{
				get() {
					throw new Error('hostile getter')
				},
			},
		)
		const shape = objectShape({ id: stringShape() })
		expect(() => compileReporter(shape, hostile)).not.toThrow()
		const faults = compileReporter(shape, hostile)
		expect(faults.length).toBeGreaterThan(0)
	})

	it('is deterministic — two runs over the same input produce identical faults', () => {
		const shape = objectShape({
			id: stringShape({ min: 1 }),
			tags: arrayShape(stringShape()),
		})
		const value = { id: '', tags: ['a', 1, 'c'] }
		const first = compileReporter(shape, value)
		const second = compileReporter(shape, value)
		expect(first).toEqual(second)
	})
})

describe('createContract — explain wiring', () => {
	it('accepts a present-but-undefined optional property across explain and parse', () => {
		const shape = objectShape({ bio: optionalShape(stringShape()) })
		const value = { bio: undefined }
		const faults = compileReporter(shape, value)
		const parsed = compileParser(shape)(value)
		expect(faults).toEqual([])
		expect(parsed).toBeDefined()
	})

	it('rejects a present-but-undefined required raw property as missing across explain and parse', () => {
		const shape = objectShape({ k: rawShape({}) })
		const value = { k: undefined }
		const faults = compileReporter(shape, value)
		const parsed = compileParser(shape)(value)
		expect(parsed).toBeUndefined()
		expect(faults.length).toBeGreaterThan(0)
		expect(faults[0]).toMatchObject({ reason: 'missing', path: ['k'] })
	})

	it('reports the parser failure sentinel for top-level raw undefined', () => {
		const shape = rawShape({})

		expect(compileParser(shape)(undefined)).toBeUndefined()
		expect(compileReporter(shape, undefined)).toEqual([
			{ reason: 'type', path: [], expected: 'json', received: 'undefined' },
		])
	})

	it('caps total faults at FAULT_LIMIT even across nested union variant concatenation', () => {
		const wide = objectShape(
			Object.fromEntries(
				Array.from({ length: FAULT_LIMIT }, (_, index) => [
					`f${String(index)}`,
					stringShape({ min: 1 }),
				]),
			),
		)
		const badRecord = Object.fromEntries(
			Array.from({ length: FAULT_LIMIT }, (_, index) => [`f${String(index)}`, '']),
		)
		const shape = unionShape(wide, wide)
		const faults = compileReporter(shape, badRecord)
		expect(faults.length).toBeLessThanOrEqual(FAULT_LIMIT)
	})

	it('delegates explain to compileReporter', () => {
		const shape = objectShape({ name: stringShape({ min: 1 }) })
		const contract = createContract(shape)
		expect(contract.explain({ name: '' })).toEqual(compileReporter(shape, { name: '' }))
		expect(contract.explain({ name: 'Ada' })).toEqual([])
	})

	it('matches empty explain against defined parse on the compiled contract', () => {
		const shape = objectShape({ id: stringShape(), age: integerShape({ min: 0 }) })
		const contract = createContract(shape)
		const good = { id: 'x', age: 5 }
		const bad = { id: 'x', age: -1 }
		expect(contract.explain(good).length === 0).toBe(contract.parse(good) !== undefined)
		expect(contract.explain(bad).length === 0).toBe(contract.parse(bad) !== undefined)
	})
})

describe('Fault reason type', () => {
	it('covers every fault discriminant without a suppression', () => {
		expectTypeOf<Fault['reason']>().toEqualTypeOf<
			'type' | 'missing' | 'constraint' | 'variant' | 'oneOf'
		>()
	})
})

describe('null / json compileGenerator', () => {
	it('`nullShape` always emits null and passes the null guard', () => {
		const guard = compileGuard(nullShape())
		for (const seed of Array.from({ length: 20 }).keys()) {
			const value = compileGenerator(nullShape(), seededRandom(seed))
			expect(value).toBeNull()
			expect(guard(value)).toBe(true)
		}
	})

	it('`jsonShape` always passes the json guard across many seeds', () => {
		const guard = compileGuard(jsonShape())
		for (const seed of Array.from({ length: 30 }).keys()) {
			const value = compileGenerator(jsonShape(), seededRandom(seed))
			expect(guard(value)).toBe(true)
		}
	})

	it('`jsonShape` generates deterministically for a given seed', () => {
		expect(compileGenerator(jsonShape(), seededRandom(99))).toEqual(
			compileGenerator(jsonShape(), seededRandom(99)),
		)
	})
})

describe('compileGenerator', () => {
	it('is deterministic for a given seed', () => {
		const shape = objectShape({
			name: stringShape(),
			age: integerShape({ min: 0, max: 100 }),
		})
		expect(compileGenerator(shape, seededRandom(42))).toEqual(
			compileGenerator(shape, seededRandom(42)),
		)
	})

	it('produces values that satisfy the compiled guard', () => {
		const shape = objectShape({
			name: stringShape({ min: 1 }),
			age: integerShape({ min: 0, max: 120 }),
			role: literalShape(['admin', 'guest']),
			tags: arrayShape(stringShape(), { min: 1, max: 3 }),
		})
		const guard = compileGuard(shape)
		const random = seededRandom(7)
		Array.from({ length: 20 }).forEach(() => {
			expect(guard(compileGenerator(shape, random))).toBe(true)
		})
	})

	it('produces bounded strings that satisfy the compiled guard', () => {
		const shapes = [
			stringShape({ min: 2, max: 4 }),
			stringShape({ max: 6 }),
			stringShape({ min: 0, max: 0 }),
			objectShape({ tag: stringShape({ min: 2, max: 4 }) }),
			arrayShape(stringShape({ min: 2, max: 4 }), { min: 1, max: 3 }),
		]
		for (const shape of shapes) {
			const guard = compileGuard(shape)
			const random = seededRandom(11)
			Array.from({ length: 20 }).forEach(() => {
				expect(guard(compileGenerator(shape, random))).toBe(true)
			})
		}
	})

	it('generates the empty string when min and max are both 0', () => {
		const shape = stringShape({ min: 0, max: 0 })
		expect(compileGenerator(shape, seededRandom(1))).toBe('')
	})

	it('throws on a degenerate empty literal / union (programmer error)', () => {
		expect(() => compileGenerator(literalShape([]), seededRandom(1))).toThrow('at least one value')
		expect(() => compileGenerator(unionShape(), seededRandom(1))).toThrow('at least one variant')
	})

	it('throws on a pattern-constrained string shape it cannot satisfy (programmer error)', () => {
		const shape = stringShape({ min: 4, max: 6, pattern: /^ZZZZZZ$/ })
		expect(() => compileGenerator(shape, seededRandom(1))).toThrow('cannot be auto-generated')
	})

	it('falls back to the default random source when none is supplied', () => {
		const shape = objectShape({
			name: stringShape({ min: 1 }),
			age: integerShape({ min: 0, max: 9 }),
		})
		const guard = compileGuard(shape)
		expect(guard(compileGenerator(shape))).toBe(true)
	})

	it('generates an empty array when max:0 and passes the guard', () => {
		const shape = arrayShape(stringShape(), { max: 0 })
		const guard = compileGuard(shape)
		for (const seed of Array.from({ length: 20 }).keys()) {
			const value = compileGenerator(shape, seededRandom(seed))
			expect(value).toEqual([])
			expect(guard(value)).toBe(true)
		}
	})

	it('generates within a fractional-bounds integer range and passes the guard', () => {
		const shape = integerShape({ min: 2.5, max: 3.4 })
		const guard = compileGuard(shape)
		for (const seed of Array.from({ length: 20 }).keys()) {
			const value = compileGenerator(shape, seededRandom(seed))
			expect(value).toBe(3)
			expect(guard(value)).toBe(true)
		}
	})

	it('honors a one-sided negative maximum across one thousand seeds', () => {
		const shape = numberShape({ max: -1 })
		const guard = compileGuard(shape)
		for (const seed of Array.from({ length: 1000 }).keys()) {
			expect(guard(compileGenerator(shape, seededRandom(seed)))).toBe(true)
		}
	})

	it('draws bounded number and integer values across their effective ranges', () => {
		const number = numberShape({ min: 10, max: 20 })
		const integer = integerShape({ min: 10, max: 20 })

		expect(compileGenerator(number, () => 0)).toBe(10)
		expect(compileGenerator(number, () => 0.5)).toBe(15)
		expect(compileGenerator(integer, () => 0)).toBe(10)
		expect(compileGenerator(integer, () => 0.5)).toBe(15)
	})

	it('generates guard-valid finite values across extreme numeric bounds without overflow', () => {
		const shapes = [
			numberShape({ min: -Number.MAX_VALUE, max: Number.MAX_VALUE }),
			integerShape({ min: -Number.MAX_VALUE, max: Number.MAX_VALUE }),
			numberShape({ min: Number.MAX_VALUE }),
			integerShape({ max: -Number.MAX_VALUE }),
		]

		for (const shape of shapes) {
			const guard = compileGuard(shape)
			const value = compileGenerator(shape, () => 0.5)
			expect(Number.isFinite(value)).toBe(true)
			expect(guard(value)).toBe(true)
		}
	})

	it('uses a span-relative synthetic range for one-sided number and integer bounds', () => {
		const shapes = [numberShape({ min: 500 }), integerShape({ max: -500 })]

		for (const shape of shapes) {
			const first = compileGenerator(shape, () => 0)
			const second = compileGenerator(shape, () => 0.5)
			expect(first).not.toBe(second)
			expect(compileGuard(shape)(first)).toBe(true)
			expect(compileGuard(shape)(second)).toBe(true)
		}
	})

	it('rotates through union and oneOf variants so an ungeneratable first variant cannot starve siblings', () => {
		expect(compileGenerator(unionShape(rawShape({}), literalShape(['ok'])), () => 0)).toBe('ok')
		expect(
			compileGenerator(
				oneOfShape(stringShape({ min: 1, pattern: /^z$/ }), literalShape([1])),
				() => 0,
			),
		).toBe(1)
	})

	it('reports an out-of-range random source distinctly from union exhaustion', () => {
		const error = captureContractError(() =>
			compileGenerator(unionShape(stringShape(), integerShape()), () => 1),
		)

		expect(error.code).toBe('random')
		expect(error.context).toEqual({
			shape: 'union',
			limit: '[0, 1)',
			received: '1',
		})
	})

	it('reports hostile invalid samples through number, union, and contract generators', () => {
		const accesses: PropertyKey[] = []
		const sample = new Proxy(
			{},
			{
				get(target, property, receiver) {
					if (
						property === Symbol.toPrimitive ||
						property === 'valueOf' ||
						property === 'toString'
					) {
						accesses.push(property)
						throw new Error('sample coercion')
					}
					return Reflect.get(target, property, receiver)
				},
			},
		)
		const contract = createContract(numberShape())
		const errors = Object.freeze([
			captureContractError(() =>
				Reflect.apply(compileGenerator, undefined, [numberShape(), () => sample]),
			),
			captureContractError(() =>
				Reflect.apply(compileGenerator, undefined, [
					unionShape(numberShape(), integerShape()),
					() => sample,
				]),
			),
			captureContractError(() => Reflect.apply(contract.generate, contract, [() => sample])),
		])

		expect(errors.map((error) => error.message)).toEqual([
			'drawRandom: the random source must return a value in [0, 1)',
			'drawRandom: the random source must return a value in [0, 1)',
			'drawRandom: the random source must return a value in [0, 1)',
		])
		expect(errors.map((error) => error.code)).toEqual(['random', 'random', 'random'])
		expect(errors.map((error) => error.context)).toEqual([
			{ shape: 'number', limit: '[0, 1)', received: 'object' },
			{ shape: 'union', limit: '[0, 1)', received: 'object' },
			{ shape: 'number', limit: '[0, 1)', received: 'object' },
		])
		expect(accesses).toEqual([])
	})

	it('reports primitive symbols through number, union, and contract generators', () => {
		const calls: string[] = []
		const contract = createContract(numberShape())
		const errors = replaceIntrinsic(
			Symbol.prototype,
			'toString',
			() => {
				calls.push('toString')
				throw new Error('symbol formatting')
			},
			() => [
				captureContractError(() =>
					Reflect.apply(compileGenerator, undefined, [numberShape(), () => Symbol('number')]),
				),
				captureContractError(() =>
					Reflect.apply(compileGenerator, undefined, [
						unionShape(numberShape(), integerShape()),
						() => Symbol('union'),
					]),
				),
				captureContractError(() =>
					Reflect.apply(contract.generate, contract, [() => Symbol('contract')]),
				),
			],
		)

		expect(errors.map((error) => error.message)).toEqual([
			'drawRandom: the random source must return a value in [0, 1)',
			'drawRandom: the random source must return a value in [0, 1)',
			'drawRandom: the random source must return a value in [0, 1)',
		])
		expect(errors.map((error) => error.code)).toEqual(['random', 'random', 'random'])
		expect(errors.map((error) => error.context)).toEqual([
			{ shape: 'number', limit: '[0, 1)', received: 'Symbol(number)' },
			{ shape: 'union', limit: '[0, 1)', received: 'Symbol(union)' },
			{ shape: 'number', limit: '[0, 1)', received: 'Symbol(contract)' },
		])
		expect(errors.every((error) => !Object.hasOwn(error, 'cause'))).toBe(true)
		expect(calls).toEqual([])
	})

	it('propagates one atomic escape-boundary preview through every generator entry', () => {
		const sample = Symbol(`${'x'.repeat(56)}\\tail`)
		const received = preview(sample)
		const contract = createContract(numberShape())
		const errors = Object.freeze([
			captureContractError(() =>
				Reflect.apply(compileGenerator, undefined, [numberShape(), () => sample]),
			),
			captureContractError(() =>
				Reflect.apply(compileGenerator, undefined, [
					unionShape(numberShape(), integerShape()),
					() => sample,
				]),
			),
			captureContractError(() => Reflect.apply(contract.generate, contract, [() => sample])),
		])

		expect(received).toBe(`Symbol(${'x'.repeat(56)}…`)
		expect(received).not.toMatch(/\\…$/)
		expect(errors.map((error) => error.code)).toEqual(['random', 'random', 'random'])
		expect(errors.map((error) => error.context)).toEqual([
			{ shape: 'number', limit: '[0, 1)', received },
			{ shape: 'union', limit: '[0, 1)', received },
			{ shape: 'number', limit: '[0, 1)', received },
		])
		expect(errors.every((error) => !Object.hasOwn(error, 'cause'))).toBe(true)
	})

	it('never retrieves the mutable string iterator through generator entries', () => {
		const calls: string[] = []
		const sample = Symbol('sample')
		const contract = createContract(numberShape())
		const errors = replaceStringIterator(
			() => {
				calls.push('iterator')
				throw Object.freeze({ source: 'string iterator' })
			},
			() => [
				captureContractError(() =>
					Reflect.apply(compileGenerator, undefined, [numberShape(), () => sample]),
				),
				captureContractError(() =>
					Reflect.apply(compileGenerator, undefined, [
						unionShape(numberShape(), integerShape()),
						() => sample,
					]),
				),
				captureContractError(() => Reflect.apply(contract.generate, contract, [() => sample])),
			],
		)

		expect(errors.map((error) => error.code)).toEqual(['random', 'random', 'random'])
		expect(errors.map((error) => error.context?.received)).toEqual([
			'Symbol(sample)',
			'Symbol(sample)',
			'Symbol(sample)',
		])
		expect(calls).toEqual([])
	})

	it('never retrieves a throwing string-slice getter through generator entries', () => {
		const getters = new ObservationCounter()
		const reason = Object.freeze({ source: 'string slice' })
		const sample = Symbol('sample')
		const contract = createContract(numberShape())
		const errors = replaceStringSlice(
			() => {
				getters.increment()
				throw reason
			},
			() => [
				captureContractError(() =>
					Reflect.apply(compileGenerator, undefined, [numberShape(), () => sample]),
				),
				captureContractError(() =>
					Reflect.apply(compileGenerator, undefined, [
						unionShape(numberShape(), integerShape()),
						() => sample,
					]),
				),
				captureContractError(() => Reflect.apply(contract.generate, contract, [() => sample])),
			],
		)

		expect(errors.map((error) => error.code)).toEqual(['random', 'random', 'random'])
		expect(errors.map((error) => error.context)).toEqual([
			{ shape: 'number', limit: '[0, 1)', received: 'Symbol(sample)' },
			{ shape: 'union', limit: '[0, 1)', received: 'Symbol(sample)' },
			{ shape: 'number', limit: '[0, 1)', received: 'Symbol(sample)' },
		])
		expect(errors.every((error) => !Object.hasOwn(error, 'cause'))).toBe(true)
		expect(getters.value).toBe(0)
	})

	it('never calls a hostile string-slice replacement through generator entries', () => {
		const getters = new ObservationCounter()
		const calls = new ObservationCounter()
		const sample = Symbol('sample')
		const contract = createContract(numberShape())
		const errors = replaceStringSlice(
			() => {
				getters.increment()
				return () => {
					calls.increment()
					return '\n'
				}
			},
			() => [
				captureContractError(() =>
					Reflect.apply(compileGenerator, undefined, [numberShape(), () => sample]),
				),
				captureContractError(() =>
					Reflect.apply(compileGenerator, undefined, [
						unionShape(numberShape(), integerShape()),
						() => sample,
					]),
				),
				captureContractError(() => Reflect.apply(contract.generate, contract, [() => sample])),
			],
		)

		expect(errors.map((error) => error.code)).toEqual(['random', 'random', 'random'])
		expect(errors.map((error) => error.context)).toEqual([
			{ shape: 'number', limit: '[0, 1)', received: 'Symbol(sample)' },
			{ shape: 'union', limit: '[0, 1)', received: 'Symbol(sample)' },
			{ shape: 'number', limit: '[0, 1)', received: 'Symbol(sample)' },
		])
		expect(errors.every((error) => !Object.hasOwn(error, 'cause'))).toBe(true)
		expect(getters.value).toBe(0)
		expect(calls.value).toBe(0)
	})

	it('propagates invalid and throwing random samples from inside a union variant', () => {
		const invalidDraw = new ObservationCounter()
		const invalid = captureContractError(() =>
			compileGenerator(unionShape(stringShape(), nullShape()), () => {
				invalidDraw.increment()
				return invalidDraw.value === 1 ? 0 : 1
			}),
		)
		const throwingDraw = new ObservationCounter()
		const throwing = captureContractError(() =>
			compileGenerator(unionShape(stringShape(), nullShape()), () => {
				throwingDraw.increment()
				if (throwingDraw.value > 1) throw new Error('later draw')
				return 0
			}),
		)

		expect(invalid.code).toBe('random')
		expect(invalid.context?.shape).toBe('string')
		expect(throwing.code).toBe('random')
		expect(throwing.context?.shape).toBe('string')
	})

	it('distinguishes shared-gate failures from direct generator failures', () => {
		const generation: readonly ContractShape[] = [
			stringShape({ min: 1, pattern: /^z$/ }),
			rawShape({}),
		]

		for (const shape of generation) {
			const error = captureContractError(() => compileGenerator(shape, () => 0))
			expect(error.code).toBe('generate')
			expect(error.context?.shape).toBe(shape.category)
		}
		const malformed: readonly ContractShape[] = [
			JSON.parse('{"category":"literal","values":[]}'),
			JSON.parse('{"category":"union","variants":[]}'),
		]
		for (const shape of malformed) {
			const error = captureContractError(() => compileGenerator(shape, () => 0))
			expect(error.code).toBe('empty')
			expect(error.context?.shape).toBe(shape.category)
		}
	})

	it('throws generate when no oneOf candidate can satisfy the compiled guard', () => {
		const shape = oneOfShape(literalShape(['same']), literalShape(['same']))

		expect(() => compileGenerator(shape, seededRandom(1))).toThrow(ContractError)
		const error = captureContractError(() => compileGenerator(shape, seededRandom(1)))
		expect(isContractError(error)).toBe(true)
		expect(error.code).toBe('generate')
	})

	it('throws on a raw shape (cannot be auto-generated)', () => {
		expect(() => compileGenerator(rawShape({ type: 'string' }), seededRandom(1))).toThrow(
			'compileGenerator: a raw shape embeds an arbitrary JSON Schema and cannot be auto-generated — supply values another way',
		)
	})

	it('generates at least one synthetic entry for an open recordShape and passes its own guard', () => {
		const shape = recordShape(integerShape())
		const guard = compileGuard(shape)
		for (const seed of Array.from({ length: 20 }).keys()) {
			const value = compileGenerator(shape, seededRandom(seed))
			expect(isRecord(value)).toBe(true)
			const record = isRecord(value) ? value : {}
			expect(Object.keys(record).length).toBeGreaterThan(0)
			expect(guard(value)).toBe(true)
		}
	})
})

describe('createContract fail-fast', () => {
	it('throws at creation time for a degenerate shape, not at use', () => {
		expect(() => createContract({ category: 'string', min: 5, max: 1 })).toThrow(
			'validateShape: a string shape has min greater than max',
		)
		expect(() => createContract(JSON.parse('{"category":"union","variants":[]}'))).toThrow(
			'validateShape: a union shape needs at least one variant',
		)
		expect(() => createContract(JSON.parse('{"category":"literal","values":[]}'))).toThrow(
			'validateShape: a literal shape needs at least one value',
		)
		expect(() => createContract(integerShape({ min: 2.5, max: 2.6 }))).toThrow(
			'validateShape: an integer number shape has an empty integer range',
		)
		expect(() => createContract(arrayShape(optionalShape(stringShape())))).toThrow(
			'validateShape: an optional shape may only appear as a direct object-property or interface-member value',
		)
	})
})

describe('createContract', () => {
	it('bundles schema / is / parse / generate from one shape', () => {
		const contract = createContract(
			objectShape({ name: stringShape({ min: 1 }), age: integerShape() }),
		)
		expect(contract.schema).toEqual({
			type: 'object',
			properties: {
				name: { type: 'string', minLength: 1 },
				age: { type: 'integer' },
			},
			required: ['name', 'age'],
			additionalProperties: false,
		})
		expect(contract.is({ name: 'Ada', age: 36 })).toBe(true)
		expect(contract.is({ name: 'Ada', age: 36.5 })).toBe(false)
		expect(contract.parse({ name: 'Ada', age: '36' })).toEqual({
			name: 'Ada',
			age: 36,
		})
		// The generator's output satisfies the contract's own guard.
		expect(contract.is(contract.generate(seededRandom(3)))).toBe(true)
	})

	it('owns one immutable snapshot of a hand-authored mutable shape graph', () => {
		const values: LiteralValue[] = ['stable']
		const items = { category: 'literal', values } satisfies ContractShape
		const array = { category: 'array', items } satisfies ContractShape
		const variants: ContractShape[] = [array]
		const shape: ContractShape = { category: 'union', variants }
		const contract = createContract<ContractShape>(shape)
		const schema = contract.schema

		values[0] = 'drift'
		array.items = { category: 'literal', values: ['drift'] }
		variants[0] = { category: 'number' }

		expect(contract.schema).toBe(schema)
		expect(contract.schema).toEqual({
			anyOf: [{ type: 'array', items: { enum: ['stable'] } }],
		})
		expect(contract.is(['stable'])).toBe(true)
		expect(contract.is(['drift'])).toBe(false)
		expect(contract.parse(['stable'])).toEqual(['stable'])
		expect(contract.parse(['drift'])).toBeUndefined()
		expect(contract.is(contract.generate(seededRandom(4)))).toBe(true)
		expect(contract.generate(seededRandom(4))).toEqual(['stable'])
	})

	it('exposes a deeply frozen schema artifact that cannot drift from compiled behavior', () => {
		const contract = createContract(objectShape({ value: stringShape() }))

		expect(Object.isFrozen(contract.schema)).toBe(true)
		expect(Object.isFrozen(contract.schema.properties)).toBe(true)
		expect(Object.isFrozen(contract.schema.properties?.value)).toBe(true)
		expect(Reflect.set(contract.schema, 'type', 'number')).toBe(false)
		expect(contract.schema.type).toBe('object')
		expect(contract.is({ value: 'stable' })).toBe(true)
	})

	it('carries record-shape inference end-to-end through a compiled contract', () => {
		const c = createContract(recordShape(numberShape()))
		const parsed = c.parse({})
		expect(parsed).toBeDefined()
		const record = parsed ?? {}
		const one: number | undefined = record.k
		expect(one).toBeUndefined()
		expectTypeOf(c.generate).returns.toEqualTypeOf<Readonly<Record<string, number>>>()
	})
})

describe('compiler shape ownership', () => {
	it('owns an unfrozen caller graph at every compiler entry point', () => {
		const values: LiteralValue[] = ['stable']
		const items: ContractShape = { category: 'literal', values }
		const shape: ContractShape = { category: 'array', items }

		const schema = compileSchema(shape)
		const guard = compileGuard(shape)
		const parse = compileParser(shape)
		const generated = compileGenerator(shape, seededRandom(7))
		const faults = compileReporter(shape, ['drift'])

		values[0] = 'drift'

		expect(schema).toEqual({ type: 'array', items: { enum: ['stable'] } })
		expect(guard(['stable'])).toBe(true)
		expect(guard(['drift'])).toBe(false)
		expect(parse(['stable'])).toEqual(['stable'])
		expect(parse(['drift'])).toBeUndefined()
		expect(guard(generated)).toBe(true)
		expect(faults).toHaveLength(1)
	})
})

describe('compileGuard generic inference', () => {
	it('narrows a Guard<Infer<S>> when the shape is a specific literal type', () => {
		const g = compileGuard(objectShape({ name: stringShape() }))
		const x: unknown = { name: 'Ada' }
		expect(g(x)).toBe(true)
		const guarded = g(x) ? x : { name: '' }
		const nm: string = guarded.name
		expect(nm).toBe('Ada')
	})
})

describe('compileParser generic inference', () => {
	it('narrows a Parser<Infer<S>> when the shape is a specific literal type', () => {
		const p = compileParser(recordShape(numberShape()))
		const r = p({})
		const val: Readonly<Record<string, number>> | undefined = r
		expect(val).toBeDefined()
		expectTypeOf(r).toEqualTypeOf<Readonly<Record<string, number>> | undefined>()
	})
})

describe('compileGenerator generic inference', () => {
	it('narrows to Infer<S> when the shape is a specific literal type', () => {
		const gen = compileGenerator(objectShape({ age: integerShape() }))
		const a: number = gen.age
		expect(a).toBeDefined()
	})
})

describe('shape separation registry', () => {
	it('demonstrates every declared parser-versus-guard separation', () => {
		const separations = Object.values(SHAPE_SEPARATIONS).filter(
			(separation) => separation.witness !== undefined,
		)
		for (const separation of separations) {
			const parse = compileParser(separation.shape)
			const guard = compileGuard(separation.shape)

			expect(parse(separation.witness)).not.toBeUndefined()
			expect(guard(separation.witness)).toBe(false)
			expect(compileAuditor(separation.shape, separation.witness).length).toBeGreaterThan(0)
			expect(compileReporter(separation.shape, separation.witness)).toHaveLength(0)
		}
		expect(separations.length).toBe(9)
	})

	it('finds no corpus witness for source-argued coincident domains', () => {
		const separations = Object.values(SHAPE_SEPARATIONS).filter(
			(separation) => separation.witness === undefined,
		)
		const observed = separations.flatMap((separation) => {
			const parse = compileParser(separation.shape)
			const guard = compileGuard(separation.shape)
			const outcomes = SOUNDNESS_SAMPLE.map((value) => {
				const parsed = attempt(() => parse(value))
				if (!parsed.success)
					return { refusal: true, uncoded: !isContractError(parsed.error), witness: false, value }
				return {
					refusal: false,
					uncoded: false,
					witness: parsed.value !== undefined && !guard(value),
					value,
				}
			})
			const witnesses = outcomes
				.filter((outcome) => outcome.witness)
				.map((outcome) => outcome.value)
			expect(witnesses).toEqual([])
			return outcomes
		})
		const refusals = observed.filter((outcome) => outcome.refusal).length
		const uncoded = observed.filter((outcome) => outcome.uncoded).length
		expect(separations.map((separation) => separation.shape.category).sort()).toEqual([
			'function',
			'interface',
			'json',
			'null',
			'raw',
			'shape',
			'undefined',
		])
		expect(uncoded).toBe(0)
		expect(refusals).toBeGreaterThan(0)
	})

	it('validates and compiles representatives for every shape kind', () => {
		expect(Object.keys(SHAPE_SEPARATIONS).sort()).toEqual(
			[
				'array',
				'boolean',
				'function',
				'interface',
				'json',
				'literal',
				'nullable',
				'null',
				'number',
				'object',
				'optional',
				'raw',
				'shape',
				'string',
				'undefined',
				'union',
			].sort(),
		)
		for (const separation of Object.values(SHAPE_SEPARATIONS)) {
			expect(() => validateShape(separation.shape)).not.toThrow()
			expect(() => validateShape(separation.shape)).not.toThrow()
			const schema = compileSchema(separation.shape)
			const guard = compileGuard(separation.shape)
			const parse = compileParser(separation.shape)
			expect(schema).toBeDefined()
			expect(guard).toBeTypeOf('function')
			expect(parse).toBeTypeOf('function')
			expect(compileAuditor(separation.shape, null)).toBeInstanceOf(Array)
			expect(compileReporter(separation.shape, null)).toBeInstanceOf(Array)
		}

		const raw = SHAPE_SEPARATIONS.raw
		const rawGuard = compileGuard(raw.shape)
		const rawParse = compileParser(raw.shape)
		expect(rawGuard(null)).toBe(true)
		expect(rawParse(null)).toBeNull()
		expect(compileAuditor(raw.shape, null)).toHaveLength(0)
		expect(compileReporter(raw.shape, null)).toHaveLength(0)
		const error = captureContractError(() => compileGenerator(raw.shape, seededRandom(7)))
		expect(error.code).toBe('generate')

		const generatedEntries = Object.entries(SHAPE_SEPARATIONS).filter(
			([type]) => type !== 'raw' && type !== 'undefined',
		)
		for (const [, separation] of generatedEntries) {
			const guard = compileGuard(separation.shape)
			const parse = compileParser(separation.shape)
			const generated = compileGenerator(separation.shape, seededRandom(7))
			expect(generated).not.toBeUndefined()
			expect(guard(generated)).toBe(true)
			expect(parse(generated)).not.toBeUndefined()
			expect(compileAuditor(separation.shape, generated)).toHaveLength(0)
			expect(compileReporter(separation.shape, generated)).toHaveLength(0)
		}

		const leaf = SHAPE_SEPARATIONS.undefined.shape
		expect(compileGenerator(leaf, seededRandom(7))).toBeUndefined()
		expect(compileGuard(leaf)(undefined)).toBe(true)
		expect(compileAuditor(leaf, undefined)).toHaveLength(0)
		expect(compileReporter(leaf, undefined)).toHaveLength(0)
	})
})

describe('compiled artifacts answer through unredirectable dispatch', () => {
	// Every compiled artifact reaches the same two organs the sixth round broke:
	// a membership test that decides the published answer, and a publication walk
	// that decides the published value. Each is asked here at the artifact door
	// rather than only at the primitive it was fixed in.
	const shape = objectShape({
		name: stringShape({ min: 1 }),
		age: optionalShape(integerShape({ min: 0 })),
	})

	it('contract.is rejects a non-member literal while Set.prototype.has answers true', () => {
		const contract = createContract(literalShape(['a', 'b']))
		const answers = replaceIntrinsic(Set.prototype, 'has', acceptRecognition, () => ({
			member: contract.is('a'),
			stranger: contract.is('NOT-A-MEMBER'),
		}))

		expect(answers).toEqual({ member: true, stranger: false })
	})

	it('`compileGuard` still rejects an extra and a missing key while Set.prototype.has answers true', () => {
		const guard = compileGuard(shape)
		const answers = replaceIntrinsic(Set.prototype, 'has', acceptRecognition, () => ({
			exact: guard({ name: 'Ada' }),
			extra: guard({ name: 'Ada', ghost: 1 }),
			missing: guard({}),
		}))

		expect(answers).toEqual({ exact: true, extra: false, missing: false })
	})

	it('`compileParser` still refuses a missing required key while Set.prototype.has answers true', () => {
		const parse = compileParser(shape)
		const answers = replaceIntrinsic(Set.prototype, 'has', acceptRecognition, () => ({
			complete: parse({ name: 'Ada' }),
			missing: parse({}),
		}))

		expect(answers).toEqual({ complete: { name: 'Ada' }, missing: undefined })
	})

	it('still faults a missing key in compileReporter and compileAuditor while Set.prototype.has answers true', () => {
		const answers = replaceIntrinsic(Set.prototype, 'has', acceptRecognition, () => ({
			reported: compileReporter(shape, {}),
			audited: compileAuditor(shape, {}),
		}))

		expect(answers.reported).toEqual([{ reason: 'missing', path: ['name'], expected: 'string' }])
		expect(answers.audited).toEqual([{ reason: 'missing', path: ['name'], expected: 'string' }])
	})

	it('`compileGenerator` publishes a coded refusal while Date.now throws', () => {
		// The fifth shape in its purest form: `random = seededRandom(Date.now())`
		// was a DEFAULT PARAMETER, evaluated in the function environment before the
		// first statement of the body, so no at-the-door boundary could reach it at
		// any door count. The read moved into the body and onto the captured clock.
		const sentinel = Object.freeze({ stage: 'date' })
		const thrower = throwSentinel(sentinel)
		const outcome = replaceIntrinsic(Date, 'now', thrower, () =>
			attempt(() => compileGenerator(stringShape())),
		)

		expect(outcome.success).toBe(true)
		expect(typeof (outcome.success ? outcome.value : undefined)).toBe('string')
	})

	it('`contract.generate` publishes a coded refusal while Date.now throws', () => {
		const sentinel = Object.freeze({ stage: 'date' })
		const thrower = throwSentinel(sentinel)
		const contract = createContract(stringShape())
		const outcome = replaceIntrinsic(Date, 'now', thrower, () => attempt(() => contract.generate()))

		expect(outcome.success).toBe(true)
		expect(typeof (outcome.success ? outcome.value : undefined)).toBe('string')
	})

	it('`compileGenerator` publishes a coded refusal while globalThis.Date is foreign', () => {
		const outcome = replaceIntrinsic(
			globalThis,
			'Date',
			() => ({}),
			() => attempt(() => compileGenerator(stringShape())),
		)

		expect(outcome.success).toBe(true)
	})

	it('`compileSchema` publishes its own union while Array.prototype.map lies', () => {
		// `Array.prototype.map = () => ['INJECTED']` made this door SUCCEED and
		// answer `{"anyOf":["INJECTED"]}` — the caller's content inside the
		// package's own published schema.
		const published = replaceIntrinsic(
			Array.prototype,
			'map',
			createMarker.bind(undefined, true),
			() => compileSchema(unionShape(stringShape(), integerShape())),
		)

		expect(published).toEqual({ anyOf: [{ type: 'string' }, { type: 'integer' }] })
	})

	it('`compileReporter` publishes a marker-free diagnostic path while the array iterator injects', () => {
		const outcomes = replaceIntrinsic(Array.prototype, Symbol.iterator, injectMarker, () => ({
			reported: attempt(() => compileReporter(shape, { name: 1 })),
			audited: attempt(() => compileAuditor(shape, { name: 1 })),
		}))

		expect(JSON.stringify(outcomes.reported)).not.toContain('INJECTED')
		expect(JSON.stringify(outcomes.audited)).not.toContain('INJECTED')
		for (const outcome of [outcomes.reported, outcomes.audited].filter(
			(result) => !result.success,
		)) {
			expect(isContractError(outcome.error)).toBe(true)
			if (!isContractError(outcome.error)) throw new Error('Expected ContractError')
			expect(JSON.stringify(outcome.error.context)).not.toContain('INJECTED')
		}
	})

	it('bounds a report through an owned walk while Array.prototype.slice lies', () => {
		const wide = objectShape({ name: stringShape({ min: 1 }) })
		const published = replaceIntrinsic(Array.prototype, 'slice', createEmptyFaults, () =>
			compileReporter(wide, {}),
		)

		expect(published).toEqual([{ reason: 'missing', path: ['name'], expected: 'string' }])
	})
})

describe('four-door agreement (H9 soundness)', () => {
	// `.claude/rules/patterns.md` § Validation and contracts: guard-valid input is
	// never rejected by its parser. The guide adds
	// `audit(v).length === 0 ⟺ is(v)` and `explain(v).length === 0 ⟺ parse(v) !== undefined`.
	// The direction that matters is the false clean: no door may CERTIFY a value
	// another door then refuses.
	it('never certifies an open object whose undeclared key cannot be read', () => {
		const contract = createContract(
			objectShape({ a: stringShape() }, { additionalProperties: true }),
		)
		const value = Object.freeze({
			a: 'x',
			get b(): unknown {
				throw new Error('unreadable extra')
			},
		})

		expect(contract.is(value)).toBe(false)
		expect(captureContractError(() => contract.audit(value)).code).toBe('structure')
		expect(contract.explain(value)).not.toEqual([])
		expect(captureContractError(() => contract.parse(value)).code).toBe('structure')
	})

	it('agrees on a closed object whose dropped extra cannot be read', () => {
		// `parse` used to route through `parseRecord`, whose eager whole-record
		// probe read a key the shape drops, so `explain` published the empty report
		// — its documented "parse will succeed" signal — while `parse` threw.
		const contract = createContract(objectShape({}))
		const value = Object.freeze({
			get a(): unknown {
				throw new Error('unreadable extra')
			},
		})

		expect(contract.is(value)).toBe(false)
		expect(contract.audit(value)).toEqual([{ reason: 'extra', path: ['a'] }])
		expect(contract.explain(value)).toEqual([])
		expect(contract.parse(value)).toEqual({})
	})

	it('gives one jsonShape verdict for one document, at every call position and depth', () => {
		// `matchesJSONValue` was the only recursive walk left in the package, so the
		// REMAINING CALL STACK decided the answer: the same readable 3,737-deep
		// document answered true at a root call site and false as a nested field,
		// and past ~4k `parse` republished the resulting RangeError as
		// `parseJSONValue: value could not be read` for a value every read of which
		// succeeded.
		const payload = Array.from({ length: 5_000 }).reduce<unknown>((a) => ({ a }), 1)

		const flat = createContract(jsonShape())
		expect(flat.is(payload)).toBe(true)
		expect(flat.audit(payload)).toEqual([])
		expect(flat.explain(payload)).toEqual([])
		expect(flat.parse(payload)).toBe(payload)

		const nested = Array.from({ length: 400 }).reduce<ContractShape>(
			(a) => objectShape({ a }),
			jsonShape(),
		)
		const wrapped = Array.from({ length: 400 }).reduce<unknown>((a) => ({ a }), payload)
		const deep = createContract(nested)
		expect(deep.is(wrapped)).toBe(true)
		expect(deep.audit(wrapped)).toEqual([])
		expect(deep.explain(wrapped)).toEqual([])
		expect(deep.parse(wrapped)).not.toBeUndefined()

		// Control: an honestly invalid deep document is still refused as invalid,
		// not as unreadable, at both call positions.
		const invalid = Array.from({ length: 5_000 }).reduce<unknown>((a) => ({ a }), Number.NaN)
		expect(flat.is(invalid)).toBe(false)
		expect(flat.parse(invalid)).toBeUndefined()
		expect(flat.explain(invalid)).toEqual([
			{ reason: 'type', path: [], expected: 'json', received: 'object' },
		])
	})
})

describe('four-door agreement — the whole matrix (H9)', () => {
	// The instrument that settled the tier-1 findings, adopted as a gate. It sweeps
	// every shape category against every sample and asks the only question that
	// matters for soundness: may any door CERTIFY a value another door refuses?
	const shapes: ReadonlyArray<readonly [string, ContractShape]> = [
		...leafShapeVariations(),
		['composite', compositeShape(2)],
		['object:closed', objectShape({ a: stringShape() })],
		['object:open', objectShape({ a: stringShape() }, { additionalProperties: true })],
		['object:tail', objectShape({ a: stringShape() }, { additionalProperties: integerShape() })],
		['object:empty', objectShape({})],
		['record', recordShape(integerShape())],
		['array', arrayShape(stringShape())],
		['union', unionShape(stringShape(), integerShape())],
		['oneOf', oneOfShape(stringShape(), booleanShape())],
		['nullable', nullableShape(stringShape())],
		['raw', rawShape({ type: 'string' })],
		['json', jsonShape()],
	]

	it('lets no door certify a value another door refuses, across every shape category', () => {
		const violations: string[] = []
		for (const [label, shape] of shapes) {
			for (const entry of findAgreementViolations(shape, undefined)) {
				violations[violations.length] = `${label}: ${entry}`
			}
		}
		expect(violations).toEqual([])
	})

	it('reports violations when the doors genuinely disagree (negative control)', () => {
		// The control this checker is worthless without: pairing one shape's report
		// with another shape's guard must produce findings under the same run, or an
		// empty verdict above would mean only that nothing was compared.
		expect(
			findAgreementViolations(objectShape({ a: stringShape() }), compileGuard(integerShape())),
		).not.toEqual([])
	})

	it('reports violations for a certifying door this package never compiled (outside-the-rule control)', () => {
		// The control above is drawn from INSIDE the checker's membership rule —
		// "an artifact this package compiled from some valid declaration" — so it
		// proves only that the checker discriminates among compiled artifacts. It
		// says nothing about a certifying door the rule does not describe. This one
		// is drawn from outside it: a hand-written total guard that certifies
		// everything and was never compiled from a declaration at all. The checker
		// must still find it, or its clean verdict above would mean only that
		// compiled artifacts agree with compiled artifacts.
		//
		// The assertion names the violation CLASS rather than asking for any
		// finding. `not.toEqual([])` alone did not bind this claim: a door
		// certifying NOTHING also produces findings here, because any foreign guard
		// disagrees with the compiled auditor somewhere, so the empty-check passed
		// in both directions and measured disagreement rather than certification.
		const certifyEverything = acceptValue
		const certified = findAgreementViolations(objectShape({ a: stringShape() }), certifyEverything)

		expect(certified.some((entry) => entry.startsWith('certified but refused'))).toBe(true)

		// The control on the control, from the opposite edge of the same outside
		// population: a hand-written total guard that certifies nothing is equally
		// uncompiled and equally in disagreement, and must produce no FALSE
		// CERTIFICATION at all. That is what makes the assertion above about
		// certification rather than about being foreign.
		const certifyNothing = denyValue
		const refusing = findAgreementViolations(objectShape({ a: stringShape() }), certifyNothing)

		expect(refusing).not.toEqual([])
		expect(refusing.some((entry) => entry.startsWith('certified but refused'))).toBe(false)
	})
})

describe('R3 — the canonical door matrix', () => {
	// R3 rebuilds the compiler/contract closure proof as public BEHAVIOR after the
	// AST/body pin strategy was retired: a door is bound here when a change to its
	// documented answer fails a test, never because the call returned without
	// throwing. What follows is what the matrix was missing after R6 — the rest of
	// the matrix is bound by the suites above and is not restated here.
	const MATRIX_SHAPE = objectShape({
		id: stringShape({ min: 1, max: 4 }),
		age: integerShape({ min: 0, max: 9 }),
		bio: optionalShape(stringShape()),
	})

	it('answers every one of the seven getters on a compiler asked for nothing else', () => {
		// Requested-family-only laziness has no caller-observable effect — R6-B
		// established that and both blind lenses failed to break it — so what CAN be
		// bound is the half that is observable: each of the seven roots is complete
		// on its own, on a compiler that was never asked for a sibling, and each is
		// the exact artifact the door of that name publishes.
		const shape = MATRIX_SHAPE
		const accepted = { id: 'ada', age: 3 }
		const coercible = { id: 'ada', age: '3', extra: true }

		expect(new ContractCompiler(shape).schema).toEqual({
			type: 'object',
			properties: {
				id: { type: 'string', minLength: 1, maxLength: 4 },
				age: { type: 'integer', minimum: 0, maximum: 9 },
				bio: { type: 'string' },
			},
			required: ['id', 'age'],
			additionalProperties: false,
		})
		expect(new ContractCompiler(shape).guard(accepted)).toBe(true)
		expect(new ContractCompiler(shape).guard(coercible)).toBe(false)
		expect(new ContractCompiler(shape).parser(coercible)).toEqual(accepted)
		expect(new ContractCompiler(shape).auditor(coercible)).toEqual([
			{ reason: 'type', path: ['age'], expected: 'integer', received: '"3"' },
			{ reason: 'extra', path: ['extra'] },
		])
		expect(new ContractCompiler(shape).reporter(coercible)).toEqual([])
		expect(new ContractCompiler(shape).generator(seededRandom(5))).toEqual(
			compileGenerator(shape, seededRandom(5)),
		)
		expect(new ContractCompiler(shape).contract.schema).toEqual(new ContractCompiler(shape).schema)

		// Each standalone door is the same artifact reached by its own name.
		expect(compileSchema(shape)).toEqual(new ContractCompiler(shape).schema)
		expect(compileGuard(shape)(accepted)).toBe(true)
		expect(compileParser(shape)(coercible)).toEqual(accepted)
		expect(compileAuditor(shape, coercible)).toEqual(new ContractCompiler(shape).auditor(coercible))
		expect(compileReporter(shape, coercible)).toEqual([])
		const contract = createContract(shape)
		expect(contract.schema).toEqual(compileSchema(shape))
		expect(contract.is(accepted)).toBe(true)
		expect(contract.parse(coercible)).toEqual(accepted)
		expect(contract.audit(coercible)).toEqual(compileAuditor(shape, coercible))
		expect(contract.explain(coercible)).toEqual([])
		expect(contract.generate(seededRandom(5))).toEqual(compileGenerator(shape, seededRandom(5)))
	})

	it('observes the declaration exactly once per compiler however many families are requested', () => {
		// The deterministic half of the laziness claim. Family construction reads the
		// OWNED graph, so a family that re-owned or re-gated the caller's declaration
		// would show up here as extra reads of the one field a walk is allowed to
		// observe through an accessor. Reading all seven roots must cost exactly what
		// reading one costs.
		const single = new ObservedShape()
		const every = new ObservedShape()
		const separate = new ObservedShape()

		expect(new ContractCompiler(single.shape).schema).toBeDefined()

		const compiler = new ContractCompiler(every.shape)
		const roots: readonly unknown[] = [
			compiler.schema,
			compiler.guard,
			compiler.parser,
			compiler.auditor,
			compiler.reporter,
			compiler.generator,
			compiler.contract,
		]

		expect(new ContractCompiler(separate.shape).schema).toBeDefined()
		expect(new ContractCompiler(separate.shape).contract).toBeDefined()

		expect(roots).toHaveLength(7)
		expect(single.reads).toBeGreaterThan(0)
		expect(every.reads).toBe(single.reads)
		// Control: the counter does move. Two compilers over one declaration own it
		// twice, so an equal count above is a statement about families rather than
		// about an instrument that cannot count.
		expect(separate.reads).toBe(single.reads * 2)
	})

	it('refuses a declaration that is not a record at all, at every door', () => {
		// The outside-the-rule control for every malformed-declaration instrument in
		// this file. Their membership rule is "a record-branded declaration node with
		// a corrupt field", and a control drawn from inside it — another corrupt
		// field — can only show that the doors discriminate among corrupt records.
		// These roots sit outside that rule entirely: they are not records, so no
		// field of theirs is what makes them illegal. Each must still arrive as a
		// coded ContractError rather than a raw host error or an acceptance.
		const roots: readonly ContractShape[] = [
			JSON.parse('42'),
			JSON.parse('"string"'),
			JSON.parse('null'),
			JSON.parse('true'),
			JSON.parse('[]'),
			JSON.parse('[{"category":"string"}]'),
		]

		const messages: string[] = []
		for (const root of roots) {
			const errors = Object.freeze([
				captureContractError(() => validateShape(root)),
				captureContractError(() => compileSchema(root)),
				captureContractError(() => compileGuard(root)),
				captureContractError(() => compileParser(root)),
				captureContractError(() => compileGenerator(root, () => 0)),
				captureContractError(() => compileReporter(root, undefined)),
				captureContractError(() => compileAuditor(root, undefined)),
				captureContractError(() => createContract(root)),
			])

			for (const error of errors) {
				expect(isContractError(error)).toBe(true)
				expect(error.code).toBe('structure')
				expect(error.context?.path).toEqual([])
				expect(error).not.toBeInstanceOf(TypeError)
			}
			// One root, one diagnosis: the eight doors must agree on the message as
			// well as the code, so a door that refused for a different reason than
			// its siblings shows up here rather than passing as "it threw".
			messages[messages.length] = errors[0]?.message ?? 'missing'
			for (const error of errors) expect(error.message).toBe(messages[messages.length - 1])
		}

		expect(messages).toEqual([
			'validateShape: every structural child must be a shape',
			'validateShape: every structural child must be a shape',
			'validateShape: every structural child must be a shape',
			'validateShape: every structural child must be a shape',
			'validateShape: every structural child must be a shape',
			'validateShape: every structural child must be a shape',
		])
	})

	it('rebuilds an object parse on a null prototype and an array parse as a fresh array', () => {
		// The guide states this as an observable difference between `is` and `parse`:
		// `contract.parse(v) !== v` holds even for a value `is` already accepted, and
		// the rebuilt record carries a null prototype so a key literally named
		// `__proto__` lands as own data rather than mutating a prototype.
		const contract = createContract(objectShape({ age: integerShape() }))
		const input = { age: 36 }

		expect(contract.is(input)).toBe(true)
		const parsed = contract.parse(input)
		if (parsed === undefined) throw new Error('expected the guard-valid input to parse')
		expect(parsed).not.toBe(input)
		expect(parsed).toEqual(input)
		expect(Object.getPrototypeOf(parsed)).toBeNull()
		expect(Object.isFrozen(parsed)).toBe(false)
		expect(contract.is(parsed)).toBe(true)

		// An array shape likewise rebuilds, into an ordinary array.
		const list = createContract(arrayShape(integerShape()))
		const source: readonly number[] = Object.freeze([1, 2])
		const copied = list.parse(source)
		if (copied === undefined) throw new Error('expected the guard-valid list to parse')
		expect(copied).not.toBe(source)
		expect(copied).toEqual([1, 2])
		expect(Object.getPrototypeOf(copied)).toBe(Array.prototype)

		// A leaf returns its input by identity — the rebuild belongs to the object
		// and array branches, not to every parse.
		const leaf = createContract(stringShape())
		const text = 'ada'
		expect(leaf.parse(text)).toBe(text)
	})

	it('re-emits an embedded raw schema without making it a runtime rule', () => {
		// The exact limit the package documents rather than hides: `rawShape` embeds
		// an arbitrary JSON Schema fragment and no bundled evaluator applies it. The
		// fragment reaches `schema` verbatim while every runtime door accepts any
		// DEFINED value, `undefined` alone failing as the parser's sentinel.
		const shape = rawShape({ type: 'string', minLength: 4 })
		const contract = createContract(shape)

		expect(contract.schema).toEqual({ type: 'string', minLength: 4 })
		expect(contract.is(42)).toBe(true)
		expect(contract.audit(42)).toEqual([])
		expect(contract.explain(42)).toEqual([])
		expect(contract.parse(42)).toBe(42)
		expect(contract.is(undefined)).toBe(false)
		expect(contract.audit(undefined)).not.toEqual([])
		expect(contract.parse(undefined)).toBeUndefined()
		// And it cannot be generated from, because there is nothing to read it with.
		expect(captureContractError(() => contract.generate(seededRandom(1))).code).toBe('generate')

		// Control: `jsonShape` is the other end of the same limit — one empty emitted
		// document, but a guard that really is a runtime rule.
		const json = createContract(jsonShape())
		expect(json.schema).toEqual({})
		expect(json.is(42)).toBe(true)
		expect(json.is(Number.NaN)).toBe(false)
	})

	it('governs all six contract members from the one population ownership captured', () => {
		// Row 8 in its strongest form. The property entry answers a DIFFERENT child
		// from its third read onward, so any member compiled from a later reading
		// would disagree with the members compiled from the captured one. The whole
		// bundle is asked here, not schema/is/parse alone: one ownership population
		// governs the whole contract or none of it does.
		const captured = integerShape({ min: 0, max: 9 })
		const later = stringShape({ min: 8 })
		const reads = new ObservationCounter()
		const properties = new Proxy(
			{ value: captured },
			{
				get(target, property, receiver) {
					if (property !== 'value') return Reflect.get(target, property, receiver)
					reads.increment()
					return reads.value <= 2 ? captured : later
				},
			},
		)

		const contract = createContract({ category: 'object', properties })
		const generated = contract.generate(seededRandom(3))

		expect(reads.value).toBe(2)
		expect(contract.schema).toEqual({
			type: 'object',
			properties: { value: { type: 'integer', minimum: 0, maximum: 9 } },
			required: ['value'],
			additionalProperties: false,
		})
		expect(contract.is({ value: 3 })).toBe(true)
		expect(contract.is({ value: 'aaaaaaaa' })).toBe(false)
		expect(contract.audit({ value: 'aaaaaaaa' })).toEqual([
			{ reason: 'type', path: ['value'], expected: 'integer', received: '"aaaaaaaa"' },
		])
		expect(contract.explain({ value: 'aaaaaaaa' })).toEqual([
			{ reason: 'type', path: ['value'], expected: 'integer', received: '"aaaaaaaa"' },
		])
		expect(contract.parse({ value: 'aaaaaaaa' })).toBeUndefined()
		expect(isRecord(generated) && typeof generated.value).toBe('number')
		expect(contract.is(generated)).toBe(true)
		expect(reads.value).toBe(2)
	})
})

describe('compiled object presence decides the same keys at every plan width', () => {
	// The compiled object plans decide presence from a compile-time bit position
	// per declared key, and fall back to a collected key vocabulary once the
	// declaration is wider than one mask. Both cases are driven here with ordinary
	// values through all four doors, because neither branch is observable at the
	// artifact door except through the answer it gives.

	it('decides a required key literally named __proto__ through every door', () => {
		// A computed key defines an own property; the plain `__proto__:` form in an
		// object literal would set the prototype instead. The position record is
		// null-prototype own data for exactly this key.
		const shape = objectShape({
			name: stringShape({ min: 1 }),
			['__proto__']: stringShape({ min: 1 }),
		})
		const complete = { name: 'Ada', ['__proto__']: 'own-data' }
		const missing = { name: 'Ada' }
		const parsed = compileParser(shape)(complete)
		const absence = { reason: 'missing', path: ['__proto__'], expected: 'string' }

		expect(compileGuard(shape)(complete)).toBe(true)
		expect(compileGuard(shape)(missing)).toBe(false)
		expect(isRecord(parsed) && parsed.name).toBe('Ada')
		expect(isRecord(parsed) && parsed['__proto__']).toBe('own-data')
		expect(compileParser(shape)(missing)).toBeUndefined()
		expect(compileAuditor(shape, complete)).toEqual([])
		expect(compileAuditor(shape, missing)).toEqual([absence])
		expect(compileReporter(shape, complete)).toEqual([])
		expect(compileReporter(shape, missing)).toEqual([absence])
	})

	it('decides presence identically at the mask width and one key past it', () => {
		const widenedProperties = Object.fromEntries(
			Array.from({ length: PRESENCE_MASK_LIMIT + 1 }, (_, index) => [
				`key${String(index)}`,
				stringShape({ min: 1 }),
			]),
		)
		const widenedComplete = Object.fromEntries(
			Array.from({ length: PRESENCE_MASK_LIMIT + 1 }, (_, index) => [
				`key${String(index)}`,
				'value',
			]),
		)
		const maskedProperties = Object.fromEntries(
			Array.from({ length: PRESENCE_MASK_LIMIT }, (_, index) => [
				`key${String(index)}`,
				stringShape({ min: 1 }),
			]),
		)
		const maskedComplete = Object.fromEntries(
			Array.from({ length: PRESENCE_MASK_LIMIT }, (_, index) => [`key${String(index)}`, 'value']),
		)
		const masked = objectShape(maskedProperties)
		const widened = objectShape(widenedProperties)
		const maskedAbsent = { ...maskedComplete }
		const widenedAbsent = { ...widenedComplete }
		delete maskedAbsent.key0
		delete widenedAbsent.key0
		const maskedExtra = { ...maskedComplete, ghost: 'x' }
		const widenedExtra = { ...widenedComplete, ghost: 'x' }
		const absence = { reason: 'missing', path: ['key0'], expected: 'string' }
		const surplus = { reason: 'extra', path: ['ghost'] }

		expect(compileGuard(masked)(maskedComplete)).toBe(true)
		expect(compileGuard(widened)(widenedComplete)).toBe(true)
		expect(compileParser(masked)(maskedComplete)).toEqual(maskedComplete)
		expect(compileParser(widened)(widenedComplete)).toEqual(widenedComplete)
		expect(compileAuditor(masked, maskedComplete)).toEqual([])
		expect(compileAuditor(widened, widenedComplete)).toEqual([])
		expect(compileReporter(masked, maskedComplete)).toEqual([])
		expect(compileReporter(widened, widenedComplete)).toEqual([])

		expect(compileGuard(masked)(maskedAbsent)).toBe(false)
		expect(compileGuard(widened)(widenedAbsent)).toBe(false)
		expect(compileParser(masked)(maskedAbsent)).toBeUndefined()
		expect(compileParser(widened)(widenedAbsent)).toBeUndefined()
		expect(compileAuditor(masked, maskedAbsent)).toEqual([absence])
		expect(compileAuditor(widened, widenedAbsent)).toEqual([absence])
		expect(compileReporter(masked, maskedAbsent)).toEqual([absence])
		expect(compileReporter(widened, widenedAbsent)).toEqual([absence])

		expect(compileGuard(masked)(maskedExtra)).toBe(false)
		expect(compileGuard(widened)(widenedExtra)).toBe(false)
		expect(compileParser(masked)(maskedExtra)).toEqual(maskedComplete)
		expect(compileParser(widened)(widenedExtra)).toEqual(widenedComplete)
		expect(compileAuditor(masked, maskedExtra)).toEqual([surplus])
		expect(compileAuditor(widened, widenedExtra)).toEqual([surplus])
		expect(compileReporter(masked, maskedExtra)).toEqual([])
		expect(compileReporter(widened, widenedExtra)).toEqual([])
	})

	it('decides presence identically far past the mask width, where a bit position would alias', () => {
		// Twice the mask width plus one: a plan that assigned bit positions here
		// would wrap `1 << position` back onto an earlier key's bit, so a value
		// carrying the aliased key would read as carrying the absent one.
		const properties = Object.fromEntries(
			Array.from({ length: PRESENCE_MASK_LIMIT * 2 + 1 }, (_, index) => [
				`key${String(index)}`,
				stringShape({ min: 1 }),
			]),
		)
		const complete = Object.fromEntries(
			Array.from({ length: PRESENCE_MASK_LIMIT * 2 + 1 }, (_, index) => [
				`key${String(index)}`,
				'value',
			]),
		)
		const shape = objectShape(properties)
		const aliased = { ...complete }
		delete aliased[`key${String(PRESENCE_MASK_LIMIT * 2)}`]
		const absence = {
			reason: 'missing',
			path: [`key${String(PRESENCE_MASK_LIMIT * 2)}`],
			expected: 'string',
		}

		expect(compileGuard(shape)(complete)).toBe(true)
		expect(compileGuard(shape)(aliased)).toBe(false)
		expect(compileParser(shape)(aliased)).toBeUndefined()
		expect(compileAuditor(shape, aliased)).toEqual([absence])
		expect(compileReporter(shape, aliased)).toEqual([absence])
	})
})

describe('string bounds in code points', () => {
	it('accepts two astral characters under max: 2 at every door', () => {
		const contract = createContract(stringShape({ max: 2 }))
		const value = `${ASTRAL}${ASTRAL}`

		expect(contract.is(value)).toBe(true)
		expect(contract.parse(value)).toBe(value)
		expect(contract.audit(value)).toEqual([])
		expect(contract.explain(value)).toEqual([])
		expect(contract.schema.maxLength).toBe(2)
	})

	it('refuses three code points under max: 2 at every door', () => {
		const contract = createContract(stringShape({ max: 2 }))
		const value = `${ASTRAL}a${ASTRAL}`

		expect(contract.is(value)).toBe(false)
		expect(contract.parse(value)).toBeUndefined()
		expect(contract.audit(value).map((fault) => fault.reason)).toEqual(['constraint'])
		expect(contract.explain(value).map((fault) => fault.reason)).toEqual(['constraint'])
	})

	it('refuses one astral character under min: 2 at every door', () => {
		const contract = createContract(stringShape({ min: 2 }))

		expect(contract.is(ASTRAL)).toBe(false)
		expect(contract.parse(ASTRAL)).toBeUndefined()
		expect(contract.audit(ASTRAL).map((fault) => fault.reason)).toEqual(['constraint'])
		expect(contract.explain(ASTRAL).map((fault) => fault.reason)).toEqual(['constraint'])
		expect(contract.schema.minLength).toBe(2)
	})

	it('keeps the laws over surrogate text and bounded shapes', () => {
		const samples = Array.from({ length: 64 }, (_entry, seed) => buildSurrogateText(seed))
		const shapes = [
			stringShape({ min: 1 }),
			stringShape({ max: 2 }),
			stringShape({ min: 2, max: 3 }),
			stringShape({ min: 3, pattern: /a/ }),
		]

		expect(shapes.flatMap((shape) => findAgreementViolations(shape, undefined, samples))).toEqual(
			[],
		)
	})

	it('generates only values its guard accepts', () => {
		const contract = createContract(stringShape({ min: 2, max: 3 }))
		const drawn = Array.from({ length: 16 }, (_entry, seed) =>
			contract.generate(seededRandom(seed)),
		)

		expect(drawn.filter((value) => !contract.is(value))).toEqual([])
	})
})

describe('date string shapes', () => {
	it('admits exactly a calendar-valid YYYY-MM-DD through the guard and the parser', () => {
		const contract = createContract(dateShape())

		expect(DATE_ADMITTED.filter((value) => !contract.is(value))).toEqual([])
		expect(DATE_ADMITTED.map((value) => contract.parse(value))).toEqual(DATE_ADMITTED)
		expect(DATE_REFUSED.filter(([, value]) => contract.is(value)).map(([label]) => label)).toEqual(
			[],
		)
		expect(
			DATE_REFUSED.filter(([, value]) => contract.parse(value) !== undefined).map(
				([label]) => label,
			),
		).toEqual([])
	})

	it('reports a refused date at the member path as an integer shape reports a fraction', () => {
		const counts = createContract(objectShape({ stay: objectShape({ nights: integerShape() }) }))
		const booking = createContract(objectShape({ stay: objectShape({ arrival: dateShape() }) }))
		const path = ['stay', 'arrival']
		const fault: Fault = {
			reason: 'constraint',
			path,
			expected: 'date',
			constraint: 'date',
			received: '"2026-02-30"',
		}

		expect(counts.audit({ stay: { nights: 1.5 } })).toEqual([
			{
				reason: 'constraint',
				path: ['stay', 'nights'],
				expected: 'integer',
				constraint: 'integer',
				received: '1.5',
			},
		])
		expect(booking.audit({ stay: { arrival: '2026-02-30' } })).toEqual([fault])
		expect(booking.explain({ stay: { arrival: '2026-02-30' } })).toEqual([fault])
		expect(booking.audit({ stay: { arrival: 20260110 } })).toEqual([
			{ reason: 'type', path, expected: 'date', received: '20260110' },
		])
		expect(booking.explain({ stay: {} })).toEqual([{ reason: 'missing', path, expected: 'date' }])
		expect(isFault(fault)).toBe(true)
	})

	it('compiles a string schema with format date and no pattern', () => {
		const schema = compileSchema(dateShape({ min: 10, max: 10, description: 'Check-in day' }))

		expect(schema).toEqual({
			type: 'string',
			minLength: 10,
			maxLength: 10,
			format: 'date',
			description: 'Check-in day',
		})
		expect(Object.hasOwn(schema, 'pattern')).toBe(false)
	})

	it('draws calendar-valid dates, the same ones for one seed', () => {
		const contract = createContract(dateShape())
		const first = DATE_SEEDS.flatMap((seed) => {
			const random = seededRandom(seed)
			return Array.from({ length: 250 }, () => contract.generate(random))
		})
		const second = DATE_SEEDS.flatMap((seed) => {
			const random = seededRandom(seed)
			return Array.from({ length: 250 }, () => contract.generate(random))
		})
		const bounded = createContract(dateShape({ min: 10, max: 10 }))

		expect(first).toHaveLength(1000)
		expect(first.filter((value) => !contract.is(value))).toEqual([])
		expect(second).toEqual(first)
		expect(new Set(first.map((value) => String(value).slice(5, 7))).size).toBe(12)
		expect(bounded.is(bounded.generate(seededRandom(3)))).toBe(true)
	})

	it('validates a hand-authored date shape and compiles it to the same guard', () => {
		const authored: ContractShape = { category: 'string', date: true }

		expect(validateShape(authored)).toBeUndefined()
		expect(compileGuard(authored)('2026-11-10')).toBe(true)
		expect(compileGuard(authored)('2026-02-30')).toBe(false)
	})
})

describe('exclusive number bounds — compiled doors', () => {
	it.each(NUMBER_BOUNDARY_ROWS)('answers %s at every door', (_label, options, value, violated) => {
		const contract = createContract(numberShape(options))
		const admitted = violated === undefined
		const constraints = admitted ? [] : [violated]
		const limits = violated === undefined ? [] : [options[violated]]

		expect(contract.is(value)).toBe(admitted)
		expect(Object.is(contract.parse(value), admitted ? value : undefined)).toBe(true)
		for (const faults of [contract.audit(value), contract.explain(value)]) {
			expect(faultsToConstraints(faults)).toEqual(constraints)
			expect(faults.map((fault) => ('limit' in fault ? fault.limit : undefined))).toEqual(limits)
		}
	})

	it('emits exclusiveMinimum and exclusiveMaximum beside minimum and maximum', () => {
		expect(compileSchema(numberShape({ min: 0, over: -1, max: 120, under: 121 }))).toEqual({
			type: 'number',
			minimum: 0,
			exclusiveMinimum: -1,
			maximum: 120,
			exclusiveMaximum: 121,
		})
		expect(compileSchema(integerShape({ over: 0, description: 'Seat count' }))).toEqual({
			type: 'integer',
			exclusiveMinimum: 0,
			description: 'Seat count',
		})
	})

	it('reports number faults in the order integer, min, over, max, under', () => {
		const contract = createContract(integerShape({ min: 2, over: 2, max: 10, under: 10 }))
		const unchecked: NumberShape = {
			category: 'number',
			integer: true,
			min: 5,
			over: 5,
			max: -5,
			under: -5,
		}

		for (const faults of [contract.audit(1.5), contract.explain(1.5)]) {
			expect(faultsToConstraints(faults)).toEqual(['integer', 'min', 'over'])
		}
		for (const faults of [contract.audit(10.5), contract.explain(10.5)]) {
			expect(faultsToConstraints(faults)).toEqual(['integer', 'max', 'under'])
		}
		expect(buildNumberFaults(unchecked, 0.5, ['seats'])).toEqual([
			{
				reason: 'constraint',
				path: ['seats'],
				expected: 'integer',
				constraint: 'integer',
				received: '0.5',
			},
			{
				reason: 'constraint',
				path: ['seats'],
				expected: 'integer',
				constraint: 'min',
				limit: 5,
				received: '0.5',
			},
			{
				reason: 'constraint',
				path: ['seats'],
				expected: 'integer',
				constraint: 'over',
				limit: 5,
				received: '0.5',
			},
			{
				reason: 'constraint',
				path: ['seats'],
				expected: 'integer',
				constraint: 'max',
				limit: -5,
				received: '0.5',
			},
			{
				reason: 'constraint',
				path: ['seats'],
				expected: 'integer',
				constraint: 'under',
				limit: -5,
				received: '0.5',
			},
		])
	})

	it('generates only values strictly inside exclusive bounds', () => {
		const shapes = [
			numberShape({ over: 0 }),
			numberShape({ under: 0 }),
			numberShape({ over: 0, under: 1 }),
			numberShape({ min: 0, over: 0, max: 1 }),
			numberShape({ over: 1 - Number.EPSILON / 2, max: 1 }),
			integerShape({ over: 0, under: 2 }),
			integerShape({ over: -0.5, under: 0.5 }),
		]
		for (const shape of shapes) {
			const contract = createContract(shape)
			const label = JSON.stringify(shape)
			const lowest = contract.generate(() => 0)
			const highest = contract.generate(() => 1 - Number.EPSILON / 2)

			expect(contract.is(lowest), `${label} drew ${lowest} at the lowest sample`).toBe(true)
			expect(contract.is(highest), `${label} drew ${highest} at the highest sample`).toBe(true)
			for (const seed of [7, 2026]) {
				const random = seededRandom(seed)
				for (const draw of iterateIndices(() => 8)) {
					const value = contract.generate(random)
					expect(contract.is(value), `${label} seed ${seed} draw ${draw} drew ${value}`).toBe(true)
				}
			}
		}
	})

	it('refuses to generate where no number lies strictly inside the bounds', () => {
		const contract = createContract(numberShape({ over: 0, under: Number.MIN_VALUE }))
		const error = captureContractError(() => contract.generate(() => 0.5))

		expect(error.code).toBe('generate')
		expect(error.context).toEqual({ shape: 'number' })
		expect([0, Number.MIN_VALUE].map((value) => contract.is(value))).toEqual([false, false])
	})
})
