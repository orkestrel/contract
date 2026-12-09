import type { Guard, KeyPlanCacheInterface, KeyStep } from './types.js'
import { INTRINSICS, KEY_PLAN_LIMIT } from './constants.js'
import { ContractError } from './errors.js'
import {
	buildKeyPlan,
	contain,
	isSuccess,
	matchesKeyPlan,
	pinMembers,
	preview,
	readArrayEntries,
} from './helpers.js'
import { isArray, isFunction, isRecord, isString } from './validators.js'

/**
 * Keeps the key plans one compiled closed-object guard learned from the key orders it accepted.
 *
 * @remarks
 * Its constructor owns a frozen null-prototype snapshot of the declared member guards of one
 * object node. The guard calls the {@link recall} method before its full walk and the
 * {@link retain} method after a walk that accepted. The cache learns only through the `retain`
 * method, never evicts, and stops at the {@link KEY_PLAN_LIMIT} cap. Each retained plan and its
 * steps are frozen. The `retain` method copies the plan list by index through the captured
 * `Array.from` function, so no array species is consulted.
 *
 * @example
 * ```ts
 * const cache = new KeyPlanCache({ id: isString })
 * cache.retain(['id'])
 * cache.recall(['id'])?.length // 1
 * ```
 */
export class KeyPlanCache implements KeyPlanCacheInterface {
	readonly #guards: Readonly<Record<string, Guard<unknown> | undefined>>
	#plans: ReadonlyArray<readonly KeyStep[]>

	/**
	 * Captures an owned frozen snapshot of the declared member guards.
	 *
	 * @param guards - Plain record mapping declared property names to guard functions or `undefined` value
	 * @throws {ContractError} Thrown when the `guards` argument is not a plain record or holds an accessor or non-function entry
	 */
	constructor(guards: Readonly<Record<string, Guard<unknown> | undefined>>) {
		const owned = contain(() => {
			if (!isRecord(guards)) {
				throw new ContractError('KeyPlanCache: guards must be a plain record', {
					code: 'structure',
					context: { path: ['guards'], received: preview(guards) },
				})
			}
			const snapshot: Record<string, Guard<unknown> | undefined> = INTRINSICS.create(null)
			const keys = INTRINSICS.keys(guards)
			for (let index = 0; index < keys.length; index += 1) {
				const key = keys[index]
				if (key === undefined) continue
				const descriptor = INTRINSICS.reflect.describe(guards, key)
				if (descriptor === undefined || !INTRINSICS.own(descriptor, 'value')) {
					throw new ContractError('KeyPlanCache: guard entry must be a data property', {
						code: 'structure',
						context: { path: ['guards', key] },
					})
				}
				const entry: unknown = descriptor.value
				if (entry !== undefined && !isFunction(entry)) {
					throw new ContractError('KeyPlanCache: guard entry must be a function or undefined', {
						code: 'structure',
						context: { path: ['guards', key], received: preview(entry) },
					})
				}
				INTRINSICS.define(snapshot, key, {
					value: entry,
					enumerable: true,
					writable: false,
					configurable: false,
				})
			}
			return INTRINSICS.freeze(snapshot)
		}, 'KeyPlanCache')
		this.#guards = owned
		this.#plans = []
	}

	/**
	 * Returns the plan kept for a key order, or `undefined` value when none answers it.
	 *
	 * @param keys - The ordered own enumerable keys observed on a candidate record
	 * @returns The matching frozen key-plan steps, or `undefined` value on a cache miss
	 */
	recall(keys: readonly string[]): readonly KeyStep[] | undefined {
		try {
			if (!INTRINSICS.array(keys)) return undefined
			const found: number = INTRINSICS.reflect.apply(INTRINSICS.find, this.#plans, [
				matchesKeyPlan,
				keys,
			])
			return found === -1 ? undefined : this.#plans[found]
		} catch {
			return undefined
		}
	}

	/**
	 * Keeps the frozen plan for an accepted key order while room remains and every key is declared.
	 *
	 * @param keys - The accepted key order to cache
	 */
	retain(keys: readonly string[]): void {
		if (!isArray(keys)) return
		const plans = this.#plans
		if (plans.length >= KEY_PLAN_LIMIT) return
		const snapshot = readArrayEntries(keys)
		if (!isSuccess(snapshot) || !snapshot.value.dense) return
		const entries: string[] = []
		for (let index = 0; index < snapshot.value.entries.length; index += 1) {
			const entry = snapshot.value.entries[index]
			if (!isString(entry)) return
			entries[index] = entry
		}
		if (this.recall(entries) !== undefined) return
		const built = buildKeyPlan(entries, this.#guards)
		if (built === undefined) return
		for (let index = 0; index < built.length; index += 1) {
			const step = built[index]
			if (step !== undefined) INTRINSICS.freeze(step)
		}
		const plan = INTRINSICS.freeze(built)
		// A prototype-free array-like reaches no iterator and no species, as the `readArrayEntries` helper copies.
		const indices = { __proto__: null, length: plans.length + 1 }
		this.#plans = INTRINSICS.from(indices, (_entry: unknown, index: number) =>
			index < plans.length ? (plans[index] ?? plan) : plan,
		)
	}

	static {
		pinMembers(KeyPlanCache.prototype, 'KeyPlanCache')
	}
}
