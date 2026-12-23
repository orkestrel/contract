import type { ContractShape } from '@src/core'
import {
	arrayShape,
	ContractCompiler,
	createContract,
	LazyContract,
	objectShape,
	shapeShape,
	stringShape,
	unionShape,
} from '@src/core'
import { inspectPinnedPrototype } from '../../setup.js'
import v8 from 'node:v8'
import { waitForCondition } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'

describe('LazyContract', () => {
	it('pins every prototype member so callers cannot overwrite publish', () => {
		for (const member of inspectPinnedPrototype(LazyContract.prototype)) {
			expect(member.configurable).toBe(false)
			expect(member.writable).toBe(false)
			expect(member.replaced).toBe(false)
		}
	})

	it('owns a mutable declaration on construction and emits its schema from publish', () => {
		const properties: Record<string, ContractShape> = { id: { category: 'string' } }
		const shape: ContractShape = { category: 'object', properties }
		const lazy = Reflect.construct(LazyContract, [shape])
		properties['id'] = { category: 'number' }

		const contract = lazy.publish()

		expect(Object.isFrozen(contract)).toBe(true)
		expect(contract.schema).toEqual({
			type: 'object',
			properties: { id: { type: 'string' } },
			required: ['id'],
			additionalProperties: false,
		})
		expect(contract.is({ id: 'a' })).toBe(true)
		expect(contract.is({ id: 1 })).toBe(false)
	})

	it('publishes a sealed builder declaration and reuses the settled schema on repeat calls', () => {
		const shape = objectShape({ name: stringShape({ min: 1 }) })
		const lazy = Reflect.construct(LazyContract, [shape])
		const first = lazy.publish()
		expect(first.is({ name: 'Ada' })).toBe(true)
		const second = lazy.publish()
		expect(second.schema).toBe(first.schema)
		expect(second.parse({ name: 'Grace' })).toEqual({ name: 'Grace' })
	})

	it('reports faults under a root path before and after the members compile', () => {
		const contract = createContract(objectShape({ name: stringShape() }))
		const fault = { reason: 'missing', path: ['root', 'name'], expected: 'string' }

		expect(Reflect.apply(contract.audit, undefined, [{}, ['root']])).toEqual([fault])
		expect(Reflect.apply(contract.audit, undefined, [{}, ['root']])).toEqual([fault])
		expect(Reflect.apply(contract.explain, undefined, [{}, ['root']])).toEqual([fault])
	})

	// A contract never called holds its pending compiler by design, so only a called one is counted.
	it('leaves its compiler unreachable after the first call to a member', async (context) => {
		context.skip(
			typeof v8.queryObjects !== 'function',
			'this runtime has no `v8.queryObjects` to count live compilers with',
		)
		const batch = 40
		const shape = objectShape({
			name: stringShape({ min: 1 }),
			held: shapeShape(),
			list: arrayShape(unionShape(stringShape(), objectShape({ name: stringShape() }))),
		})
		const baseline = v8.queryObjects(ContractCompiler, { format: 'count' })
		const dropped = Array.from({ length: batch }, () => createContract(shape).is({}))
		// V8 can hold one compiler behind a build it is optimizing on another thread, so each
		// reading waits for that hold to end, which a retained compiler never does.
		await waitForCondition(
			'every compiler behind a dropped contract is collected',
			() => v8.queryObjects(ContractCompiler, { format: 'count' }) <= baseline,
			{ budget: 3_000 },
		)
		const control = v8.queryObjects(ContractCompiler, { format: 'count' })
		// The uncalled batch is the positive control: each contract holds the compiler it has pending.
		// A hold that ends between the two readings lowers the rise, so the next attempt keeps
		// another batch.
		const batches: Array<ReadonlyArray<{ readonly is: (value: unknown) => boolean }>> = []
		await waitForCondition(
			'an uncalled batch raises the count by its size',
			() => {
				const before = v8.queryObjects(ContractCompiler, { format: 'count' })
				batches.push(Array.from({ length: batch }, () => createContract(shape)))
				return v8.queryObjects(ContractCompiler, { format: 'count' }) - before === batch
			},
			{ budget: 3_000 },
		)
		const contracts = batches.flat()
		const answers = contracts.map((contract) => contract.is({}))
		await waitForCondition(
			'every compiler behind a called contract is collected',
			() => v8.queryObjects(ContractCompiler, { format: 'count' }) <= control,
			{ budget: 3_000 },
		)

		expect(new Set([...dropped, ...answers])).toEqual(new Set([false]))
		expect(new Set(contracts).size).toBe(batch * batches.length)
	})
})
