import type {
	ContractShape,
	JSONSchema,
	LiteralValue,
	Result,
	ShapeValidatorInterface,
} from '@src/core'
import {
	attempt,
	CLONE_NODE_LIMIT,
	COMPILE_DEPTH_LIMIT,
	compileSchema,
	functionShape,
	interfaceShape,
	optionalShape,
	jsonShape,
	numberShape,
	objectShape,
	stringShape,
	undefinedShape,
	unionShape,
	ContractError,
	createContract,
	isContractError,
	rawShape,
	seededRandom,
	ShapeValidator,
	shapeShape,
	SHAPE_FIELDS,
	STRICT_SCHEMA_KEYWORDS,
	validateShape,
} from '@src/core'
import type { TerminalIntrinsic } from '../../setup.js'
import {
	buildNonJSONValues,
	buildCaptureDoors,
	buildCaptureFixture,
	buildSchemaCaptureFixture,
	SCHEMA_CAPTURE_DOORS,
	SCHEMA_CAPTURE_DEPTHS,
	buildPollutedEdges,
	buildAliasDefault,
	polluteArrayConstruction,
	validateSource,
	createPatternStub,
	buildSharedDagShape,
	acceptRecognition,
	ObservationCounter,
	ObservedValue,
	buildStaircaseShape,
	captureContractError,
	createNativeMaximumSparseArray,
	createShapeValidationCase,
	createUndefinedOptional,
	createUndefinedSchema,
	denyRecognition,
	NullBaseDeclaration,
	pollutePrototype,
	pollutePrototypeData,
	readVerdict,
	ObservedShape,
	redirectIntrinsic,
	replaceIntrinsic,
	StringDeclaration,
	TERMINAL_CONSTRUCTORS,
} from '../../setup.js'
import { describe, expect, it } from 'vitest'

describe('raw schema refusal paths', () => {
	it('keeps nested union and depth routes under edge pollution', () => {
		const shapes = buildPollutedEdges()
		const expected = shapes.map((shape) => readVerdict(() => validateShape(shape)))
		for (const key of ['second', '0', '1', '2', '3', '4', '5']) {
			const actual = pollutePrototypeData(key, 'polluted', () =>
				shapes.map((shape) => readVerdict(() => validateShape(shape))),
			)
			expect({ key, actual }).toEqual({ key, actual: expected })
		}
	})
	it('charges every occurrence in a thirty-level alias default', () => {
		for (const array of [false, true]) {
			const { shape, reads } = buildAliasDefault(30, array)
			const error = captureContractError(() => validateShape(shape))
			expect(error.code).toBe('clone')
			expect(reads.value).toBeGreaterThan(30)
			expect(reads.value).toBeLessThanOrEqual(CLONE_NODE_LIMIT)
		}
	})
	it('stops a twenty-two-level default before retaining the unbounded expansion', () => {
		const { shape, reads } = buildAliasDefault(22)
		const error = captureContractError(() => validateShape(shape))
		expect(error.code).toBe('clone')
		expect(reads.value).toBeLessThanOrEqual(CLONE_NODE_LIMIT)
	}, 30000)
	it('keeps unreadable default refusals at the default field', () => {
		const value = Object.defineProperty({}, 'x', {
			enumerable: true,
			get: () => {
				throw new Error('unreadable default')
			},
		})
		const properties: Record<string, ContractShape> = {
			x: { category: 'optional', inner: { category: 'json' }, default: value },
		}
		for (const builder of [false, true]) {
			const error = captureContractError(() =>
				builder ? objectShape(properties) : validateShape({ category: 'object', properties }),
			)
			expect(error.message).toBe('validateShape: an optional default must be a JSON value')
			expect(error.context?.path).toEqual(['properties', 'x', 'default'])
		}
	})
	it('bounds every declaration door over shared containers and defaults', () => {
		const compact = buildCaptureFixture('properties', 8, 8)
		const expanded = Array.from({ length: 3 }).reduce<ContractShape>(
			(node) => ({
				category: 'object',
				properties: Object.fromEntries(
					Array.from({ length: 8 }, (_, index) => [String(index), node]),
				),
			}),
			compact.shape,
		)
		for (const fixture of ['properties', 'variants', 'default'] as const) {
			const { shape, reads } = buildCaptureFixture(fixture)
			const doors = buildCaptureDoors(shape, fixture === 'properties' ? expanded : shape)
			for (const [door, open] of doors.filter(
				([name]) =>
					!SCHEMA_CAPTURE_DOORS.some((entry) => entry === name) &&
					(fixture === 'properties' ||
						['arrayShape', 'ShapeValidator.validate', 'ShapeCloner.clone'].includes(name)),
			)) {
				reads.clear()
				compact.reads.clear()
				const result = attempt(open)
				expect(
					result.success
						? result.value === false
						: isContractError(result.error) && ['clone', 'expansion'].includes(result.error.code),
					`${fixture}/${door}`,
				).toBe(true)
				expect(reads.value, `${fixture}/${door} retained work`).toBeLessThanOrEqual(
					2 * CLONE_NODE_LIMIT,
				)
				expect(compact.reads.value, `${fixture}/${door} compact work`).toBeLessThanOrEqual(128)
				expect(
					reads.value + compact.reads.value,
					`${fixture}/${door} reached fixture`,
				).toBeGreaterThan(0)
			}
		}
	}, 45000)
	it('bounds the schema and JSON default declaration doors', () => {
		for (const depth of SCHEMA_CAPTURE_DEPTHS) {
			const fixture = buildSchemaCaptureFixture(depth)
			const shape = jsonShape()
			for (const [door, open] of buildCaptureDoors(
				shape,
				shape,
				fixture.schema,
				fixture.value,
			).filter(([name]) => SCHEMA_CAPTURE_DOORS.some((entry) => entry === name))) {
				fixture.reads.clear()
				const result = attempt(open)
				expect(
					result.success || isContractError(result.error),
					`${depth}/${door} coded result`,
				).toBe(true)
				expect(result.success, `${depth}/${door} acceptance`).toBe(
					depth === 0 || door === 'jsonShape with default' || door === 'schemaToShape lenient',
				)
				expect(fixture.reads.value, `${depth}/${door} reached fixture`).toBeGreaterThan(0)
				expect(fixture.reads.value, `${depth}/${door} bounded work`).toBeLessThanOrEqual(8192)
			}
		}
	})
	it('keeps declaration corpus answers and paths under vocabulary pollution', () => {
		const leaf = {
			category: 'number',
			integer: undefined,
			min: undefined,
			over: undefined,
			max: undefined,
			under: undefined,
			description: undefined,
		}
		const schemas: readonly unknown[] = [
			{},
			{ type: 'string' },
			{ type: 'number', minimum: 1, maximum: 2 },
			{ type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 3 },
			{ type: 'array', items: { type: 'string' }, minItems: 0, maxItems: 2 },
			{
				type: 'object',
				properties: { a: { type: 'string' } },
				required: ['a'],
				additionalProperties: false,
			},
			{ anyOf: [{ type: 'string' }, { type: 'number' }] },
			{ oneOf: [{ enum: ['a'] }, { enum: [2] }] },
			{
				default: null,
				description: 'text',
				format: 'text',
				pattern: '^a',
				minLength: 0,
				maxLength: 2,
			},
			{ type: 'wrong' },
			{ description: 42 },
			{ format: 42 },
			{ pattern: '[' },
			{ minLength: -1 },
			{ minimum: Number.NaN },
			{ exclusiveMaximum: Number.NaN },
			{ enum: [] },
			{ enum: ['a', 'a'] },
			{ required: [2] },
			{ properties: 42 },
			{ items: { type: 'wrong' } },
			{ properties: { a: { items: { type: 'wrong' } } } },
			{ additionalProperties: { type: 'wrong' } },
			{ anyOf: [] },
			{ oneOf: [undefined] },
		]
		// Recognized optional fields are own here. Inherited recognized fields are
		// deliberately refused by the separate builder-boundary regression.
		const corpus: readonly unknown[] = [
			leaf,
			{
				category: 'string',
				min: undefined,
				max: undefined,
				pattern: undefined,
				date: undefined,
				description: undefined,
			},
			...['boolean', 'null', 'json', 'shape'].map((category) => ({
				category,
				description: undefined,
			})),
			{ category: 'literal', values: ['a'], description: undefined },
			{ category: 'array', items: leaf, min: undefined, max: undefined, description: undefined },
			{ category: 'nullable', inner: leaf },
			{ category: 'union', variants: [leaf], mode: undefined, description: undefined },
			{
				category: 'object',
				properties: { a: { category: 'optional', inner: leaf, default: 1 } },
				additionalProperties: false,
				description: undefined,
			},
			{},
			{ category: 'wrong' },
			{ category: 'optional', inner: leaf, default: 1 },
			{
				category: 'array',
				items: undefined,
				min: undefined,
				max: undefined,
				description: undefined,
			},
			...schemas.map((schema) => ({ category: 'raw', schema })),
		]
		const expected = corpus.map((shape) => readVerdict(() => validateShape(shape)))
		const vocabulary = [
			...new Set([
				'category',
				...Object.values(SHAPE_FIELDS).flat(),
				...STRICT_SCHEMA_KEYWORDS,
				'format',
				'nullable',
				'$ref',
				'prefixItems',
				'patternProperties',
				'first',
				'second',
				...Array.from({ length: 8 }, (_, index) => String(index)),
			]),
		]
		for (const key of vocabulary) {
			for (const value of ['polluted', 42]) {
				const actual = pollutePrototypeData(key, value, () => {
					return corpus.map((shape) => readVerdict(() => validateShape(shape)))
				})
				expect({ key, value, actual }).toEqual({ key, value, actual: expected })
			}
		}
	})
	it('bounds retained capture edges before observing the next shared property', () => {
		const reads = new ObservationCounter()
		const properties = new Proxy(
			Object.fromEntries(
				Array.from({ length: 1024 }, (_, index) => [String(index), { category: 'string' }]),
			),
			{
				get: (target, key, receiver) => {
					reads.increment()
					return Reflect.get(target, key, receiver)
				},
			},
		)
		const shape = {
			category: 'object',
			properties: Object.fromEntries(
				Array.from({ length: 256 }, (_, index) => [
					String(index),
					{ category: 'object', properties },
				]),
			),
		}
		const error = captureContractError(() => validateShape(shape))
		expect(error.code).toBe('clone')
		expect(error.context?.limit).toBe(CLONE_NODE_LIMIT)
		expect(reads.value).toBe(2 * (CLONE_NODE_LIMIT - 256))
	})
	it('counts shared defaults in the same capture limit', () => {
		const value = Object.fromEntries(Array.from({ length: 1024 }, (_, index) => [String(index), 1]))
		const shape = {
			category: 'object',
			properties: Object.fromEntries(
				Array.from({ length: 256 }, (_, index) => [
					String(index),
					{ category: 'optional', inner: { category: 'json' }, default: value },
				]),
			),
		}
		const error = captureContractError(() => validateShape(shape))
		expect(error.code).toBe('clone')
		expect(error.context?.limit).toBe(CLONE_NODE_LIMIT)
	})
	it('keeps declaration edge paths free of inherited second segments', () => {
		const shapes: readonly unknown[] = [
			{ category: 'array', items: { category: 'raw', schema: { type: 'nonsense' } } },
			{ category: 'nullable', inner: { category: 'raw', schema: { type: 'nonsense' } } },
		]
		for (const [index, shape] of shapes.entries()) {
			pollutePrototype(
				Object.prototype,
				'second',
				() => 'polluted',
				() => {
					const error = captureContractError(() => validateShape(shape))
					expect(error.context?.path).toEqual([index === 0 ? 'items' : 'inner', 'schema', 'type'])
				},
			)
		}
	})
	it('stops inspecting a refused raw schema shared by many owners', () => {
		const reads = new ObservationCounter()
		const properties: Record<string, JSONSchema> = Object.fromEntries(
			Array.from({ length: 30 }, (_, index) => [String(index), {}]),
		)
		const schema: JSONSchema = {
			properties: new Proxy(properties, {
				ownKeys: (target) => {
					reads.increment()
					return Reflect.ownKeys(target)
				},
			}),
		}
		properties.back = schema
		const root = {
			category: 'object',
			properties: Object.fromEntries(
				Array.from({ length: 30 }, (_, index) => [`owner${index}`, { category: 'raw', schema }]),
			),
		}
		const error = captureContractError(() => validateShape(root))
		expect(error.code).toBe('structure')
		expect(reads.value).toBe(1)
	})
	it('ignores inherited first and second path segments', () => {
		for (const key of ['first', 'second']) {
			pollutePrototype(
				Object.prototype,
				key,
				() => 'polluted',
				() => {
					const error = captureContractError(() =>
						validateShape({ category: 'raw', schema: { properties: { a: { type: 'nonsense' } } } }),
					)
					expect(error.context?.path).toEqual(['schema', 'properties', 'a', 'type'])
				},
			)
		}
	})
	it('preserves every raw property key verbatim', () => {
		for (const key of ['a.b', 'sp ace', '0', '__proto__', 'constructor', '']) {
			const schema = { properties: { [key]: { type: 'nonsense' } } }
			const error = captureContractError(() => Reflect.apply(rawShape, undefined, [schema]))
			expect(error.context?.path).toEqual(['schema', 'properties', key, 'type'])
		}
	})
	it('refuses the shared cyclic graph at 16, 22, and 41 levels', () => {
		const contract = createContract(shapeShape())
		for (const levels of [16, 22, 41]) {
			const root = { category: 'object', properties: {} }
			const next = Array.from({ length: levels - 1 }).reduce<unknown>(
				(child) => ({ category: 'object', properties: { a: child, b: child } }),
				root,
			)
			Object.assign(root.properties, { a: next, b: next })
			expect(contract.is(root)).toBe(false)
			expect(captureContractError(() => validateShape(root)).code).toBe('cycle')
		}
	})
	it.each([
		[{ unsupported: true }, ['unsupported']],
		[{ description: 42 }, ['description']],
		[{ default: undefined }, ['default']],
		[{ format: 42 }, ['format']],
		[{ pattern: 42 }, ['pattern']],
		[{ pattern: '[' }, ['pattern']],
		[{ minItems: -1 }, ['minItems']],
		[{ enum: [] }, ['enum']],
		[{ enum: [1, 1] }, ['enum', '1']],
		[{ required: [1] }, ['required', '0']],
		[{ properties: 42 }, ['properties']],
		[{ additionalProperties: 42 }, ['additionalProperties']],
		[{ oneOf: [] }, ['oneOf']],
	])('keeps keyword and member paths beneath a property %#', (schema, tail) => {
		const root = { properties: { valid: {}, refused: schema, queued: {} } }
		const error = captureContractError(() => Reflect.apply(rawShape, undefined, [root]))
		expect(error.context?.path).toEqual(['schema', 'properties', 'refused', ...tail])
	})
	it.each([
		[{ type: 'nonsense' }, ['schema', 'type']],
		[
			{ properties: { a: { properties: { b: { type: 'nonsense' } } } } },
			['schema', 'properties', 'a', 'properties', 'b', 'type'],
		],
		[{ anyOf: [{ type: 'string' }, { type: 'nonsense' }] }, ['schema', 'anyOf', '1', 'type']],
		[{ items: { minimum: 'low' } }, ['schema', 'items', 'minimum']],
		[42, ['schema']],
	])('names the refused schema location %#', (schema, path) => {
		const error = captureContractError(() => Reflect.apply(rawShape, undefined, [schema]))
		expect(error.code).toBe('structure')
		expect(error.context?.path).toEqual(path)
	})
})

