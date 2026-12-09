import type {
	JSONSchema,
	SampleInfererInterface,
	SampleMemo,
	ValueToSchemaOptions,
} from './types.js'
import {
	INFER_BREADTH_LIMIT,
	INFER_DEPTH_LIMIT,
	INFER_ENUM_LIMIT,
	INTRINSICS,
} from './constants.js'
import { ContractError, isContractError } from './errors.js'
import {
	readIndexView,
	iterateIndices,
	attempt,
	buildSampleMemo,
	contain,
	enumerableKeys,
	isFailure,
	isSuccess,
	limitEntries,
	matchesEnumerableKeys,
	matchesRecordBrand,
	pinMembers,
	preview,
	readArrayEntries,
	readSampleMemo,
	readValue,
	refuseOptionKeys,
	sanitizeBudget,
	sanitizeDepth,
	sortValues,
} from './helpers.js'
import { isBoolean, isObject, isRecord } from './validators.js'
import { inferPrimitiveEnum, samplesToFormat, unifySchemas } from './inferers.js'
import { ValueInferer } from './ValueInferer.js'

/**
 * Owns the state of one multi-sample inference walk.
 *
 * @remarks
 * The engine behind the {@link samplesToSchema} function. The walk's {@link SampleMemo} table
 * is a private field rather than a parameter, so no caller can pre-populate it and serve one walk
 * another walk's answer. Construction validates and sanitizes the options argument and captures
 * a dense snapshot of the top-level sample array; the {@link infer} method runs the contained walk.
 *
 * Unlike the single-value walk, the record path carries no ancestor set — a value shared by
 * reference across sample rows is legitimate data rather than a cycle back to an ancestor — so
 * termination rests on the decrementing depth budget and the shared memo.
 *
 * @example
 * ```ts
 * new SampleInferer([{ id: 1 }, { id: 2, name: 'Ada' }]).infer()
 * // { type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' } },
 * //   required: ['id'], additionalProperties: false }
 * ```
 */
