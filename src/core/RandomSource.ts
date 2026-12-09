import type { RandomSourceInterface } from './types.js'
import { INTRINSICS } from './constants.js'
import { ContractError } from './errors.js'
import { pinMembers, preview } from './helpers.js'
import { isNumber } from './validators.js'

/**
 * Owns the changing state projected by one seeded random function.
 *
 * @example
 * ```ts
 * const source = new RandomSource(42)
 * source.next() === new RandomSource(42).next() // true
 * ```
 */
export class RandomSource implements RandomSourceInterface {
	#state: number

	/**
	 * Initializes the mulberry32 generator from a numeric seed.
	 *
	 * @param seed - The numeric seed normalized as an unsigned 32-bit integer
	 * @throws {ContractError} Thrown when the `seed` parameter is not a number
	 */
	constructor(seed: number) {
		if (!isNumber(seed)) {
			throw new ContractError('RandomSource: seed must be a number', {
				code: 'random',
				context: { limit: 'number', received: preview(seed) },
			})
		}
		this.#state = seed >>> 0
	}

	/**
	 * Advances the generator and returns its next unit-interval value.
	 *
	 * @returns A deterministic number in the `[0, 1)` range
	 */
	next(): number {
		this.#state = (this.#state + 0x6d2b79f5) >>> 0
		const mixed = INTRINSICS.imul(this.#state ^ (this.#state >>> 15), this.#state | 1)
		const final = mixed ^ (mixed + INTRINSICS.imul(mixed ^ (mixed >>> 7), mixed | 61))
		return ((final ^ (final >>> 14)) >>> 0) / 4_294_967_296
	}

	static {
		pinMembers(RandomSource.prototype, 'RandomSource')
	}
}