describe('ShapeValidator', () => {
	it('keeps HEAD validation expansion under polluted array construction', () => {
		const shape: ContractShape = {
			category: 'object',
			properties: { age: { category: 'number', integer: true } },
			additionalProperties: false,
		}
		const validator = new ShapeValidator(shape)
		polluteArrayConstruction(() => validator.validate())
		// HEAD ShapeValidator's schedule records the root and its declared child.
		expect(validator.expansion).toBe(2)
	})

	it('exposes only the accepted interface and prototype behavior', () => {
		const validator: ShapeValidatorInterface = new ShapeValidator({ category: 'string' })

		expect(Object.getOwnPropertyNames(ShapeValidator.prototype).sort()).toEqual([
			'constructor',
			'expansion',
			'validate',
		])
		expect(validator.expansion).toBeUndefined()
		validator.validate()
		expect(validator.expansion).toBe(1)
	})

	it('refuses a class instance at every depth whether or not its prototype is reparented', () => {
		for (const declaration of [new StringDeclaration(), new NullBaseDeclaration()]) {
			const root = captureContractError(() => new ShapeValidator(declaration).validate())
			expect(root.message).toBe('validateShape: every structural child must be a shape')
			expect(root.code).toBe('structure')
			expect(root.context?.path).toEqual([])
			expect(Object.hasOwn(root, 'cause')).toBe(false)

			const child = captureContractError(() =>
				new ShapeValidator({ category: 'array', items: declaration }).validate(),
			)
			expect(child.message).toBe('validateShape: every structural child must be a shape')
			expect(child.code).toBe('structure')
			expect(child.context?.path).toEqual(['items'])
		}
	})

	it('performs zero observation during construction', () => {
		const observations = new ObservationCounter()
		const source = new Proxy({ category: 'string' } satisfies ContractShape, {
			get(target, property, receiver) {
				observations.increment()
				return Reflect.get(target, property, receiver)
			},
			getOwnPropertyDescriptor(target, property) {
				observations.increment()
				return Reflect.getOwnPropertyDescriptor(target, property)
			},
			has(target, property) {
				observations.increment()
				return Reflect.has(target, property)
			},
			ownKeys(target) {
				observations.increment()
				return Reflect.ownKeys(target)
			},
		})

		const validator = new ShapeValidator(source)

		expect(validator).toBeInstanceOf(ShapeValidator)
		expect(observations.value).toBe(0)
	})

	it('rechecks one mutable source independently after failure and repair', () => {
		const source: ContractShape = { category: 'string', min: 1 }
		const validator = new ShapeValidator(source)

		validator.validate()
		expect(validator.expansion).toBe(1)
		Reflect.set(source, 'min', -1)
		expect(captureContractError(() => validator.validate()).code).toBe('bound')
		expect(validator.expansion).toBeUndefined()
		Reflect.set(source, 'min', 1)
		validator.validate()
		expect(validator.expansion).toBe(1)
	})

	it('shares one caught reentrancy poison with every nested and outer call, then recovers', () => {
		const source: ContractShape = { category: 'string' }
		const nested: unknown[] = []
		const reentry = new AbortController()
		const validator = new ShapeValidator(source)
		const peer = new ShapeValidator({ category: 'string', min: 1 })
		validator.validate()
		peer.validate()
		expect(validator.expansion).toBe(1)
		expect(peer.expansion).toBe(1)
		Object.defineProperty(source, 'pattern', {
			enumerable: true,
			configurable: true,
			get() {
				if (!reentry.signal.aborted) {
					const outcome = attempt(() => validator.validate())
					if (!outcome.success) nested.push(outcome.error)
				}
				return Object.freeze(/x/)
			},
		})
		const outer = attempt(() => validator.validate())

		expect(outer.success).toBe(false)
		if (outer.success) throw new Error('expected validation failure')
		expect(nested.length).toBeGreaterThan(1)
		for (const error of nested) expect(error).toBe(outer.error)
		expect(isContractError(outer.error)).toBe(true)
		if (!isContractError(outer.error)) throw new Error('expected ContractError')
		expect(outer.error.message).toBe(
			'ShapeValidator.validate: shape validation may not be reentered',
		)
		expect(outer.error.code).toBe('structure')
		expect(outer.error.context).toEqual({ path: [] })
		expect(Object.hasOwn(outer.error, 'cause')).toBe(false)
		expect(validator.expansion).toBeUndefined()
		expect(peer.expansion).toBe(1)

		reentry.abort()
		validator.validate()
		expect(validator.expansion).toBe(1)
	})

	it('preserves an uncaught nested poison by exact identity', () => {
		const source: ContractShape = { category: 'string' }
		const nested = new ObservedValue<unknown>(undefined)
		const validator = new ShapeValidator(source)
		Object.defineProperty(source, 'pattern', {
			enumerable: true,
			configurable: true,
			get() {
				const outcome = attempt(() => validator.validate())
				if (!outcome.success) {
					nested.value = outcome.error
					throw outcome.error
				}
				return Object.freeze(/x/)
			},
		})
		const outer = attempt(() => validator.validate())

		expect(outer.success).toBe(false)
		expect(outer.success ? undefined : outer.error).toBe(nested.value)
		expect(validator.expansion).toBeUndefined()
		expect(Reflect.deleteProperty(source, 'pattern')).toBe(true)
		validator.validate()
		expect(validator.expansion).toBe(1)
	})

	it('keeps the eager wrapper fresh and error-identical to the class', () => {
		const source: ContractShape = { category: 'string', min: -1 }
		const classError = captureContractError(() => new ShapeValidator(source).validate())
		const wrapperError = captureContractError(() => validateShape(source))

		expect(wrapperError.message).toBe(classError.message)
		expect(wrapperError.code).toBe(classError.code)
		expect(wrapperError.context).toEqual(classError.context)
		expect(Object.hasOwn(wrapperError, 'cause')).toBe(Object.hasOwn(classError, 'cause'))

		Reflect.set(source, 'min', 1)
		validateShape(source)
	})

	it('retains the recognized-node fallback across hostile node observation', () => {
		const descriptor = new Proxy({ category: 'string' } satisfies ContractShape, {
			getOwnPropertyDescriptor(target, property) {
				if (property === 'category') throw new Error('category descriptor')
				return Reflect.getOwnPropertyDescriptor(target, property)
			},
		})
		const reads = new ObservationCounter()
		const field = new Proxy({ category: 'string', min: 1 } satisfies ContractShape, {
			get(target, property, receiver) {
				if (property !== 'min') return Reflect.get(target, property, receiver)
				reads.increment()
				if (reads.value > 2) throw new Error('post-scan field read')
				return 1
			},
		})

		for (const source of [descriptor, field]) {
			reads.clear()
			const direct = captureContractError(() => new ShapeValidator(source).validate())
			reads.clear()
			const depth = captureContractError(() => validateShape(source))

			for (const error of [direct, depth]) {
				expect(error.message).toBe('validateShape: every node must be a recognized shape')
				expect(error.code).toBe('structure')
				expect(error.context).toEqual({ path: [] })
				expect(Object.hasOwn(error, 'cause')).toBe(false)
			}
		}

		// `createContract` meets these two sources through OWNERSHIP, and the two
		// answers differ for a reason worth stating. A refusal to reveal the `category`
		// descriptor stops the capture, so the contract refuses in ownership's own
		// vocabulary. A field that lies from its THIRD read is never asked a third
		// time, because one population needs two agreeing reads and no more — so
		// the contract compiles the population it captured, and the phase this
		// source kept in reserve is unreachable rather than merely unused.
		reads.clear()
		const refused = captureContractError(() => createContract(descriptor))

		expect(refused.message).toBe('cloneShape: failed to create an owned shape snapshot')
		expect(refused.code).toBe('clone')
		expect(refused.context).toEqual({ shape: 'shape' })

		reads.clear()
		const compiled = createContract(field)

		expect(reads.value).toBe(2)
		expect(compiled.schema).toEqual({ type: 'string', minLength: 1 })
		expect(compiled.is('x')).toBe(true)
		expect(compiled.is('')).toBe(false)
	})

	it('never retains a stale fallback after a valid raw pattern', () => {
		const schema: JSONSchema = { pattern: 'valid' }
		Object.defineProperty(schema, 'minLength', {
			enumerable: true,
			configurable: true,
			get() {
				throw new Error('later raw read')
			},
		})

		const error = captureContractError(() =>
			new ShapeValidator({ category: 'raw', schema }).validate(),
		)

		expect(error.message).toBe('validateShape: every node must be a recognized shape')
		expect(error.code).toBe('structure')
		expect(error.context).toEqual({ path: ['schema'] })
		expect(Object.hasOwn(error, 'cause')).toBe(false)
	})

	it('never retains a stale fallback across shape nodes', () => {
		const sibling = new Proxy({ category: 'string' } satisfies ContractShape, {
			getOwnPropertyDescriptor(target, property) {
				if (property === 'category') throw new Error('later sibling descriptor')
				return Reflect.getOwnPropertyDescriptor(target, property)
			},
		})
		const source: ContractShape = {
			category: 'object',
			properties: {
				pattern: { category: 'raw', schema: { pattern: 'valid' } },
				sibling,
			},
		}

		const error = captureContractError(() => new ShapeValidator(source).validate())

		expect(error.message).toBe('validateShape: every node must be a recognized shape')
		expect(error.code).toBe('structure')
		expect(error.context).toEqual({ path: ['properties', 'sibling'] })
		expect(Object.hasOwn(error, 'cause')).toBe(false)
	})

	it('translates thrown validation regions to their exact structure paths', () => {
		const propertiesReads = new ObservationCounter()
		const object = new Proxy({ category: 'object', properties: {} } satisfies ContractShape, {
			get(target, property, receiver) {
				if (property !== 'properties') return Reflect.get(target, property, receiver)
				propertiesReads.increment()
				if (propertiesReads.value > 2) throw new Error('properties read')
				return target.properties
			},
		})
		const variantsReads = new ObservationCounter()
		const union = new Proxy(
			{ category: 'union', variants: [{ category: 'string' }] } satisfies ContractShape,
			{
				get(target, property, receiver) {
					if (property !== 'variants') return Reflect.get(target, property, receiver)
					variantsReads.increment()
					if (variantsReads.value > 2) throw new Error('variants read')
					return target.variants
				},
			},
		)
		const valuesReads = new ObservationCounter()
		const literal = new Proxy({ category: 'literal', values: ['value'] } satisfies ContractShape, {
			get(target, property, receiver) {
				if (property !== 'values') return Reflect.get(target, property, receiver)
				valuesReads.increment()
				if (valuesReads.value > 2) throw new Error('values read')
				return target.values
			},
		})
		const schema = new Proxy<JSONSchema>(
			{},
			{
				ownKeys() {
					throw new Error('raw keys')
				},
			},
		)
		const entries: ReadonlyArray<readonly [ContractShape, readonly string[]]> = [
			[object, ['properties']],
			[union, ['variants']],
			[literal, ['values']],
			[{ category: 'raw', schema }, ['schema']],
		]

		for (const [source, path] of entries) {
			const error = captureContractError(() => new ShapeValidator(source).validate())
			expect(error.message).toBe('validateShape: every node must be a recognized shape')
			expect(error.code).toBe('structure')
			expect(error.context).toEqual({ path })
			expect(Object.hasOwn(error, 'cause')).toBe(false)
		}

		const pattern = captureContractError(() =>
			new ShapeValidator({ category: 'raw', schema: { pattern: '[' } }).validate(),
		)
		expect(pattern.message).toBe('validateShape: raw schema pattern must be valid')
		expect(pattern.code).toBe('structure')
		expect(pattern.context).toEqual({ path: ['schema', 'pattern'] })
		expect(Object.hasOwn(pattern, 'cause')).toBe(false)
	})

	it('refuses impossible raw populations before indexed work', () => {
		for (const entry of [
			{
				keyword: 'enum',
				message: 'validateShape: raw schema enum must be a non-empty array',
			},
			{
				keyword: 'required',
				message: 'validateShape: raw schema required must be an array',
			},
			{
				keyword: 'anyOf',
				message: 'validateShape: raw schema unions must be non-empty arrays',
			},
			{
				keyword: 'oneOf',
				message: 'validateShape: raw schema unions must be non-empty arrays',
			},
		]) {
			const reads = new ObservationCounter()
			const population = new Proxy<unknown[]>([], {
				get(target, property, receiver) {
					if (property === 'length') return 2 ** 32
					return Reflect.get(target, property, receiver)
				},
				getOwnPropertyDescriptor(target, property) {
					if (property === '0') {
						reads.increment()
						throw new Error('index descriptor must not be read')
					}
					return Reflect.getOwnPropertyDescriptor(target, property)
				},
			})
			const schema: JSONSchema = {}
			Reflect.set(schema, entry.keyword, population)

			const error = captureContractError(() =>
				new ShapeValidator({ category: 'raw', schema }).validate(),
			)

			expect(error.message).toBe(entry.message)
			expect(error.code).toBe('structure')
			expect(error.context?.path).toEqual(['schema', entry.keyword])
			expect(reads.value).toBe(0)
		}

		new ShapeValidator({ category: 'raw', schema: { enum: ['value'] } }).validate()
		new ShapeValidator({ category: 'raw', schema: { required: ['value'] } }).validate()
		new ShapeValidator({ category: 'raw', schema: { anyOf: [{}] } }).validate()
		new ShapeValidator({ category: 'raw', schema: { oneOf: [{}] } }).validate()
	})

	it('refuses native-maximum direct union and literal populations at their container paths', () => {
		const directUnion = createNativeMaximumSparseArray<ContractShape>()
		const directUnionError = captureContractError(() =>
			new ShapeValidator({ category: 'union', variants: directUnion.value }).validate(),
		)
		expect(directUnionError.code).toBe('structure')
		expect(directUnionError.message).toBe('validateShape: variants must be a dense data array')
		expect(directUnionError.context?.path).toEqual(['variants'])
		expect(Object.hasOwn(directUnionError, 'cause')).toBe(false)
		expect(directUnion.probes).toEqual([])

		const eagerUnion = createNativeMaximumSparseArray<ContractShape>()
		const eagerUnionError = captureContractError(() =>
			validateShape({ category: 'union', variants: eagerUnion.value }),
		)
		expect(eagerUnionError.message).toBe('validateShape: variants must be a dense data array')
		expect(eagerUnionError.context?.path).toEqual(['variants'])
		expect(Object.hasOwn(eagerUnionError, 'cause')).toBe(false)
		expect(eagerUnion.probes).toEqual([])

		const directLiteral = createNativeMaximumSparseArray<LiteralValue>()
		const directLiteralError = captureContractError(() =>
			new ShapeValidator({ category: 'literal', values: directLiteral.value }).validate(),
		)
		expect(directLiteralError.code).toBe('structure')
		expect(directLiteralError.message).toBe('validateShape: values must be a dense data array')
		expect(directLiteralError.context?.path).toEqual(['values'])
		expect(Object.hasOwn(directLiteralError, 'cause')).toBe(false)
		expect(directLiteral.probes).toEqual([])

		const eagerLiteral = createNativeMaximumSparseArray<LiteralValue>()
		const eagerLiteralError = captureContractError(() =>
			validateShape({ category: 'literal', values: eagerLiteral.value }),
		)
		expect(eagerLiteralError.message).toBe('validateShape: values must be a dense data array')
		expect(eagerLiteralError.context?.path).toEqual(['values'])
		expect(Object.hasOwn(eagerLiteralError, 'cause')).toBe(false)
		expect(eagerLiteral.probes).toEqual([])
	})

	it('bounds native-maximum raw array populations with their existing density rules', () => {
		for (const entry of [
			{ keyword: 'enum', message: 'validateShape: raw schema enum must be dense' },
			{ keyword: 'required', message: 'validateShape: raw schema required must be dense' },
			{ keyword: 'anyOf', message: 'validateShape: raw schema unions must be dense arrays' },
			{ keyword: 'oneOf', message: 'validateShape: raw schema unions must be dense arrays' },
		]) {
			const fixture = createNativeMaximumSparseArray<unknown>()
			const schema: JSONSchema = {}
			Reflect.set(schema, entry.keyword, fixture.value)
			const error = captureContractError(() =>
				new ShapeValidator({ category: 'raw', schema }).validate(),
			)

			expect(error.code).toBe('structure')
			expect(error.message).toBe(entry.message)
			expect(error.context?.path).toEqual(['schema', entry.keyword])
			expect(fixture.probes).toEqual([])
		}
	})

	it('allows shared DAG children while rejecting shape and raw-schema cycles in their old channels', () => {
		const shared: ContractShape = { category: 'string' }
		new ShapeValidator({
			category: 'object',
			properties: { first: shared, second: shared },
		}).validate()

		const shapeCycle: ContractShape = { category: 'array', items: shared }
		Reflect.set(shapeCycle, 'items', shapeCycle)
		const cycleError = captureContractError(() => new ShapeValidator(shapeCycle).validate())
		expect(cycleError.code).toBe('cycle')
		expect(cycleError.context?.path).toEqual(['items'])

		const schema: Record<string, unknown> = {}
		Reflect.set(schema, 'items', schema)
		const rawError = captureContractError(() =>
			new ShapeValidator({ category: 'raw', schema }).validate(),
		)
		expect(rawError.code).toBe('structure')
		expect(rawError.message).toBe('validateShape: a raw schema may not contain a cycle')
		expect(rawError.context?.path).toEqual(['schema', 'items'])
	})

	it.each([
		['domain-cycle-structure', ['domain', 'cycle', 'structure']],
		['structure-domain-cycle', ['structure', 'domain', 'cycle']],
	] satisfies ReadonlyArray<readonly [string, ReadonlyArray<'domain' | 'cycle' | 'structure'>]>)(
		'keeps structure before cycle before domain for %s insertion order',
		(_name, order) => {
			const source = createShapeValidationCase(order)
			const structure = captureContractError(() => new ShapeValidator(source).validate())
			expect(structure.code).toBe('structure')

			if (source.category !== 'object') throw new Error('expected object shape')
			Reflect.deleteProperty(source.properties, 'structure')
			const cycle = captureContractError(() => new ShapeValidator(source).validate())
			expect(cycle.code).toBe('cycle')

			Reflect.deleteProperty(source.properties, 'cycle')
			const domain = captureContractError(() => new ShapeValidator(source).validate())
			expect(domain.code).toBe('bound')
		},
	)

	it('keeps structure precedence on a cyclic graph without measuring depth', () => {
		const source = createShapeValidationCase(['domain', 'cycle', 'structure'])
		if (source.category !== 'object') throw new Error('expected object shape')
		const deep = Array.from({ length: COMPILE_DEPTH_LIMIT + 1 }).reduce<ContractShape>(
			(node) => ({ category: 'array', items: node }),
			{ category: 'string' },
		)
		Reflect.set(source.properties, 'depth', deep)

		const error = captureContractError(() => new ShapeValidator(source).validate())

		expect(error.code).toBe('structure')
	})

	it('validates present raw population members even when their captured value is undefined', () => {
		const propertyMembers: Record<string, JSONSchema> = {}
		Reflect.set(propertyMembers, 'value', undefined)
		const anyOf: JSONSchema[] = []
		Reflect.set(anyOf, '0', undefined)
		const oneOf: JSONSchema[] = []
		Reflect.set(oneOf, '0', undefined)
		const nullProperties: Record<string, JSONSchema> = {}
		Reflect.set(nullProperties, 'value', null)
		const nullAnyOf: JSONSchema[] = []
		Reflect.set(nullAnyOf, '0', null)
		const nullOneOf: JSONSchema[] = []
		Reflect.set(nullOneOf, '0', null)

		for (const [schema, path] of [
			[{ properties: propertyMembers }, ['schema', 'properties', 'value']],
			[{ anyOf }, ['schema', 'anyOf', '0']],
			[{ oneOf }, ['schema', 'oneOf', '0']],
			[{ properties: nullProperties }, ['schema', 'properties', 'value']],
			[{ anyOf: nullAnyOf }, ['schema', 'anyOf', '0']],
			[{ oneOf: nullOneOf }, ['schema', 'oneOf', '0']],
		] satisfies ReadonlyArray<readonly [JSONSchema, readonly string[]]>) {
			const shape = { category: 'raw', schema } satisfies ContractShape
			const errors = [
				captureContractError(() => new ShapeValidator(shape).validate()),
				captureContractError(() => validateShape(shape)),
			]
			for (const error of errors) {
				expect(error.message).toBe('validateShape: every raw schema child must be a plain record')
				expect(error.code).toBe('structure')
				expect(error.context).toEqual({ path })
				expect(Object.hasOwn(error, 'cause')).toBe(false)
			}
		}

		for (const schema of [
			{},
			{ properties: {} },
			{ properties: { value: {} } },
			{ anyOf: [{}] },
			{ oneOf: [{}] },
			createUndefinedSchema('items'),
			createUndefinedSchema('additionalProperties'),
		] satisfies readonly JSONSchema[]) {
			new ShapeValidator({ category: 'raw', schema }).validate()
			validateShape({ category: 'raw', schema })
		}

		for (const keyword of ['anyOf', 'oneOf']) {
			const sparse: JSONSchema[] = []
			sparse.length = 1
			const schema: JSONSchema = {}
			Reflect.set(schema, keyword, sparse)
			const error = captureContractError(() =>
				new ShapeValidator({ category: 'raw', schema }).validate(),
			)
			expect(error.message).toBe('validateShape: raw schema unions must be dense arrays')
			expect(error.code).toBe('structure')
			expect(error.context).toEqual({ path: ['schema', keyword] })
		}
	})

	it('refuses flagged declarations while never observing an own pattern accessor', () => {
		// The pattern is genuinely flagged; its own `source` / `flags` accessors are
		// decoys the gate never consults, because both are read through the
		// accessors captured from `RegExp.prototype`. The zero tallies are the
		// proof — and `toString` stays unobserved as before, since the quoted text
		// is composed from the captured scalars.
		const pattern = /a/i
		const sourceReads = new ObservationCounter()
		const flagsReads = new ObservationCounter()
		const stringReads = new ObservationCounter()
		Object.defineProperty(pattern, 'source', {
			get() {
				sourceReads.increment()
				return 'a'
			},
		})
		Object.defineProperty(pattern, 'flags', {
			get() {
				flagsReads.increment()
				return 'i'
			},
		})
		Object.defineProperty(pattern, 'toString', {
			get() {
				stringReads.increment()
				throw new Error('pattern stringification must not be observed')
			},
		})

		const error = captureContractError(() =>
			new ShapeValidator({ category: 'string', pattern }).validate(),
		)

		expect(error.message).toBe(
			'validateShape: a string shape pattern must not use flags; use inline pattern constructs instead',
		)
		expect(error.code).toBe('pattern')
		expect(error.context).toEqual({ path: [], shape: 'string', received: '/a/i' })
		expect(error.context?.limit).toBeUndefined()
		expect(Object.hasOwn(error, 'cause')).toBe(false)
		expect(sourceReads.value).toBe(0)
		expect(flagsReads.value).toBe(0)
		expect(stringReads.value).toBe(0)

		const nested = captureContractError(() =>
			new ShapeValidator({
				category: 'object',
				properties: { value: { category: 'string', pattern: /a/i } },
			}).validate(),
		)
		expect(nested.context).toEqual({
			path: ['properties', 'value'],
			shape: 'string',
			received: '/a/i',
		})

		new ShapeValidator({ category: 'string', pattern: /a/ }).validate()
		new ShapeValidator({ category: 'string', pattern: /[aA]/ }).validate()
	})

	it('keeps bound, flag, range, and global validation tiers in declaration order', () => {
		const min = captureContractError(() =>
			new ShapeValidator({ category: 'string', min: -1, pattern: /a/i }).validate(),
		)
		expect(min.code).toBe('bound')
		expect(min.message).toContain('string shape min')

		const max = captureContractError(() =>
			new ShapeValidator({ category: 'string', max: -1, pattern: /a/i }).validate(),
		)
		expect(max.code).toBe('bound')
		expect(max.message).toContain('string shape max')

		const flags = captureContractError(() =>
			new ShapeValidator({ category: 'string', min: 2, max: 1, pattern: /a/i }).validate(),
		)
		expect(flags.code).toBe('pattern')
		expect(flags.message).toContain('must not use flags')

		const range = captureContractError(() =>
			new ShapeValidator({ category: 'string', min: 2, max: 1, pattern: /a/ }).validate(),
		)
		expect(range.code).toBe('range')

		const properties: Record<string, ContractShape> = {
			domain: { category: 'string', pattern: /a/i },
		}
		const cycle: ContractShape = { category: 'array', items: { category: 'string' } }
		Reflect.set(cycle, 'items', cycle)
		Reflect.set(properties, 'cycle', cycle)
		Reflect.set(properties, 'structure', null)
		const source = { category: 'object', properties } satisfies ContractShape

		expect(captureContractError(() => new ShapeValidator(source).validate()).code).toBe('structure')
		Reflect.deleteProperty(properties, 'structure')
		expect(captureContractError(() => new ShapeValidator(source).validate()).code).toBe('cycle')
		Reflect.deleteProperty(properties, 'cycle')
		expect(captureContractError(() => new ShapeValidator(source).validate()).code).toBe('pattern')

		const deep = Array.from({ length: COMPILE_DEPTH_LIMIT + 1 }).reduce<ContractShape>(
			(node) => ({ category: 'array', items: node }),
			{ category: 'string' },
		)
		Reflect.set(properties, 'depth', deep)
		expect(captureContractError(() => new ShapeValidator(source).validate()).code).toBe('depth')
	})

	it('exposes a ContractError at every validator door while each dispatch on its path is redirected', () => {
		// `validate` contains its whole traversal, but a contained failure it did
		// not author was rethrown verbatim, so the caller's raw value left a door
		// whose documented contract is a ContractError. The corpus covers both
		// reaches: a replaced member the intrinsic owns, and a polluted name it
		// does not, which an unqualified diagnostic read consults.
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
			// The symbol-keyed row the corpus could not previously express: the
			// containment below asks whether this package authored a contained
			// failure, and that question used to run through a caller-writable hook.
			{
				label: 'ContractError[Symbol.hasInstance]',
				target: ContractError,
				key: Symbol.hasInstance,
				via: 'pollution',
			},
		]
		// Both populations matter: a declaration that validates never constructs a
		// diagnostic, so only a REFUSED declaration reaches the reads a polluted
		// prototype answers.
		const valid: ContractShape = {
			category: 'object',
			properties: { name: { category: 'string', min: 1 } },
		}
		const malformed: ContractShape = { category: 'object', properties: {} }
		Reflect.set(malformed.category === 'object' ? malformed.properties : {}, 'name', null)
		const doors: ReadonlyArray<{
			readonly name: string
			readonly open: (shape: ContractShape) => void
		}> = [
			{ name: 'ShapeValidator.validate', open: validateSource },
			{ name: 'validateShape', open: validateShape },
		]
		// A row that never armed is reported rather than skipped: the escape check
		// below sees a non-`ContractError` and names the row, so an instrument that
		// silently failed to install cannot be read as a clean sweep.
		const unarmed: Result<unknown> = { success: false, error: 'not armed' }
		const subjects = [
			{ name: 'valid', shape: valid },
			{ name: 'malformed', shape: malformed },
		]
		const escaped = intrinsics.flatMap((intrinsic) => {
			const sentinel = Object.freeze({ stage: intrinsic.label })
			return doors.flatMap((door) =>
				subjects
					.map((subject) => ({
						subject,
						outcome: redirectIntrinsic(intrinsic, sentinel, (armed) =>
							armed ? attempt(() => door.open(subject.shape)) : unarmed,
						),
					}))
					.filter(({ outcome }) => !outcome.success && !isContractError(outcome.error))
					.map(({ subject }) => `${intrinsic.label} at ${door.name} (${subject.name})`),
			)
		})

		expect(escaped).toEqual([])
	})

	it('keeps its authored diagnostic while the caller poisons ContractError recognition', () => {
		// The traversal is contained, and the containment asks ONE question about
		// the contained failure: did this package author it? Answering that with
		// `instanceof` routes the question through `Symbol.hasInstance`, a
		// caller-writable hook — so a caller who answers `false` makes the
		// validator fail to recognize its OWN error, rewrap it as an unreadable
		// reflection failure, and lose the path that names the defect.
		const source: ContractShape = {
			category: 'object',
			properties: { a: { category: 'string', min: -1 } },
		}
		const clean = captureContractError(() => new ShapeValidator(source).validate())
		const poisoned = pollutePrototype(
			ContractError,
			Symbol.hasInstance,
			() => denyRecognition,
			() => attempt(() => new ShapeValidator(source).validate()),
		)

		expect(clean.context?.path).toEqual(['properties', 'a'])
		expect(poisoned.success).toBe(false)
		if (poisoned.success) throw new Error('expected the poisoned validation to refuse')
		const refusal = poisoned.error
		expect(isContractError(refusal)).toBe(true)
		if (!isContractError(refusal)) throw new Error('expected a ContractError')
		expect({
			path: refusal.context?.path,
			code: refusal.code,
			message: refusal.message,
			cause: refusal.cause,
		}).toEqual({
			path: ['properties', 'a'],
			code: clean.code,
			message: clean.message,
			cause: undefined,
		})
	})

	it('rechecks and accepts a repaired flagged declaration on the same validator', () => {
		const source: ContractShape = { category: 'string', pattern: /a/i }
		const validator = new ShapeValidator(source)

		expect(captureContractError(() => validator.validate()).code).toBe('pattern')
		Reflect.set(source, 'pattern', /a/)
		validator.validate()
		Reflect.set(source, 'pattern', /[aA]/)
		validator.validate()
	})
})

