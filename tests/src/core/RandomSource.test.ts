import { RandomSource } from '@src/core'
import {
	buildThrowingToPrimitive,
	captureContractError,
	createRevokedProxy,
	inspectPinnedPrototype,
} from '../../setup.js'
import { describe, expect, it } from 'vitest'

describe('RandomSource', () => {
	it('pins every prototype member so callers cannot overwrite next', () => {
		for (const member of inspectPinnedPrototype(RandomSource.prototype)) {
			expect(member.configurable).toBe(false)
			expect(member.writable).toBe(false)
			expect(member.replaced).toBe(false)
		}
	})

	it('refuses non-number seeds without invoking coercion traps', () => {
		for (const invalid of [
			undefined,
			null,
			'42',
			42n,
			Symbol('seed'),
			{},
			buildThrowingToPrimitive(),
			createRevokedProxy(),
		]) {
			const error = captureContractError(() => Reflect.construct(RandomSource, [invalid]))
			expect(error.code).toBe('random')
			expect(error.message).toBe('RandomSource: seed must be a number')
			expect(error.context?.limit).toBe('number')
		}
	})

	it('produces deterministic unit-interval sequences and normalizes edge numbers', () => {
		const first = new RandomSource(42)
		const second = new RandomSource(42)
		for (let i = 0; i < 8; i += 1) {
			const a = first.next()
			const b = second.next()
			expect(a).toBe(b)
			expect(a).toBeGreaterThanOrEqual(0)
			expect(a).toBeLessThan(1)
		}
		expect(new RandomSource(Number.NaN).next()).toBe(new RandomSource(0).next())
		expect(new RandomSource(Number.POSITIVE_INFINITY).next()).toBe(new RandomSource(0).next())
		expect(new RandomSource(-1).next()).toBe(new RandomSource(0xffffffff).next())
	})
})
