import type { Guard, LazyGuardInterface } from './types.js'
import { GUARD_DEPTH_LIMIT } from './constants.js'
import { ContractError } from './errors.js'
import { holds, pinMembers, preview } from './helpers.js'
import { isFunction } from './validators.js'

/**
 * Owns the active depth shared by calls to one deferred guard.
 *
 * @example
 * ```ts
 * const guard = new LazyGuard<string>(() => isString)
 * guard.test('Ada') // true
 * ```
 */
export class LazyGuard<T> implements LazyGuardInterface<T> {
	readonly #thunk: () => Guard<T>
	#depth = 0

	/**
	 * Captures a deferred guard thunk for depth-bounded recursive testing.
	 *
	 * @param thunk - The factory returning the target guard function
	 * @throws {ContractError} Thrown when the `thunk` parameter is not a function
	 */
	constructor(thunk: () => Guard<T>) {
		if (!isFunction(thunk)) {
			throw new ContractError('LazyGuard: thunk must be a function', {
				code: 'structure',
				context: { path: ['thunk'], shape: 'guard', received: preview(thunk) },
			})
		}
		this.#thunk = thunk
	}

	/**
	 * Tests one value within the guard's shared recursion allowance.
	 *
	 * @param value - The unknown value to test
	 * @returns True if the deferred guard accepts the value within the `GUARD_DEPTH_LIMIT` cap; false otherwise
	 */
	test(value: unknown): value is T {
		if (this.#depth >= GUARD_DEPTH_LIMIT) return false
		this.#depth += 1
		try {
			return holds(() => this.#thunk()(value))
		} finally {
			this.#depth -= 1
		}
	}

	static {
		pinMembers(LazyGuard.prototype, 'LazyGuard')
	}
}