describe('the raw-schema gate decides through captured operations', () => {
	// Two documented refusals of `rawShape` / `validateShape` were decided by
	// a live global read and by a caller-writable membership test, so a caller
	// could make a malformed schema compile clean without anything throwing.

	it('refuses an invalid pattern while globalThis.RegExp is a non-throwing stub', () => {
		const outcome = replaceIntrinsic(globalThis, 'RegExp', createPatternStub, () =>
			attempt(() => rawShape({ type: 'string', pattern: '(' })),
		)

		expect(outcome.success).toBe(false)
		expect(!outcome.success && isContractError(outcome.error)).toBe(true)
	})

	it('accepts a valid pattern while globalThis.RegExp is a non-throwing stub', () => {
		// The control the refusal probe is worthless without: the captured read has
		// to keep ACCEPTING too, or the test would pass for a gate that refuses
		// everything.
		const outcome = replaceIntrinsic(globalThis, 'RegExp', createPatternStub, () =>
			attempt(() => rawShape({ type: 'string', pattern: '^a+$' })),
		)

		expect(outcome.success).toBe(true)
	})

	it('refuses a duplicated raw enum while Set.prototype.has answers false', () => {
		const outcome = replaceIntrinsic(Set.prototype, 'has', denyRecognition, () =>
			attempt(() => rawShape({ type: 'string', enum: ['a', 'a'] })),
		)

		expect(outcome.success).toBe(false)
		expect(!outcome.success && isContractError(outcome.error)).toBe(true)
	})

	it('refuses a duplicated required list while Set.prototype.has answers false', () => {
		const outcome = replaceIntrinsic(Set.prototype, 'has', denyRecognition, () =>
			attempt(() => rawShape({ type: 'object', required: ['a', 'a'] })),
		)

		expect(outcome.success).toBe(false)
	})

	it('accepts a distinct raw enum while Set.prototype.has answers true', () => {
		const outcome = replaceIntrinsic(Set.prototype, 'has', acceptRecognition, () =>
			attempt(() => rawShape({ type: 'string', enum: ['a', 'b'] })),
		)

		expect(outcome.success).toBe(true)
	})
})

