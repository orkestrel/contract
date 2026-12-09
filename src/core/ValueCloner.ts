import type { CapturePlan, Result, ValueClonerInterface, ValueClonerOptions } from './types.js'
import { CLONE_NODE_LIMIT, COMPILE_NODE_LIMIT, INTRINSICS } from './constants.js'
import { ContractError } from './errors.js'
import {
	admitVisited,
	attempt,
	buildChildPath,
	contain,
	isFailure,
	isSuccess,
	iterateIndices,
	matchesVisited,
	omitVisited,
	optionalOption,
	pathOf,
	pinMembers,
	readValue,
	resolveOptionFields,
} from './helpers.js'
import { isBoolean, isRecord } from './validators.js'

/**
 * Owns the snapshot one owning admission judges in place of the caller's value.
 *
 * @remarks
 * Construction retains the value and validates an optional {@link ValueClonerOptions} bag
 * without observing the value. The first {@link clone} call walks the value once and settles:
 * later calls replay the same snapshot or the same error. A plain record or array is copied,
 * with each own enumerable string member and each present index read one time, an accessor read
 * into data, and each copy frozen; one copy per source and plan keeps sharing and cycles. An
 * own non-enumerable or symbol key keeps its presence and its enumerability: a data member
 * carries its captured value, and an accessor carries `undefined` value and never runs. A
 * position the plan holds, any other object, and every function are held by identity and never
 * read.
 *
 * @example
 * ```ts
 * const source = { name: 'Ada', tags: ['admin'] }
 * const snapshot = new ValueCloner(source).clone()
 * Object.isFrozen(snapshot) // true
 * ```
 */
