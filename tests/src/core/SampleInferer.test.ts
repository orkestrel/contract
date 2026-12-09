import type { JSONSchema, ValueToSchemaOptions } from '@src/core'
import { INFER_BREADTH_LIMIT, INFER_DEPTH_LIMIT, SampleInferer } from '@src/core'
import {
	buildSparseArray,
	captureContractError,
	createThrowingGetter,
	inspectPinnedPrototype,
	polluteArrayConstruction,
	withReplacedProperty,
} from '../../setup.js'
import { describe, expect, it } from 'vitest'

describe('SampleInferer — the ordered row-prefix memo', () => {
	it('refuses a sparse array or sparse proxy with a coded dense-array error', () => {
		const sparse = buildSparseArray()
		const error = captureContractError(() => Reflect.construct(SampleInferer, [sparse]))
		expect(error.code).toBe('structure')
		expect(error.message).toBe('samplesToSchema: samples must be a dense array')

		const rows = [undefined, { age: 1 }, { age: 2 }]
		Reflect.deleteProperty(rows, '0')
		const proxy = new Proxy(rows, {
			get(target, key) {
				return Reflect.get(target, key)
			},
		})
		const proxyError = captureContractError(() => Reflect.construct(SampleInferer, [proxy]))
		expect(proxyError.code).toBe('structure')
		expect(proxyError.message).toBe('samplesToSchema: samples must be a dense array')

		const nonArrayError = captureContractError(() => Reflect.construct(SampleInferer, ['not-list']))
		expect(nonArrayError.code).toBe('structure')
	})

	it('keeps sample columns under polluted array construction', () => {
		const rows = [
			{ age: 1, tags: ['x'] },
			{ age: 2, tags: ['y'] },
		]
		const actual = polluteArrayConstruction(() =>
			Reflect.construct(SampleInferer, [
				rows,
				{ limits: { depth: 8, properties: 16 }, closed: true, format: false, enum: false },
			]).infer(),
		)
		expect(actual).toEqual({
			type: 'object',
			properties: { age: { type: 'integer' }, tags: { type: 'array', items: { type: 'string' } } },
			required: ['age', 'tags'],
			additionalProperties: false,
		})
	})

	it('serves a second slot collecting the same rows in the same order', () => {
		const child: Record<string, unknown> = { count: 1 }
		const rows: readonly unknown[] = [
			{ first: child, second: child },
			{ first: child, second: child },
		]
		const schema: JSONSchema = Reflect.construct(SampleInferer, [
			rows,
			{
				limits: { depth: INFER_DEPTH_LIMIT, properties: INFER_BREADTH_LIMIT },
				closed: true,
				format: false,
				enum: false,
			},
		]).infer()

		const first = schema.properties?.['first']
		const second = schema.properties?.['second']
		expect(first).toEqual({
			type: 'object',
			properties: { count: { type: 'integer' } },
			required: ['count'],
			additionalProperties: false,
		})
		expect(second).toBe(first)
	})

	it('serves no second slot whose rows arrive in a different order', () => {
		const alpha: Record<string, unknown> = { count: 1 }
		const beta: Record<string, unknown> = { label: 'Ada' }
		const rows: readonly unknown[] = [
			{ first: alpha, second: beta },
			{ first: beta, second: alpha },
		]
		const schema: JSONSchema = Reflect.construct(SampleInferer, [rows]).infer()

		const first = schema.properties?.['first']
		const second = schema.properties?.['second']
		expect(second).toEqual(first)
		expect(second).not.toBe(first)
	})

	it('serves no second slot reaching the same node at a different remaining depth', () => {
		const child: Record<string, unknown> = { count: 1 }
		const nested: Record<string, unknown> = { inner: child }
		const rows: readonly unknown[] = [
			{ shallow: child, deep: nested },
			{ shallow: child, deep: nested },
		]
		const schema: JSONSchema = Reflect.construct(SampleInferer, [rows]).infer()

		const shallow = schema.properties?.['shallow']
		const inner = schema.properties?.['deep']?.properties?.['inner']
		expect(inner).toEqual(shallow)
		expect(inner).not.toBe(shallow)
	})

	it('carries no memo across two walks over one row list', () => {
		const child: Record<string, unknown> = { count: 1 }
		const rows: readonly unknown[] = [{ first: child }, { first: child }]
		const options: ValueToSchemaOptions = {
			limits: { depth: INFER_DEPTH_LIMIT, properties: INFER_BREADTH_LIMIT },
			closed: true,
			format: false,
			enum: false,
		}
		const firstWalk: JSONSchema = Reflect.construct(SampleInferer, [rows, options]).infer()
		const secondWalk: JSONSchema = Reflect.construct(SampleInferer, [rows, options]).infer()

		expect(secondWalk).toEqual(firstWalk)
		expect(secondWalk.properties?.['first']).not.toBe(firstWalk.properties?.['first'])
	})
})