describe('one observation per unique node per call (R6-A)', () => {
	it('observes a shared node no more often than a node reached through one edge', () => {
		// The baseline the counts below are meaningful against: one node, one
		// incoming edge, one observation.
		const alone = new ObservedShape()
		validateShape(buildStaircaseShape(alone.shape, 1))
		const once = alone.reads
		expect(once).toBeGreaterThan(0)

		// The same node reached through sixteen edges, each one level deeper than
		// the last — the order that used to force a fresh observation per edge,
		// because a subtree cleared from a shallow start says nothing about a
		// deeper one under a per-depth memo.
		const shared = new ObservedShape()
		validateShape(buildStaircaseShape(shared.shape, 16))
		expect(shared.reads).toBe(once)

		// Declaration order must not decide it either: deepest edge first is the
		// arrangement the old memo happened to handle well.
		const reversed = new ObservedShape()
		const properties = Object.fromEntries(
			Array.from({ length: 16 }, (_, index) => {
				const level = 16 - index
				const shape = Array.from({ length: level }).reduce<ContractShape>(
					(node) => ({ category: 'array', items: node }),
					reversed.shape,
				)
				return [`k${String(level)}`, shape]
			}),
		)
		validateShape({ category: 'object', properties })
		expect(reversed.reads).toBe(once)
	})

	it('starts a fresh observation for every new call, so a live source is re-read', () => {
		const live = new ObservedShape()
		const shape = buildStaircaseShape(live.shape, 4)
		validateShape(shape)
		const first = live.reads
		expect(first).toBeGreaterThan(0)

		live.clear()
		validateShape(shape)
		expect(live.reads).toBe(first)

		// And through a fresh validator, which is what every eager door builds.
		live.clear()
		new ShapeValidator(shape).validate()
		expect(live.reads).toBe(first)
	})

	it('inspects every incoming edge even though it observes the node once', () => {
		// Placement is a property of the SLOT, so the capture may not answer it. The
		// legal first edge must not license the illegal second one.
		const inner = stringShape()
		const misplaced = optionalShape(inner)
		const error = captureContractError(() =>
			validateShape({
				category: 'object',
				properties: {
					legal: misplaced,
					host: { category: 'array', items: misplaced },
				},
			}),
		)

		expect(error.code).toBe('placement')
		expect(error.context?.path).toEqual(['properties', 'host', 'items'])

		// Control: the same node in two legal slots still compiles, so the rule is
		// about placement rather than about reuse.
		expect(() =>
			validateShape({ category: 'object', properties: { a: misplaced, b: misplaced } }),
		).not.toThrow()
	})

	it('still refuses a later edge that reaches a corrupt node', () => {
		// A shared parent whose SECOND incoming edge is the one that reaches the
		// corruption: capturing the parent once must not make the walk stop looking
		// at what its edges lead to.
		const corrupt: ContractShape = { category: 'string' }
		const host: ContractShape = { category: 'array', items: corrupt }
		Reflect.set(corrupt, 'category', 'not-a-category')

		const error = captureContractError(() =>
			validateShape({
				category: 'object',
				properties: { first: stringShape(), second: host, third: host },
			}),
		)
		expect(error.code).toBe('structure')
		expect(error.context?.path).toEqual(['properties', 'second', 'items'])
	})
})

