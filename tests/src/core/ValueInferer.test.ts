import { INFER_DEPTH_LIMIT, ValueInferer, valueToSchema } from '@src/core'
import {
	captureContractError,
	countSchemaNodes,
	createThrowingGetter,
	inspectPinnedPrototype,
	ObservationCounter,
	polluteArrayConstruction,
	withReplacedProperty,
} from '../../setup.js'
import { describe, expect, it } from 'vitest'

describe('ValueInferer — self-sanitized budgets and options', () => {
	it('keeps inferred arrays and properties under polluted array construction', () => {
		const actual = polluteArrayConstruction(() =>
			Reflect.construct(ValueInferer, [
				{ age: 1, tags: ['x'] },
				{ limits: { depth: 8, properties: 16 }, closed: true, format: false },
			]).infer(),
		)
		expect(actual).toEqual({
			type: 'object',
			properties: { age: { type: 'integer' }, tags: { type: 'array', items: { type: 'string' } } },
			required: ['age', 'tags'],
			additionalProperties: false,
		})
	})

	it('sanitizes depth limits at zero, negative, fractional, non-finite, and excessive inputs', () => {
		expect(
			Reflect.construct(ValueInferer, [{ name: 'Ada' }, { limits: { depth: 0 } }]).infer(),
		).toEqual({})
		expect(Reflect.construct(ValueInferer, [['Ada'], { limits: { depth: 0 } }]).infer()).toEqual({})

		for (const depth of [-1, -0.5, 0.5, Number.NaN, Number.NEGATIVE_INFINITY]) {
			expect(
				Reflect.construct(ValueInferer, [{ name: 'Ada' }, { limits: { depth } }]).infer(),
			).toEqual({
				type: 'object',
				properties: { name: { type: 'string' } },
				required: ['name'],
				additionalProperties: false,
			})
		}

		const deep = Array.from({ length: INFER_DEPTH_LIMIT * 2 }).reduce<Record<string, unknown>>(
			(node) => ({ nested: node }),
			{ leaf: 1 },
		)
		const direct = countSchemaNodes(
			Reflect.construct(ValueInferer, [
				deep,
				{ limits: { depth: INFER_DEPTH_LIMIT + 10 }, closed: false },
			]).infer(),
		)
		const capped = countSchemaNodes(valueToSchema(deep, { closed: false }))
		expect(direct).toBe(INFER_DEPTH_LIMIT + 1)
		expect(direct).toBe(capped)
	})

	it('sanitizes breadth limits on zero, negative, fractional, and non-finite inputs', () => {
		expect(
			Reflect.construct(ValueInferer, [
				{ first: 1, second: 2 },
				{ limits: { properties: 0 } },
			]).infer(),
		).toEqual({ type: 'object', additionalProperties: true })

		for (const properties of [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
			expect(
				Reflect.construct(ValueInferer, [
					{ first: 1, second: 2 },
					{ limits: { properties } },
				]).infer(),
			).toEqual({
				type: 'object',
				properties: { first: { type: 'integer' }, second: { type: 'integer' } },
				required: ['first', 'second'],
				additionalProperties: false,
			})
		}
	})

	it('builds a null-prototype properties record of own data members in sorted key order', () => {
		const schema = Reflect.construct(ValueInferer, [
			JSON.parse('{"b":1,"__proto__":"p","10":true,"2":"x","a":null}'),
			{ limits: { depth: 8, properties: 16 }, closed: true, format: false },
		]).infer()
		const properties = schema.properties ?? {}

		expect(Object.getPrototypeOf(properties)).toBeNull()
		expect(Object.getOwnPropertyNames(properties)).toEqual(['2', '10', '__proto__', 'a', 'b'])
		expect(Object.getOwnPropertyDescriptor(properties, '__proto__')).toEqual({
			value: { type: 'string' },
			writable: true,
			enumerable: true,
			configurable: true,
		})
		expect(Object.isExtensible(properties)).toBe(true)
	})

	it('pins prototype members, refuses invalid options, contains read failures, and guards its cache', () => {
		for (const member of inspectPinnedPrototype(ValueInferer.prototype)) {
			expect(member.configurable).toBe(false)
			expect(member.writable).toBe(false)
			expect(member.replaced).toBe(false)
		}

		// Legacy positional option refused
		expect(captureContractError(() => Reflect.construct(ValueInferer, [{ a: 1 }, 8])).code).toBe(
			'structure',
		)
		// Non-boolean flags refused
		for (const bad of [{ closed: 'yes' }, { format: 1 }, { enum: 'no' }]) {
			expect(
				captureContractError(() => Reflect.construct(ValueInferer, [{ a: 1 }, bad])).code,
			).toBe('structure')
		}
		// Unknown own enumerable key refused with refuseOptionKeys format
		const unknown = captureContractError(() =>
			Reflect.construct(ValueInferer, [{ a: 1 }, { bogus: true }]),
		)
		expect(unknown.code).toBe('structure')
		expect(unknown.message).toBe(
			'valueToSchema: unknown option "bogus"; the options are limits, closed, format, enum',
		)
		expect(unknown.context).toEqual({ path: ['bogus'], shape: 'schema' })

		// Mutable options are never cached across mutations
		const mutableOpts = { closed: true }
		expect(
			Reflect.construct(ValueInferer, [{ a: 1 }, mutableOpts]).infer().additionalProperties,
		).toBe(false)
		mutableOpts.closed = false
		expect(
			Reflect.construct(ValueInferer, [{ a: 1 }, mutableOpts]).infer().additionalProperties,
		).toBe(true)

		// Frozen accessor option is never cached
		const counter = new ObservationCounter()
		const frozenAccessor = Object.freeze(
			Object.defineProperty({ limits: undefined, format: false, enum: false }, 'closed', {
				get() {
					counter.increment()
					return counter.value % 2 === 1
				},
				enumerable: true,
				configurable: false,
			}),
		)
		expect(
			Reflect.construct(ValueInferer, [{ a: 1 }, frozenAccessor]).infer().additionalProperties,
		).toBe(false)
		expect(
			Reflect.construct(ValueInferer, [{ a: 1 }, frozenAccessor]).infer().additionalProperties,
		).toBe(true)

		// Frozen complete data options work even under WeakMap.prototype tampering
		const frozenOpts = Object.freeze({
			limits: Object.freeze({ depth: 4, properties: 8 }),
			closed: false,
			format: false,
			enum: false,
		})
		const inferred = withReplacedProperty(
			WeakMap.prototype,
			'get',
			{
				value: () => {
					throw new Error('replaced WeakMap.prototype.get')
				},
				configurable: true,
				writable: true,
			},
			() =>
				withReplacedProperty(
					WeakMap.prototype,
					'set',
					{
						value: () => {
							throw new Error('replaced WeakMap.prototype.set')
						},
						configurable: true,
						writable: true,
					},
					() => Reflect.construct(ValueInferer, [{ a: 1 }, frozenOpts]).infer(),
				),
		)
		expect(inferred.additionalProperties).toBe(true)

		// Contained infer() wraps throwing getter in ContractError
		const readError = captureContractError(() =>
			Reflect.construct(ValueInferer, [createThrowingGetter()]).infer(),
		)
		expect(readError.code).toBe('structure')
		expect(readError.message).toBe('valueToSchema: value could not be read')
	})

	it('ignores Map.prototype.get replacement when recalling shared DAG records and arrays', () => {
		const sharedRecord = { label: 'Ada' }
		const sharedArray = [1, 2]
		const expected = new ValueInferer({
			first: sharedRecord,
			second: sharedRecord,
			listA: sharedArray,
			listB: sharedArray,
		}).infer()
		const underTamper = withReplacedProperty(
			Map.prototype,
			'get',
			{
				value: () => ({ type: 'boolean' }),
				configurable: true,
				writable: true,
			},
			() =>
				new ValueInferer({
					first: sharedRecord,
					second: sharedRecord,
					listA: sharedArray,
					listB: sharedArray,
				}).infer(),
		)
		expect(underTamper).toEqual(expected)
	})
})
