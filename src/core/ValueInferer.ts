import type { JSONSchema, ValueInfererInterface, ValueToSchemaOptions } from './types.js'
import { INFER_BREADTH_LIMIT, INFER_DEPTH_LIMIT, INTRINSICS } from './constants.js'
import { ContractError } from './errors.js'
import {
	readIndexView,
	iterateIndices,
	admitVisited,
	attempt,
	contain,
	enumerableKeys,
	isFailure,
	limitEntries,
	matchesEnumerableKeys,
	matchesRecordBrand,
	matchesVisited,
	omitVisited,
	pinMembers,
	preview,
	readArrayEntries,
	readValue,
	refuseOptionKeys,
	retainDepth,
	sanitizeBudget,
	sanitizeDepth,
	sortValues,
} from './helpers.js'
import {
	isArray,
	isBoolean,
	isDate,
	isFiniteNumber,
	isInteger,
	isNull,
	isNumber,
	isObject,
	isRecord,
	isString,
} from './validators.js'
import { stringToFormat, unifySchemas } from './inferers.js'

/**
 * Owns the state of one single-value inference walk.
 *
 * @remarks
 * The engine behind the {@link valueToSchema} function and the per-sample classifier
 * the {@link SampleInferer} class invokes. The walk's ancestor set and its
 * `(object, remaining depth)` memo are private fields rather than parameters, so no caller can
 * pre-populate either and change what the walk treats as a cycle or serves from cache.
 * Construction validates and sanitizes the options argument without observing the value;
 * the {@link infer} method runs the contained walk.
 *
 * Every budget is sanitized through the {@link sanitizeDepth} helper and the
 * {@link sanitizeBudget} helper, so the walk carries a depth no deeper than the
 * {@link INFER_DEPTH_LIMIT} cap and a finite non-negative breadth. Depth decrements per level
 * and exhaustion widens to the empty accept-anything schema.
 *
 * @example
 * ```ts
 * new ValueInferer({ id: 1, name: 'Ada' }).infer()
 * // { type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' } },
 * //   required: ['id', 'name'], additionalProperties: false }
 * ```
 */
