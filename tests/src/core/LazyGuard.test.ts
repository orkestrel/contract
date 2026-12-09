import { GUARD_DEPTH_LIMIT, isString, LazyGuard } from '@src/core'
import { captureContractError, inspectPinnedPrototype } from '../../setup.js'
import { describe, expect, it } from 'vitest'

describe('LazyGuard', () => {
	it('pins every prototype member so callers cannot overwrite test', () => {
		for (const member of inspectPinnedPrototype(LazyGuard.prototype)) {
			expect(member.configurable).toBe(false)
			expect(member.writable).toBe(false)
			expect(member.replaced).toBe(false)
		}
	})

	it('refuses a non-function thunk on construction with a coded structure error', () => {
		for (const invalid of [undefined, null, 42, 'guard', {}]) {
			const error = captureContractError(() => Reflect.construct(LazyGuard, [invalid]))
			expect(error.code).toBe('structure')
			expect(error.message).toBe('LazyGuard: thunk must be a function')
			expect(error.context?.path).toEqual(['thunk'])
		}
	})

	it('tests values through the deferred thunk and caps recursion at GUARD_DEPTH_LIMIT', () => {
		const guard = new LazyGuard<string>(() => isString)
		expect(guard.test('Ada')).toBe(true)
		expect(guard.test(42)).toBe(false)

		const recursive: LazyGuard<unknown> = new LazyGuard(() => (value): value is unknown => {
			if (typeof value === 'object' && value !== null && 'next' in value) {
				return recursive.test(Reflect.get(value, 'next'))
			}
			return true
		})
		let node: Record<string, unknown> = {}
		for (let i = 0; i < GUARD_DEPTH_LIMIT + 4; i += 1) {
			node = { next: node }
		}
		expect(recursive.test(node)).toBe(false)
	})
})