describe('depth is measured over the captured graph (R6-A)', () => {
	it('finds a violation that only the longest path through a shared node reaches', () => {
		// Every individual edge is legal; only the composition overshoots. A walk
		// that skipped a node because a shallower edge had cleared it would report
		// nothing here.
		const half = Math.floor(COMPILE_DEPTH_LIMIT / 2) + 1
		const tail = Array.from({ length: half }).reduce<ContractShape>(
			(node) => ({ category: 'array', items: node }),
			stringShape(),
		)
		const shape = Array.from({ length: half }).reduce<ContractShape>(
			(node) => ({ category: 'array', items: node }),
			tail,
		)

		const error = captureContractError(() => validateShape(shape))
		expect(error.code).toBe('depth')
		expect(error.message).toBe('validateShape: a shape exceeds the compilation depth limit')
		expect(error.context?.limit).toBe(COMPILE_DEPTH_LIMIT)

		// Control: one level shallower is accepted, so the bound is the bound and
		// not an artifact of the measurement.
		const inside = Array.from({ length: COMPILE_DEPTH_LIMIT }).reduce<ContractShape>(
			(node) => ({ category: 'array', items: node }),
			stringShape(),
		)
		expect(() => validateShape(inside)).not.toThrow()
	})

	it('names the earliest offending path in declaration order', () => {
		// Two properties both overshoot; the diagnosis must name the first one a
		// pre-order walk would have reached, not whichever the measurement visited.
		// The tower is written out rather than built, because every builder runs
		// this same gate and would refuse it before the test could hand it over.
		const tower = Array.from({ length: COMPILE_DEPTH_LIMIT }).reduce<ContractShape>(
			(node) => ({ category: 'array', items: node }),
			{ category: 'string' },
		)
		const error = captureContractError(() =>
			validateShape({ category: 'object', properties: { alpha: tower, beta: tower } }),
		)

		expect(error.code).toBe('depth')
		const path = error.context?.path
		expect(Array.isArray(path)).toBe(true)
		if (!Array.isArray(path)) throw new Error('expected array path')
		expect(path[0]).toBe('properties')
		expect(path[1]).toBe('alpha')
		expect(path.length).toBe(COMPILE_DEPTH_LIMIT + 2)
	})

	it('reconstructs a witness whose deepest step is a slot holding no shape at all', () => {
		// The reconstruction descends through captured nodes, and the last step of
		// this path has nothing captured behind it: the offending slot holds a
		// number. Depth still outranks the structural refusal the same slot earns,
		// and the path still names every level it took to get there.
		const deepest: ContractShape = { category: 'array', items: { category: 'string' } }
		Reflect.set(deepest, 'items', 42)
		const tower = Array.from({ length: COMPILE_DEPTH_LIMIT }).reduce<ContractShape>(
			(node) => ({ category: 'array', items: node }),
			deepest,
		)
		const error = captureContractError(() => validateShape(tower))

		expect(error.code).toBe('depth')
		const path = error.context?.path
		expect(Array.isArray(path) ? path.length : 0).toBe(COMPILE_DEPTH_LIMIT + 1)

		// Control: the same corrupt slot one level shallower is a STRUCTURE refusal,
		// so the verdict above is the depth rule outranking it rather than the only
		// rule that could fire.
		const slot: ContractShape = { category: 'array', items: { category: 'string' } }
		Reflect.set(slot, 'items', 42)
		const shallow = Array.from({ length: COMPILE_DEPTH_LIMIT - 1 }).reduce<ContractShape>(
			(node) => ({ category: 'array', items: node }),
			slot,
		)
		expect(captureContractError(() => validateShape(shallow)).code).toBe('structure')
	})

	it('refuses cycles both inside and beyond the depth limit', () => {
		const looped: ContractShape = { category: 'array', items: { category: 'string' } }
		Reflect.set(looped, 'items', looped)
		const near = captureContractError(() => validateShape(looped))
		expect(near.code).toBe('cycle')

		const buried = Array.from({ length: COMPILE_DEPTH_LIMIT + 1 }).reduce<ContractShape>(
			(node) => ({ category: 'array', items: node }),
			looped,
		)
		expect(captureContractError(() => validateShape(buried)).code).toBe('cycle')
	})

	it('answers a cyclic declaration without re-reading the caller source', () => {
		// Shared nodes are observed once even when the graph is cyclic.
		const observed = new ObservedShape()
		const looped: ContractShape = { category: 'object', properties: {} }
		Reflect.set(looped, 'properties', {
			near: observed.shape,
			far: { category: 'array', items: { category: 'array', items: observed.shape } },
			back: looped,
		})
		const error = captureContractError(() => validateShape(looped))
		expect(error.code).toBe('cycle')
		const cyclic = observed.reads

		observed.clear()
		validateShape({ category: 'object', properties: { leaf: observed.shape } })
		expect(cyclic).toBe(observed.reads)
	})

	it('refuses cycles independently of alias length while measuring acyclic twins', () => {
		// Alias length cannot change a cyclic graph into an acyclic one.
		for (const links of [1, 2, 3]) {
			const deep = Array.from({ length: 510 }).reduce<ContractShape>(
				(node) => ({ category: 'object', properties: { k0: node } }),
				{ category: 'string' },
			)
			const loopedProperties: Record<string, ContractShape> = {}
			const looped: ContractShape = { category: 'object', properties: loopedProperties }
			const fork: ContractShape = {
				category: 'object',
				properties: { p: { category: 'object', properties: { x: looped } }, q: deep },
			}
			loopedProperties.back = fork
			const alias = Array.from({ length: links }).reduce<ContractShape>(
				(node) => ({ category: 'object', properties: { k0: node } }),
				looped,
			)
			const root: ContractShape = { category: 'object', properties: { a: fork, b: alias } }
			const error = captureContractError(() => validateShape(root))
			expect(error.code).toBe('cycle')
			expect(error.message).toBe('validateShape: a shape graph may not contain a cycle')
			// The rule lives in one engine, but a repair proven at one door is a
			// hypothesis at the others, so the typed entry point is asked too.
			expect(captureContractError(() => createContract(root)).code).toBe('cycle')
		}

		// Control one: the same graph with the back edge pointing at a distinct
		// structural twin instead of the ancestor. It is acyclic, so the ordered
		// depth measurement answers it, reporting depth at
		// every alias length, proving the route really does overshoot.
		for (const links of [1, 2, 3]) {
			const deep = Array.from({ length: 510 }).reduce<ContractShape>(
				(node) => ({ category: 'object', properties: { k0: node } }),
				{ category: 'string' },
			)
			const twin: ContractShape = {
				category: 'object',
				properties: {
					p: { category: 'object', properties: { x: { category: 'object', properties: {} } } },
					q: deep,
				},
			}
			const looped: ContractShape = { category: 'object', properties: { back: twin } }
			const fork: ContractShape = {
				category: 'object',
				properties: { p: { category: 'object', properties: { x: looped } }, q: deep },
			}
			const alias = Array.from({ length: links }).reduce<ContractShape>(
				(node) => ({ category: 'object', properties: { k0: node } }),
				looped,
			)
			expect(
				captureContractError(() =>
					validateShape({ category: 'object', properties: { a: fork, b: alias } }),
				).code,
			).toBe('depth')
		}

		// Control two: the same cycle with the deep chain removed. Nothing
		// overshoots, so the cycle is the only diagnosis left and it is reported at
		// every alias length, because capture detects the back edge.
		for (const links of [1, 2, 3]) {
			const loopedProperties: Record<string, ContractShape> = {}
			const looped: ContractShape = { category: 'object', properties: loopedProperties }
			const fork: ContractShape = {
				category: 'object',
				properties: { p: { category: 'object', properties: { x: looped } } },
			}
			loopedProperties.back = fork
			const alias = Array.from({ length: links }).reduce<ContractShape>(
				(node) => ({ category: 'object', properties: { k0: node } }),
				looped,
			)
			expect(
				captureContractError(() =>
					validateShape({ category: 'object', properties: { a: fork, b: alias } }),
				).code,
			).toBe('cycle')
		}
	})

	it('keeps the cyclic verdict independent of the order two sibling keys are declared in', () => {
		// Sibling order changes the cycle witness path, but not the cycle verdict.
		const verdicts: string[] = []
		for (const variant of ['both', 'second', 'swapped']) {
			const loopProperties: Record<string, ContractShape> = {}
			const hubProperties: Record<string, ContractShape> = {}
			const midProperties: Record<string, ContractShape> = {}
			const tailProperties: Record<string, ContractShape> = {}
			const loop: ContractShape = { category: 'object', properties: loopProperties }
			const hub: ContractShape = { category: 'object', properties: hubProperties }
			const mid: ContractShape = { category: 'object', properties: midProperties }
			const tail: ContractShape = { category: 'object', properties: tailProperties }
			const toMid = Array.from({ length: 60 }).reduce<ContractShape>(
				(node) => ({ category: 'object', properties: { k0: node } }),
				mid,
			)
			loopProperties.k0 = toMid
			const toHub = Array.from({ length: 196 }).reduce<ContractShape>(
				(node) => ({ category: 'object', properties: { k0: node } }),
				hub,
			)
			midProperties.k0 = toHub
			hubProperties.k0 = tail
			const toLoop = Array.from({ length: 186 }).reduce<ContractShape>(
				(node) => ({ category: 'object', properties: { k0: node } }),
				loop,
			)
			hubProperties.k1 = toLoop
			const toLoopShort = Array.from({ length: 2 }).reduce<ContractShape>(
				(node) => ({ category: 'object', properties: { k0: node } }),
				loop,
			)
			tailProperties.k0 = toLoopShort
			const toTail = Array.from({ length: 64 }).reduce<ContractShape>(
				(node) => ({ category: 'object', properties: { k0: node } }),
				tail,
			)
			const properties: Record<string, ContractShape> =
				variant === 'second'
					? { k1: toTail }
					: variant === 'swapped'
						? { k1: toTail, k0: loop }
						: { k0: loop, k1: toTail }
			const error = captureContractError(() => validateShape({ category: 'object', properties }))
			const path = error.context?.path
			expect(path).toEqual(
				variant === 'both'
					? Array.from({ length: 263 }).flatMap(() => ['properties', 'k0'])
					: [
							'properties',
							'k1',
							...Array.from({ length: 326 }).flatMap(() => ['properties', 'k0']),
						],
			)
			verdicts[verdicts.length] =
				`${error.code}:${Array.isArray(path) ? String(path.length) : 'unknown'}`
		}
		expect(verdicts).toEqual(['cycle:526', 'cycle:654', 'cycle:654'])
	})

	it('answers a cycle beneath a shared tower in the size of the declaration', () => {
		// Twenty-seven authored nodes must not be expanded into their distinct paths.
		const loopProperties: Record<string, ContractShape> = {}
		const loop: ContractShape = { category: 'object', properties: loopProperties }
		loopProperties.self = loop
		const tower = Array.from({ length: 26 }).reduce<ContractShape>(
			(node) => ({ category: 'object', properties: { left: node, right: node } }),
			loop,
		)
		expect(captureContractError(() => validateShape(tower)).code).toBe('cycle')
	})

	it('counts emitted expansion over the shared graph exactly as before', () => {
		const validator = new ShapeValidator(buildSharedDagShape(4))
		validator.validate()
		// 2^(levels+1) - 1 emitted nodes for a binary alias tower of four levels.
		expect(validator.expansion).toBe(31)

		const refused = new ShapeValidator(buildSharedDagShape(20))
		expect(captureContractError(() => validateShape(buildSharedDagShape(20))).code).toBe(
			'expansion',
		)
		expect(refused.expansion).toBeUndefined()
	})
})