export class ValueCloner implements ValueClonerInterface {
	static readonly #weakSet = WeakSet
	static readonly #weakMap = WeakMap
	static readonly #weakMapGet = WeakMap.prototype.get
	static readonly #weakMapSet = WeakMap.prototype.set
	static readonly #plans = new ValueCloner.#weakMap<object, CapturePlan>()
	static readonly #optionPlans = new ValueCloner.#weakMap<object, CapturePlan>()
	static readonly #emptyProps: Readonly<Record<string, CapturePlan | undefined>> =
		INTRINSICS.freeze(INTRINSICS.create(null))
	static readonly #optionFields = INTRINSICS.freeze({
		plan: optionalOption(isRecord, { limit: 'a CapturePlan record' }),
	})

	readonly #source: unknown
	readonly #plan: CapturePlan | undefined
	// One copy per source under each plan, because one source can sit at a held position and at a copied one.
	readonly #copies: Map<CapturePlan | undefined, Map<object, object>>
	readonly #pending: Array<{
		readonly source: object
		readonly copy: object
		readonly array: boolean
		readonly plan: CapturePlan | undefined
		readonly path: readonly string[]
	}>
	#left: number
	#settled: Result<unknown> | undefined

	/**
	 * Retains a value and validates an optional capture plan without observing the value.
	 *
	 * @param value - The value to snapshot
	 * @param options - Optional {@link ValueClonerOptions} bag carrying a capture plan
	 * @throws {ContractError} Thrown when the `options` bag or its capture plan is malformed, cyclic, or exceeds the `COMPILE_NODE_LIMIT` cap
	 */
	constructor(value: unknown, options?: ValueClonerOptions) {
		const cached: CapturePlan | undefined =
			typeof options === 'object' && options !== null
				? INTRINSICS.reflect.apply(ValueCloner.#weakMapGet, ValueCloner.#optionPlans, [options])
				: undefined
		const plan =
			cached !== undefined
				? cached
				: options === undefined
					? undefined
					: contain(() => ValueCloner.#resolveOptions(options), 'ValueCloner')
		this.#source = value
		this.#plan = plan
		this.#copies = new INTRINSICS.map()
		this.#pending = []
		this.#left = CLONE_NODE_LIMIT
		this.#settled = undefined
	}

	/**
	 * Returns the settled snapshot of the retained value.
	 *
	 * @returns The snapshot
	 * @throws {ContractError} Thrown when the snapshot passes the `CLONE_NODE_LIMIT` cap, or a member or the value cannot be read
	 */
	clone(): unknown {
		const settled = this.#settled ?? this.#settle()
		if (isSuccess(settled)) return settled.value
		throw settled.error
	}

	static #resolveOptions(options: ValueClonerOptions): CapturePlan | undefined {
		const input: unknown = options
		if (!isRecord(input)) {
			resolveOptionFields(input, ValueCloner.#optionFields, { door: 'ValueCloner' })
			return undefined
		}
		const keys = INTRINSICS.reflect.members(input)
		for (let index = 0; index < keys.length; index += 1) {
			if (keys[index] !== 'plan') {
				resolveOptionFields(input, ValueCloner.#optionFields, { door: 'ValueCloner' })
				throw new ContractError('ValueCloner: unknown option key', {
					code: 'structure',
					context: { path: [] },
				})
			}
		}
		const descriptor = INTRINSICS.reflect.describe(input, 'plan')
		if (descriptor === undefined) return undefined
		if (!INTRINSICS.own(descriptor, 'value')) {
			throw new ContractError('ValueCloner: plan must be a data property', {
				code: 'structure',
				context: { path: ['plan'] },
			})
		}
		const rawPlan: unknown = descriptor.value
		if (rawPlan === undefined) return undefined
		const owned = ValueCloner.#ownPlan(rawPlan)
		if (
			INTRINSICS.frozen(input) &&
			keys.length === 1 &&
			descriptor.writable === false &&
			descriptor.configurable === false &&
			typeof rawPlan === 'object' &&
			rawPlan !== null &&
			INTRINSICS.reflect.apply(ValueCloner.#weakMapGet, ValueCloner.#plans, [rawPlan]) !== undefined
		) {
			INTRINSICS.reflect.apply(ValueCloner.#weakMapSet, ValueCloner.#optionPlans, [input, owned])
		}
		return owned
	}

	static #ownPlan(root: unknown): CapturePlan {
		if (typeof root === 'object' && root !== null) {
			const cached: CapturePlan | undefined = INTRINSICS.reflect.apply(
				ValueCloner.#weakMapGet,
				ValueCloner.#plans,
				[root],
			)
			if (cached !== undefined) return cached
		}
		if (!isRecord(root)) {
			throw new ContractError('ValueCloner: plan must be a plain record', {
				code: 'structure',
				context: { path: ['plan'] },
			})
		}
		const active = new ValueCloner.#weakSet<object>()
		const owned = new ValueCloner.#weakMap<object, CapturePlan>()
		const stack: Array<
			| { readonly op: 'enter'; readonly node: unknown }
			| {
					readonly op: 'exit'
					readonly node: object
					readonly held: boolean
					readonly props: Readonly<Record<string, unknown>> | undefined
					readonly propKeys: readonly string[]
					readonly items: unknown
					readonly tail: unknown
			  }
		> = [{ op: 'enter', node: root }]
		const state = { allFrozenData: true, count: 0 }

		while (stack.length > 0) {
			const top = stack.length - 1
			const frame = stack[top]
			stack.length = top
			if (frame === undefined) continue
			if (frame.op === 'exit') {
				omitVisited(active, frame.node)
				const propsObj: Record<string, CapturePlan | undefined> =
					frame.props === undefined ? {} : INTRINSICS.create(null)
				if (frame.props !== undefined) {
					for (let index = 0; index < frame.propKeys.length; index += 1) {
						const key = frame.propKeys[index]
						if (key === undefined) continue
						const rawChild = frame.props[key]
						const ownedChild: CapturePlan | undefined =
							rawChild === undefined || typeof rawChild !== 'object' || rawChild === null
								? undefined
								: INTRINSICS.reflect.apply(ValueCloner.#weakMapGet, owned, [rawChild])
						INTRINSICS.define(propsObj, key, {
							value: ownedChild,
							enumerable: true,
							writable: false,
							configurable: false,
						})
					}
					INTRINSICS.freeze(propsObj)
				}
				const ownedItems: CapturePlan | undefined =
					frame.items === undefined || typeof frame.items !== 'object' || frame.items === null
						? undefined
						: INTRINSICS.reflect.apply(ValueCloner.#weakMapGet, owned, [frame.items])
				const ownedTail: CapturePlan | undefined =
					frame.tail === undefined || typeof frame.tail !== 'object' || frame.tail === null
						? undefined
						: INTRINSICS.reflect.apply(ValueCloner.#weakMapGet, owned, [frame.tail])
				const built: CapturePlan = INTRINSICS.freeze({
					held: frame.held,
					properties: frame.props === undefined ? ValueCloner.#emptyProps : propsObj,
					tail: ownedTail,
					items: ownedItems,
				})
				INTRINSICS.reflect.apply(ValueCloner.#weakMapSet, owned, [frame.node, built])
				continue
			}

			const node = frame.node
			if (typeof node === 'object' && node !== null) {
				const existing: CapturePlan | undefined = INTRINSICS.reflect.apply(
					ValueCloner.#weakMapGet,
					owned,
					[node],
				)
				if (existing !== undefined) continue
			}
			if (!isRecord(node)) {
				throw new ContractError('ValueCloner: plan node must be a plain record', {
					code: 'structure',
					context: { path: ['plan'] },
				})
			}
			if (matchesVisited(active, node)) {
				throw new ContractError('ValueCloner: plan may not contain a cycle', {
					code: 'cycle',
					context: { path: ['plan'] },
				})
			}
			state.count += 1
			if (state.count > COMPILE_NODE_LIMIT) {
				throw new ContractError('ValueCloner: plan exceeds node limit', {
					code: 'expansion',
					context: { path: ['plan'], limit: COMPILE_NODE_LIMIT },
				})
			}
			if (!INTRINSICS.frozen(node)) state.allFrozenData = false
			const keys = INTRINSICS.reflect.members(node)
			const fields: {
				held: unknown
				props: unknown
				items: unknown
				tail: unknown
				hasHeld: boolean
				hasProps: boolean
				hasItems: boolean
				hasTail: boolean
			} = {
				held: undefined,
				props: undefined,
				items: undefined,
				tail: undefined,
				hasHeld: false,
				hasProps: false,
				hasItems: false,
				hasTail: false,
			}
			for (let index = 0; index < keys.length; index += 1) {
				const key = keys[index]
				if (key !== 'held' && key !== 'properties' && key !== 'items' && key !== 'tail') {
					throw new ContractError('ValueCloner: unknown plan key', {
						code: 'structure',
						context: { path: ['plan'] },
					})
				}
				const descriptor = INTRINSICS.reflect.describe(node, key)
				if (descriptor === undefined || !INTRINSICS.own(descriptor, 'value')) {
					throw new ContractError('ValueCloner: plan member must be a data property', {
						code: 'structure',
						context: { path: ['plan', key] },
					})
				}
				if (descriptor.writable !== false || descriptor.configurable !== false) {
					state.allFrozenData = false
				}
				if (key === 'held') {
					fields.held = descriptor.value
					fields.hasHeld = true
				} else if (key === 'properties') {
					fields.props = descriptor.value
					fields.hasProps = true
				} else if (key === 'items') {
					fields.items = descriptor.value
					fields.hasItems = true
				} else {
					fields.tail = descriptor.value
					fields.hasTail = true
				}
			}
			if (!fields.hasHeld || !fields.hasProps || !fields.hasItems || !fields.hasTail) {
				state.allFrozenData = false
			}
			if (!isBoolean(fields.held)) {
				throw new ContractError('ValueCloner: plan held must be a boolean', {
					code: 'structure',
					context: { path: ['plan', 'held'] },
				})
			}
			if (fields.props === undefined && !fields.held) {
				throw new ContractError('ValueCloner: plan properties must be a plain record', {
					code: 'structure',
					context: { path: ['plan', 'properties'] },
				})
			}
			const propKeys: string[] = []
			const propsRecord = fields.props === undefined ? undefined : fields.props
			if (propsRecord !== undefined) {
				if (!isRecord(propsRecord)) {
					throw new ContractError('ValueCloner: plan properties must be a plain record', {
						code: 'structure',
						context: { path: ['plan', 'properties'] },
					})
				}
				if (!INTRINSICS.frozen(propsRecord)) state.allFrozenData = false
				const pKeys = INTRINSICS.reflect.members(propsRecord)
				for (let index = 0; index < pKeys.length; index += 1) {
					const propKey = pKeys[index]
					if (typeof propKey !== 'string') {
						throw new ContractError('ValueCloner: plan properties may not hold symbol keys', {
							code: 'structure',
							context: { path: ['plan', 'properties'] },
						})
					}
					const propDesc = INTRINSICS.reflect.describe(propsRecord, propKey)
					if (propDesc === undefined || !INTRINSICS.own(propDesc, 'value')) {
						throw new ContractError('ValueCloner: plan property must be a data property', {
							code: 'structure',
							context: { path: ['plan', 'properties', propKey] },
						})
					}
					if (propDesc.writable !== false || propDesc.configurable !== false) {
						state.allFrozenData = false
					}
					propKeys[propKeys.length] = propKey
				}
			}
			admitVisited(active, node)
			stack[stack.length] = {
				op: 'exit',
				node,
				held: fields.held,
				props: isRecord(propsRecord) ? propsRecord : undefined,
				propKeys,
				items: fields.items,
				tail: fields.tail,
			}
			if (fields.tail !== undefined) stack[stack.length] = { op: 'enter', node: fields.tail }
			if (fields.items !== undefined) stack[stack.length] = { op: 'enter', node: fields.items }
			if (isRecord(propsRecord)) {
				for (let index = propKeys.length - 1; index >= 0; index -= 1) {
					const propKey = propKeys[index]
					if (propKey === undefined) continue
					const child = propsRecord[propKey]
					if (child !== undefined) stack[stack.length] = { op: 'enter', node: child }
				}
			}
		}

		const result: CapturePlan | undefined = INTRINSICS.reflect.apply(
			ValueCloner.#weakMapGet,
			owned,
			[root],
		)
		if (result === undefined) {
			throw new ContractError('ValueCloner: plan could not be settled', {
				code: 'structure',
				context: { path: ['plan'] },
			})
		}
		if (state.allFrozenData) {
			INTRINSICS.reflect.apply(ValueCloner.#weakMapSet, ValueCloner.#plans, [root, result])
		}
		return result
	}

	#settle(): Result<unknown> {
		const settled = attempt(() => contain(() => this.#walk(), 'own', { code: 'clone' }))
		this.#settled = settled
		return settled
	}

	#walk(): unknown {
		const root = this.#capture(this.#source, this.#plan, [], undefined)
		while (this.#pending.length > 0) {
			const top = this.#pending.length - 1
			const frame = this.#pending[top]
			this.#pending.length = top
			if (frame !== undefined) this.#fill(frame)
		}
		return root
	}

	// Counted before the value is classified, so every node the snapshot holds costs one unit.
	#count(path: readonly string[], key: string | undefined): void {
		this.#left -= 1
		if (this.#left >= 0) return
		throw new ContractError(`own: snapshot exceeds the node limit ${CLONE_NODE_LIMIT}`, {
			code: 'clone',
			context: { path: pathOf(path, key), limit: CLONE_NODE_LIMIT },
		})
	}

	// `path` locates the container and `key` the member in it, so a path is built only for a
	// container the walk descends into and for a refusal.
	#capture(
		value: unknown,
		plan: CapturePlan | undefined,
		path: readonly string[],
		key: string | undefined,
	): unknown {
		this.#count(path, key)
		if (plan?.held === true || typeof value !== 'object' || value === null) return value
		const copies = this.#copiesOf(plan)
		const known: object | undefined = INTRINSICS.reflect.apply(INTRINSICS.fetch, copies, [value])
		if (known !== undefined) return known
		const shell = attempt((): { readonly copy: object; readonly array: boolean } | undefined =>
			INTRINSICS.array(value)
				? { copy: [], array: true }
				: isRecord(value)
					? { copy: INTRINSICS.create(INTRINSICS.reflect.prototype(value)), array: false }
					: undefined,
		)
		if (isFailure(shell)) this.#refuse('value', shell.error, path, key)
		if (shell.value === undefined) return value
		const { copy, array } = shell.value
		INTRINSICS.reflect.apply(INTRINSICS.store, copies, [value, copy])
		this.#pending[this.#pending.length] = {
			source: value,
			copy,
			array,
			plan,
			path: key === undefined ? path : buildChildPath(path, key),
		}
		return copy
	}

	#refuse(
		subject: string,
		cause: unknown,
		path: readonly string[],
		key: string | undefined,
	): never {
		return readValue(
			(): never => {
				throw cause
			},
			'own',
			{ subject, context: { path: pathOf(path, key) } },
		)
	}

	// A member outside the enumerable view gives its data value and never runs its accessor.
	static #read(
		source: object,
		key: string | symbol,
	): { readonly enumerable: boolean; readonly value: unknown } {
		const descriptor = INTRINSICS.reflect.describe(source, key)
		const enumerable = descriptor?.enumerable === true
		if (descriptor !== undefined && INTRINSICS.own(descriptor, 'value')) {
			return { enumerable, value: descriptor.value }
		}
		if (typeof key !== 'string' || !enumerable) return { enumerable, value: undefined }
		return { enumerable, value: INTRINSICS.reflect.read(source, key) }
	}

	#copiesOf(plan: CapturePlan | undefined): Map<object, object> {
		const known: Map<object, object> | undefined = INTRINSICS.reflect.apply(
			INTRINSICS.fetch,
			this.#copies,
			[plan],
		)
		if (known !== undefined) return known
		const created = new INTRINSICS.map<object, object>()
		INTRINSICS.reflect.apply(INTRINSICS.store, this.#copies, [plan, created])
		return created
	}

	#fill(frame: {
		readonly source: object
		readonly copy: object
		readonly array: boolean
		readonly plan: CapturePlan | undefined
		readonly path: readonly string[]
	}): void {
		const { source, copy, array, plan, path } = frame
		const keys = attempt(() => INTRINSICS.reflect.members(source))
		if (isFailure(keys)) this.#refuse('value', keys.error, path, undefined)
		for (const index of iterateIndices(() => keys.value.length)) {
			const key = keys.value[index]
			if (key === undefined || (array && key === 'length')) continue
			// A symbol key takes no path segment and no plan.
			const label = typeof key === 'string' ? key : undefined
			const member = attempt(() => ValueCloner.#read(source, key))
			if (isFailure(member)) this.#refuse('member', member.error, path, label)
			// A declared key takes its own plan, even an absent one, before the tail plan.
			const child =
				label === undefined
					? undefined
					: plan === undefined || array
						? plan?.items
						: INTRINSICS.own(plan.properties, label)
							? plan.properties[label]
							: plan.tail
			INTRINSICS.define(copy, key, {
				value: this.#capture(member.value.value, child, path, label),
				enumerable: member.value.enumerable,
				writable: true,
				configurable: true,
			})
		}
		if (array) {
			const length = attempt(() => INTRINSICS.reflect.describe(source, 'length'))
			if (isFailure(length)) this.#refuse('value', length.error, path, undefined)
			if (length.value !== undefined && INTRINSICS.own(length.value, 'value')) {
				INTRINSICS.define(copy, 'length', { value: length.value.value })
			}
		}
		INTRINSICS.freeze(copy)
	}

	static {
		// Pinned while this class is defined, as every cloner in this package pins its own.
		pinMembers(ValueCloner.prototype, 'ValueCloner')
	}
}