export class ValueInferer implements ValueInfererInterface {
	// Captured while this module evaluates so global replacements cannot redirect private tables.
	static readonly #weakSet = WeakSet
	static readonly #weakMap = WeakMap
	static readonly #weakMapGet = WeakMap.prototype.get
	static readonly #weakMapSet = WeakMap.prototype.set
	static readonly #keys = INTRINSICS.freeze(['limits', 'closed', 'format', 'enum'] as const)
	static readonly #limitKeys = INTRINSICS.freeze(['depth', 'properties'] as const)
	static readonly #defaults = INTRINSICS.freeze({
		depth: INFER_DEPTH_LIMIT,
		breadth: INFER_BREADTH_LIMIT,
		closed: true,
		format: false,
	})
	static readonly #validated = new ValueInferer.#weakMap<
		object,
		{
			readonly depth: number
			readonly breadth: number
			readonly closed: boolean
			readonly format: boolean
		}
	>()

	readonly #source: unknown
	readonly #depth: number
	readonly #breadth: number
	readonly #closed: boolean
	readonly #format: boolean
	readonly #visited: WeakSet<object>
	readonly #memo: WeakMap<object, Map<number, JSONSchema>>

	/**
	 * Retains one value and validates its inference options without observing the value.
	 *
	 * @param value - The value to infer a schema fragment from
	 * @param options - Optional {@link ValueToSchemaOptions} bounds and flags
	 * @throws {ContractError} Thrown when the `options` argument is not a plain record, holds an unknown key, or carries a non-boolean flag
	 */
	constructor(value: unknown, options?: ValueToSchemaOptions) {
		const resolved =
			options === undefined
				? ValueInferer.#defaults
				: contain(() => ValueInferer.#resolveOptions(options), 'valueToSchema')
		this.#source = value
		this.#depth = resolved.depth
		this.#breadth = resolved.breadth
		this.#closed = resolved.closed
		this.#format = resolved.format
		this.#visited = new ValueInferer.#weakSet()
		this.#memo = new ValueInferer.#weakMap()
	}

	/**
	 * Infers a JSON Schema fragment for the retained value.
	 *
	 * @returns The inferred schema fragment
	 * @throws {ContractError} Thrown when a traversed container cannot be read
	 */
	infer(): JSONSchema {
		return contain(
			() => readValue(() => this.#infer(this.#source, this.#depth), 'valueToSchema'),
			'valueToSchema',
		)
	}

	static #isCacheableData(target: object, requiredKeys: readonly string[]): boolean {
		if (!INTRINSICS.frozen(target)) return false
		const ownKeys = INTRINSICS.reflect.members(target)
		for (let index = 0; index < ownKeys.length; index += 1) {
			const key = ownKeys[index]
			if (key === undefined) continue
			const descriptor = INTRINSICS.reflect.describe(target, key)
			if (
				descriptor === undefined ||
				!INTRINSICS.own(descriptor, 'value') ||
				descriptor.writable !== false ||
				descriptor.configurable !== false
			) {
				return false
			}
		}
		for (let index = 0; index < requiredKeys.length; index += 1) {
			const key = requiredKeys[index]
			if (key === undefined) continue
			const descriptor = INTRINSICS.reflect.describe(target, key)
			if (
				descriptor === undefined ||
				!INTRINSICS.own(descriptor, 'value') ||
				descriptor.writable !== false ||
				descriptor.configurable !== false
			) {
				return false
			}
		}
		return true
	}

	static #resolveOptions(options: ValueToSchemaOptions): {
		readonly depth: number
		readonly breadth: number
		readonly closed: boolean
		readonly format: boolean
	} {
		const input: unknown = options
		if (typeof input === 'object' && input !== null) {
			const cached:
				| {
						readonly depth: number
						readonly breadth: number
						readonly closed: boolean
						readonly format: boolean
				  }
				| undefined = INTRINSICS.reflect.apply(ValueInferer.#weakMapGet, ValueInferer.#validated, [
				input,
			])
			if (cached !== undefined) return cached
		}
		if (!isObject(input)) {
			throw new ContractError('valueToSchema: options must be a plain record', {
				code: 'structure',
				context: { shape: 'schema' },
			})
		}
		const read = readValue(
			() => {
				const limits: unknown = INTRINSICS.reflect.read(input, 'limits')
				const closed: unknown = INTRINSICS.reflect.read(input, 'closed')
				const format: unknown = INTRINSICS.reflect.read(input, 'format')
				const enumerated: unknown = INTRINSICS.reflect.read(input, 'enum')
				const record = matchesRecordBrand(input)
				const ownKeys = INTRINSICS.keys(input)
				return { limits, closed, format, enumerated, record, ownKeys }
			},
			'valueToSchema',
			{ subject: 'options', context: { shape: 'schema' } },
		)
		if (!read.record) {
			throw new ContractError('valueToSchema: options must be a plain record', {
				code: 'structure',
				context: { shape: 'schema' },
			})
		}
		for (let index = 0; index < read.ownKeys.length; index += 1) {
			const key = read.ownKeys[index]
			if (key !== 'limits' && key !== 'closed' && key !== 'format' && key !== 'enum') {
				refuseOptionKeys(input, ValueInferer.#keys, 'valueToSchema', 'schema')
			}
		}
		const { limits, closed, format, enumerated } = read
		if (closed !== undefined && !isBoolean(closed)) {
			throw new ContractError('valueToSchema: closed must be a boolean', {
				code: 'structure',
				context: { path: ['closed'], shape: 'schema', received: preview(closed) },
			})
		}
		if (format !== undefined && !isBoolean(format)) {
			throw new ContractError('valueToSchema: format must be a boolean', {
				code: 'structure',
				context: { path: ['format'], shape: 'schema', received: preview(format) },
			})
		}
		if (enumerated !== undefined && !isBoolean(enumerated)) {
			throw new ContractError('valueToSchema: enum must be a boolean', {
				code: 'structure',
				context: { path: ['enum'], shape: 'schema', received: preview(enumerated) },
			})
		}
		const budgets = ValueInferer.#resolveLimits(limits)
		const resolved = INTRINSICS.freeze({
			depth: budgets.depth,
			breadth: budgets.breadth,
			closed: closed ?? true,
			format: format ?? false,
		})
		if (
			ValueInferer.#isCacheableData(input, ValueInferer.#keys) &&
			(limits === undefined ||
				(isObject(limits) && ValueInferer.#isCacheableData(limits, ValueInferer.#limitKeys)))
		) {
			INTRINSICS.reflect.apply(ValueInferer.#weakMapSet, ValueInferer.#validated, [input, resolved])
		}
		return resolved
	}

	static #resolveLimits(limits: unknown): { readonly depth: number; readonly breadth: number } {
		if (limits === undefined) {
			return { depth: INFER_DEPTH_LIMIT, breadth: INFER_BREADTH_LIMIT }
		}
		if (!isObject(limits)) {
			throw new ContractError('valueToSchema: options must be a plain record', {
				code: 'structure',
				context: { shape: 'schema' },
			})
		}
		const read = readValue(
			() => {
				const rawDepth: unknown = INTRINSICS.reflect.read(limits, 'depth')
				const rawProperties: unknown = INTRINSICS.reflect.read(limits, 'properties')
				const record = matchesRecordBrand(limits)
				const limitKeys = INTRINSICS.keys(limits)
				return { rawDepth, rawProperties, record, limitKeys }
			},
			'valueToSchema',
			{ subject: 'options', context: { shape: 'schema' } },
		)
		if (!read.record) {
			throw new ContractError('valueToSchema: options must be a plain record', {
				code: 'structure',
				context: { shape: 'schema' },
			})
		}
		for (let index = 0; index < read.limitKeys.length; index += 1) {
			const key = read.limitKeys[index]
			if (key !== 'depth' && key !== 'properties') {
				refuseOptionKeys(limits, ValueInferer.#limitKeys, 'valueToSchema', 'schema')
			}
		}
		return {
			depth: sanitizeDepth(typeof read.rawDepth === 'number' ? read.rawDepth : undefined),
			breadth: sanitizeBudget(
				typeof read.rawProperties === 'number' ? read.rawProperties : undefined,
				INFER_BREADTH_LIMIT,
			),
		}
	}

	#infer(value: unknown, depth: number): JSONSchema {
		if (isNull(value)) return { type: 'null' }
		if (isBoolean(value)) return { type: 'boolean' }
		if (isInteger(value)) return { type: 'integer' }
		if (isFiniteNumber(value)) return { type: 'number' }
		if (isNumber(value)) return {}
		if (isString(value)) {
			if (this.#format) {
				const detected = stringToFormat(value)
				if (detected) return { type: 'string', format: detected }
			}
			return { type: 'string' }
		}
		if (isArray(value)) return this.#walkArray(value, depth)
		if (isRecord(value)) return this.#walkRecord(value, depth)
		if (isDate(value)) {
			return this.#format ? { type: 'string', format: 'date-time' } : { type: 'string' }
		}
		return {}
	}

	#walkArray(value: readonly unknown[], depth: number): JSONSchema {
		if (!(depth > 0) || matchesVisited(this.#visited, value)) return {}
		const depthMemo = INTRINSICS.reflect.apply(INTRINSICS.recall, this.#memo, [value])
		const cached =
			depthMemo === undefined
				? undefined
				: INTRINSICS.reflect.apply(INTRINSICS.fetch, depthMemo, [depth])
		if (cached !== undefined) return cached
		admitVisited(this.#visited, value)
		const outcome = attempt(() => {
			const snapshot = readArrayEntries(value)
			if (isFailure(snapshot)) throw snapshot.error
			if (!snapshot.value.dense || !snapshot.value.exact) return undefined
			const entries = snapshot.value.entries
			const length = INTRINSICS.ceil(INTRINSICS.min(entries.length, this.#breadth))
			return INTRINSICS.from(
				iterateIndices(() => length),
				(index) => this.#infer(entries[index], depth - 1),
			)
		})
		omitVisited(this.#visited, value)
		if (isFailure(outcome)) throw outcome.error
		const sampled = outcome.value
		const schema: JSONSchema =
			sampled === undefined
				? {}
				: sampled.length > 0
					? { type: 'array', items: unifySchemas(sampled) }
					: { type: 'array' }
		retainDepth(this.#memo, value, depth, schema)
		return schema
	}

	#walkRecord(value: Record<string, unknown>, depth: number): JSONSchema {
		if (!(depth > 0) || matchesVisited(this.#visited, value)) return {}
		const depthMemo = INTRINSICS.reflect.apply(INTRINSICS.recall, this.#memo, [value])
		const cached =
			depthMemo === undefined
				? undefined
				: INTRINSICS.reflect.apply(INTRINSICS.fetch, depthMemo, [depth])
		if (cached !== undefined) return cached
		admitVisited(this.#visited, value)
		const outcome = attempt(() => {
			const snapshot = enumerableKeys(value)
			if (snapshot === undefined) {
				throw new INTRINSICS.error('property enumeration failed')
			}
			const allKeys = sortValues(snapshot)
			const keys = limitEntries(allKeys, this.#breadth)
			const truncated = allKeys.length > this.#breadth
			const observed = INTRINSICS.from(
				iterateIndices(() => keys.length),
				(index) => {
					const key = keys[index]
					if (key === undefined) return { key, schema: undefined }
					const propertyValue = value[key]
					return {
						key,
						schema: propertyValue === undefined ? undefined : this.#infer(propertyValue, depth - 1),
					}
				},
			)
			const selected: ReadonlyArray<{ readonly key: string; readonly schema: JSONSchema }> =
				INTRINSICS.reflect.apply(INTRINSICS.select, readIndexView(observed), [
					(entry: (typeof observed)[number]) =>
						entry.key !== undefined && entry.schema !== undefined,
				])
			const pairs: ReadonlyArray<readonly [string, JSONSchema]> = INTRINSICS.reflect.apply(
				INTRINSICS.project,
				readIndexView(selected),
				[(entry: (typeof selected)[number]) => [entry.key, entry.schema]],
			)
			const properties = INTRINSICS.rebase(
				INTRINSICS.record<JSONSchema>({
					[Symbol.iterator]: INTRINSICS.reflect.apply(INTRINSICS.bind, INTRINSICS.iterator, [
						pairs,
					]),
				}),
				null,
			)
			const required: readonly string[] = INTRINSICS.reflect.apply(
				INTRINSICS.project,
				readIndexView(selected),
				[(entry: (typeof selected)[number]) => entry.key],
			)
			const dropped: boolean = INTRINSICS.reflect.apply(INTRINSICS.some, observed, [
				(entry: (typeof observed)[number]) => entry.key !== undefined && entry.schema === undefined,
			])
			const hidden = !matchesEnumerableKeys(value, snapshot)
			return { properties, required, partial: truncated || dropped || hidden }
		})
		omitVisited(this.#visited, value)
		if (isFailure(outcome)) throw outcome.error
		const { properties, required, partial } = outcome.value
		const schema: JSONSchema = {
			type: 'object',
			...(INTRINSICS.keys(properties).length > 0 ? { properties } : {}),
			...(required.length > 0 ? { required } : {}),
			additionalProperties: partial ? true : !this.#closed,
		}
		retainDepth(this.#memo, value, depth, schema)
		return schema
	}

	static {
		pinMembers(ValueInferer.prototype, 'ValueInferer')
	}
}