describe('raw schema records are inspected once per call (R6-A)', () => {
	it('validates a schema shared by two raw nodes once and still refuses it', () => {
		const shared: JSONSchema = { type: 'object', properties: { value: { type: 'string' } } }
		expect(() =>
			validateShape({
				category: 'object',
				properties: {
					a: { category: 'raw', schema: shared },
					b: { category: 'raw', schema: shared },
				},
			}),
		).not.toThrow()

		const broken: JSONSchema = { type: 'string', minLength: -1 }
		const error = captureContractError(() =>
			validateShape({
				category: 'object',
				properties: {
					a: { category: 'raw', schema: broken },
					b: { category: 'raw', schema: broken },
				},
			}),
		)
		expect(error.code).toBe('structure')
		expect(error.context?.path).toEqual(['properties', 'a', 'schema', 'minLength'])
	})

	it('refuses a raw node whose schema nesting overshoots from its own position', () => {
		const schema = Array.from({ length: COMPILE_DEPTH_LIMIT + 1 }).reduce<JSONSchema>(
			(node) => ({ type: 'array', items: node }),
			{ type: 'string' },
		)
		const error = captureContractError(() => validateShape({ category: 'raw', schema }))
		expect(error.code).toBe('structure')
		expect(error.message).toBe('validateShape: raw schema exceeds the compilation depth limit')
		expect(error.context?.path).toEqual(['schema'])

		// A schema that fits at the root but not once the node is nested: the same
		// record, refused from the deeper position and accepted from the shallow one.
		const modest = Array.from({ length: COMPILE_DEPTH_LIMIT - 2 }).reduce<JSONSchema>(
			(node) => ({ type: 'array', items: node }),
			{ type: 'string' },
		)
		const node: ContractShape = { category: 'raw', schema: modest }
		expect(() => validateShape(node)).not.toThrow()
		expect(
			captureContractError(() =>
				validateShape({
					category: 'array',
					items: { category: 'array', items: { category: 'array', items: node } },
				}),
			).message,
		).toBe('validateShape: raw schema exceeds the compilation depth limit')
	})

	it('names an overshooting occurrence of a shared raw node, whichever edge is declared first', () => {
		// A raw node's schema height is a property of the NODE, but whether it fits
		// is a property of the POSITION. Sharing one raw node between a shallow slot
		// that fits and a deep slot that does not therefore has exactly one honest
		// diagnosis: the deep slot. The refusal used to carry the path of whichever
		// occurrence discovery met FIRST, so the same graph accused a different slot
		// depending on which key was written first — and in one of the two orders it
		// accused a slot the control below proves is legal on its own.
		const schema = Array.from({ length: 8 }).reduce<JSONSchema>(
			(node) => ({ type: 'array', items: node }),
			{ type: 'string' },
		)
		const shared: ContractShape = { category: 'raw', schema }
		const deep = Array.from({ length: 504 }).reduce<ContractShape>(
			(node) => ({ category: 'array', items: node }),
			shared,
		)

		// Control: the shallow slot alone is accepted, so it is not the violation.
		expect(() => validateShape({ category: 'object', properties: { a: shared } })).not.toThrow()

		for (const properties of [
			{ a: shared, b: deep },
			{ b: deep, a: shared },
		]) {
			const error = captureContractError(() => validateShape({ category: 'object', properties }))
			expect(error.code).toBe('structure')
			expect(error.message).toBe('validateShape: raw schema exceeds the compilation depth limit')
			const path = error.context?.path
			expect(Array.isArray(path)).toBe(true)
			if (!Array.isArray(path)) throw new Error('expected array path')
			expect(path.length).toBe(507)
			expect(path.slice(0, 3)).toEqual(['properties', 'b', 'items'])
			expect(path[506]).toBe('schema')

			// The same declaration through the typed entry point, because a repair
			// proven at one door is only a hypothesis at the next one.
			expect(
				captureContractError(() => createContract({ category: 'object', properties })).context
					?.path,
			).toEqual(path)
		}
	})

	it('still refuses a cyclic raw schema and a shared acyclic one', () => {
		const cyclic: JSONSchema = { type: 'object', properties: {} }
		Reflect.set(cyclic, 'properties', { back: cyclic })
		const error = captureContractError(() => validateShape({ category: 'raw', schema: cyclic }))
		expect(error.code).toBe('structure')
		expect(error.message).toBe('validateShape: a raw schema may not contain a cycle')

		// The control that separates sharing from cycling: the same record in two
		// sibling slots is legal and must not be mistaken for a back edge.
		const leaf: JSONSchema = { type: 'string' }
		expect(() =>
			validateShape({
				category: 'raw',
				schema: { type: 'object', properties: { a: leaf, b: leaf } },
			}),
		).not.toThrow()
	})
})