describe('SampleInferer — options, pinning, and containment', () => {
	it('reports a different opening for each closed flag over one row list', () => {
		const rows: readonly unknown[] = [{ count: 1 }, { count: 2 }]
		const closed: JSONSchema = Reflect.construct(SampleInferer, [rows, { closed: true }]).infer()
		const open: JSONSchema = Reflect.construct(SampleInferer, [rows, { closed: false }]).infer()

		expect(closed.additionalProperties).toBe(false)
		expect(open.additionalProperties).toBe(true)
	})

	it('pins prototype members, sanitizes limits, refuses invalid options, and contains read failures', () => {
		for (const member of inspectPinnedPrototype(SampleInferer.prototype)) {
			expect(member.configurable).toBe(false)
			expect(member.writable).toBe(false)
			expect(member.replaced).toBe(false)
		}

		// Legacy positional option refused
		expect(captureContractError(() => Reflect.construct(SampleInferer, [[{ a: 1 }], 8])).code).toBe(
			'structure',
		)
		// Bad boolean flags refused
		for (const bad of [{ closed: 'yes' }, { format: 1 }, { enum: 'no' }]) {
			expect(
				captureContractError(() => Reflect.construct(SampleInferer, [[{ a: 1 }], bad])).code,
			).toBe('structure')
		}
		// Unknown own enumerable key refused with refuseOptionKeys format
		const unknown = captureContractError(() =>
			Reflect.construct(SampleInferer, [[{ a: 1 }], { bogus: true }]),
		)
		expect(unknown.code).toBe('structure')
		expect(unknown.message).toBe(
			'samplesToSchema: unknown option "bogus"; the options are limits, closed, format, enum',
		)
		expect(unknown.context).toEqual({ path: ['bogus'], shape: 'schema' })

		// Self-sanitizing limits
		expect(
			Reflect.construct(SampleInferer, [
				[{ a: 1 }, { a: 2 }],
				{ limits: { depth: 1e9, properties: -1 } },
			]).infer(),
		).toEqual({
			type: 'object',
			properties: { a: { type: 'integer' } },
			required: ['a'],
			additionalProperties: false,
		})

		// Contained infer() wraps throwing getter once (no double-wrapped cause)
		const failing = Reflect.construct(SampleInferer, [[createThrowingGetter()]])
		const readError = captureContractError(() => failing.infer())
		expect(readError.code).toBe('structure')
		expect(readError.message).toBe('samplesToSchema: samples could not be read')
		expect(readError.cause).toBeInstanceOf(Error)
		expect(Object.hasOwn(Object(readError.cause), 'cause')).toBe(false)
	})

	it('ignores Map.prototype replacement while caching per-depth child options', () => {
		const rows = [
			{ id: 1, tags: ['a'] },
			{ id: 2, tags: ['b'] },
		]
		const schema = withReplacedProperty(
			Map.prototype,
			'get',
			{
				value: () => {
					throw new Error('replaced Map.prototype.get')
				},
				configurable: true,
				writable: true,
			},
			() =>
				withReplacedProperty(
					Map.prototype,
					'set',
					{
						value: () => {
							throw new Error('replaced Map.prototype.set')
						},
						configurable: true,
						writable: true,
					},
					() => Reflect.construct(SampleInferer, [rows]).infer(),
				),
		)
		expect(schema).toEqual({
			type: 'object',
			properties: { id: { type: 'integer' }, tags: { type: 'array', items: { type: 'string' } } },
			required: ['id', 'tags'],
			additionalProperties: false,
		})
	})
})