export class SampleInferer implements SampleInfererInterface {
	static readonly #map = Map
	static readonly #mapGet = Map.prototype.get
	static readonly #mapSet = Map.prototype.set
	static readonly #keys = INTRINSICS.freeze(['limits', 'closed', 'format', 'enum'] as const)
	static readonly #limitKeys = INTRINSICS.freeze(['depth', 'properties'] as const)
	static readonly #defaults = INTRINSICS.freeze({
		depth: INFER_DEPTH_LIMIT,
		breadth: INFER_BREADTH_LIMIT,
		closed: true,
		format: false,
		enumerated: false,
	})

	readonly #samples: readonly unknown[]
	readonly #depth: number
	readonly #breadth: number
	readonly #closed: boolean
	readonly #format: boolean
	readonly #enumerated: boolean
	readonly #memo: SampleMemo
	readonly #childOptions: Map<number, ValueToSchemaOptions>

	/**
	 * Captures a dense snapshot of the sample array and validates inference options.
	 *
	 * @param samples - The dense array of example values to infer a schema from
	 * @param options - Optional {@link ValueToSchemaOptions} bounds and flags
	 * @throws {ContractError} Thrown when the `samples` argument is not a dense readable array or the `options` argument is invalid
	 */
	constructor(samples: readonly unknown[], options?: ValueToSchemaOptions) {
		const prepared = contain(() => {
			const resolved =
				options === undefined ? SampleInferer.#defaults : SampleInferer.#resolveOptions(options)
			const read = readValue(
				() => {
					const snapshot = readArrayEntries(samples)
					if (isFailure(snapshot)) throw snapshot.error
					return snapshot.value
				},
				'samplesToSchema',
				{ subject: 'samples' },
			)
			if (!read.dense) {
				throw new ContractError('samplesToSchema: samples must be a dense array', {
					code: 'structure',
				})
			}
			return {
				samples: read.entries,
				depth: resolved.depth,
				breadth: resolved.breadth,
				closed: resolved.closed,
				format: resolved.format,
				enumerated: resolved.enumerated,
			}
		}, 'samplesToSchema')
		this.#samples = prepared.samples
		this.#depth = prepared.depth
		this.#breadth = prepared.breadth
		this.#closed = prepared.closed
		this.#format = prepared.format
		this.#enumerated = prepared.enumerated
		this.#memo = buildSampleMemo()
		this.#childOptions = new SampleInferer.#map()
	}

	/**
	 * Infers one JSON Schema over the retained sample list.
	 *
	 * @returns The inferred schema
	 * @throws {ContractError} Thrown when a sample row cannot be read
	 */
	infer(): JSONSchema {
		return contain(
			() =>
				readValue(
					() => {
						const outcome = attempt(() => this.#infer(this.#samples, this.#depth, this.#memo))
						if (isSuccess(outcome)) return outcome.value
						const error = outcome.error
						if (isContractError(error) && INTRINSICS.own(error, 'cause')) throw error.cause
						throw error
					},
					'samplesToSchema',
					{ subject: 'samples' },
				),
			'samplesToSchema',
		)
	}

	static #resolveOptions(options: ValueToSchemaOptions): {
		readonly depth: number
		readonly breadth: number
		readonly closed: boolean
		readonly format: boolean
		readonly enumerated: boolean
	} {
		const input: unknown = options
		if (!isObject(input)) {
			throw new ContractError('samplesToSchema: options must be a plain record', {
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
			'samplesToSchema',
			{ subject: 'options', context: { shape: 'schema' } },
		)
		if (!read.record) {
			throw new ContractError('samplesToSchema: options must be a plain record', {
				code: 'structure',
				context: { shape: 'schema' },
			})
		}
		for (let index = 0; index < read.ownKeys.length; index += 1) {
			const key = read.ownKeys[index]
			if (key !== 'limits' && key !== 'closed' && key !== 'format' && key !== 'enum') {
				refuseOptionKeys(input, SampleInferer.#keys, 'samplesToSchema', 'schema')
			}
		}
		const { limits, closed, format, enumerated } = read
		if (closed !== undefined && !isBoolean(closed)) {
			throw new ContractError('samplesToSchema: closed must be a boolean', {
				code: 'structure',
				context: { path: ['closed'], shape: 'schema', received: preview(closed) },
			})
		}
		if (format !== undefined && !isBoolean(format)) {
			throw new ContractError('samplesToSchema: format must be a boolean', {
				code: 'structure',
				context: { path: ['format'], shape: 'schema', received: preview(format) },
			})
		}
		if (enumerated !== undefined && !isBoolean(enumerated)) {
			throw new ContractError('samplesToSchema: enum must be a boolean', {
				code: 'structure',
				context: { path: ['enum'], shape: 'schema', received: preview(enumerated) },
			})
		}
		const budgets = SampleInferer.#resolveLimits(limits)
		return {
			depth: budgets.depth,
			breadth: budgets.breadth,
			closed: closed ?? true,
			format: format ?? false,
			enumerated: enumerated ?? false,
		}
	}

	static #resolveLimits(limits: unknown): { readonly depth: number; readonly breadth: number } {
		if (limits === undefined) {
			return { depth: INFER_DEPTH_LIMIT, breadth: INFER_BREADTH_LIMIT }
		}
		if (!isObject(limits)) {
			throw new ContractError('samplesToSchema: options must be a plain record', {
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
			'samplesToSchema',
			{ subject: 'options', context: { shape: 'schema' } },
		)
		if (!read.record) {
			throw new ContractError('samplesToSchema: options must be a plain record', {
				code: 'structure',
				context: { shape: 'schema' },
			})
		}
		for (let index = 0; index < read.limitKeys.length; index += 1) {
			const key = read.limitKeys[index]
			if (key !== 'depth' && key !== 'properties') {
				refuseOptionKeys(limits, SampleInferer.#limitKeys, 'samplesToSchema', 'schema')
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

	#optionsFor(depth: number): ValueToSchemaOptions {
		const cached: ValueToSchemaOptions | undefined = INTRINSICS.reflect.apply(
			SampleInferer.#mapGet,
			this.#childOptions,
			[depth],
		)
		if (cached !== undefined) return cached
		const built: ValueToSchemaOptions = INTRINSICS.freeze(
			INTRINSICS.rebase(
				{
					limits: INTRINSICS.freeze(INTRINSICS.rebase({ depth, properties: this.#breadth }, null)),
					closed: this.#closed,
					format: false,
					enum: false,
				},
				null,
			),
		)
		INTRINSICS.reflect.apply(SampleInferer.#mapSet, this.#childOptions, [depth, built])
		return built
	}

	#infer(samples: readonly unknown[], depth: number, memo: SampleMemo): JSONSchema {
		if (samples.length === 0) return {}
		const observed = INTRINSICS.from(
			iterateIndices(() => samples.length),
			(index) => {
				const sample = samples[index]
				return isRecord(sample) ? sample : undefined
			},
		)
		const records: ReadonlyArray<Record<string, unknown>> = INTRINSICS.reflect.apply(
			INTRINSICS.select,
			readIndexView(observed),
			[(sample: unknown) => sample !== undefined],
		)
		if (records.length === samples.length) {
			return this.#walkRecords(records, depth, memo)
		}
		if (this.#enumerated) {
			const enumSchema = inferPrimitiveEnum(samples, INFER_ENUM_LIMIT)
			if (enumSchema) return enumSchema
		}
		const childOptions = this.#optionsFor(depth)
		const schemas = INTRINSICS.from(
			iterateIndices(() => samples.length),
			(index) => new ValueInferer(samples[index], childOptions).infer(),
		)
		const unified = unifySchemas(schemas)
		if (this.#format && unified.type === 'string' && INTRINSICS.keys(unified).length === 1) {
			const detected = samplesToFormat(samples)
			if (detected) return { type: 'string', format: detected }
		}
		return unified
	}

	#walkRecords(
		samples: ReadonlyArray<Record<string, unknown>>,
		depth: number,
		memo: SampleMemo,
	): JSONSchema {
		if (!(depth > 0)) return {}
		const node: SampleMemo = INTRINSICS.reflect.apply(INTRINSICS.fold, samples, [
			(current: SampleMemo, row: Record<string, unknown>) => {
				const next = INTRINSICS.reflect.apply(INTRINSICS.recall, current.rows, [row])
				if (next !== undefined) return readSampleMemo(next, 'samplesToSchema')
				const fresh = buildSampleMemo()
				INTRINSICS.reflect.apply(INTRINSICS.retain, current.rows, [row, fresh])
				return fresh
			},
			memo,
		])
		const signature = `${depth}|${this.#breadth}|${this.#closed}|${this.#format}|${this.#enumerated}`
		const cached = INTRINSICS.reflect.apply(INTRINSICS.fetch, node.schemas, [signature])
		if (cached !== undefined) return cached
		const listings: ReadonlyArray<{ readonly keys: readonly string[]; readonly hidden: boolean }> =
			INTRINSICS.reflect.apply(INTRINSICS.project, readIndexView(samples), [
				(sample: Record<string, unknown> | undefined) => {
					if (sample === undefined) {
						throw new INTRINSICS.error('samplesToSchema: every sample must be a record')
					}
					const sampleKeys = enumerableKeys(sample)
					if (sampleKeys === undefined) {
						throw new INTRINSICS.error('samplesToSchema: property enumeration failed')
					}
					return { keys: sampleKeys, hidden: !matchesEnumerableKeys(sample, sampleKeys) }
				},
			])
		const keyPairs = INTRINSICS.reflect.apply(INTRINSICS.expand, readIndexView(listings), [
			(listing: { readonly keys: readonly string[] }) =>
				INTRINSICS.reflect.apply(INTRINSICS.project, readIndexView(listing.keys), [
					(key: string) => [key, true],
				]),
		])
		const keySet = INTRINSICS.record<boolean>({
			[Symbol.iterator]: INTRINSICS.reflect.apply(INTRINSICS.bind, INTRINSICS.iterator, [keyPairs]),
		})
		const allKeys = sortValues(INTRINSICS.keys(keySet))
		const keys = limitEntries(allKeys, this.#breadth)
		const truncated = allKeys.length > this.#breadth
		const columns = INTRINSICS.from(
			iterateIndices(() => keys.length),
			(index) => {
				const key = keys[index]
				if (key === undefined) return { key, schema: undefined, dropped: false, required: false }
				const valuesOutcome = attempt(() => {
					const observed = INTRINSICS.from(
						iterateIndices(() => samples.length),
						(sampleIndex) => {
							const sample = samples[sampleIndex]
							if (sample === undefined) {
								throw new INTRINSICS.error('samplesToSchema: every sample must be a record')
							}
							const value = sample[key]
							return { value, dropped: value === undefined && INTRINSICS.own(sample, key) }
						},
					)
					const present = INTRINSICS.reflect.apply(INTRINSICS.select, readIndexView(observed), [
						(entry: { readonly value: unknown }) => entry.value !== undefined,
					])
					const values: readonly unknown[] = INTRINSICS.reflect.apply(
						INTRINSICS.project,
						readIndexView(present),
						[(entry: { readonly value: unknown }) => entry.value],
					)
					const dropped: boolean = INTRINSICS.reflect.apply(INTRINSICS.some, observed, [
						(entry: { readonly dropped: boolean }) => entry.dropped,
					])
					return { values, dropped }
				})
				if (isFailure(valuesOutcome)) throw valuesOutcome.error
				const { values, dropped } = valuesOutcome.value
				return {
					key,
					schema: values.length > 0 ? this.#infer(values, depth - 1, memo) : undefined,
					dropped,
					required: !dropped && values.length === samples.length,
				}
			},
		)
		const pairs = INTRINSICS.reflect.apply(INTRINSICS.expand, readIndexView(columns), [
			(column: { readonly key: string | undefined; readonly schema: JSONSchema | undefined }) =>
				column.key === undefined || column.schema === undefined
					? []
					: [[column.key, column.schema]],
		])
		const properties = INTRINSICS.rebase(
			INTRINSICS.record<JSONSchema>({
				[Symbol.iterator]: INTRINSICS.reflect.apply(INTRINSICS.bind, INTRINSICS.iterator, [pairs]),
			}),
			null,
		)
		const required: readonly string[] = INTRINSICS.reflect.apply(
			INTRINSICS.expand,
			readIndexView(columns),
			[
				(column: { readonly key: string | undefined; readonly required: boolean }) =>
					column.required && column.key !== undefined ? [column.key] : [],
			],
		)
		const partial =
			truncated ||
			INTRINSICS.reflect.apply(INTRINSICS.some, columns, [
				(column: { readonly dropped: boolean }) => column.dropped,
			]) ||
			INTRINSICS.reflect.apply(INTRINSICS.some, listings, [
				(listing: { readonly hidden: boolean }) => listing.hidden,
			])
		const schema: JSONSchema = {
			type: 'object',
			...(INTRINSICS.keys(properties).length > 0 ? { properties } : {}),
			...(required.length > 0 ? { required } : {}),
			additionalProperties: partial ? true : !this.#closed,
		}
		INTRINSICS.reflect.apply(INTRINSICS.store, node.schemas, [signature, schema])
		return schema
	}

	static {
		pinMembers(SampleInferer.prototype, 'SampleInferer')
	}
}