describe('cycle detection on seeded declarations', () => {
	it(
		'preserves acceptance while classifying every cyclic declaration before depth',
		{ timeout: 15_000 },
		() => {
			// This seeded corpus includes both acyclic and cyclic hub-and-chain graphs.
			const draw = seededRandom(20260808)
			const verdicts = Array.from({ length: 400 }, () => {
				const hubCount = 3 + Math.floor(draw() * 4)
				const hubProperties = Array.from(
					{ length: hubCount },
					(): Record<string, ContractShape> => ({}),
				)
				const hubs = hubProperties.map((properties): ContractShape => ({
					category: 'object',
					properties,
				}))
				for (const properties of hubProperties) {
					const edges = 1 + Math.floor(draw() * 3)
					for (const [edge] of Array.from({ length: edges }).entries()) {
						const target = Math.floor(draw() * (hubCount + 1))
						const chosen = hubs[target]
						const leaf: ContractShape = chosen === undefined ? { category: 'string' } : chosen
						const links = 20 + Math.floor(draw() * 180)
						const tail = Array.from({ length: links }).reduce<ContractShape>(
							(node) => ({ category: 'object', properties: { k0: node } }),
							leaf,
						)
						properties[`e${String(edge)}`] = tail
					}
				}
				const root = hubs[0]
				if (root === undefined) return undefined
				const outcome = attempt(() => validateShape(root))
				if (outcome.success) return 'accepted'
				const error = outcome.error
				return isContractError(error) && (error.code === 'cycle' || error.code === 'depth')
					? error.code
					: 'other'
			})
			const tally = {
				accepted: verdicts.filter((verdict) => verdict === 'accepted').length,
				cycle: verdicts.filter((verdict) => verdict === 'cycle').length,
				depth: verdicts.filter((verdict) => verdict === 'depth').length,
				other: verdicts.filter((verdict) => verdict === 'other').length,
			}
			expect(tally).toEqual({ accepted: 46, cycle: 354, depth: 0, other: 0 })
		},
	)
})

