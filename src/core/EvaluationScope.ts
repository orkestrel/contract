import type { EvaluationFunction, EvaluationScopeInterface } from './types.js'
import { INTRINSICS } from './constants.js'
import { ContractError } from './errors.js'
import { pinMembers, preview } from './helpers.js'
import { isObject } from './validators.js'

/**
 * Owns compiled-node memo entries for one synchronous evaluation.
 *
 * @example
 * ```ts
 * const scope = new EvaluationScope()
 * scope.evaluate((value) => (typeof value === 'string' ? value.length : 0), 'Ada') // 3
 * ```
 */
export class EvaluationScope implements EvaluationScopeInterface {
	static readonly #active = new INTRINSICS.set<EvaluationScope>()
	static readonly #path: readonly string[] = INTRINSICS.freeze([])
	#answers: WeakMap<object, WeakMap<object, unknown>> | undefined

	/**
	 * Evaluates a node within the active call, disposing a newly opened scope on settlement.
	 *
	 * @remarks
	 * The plan receives the `built` flag as its third argument: true when this package built the `path` array.
	 *
	 * @param plan - The compiled node evaluator to call on a cache miss
	 * @param value - The value being evaluated
	 * @param path - The diagnostic path passed to the `plan` function; defaults to an empty path
	 * @param clean - If true, memoizes only empty-array answers; if false, memoizes every answer. Default: false
	 * @param built - If true, signals that this package built the `path` array; if false, signals a caller path. Default: false
	 * @returns The evaluated or memoized answer
	 * @throws {ContractError} Thrown when the `plan` parameter is not a function
	 */
	static execute<T>(
		plan: EvaluationFunction<T>,
		value: unknown,
		path: readonly string[] = EvaluationScope.#path,
		clean = false,
		built = false,
	): T {
		if (typeof plan !== 'function') {
			throw new ContractError('EvaluationScope: plan must be a function', {
				code: 'structure',
				context: { path: ['plan'], received: preview(plan) },
			})
		}
		if ((typeof value !== 'object' || value === null) && typeof value !== 'function') {
			return plan(value, path, built)
		}
		const active = EvaluationScope.#read()
		if (typeof active === 'object' && active !== null && #answers in active) {
			return active.#evaluate(plan, value, path, clean, built)
		}
		if (active !== undefined) throw new INTRINSICS.error('Evaluation scope is unavailable')
		const scope = new EvaluationScope()
		INTRINSICS.reflect.apply(INTRINSICS.admit, EvaluationScope.#active, [scope])
		try {
			// The opening answer is stored only after its walk returns, and the scope settles
			// right after, so no read could recall it: the opening call asks the plan alone.
			return plan(value, path, built)
		} finally {
			INTRINSICS.reflect.apply(INTRINSICS.remove, EvaluationScope.#active, [scope])
		}
	}

	/**
	 * Evaluates a node plan within this scope, memoizing object and function answers by identity.
	 *
	 * @param plan - The compiled node evaluator to call on a cache miss
	 * @param value - The value being evaluated
	 * @param path - The diagnostic path passed to the `plan` function; defaults to an empty path
	 * @param clean - If true, memoizes only empty-array answers; if false, memoizes every answer. Default: false
	 * @param built - If true, signals that this package built the `path` array; if false, signals a caller path. Default: false
	 * @returns The evaluated or memoized answer
	 * @throws {ContractError} Thrown when the `plan` parameter is not a function
	 *
	 * @example
	 * ```ts
	 * const scope = new EvaluationScope()
	 * scope.evaluate((value) => (typeof value === 'string' ? value.length : 0), 'Ada') // 3
	 * ```
	 */
	evaluate<T>(
		plan: EvaluationFunction<T>,
		value: unknown,
		path: readonly string[] = EvaluationScope.#path,
		clean = false,
		built = false,
	): T {
		if (typeof plan !== 'function') {
			throw new ContractError('EvaluationScope: plan must be a function', {
				code: 'structure',
				context: { path: ['plan'], received: preview(plan) },
			})
		}
		if (!isObject(value) && typeof value !== 'function') return plan(value, path, built)
		return this.#evaluate(plan, value, path, clean, built)
	}

	// Reads the registry's sole entry, or `undefined` while it is empty.
	static #read(): unknown {
		const count = INTRINSICS.count
		if (count !== undefined && INTRINSICS.reflect.apply(count, EvaluationScope.#active, []) === 0) {
			return undefined
		}
		const cursor = INTRINSICS.reflect.apply(INTRINSICS.cursor, EvaluationScope.#active, [])
		const step: IteratorResult<unknown, undefined> = INTRINSICS.reflect.apply(
			INTRINSICS.step,
			cursor,
			[],
		)
		return step.done === true ? undefined : step.value
	}

	#evaluate<T>(
		plan: EvaluationFunction<T>,
		value: object,
		path: readonly string[],
		clean: boolean,
		built: boolean,
	): T {
		// A root call that reaches no nested node never builds the per-plan table.
		const answers = (this.#answers ??= new INTRINSICS.weakMap<object, WeakMap<object, unknown>>())
		const cached: WeakMap<object, unknown> | undefined = INTRINSICS.reflect.apply(
			INTRINSICS.recall,
			answers,
			[plan],
		)
		const memo = cached ?? new INTRINSICS.weakMap<object, unknown>()
		if (cached === undefined) {
			INTRINSICS.reflect.apply(INTRINSICS.retain, answers, [plan, memo])
		}
		const recalled: T | undefined = INTRINSICS.reflect.apply(INTRINSICS.recall, memo, [value])
		if (recalled !== undefined) return recalled
		const answer = plan(value, path, built)
		if (!clean || (INTRINSICS.array(answer) && answer.length === 0)) {
			INTRINSICS.reflect.apply(INTRINSICS.retain, memo, [value, answer])
		}
		return answer
	}

	static {
		pinMembers(EvaluationScope.prototype, 'EvaluationScope')
		INTRINSICS.freeze(EvaluationScope)
	}
}
