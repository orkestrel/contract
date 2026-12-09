import type { ContractShape } from '@src/core'
import { LazyContract, objectShape, stringShape } from '@src/core'
import { inspectPinnedPrototype } from '../../setup.js'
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
})