describe('ShapeValidator — optional defaults', () => {
	const defaulted: ContractShape = {
		category: 'optional',
		inner: { category: 'number' },
		default: 3,
	}
	const closed: ContractShape = { category: 'object', properties: { a: defaulted } }

	it('accepts a default on a property of a closed object', () => {
		const shapes: readonly ContractShape[] = [
			closed,
			{ category: 'object', properties: { a: defaulted }, additionalProperties: false },
			{ category: 'array', items: closed },
			{ category: 'nullable', inner: closed },
			{ category: 'object', properties: {}, additionalProperties: closed },
			{ category: 'optional', inner: closed, default: {} },
		]
		const wrapped = [
			...shapes.slice(0, 5),
			{ category: 'object', properties: { outer: shapes[5] ?? closed } } satisfies ContractShape,
		]

		expect(wrapped.map((shape) => attempt(() => validateShape(shape)).success)).toEqual(
			wrapped.map(() => true),
		)
	})

	it('refuses a default under a union ancestor with placement', () => {
		const cases: ReadonlyArray<readonly [ContractShape, readonly string[]]> = [
			[
				{ category: 'union', variants: [closed, { category: 'null' }] },
				['variants', '0', 'properties', 'a'],
			],
			[
				{ category: 'union', variants: [{ category: 'null' }, closed], mode: 'oneOf' },
				['variants', '1', 'properties', 'a'],
			],
			[
				{ category: 'union', variants: [{ category: 'array', items: closed }] },
				['variants', '0', 'items', 'properties', 'a'],
			],
			[
				{
					category: 'object',
					properties: { u: { category: 'union', variants: [closed] } },
				},
				['properties', 'u', 'variants', '0', 'properties', 'a'],
			],
		]
		const refusals = cases.map(([shape]) => {
			const error = captureContractError(() => validateShape(shape))
			return [error.code, error.context?.path]
		})

		expect(refusals).toEqual(cases.map(([, path]) => ['placement', path]))
	})

	it('refuses a shared node whichever route discovery reaches first', () => {
		const union: ContractShape = { category: 'union', variants: [closed, { category: 'null' }] }
		const shapes: readonly ContractShape[] = [
			{ category: 'object', properties: { plain: closed, joined: union } },
			{ category: 'object', properties: { joined: union, plain: closed } },
		]
		const refusals = shapes.map((shape) => {
			const error = captureContractError(() => validateShape(shape))
			return [error.code, error.context?.path]
		})
		const path = ['properties', 'joined', 'variants', '0', 'properties', 'a']

		expect(refusals).toEqual([
			['placement', path],
			['placement', path],
		])
	})

	it('refuses a default on a property of an open object with placement', () => {
		const opened: readonly ContractShape[] = [
			{ category: 'object', properties: { a: defaulted }, additionalProperties: true },
			{
				category: 'object',
				properties: { a: defaulted },
				additionalProperties: { category: 'string' },
			},
		]
		const refusals = opened.map((shape) => {
			const error = captureContractError(() => validateShape(shape))
			return [error.code, error.context?.path]
		})

		expect(refusals).toEqual(opened.map(() => ['placement', ['properties', 'a']]))
	})

	it('refuses a shared optional when any slot holding it is open', () => {
		const shape: ContractShape = {
			category: 'object',
			properties: {
				shut: closed,
				loose: { category: 'object', properties: { a: defaulted }, additionalProperties: true },
			},
		}
		const error = captureContractError(() => validateShape(shape))

		expect(error.code).toBe('placement')
		expect(error.context?.path).toEqual(['properties', 'loose', 'properties', 'a'])
	})

	it('refuses a default on an optional whose inner shape admits undefined, with placement', () => {
		const inners: readonly ContractShape[] = [
			{ category: 'undefined' },
			{ category: 'union', variants: [{ category: 'number' }, { category: 'undefined' }] },
			{ category: 'nullable', inner: { category: 'undefined' } },
			{
				category: 'union',
				variants: [{ category: 'nullable', inner: { category: 'undefined' } }],
				mode: 'oneOf',
			},
		]
		const refusals = inners.map((inner) => {
			const shape: ContractShape = {
				category: 'object',
				properties: { a: { category: 'optional', inner, default: 3 } },
			}
			const error = captureContractError(() => validateShape(shape))
			return [error.code, error.context?.path, error.message]
		})
		const message =
			'validateShape: a default may not sit on an optional whose inner shape admits undefined, where a present undefined keeps its key unfilled; remove the default or the undefined arm'

		expect(refusals).toEqual(inners.map(() => ['placement', ['properties', 'a'], message]))
		const built = captureContractError(() =>
			optionalShape(unionShape(numberShape(), undefinedShape()), { default: 3 }),
		)
		expect([built.code, built.message]).toEqual(['placement', message])
	})

	it('keeps a default legal where the inner shape refuses undefined', () => {
		const inners: readonly ContractShape[] = [
			{ category: 'number' },
			{
				category: 'union',
				variants: [
					{ category: 'undefined' },
					{ category: 'nullable', inner: { category: 'undefined' } },
				],
				mode: 'oneOf',
			},
			{ category: 'array', items: { category: 'undefined' } },
		]

		for (const inner of inners) {
			const shape: ContractShape = {
				category: 'object',
				properties: { a: { category: 'optional', inner, default: [] } },
			}
			expect(attempt(() => validateShape(shape)).success).toBe(true)
		}
		expect(() => optionalShape(numberShape(), { default: 3 })).not.toThrow()
		expect(() => objectShape({ a: optionalShape(undefinedShape()) })).not.toThrow()
	})

	it('leaves a bare optional legal in every position a default refuses', () => {
		const bare: ContractShape = { category: 'optional', inner: { category: 'number' } }
		const shapes: readonly ContractShape[] = [
			{ category: 'object', properties: { a: bare }, additionalProperties: true },
			{ category: 'union', variants: [{ category: 'object', properties: { a: bare } }] },
		]

		expect(shapes.map((shape) => attempt(() => validateShape(shape)).success)).toEqual([true, true])
	})

	it('refuses a default the validator cannot read as JSON, with structure at its path', () => {
		const values = buildNonJSONValues()
		const refusals = values.map((value) => {
			const child: Record<string, unknown> = { category: 'optional', inner: stringShape() }
			Reflect.set(child, 'default', value)
			const properties: Record<string, unknown> = { a: child }
			const shape: Record<string, unknown> = { category: 'object', properties }
			const outcome = attempt(() => Reflect.apply(validateShape, undefined, [shape]))
			if (outcome.success) throw new Error('expected a refusal')
			return isContractError(outcome.error) ? [outcome.error.code, outcome.error.context?.path] : []
		})

		expect(refusals).toEqual(values.map(() => ['structure', ['properties', 'a', 'default']]))
	})

	it('refuses an accessor default without invoking it, and an inherited default', () => {
		const counter = new ObservationCounter()
		const accessor: Record<string, unknown> = { category: 'optional', inner: stringShape() }
		Object.defineProperty(accessor, 'default', {
			enumerable: true,
			get: () => counter.increment(),
		})
		const inherited: Record<string, unknown> = Object.create({ default: 3 })
		inherited.category = 'optional'
		inherited.inner = stringShape()
		const outcomes = [accessor, inherited].map((child) =>
			attempt(() =>
				Reflect.apply(validateShape, undefined, [{ category: 'object', properties: { a: child } }]),
			),
		)

		expect(outcomes.map((outcome) => outcome.success)).toEqual([false, false])
		expect(counter.value).toBe(0)
	})

	it('refuses a present undefined default', () => {
		const error = captureContractError(() =>
			validateShape({
				category: 'object',
				properties: { a: createUndefinedOptional({ category: 'number' }) },
			}),
		)

		expect(error.code).toBe('structure')
		expect(error.context?.path).toEqual(['properties', 'a', 'default'])
	})

	it('judges structure only: a default its inner refuses passes this gate', () => {
		const shape: ContractShape = {
			category: 'object',
			properties: {
				a: { category: 'optional', inner: { category: 'number', min: 0 }, default: -5 },
			},
		}

		expect(attempt(() => validateShape(shape)).success).toBe(true)
	})

	it('outranks a placement refusal with an earlier structure refusal', () => {
		const shape: Record<string, unknown> = {
			category: 'object',
			properties: { a: defaulted, b: 1 },
			additionalProperties: true,
		}
		const outcome = attempt(() => Reflect.apply(validateShape, undefined, [shape]))
		if (outcome.success) throw new Error('expected a refusal')

		expect(isContractError(outcome.error) ? outcome.error.code : undefined).toBe('structure')
	})

	it('keeps a raw schema default as a JSON value', () => {
		const accepted: readonly JSONSchema[] = [
			{ type: 'number', default: 3 },
			{ type: 'null', default: null },
			{ type: 'object', default: { nested: [1, 'x', null] } },
			{ default: { type: 'not read as a schema' } },
		]
		const owned = accepted.map((schema) => rawShape(schema).schema.default)

		expect(owned).toEqual(accepted.map((schema) => schema.default))
		expect(compileSchema(rawShape({ type: 'number', default: 3 }))).toEqual({
			type: 'number',
			default: 3,
		})
	})

	it('accepts a raw default of 3 and refuses a raw default that is not JSON', () => {
		expect(rawShape({ default: 3 }).schema.default).toBe(3)
		const malformed: readonly JSONSchema[] = [
			createUndefinedSchema('default'),
			...buildNonJSONValues().map((value) => {
				const schema: JSONSchema = { type: 'number' }
				Reflect.set(schema, 'default', value)
				return schema
			}),
		]
		const refusals = malformed.map((schema) => {
			const error = captureContractError(() => rawShape(schema))
			return [error.code, error.context?.path]
		})

		expect(refusals).toEqual(malformed.map(() => ['structure', ['schema', 'default']]))
	})
})

describe('ShapeValidator — interface placement', () => {
	const store: ContractShape = {
		category: 'interface',
		members: { get: { category: 'function' } },
	}
	const union =
		'validateShape: an interface shape may not sit under a union, which would read its members once per arm; move the interface outside the union'
	const below =
		'validateShape: a default may not sit below an interface shape, whose parser returns the implementation by identity without filling it; remove the default'

	it('refuses an interface under a union at any depth with placement', () => {
		const cases: ReadonlyArray<readonly [ContractShape, readonly string[]]> = [
			[{ category: 'union', variants: [store, { category: 'null' }] }, ['variants', '0']],
			[
				{ category: 'union', variants: [{ category: 'null' }, store], mode: 'oneOf' },
				['variants', '1'],
			],
			[
				{
					category: 'union',
					variants: [
						{ category: 'object', properties: { a: { category: 'array', items: store } } },
					],
				},
				['variants', '0', 'properties', 'a', 'items'],
			],
			[
				{
					category: 'object',
					properties: {
						u: { category: 'union', variants: [{ category: 'nullable', inner: store }] },
					},
				},
				['properties', 'u', 'variants', '0', 'inner'],
			],
		]
		const refusals = cases.map(([shape]) => {
			const error = captureContractError(() => validateShape(shape))
			return [error.code, error.context?.path, error.message]
		})

		expect(refusals).toEqual(cases.map(([, path]) => ['placement', path, union]))
		const built = captureContractError(() =>
			unionShape(objectShape({ store: interfaceShape({ get: functionShape() }) }), stringShape()),
		)
		expect([built.code, built.context?.path, built.message]).toEqual([
			'placement',
			['variants', '0', 'properties', 'store'],
			union,
		])
	})

	it('refuses a default on a member and below one with placement', () => {
		const defaulted: ContractShape = {
			category: 'optional',
			inner: { category: 'number' },
			default: 3,
		}
		const cases: ReadonlyArray<readonly [ContractShape, readonly string[]]> = [
			[{ category: 'interface', members: { ttl: defaulted } }, ['members', 'ttl']],
			[
				{
					category: 'interface',
					members: { config: { category: 'object', properties: { ttl: defaulted } } },
				},
				['members', 'config', 'properties', 'ttl'],
			],
		]
		const refusals = cases.map(([shape]) => {
			const error = captureContractError(() => validateShape(shape))
			return [error.code, error.context?.path, error.message]
		})

		expect(refusals).toEqual(cases.map(([, path]) => ['placement', path, below]))
		const built = captureContractError(() =>
			interfaceShape({ ttl: optionalShape(numberShape(), { default: 3 }) }),
		)
		expect([built.code, built.context?.path, built.message]).toEqual([
			'placement',
			['members', 'ttl'],
			below,
		])
	})

	it('admits an optional member, an interface outside every union, and a nullable interface', () => {
		const legal: readonly ContractShape[] = [
			{
				category: 'interface',
				members: { ttl: { category: 'optional', inner: { category: 'number' } } },
			},
			{ category: 'array', items: store },
			{ category: 'nullable', inner: store },
			{ category: 'object', properties: { store: { category: 'optional', inner: store } } },
			{ category: 'interface', members: { inner: store } },
			{
				category: 'object',
				properties: { store, mode: { category: 'union', variants: [{ category: 'string' }] } },
			},
		]

		expect(legal.map((shape) => attempt(() => validateShape(shape)).success)).toEqual(
			legal.map(() => true),
		)
		expect(() =>
			interfaceShape({ get: functionShape(), ttl: optionalShape(numberShape()) }),
		).not.toThrow()
	})

	it('refuses an optional anywhere but a direct member or property', () => {
		const error = captureContractError(() =>
			validateShape({
				category: 'interface',
				members: { tags: { category: 'array', items: { category: 'optional', inner: store } } },
			}),
		)

		expect([error.code, error.context?.path, error.message]).toEqual([
			'placement',
			['members', 'tags', 'items'],
			'validateShape: an optional shape may only appear as a direct object-property or interface-member value',
		])
	})

	it('refuses a member map that is not a plain record', () => {
		const malformed: ContractShape = { category: 'interface', members: {} }
		Reflect.set(malformed, 'members', [])
		const error = captureContractError(() => validateShape(malformed))

		expect([error.code, error.context?.path, error.message]).toEqual([
			'structure',
			['members'],
			'validateShape: members must be a plain member map',
		])
	})
})
