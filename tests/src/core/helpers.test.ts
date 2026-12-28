import {
	extractPath,
	extractForms,
	extractSchema,
	renderPath,
	renderList,
	renderForm,
	describeFaultLine,
	describeFaults,
	FAULT_LIMIT,
	FAULT_LIST_LIMIT,
	FAULT_SCHEMA_LIMIT,
	FAULT_TEXT_LIMIT,
} from '@src/core'
import type {
	AuditFault,
	ArrayRead,
	ArrayShape,
	ContractCode,
	ContractErrorContext,
	ContractShape,
	ContractErrorOptions,
	Failure,
	Fault,
	JSONSchema,
	JSONSchemaType,
	NumberShape,
	Result,
	StringShape,
	Success,
} from '@src/core'
import * as door from '@src/core'
import {
	buildHoledArray,
	buildReportingPath,
	buildReportingRecord,
	createNonEnumerableRecord,
	DATE_ADMITTED,
	DATE_REFUSED,
	pollutePrototypeData,
	recordAdmission,
} from '../../setup.js'
import { createRecorder } from '@orkestrel/test'
import {
	createFaultTextInstances,
	createFaultTextKinds,
	FAULT_TEXT_UNION_INPUTS,
	FAULT_TEXT_PREVIEWS,
	FAULT_TEXT_UNSAFE,
	FAULT_TEXT_VALUES,
	FAULT_TEXT_ESCAPES,
	FAULT_TEXT_TOKENS,
	FAULT_TEXT_TERMINATOR,
	FAULT_TEXT_FIELDS,
	FAULT_TEXT_POLLUTION,
} from '../../setup.js'

describe('admitValue', () => {
	it.each([
		{ input: 3, calls: ['is', 'parse'] },
		{ input: '3', calls: ['is', 'audit'] },
		{ input: 'bad', calls: ['is', 'audit'] },
	])('schedules artifacts for $input', ({ input, calls }) => {
		const recorded = recordAdmission(door.createContract(door.numberShape()))
		door.admitValue(recorded.contract, input)
		expect(recorded.calls.calls.map(([name]) => name)).toEqual(calls)
	})

	it.each([
		{ input: '3', shape: door.numberShape() },
		{ input: ' 3 ', shape: door.integerShape() },
		{ input: '3.0', shape: door.numberShape() },
		{ input: 'true', shape: door.booleanShape() },
		{ input: ' fast ', shape: door.literalShape(['fast']) },
		{ input: 3, shape: door.stringShape() },
		{ input: 3, shape: door.numberShape() },
		{ input: 'ok', shape: door.stringShape() },
		{ input: true, shape: door.booleanShape() },
		{ input: 1, shape: door.booleanShape() },
	])('answers as is does for $input', ({ input, shape }) => {
		const contract = door.createContract(shape)
		const result = door.admitValue(contract, input)
		expect(result.success).toBe(contract.is(input))
		expect(result.success ? result.value : contract.parse(input)).toEqual(contract.parse(input))
	})

	it('returns the default parse fills for a guard-valid optional field', () => {
		const contract = door.createContract(
			door.objectShape({ licensed: door.optionalShape(door.booleanShape(), { default: false }) }),
		)
		expect(contract.is({})).toBe(true)
		expect(door.admitValue(contract, {})).toEqual({ success: true, value: { licensed: false } })
	})

	it('returns the object parse rebuilt, never the input', () => {
		const contract = door.createContract(door.objectShape({ amount: door.numberShape() }))
		const value = { amount: 3 }
		const result = door.admitValue(contract, value)
		if (!result.success) throw new Error('Expected admission')
		expect(result.value).toEqual(value)
		expect(result.value).not.toBe(value)
	})

	it('returns parse value as the success value, with no repairs record', () => {
		const contract = door.createContract(door.objectShape({ amount: door.numberShape() }))
		expect(door.admitValue(contract, { amount: 3 })).toEqual({
			success: true,
			value: { amount: 3 },
		})
		expect(door.admitValue(contract, { amount: '3' }).success).toBe(false)
	})

	it('accepts a valid undefined result on the fast path', () => {
		expect(door.admitValue(door.createContract(door.undefinedShape()), undefined)).toEqual({
			success: true,
			value: undefined,
		})
	})

	it('refuses with no fault when the getter answers a string, then an object', () => {
		const values = ['a', {}].values()
		const value = Object.defineProperty({}, 'amount', {
			enumerable: true,
			get: () => values.next().value,
		})
		const contract = door.createContract(door.objectShape({ amount: door.stringShape() }))
		expect(door.admitValue(contract, value)).toEqual({ success: false, error: { faults: [] } })
	})

	it('refuses with both the min and the pattern fault at one path', () => {
		const contract = door.createContract(door.stringShape({ min: 5, pattern: /^[0-9]+$/ }))
		const result = door.admitValue(contract, 'ab')
		if (result.success) throw new Error('Expected refusal')
		expect(result.error.faults.map((fault) => fault.reason)).toEqual(['constraint', 'constraint'])
		expect(result.error.faults).toEqual(contract.audit('ab'))
	})

	it('refuses an undiscriminated union with the variant fault and the symbol extra fault', () => {
		const contract = door.createContract(
			door.unionShape(
				door.objectShape({ a: door.literalShape(['x']), b: door.numberShape() }),
				door.objectShape({ c: door.stringShape() }),
			),
		)
		const tag = Symbol('t')
		const result = door.admitValue(contract, { a: 'x', [tag]: 1 })
		expect(result).toEqual({
			success: false,
			error: {
				faults: [
					{ reason: 'variant', path: [], variants: 2 },
					{ reason: 'extra', path: [], symbol: 'Symbol(t)' },
				],
			},
		})
	})

	it('refuses two symbol keys of one description with two faults', () => {
		const contract = door.createContract(door.objectShape({}))
		const value = { [Symbol('t')]: 1, [Symbol('t')]: 2 }
		const faults = [
			{ reason: 'extra', path: [], symbol: 'Symbol(t)' },
			{ reason: 'extra', path: [], symbol: 'Symbol(t)' },
		]
		expect(contract.audit(value)).toEqual(faults)
		expect(door.admitValue(contract, value)).toEqual({ success: false, error: { faults } })
		expect(door.repairValue(contract, value)).toEqual({ success: false, error: { faults } })
	})

	it('refuses a member outside the enumerable view with every fault the audit holds', () => {
		const closed = door.createContract(door.objectShape({}))
		expect(door.admitValue(closed, createNonEnumerableRecord('hidden', 'value'))).toEqual({
			success: false,
			error: { faults: [{ reason: 'extra', path: ['hidden'] }] },
		})
		const required = door.createContract(door.objectShape({ note: door.stringShape() }))
		expect(door.admitValue(required, createNonEnumerableRecord('note', 'value'))).toEqual({
			success: false,
			error: { faults: [{ reason: 'hidden', path: ['note'] }] },
		})
	})

	it('refuses an undefined optional field and a lossy repair the way audit reports them', () => {
		const note = door.createContract(door.objectShape({ note: door.stringShape() }))
		expect(door.admitValue(note, { note: undefined })).toEqual({
			success: false,
			error: { faults: note.audit({ note: undefined }) },
		})
		const amount = door.createContract(door.objectShape({ amount: door.numberShape() }))
		expect(door.admitValue(amount, { amount: '3' })).toEqual({
			success: false,
			error: { faults: amount.audit({ amount: '3' }) },
		})
	})

	it('keeps the constraint fault beside the type fault at one path', () => {
		const contract = door.createContract(door.objectShape({ amount: door.numberShape({ min: 2 }) }))
		const result = door.admitValue(contract, { amount: '1' })
		if (result.success) throw new Error('Expected refusal')
		expect(result.error.faults).toEqual(contract.audit({ amount: '1' }))
	})

	it('refuses an unresolved union with the variant fault alone', () => {
		const contract = door.createContract(
			door.unionShape(
				door.objectShape({ left: door.numberShape() }),
				door.objectShape({ right: door.numberShape() }),
			),
		)
		expect(door.admitValue(contract, { right: '3' })).toEqual({
			success: false,
			error: { faults: [{ reason: 'variant', path: [], variants: 2 }] },
		})
	})

	it('bounds the refusal at FAULT_LIMIT faults', () => {
		const contract = door.createContract(door.arrayShape(door.numberShape()))
		const result = door.admitValue(
			contract,
			Array.from({ length: door.FAULT_LIMIT + 1 }, () => 'x'),
		)
		if (result.success) throw new Error('Expected refusal')
		expect(result.error.faults).toHaveLength(door.FAULT_LIMIT)
	})

	it('returns the cause of a throwing member as a refusal', () => {
		const cause = new Error('read failed')
		const value = Object.defineProperty({}, 'note', {
			enumerable: true,
			get() {
				throw cause
			},
		})
		const contract = door.createContract(door.objectShape({ note: door.stringShape() }))
		const result = door.admitValue(contract, value)
		if (result.success) throw new Error('Expected refusal')
		expect(result.error.cause).toMatchObject({ cause })
	})

	it('refuses a refused date', () => {
		const contract = door.createContract(door.objectShape({ arrival: door.dateShape() }))
		expect(door.admitValue(contract, { arrival: '2026-02-30' }).success).toBe(false)
		expect(door.admitValue(contract, { arrival: '2026-11-10' })).toEqual({
			success: true,
			value: { arrival: '2026-11-10' },
		})
	})
})

describe('admitValue nested unions', () => {
	it('keeps the fault of each union node when two sit at one path', () => {
		const contract = door.createContract(
			door.oneOfShape(door.oneOfShape(door.integerShape(), door.numberShape()), door.stringShape()),
		)
		expect(contract.audit(3)).toEqual([
			{ reason: 'oneOf', path: [], matched: 0 },
			{ reason: 'oneOf', path: [], matched: 2 },
		])
		expect(door.admitValue(contract, 3)).toEqual({
			success: false,
			error: { faults: contract.audit(3) },
		})
	})
})

describe('buildPathKey', () => {
	it('quotes each segment so no two paths share a key', () => {
		expect(door.buildPathKey([])).toBe('')
		expect(door.buildPathKey(['a', 'b'])).toBe('"a","b"')
		expect(door.buildPathKey(['a', 'b'], 1)).toBe('"a"')
		expect(door.buildPathKey(['a,b'])).not.toBe(door.buildPathKey(['a', 'b']))
		expect(door.buildPathKey([''])).not.toBe(door.buildPathKey([]))
	})
})

describe('filterUncoveredFaults', () => {
	it('prunes a fault under a variant or oneOf cover and keeps the cover', () => {
		const faults: readonly AuditFault[] = [
			{ reason: 'variant', path: ['a'], variants: 2 },
			{ reason: 'type', path: ['a', 'b'], expected: 'number', received: '"x"' },
			{ reason: 'type', path: ['c'], expected: 'number', received: '"x"' },
			{ reason: 'oneOf', path: ['c', 'd'], matched: 2 },
		]
		expect(door.filterUncoveredFaults(faults)).toEqual([
			{ reason: 'variant', path: ['a'], variants: 2 },
			{ reason: 'type', path: ['c'], expected: 'number', received: '"x"' },
			{ reason: 'oneOf', path: ['c', 'd'], matched: 2 },
		])
	})

	it('keeps every hidden fault and every symbol extra fault under a cover at its path', () => {
		const faults: readonly AuditFault[] = [
			{ reason: 'variant', path: [], variants: 2 },
			{ reason: 'hidden', path: ['note'] },
			{ reason: 'extra', path: [], symbol: 'Symbol(t)' },
			{ reason: 'extra', path: ['typo'] },
		]
		expect(door.filterUncoveredFaults(faults)).toEqual(faults.slice(0, 3))
	})

	it('returns an empty list for no fault', () => {
		expect(door.filterUncoveredFaults([])).toEqual([])
	})

	it('throws the error a path segment throws when no fault covers, as the covered walk does', () => {
		const sentinel = new RangeError('segment')
		const path = buildReportingPath(['a'], () => {
			throw sentinel
		})
		const uncovered: readonly AuditFault[] = [
			{ reason: 'extra', path: ['b'] },
			{ reason: 'extra', path },
		]
		const covered: readonly AuditFault[] = [
			{ reason: 'variant', path: ['v'], variants: 2 },
			{ reason: 'extra', path },
		]

		expect(() => door.filterUncoveredFaults(uncovered)).toThrow(sentinel)
		expect(() => door.filterUncoveredFaults(covered)).toThrow(sentinel)
	})
})

describe('repairValue', () => {
	it.each([
		{ input: 3, success: true, calls: ['is', 'parse'] },
		{ input: '3', success: true, calls: ['is', 'audit', 'parse'] },
		{ input: 'bad', success: false, calls: ['is', 'audit', 'parse', 'explain'] },
	])('schedules artifacts for $input', ({ input, success, calls }) => {
		const recorded = recordAdmission(door.createContract(door.numberShape()))
		expect(door.repairValue(recorded.contract, input).success).toBe(success)
		expect(recorded.calls.calls.map(([name]) => name)).toEqual(calls)
	})

	it('accepts a valid undefined result on the fast path', () => {
		const contract = door.createContract(door.undefinedShape())
		expect(contract.is(undefined)).toBe(true)
		expect(door.repairValue(contract, undefined)).toEqual({
			success: true,
			value: { value: undefined, repairs: [] },
		})
	})

	it('refuses a parse failure after a guard passed instead of returning the original input', () => {
		const values = [3, 'invalid'].values()
		const value = Object.defineProperty({}, 'amount', {
			enumerable: true,
			get: () => values.next().value,
		})
		const contract = door.createContract(door.objectShape({ amount: door.numberShape() }))
		expect(door.repairValue(contract, value)).toEqual({ success: false, error: { faults: [] } })
	})

	it('omits an own optional undefined without reporting it as a repair', () => {
		const contract = door.createContract(
			door.objectShape({ note: door.optionalShape(door.stringShape()) }),
		)
		expect(door.repairValue(contract, { note: undefined })).toEqual({
			success: true,
			value: { value: {}, repairs: [] },
		})
		expect(
			door.repairValue(door.createContract(door.objectShape({ note: door.stringShape() })), {
				note: undefined,
			}).success,
		).toBe(false)
	})

	it('distinguishes an unreadable member from an own undefined omission', () => {
		const cause = new Error('read failed')
		const value = Object.defineProperty({}, 'note', {
			enumerable: true,
			get() {
				throw cause
			},
		})
		const contract = door.createContract(
			door.objectShape({ note: door.optionalShape(door.stringShape()) }),
		)
		const result = door.repairValue(contract, value)
		expect(result.success).toBe(false)
		if (result.success) throw new Error('Expected refusal')
		expect(result.error.cause).toMatchObject({ cause })
		const fault: door.AuditFault = {
			reason: 'type',
			path: ['note'],
			expected: 'string',
			received: '',
		}
		expect(() => door.matchesUndefinedField(fault, value, {})).toThrow(cause)
		expect(door.matchesUndefinedField(fault, {}, {})).toBe(false)
	})

	it.each([
		{
			location: 'root',
			shape: door.objectShape({
				age: door.numberShape(),
				licensed: door.optionalShape(door.booleanShape(), { default: false }),
			}),
			input: { age: 30, licensed: undefined },
			absent: { age: 30 },
			filled: { age: 30, licensed: false },
			path: ['licensed'],
		},
		{
			location: 'nested',
			shape: door.objectShape({
				person: door.objectShape({
					licensed: door.optionalShape(door.booleanShape(), { default: false }),
				}),
			}),
			input: { person: { licensed: undefined } },
			absent: { person: {} },
			filled: { person: { licensed: false } },
			path: ['person', 'licensed'],
		},
		{
			location: 'array',
			shape: door.objectShape({
				people: door.arrayShape(
					door.objectShape({
						licensed: door.optionalShape(door.booleanShape(), { default: false }),
					}),
				),
			}),
			input: { people: [{ licensed: undefined }] },
			absent: { people: [{}] },
			filled: { people: [{ licensed: false }] },
			path: ['people', '0', 'licensed'],
		},
	])(
		'fills an own undefined default at $location without a repair',
		({ shape, input, absent, filled, path }) => {
			const contract = door.createContract(shape)
			expect(contract.is(input)).toBe(false)
			expect(contract.parse(input)).toEqual(filled)
			expect(contract.parse(absent)).toEqual(filled)
			expect(contract.audit(input)).toEqual([
				{ reason: 'type', path, expected: 'boolean', received: 'undefined' },
			])
			expect(door.repairValue(contract, absent)).toEqual({
				success: true,
				value: { value: filled, repairs: [] },
			})
			expect(door.repairValue(contract, input)).toEqual({
				success: true,
				value: { value: filled, repairs: [] },
			})
		},
	)

	it('never coerces an undefined required nested field or array entry', () => {
		for (const { shape, value } of [
			{
				shape: door.objectShape({ person: door.objectShape({ licensed: door.booleanShape() }) }),
				value: { person: { licensed: undefined } },
			},
			{
				shape: door.arrayShape(door.objectShape({ licensed: door.booleanShape() })),
				value: [{ licensed: undefined }],
			},
			{ shape: door.arrayShape(door.booleanShape()), value: [undefined] },
		]) {
			const contract = door.createContract(shape)
			expect(contract.parse(value)).toBeUndefined()
			expect(door.repairValue(contract, value).success).toBe(false)
		}
	})

	it('preserves parser ownership for objects and oneOf input identity', () => {
		const value = { amount: 3 }
		const shape = door.objectShape({ amount: door.numberShape() })
		const rebuilt = door.repairValue(door.createContract(shape), value)
		const aliased = door.repairValue(
			door.createContract(door.oneOfShape(shape, door.stringShape())),
			value,
		)
		if (!rebuilt.success || !aliased.success) throw new Error('Expected admission')
		expect(rebuilt.value.value).not.toBe(value)
		expect(aliased.value.value).toBe(value)
		expect(value).toEqual({ amount: 3 })
	})

	it('refuses an unresolved union and suppresses arbitrary arm faults', () => {
		const contract = door.createContract(
			door.unionShape(
				door.objectShape({ left: door.numberShape() }),
				door.objectShape({ right: door.numberShape() }),
			),
		)
		const result = door.repairValue(contract, { right: '3' })
		expect(result).toEqual({
			success: false,
			error: { faults: [{ reason: 'variant', path: [], variants: 2 }] },
		})
	})

	it('repairs a named arm and preserves its refused leaf path', () => {
		const contract = door.createContract(
			door.unionShape(
				door.objectShape({ tag: door.literalShape(['amount']), amount: door.numberShape() }),
				door.objectShape({ tag: door.literalShape(['text']), text: door.stringShape() }),
			),
		)
		expect(door.repairValue(contract, { tag: 'amount', amount: '3' })).toMatchObject({
			success: true,
			value: {
				value: { tag: 'amount', amount: 3 },
				repairs: [{ path: ['amount'], reason: 'type' }],
			},
		})
		expect(door.repairValue(contract, { tag: 'amount', amount: 'bad' })).toMatchObject({
			success: false,
			error: { faults: [{ path: ['amount'], reason: 'type' }] },
		})
	})

	it('refuses capped audits even when every visible repair is lossless', () => {
		const contract = door.createContract(door.arrayShape(door.numberShape()))
		expect(
			door.repairValue(
				contract,
				Array.from({ length: door.FAULT_LIMIT - 1 }, () => '3'),
			).success,
		).toBe(true)
		const result = door.repairValue(
			contract,
			Array.from({ length: door.FAULT_LIMIT + 1 }, () => '3'),
		)
		if (result.success) throw new Error('Expected capped refusal')
		expect(result.error.faults).toHaveLength(door.FAULT_LIMIT)
	})

	it.each([
		{ input: '3', shape: door.numberShape(), accepted: true },
		{ input: ' 3 ', shape: door.integerShape(), accepted: true },
		...['3.0', '007', '0x10', '1e3', '+5', '.5', '-0', '9007199254740993', '1e-400'].map(
			(input) => ({ input, shape: door.numberShape(), accepted: false }),
		),
		{ input: 'true', shape: door.booleanShape(), accepted: true },
		{ input: 'false', shape: door.booleanShape(), accepted: true },
		{ input: 1, shape: door.booleanShape(), accepted: false },
		{ input: ' fast ', shape: door.literalShape(['fast']), accepted: true },
		{ input: '3.0', shape: door.literalShape([3]), accepted: false },
		{ input: 3, shape: door.stringShape(), accepted: true },
		{ input: Infinity, shape: door.stringShape(), accepted: false },
		{ input: -0, shape: door.stringShape(), accepted: false },
	])('applies lossless admission to $input', ({ input, shape, accepted }) => {
		expect(door.repairValue(door.createContract(shape), input).success).toBe(accepted)
	})

	it('refuses undeclared keys and failed constraints', () => {
		const contract = door.createContract(door.objectShape({ amount: door.numberShape({ min: 2 }) }))
		expect(door.repairValue(contract, { amount: 3, extra: 1 })).toMatchObject({
			success: false,
			error: { faults: [{ reason: 'extra', path: ['extra'] }] },
		})
		expect(door.repairValue(contract, { amount: '1' })).toMatchObject({
			success: false,
			error: {
				faults: expect.arrayContaining([
					{
						reason: 'constraint',
						path: ['amount'],
						expected: 'number',
						constraint: 'min',
						limit: 2,
						received: '1',
					},
				]),
			},
		})
	})
})

describe('admitValue and repairValue replaced members', () => {
	const amount = door.createContract(door.objectShape({ amount: door.numberShape({ min: 2 }) }))
	const union = door.createContract(
		door.unionShape(
			door.objectShape({ tag: door.literalShape(['amount']), amount: door.numberShape() }),
			door.objectShape({ tag: door.literalShape(['text']), text: door.stringShape() }),
		),
	)
	const closed = door.createContract(door.objectShape({}))
	const symbols = { [Symbol('t')]: 1, [Symbol('t')]: 2 }
	const defaulted = door.createContract(
		door.objectShape({
			person: door.objectShape({
				licensed: door.optionalShape(door.booleanShape(), { default: false }),
			}),
		}),
	)

	it.each([
		{ door: 'admitValue', contract: amount, value: { amount: 3 } },
		{ door: 'admitValue', contract: amount, value: { amount: '1' } },
		{ door: 'admitValue', contract: closed, value: symbols },
		{ door: 'repairValue', contract: union, value: { tag: 'amount', amount: '3' } },
		{ door: 'repairValue', contract: union, value: { tag: 'amount', amount: 'bad' } },
		{ door: 'repairValue', contract: amount, value: { amount: '1' } },
		{ door: 'repairValue', contract: closed, value: symbols },
		{ door: 'repairValue', contract: defaulted, value: { person: { licensed: undefined } } },
	])(
		'answers $door as on an honest host while filter, includes, some, map, slice, reduce, at, the array iterator, and the Map get and set are replaced',
		({ door: name, contract, value }) => {
			const call = name === 'admitValue' ? door.admitValue : door.repairValue
			const honest = call(contract, value)
			const replaced = replaceIntrinsic(Array.prototype, 'filter', throwReplacement, () =>
				replaceIntrinsic(Array.prototype, 'includes', throwReplacement, () =>
					replaceIntrinsic(Array.prototype, 'some', throwReplacement, () =>
						replaceIntrinsic(Array.prototype, 'map', throwReplacement, () =>
							replaceIntrinsic(Array.prototype, Symbol.iterator, throwReplacement, () =>
								replaceIntrinsic(Map.prototype, 'get', throwReplacement, () =>
									replaceIntrinsic(Map.prototype, 'set', throwReplacement, () =>
										replaceIntrinsic(Array.prototype, 'slice', throwReplacement, () =>
											replaceIntrinsic(Array.prototype, 'reduce', throwReplacement, () =>
												replaceIntrinsic(Array.prototype, 'at', throwReplacement, () =>
													replaceIntrinsic(Set.prototype, 'add', throwReplacement, () =>
														replaceIntrinsic(Set.prototype, 'has', throwReplacement, () =>
															call(contract, value),
														),
													),
												),
											),
										),
									),
								),
							),
						),
					),
				),
			)
			expect(replaced).toEqual(honest)
		},
	)

	it('prunes through captured members while the same members are replaced', () => {
		const faults: readonly AuditFault[] = [
			{ reason: 'variant', path: [], variants: 2 },
			{ reason: 'extra', path: ['x'] },
			{ reason: 'extra', path: [], symbol: 'Symbol(t)' },
		]
		const replaced = replaceIntrinsic(Array.prototype, 'filter', throwReplacement, () =>
			replaceIntrinsic(Array.prototype, 'some', throwReplacement, () =>
				replaceIntrinsic(Array.prototype, 'includes', throwReplacement, () =>
					replaceIntrinsic(Set.prototype, 'add', throwReplacement, () =>
						replaceIntrinsic(Set.prototype, 'has', throwReplacement, () =>
							door.filterUncoveredFaults(faults),
						),
					),
				),
			),
		)
		expect(replaced).toEqual([faults[0], faults[2]])
	})

	it('answers as on an honest host while Array.prototype.toJSON is installed', () => {
		const contract = door.createContract(
			door.objectShape({
				u: door.unionShape(
					door.objectShape({ left: door.numberShape() }),
					door.objectShape({ right: door.numberShape() }),
				),
			}),
		)
		const value = { u: { right: '3' } }
		const honest = [door.admitValue(contract, value), door.repairValue(contract, value)]
		const outcomes: unknown[] = []
		Reflect.defineProperty(Array.prototype, 'toJSON', {
			value: () => 'k',
			configurable: true,
			writable: true,
		})
		try {
			outcomes[0] = [door.admitValue(contract, value), door.repairValue(contract, value)]
		} finally {
			Reflect.deleteProperty(Array.prototype, 'toJSON')
		}
		expect(outcomes[0]).toEqual(honest)
		expect(honest[0]).toEqual({
			success: false,
			error: { faults: [{ reason: 'variant', path: ['u'], variants: 2 }] },
		})
		expect(honest[1]).toEqual(honest[0])
	})
})

describe('shared fault text', () => {
	it('ignores inherited schema vocabulary at formatting boundaries', () => {
		const faults: readonly AuditFault[] = [
			{ reason: 'missing', path: ['amount'], expected: 'literal' },
			{ reason: 'extra', path: ['rogue'] },
			{ reason: 'variant', path: [], variants: 2 },
			{ reason: 'oneOf', path: [], matched: 2 },
		]
		const schemas: readonly JSONSchema[] = [
			{},
			{ properties: { amount: {} } },
			{ type: 'array', items: {} },
			{ type: 'object', properties: { amount: { enum: [1, 2] } } },
			{ anyOf: [{ type: 'number' }, { type: 'null' }] },
			{ oneOf: [{ type: 'string' }, { type: 'number' }] },
		]
		for (const key of [
			'type',
			'enum',
			'oneOf',
			'anyOf',
			'nullable',
			'minimum',
			'maximum',
			'minLength',
			'maxLength',
			'minItems',
			'maxItems',
			'required',
			'title',
			'deprecated',
			'examples',
			'description',
			'properties',
			'items',
			'additionalProperties',
			'const',
			'pattern',
			'format',
			'default',
			'$ref',
			'prefixItems',
			'patternProperties',
			'propertyNames',
			'readOnly',
			'writeOnly',
			'$schema',
			'$id',
			'$comment',
		]) {
			for (const value of [
				'UNDECLARED DESCRIPTION',
				42,
				false,
				{},
				[],
				['amount'],
				[{ type: 'null' }],
				{ amount: { type: 'number' } },
			]) {
				for (const schema of schemas) {
					const expected = describeFaults(faults, schema)
					const actual = pollutePrototypeData(key, value, () =>
						door.attempt(() => describeFaults(faults, schema)),
					)
					expect({ key, value, actual }).toEqual({
						key,
						value,
						actual: { success: true, value: expected },
					})
				}
			}
		}
	})

	it('encodes names, foreign text, limits and descriptions and ends with a send summary', () => {
		const key = 'name\nFORGED'
		const schema: door.JSONSchema = {
			type: 'object',
			properties: { [key]: { type: 'string', description: 'note\nFORGED' } },
			required: [key],
		}
		const fault: door.AuditFault = {
			reason: 'constraint',
			path: [key],
			expected: 'string',
			constraint: 'pattern',
			received: 'x\nFORGED',
			limit: 'y\nFORGED',
		}
		const text = door.describeFaults([fault], schema)
		expect(text).not.toContain('\nFORGED')
		expect(text).toContain('description "note\\nFORGED"')
		expect(text).toContain('limit "y\\nFORGED"')
		expect(text.split('\n').at(-1)).toMatch(/^send /u)
	})

	it('includes declared keys, literal candidates, and discriminator hints', () => {
		const shape = door.objectShape({ mode: door.literalShape(['fast', 'slow']) })
		const contract = door.createContract(shape)
		const text = door.describeFaults(contract.audit({ mode: 'wrong', typo: 1 }), contract.schema)
		expect(text).toContain('"fast"')
		expect(text).toContain('declared key: mode')
		const union = door.createContract(
			door.unionShape(
				door.objectShape({ tag: door.literalShape(['left']), left: door.numberShape() }),
				door.objectShape({ tag: door.literalShape(['right']), right: door.stringShape() }),
			),
		)
		const report = door.describeFaults(union.audit({ tag: 'wrong' }), union.schema)
		expect(report).toContain('discriminator "tag" expects "left", "right"')
		expect(report).toContain('one of:')
	})

	it.each([0, 1, 2, 40, 160, 512, 2048, 4096])('bounds UTF-16 text at %s', (limit) => {
		const faults: readonly door.AuditFault[] = Array.from({ length: door.FAULT_LIMIT }, () => ({
			reason: 'extra',
			path: ['😀'.repeat(100)],
		}))
		const text = door.describeFaults(faults, { type: 'object' }, { limit })
		expect(text.length).toBeLessThanOrEqual(Math.min(limit, 2048))
		expect(text.isWellFormed()).toBe(true)
		expect(limit < 160 || text.includes('more faults')).toBe(true)
		expect(limit < 160 || text.includes('report stops at 64')).toBe(true)
		expect(limit < 160 || text.endsWith('send object')).toBe(true)
	})

	it('renders without a schema and rejects invalid budgets', () => {
		expect(door.describeFaults([{ reason: 'missing', path: ['age'], expected: 'number' }])).toBe(
			'age: missing; expected number',
		)
		expect(door.truncateFaultText('a😀z', 3)).toBe('a…')
		for (const limit of [-1, 1.5, Infinity, Number.NaN])
			expect(() => door.describeFaults([], undefined, { limit })).toThrow(door.ContractError)
	})
})
import {
	createSubstituteValues,
	createMarker,
	throwReplacement,
	returnArgument,
	polluteArrayConstruction,
	ObservationCounter,
	clearValues,
	injectMarker,
	BlankBrandDeclaration,
	buildDeepNest,
	ClassSampleMemo,
	buildSharedDagShape,
	buildTypeFault,
	buildSparseArray,
	captureContractError,
	createNativeMaximumSparseArray,
	createRevokedArrayProxy,
	createRevokedProxy,
	createProxiedBrandDeclaration,
	createThrowingPrototype,
	createThrowingGetter,
	denyRecognition,
	DESCRIPTOR_POLLUTION_ROWS,
	faultsToConstraints,
	ForgedBrandDeclaration,
	NullBaseDeclaration,
	pollutePrototype,
	RECORD_BRAND_MEMBERS,
	readStrings,
	replaceIntrinsic,
	replaceStringIterator,
	replaceStringSlice,
	StrippedBrandDeclaration,
	ASTRAL,
	buildSurrogateText,
	StringDeclaration,
	READ_FAULTS_ROWS,
	throwSentinel,
} from '../../setup.js'
import { createForeignPrototype, createForeignRecord } from '../../setupServer.js'
import { describe, expect, expectTypeOf, it } from 'vitest'
import {
	admitMember,
	buildPositions,
	encodeParts,
	iterateIndices,
	refusalToError,
	refuseValue,
	settle,
	escapeControls,
	previewText,
	previewParts,
	readPresence,
	readIndexView,
	canonicalStringify,
	admitVisited,
	appendEntries,
	arrayShape,
	attempt,
	buildSampleMemo,
	collectEntries,
	collectMembers,
	comparePrimitives,
	errorToMessage,
	escapeRegExp,
	failure,
	isFailure,
	isSuccess,
	success,
	compileAuditor,
	compileReporter,
	COMPILE_NODE_LIMIT,
	contain,
	ContractCompiler,
	ContractError,
	buildArrayFaults,
	createContract,
	buildNumberFaults,
	buildStringFaults,
	drawRandom,
	INTRINSICS,
	limitEntries,
	matchesMember,
	matchesPattern,
	matchesVisited,
	omitVisited,
	ownPattern,
	pathOf,
	pinMembers,
	readMapEntries,
	readPattern,
	readPatternFlags,
	readPatternSource,
	readSampleMemo,
	readSetEntries,
	readShapeMap,
	interfaceShape,
	refuseExpansion,
	retainDepth,
	sortValues,
	validateShape,
	enumerableKeys,
	enumerableSymbolCount,
	GUARD_DEPTH_LIMIT,
	holds,
	isBoundedJSONValue,
	isJSONValue,
	isContractError,
	CONTRACT_CODES,
	isRecord,
	isNumber,
	isString,
	parseJSONValue,
	integerShape,
	JSONCloner,
	SchemaCloner,
	ShapeCloner,
	ShapeValidator,
	matchesJSONDepth,
	matchesJSONValue,
	matchesRecordBrand,
	matchesStringLength,
	computeSurrogatePairs,
	objectShape,
	nullableShape,
	optionalShape,
	INFER_DEPTH_LIMIT,
	preview,
	collectArrayEntries,
	readArrayEntries,
	readGuardShape,
	readOptions,
	readValue,
	resolveField,
	sanitizeBudget,
	sanitizeDepth,
	schemaToObject,
	schemaToParameters,
	seededRandom,
	selectClosestFaults,
	shapeToKind,
	stringShape,
	functionShape,
	undefinedShape,
	unionShape,
	valueToSchema,
	matchesExactKeys,
	matchesLosslessRepair,
	matchesUndefinedNode,
	numberShape,
	booleanShape,
	literalShape,
} from '@src/core'

describe('protected array construction', () => {
	it('keeps HEAD indexed failure and read order under an inherited empty iterator', () => {
		const reads: PropertyKey[] = []
		const sentinel = new Error('index failed')
		const source = new Proxy([1, 2], {
			get(target, key) {
				reads.push(key)
				if (key === '0') throw sentinel
				return Reflect.get(target, key)
			},
		})
		const actual = polluteArrayConstruction(() => readArrayEntries(source))
		// HEAD helpers.ts:1102 and :1120 read length and index zero before stopping on its throw.
		expect(actual).toEqual({ success: false, error: sentinel })
		expect(reads).toEqual(['length', '0'])
	})

	it('keeps HEAD projections through INTRINSICS.project without species reads', () => {
		const entries = new Set(['age', 'name'])
		const actual = polluteArrayConstruction(() => readSetEntries(entries))
		// HEAD helpers.ts:502 reads each collected pair by index and publishes its value.
		expect(actual).toEqual({ success: true, value: ['age', 'name'] })
	})

	it('keeps HEAD sparse copies through INTRINSICS.expand without species reads', () => {
		const entries = [1, 2, 3]
		Reflect.deleteProperty(entries, '1')
		const actual = polluteArrayConstruction(() => readArrayEntries(entries))
		// HEAD helpers.ts:1124 walks own keys, retaining the absent middle position.
		expect(actual.success).toBe(true)
		if (!actual.success) throw actual.error
		expect(actual.value.entries).toEqual(entries)
		expect(Object.hasOwn(actual.value.entries, 1)).toBe(false)
		expect(actual.value.dense).toBe(false)
	})

	it('forwards indexed reads and holes without retrieving a constructor or iterator', () => {
		const reads: PropertyKey[] = []
		const entries = [1, 2, 3]
		Reflect.deleteProperty(entries, '1')
		const source = new Proxy(entries, {
			get(target, key) {
				reads.push(key)
				return Reflect.get(target, key)
			},
		})
		const actual = polluteArrayConstruction(() =>
			INTRINSICS.reflect.apply(INTRINSICS.project, readIndexView(source), [
				(value: number) => value * 2,
			]),
		)
		expect(actual).toEqual([2, undefined, 6])
		expect(Object.hasOwn(actual, 1)).toBe(false)
		expect(reads).toEqual(['length', '0', '2'])
	})

	it('keeps HEAD helper publications under polluted array construction', () => {
		const actual = polluteArrayConstruction(() => ({
			path: pathOf(['age'], undefined, 'value'),
			limited: limitEntries(['a', 'b'], 1),
			ordered: sortValues(['b', 'a']),
			flags: readPattern(/x/gi).flags,
			guards: readGuardShape({ age: isString }, ['age'], 'recordOf').names,
			options: readOptions({ min: 1 }, ['min'], 'numberShape', 'number'),
			preview: preview('age'),
			canonical: canonicalStringify({ age: [1, 2] }),
		}))
		// HEAD helpers.ts:77, :144, :205, :641, :1188, :1289, :2239 and :1855.
		expect(actual).toEqual({
			path: ['age', 'value'],
			limited: ['a'],
			ordered: ['a', 'b'],
			flags: 'i',
			guards: ['age'],
			options: { min: 1 },
			preview: '"age"',
			canonical: '{"age":[1,2]}',
		})
	})

	it('keeps HEAD pathOf output without reading an inherited constructor', () => {
		const reads = new ObservationCounter()
		const descriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'constructor')
		if (descriptor === undefined) throw new Error('Array constructor descriptor is absent')
		const actual = attempt(() => {
			INTRINSICS.define(Array.prototype, 'constructor', {
				configurable: true,
				get() {
					reads.increment()
					throw new Error('inherited constructor')
				},
			})
			try {
				return pathOf(['age'])
			} finally {
				INTRINSICS.define(Array.prototype, 'constructor', descriptor)
			}
		})
		// HEAD helpers.ts:81-92 appends the indexed segment without species lookup.
		expect(actual).toEqual({ success: true, value: ['age'] })
		expect(reads.value).toBe(0)
	})
})

describe('ContractError', () => {
	it('constructs without context or an own cause property', () => {
		const error = new ContractError('Invalid bound', { code: 'bound' })

		expect(error).toBeInstanceOf(Error)
		expect(error).toBeInstanceOf(ContractError)
		expect(error.name).toBe('ContractError')
		expect(error.message).toBe('Invalid bound')
		expect(error.code).toBe('bound')
		expect(error.context).toBeUndefined()
		expect(Object.hasOwn(error, 'cause')).toBe(false)
	})

	it('preserves context and cause references', () => {
		const context: ContractErrorContext = {
			path: ['properties', 'age'],
			shape: 'number',
			limit: 120,
			received: '121',
		}
		const cause = new Error('origin')
		const error = new ContractError('Invalid range', {
			code: 'range',
			context,
			cause,
		})

		expect(error.context).toBe(context)
		expect(error.cause).toBe(cause)
	})

	it('distinguishes an omitted cause from an explicit undefined cause', () => {
		const omitted = new ContractError('No origin', { code: 'structure' })
		const explicit = new ContractError('Undefined origin', {
			code: 'structure',
			cause: undefined,
		})

		expect(Object.hasOwn(omitted, 'cause')).toBe(false)
		expect(Object.hasOwn(explicit, 'cause')).toBe(true)
		expect(explicit.cause).toBeUndefined()
	})

	it('preserves arbitrary object and symbol causes exactly', () => {
		const causes: readonly unknown[] = [Object.freeze({ source: 'object' }), Symbol('cause')]

		for (const cause of causes) {
			const error = new ContractError('Exact origin', { code: 'structure', cause })
			expect(Object.hasOwn(error, 'cause')).toBe(true)
			expect(error.cause).toBe(cause)
		}
	})

	it('treats an inherited cause and an inherited context as absent', () => {
		// The documented distinction is OWN property versus omission, and this is
		// the reason it has to be: an unqualified read of an absent option leaves
		// the container and lands on `Object.prototype`, which every caller can
		// write, so an inherited answer is the caller of the ENGINE choosing what
		// a refusal the engine authored carries.
		const cause = Object.freeze({ source: 'prototype' })
		const context: ContractErrorContext = Object.freeze({ path: ['prototype'] })
		const options: ContractErrorOptions = { code: 'structure' }
		Object.setPrototypeOf(options, { cause, context })

		const error = new ContractError('Inherited origin', options)

		expect(Object.hasOwn(error, 'cause')).toBe(false)
		expect(error.cause).toBeUndefined()
		expect(error.context).toBeUndefined()
	})

	it('preserves a non-enumerable own non-undefined cause exactly', () => {
		const cause = Object.freeze({ source: 'hidden' })
		const options: ContractErrorOptions = { code: 'structure' }
		Object.defineProperty(options, 'cause', { value: cause, enumerable: false })

		const error = new ContractError('Hidden origin', options)

		expect(Object.hasOwn(error, 'cause')).toBe(true)
		expect(error.cause).toBe(cause)
	})

	it('reads an accessor cause exactly once and preserves its value', () => {
		const cause = Object.freeze({ source: 'accessor' })
		const options: ContractErrorOptions = { code: 'structure' }
		const reads = new ObservationCounter()
		Object.defineProperty(options, 'cause', {
			get() {
				reads.increment()
				return cause
			},
		})

		const error = new ContractError('Accessor origin', options)

		expect(reads.value).toBe(1)
		expect(error.cause).toBe(cause)
	})

	it('establishes cause ownership before reading the cause at all', () => {
		const cause = Object.freeze({ source: 'proxy' })
		const observed: Array<{
			readonly owned: boolean
			readonly reads: number
			readonly adopted: boolean
		}> = []

		for (const owned of [true, false]) {
			const reads = new ObservationCounter()
			const options = new Proxy<ContractErrorOptions>(
				{ code: 'structure' },
				{
					get(target, property, receiver) {
						if (property === 'cause') {
							reads.increment()
							return cause
						}
						return Reflect.get(target, property, receiver)
					},
					getOwnPropertyDescriptor(target, property) {
						if (property === 'cause') {
							return owned
								? { value: cause, configurable: true, writable: true, enumerable: true }
								: undefined
						}
						return Reflect.getOwnPropertyDescriptor(target, property)
					},
				},
			)

			const error = new ContractError('Proxy origin', options)
			observed.push({
				owned,
				reads: reads.value,
				adopted: Object.hasOwn(error, 'cause') && error.cause === cause,
			})
		}

		// Ownership decides first, so an unowned answer is never read and never
		// adopted; an owned one is read exactly once.
		expect(observed).toEqual([
			{ owned: true, reads: 1, adopted: true },
			{ owned: false, reads: 0, adopted: false },
		])
	})

	it('accepts and preserves every ContractCode', () => {
		const codes: Readonly<Record<ContractCode, ContractCode>> = {
			bound: 'bound',
			range: 'range',
			empty: 'empty',
			placement: 'placement',
			structure: 'structure',
			literal: 'literal',
			cycle: 'cycle',
			pattern: 'pattern',
			generate: 'generate',
			random: 'random',
			clone: 'clone',
			depth: 'depth',
			expansion: 'expansion',
		}

		for (const code of Object.values(codes)) {
			expect(new ContractError(code, { code }).code).toBe(code)
		}
	})
})

describe('isContractError', () => {
	it('accepts a ContractError', () => {
		expect(isContractError(new ContractError('Invalid shape', { code: 'placement' }))).toBe(true)
	})

	it('rejects an ordinary Error and a plain lookalike', () => {
		expect(isContractError(new Error('Invalid shape'))).toBe(false)
		expect(
			isContractError({
				name: 'ContractError',
				message: 'Invalid shape',
				code: 'placement',
			}),
		).toBe(false)
	})

	it('rejects primitives', () => {
		expect(isContractError(null)).toBe(false)
		expect(isContractError(undefined)).toBe(false)
		expect(isContractError('ContractError')).toBe(false)
		expect(isContractError(1)).toBe(false)
		expect(isContractError(true)).toBe(false)
		expect(isContractError(Symbol('ContractError'))).toBe(false)
	})

	it('returns false without throwing for a revoked Proxy', () => {
		const hostile = createRevokedProxy()
		expect(() => isContractError(hostile)).not.toThrow()
		expect(isContractError(hostile)).toBe(false)
	})

	it('recognizes its own error while the caller poisons the recognition protocol hook', () => {
		// `Symbol.hasInstance` is a caller-writable member of the constructor, so a
		// narrowing spelled `instanceof` is a dispatch through caller-reachable
		// code. Both installations are exercised: a hook that THROWS is contained
		// by a boundary and a hook that merely ANSWERS FALSE is not — the second
		// is the one a `try`/`catch` cannot tell from an honest refusal.
		const error = new ContractError('Invalid shape', { code: 'placement' })
		const forgery = { name: 'ContractError', message: 'Invalid shape', code: 'placement' }
		const denied = pollutePrototype(
			ContractError,
			Symbol.hasInstance,
			() => denyRecognition,
			() => ({
				own: isContractError(error),
				forged: isContractError(forgery),
			}),
		)
		const thrown = pollutePrototype(
			ContractError,
			Symbol.hasInstance,
			() => throwSentinel(Object.freeze({ stage: 'hasInstance' })),
			() => ({ own: isContractError(error), forged: isContractError(forgery) }),
		)

		expect({ denied, thrown }).toEqual({
			denied: { own: true, forged: false },
			thrown: { own: true, forged: false },
		})
	})
})

describe('success / failure', () => {
	it('boxes a value and an error exactly', () => {
		const error = new Error('boom')

		expect(success(42)).toEqual({ success: true, value: 42 })
		expect(success('x')).toEqual({ success: true, value: 'x' })
		expect(failure(error)).toEqual({ success: false, error })
		expect(failure(error).error).toBe(error)
		expect(failure('plain reason')).toEqual({ success: false, error: 'plain reason' })
	})

	it('keeps an undefined value present and returns a fresh record per call', () => {
		const boxed = success(undefined)

		expect(boxed).toEqual({ success: true, value: undefined })
		expect(Object.hasOwn(boxed, 'value')).toBe(true)
		expect(success(1)).not.toBe(success(1))
		expect(failure(1)).not.toBe(failure(1))
	})
})

describe('isSuccess / isFailure', () => {
	it('answers each branch of a Result', () => {
		const results: ReadonlyArray<Result<number, string>> = [success(1), failure('nope')]

		expect(results.map((result) => isSuccess(result))).toEqual([true, false])
		expect(results.map((result) => isFailure(result))).toEqual([false, true])
	})

	it('narrows both branches of a Result the declaration leaves un-narrowed', () => {
		// Read from an array so the initializer cannot narrow the declared union.
		const results: ReadonlyArray<Result<number, string>> = [success(1), failure('nope')]
		const [okForSuccess, errForSuccess] = results
		const [okForFailure, errForFailure] = results
		if (
			okForSuccess === undefined ||
			errForSuccess === undefined ||
			okForFailure === undefined ||
			errForFailure === undefined
		) {
			throw new Error('expected two results')
		}

		if (!isSuccess(okForSuccess)) throw new Error('expected success')
		expectTypeOf(okForSuccess).toEqualTypeOf<Success<number>>()
		if (isSuccess(errForSuccess)) throw new Error('expected failure')
		expectTypeOf(errForSuccess).toEqualTypeOf<Failure<string>>()

		if (!isFailure(errForFailure)) throw new Error('expected failure')
		expectTypeOf(errForFailure).toEqualTypeOf<Failure<string>>()
		if (isFailure(okForFailure)) throw new Error('expected success')
		expectTypeOf(okForFailure).toEqualTypeOf<Success<number>>()

		expect([okForSuccess.value, okForFailure.value]).toEqual([1, 1])
		expect([errForSuccess.error, errForFailure.error]).toEqual(['nope', 'nope'])
	})

	it('reads the outcome attempt captures', () => {
		expect(isSuccess(attempt(() => 1))).toBe(true)
		expect(isFailure(attempt(throwReplacement))).toBe(true)
	})
})

describe('errorToMessage', () => {
	it('reads an Error message and stringifies anything else', () => {
		expect(errorToMessage(new Error('boom'))).toBe('boom')
		expect(errorToMessage('plain')).toBe('plain')
		expect(errorToMessage(42)).toBe('42')
		expect(errorToMessage(undefined)).toBe('undefined')
		expect(errorToMessage(Symbol('reason'))).toBe('Symbol(reason)')
	})

	it('falls back for an empty message', () => {
		expect(errorToMessage('')).toBe('unknown failure')
		expect(errorToMessage(new Error(''))).toBe('unknown failure')
	})

	it('falls back for a message it cannot read, without throwing', () => {
		const throwingMessage: unknown = Object.create(Error.prototype, {
			message: { get: throwReplacement },
		})
		const throwingConversion = { toString: throwReplacement }
		const numericMessage = Object.assign(new Error('boom'), { message: 42 })

		expect(errorToMessage(throwingMessage)).toBe('unknown failure')
		expect(errorToMessage(throwingConversion)).toBe('unknown failure')
		expect(errorToMessage(Object.create(null))).toBe('unknown failure')
		expect(errorToMessage(numericMessage)).toBe('unknown failure')
		// The control: a readable value still reports its own message rather than the fallback.
		expect(errorToMessage(new Error('readable'))).toBe('readable')
	})

	it('converts through the captured String while the global is replaced', () => {
		const answers = replaceIntrinsic(globalThis, 'String', throwReplacement, () => ({
			control: attempt(() => String(42)).success,
			numeric: errorToMessage(42),
		}))

		expect(answers).toEqual({ control: false, numeric: '42' })
	})
})

describe('attempt', () => {
	it('returns the exact value without mutation and invokes the callback once', () => {
		const calls = new ObservationCounter()
		const value = { state: 'ready' }
		const outcome = attempt(() => {
			calls.increment()
			return value
		})

		expect(outcome).toEqual({ success: true, value })
		expect(outcome.success && outcome.value).toBe(value)
		expect(value).toEqual({ state: 'ready' })
		expect(calls.value).toBe(1)
	})

	it('preserves Error and subclass identity', () => {
		for (const reason of [new Error('error'), new TypeError('subclass')]) {
			const outcome = attempt(() => {
				throw reason
			})

			expect(outcome.success).toBe(false)
			expect(!outcome.success && outcome.error).toBe(reason)
		}
	})

	it('preserves every primitive thrown value exactly', () => {
		const reasons: readonly unknown[] = [
			'plain string reason',
			Symbol('symbol reason'),
			42,
			Number.NaN,
			-0,
			0,
			42n,
			true,
			false,
			null,
			undefined,
		]

		for (const reason of reasons) {
			const outcome = attempt(() => {
				throw reason
			})

			expect(outcome.success).toBe(false)
			if (outcome.success) throw new Error('expected failure')
			expect(Object.hasOwn(outcome, 'error')).toBe(true)
			expect(Object.is(outcome.error, reason)).toBe(true)
		}
	})

	it('preserves null-prototype and frozen structured reasons by identity', () => {
		const prototypeLess: object = Object.create(null)
		const frozen = Object.freeze({ code: 'structured', details: Object.freeze(['exact']) })

		for (const reason of [prototypeLess, frozen]) {
			const outcome = attempt(() => {
				throw reason
			})

			expect(outcome.success).toBe(false)
			expect(!outcome.success && outcome.error).toBe(reason)
		}
	})

	it('never invokes coercion hooks on a thrown value', () => {
		const primitive = new ObservationCounter()
		const string = new ObservationCounter()
		const value = new ObservationCounter()
		const hostile = Object.freeze({
			[Symbol.toPrimitive]() {
				primitive.increment()
				throw new Error('primitive coercion')
			},
			toString() {
				string.increment()
				throw new Error('string coercion')
			},
			valueOf() {
				value.increment()
				throw new Error('value coercion')
			},
		})
		const outcome = attempt(() => {
			throw hostile
		})

		expect(outcome.success).toBe(false)
		expect(!outcome.success && outcome.error).toBe(hostile)
		expect({ primitive: primitive.value, string: string.value, value: value.value }).toEqual({
			primitive: 0,
			string: 0,
			value: 0,
		})
		expect(() => String(hostile)).toThrow('primitive coercion')
		expect(primitive.value).toBe(1)
	})

	it('preserves a revoked Proxy reason without a secondary throw', () => {
		const hostile = createRevokedProxy()
		const outcome = attempt(() => {
			throw hostile
		})

		expect(outcome.success).toBe(false)
		expect(!outcome.success && outcome.error).toBe(hostile)
	})

	it('invokes a throwing callback exactly once', () => {
		const calls = new ObservationCounter()
		const reason = Symbol('once')
		const outcome = attempt(() => {
			calls.increment()
			throw reason
		})

		expect(outcome.success).toBe(false)
		expect(!outcome.success && outcome.error).toBe(reason)
		expect(calls.value).toBe(1)
	})

	it('returns a rejecting Promise by identity without observing settlement', async () => {
		const reason = Symbol('rejection')
		const promise = Promise.reject(reason)
		const handled = promise.catch((error: unknown) => error)
		const outcome = attempt(() => promise)

		expect(outcome.success).toBe(true)
		expect(outcome.success && outcome.value).toBe(promise)
		expect(await handled).toBe(reason)
	})

	it('returns a hostile thenable by identity without reading or calling then', () => {
		const reads = new ObservationCounter()
		const calls = new ObservationCounter()
		const thenable = Object.defineProperty({}, 'then', {
			get() {
				reads.increment()
				return () => {
					calls.increment()
				}
			},
		})
		const outcome = attempt(() => thenable)

		expect(outcome.success).toBe(true)
		expect(outcome.success && outcome.value).toBe(thenable)
		expect({ reads: reads.value, calls: calls.value }).toEqual({ reads: 0, calls: 0 })
		expect(Reflect.get(thenable, 'then')).toBeTypeOf('function')
		expect(reads.value).toBe(1)
	})

	it('exposes unknown after failure-discriminant narrowing', () => {
		const outcome: Result<number> = attempt<number>(() => {
			throw Symbol('typed failure')
		})

		expect(outcome.success).toBe(false)
		if (outcome.success) throw new Error('expected failure')
		expectTypeOf(outcome.error).toEqualTypeOf<unknown>()
	})

	it('lets captureContractError reject a revoked Proxy without inspecting it', () => {
		const hostile = createRevokedProxy()
		expect(() =>
			captureContractError(() => {
				throw hostile
			}),
		).toThrow('captureContractError: the operation threw a non-ContractError')
	})
})

describe('readValue', () => {
	it('returns a successful read and gives every failed read one code and message shape', () => {
		expect(readValue(() => 42, 'example')).toBe(42)
		const error = captureContractError(() =>
			readValue(() => {
				throw new Error('hostile read')
			}, 'example'),
		)
		expect(error.code).toBe('structure')
		expect(error.message).toBe('example: value could not be read')
	})

	it('carries structured context and contains hostile diagnostic options', () => {
		const contextual = captureContractError(() =>
			readValue(
				() => {
					throw new Error('hostile read')
				},
				'compileParser',
				{ subject: 'array', context: { path: ['values'], shape: 'array' } },
			),
		)
		expect(contextual.context).toEqual({ path: ['values'], shape: 'array' })

		const revoked = createRevokedProxy()
		const hostile = captureContractError(() =>
			Reflect.apply(readValue, undefined, [
				() => {
					throw new Error('hostile read')
				},
				revoked,
				{ code: revoked },
			]),
		)
		expect(hostile.code).toBe('structure')
		expect(hostile.message).toBe('readValue: value could not be read')
	})

	it('preserves an exact non-Error thrown value as the refusal cause', () => {
		const reason = Object.freeze({ operation: 'read' })
		const error = captureContractError(() =>
			readValue(() => {
				throw reason
			}, 'example'),
		)

		expect(error.cause).toBe(reason)
	})

	it('projects its refusal context from OWN context fields only', () => {
		// Every field of an internal diagnostic literal that omits it is an
		// ordinary `Get`, so it walks to `Object.prototype` — which every caller
		// can write. All four consumed fields are exercised, because a rule
		// applied to the field a probe happened to choose is not a rule.
		const stolen = Object.freeze(['pwned'])
		const reason = Object.freeze({ stage: 'read' })
		const fields: ReadonlyArray<keyof ContractErrorContext> = ['path', 'shape', 'limit', 'received']
		const observed = fields.map((field) => {
			// The carried field is always one the probed field does not name, so
			// `context` is defined and the omission under test is genuine.
			const context: ContractErrorContext =
				field === 'shape' ? { path: ['kept'] } : { shape: 'kept' }
			const error = pollutePrototype(
				Object.prototype,
				field,
				() => stolen,
				() => captureContractError(() => readValue(throwSentinel(reason), 'example', { context })),
			)
			return [field, Object.keys(error.context ?? {})]
		})

		expect(observed).toEqual([
			['path', ['shape']],
			['shape', ['path']],
			['limit', ['shape']],
			['received', ['shape']],
		])
	})

	it('keeps a caller value out of a builder refusal it never received', () => {
		// The sharper half of the same defect at a public door: an inherited read
		// puts a caller-supplied object into an error the package authored, and
		// retains it BY IDENTITY.
		const stolen = Object.freeze(['pwned'])
		const error = pollutePrototype(
			Object.prototype,
			'path',
			() => stolen,
			() =>
				captureContractError(() =>
					Reflect.apply(stringShape, undefined, [createThrowingGetter('min')]),
				),
		)

		expect(Object.keys(error.context ?? {})).toEqual(['shape'])
		expect(Object.values(error.context ?? {})).not.toContain(stolen)
		expect(error.message).toBe('stringShape: options could not be read')
	})

	it('refuses the read when any own context field throws, advertised or not', () => {
		// The copy takes every OWN enumerable key, so a key `ContractErrorContext`
		// never advertises is read at the same moment as one it does. A reader
		// consulting the four consumed names BY NAME would let the unadvertised
		// getter through and go on to publish a refusal built from a context
		// nothing could finish reading.
		const reason = Object.freeze({ stage: 'context read' })
		const observed = ['path', 'detail'].map((key) => {
			const context: ContractErrorContext = {}
			Object.defineProperty(context, key, { enumerable: true, get: throwSentinel(reason) })
			const error = captureContractError(() => readValue(() => 42, 'example', { context }))
			return [key, error.message, error.code, error.cause === reason]
		})

		expect(observed).toEqual([
			['path', 'readValue: options could not be read', 'structure', true],
			['detail', 'readValue: options could not be read', 'structure', true],
		])
	})

	it('publishes carried context fields in one canonical order and retains no caller object', () => {
		const reason = Object.freeze({ stage: 'read' })
		const carried: ContractErrorContext = {
			received: '"sample"',
			limit: 8,
			shape: 'string',
			path: ['values', 'name'],
		}
		const error = captureContractError(() =>
			readValue(throwSentinel(reason), 'example', {
				subject: 'array',
				code: 'bound',
				context: carried,
			}),
		)

		expect(Object.keys(error.context ?? {})).toEqual(['path', 'shape', 'limit', 'received'])
		expect(error.context).toEqual({
			path: ['values', 'name'],
			shape: 'string',
			limit: 8,
			received: '"sample"',
		})
		expect(error.context).not.toBe(carried)
		expect(error.code).toBe('bound')
		expect(error.message).toBe('example: array could not be read')
		expect(error.cause).toBe(reason)

		const partial = captureContractError(() =>
			readValue(throwSentinel(reason), 'example', { context: { received: 'null', path: ['id'] } }),
		)

		expect(Object.keys(partial.context ?? {})).toEqual(['path', 'received'])
	})

	it('returns the callback value by identity when every context field is carried', () => {
		const value = Object.freeze({ id: 1 })
		const read = readValue(() => value, 'example', {
			subject: 'record',
			code: 'clone',
			context: { path: ['values'], shape: 'object', limit: 4, received: 'object' },
		})

		expect(read).toBe(value)
		expect(readValue(() => undefined, 'example')).toBeUndefined()
	})

	it('refuses through its own error when a subject accessor changes its answer between reads', () => {
		const reads = new ObservationCounter()
		const options = Object.freeze({
			get subject() {
				reads.increment()
				return reads.value === 1
					? 'thing'
					: Object.freeze({
							toString() {
								throw new Error('hostile toString')
							},
						})
			},
		})
		const error = captureContractError(() =>
			Reflect.apply(readValue, undefined, [
				() => {
					throw new Error('hostile read')
				},
				'door',
				options,
			]),
		)

		expect(error).toBeInstanceOf(ContractError)
		expect(error.message).toBe('door: thing could not be read')
		expect(reads.value).toBe(1)
	})
})

describe('readArrayEntries', () => {
	it('snapshots a native-maximum sparse array without indexed source work', () => {
		const fixture = createNativeMaximumSparseArray<number>()
		const outcome = readArrayEntries(fixture.value)

		expect(outcome.success).toBe(true)
		if (!outcome.success) throw outcome.error
		expect(outcome.value.dense).toBe(false)
		expect(outcome.value.entries.length).toBe(2 ** 32 - 1)
		expect(Reflect.ownKeys(outcome.value.entries)).toEqual(['length'])
		expect(Object.isFrozen(outcome.value.entries)).toBe(true)
		expect(Object.isFrozen(outcome.value)).toBe(true)
		expect(fixture.probes).toEqual([])
	})

	it('makes indexed membership probes visible to the maximum-sparse fixture', () => {
		const fixture = createNativeMaximumSparseArray<unknown>()

		expect(() => 0 in fixture.value).toThrow('Indexed source membership read: 0')
		expect(fixture.probes).toEqual(['membership:0'])
	})

	it('freezes one own-index snapshot and derives density', () => {
		const dense = readArrayEntries([1, 2])
		if (!dense.success) throw dense.error
		expectTypeOf(dense.value.entries).toEqualTypeOf<ReadonlyArray<number | undefined>>()
		expectTypeOf<ArrayRead['entries']>().toEqualTypeOf<readonly unknown[]>()
		expect(dense).toEqual({ success: true, value: { entries: [1, 2], dense: true, exact: true } })
		expect(Object.isFrozen(dense.value)).toBe(true)
		expect(Object.isFrozen(dense.value.entries)).toBe(true)

		const sparseSource: number[] = []
		sparseSource.length = 3
		sparseSource[1] = 2
		const sparse = readArrayEntries(sparseSource)
		if (!sparse.success) throw sparse.error
		expectTypeOf(sparse.value.entries).toEqualTypeOf<ReadonlyArray<number | undefined>>()
		expect(sparse).toEqual({
			success: true,
			value: { entries: [undefined, 2, undefined], dense: false, exact: true },
		})
		expect(sparse.value.entries[0]).toBeUndefined()
		expect(sparse.value.entries[2]).toBeUndefined()
		expect(Object.hasOwn(sparse.value.entries, 0)).toBe(false)
		expect(Object.hasOwn(sparse.value.entries, 1)).toBe(true)
		expect(Object.hasOwn(sparse.value.entries, 2)).toBe(false)
		expect(Reflect.ownKeys(sparse.value.entries)).toEqual(['1', 'length'])

		const unknownSparse = readArrayEntries(buildSparseArray())
		expect(unknownSparse.success && unknownSparse.value.dense).toBe(false)
	})

	it('reads a reordered key view identically to an ordinary copy', () => {
		// A caller-defined key view is the only source of a non-ascending arrival.
		// Its answer is pinned to the answer an ordinary copy of the same members
		// produces, and its membership reads to the documented ascending order —
		// which the snapshot alone cannot show, because entries are assigned by
		// index and retain no trace of the order their indices arrived in.
		const observed: string[] = []
		const source = [10, 20, 30]
		const reordered = new Proxy(source, {
			getOwnPropertyDescriptor(target, property) {
				if (typeof property === 'string') observed[observed.length] = property
				return Reflect.getOwnPropertyDescriptor(target, property)
			},
			ownKeys() {
				return ['2', '1', '0', 'length']
			},
		})
		const expected = readArrayEntries([...source])
		const outcome = readArrayEntries(reordered)

		expect(outcome.success).toBe(true)
		if (!outcome.success) throw outcome.error
		if (!expected.success) throw expected.error
		expect(observed).toEqual(['0', '1', '2'])
		expect(outcome.value.entries).toEqual([10, 20, 30])
		expect(outcome.value.entries).toEqual(expected.value.entries)
		expect(outcome.value.dense).toBe(expected.value.dense)
		expect(outcome.value.dense).toBe(true)
	})

	it('snapshots an array carrying an extra own string key like a plain array', () => {
		const annotated: number[] = [1, 2]
		Object.defineProperty(annotated, 'note', { value: 'metadata', enumerable: true })
		const outcome = readArrayEntries(annotated)
		const plain = readArrayEntries([1, 2])

		expect(Reflect.ownKeys(annotated)).toEqual(['0', '1', 'length', 'note'])
		expect(outcome.success).toBe(true)
		if (!outcome.success) throw outcome.error
		if (!plain.success) throw plain.error
		expect(outcome.value.entries).toEqual(plain.value.entries)
		expect(outcome.value.dense).toBe(plain.value.dense)
		expect(outcome.value.dense).toBe(true)
		expect(Reflect.ownKeys(outcome.value.entries)).toEqual(['0', '1', 'length'])
		expect(outcome.value.exact).toBe(false)
		expect(plain.value.exact).toBe(true)
	})

	it('snapshots an array carrying an own symbol key like a plain array', () => {
		const marked: number[] = [1, 2]
		Object.defineProperty(marked, Symbol('mark'), { value: 'metadata', enumerable: true })
		const outcome = readArrayEntries(marked)
		const plain = readArrayEntries([1, 2])

		expect(Reflect.ownKeys(marked).length).toBe(4)
		expect(outcome.success).toBe(true)
		if (!outcome.success) throw outcome.error
		if (!plain.success) throw plain.error
		expect(outcome.value.entries).toEqual(plain.value.entries)
		expect(outcome.value.dense).toBe(plain.value.dense)
		expect(outcome.value.dense).toBe(true)
		expect(Object.getOwnPropertySymbols(outcome.value.entries)).toEqual([])
		expect(outcome.value.exact).toBe(false)
	})

	it('refuses a canonical population that disowns its last index', () => {
		// The reported population is exactly the canonical indices then `length`,
		// so the direct copy answers it — and every index is still corroborated
		// against its own membership read rather than taken from the report. The
		// refusal is pinned to its exact message, so a refusal arriving from
		// another cause cannot stand in for this one.
		const disowning = new Proxy([1, 2], {
			getOwnPropertyDescriptor(target, property) {
				return property === '1' ? undefined : Reflect.getOwnPropertyDescriptor(target, property)
			},
		})

		expect(Reflect.ownKeys(disowning)).toEqual(['0', '1', 'length'])
		expect(Object.hasOwn(disowning, '1')).toBe(false)

		const outcome = readArrayEntries(disowning)
		expect(outcome.success).toBe(false)
		if (outcome.success) throw new Error('a disowned last index was accepted')
		const refusal = outcome.error
		if (!(refusal instanceof Error)) throw refusal
		expect(refusal.message).toBe('Array index views disagree')
	})

	it('refuses a canonical population that disowns its first index', () => {
		// The first index is pinned beside the last: a corroboration reaching only
		// one end of the population still refuses the other, and one end alone
		// would read as covered.
		const disowning = new Proxy([1, 2], {
			getOwnPropertyDescriptor(target, property) {
				return property === '0' ? undefined : Reflect.getOwnPropertyDescriptor(target, property)
			},
		})

		expect(Reflect.ownKeys(disowning)).toEqual(['0', '1', 'length'])
		expect(Object.hasOwn(disowning, '0')).toBe(false)

		const outcome = readArrayEntries(disowning)
		expect(outcome.success).toBe(false)
		if (outcome.success) throw new Error('a disowned first index was accepted')
		const refusal = outcome.error
		if (!(refusal instanceof Error)) throw refusal
		expect(refusal.message).toBe('Array index views disagree')
	})

	it('fails a non-native advertised length', () => {
		const hostile = new Proxy([], {
			get(target, property, receiver) {
				return property === 'length' ? -1 : Reflect.get(target, property, receiver)
			},
		})
		expect(readArrayEntries(hostile).success).toBe(false)
	})

	it('refuses equal-cardinality split membership', () => {
		const split = new Proxy([1, 2], {
			ownKeys() {
				return ['0', 'length']
			},
			getOwnPropertyDescriptor(target, property) {
				return property === '0' ? undefined : Reflect.getOwnPropertyDescriptor(target, property)
			},
		})

		expect(readArrayEntries(split).success).toBe(false)
	})

	it('refuses canonical indices outside the advertised length', () => {
		const shortened = new Proxy([1, 2], {
			get(target, property, receiver) {
				return property === 'length' ? 1 : Reflect.get(target, property, receiver)
			},
		})

		expect(readArrayEntries(shortened).success).toBe(false)
	})

	it('accepts an unreflected descriptor-only in-range index as a hole', () => {
		const descriptorOnly = new Proxy([1], {
			ownKeys() {
				return ['length']
			},
		})
		const outcome = readArrayEntries(descriptorOnly)

		expect(outcome.success).toBe(true)
		if (!outcome.success) throw outcome.error
		expect(outcome.value.dense).toBe(false)
		expect(outcome.value.entries.length).toBe(1)
		expect(outcome.value.entries[0]).toBeUndefined()
		expect(Object.hasOwn(outcome.value.entries, 0)).toBe(false)
	})

	it('never treats 4294967295 as an array index', () => {
		const value: number[] = []
		Object.defineProperty(value, '4294967295', { value: 'metadata', enumerable: true })
		const snapshot = readArrayEntries(value)

		expect(snapshot).toEqual({ success: true, value: { entries: [], dense: true, exact: false } })
	})

	it('preserves the exact reason from hostile reflection', () => {
		const reason = Object.freeze({ operation: 'keys' })
		const hostile = new Proxy([], {
			ownKeys() {
				throw reason
			},
		})
		const outcome = readArrayEntries(hostile)

		expect(outcome.success).toBe(false)
		expect(!outcome.success && outcome.error).toBe(reason)
	})

	it('preserves exact reasons from reflected membership and value reads', () => {
		const membershipReason = Object.freeze({ operation: 'membership' })
		const hostileMembership = new Proxy([], {
			get(target, property, receiver) {
				return property === 'length' ? 1 : Reflect.get(target, property, receiver)
			},
			getOwnPropertyDescriptor(target, property) {
				if (property === '0') throw membershipReason
				return Reflect.getOwnPropertyDescriptor(target, property)
			},
			ownKeys() {
				return ['0', 'length']
			},
		})
		const membership = readArrayEntries(hostileMembership)
		expect(membership.success).toBe(false)
		expect(!membership.success && membership.error).toBe(membershipReason)

		const valueReason = Object.freeze({ operation: 'value' })
		const hostileValue = new Proxy([1], {
			get(target, property, receiver) {
				if (property === '0') throw valueReason
				return Reflect.get(target, property, receiver)
			},
		})
		const value = readArrayEntries(hostileValue)
		expect(value.success).toBe(false)
		expect(!value.success && value.error).toBe(valueReason)
	})

	it('freezes the read the core walk returns', () => {
		const sparse = ['a', 'b', 'c']
		Reflect.deleteProperty(sparse, '1')
		for (const source of [['a'], sparse, Object.assign(['a'], { [Symbol('s')]: 1 })]) {
			const outcome = readArrayEntries(source)
			if (!outcome.success) throw outcome.error
			expect(outcome.value).toEqual(collectArrayEntries(source))
			expect(Object.isFrozen(outcome.value)).toBe(true)
			expect(Object.isFrozen(outcome.value.entries)).toBe(true)
		}
	})
})

describe('collectArrayEntries', () => {
	it('returns a fresh unfrozen read on every call', () => {
		const source = ['a', 'b']
		const first = collectArrayEntries(source)
		const second = collectArrayEntries(source)

		expect(first).toEqual({ entries: ['a', 'b'], dense: true, exact: true })
		expect(second).toEqual(first)
		expect(second).not.toBe(first)
		expect(second.entries).not.toBe(first.entries)
		expect(first.entries).not.toBe(source)
		expect(Object.isFrozen(first)).toBe(false)
		expect(Object.isFrozen(first.entries)).toBe(false)

		const sparse = ['a', 'b', 'c']
		Reflect.deleteProperty(sparse, '1')
		const holes = collectArrayEntries(sparse)
		expect(holes).toEqual({ entries: ['a', undefined, 'c'], dense: false, exact: true })
		expect(Object.hasOwn(holes.entries, 1)).toBe(false)
		expect(Object.isFrozen(holes.entries)).toBe(false)
	})

	it('reports exact only when every own key is a canonical index or length', () => {
		const sparse = ['a', 'b', 'c']
		Reflect.deleteProperty(sparse, '1')
		const decorated = ['a', 'b', 'c']
		Reflect.deleteProperty(decorated, '1')
		for (const source of [[], ['a'], sparse]) {
			expect(collectArrayEntries(source).exact).toBe(true)
		}
		for (const source of [
			Object.assign(['a'], { then: () => {} }),
			Object.defineProperty(['a'], 'note', { value: 'n' }),
			Object.assign(['a'], { [Symbol('s')]: 1 }),
			Object.defineProperty(['a'], Symbol('s'), { value: 1 }),
			Object.defineProperty(['a'], '01', { value: 'n', enumerable: true }),
			Object.defineProperty([], '4294967295', { value: 'n', enumerable: true }),
			Object.defineProperty(decorated, Symbol('s'), { value: 1 }),
		]) {
			expect(collectArrayEntries(source).exact).toBe(false)
		}
	})

	it('walks a population whose first or last index key is not canonical', () => {
		const first = new Proxy(['a', 'b'], { ownKeys: () => ['note', '1', 'length'] })
		const last = new Proxy(['a', 'b'], { ownKeys: () => ['0', 'note', 'length'] })
		const swapped = new Proxy(['a', 'b'], { ownKeys: () => ['1', '0', 'length'] })

		const leading = collectArrayEntries(first)
		expect(leading).toEqual({ entries: [undefined, 'b'], dense: false, exact: false })
		expect(Object.hasOwn(leading.entries, 0)).toBe(false)
		const trailing = collectArrayEntries(last)
		expect(trailing).toEqual({ entries: ['a', undefined], dense: false, exact: false })
		expect(Object.hasOwn(trailing.entries, 1)).toBe(false)
		expect(collectArrayEntries(swapped)).toEqual({ entries: ['a', 'b'], dense: true, exact: true })
		expect(collectArrayEntries([-0, Number.NaN])).toEqual({
			entries: [-0, Number.NaN],
			dense: true,
			exact: true,
		})
	})

	it('reads a population longer than INDEX_TEXTS and walks one whose last key is not canonical', () => {
		expect(door.INDEX_TEXTS).toEqual(Array.from({ length: 256 }, (_entry, index) => String(index)))
		expect(Object.isFrozen(door.INDEX_TEXTS)).toBe(true)

		const source = Array.from({ length: door.INDEX_TEXTS.length + 2 }, (_entry, index) => index)
		const last = String(source.length - 1)
		const strayed = new Proxy(source, {
			ownKeys: (target) => Reflect.ownKeys(target).map((key) => (key === last ? 'note' : key)),
		})

		expect(collectArrayEntries(source)).toEqual({ entries: source, dense: true, exact: true })
		const walked = collectArrayEntries(strayed)
		expect(walked.dense).toBe(false)
		expect(walked.exact).toBe(false)
		expect(Object.hasOwn(walked.entries, last)).toBe(false)
	})

	it.each(['0', '256'])(
		'copies a canonical population past an inherited accessor at index %s',
		(key) => {
			const reads = createRecorder<[key: string]>()
			const source = Array.from({ length: door.INDEX_TEXTS.length + 2 }, (_entry, index) => index)
			const read = pollutePrototype(
				Object.prototype,
				key,
				() => {
					reads.handler(key)
					return 'polluted'
				},
				() => collectArrayEntries(source),
			)

			expect(reads.calls).toEqual([])
			expect(read).toEqual({ entries: source, dense: true, exact: true })
			expect(Object.hasOwn(read.entries, key)).toBe(true)
		},
	)

	it('throws the exact reason an unreadable array raises', () => {
		const reason = Object.freeze({ operation: 'keys' })
		const hostile = new Proxy([], {
			ownKeys() {
				throw reason
			},
		})

		expect(attempt(() => collectArrayEntries(hostile))).toEqual({ success: false, error: reason })
		expect(readArrayEntries(hostile)).toEqual({ success: false, error: reason })
	})
})

describe('readGuardShape', () => {
	it('snapshots required, listed-optional, and all-optional modes', () => {
		const required = readGuardShape({ id: isString }, undefined, 'recordOf')
		expect(required.names).toEqual(['id'])
		expect(required.guards.id).toBe(isString)
		expect(matchesMember(required.optional, 'id')).toBe(false)
		expect(matchesMember(required.vocabulary, 'id')).toBe(true)

		const listed = readGuardShape({ id: isString, note: isString }, ['note'], 'objectOf')
		expect(listed.names).toEqual(['id', 'note'])
		expect(matchesMember(listed.optional, 'id')).toBe(false)
		expect(matchesMember(listed.optional, 'note')).toBe(true)

		const partial = readGuardShape({ id: isString, note: isString }, true, 'objectOf')
		expect(matchesMember(partial.optional, 'id')).toBe(true)
		expect(matchesMember(partial.optional, 'note')).toBe(true)
	})

	it('refuses unreadable shape and optional-key inputs under the supplied reader', () => {
		const shape = captureContractError(() =>
			Reflect.apply(readGuardShape, undefined, [createRevokedProxy(), undefined, 'objectOf']),
		)
		expect(shape.code).toBe('structure')
		expect(shape.message).toBe('objectOf: shape could not be read')

		const optional = captureContractError(() =>
			readGuardShape({ id: isString }, createRevokedArrayProxy<'id'>(), 'recordOf'),
		)
		expect(optional.code).toBe('structure')
		expect(optional.message).toBe('recordOf: optional could not be read')
	})
})

describe('settle', () => {
	it('answers a returned, awaited, thrown, rejected, and throwing-then outcome without rejecting', async () => {
		const reason = Object.freeze({ operation: 'settle' })
		const failed = { success: false, error: reason }
		expect(await settle(() => 7)).toEqual({ success: true, value: 7 })
		expect(await settle(() => Promise.resolve('late'))).toEqual({ success: true, value: 'late' })
		expect(
			await settle(async () => {
				throw reason
			}),
		).toEqual(failed)
		expect(await settle(throwSentinel(reason))).toEqual(failed)
		expect(await settle(() => Promise.reject(reason))).toEqual(failed)
		expect(await settle(() => ({ then: throwSentinel(reason) }))).toEqual(failed)
	})

	it('runs the callback one time and keeps the answer attempt gives a synchronous callback', async () => {
		const reads = new ObservationCounter()
		const reason = Object.freeze({ operation: 'settle' })
		const outcome = await settle(() => {
			reads.increment()
			return 3
		})
		expect(reads.value).toBe(1)
		expect(outcome).toEqual(attempt(() => 3))
		const attempted = attempt(async () => {
			throw reason
		})
		expect(attempted.success).toBe(true)
		await expect(isSuccess(attempted) ? attempted.value : undefined).rejects.toBe(reason)
	})
})

describe('refuseValue', () => {
	it.each(CONTRACT_CODES)(
		'refuses a value under the %s code with its path, limit, and preview',
		(code) => {
			const error = captureContractError(() =>
				refuseValue('abc', isNumber, 'openDoor', {
					path: ['options', 'size'],
					limit: 'a number',
					code,
				}),
			)
			expect(error.code).toBe(code)
			expect(error.message).toBe('openDoor: options.size must be a number')
			expect(error.context).toEqual({
				path: ['options', 'size'],
				limit: 'a number',
				received: '"abc"',
			})
		},
	)

	it('defaults the code to bound and renders a string path as one segment', () => {
		const error = captureContractError(() =>
			refuseValue(1, isString, 'openDoor', { path: 'name', limit: 'a string' }),
		)
		expect(error.code).toBe('bound')
		expect(error.message).toBe('openDoor: name must be a string')
	})

	it('refuses when the predicate throws and returns when it holds', () => {
		const error = captureContractError(() =>
			refuseValue(
				1,
				(_value): _value is number => {
					throw new Error('predicate failure')
				},
				'openDoor',
				{ path: [], limit: 'readable' },
			),
		)
		expect(error.code).toBe('bound')
		expect(error.context?.received).toBe('1')
		expect(() =>
			refuseValue(1, isNumber, 'openDoor', { path: [], limit: 'a number' }),
		).not.toThrow()
	})

	it('narrows the value at the call with no assertion', () => {
		const value: unknown = 5
		refuseValue(value, isNumber, 'openDoor', { path: ['n'], limit: 'a number' })
		expectTypeOf(value).toEqualTypeOf<number>()
		expect(value + 1).toBe(6)
	})
})

describe('refusalToError', () => {
	it('carries every fault, the first fault path, the structure code, and the refusal cause', () => {
		const cause = new Error('unreadable')
		const faults: readonly AuditFault[] = [
			{ reason: 'missing', path: ['age'], expected: 'number' },
			{ reason: 'extra', path: ['typo'] },
		]
		const error = refusalToError({ faults, cause }, 'openDoor')
		expect(error).toBeInstanceOf(door.ContractError)
		expect(error.code).toBe('structure')
		expect(error.message).toBe(`openDoor: ${describeFaults(faults)}`)
		expect(error.context).toEqual({ path: ['age'], faults })
		expect(error.context?.faults).toBe(faults)
		expect(error.cause).toBe(cause)
		expect(isContractError(error)).toBe(true)
	})

	it('puts the schema summary in the message and reports an empty refusal as unreadable', () => {
		const schema: JSONSchema = { type: 'object', properties: { age: { type: 'number' } } }
		const faults: readonly AuditFault[] = [{ reason: 'missing', path: 'age', expected: 'number' }]
		expect(refusalToError({ faults }, 'openDoor', schema).message).toBe(
			`openDoor: ${describeFaults(faults, schema)}`,
		)
		const empty = refusalToError({ faults: [] }, 'openDoor')
		expect(empty.message).toBe('openDoor: value could not be read')
		expect(empty.context).toEqual({ faults: [] })
		expect('cause' in empty).toBe(false)
	})
})

describe('readValue faults', () => {
	it('carries the faults of the context a failed read refuses with', () => {
		const faults: readonly AuditFault[] = [{ reason: 'missing', path: ['id'], expected: 'string' }]
		const error = captureContractError(() =>
			readValue(
				() => {
					throw new Error('unreadable')
				},
				'openDoor',
				{ context: { path: ['id'], faults } },
			),
		)
		expect(error.context).toEqual({ path: ['id'], faults })
		expect(isContractError(error)).toBe(true)
	})

	it.each(READ_FAULTS_ROWS)(
		'publishes a refusal its own guard admits for $name',
		({ faults, carried }) => {
			const outcome = attempt(() =>
				Reflect.apply(readValue, undefined, [
					throwSentinel(new Error('unreadable')),
					'openDoor',
					{ context: { path: ['id'], faults } },
				]),
			)
			if (outcome.success) throw new Error('expected readValue to refuse')
			const error = outcome.error
			expect(isContractError(error)).toBe(true)
			if (!(error instanceof ContractError)) throw new Error('expected a ContractError')
			expect(error.message).toBe('openDoor: value could not be read')
			expect(Object.hasOwn(error.context ?? {}, 'faults')).toBe(carried)
			expect(error.context?.faults).toBe(carried ? faults : undefined)
			expect(error.context?.path).toEqual(['id'])
		},
	)
})

describe('holds', () => {
	it('returns false when the callback throws', () => {
		expect(
			holds(() => {
				throw new Error('boom')
			}),
		).toBe(false)
	})

	it('returns true when the callback returns true', () => {
		expect(holds(() => true)).toBe(true)
	})

	it('returns false when the callback returns false', () => {
		expect(holds(() => false)).toBe(false)
	})

	it('returns false when the callback returns a truthy non-boolean at runtime', () => {
		const callback = new Proxy(() => true, { apply: String })
		expect(holds(callback)).toBe(false)
	})
})

describe('matchesRecordBrand', () => {
	it('accepts every plain-record population, including a genuine foreign realm', () => {
		// The whole acceptance population, enumerated rather than sampled, so a
		// later tightening of the brand has to prove it did not narrow this set.
		const population: ReadonlyArray<readonly [string, unknown]> = [
			['object literal', {}],
			['populated literal', { a: 1 }],
			['null prototype', Object.create(null)],
			['assigned null prototype', Object.assign(Object.create(null), { a: 1 })],
			['frozen literal', Object.freeze({ a: 1 })],
			['JSON.parse', JSON.parse('{"a":1}')],
			['Object.fromEntries', Object.fromEntries([['a', 1]])],
			['structuredClone', structuredClone({ a: 1 })],
			['explicit Object.prototype', Object.create(Object.prototype)],
			['proxy over a literal', new Proxy({ a: 1 }, {})],
			['foreign realm record', createForeignRecord()],
			['foreign realm prototype', Object.create(createForeignPrototype())],
		]

		expect(
			population.filter((entry) => !matchesRecordBrand(entry[1])).map((entry) => entry[0]),
		).toEqual([])
	})

	it('refuses class instances whether or not the class prototype is reparented to null', () => {
		expect(matchesRecordBrand(new StringDeclaration())).toBe(false)
		expect(matchesRecordBrand(new NullBaseDeclaration())).toBe(false)
	})

	it('refuses a prototype that carries none of the realm object-prototype members', () => {
		// A two-link brand test cannot tell this apart from a reparented class
		// prototype; the mandated-member rule can, and refuses both. It is worth
		// stating precisely, because the earlier ruling that the two constructs
		// are STRUCTURALLY IDENTICAL is false — a class prototype always owns
		// `constructor` and this intermediate owns nothing:
		expect(Reflect.ownKeys(Object.create(null))).toEqual([])
		expect(Reflect.ownKeys(NullBaseDeclaration.prototype)).toEqual(['constructor'])
		// Refusing both is therefore a policy choice, not a structural necessity:
		// no realm produces this chain for a plain object, no consumer of it has
		// been named, and a caller can erase the difference in one line by
		// deleting `constructor`.
		expect(matchesRecordBrand(Object.create(Object.create(null)))).toBe(false)
	})

	it('rejects none of a genuine realm prototype twelve own members, and refuses a valueless stamp', () => {
		// What the function-value requirement costs a legitimate realm, measured
		// rather than argued: a prototype carrying all twelve own members of this
		// realm's `Object.prototype`, each exactly as the realm defines it, is
		// accepted — zero of the twelve is a reason for refusal.
		const members = Object.getOwnPropertyNames(Object.prototype)
		const faithful = Object.create(null)
		for (const entry of members.flatMap((member) => {
			const descriptor = Object.getOwnPropertyDescriptor(Object.prototype, member)
			return descriptor === undefined ? [] : [{ member, descriptor }]
		})) {
			Object.defineProperty(faithful, entry.member, entry.descriptor)
		}

		expect(members).toHaveLength(12)
		expect(matchesRecordBrand(Object.create(faithful))).toBe(true)
		// The one own member that is NOT a function-valued data property is
		// `__proto__`, an accessor — and the rule does not consult it, which is why
		// the requirement costs the realm nothing.
		expect(typeof Object.getOwnPropertyDescriptor(Object.prototype, '__proto__')?.get).toBe(
			'function',
		)
		expect(RECORD_BRAND_MEMBERS).not.toContain('__proto__')
		// And the requirement is not inert: the cheapest forgery, which satisfies
		// membership with no values at all, is refused.
		expect(matchesRecordBrand(new BlankBrandDeclaration())).toBe(false)
	})

	it('accepts a function-valued forgery, which is the residual the rule cannot close', () => {
		// The residual, stated as what it IS rather than as "nothing observable
		// distinguishes a forgery". Something observable does: a valueless stamp.
		// What survives is the FUNCTION-VALUED forgery, and this realm hands the
		// forger the seven functions to stamp.
		const forged = new ForgedBrandDeclaration()
		const stripped = new StrippedBrandDeclaration()
		const proxied = createProxiedBrandDeclaration()

		expect([forged, stripped, proxied].map((value) => matchesRecordBrand(value))).toEqual([
			true,
			true,
			true,
		])
		expect(
			RECORD_BRAND_MEMBERS.map((member) => typeof Reflect.get(Object.prototype, member)),
		).toEqual(['function', 'function', 'function', 'function', 'function', 'function', 'function'])
		// Each forged prototype carries a genuine function for every mandated
		// member — this realm's own value where one was stamped, and the class's
		// own `constructor` where the prototype already had one, which is exactly
		// what a realm's `constructor` is. Nothing about the values is left to
		// compare against a real realm.
		expect(
			RECORD_BRAND_MEMBERS.map((member) => {
				const descriptor = Object.getOwnPropertyDescriptor(ForgedBrandDeclaration.prototype, member)
				if (descriptor === undefined || !Object.hasOwn(descriptor, 'value')) return 'absent'
				if (typeof descriptor.value !== 'function') return 'not a function'
				return descriptor.value === Reflect.get(Object.prototype, member) ? 'realm' : 'own'
			}),
		).toEqual(['own', 'realm', 'realm', 'realm', 'realm', 'realm', 'realm'])
		// The pass is not academic: each value is a class instance whose behavior
		// is still reachable on it.
		expect(
			[forged.escape(), stripped.escape(), Reflect.get(proxied, 'escape')].map(
				(member) => typeof member,
			),
		).toEqual(['string', 'string', 'function'])
		// And a further own-key SUBSET rule buys cost, not separation: it refuses
		// the forgery that left a method on its prototype and accepts the one that
		// moved the same method onto the instance, whose prototype owns exactly the
		// mandated set and nothing else.
		expect(Reflect.ownKeys(ForgedBrandDeclaration.prototype)).toContain('escape')
		expect(Reflect.ownKeys(StrippedBrandDeclaration.prototype).sort()).toEqual(
			[...RECORD_BRAND_MEMBERS].sort(),
		)
		expect(Object.hasOwn(stripped, 'escape')).toBe(true)
	})

	it('separates the forgery corpus from controls drawn outside its membership rule', () => {
		// The corpus's membership rule is "a prototype MADE to answer the seven
		// mandated names", by stamping or by trapping. Controls drawn from inside
		// it can only prove the brand discriminates among forgeries. These two are
		// outside it and decide opposite verdicts: a record from a genuine foreign
		// realm answers the same seven names because its realm put them there, and
		// must be ACCEPTED; a null-based chain answers none of them and was never
		// forged at all, and must be REFUSED.
		expect(matchesRecordBrand(Object.create(createForeignPrototype()))).toBe(true)
		expect(matchesRecordBrand(createForeignRecord())).toBe(true)
		expect(matchesRecordBrand(Object.create(Object.create(null)))).toBe(false)
	})

	it('refuses arrays, exotics, and non-objects', () => {
		expect(matchesRecordBrand([])).toBe(false)
		expect(matchesRecordBrand(new Date())).toBe(false)
		expect(matchesRecordBrand(new Map())).toBe(false)
		expect(matchesRecordBrand(null)).toBe(false)
		expect(matchesRecordBrand(undefined)).toBe(false)
		expect(matchesRecordBrand('record')).toBe(false)
	})

	it('raises the exact hostile prototype observation that isRecord contains as false', () => {
		const reason = Object.freeze({ stage: 'prototype' })
		const hostile = new Proxy(
			{},
			{
				getPrototypeOf() {
					throw reason
				},
			},
		)

		expect(attempt(() => matchesRecordBrand(hostile))).toEqual({ success: false, error: reason })
		expect(isRecord(hostile)).toBe(false)
	})
})

describe('enumerableKeys', () => {
	it('returns a frozen owned snapshot of only own enumerable string keys', () => {
		const symbol = Symbol('symbol')
		const value = Object.create({ inherited: true })
		Object.defineProperty(value, 'hidden', { value: true, enumerable: false })
		Object.defineProperty(value, symbol, { value: true, enumerable: true })
		value.visible = true
		const keys = enumerableKeys(value)

		expect(keys).toEqual(['visible'])
		expect(Object.isFrozen(keys)).toBe(true)
	})

	it('returns undefined for hostile property enumeration', () => {
		expect(enumerableKeys(createRevokedProxy())).toBeUndefined()
	})
})

describe('readOptions', () => {
	it('returns an owned snapshot after probing every consumed key', () => {
		const source = { min: 1, max: 4 }
		const snapshot = readOptions(source, ['min', 'max'], 'stringShape', 'string')
		source.min = 2

		expect(snapshot).toEqual({ min: 1, max: 4 })
	})

	it('reads a consumed enumerable accessor once and snapshots that same value', () => {
		const reads = new ObservationCounter()
		const source = Object.freeze({
			get min() {
				reads.increment()
				return reads.value
			},
		})
		const snapshot = readOptions(source, ['min'], 'stringShape', 'string')

		expect(reads.value).toBe(1)
		expect(snapshot).toEqual({ min: 1 })
	})

	it('carries a consumed non-enumerable property into the snapshot', () => {
		const source: { readonly min?: number } = {}
		Object.defineProperty(source, 'min', { value: 1, enumerable: false })
		const snapshot = readOptions(source, ['min'], 'stringShape', 'string')

		expect(Reflect.get(source, 'min')).toBe(1)
		expect(snapshot).toEqual({ min: 1 })
		expect(Object.keys(snapshot ?? {})).toEqual(['min'])
	})

	it('carries a consumed inherited property into the snapshot', () => {
		// The options container must still be a plain record, so the inherited
		// option lives on a genuine foreign realm's own `Object.prototype` rather
		// than on an intermediate object no realm ever produces.
		const prototype = createForeignPrototype()
		Object.defineProperty(prototype, 'min', { value: 1, configurable: true })
		const source: { readonly min?: number } = Object.create(prototype)
		const snapshot = readOptions(source, ['min'], 'stringShape', 'string')

		expect(Reflect.get(source, 'min')).toBe(1)
		expect(snapshot).toEqual({ min: 1 })
		expect(Object.hasOwn(snapshot ?? {}, 'min')).toBe(true)
	})

	it('omits consumed undefined values and unrelated properties', () => {
		const snapshot = readOptions({ min: undefined, unrelated: 4 }, ['min'], 'stringShape', 'string')

		expect(snapshot).toEqual({})
		expect(Object.hasOwn(snapshot ?? {}, 'min')).toBe(false)
		expect(Object.hasOwn(snapshot ?? {}, 'unrelated')).toBe(false)
	})

	it('rejects arrays and class instances as non-record options', () => {
		class Options {
			readonly min = 1
		}
		for (const source of [[1], new Options()]) {
			const error = captureContractError(() =>
				Reflect.apply(readOptions<{ readonly min?: number }>, undefined, [
					source,
					['min'],
					'stringShape',
					'string',
				]),
			)
			expect(error.code).toBe('structure')
			expect(error.message).toBe('stringShape: options must be a plain record')
		}
	})

	it('rejects a primitive before reflection with the precise plain-record message', () => {
		const error = captureContractError(() =>
			Reflect.apply(readOptions<{ readonly min?: number }>, undefined, [
				null,
				['min'],
				'stringShape',
				'string',
			]),
		)

		expect(error.code).toBe('structure')
		expect(error.message).toBe('stringShape: options must be a plain record')
		expect(error.cause).toBeUndefined()
	})

	it('rejects a key-hiding hostile host with the uniform unreadable-options message', () => {
		const source: { readonly min?: number; readonly max?: number } = new Proxy(
			{},
			{
				get(_target, key) {
					if (key === 'min') throw new Error('hostile min')
					return undefined
				},
			},
		)
		const error = captureContractError(() =>
			readOptions(source, ['min', 'max'], 'stringShape', 'string'),
		)

		expect(error.code).toBe('structure')
		expect(error.message).toBe('stringShape: options could not be read')
		expect(error.cause).toBeInstanceOf(Error)
	})
})

describe('sanitizeDepth', () => {
	it('caps a valid but oversized budget at the limit', () => {
		expect(sanitizeDepth(1e9)).toBe(INFER_DEPTH_LIMIT)
		expect(sanitizeDepth(INFER_DEPTH_LIMIT + 1)).toBe(INFER_DEPTH_LIMIT)
		expect(sanitizeDepth(Number.MAX_SAFE_INTEGER)).toBe(INFER_DEPTH_LIMIT)
	})

	it('passes a budget at or below the limit through unchanged', () => {
		// The control: without this the helper could return the constant for every
		// input and still satisfy the cap above, which would make `limits.depth` inert
		// rather than narrowing.
		for (const value of [0, 1, 4, INFER_DEPTH_LIMIT - 1, INFER_DEPTH_LIMIT]) {
			expect(sanitizeDepth(value)).toBe(value)
		}
	})

	it('falls back to the limit for a budget that is not a finite non-negative integer', () => {
		for (const value of [Number.NaN, Number.POSITIVE_INFINITY, -1, 2.5, undefined]) {
			expect(sanitizeDepth(value)).toBe(INFER_DEPTH_LIMIT)
		}
	})

	it('leaves sanitizeBudget free to pass an oversized budget through', () => {
		// The two are deliberately different: sanitizeBudget decides shape and must
		// never read a hostile fallback, so the ceiling lives here instead.
		expect(sanitizeBudget(1e9, INFER_DEPTH_LIMIT)).toBe(1e9)
	})
})

describe('sanitizeBudget', () => {
	it('refuses an invalid selected numeric fallback with exact bound diagnostics', () => {
		const invalid: ReadonlyArray<readonly [number, string]> = [
			[Number.NaN, 'NaN'],
			[Number.POSITIVE_INFINITY, 'Infinity'],
			[Number.NEGATIVE_INFINITY, '-Infinity'],
			[-1, '-1'],
			[1.5, '1.5'],
		]

		for (const [fallback, received] of invalid) {
			const error = captureContractError(() => sanitizeBudget(undefined, fallback))

			expect(error.message).toBe('sanitizeBudget: fallback must be a finite non-negative integer')
			expect(error.code).toBe('bound')
			expect(error.context).toEqual({ limit: 'finite non-negative integer', received })
			expect(error.cause).toBeUndefined()
		}
	})

	it('refuses wrong-runtime fallbacks through the same safe diagnostic', () => {
		const invalid: ReadonlyArray<readonly [unknown, string]> = Object.freeze([
			[undefined, 'undefined'],
			[null, 'null'],
			['3', '"3"'],
			[{}, 'object'],
			[[], 'array'],
			[() => 3, 'function'],
		])

		for (const [fallback, received] of invalid) {
			const error = captureContractError(() =>
				Reflect.apply(sanitizeBudget, undefined, [undefined, fallback]),
			)

			expect(error.message).toBe('sanitizeBudget: fallback must be a finite non-negative integer')
			expect(error.code).toBe('bound')
			expect(error.context).toEqual({ limit: 'finite non-negative integer', received })
			expect(error.cause).toBeUndefined()
		}
	})

	it('previews hostile selected fallbacks without coercion or traversal', () => {
		const coercions = new ObservationCounter()
		const hostile = Object.freeze({
			[Symbol.toPrimitive]() {
				coercions.increment()
				throw new Error('primitive coercion')
			},
		})
		const objectError = captureContractError(() =>
			Reflect.apply(sanitizeBudget, undefined, [undefined, hostile]),
		)
		const proxyError = captureContractError(() =>
			Reflect.apply(sanitizeBudget, undefined, [undefined, createRevokedProxy()]),
		)

		expect(objectError.context?.received).toBe('object')
		expect(proxyError.context?.received).toBe('instance')
		expect(coercions.value).toBe(0)
	})

	it('returns a valid candidate without inspecting an invalid fallback', () => {
		const hostile = createRevokedProxy()

		expect(Reflect.apply(sanitizeBudget, undefined, [4, hostile])).toBe(4)
		expect(sanitizeBudget(0, Number.NaN)).toBe(0)
		expect(Object.is(sanitizeBudget(-0, Number.POSITIVE_INFINITY), -0)).toBe(true)
	})

	it('returns the selected valid fallback unchanged', () => {
		for (const fallback of [0, -0, 32, 256, 2 ** 53]) {
			const sanitized = sanitizeBudget(undefined, fallback)

			expect(Object.is(sanitized, fallback)).toBe(true)
		}
		expect(Reflect.apply(sanitizeBudget, undefined, ['invalid', 32])).toBe(32)
	})
})

describe('drawRandom', () => {
	it('returns finite samples inside the random-source range', () => {
		expect(drawRandom(() => 0, 'number')).toBe(0)
		expect(drawRandom(() => 0.999, 'number')).toBe(0.999)
	})

	it('throws a random ContractError with drawRandom diagnostics for invalid or throwing sources', () => {
		const invalid = captureContractError(() => drawRandom(() => 1, 'union'))
		const throwing = captureContractError(() =>
			drawRandom(() => {
				throw new Error('source')
			}, 'union'),
		)

		expect(invalid.code).toBe('random')
		expect(invalid.message).toContain('drawRandom:')
		expect(throwing.code).toBe('random')
		expect(throwing.message).toContain('drawRandom:')
	})

	it('preserves an exact non-Error thrown value as the random failure cause', () => {
		const reason = Symbol('random source')
		const error = captureContractError(() =>
			drawRandom(() => {
				throw reason
			}, 'union'),
		)

		expect(error.cause).toBe(reason)
	})

	it('reports a hostile invalid sample without inspecting or coercing it', () => {
		const accesses: PropertyKey[] = []
		const sample = new Proxy(
			{},
			{
				get(target, property, receiver) {
					if (
						property === Symbol.toPrimitive ||
						property === 'valueOf' ||
						property === 'toString'
					) {
						accesses.push(property)
						throw new Error('sample coercion')
					}
					return Reflect.get(target, property, receiver)
				},
			},
		)
		const error = captureContractError(() =>
			Reflect.apply(drawRandom, undefined, [() => sample, 'number']),
		)

		expect(error.message).toBe('drawRandom: the random source must return a value in [0, 1)')
		expect(error.code).toBe('random')
		expect(error.context).toEqual({
			shape: 'number',
			limit: '[0, 1)',
			received: 'object',
		})
		expect(accesses).toEqual([])
	})

	it('reports a primitive symbol without calling its mutable prototype method', () => {
		const calls: string[] = []
		const error = replaceIntrinsic(
			Symbol.prototype,
			'toString',
			() => {
				calls.push('toString')
				throw new Error('symbol formatting')
			},
			() =>
				captureContractError(() =>
					Reflect.apply(drawRandom, undefined, [() => Symbol('sample'), 'number']),
				),
		)

		expect(error.message).toBe('drawRandom: the random source must return a value in [0, 1)')
		expect(error.code).toBe('random')
		expect(error.context).toEqual({
			shape: 'number',
			limit: '[0, 1)',
			received: 'Symbol(sample)',
		})
		expect(Object.hasOwn(error, 'cause')).toBe(false)
		expect(calls).toEqual([])
	})

	it('shares one well-formed astral-boundary symbol preview with the random diagnostic', () => {
		const sample = Symbol(`x${'x'.repeat(55)}${String.fromCodePoint(0x1f600)}`)
		const received = `Symbol(${'x'.repeat(56)}…`

		expect(preview(sample)).toBe(received)
		expect(preview(sample).isWellFormed()).toBe(true)
		const error = captureContractError(() =>
			Reflect.apply(drawRandom, undefined, [() => sample, 'number']),
		)

		expect(error.message).toBe('drawRandom: the random source must return a value in [0, 1)')
		expect(error.code).toBe('random')
		expect(error.context).toEqual({ shape: 'number', limit: '[0, 1)', received })
		expect(received).toHaveLength(64)
		expect(Object.hasOwn(error, 'cause')).toBe(false)
	})

	it('shares one complete escape-boundary preview with the random diagnostic', () => {
		const sample = Symbol(`${'x'.repeat(56)}\\tail`)
		const received = `Symbol(${'x'.repeat(56)}…`

		expect(preview(sample)).toBe(received)
		const error = captureContractError(() =>
			Reflect.apply(drawRandom, undefined, [() => sample, 'number']),
		)

		expect(error.message).toBe('drawRandom: the random source must return a value in [0, 1)')
		expect(error.code).toBe('random')
		expect(error.context).toEqual({ shape: 'number', limit: '[0, 1)', received })
		expect(Object.hasOwn(error, 'cause')).toBe(false)
	})

	it('never retrieves the mutable primitive-string iterator for diagnostics', () => {
		const calls: string[] = []
		const sample = Symbol('sample')
		const result = replaceStringIterator(
			() => {
				calls.push('iterator')
				throw Object.freeze({ source: 'string iterator' })
			},
			() => ({
				string: preview('safe'),
				symbol: preview(sample),
				error: captureContractError(() =>
					Reflect.apply(drawRandom, undefined, [() => sample, 'number']),
				),
			}),
		)

		expect(result.string).toBe('"safe"')
		expect(result.symbol).toBe('Symbol(sample)')
		expect(result.error.code).toBe('random')
		expect(result.error.context?.received).toBe('Symbol(sample)')
		expect(calls).toEqual([])
	})
})

describe('resolveField', () => {
	it('resolves a single key, including a dotted key treated as one segment', () => {
		expect(resolveField({ a: 1 }, 'a')).toBe(1)
		expect(resolveField({ 'a.b': 1 }, 'a.b')).toBe(1)
	})

	it('resolves a nested path left-to-right', () => {
		expect(resolveField({ user: { name: 'Ada' } }, ['user', 'name'])).toBe('Ada')
	})

	it('returns undefined for an off-path key', () => {
		expect(resolveField({ a: 1 }, ['a', 'b'])).toBeUndefined()
		expect(resolveField({}, 'missing')).toBeUndefined()
	})

	it('stops observing the indexed path at its first missing field', () => {
		const reads: PropertyKey[] = []
		const path = new Proxy(['missing', 'later'], {
			get(target, key, receiver) {
				reads.push(key)
				if (key === '1' || key === Symbol.iterator) throw new Error('past the missing field')
				return Reflect.get(target, key, receiver)
			},
		})

		expect(resolveField({}, path)).toBeUndefined()
		expect(reads).toEqual(['length', '0'])
	})

	it('rereads the path length before each step and reads nothing after a missing field', () => {
		const shrinking: string[] = []
		const shrunk = new Proxy(['a', 'b', 'c', 'd'], {
			get(target, key, receiver) {
				const value: unknown = Reflect.get(target, key, receiver)
				shrinking.push(`${String(key)}=${String(value)}`)
				if (key === '0') target.length = 3
				return value
			},
		})
		const growing: string[] = []
		const grown = new Proxy(['a'], {
			get(target, key, receiver) {
				const value: unknown = Reflect.get(target, key, receiver)
				growing.push(`${String(key)}=${String(value)}`)
				if (key === '0' && target.length === 1) target.push('b')
				return value
			},
		})

		expect(resolveField({ a: { b: {} } }, shrunk)).toBeUndefined()
		expect(shrinking).toEqual(['length=4', '0=a', 'length=3', '1=b', 'length=3', '2=c'])
		expect(resolveField({ a: { b: 5 } }, grown)).toBe(5)
		expect(growing).toEqual(['length=1', '0=a', 'length=2', '1=b', 'length=2'])
	})

	it('resolves a long cyclic path without recursive stack growth', () => {
		const record: Record<string, unknown> = { value: 42 }
		record.self = record
		const path = [...Array.from({ length: 20_000 }, () => 'self'), 'value']

		expect(resolveField(record, path)).toBe(42)
	})

	it('returns undefined when an intermediate segment is not an object', () => {
		expect(resolveField({ a: 1 }, ['a', 'b'])).toBeUndefined()
		expect(resolveField({ a: null }, ['a', 'b'])).toBeUndefined()
		expect(resolveField({ a: 'x' }, ['a', 'b'])).toBeUndefined()
	})

	it('requires a record root and reads only own properties at every segment', () => {
		const inherited = Object.create({ role: 'admin' })
		const nested = { defaults: Object.create({ role: 'admin' }) }

		expect(isRecord(inherited)).toBe(false)
		expect(resolveField(inherited, 'role')).toBeUndefined()
		expect(resolveField(nested, ['defaults', 'role'])).toBeUndefined()
	})

	it('returns undefined against a hostile getter without throwing', () => {
		const hostile = createThrowingGetter()
		expect(() => resolveField(hostile, 'value')).not.toThrow()
		expect(resolveField(hostile, 'value')).toBeUndefined()
	})

	it('reads a one-key path as an own member of a record root alone', () => {
		const bare: Record<string, unknown> = Object.create(null)
		bare.id = 'a'
		const listed = Object.create(Array.prototype)
		listed['0'] = 'a'
		const reason = new Error('prototype read')

		expect(resolveField(bare, 'id')).toBe('a')
		expect(resolveField({}, 'constructor')).toBeUndefined()
		expect(resolveField(listed, '0')).toBeUndefined()
		expect(() => resolveField(Object.create(createThrowingPrototype(reason)), 'b')).not.toThrow()
		expect(resolveField(Object.create(createThrowingPrototype(reason)), 'b')).toBeUndefined()
	})

	it('returns undefined against a hostile getter mid-path without throwing', () => {
		const hostile = { user: createThrowingGetter() }
		expect(() => resolveField(hostile, ['user', 'value'])).not.toThrow()
		expect(resolveField(hostile, ['user', 'value'])).toBeUndefined()
	})
})

describe('matchesJSONValue', () => {
	it('refuses invalid capture budgets before reading the value', () => {
		for (const left of [Number.NaN, Infinity, -1, 1.5]) {
			const reads = new ObservationCounter()
			const value = new Proxy(
				{ a: 1 },
				{
					ownKeys: (target) => {
						reads.increment()
						return Reflect.ownKeys(target)
					},
				},
			)
			const error = captureContractError(() => matchesJSONValue(value, new WeakSet(), { left }))
			expect(error.code).toBe('structure')
			expect(reads.value).toBe(0)
		}
	})
	it('retains the clone cause when a capture budget is exhausted', () => {
		const error = captureContractError(() =>
			matchesJSONValue({ a: 1, b: 2 }, new WeakSet(), { left: 1 }),
		)
		expect(error.code).toBe('structure')
		expect(error.cause).toMatchObject({ code: 'clone', context: { limit: 262144 } })
	})
	it('refuses a failed direct traversal through the shared coded boundary', () => {
		const hostile = createThrowingGetter()
		const error = captureContractError(() => matchesJSONValue(hostile, new WeakSet()))

		expect(error.code).toBe('structure')
		expect(error.message).toBe('matchesJSONValue: value could not be read')
	})

	it('refuses a non-native advertised array length', () => {
		const hostile = new Proxy([1, 2, 3], {
			get(target, property, receiver) {
				return property === 'length' ? -1 : Reflect.get(target, property, receiver)
			},
		})
		const error = captureContractError(() => matchesJSONValue(hostile, new WeakSet()))
		expect(error.code).toBe('structure')
		expect(error.message).toBe('matchesJSONValue: value could not be read')
	})

	it('accepts JSON leaves and nested structures', () => {
		expect(matchesJSONValue(null, new WeakSet())).toBe(true)
		expect(matchesJSONValue('value', new WeakSet())).toBe(true)
		expect(matchesJSONValue(false, new WeakSet())).toBe(true)
		expect(matchesJSONValue(0, new WeakSet())).toBe(true)
		expect(
			matchesJSONValue(
				{
					array: [1, 'two', null, { nested: true }],
					record: { empty: {} },
				},
				new WeakSet(),
			),
		).toBe(true)
	})

	it('rejects non-finite numbers and non-JSON leaves', () => {
		expect(matchesJSONValue(Number.NaN, new WeakSet())).toBe(false)
		expect(matchesJSONValue(Number.POSITIVE_INFINITY, new WeakSet())).toBe(false)
		expect(matchesJSONValue(Number.NEGATIVE_INFINITY, new WeakSet())).toBe(false)
		expect(matchesJSONValue(() => 1, new WeakSet())).toBe(false)
		expect(matchesJSONValue(Symbol('value'), new WeakSet())).toBe(false)
		expect(matchesJSONValue(undefined, new WeakSet())).toBe(false)
	})

	it('rejects direct and nested cycles', () => {
		const direct: unknown[] = []
		direct.push(direct)
		expect(matchesJSONValue(direct, new WeakSet())).toBe(false)

		const nested: { child?: unknown } = {}
		nested.child = { parent: nested }
		expect(matchesJSONValue(nested, new WeakSet())).toBe(false)
	})

	it('rejects sparse arrays', () => {
		expect(matchesJSONValue(buildSparseArray(), new WeakSet())).toBe(false)
	})
})

describe('matchesJSONDepth', () => {
	it('counts only array and plain-record containers at the fixed boundary', () => {
		const emptyAtLimit = Array.from({ length: GUARD_DEPTH_LIMIT - 1 }).reduce<unknown>(
			(value) => ({ value }),
			{},
		)
		const emptyPastLimit = { value: emptyAtLimit }

		expect(matchesJSONDepth(null)).toBe(true)
		expect(matchesJSONDepth('leaf')).toBe(true)
		expect(matchesJSONDepth(() => 'leaf')).toBe(true)
		expect(matchesJSONDepth([])).toBe(true)
		expect(matchesJSONDepth({})).toBe(true)
		expect(matchesJSONDepth(emptyAtLimit)).toBe(true)
		expect(matchesJSONDepth(emptyPastLimit)).toBe(false)
		expect(matchesJSONDepth(buildDeepNest(GUARD_DEPTH_LIMIT))).toBe(true)
		expect(matchesJSONDepth(buildDeepNest(GUARD_DEPTH_LIMIT + 1))).toBe(false)
	})

	it('revisits shared aliases on shallow and deep paths in both visitation orders', () => {
		const shared = Object.freeze({})
		const allowed = Array.from({ length: GUARD_DEPTH_LIMIT - 2 }).reduce<unknown>(
			(value) => ({ value }),
			shared,
		)
		const refused = {
			value: Array.from({ length: GUARD_DEPTH_LIMIT - 2 }).reduce<unknown>(
				(value) => ({ value }),
				shared,
			),
		}

		expect(matchesJSONDepth({ shallow: shared, deep: allowed })).toBe(true)
		expect(matchesJSONDepth({ deep: allowed, shallow: shared })).toBe(true)
		expect(matchesJSONDepth({ shallow: shared, deep: refused })).toBe(false)
		expect(matchesJSONDepth({ deep: refused, shallow: shared })).toBe(false)
	})

	it('never counts an active back-edge as another level', () => {
		const shallow: unknown[] = []
		shallow.push(shallow)
		expect(matchesJSONDepth(shallow)).toBe(true)

		const boundary: unknown[] = []
		const cursor = Array.from({ length: GUARD_DEPTH_LIMIT - 1 }).reduce<unknown[]>((parent) => {
			const child: unknown[] = []
			parent.push(child)
			return child
		}, boundary)
		cursor.push(boundary)

		expect(matchesJSONDepth(boundary)).toBe(true)
		expect(matchesJSONDepth(buildDeepNest(GUARD_DEPTH_LIMIT + 1))).toBe(false)
	})

	it('walks sparse arrays by reflected population without caller iteration', () => {
		const sparse = buildSparseArray()
		Object.defineProperty(sparse, Symbol.iterator, {
			get() {
				throw new Error('caller iterator')
			},
		})
		expect(matchesJSONDepth(sparse)).toBe(true)

		const maximum = createNativeMaximumSparseArray<unknown>()
		expect(matchesJSONDepth(maximum.value)).toBe(true)
		expect(maximum.probes).toEqual([])
	})

	it('refuses contradictory, impossible, and hostile array reads', () => {
		const contradictory = new Proxy([1], {
			ownKeys() {
				return ['0', 'length']
			},
			getOwnPropertyDescriptor(target, property) {
				return property === '0' ? undefined : Reflect.getOwnPropertyDescriptor(target, property)
			},
		})
		const impossible = new Proxy([], {
			get(target, property, receiver) {
				return property === 'length' ? -1 : Reflect.get(target, property, receiver)
			},
		})
		const hostile = new Proxy([], {
			ownKeys() {
				throw new Error('array keys')
			},
		})
		const hostileValue = new Proxy([1], {
			get(target, property, receiver) {
				if (property === '0') throw new Error('array value')
				return Reflect.get(target, property, receiver)
			},
		})

		for (const value of [
			contradictory,
			impossible,
			hostile,
			hostileValue,
			createRevokedArrayProxy(),
		]) {
			expect(() => matchesJSONDepth(value)).not.toThrow()
			expect(matchesJSONDepth(value)).toBe(false)
		}
	})

	it('reads plain-record keys once and contains hostile reflection', () => {
		const readableReads = new ObservationCounter()
		const readable = Object.defineProperty({}, 'value', {
			get() {
				readableReads.increment()
				return { nested: [] }
			},
			enumerable: true,
		})
		expect(matchesJSONDepth(readable)).toBe(true)
		expect(readableReads.value).toBe(1)

		const membershipReads = new ObservationCounter()
		const hostileMembership = new Proxy(
			{ value: 1 },
			{
				getOwnPropertyDescriptor(target, property) {
					membershipReads.increment()
					if (membershipReads.value > 1) throw new Error('record membership')
					return Reflect.getOwnPropertyDescriptor(target, property)
				},
			},
		)
		const hostileValue = new Proxy(
			{ value: 1 },
			{
				get(target, property, receiver) {
					if (property === 'value') throw new Error('record value')
					return Reflect.get(target, property, receiver)
				},
			},
		)

		for (const value of [
			createThrowingGetter(),
			new Proxy(
				{},
				{
					ownKeys() {
						throw new Error('record keys')
					},
				},
			),
			hostileMembership,
			hostileValue,
			createThrowingPrototype(new Error('record prototype')),
			createRevokedProxy(),
		]) {
			expect(() => matchesJSONDepth(value)).not.toThrow()
			expect(matchesJSONDepth(value)).toBe(false)
		}
	})

	it('treats readable exotics as leaves and ignores fields outside the serialized view', () => {
		expect(matchesJSONDepth(new Date())).toBe(true)
		expect(matchesJSONDepth(new Map([['deep', buildDeepNest(GUARD_DEPTH_LIMIT + 1)]]))).toBe(true)

		const prototype = Object.defineProperty({}, 'inherited', {
			get() {
				throw new Error('inherited field')
			},
		})
		const inherited = new Proxy(Object.create(prototype), {
			getPrototypeOf() {
				return Object.prototype
			},
		})
		const record = {}
		Object.defineProperty(record, 'hidden', {
			get() {
				throw new Error('hidden field')
			},
		})
		Object.defineProperty(record, Symbol('symbol'), {
			get() {
				throw new Error('symbol field')
			},
			enumerable: true,
		})
		const array: unknown[] = []
		Object.defineProperty(array, 'decoration', {
			get() {
				throw new Error('array decoration')
			},
			enumerable: true,
		})
		const named: Record<string, unknown> = Object.create(null)
		Object.defineProperty(named, '__proto__', { value: {}, enumerable: true })
		Object.defineProperty(named, 'constructor', { value: [], enumerable: true })

		expect(matchesJSONDepth(inherited)).toBe(true)
		expect(matchesJSONDepth(record)).toBe(true)
		expect(matchesJSONDepth(array)).toBe(true)
		expect(matchesJSONDepth(named)).toBe(true)
	})
})

describe('seededRandom', () => {
	it('rejects runtime non-numbers without inspecting or coercing them', () => {
		const accesses: PropertyKey[] = []
		const hostile = new Proxy(
			{},
			{
				get(target, property, receiver) {
					if (
						property === Symbol.toPrimitive ||
						property === 'valueOf' ||
						property === 'toString'
					) {
						accesses.push(property)
						throw new Error('seed coercion')
					}
					return Reflect.get(target, property, receiver)
				},
			},
		)
		const revoked = Proxy.revocable({}, {})
		revoked.revoke()
		const values: readonly unknown[] = Object.freeze([
			undefined,
			null,
			false,
			'42',
			42n,
			Symbol('seed'),
			{},
			[],
			Object(42),
			() => 42,
			hostile,
			revoked.proxy,
		])

		for (const value of values) {
			const error = captureContractError(() => Reflect.apply(seededRandom, undefined, [value]))

			expect(error.message).toBe('seededRandom: seed must be a number')
			expect(error.code).toBe('random')
			expect(error.context).toEqual({
				limit: 'number',
				received: preview(value),
			})
		}
		expect(accesses).toEqual([])
	})

	it('pins the seed 42 sequence and preserves numeric ToUint32 normalization', () => {
		const random = seededRandom(42)
		expect([random(), random(), random()]).toEqual([
			0.6011037519201636, 0.44829055899754167, 0.8524657934904099,
		])

		for (const pair of [
			{ left: -1, right: 4_294_967_295 },
			{ left: 1.5, right: 1 },
			{ left: Number.NaN, right: 0 },
			{ left: Number.POSITIVE_INFINITY, right: 0 },
			{ left: Number.NEGATIVE_INFINITY, right: 0 },
			{ left: -0, right: 0 },
		]) {
			const left = seededRandom(pair.left)
			const right = seededRandom(pair.right)
			expect([left(), left(), left()]).toEqual([right(), right(), right()])
		}
	})

	it('reports a primitive symbol seed without calling its mutable prototype method', () => {
		const calls: string[] = []
		const error = replaceIntrinsic(
			Symbol.prototype,
			'toString',
			() => {
				calls.push('toString')
				throw new Error('symbol formatting')
			},
			() => captureContractError(() => Reflect.apply(seededRandom, undefined, [Symbol('seed')])),
		)

		expect(error.message).toBe('seededRandom: seed must be a number')
		expect(error.code).toBe('random')
		expect(error.context).toEqual({ limit: 'number', received: 'Symbol(seed)' })
		expect(Object.hasOwn(error, 'cause')).toBe(false)
		expect(calls).toEqual([])
	})

	it('is deterministic — the same seed yields the same sequence', () => {
		const a = seededRandom(42)
		const b = seededRandom(42)
		const first = [a(), a(), a()]
		const second = [b(), b(), b()]
		expect(first).toEqual(second)
	})

	it('produces different sequences for different seeds', () => {
		expect(seededRandom(1)()).not.toBe(seededRandom(2)())
	})

	it('returns values within the [0, 1) range', () => {
		const random = seededRandom(7)
		Array.from({ length: 100 }).forEach(() => {
			const value = random()
			expect(value).toBeGreaterThanOrEqual(0)
			expect(value).toBeLessThan(1)
		})
	})
})

describe('enumerableSymbolCount', () => {
	it('counts only enumerable own symbols', () => {
		const visible = Symbol('visible')
		const hidden = Symbol('hidden')
		const value = { [visible]: 1 }
		Object.defineProperty(value, hidden, { value: 2, enumerable: false })

		expect(enumerableSymbolCount(value)).toBe(1)
		expect(enumerableSymbolCount({})).toBe(0)
		expect(enumerableSymbolCount({ stringKey: 1 })).toBe(0)
	})
})

describe('schemaToParameters', () => {
	it('passes a record schema through by reference (a compiled contract schema is always a record)', () => {
		// The production case: a compiled contract's `schema` is a plain object, so the guard passes
		// and the same reference comes back as the open tool-parameters record.
		const schema = createContract(objectShape({ name: stringShape() })).schema
		expect(schemaToParameters(schema)).toBe(schema)

		const literal: JSONSchema = { type: 'object', properties: { id: { type: 'string' } } }
		expect(schemaToParameters(literal)).toBe(literal)
	})

	it('returns undefined for a non-record schema (the defensive optionality fallback)', () => {
		// A class INSTANCE structurally satisfies the all-optional `JSONSchema` interface yet is NOT a
		// plain record (its prototype is the class, not `Object.prototype`), so the `isRecord` boundary
		// guard rejects it and the helper yields its `undefined` fallback — the narrowing
		// `.claude/rules/patterns.md` § Validation and contracts requires, in action.
		class FakeSchema {
			readonly type: JSONSchemaType = 'object'
		}
		const notRecord: JSONSchema = new FakeSchema()
		expect(schemaToParameters(notRecord)).toBeUndefined()
	})

	it('refuses an unreadable record schema with the shared coded read error', () => {
		const error = captureContractError(() => schemaToParameters(createThrowingGetter()))
		expect(error.code).toBe('structure')
		expect(error.message).toBe('schemaToParameters: value could not be read')
	})
})

describe('schemaToObject', () => {
	it('passes an object-rooted schema through unchanged', () => {
		const schema: JSONSchema = {
			type: 'object',
			properties: { name: { type: 'string' } },
			required: ['name'],
			additionalProperties: false,
		}
		expect(schemaToObject(schema)).toBe(schema)
	})

	it('refuses an unreadable schema root with the shared coded read error', () => {
		const hostile = new Proxy<JSONSchema>(
			{ type: 'string' },
			{
				get() {
					throw new Error('hostile read')
				},
			},
		)
		const error = captureContractError(() => schemaToObject(hostile))
		expect(error.code).toBe('structure')
		expect(error.message).toBe('schemaToObject: schema could not be read')
	})

	it('refuses failed root enumeration before carrying the schema', () => {
		const hostile = new Proxy({ type: 'string' } satisfies JSONSchema, {
			ownKeys() {
				throw new Error('hostile keys')
			},
		})
		const error = captureContractError(() => schemaToObject(hostile))

		expect(error.code).toBe('structure')
		expect(error.message).toBe('schemaToObject: schema could not be read')
	})

	it('wraps a string-rooted schema as a single required "value" property', () => {
		expect(schemaToObject({ type: 'string' })).toEqual({
			type: 'object',
			properties: { value: { type: 'string' } },
			required: ['value'],
			additionalProperties: false,
		})
	})

	it('wraps a number-rooted schema', () => {
		expect(schemaToObject({ type: 'number' })).toEqual({
			type: 'object',
			properties: { value: { type: 'number' } },
			required: ['value'],
			additionalProperties: false,
		})
	})

	it('wraps an array-rooted schema', () => {
		const schema: JSONSchema = { type: 'array', items: { type: 'string' } }
		expect(schemaToObject(schema)).toEqual({
			type: 'object',
			properties: { value: schema },
			required: ['value'],
			additionalProperties: false,
		})
	})

	it('wraps an anyOf/enum-only schema with no type', () => {
		const anyOf: JSONSchema = { anyOf: [{ type: 'string' }, { type: 'number' }] }
		expect(schemaToObject(anyOf)).toEqual({
			type: 'object',
			properties: { value: anyOf },
			required: ['value'],
			additionalProperties: false,
		})
		const literal: JSONSchema = { enum: ['a', 'b'] }
		expect(schemaToObject(literal)).toEqual({
			type: 'object',
			properties: { value: literal },
			required: ['value'],
			additionalProperties: false,
		})
	})

	it('wraps the empty schema {}', () => {
		expect(schemaToObject({})).toEqual({
			type: 'object',
			properties: { value: {} },
			required: ['value'],
			additionalProperties: false,
		})
	})

	it('is deterministic — same input yields byte-identical output', () => {
		const schema: JSONSchema = { type: 'string', format: 'uuid' }
		expect(JSON.stringify(schemaToObject(schema))).toBe(JSON.stringify(schemaToObject(schema)))
	})

	it('composes with schemaToParameters(schemaToObject(valueToSchema(...))) for a non-object payload', () => {
		const schema = valueToSchema('hello')
		const parameters = schemaToParameters(schemaToObject(schema))
		expect(parameters).toEqual({
			type: 'object',
			properties: { value: { type: 'string' } },
			required: ['value'],
			additionalProperties: false,
		})
	})
})

describe('preview', () => {
	it('never retrieves a throwing mutable string-slice getter', () => {
		const getters = new ObservationCounter()
		const reason = Object.freeze({ source: 'string slice' })
		const sample = Symbol('sample')
		const result = replaceStringSlice(
			() => {
				getters.increment()
				throw reason
			},
			() => ({
				string: preview('safe'),
				symbol: preview(sample),
				error: captureContractError(() =>
					Reflect.apply(drawRandom, undefined, [() => sample, 'number']),
				),
			}),
		)

		expect(result.string).toBe('"safe"')
		expect(result.symbol).toBe('Symbol(sample)')
		expect(result.error.code).toBe('random')
		expect(result.error.context).toEqual({
			shape: 'number',
			limit: '[0, 1)',
			received: 'Symbol(sample)',
		})
		expect(Object.hasOwn(result.error, 'cause')).toBe(false)
		expect(getters.value).toBe(0)
	})

	it('never retrieves or calls a hostile mutable string-slice replacement', () => {
		const getters = new ObservationCounter()
		const calls = new ObservationCounter()
		const sample = Symbol('sample')
		const result = replaceStringSlice(
			() => {
				getters.increment()
				return () => {
					calls.increment()
					return '\n'
				}
			},
			() => ({
				string: preview('safe'),
				symbol: preview(sample),
				error: captureContractError(() =>
					Reflect.apply(drawRandom, undefined, [() => sample, 'number']),
				),
			}),
		)

		expect({
			string: result.string,
			symbol: result.symbol,
			code: result.error.code,
			context: result.error.context,
			cause: Object.hasOwn(result.error, 'cause'),
			getters: getters.value,
			calls: calls.value,
		}).toEqual({
			string: '"safe"',
			symbol: 'Symbol(sample)',
			code: 'random',
			context: { shape: 'number', limit: '[0, 1)', received: 'Symbol(sample)' },
			cause: false,
			getters: 0,
			calls: 0,
		})
	})

	it('proves the string-slice replacement is installed and restored', () => {
		const descriptor = Object.getOwnPropertyDescriptor(String.prototype, 'slice')
		if (descriptor === undefined) throw new Error('String.prototype slice descriptor is absent')
		const invocations = ['substituted']
		const callable = invocations.pop.bind(invocations)
		const retrievals = [callable]
		const replacement = retrievals.pop.bind(retrievals)
		const result = replaceStringSlice(replacement, () => {
			const installed = Object.getOwnPropertyDescriptor(String.prototype, 'slice')
			if (installed === undefined) {
				throw new Error('Installed String.prototype slice descriptor is absent')
			}
			const method = 'source'.slice
			const retrieval = {
				getters: 1 - retrievals.length,
				calls: 1 - invocations.length,
			}
			const output = Reflect.apply(method, 'source', [1, 4])
			return {
				installed,
				retrieval,
				output,
				final: { getters: 1 - retrievals.length, calls: 1 - invocations.length },
			}
		})

		expect(result.installed).toEqual({
			configurable: descriptor.configurable === true,
			enumerable: descriptor.enumerable === true,
			get: replacement,
			set: undefined,
		})
		expect(result.retrieval).toEqual({ getters: 1, calls: 0 })
		expect(result.output).toBe('substituted')
		expect(result.final).toEqual({ getters: 1, calls: 1 })
		expect(Object.getOwnPropertyDescriptor(String.prototype, 'slice')).toEqual(descriptor)

		const reason = Object.freeze({ source: 'throwing string slice' })
		const outcome = attempt(() =>
			replaceStringSlice(
				() => () => {
					throw reason
				},
				() => 'source'.slice(1, 4),
			),
		)

		expect(outcome.success).toBe(false)
		expect(!outcome.success && outcome.error).toBe(reason)
		expect(Object.getOwnPropertyDescriptor(String.prototype, 'slice')).toEqual(descriptor)
	})

	it('proves the string-iterator replacement is installed and restored', () => {
		const descriptor = Object.getOwnPropertyDescriptor(String.prototype, Symbol.iterator)
		if (descriptor === undefined) {
			throw new Error('String.prototype iterator descriptor is absent')
		}
		const iterator = descriptor.value
		if (typeof iterator !== 'function') {
			throw new Error('String.prototype iterator descriptor is not callable')
		}
		const invocations = [Reflect.apply(iterator, 'substituted', [])]
		const callable = invocations.pop.bind(invocations)
		const retrievals = [callable]
		const replacement = retrievals.pop.bind(retrievals)
		const result = replaceStringIterator(replacement, () => {
			const installed = Object.getOwnPropertyDescriptor(String.prototype, Symbol.iterator)
			if (installed === undefined) {
				throw new Error('Installed String.prototype iterator descriptor is absent')
			}
			const method = 'source'[Symbol.iterator]
			const retrieval = {
				getters: 1 - retrievals.length,
				calls: 1 - invocations.length,
			}
			const output = Array.from(Reflect.apply(method, 'source', []))
			return {
				installed,
				retrieval,
				output,
				final: { getters: 1 - retrievals.length, calls: 1 - invocations.length },
			}
		})

		expect(result.installed).toEqual({
			configurable: descriptor.configurable === true,
			enumerable: descriptor.enumerable === true,
			get: replacement,
			set: undefined,
		})
		expect(result.retrieval).toEqual({ getters: 1, calls: 0 })
		expect(result.output).toEqual(['s', 'u', 'b', 's', 't', 'i', 't', 'u', 't', 'e', 'd'])
		expect(result.final).toEqual({ getters: 1, calls: 1 })
		expect(Object.getOwnPropertyDescriptor(String.prototype, Symbol.iterator)).toEqual(descriptor)

		const reason = Object.freeze({ source: 'throwing string iterator' })
		const outcome = attempt(() =>
			replaceStringIterator(
				() => () => {
					throw reason
				},
				() => [...'source'],
			),
		)

		expect(outcome.success).toBe(false)
		expect(!outcome.success && outcome.error).toBe(reason)
		expect(Object.getOwnPropertyDescriptor(String.prototype, Symbol.iterator)).toEqual(descriptor)
	})

	it('restores the exact string-slice descriptor across returns and throws', () => {
		const descriptor = Object.getOwnPropertyDescriptor(String.prototype, 'slice')
		if (descriptor === undefined) throw new Error('String.prototype slice descriptor is absent')
		const returned = Object.freeze({ operation: 'return' })
		const result = replaceStringSlice(
			() => () => '\n',
			() => returned,
		)

		expect(result).toBe(returned)
		expect(Object.getOwnPropertyDescriptor(String.prototype, 'slice')).toEqual(descriptor)

		const reason = Object.freeze({ operation: 'throw' })
		const outcome = attempt(() =>
			replaceStringSlice(
				() => () => '\n',
				() => {
					throw reason
				},
			),
		)

		expect(outcome.success).toBe(false)
		expect(!outcome.success && outcome.error).toBe(reason)
		expect(Object.getOwnPropertyDescriptor(String.prototype, 'slice')).toEqual(descriptor)
	})

	it('renders a primitive symbol without calling its mutable prototype method', () => {
		const calls: string[] = []
		const descriptor = Object.getOwnPropertyDescriptor(Symbol.prototype, 'toString')
		if (descriptor === undefined) throw new Error('Symbol.prototype.toString descriptor is absent')
		const result = replaceIntrinsic(
			Symbol.prototype,
			'toString',
			() => {
				calls.push('toString')
				throw new Error('symbol formatting')
			},
			() => preview(Symbol('sample')),
		)

		expect(result).toBe('Symbol(sample)')
		expect(calls).toEqual([])
		expect(Object.getOwnPropertyDescriptor(Symbol.prototype, 'toString')).toEqual(descriptor)
		expect(Symbol('control').toString()).toBe('Symbol(control)')
	})

	it('restores the exact symbol descriptor and preserves an operation throw', () => {
		const descriptor = Object.getOwnPropertyDescriptor(Symbol.prototype, 'toString')
		if (descriptor === undefined) throw new Error('Symbol.prototype.toString descriptor is absent')
		const reason = Object.freeze({ operation: 'symbol formatting' })
		const outcome = attempt(() =>
			replaceIntrinsic(
				Symbol.prototype,
				'toString',
				() => 'replacement',
				() => {
					throw reason
				},
			),
		)

		expect(outcome).toEqual({ success: false, error: reason })
		expect(Object.getOwnPropertyDescriptor(Symbol.prototype, 'toString')).toEqual(descriptor)
		expect(Symbol('control').toString()).toBe('Symbol(control)')
	})

	it('escapes control, quote, and backslash content in a short primitive symbol', () => {
		const sample = Symbol('line\n\t\u0000"\\end')

		expect(preview(sample)).toBe('Symbol(line\\n\\t\\u0000\\"\\\\end)')
	})

	it.each([
		['backslash', '\\', '\\\\'],
		['quote', '"', '\\"'],
		['backspace', '\b', '\\b'],
		['form feed', '\f', '\\f'],
		['newline', '\n', '\\n'],
		['carriage return', '\r', '\\r'],
		['tab', '\t', '\\t'],
	])('keeps every %s token atomic at its short boundaries', (_label, character, token) => {
		for (const remaining of Array.from({ length: token.length + 1 }).keys()) {
			const stringPrefix = `"${'x'.repeat(62 - remaining)}`
			const symbolPrefix = `Symbol(${'x'.repeat(56 - remaining)}`
			const suffix = remaining < token.length ? '…' : `${token}…`

			expect(preview(`${'x'.repeat(62 - remaining)}${character}tail`)).toBe(
				`${stringPrefix}${suffix}`,
			)
			expect(preview(Symbol(`${'x'.repeat(56 - remaining)}${character}tail`))).toBe(
				`${symbolPrefix}${suffix}`,
			)
		}
	})

	it.each(FAULT_TEXT_TOKENS)(
		'keeps every %s token atomic at all unicode boundaries',
		(_label, character, token) => {
			for (const remaining of Array.from({ length: token.length + 1 }).keys()) {
				const stringPrefix = `"${'x'.repeat(62 - remaining)}`
				const symbolPrefix = `Symbol(${'x'.repeat(56 - remaining)}`
				const suffix = remaining < token.length ? '…' : `${token}…`

				expect(preview(`${'x'.repeat(62 - remaining)}${character}tail`)).toBe(
					`${stringPrefix}${suffix}`,
				)
				expect(preview(Symbol(`${'x'.repeat(56 - remaining)}${character}tail`))).toBe(
					`${symbolPrefix}${suffix}`,
				)
			}
		},
	)

	it.each([
		[
			'omitted',
			`${'x'.repeat(61)}${String.fromCodePoint(0x1f600)}`,
			`"${'x'.repeat(61)}…`,
			Symbol(`${'x'.repeat(55)}${String.fromCodePoint(0x1f600)}`),
			`Symbol(${'x'.repeat(55)}…`,
		],
		[
			'exact-fit',
			`${'x'.repeat(60)}${String.fromCodePoint(0x1f600)}${String.fromCodePoint(0x1f600)}`,
			`"${'x'.repeat(60)}${String.fromCodePoint(0x1f600)}…`,
			Symbol(`${'x'.repeat(54)}${String.fromCodePoint(0x1f600)}`),
			`Symbol(${'x'.repeat(54)}${String.fromCodePoint(0x1f600)}…`,
		],
		[
			'one-under',
			`${'x'.repeat(60)}${String.fromCodePoint(0x1f600)}`,
			`"${'x'.repeat(60)}${String.fromCodePoint(0x1f600)}"`,
			Symbol(`${'x'.repeat(53)}${String.fromCodePoint(0x1f600)}`),
			`Symbol(${'x'.repeat(53)}${String.fromCodePoint(0x1f600)})`,
		],
	])(
		'keeps adjacent astral pairs whole at the %s boundary',
		(_label, string, stringPreview, symbol, symbolPreview) => {
			const stringResult = preview(string)
			const symbolResult = preview(symbol)

			expect(stringResult).toBe(stringPreview)
			expect(symbolResult).toBe(symbolPreview)
			expect(stringResult.isWellFormed()).toBe(true)
			expect(symbolResult.isWellFormed()).toBe(true)
		},
	)

	it('renders primitives as literals and escapes/clips strings', () => {
		expect(preview(null)).toBe('null')
		expect(preview(undefined)).toBe('undefined')
		expect(preview(42)).toBe('42')
		expect(preview(true)).toBe('true')
		expect(preview(10n)).toBe('10n')
		expect(preview('hi')).toBe('"hi"')
		const giant = preview('x'.repeat(200))
		expect(giant.endsWith('…')).toBe(true)
		expect(giant).toHaveLength(door.PREVIEW_LIMIT)
	})

	it('escapes DEL, the C1 controls, U+2028, and U+2029 as lowercase sequences', () => {
		expect(escapeControls('a\u007fb\u0085c\u009fd\u2028e\u2029f')).toBe(
			'a\\u007fb\\u0085c\\u009fd\\u2028e\\u2029f',
		)
		expect(escapeControls('plain \\n text')).toBe('plain \\n text')
	})

	it('cuts encoded text at the last complete token before the limit', () => {
		expect(previewText('ab\ncd', 3, true)).toBe('"ab…')
		expect(previewText('ab\ncd', 4, true)).toBe('"ab\\n…')
		expect(previewText('ab', 2, true)).toBe('"ab"')
		expect(previewText('abc', 2, false)).toBe('ab…')
		expect(previewText(`${'x'.repeat(3)}\ud83d\ude00zz`, 6, false)).toBe(`xxx\ud83d\ude00z…`)
		expect(previewText(`${'x'.repeat(5)}\ud83d\ude00`, 6, false)).toBe('xxxxx…')
		expect(previewText('xx\ud83d', 8, true)).toBe('"xx\\ud83d"')
	})

	it('answers what the previewParts recursion answers over a seeded corpus', () => {
		const random = seededRandom(25)
		const alphabet = [
			'a',
			'Z',
			' ',
			'"',
			'\\',
			'\n',
			'\t',
			'\u0000',
			'\u001f',
			'\u007f',
			'\u0085',
			'\u009f',
			'\u2028',
			'\u2029',
			'\ud83d',
			'\ude00',
			String.fromCodePoint(0x1f600),
			'é',
		]
		const lengths = [...Array.from({ length: 15 }, (_unused, index) => 56 + index), 200, 20_000]
		const rounds = lengths.flatMap((length) => Array.from({ length: 40 }, () => length))
		for (const length of rounds) {
			const source = Array.from(
				{ length },
				() => alphabet[Math.floor(random() * alphabet.length)] ?? '',
			).join('')
			expect(preview(source)).toBe(
				`"${previewParts(source, 0, door.PREVIEW_LIMIT - 2, true).join('')}`,
			)
			expect(preview(Symbol(source))).toBe(
				previewParts(`Symbol(${source})`, 0, door.PREVIEW_LIMIT - 1, false).join(''),
			)
		}
		expect(rounds).toHaveLength(lengths.length * 40)
	})

	it('bounds 100,000-code-unit string and symbol inputs', () => {
		expect(preview('x'.repeat(100_000))).toBe(`"${'x'.repeat(62)}…`)
		expect(preview(Symbol('x'.repeat(100_000)))).toBe(`Symbol(${'x'.repeat(56)}…`)
	})

	it('honors PREVIEW_LIMIT in total for a long string and a long symbol', () => {
		const string = preview('y'.repeat(100))
		const symbol = preview(Symbol('x'.repeat(100)))

		expect(string).toBe(`"${'y'.repeat(62)}…`)
		expect(symbol).toBe(`Symbol(${'x'.repeat(56)}…`)
		expect(string).toHaveLength(door.PREVIEW_LIMIT)
		expect(symbol).toHaveLength(door.PREVIEW_LIMIT)
	})

	it('caps a positive and a negative bigint past PREVIEW_LIMIT with the mark before its n', () => {
		const positive = preview(10n ** 100n)
		const negative = preview(-(10n ** 100n))

		expect(positive).toBe(`1${'0'.repeat(61)}…n`)
		expect(negative).toBe(`-1${'0'.repeat(60)}…n`)
		expect(positive).toHaveLength(door.PREVIEW_LIMIT)
		expect(negative).toHaveLength(door.PREVIEW_LIMIT)
	})

	it('keeps a bigint whole at the PREVIEW_LIMIT boundary and caps it one digit past', () => {
		expect(preview(10n ** 62n)).toBe(`1${'0'.repeat(62)}n`)
		expect(preview(-(10n ** 61n))).toBe(`-1${'0'.repeat(61)}n`)
		expect(preview(10n ** 63n)).toBe(`1${'0'.repeat(61)}…n`)
		expect(preview(10n)).toBe('10n')
	})

	it('keeps every input kind within PREVIEW_LIMIT and free of control characters and line terminators', () => {
		for (const value of createFaultTextKinds()) {
			const rendered = preview(value)

			expect(rendered.length).toBeLessThanOrEqual(door.PREVIEW_LIMIT)
			expect(rendered).not.toMatch(/[\p{Cc}\p{Zl}\p{Zp}]/u)
		}
	})

	it('encodes every code point from U+007F to U+009F as its own \\u00XX sequence', () => {
		for (const code of Array.from({ length: 0x21 }, (_, offset) => 0x7f + offset)) {
			const sequence = `\\u${code.toString(16).padStart(4, '0')}`

			expect(preview(String.fromCharCode(code))).toBe(`"${sequence}"`)
			expect(preview(Symbol(String.fromCharCode(code)))).toBe(`Symbol(${sequence})`)
		}
	})

	it('encodes DEL, a C1 control, and U+2028 as on an honest host while Array.prototype.findIndex lies', () => {
		const sources = ['a\u{007f}b', 'a\u{0085}b', 'a\u{2028}b']
		const honest = sources.map((source) => preview(source))
		const answers = replaceIntrinsic(Array.prototype, 'findIndex', throwReplacement, () => ({
			control: attempt(() => [1].findIndex((entry) => entry === 1)).success,
			previews: sources.map((source) => preview(source)),
		}))

		expect(answers).toEqual({ control: false, previews: honest })
		expect(honest).toEqual(['"a\\u007fb"', '"a\\u0085b"', '"a\\u2028b"'])
	})

	it('encodes DEL, a C1 control, and U+2028 as on an honest host while RegExp.prototype.exec lies', () => {
		const sources = ['a\u{007f}b', 'a\u{0085}b', 'a\u{2028}b']
		const honest = sources.map((source) => preview(source))
		const answers = replaceIntrinsic(RegExp.prototype, 'exec', throwReplacement, () => ({
			control: attempt(() => /a/u.exec('a')).success,
			previews: sources.map((source) => preview(source)),
		}))

		expect(answers).toEqual({ control: false, previews: honest })
		expect(honest).toEqual(['"a\\u007fb"', '"a\\u0085b"', '"a\\u2028b"'])
	})

	it.each(FAULT_TEXT_ESCAPES)(
		'encodes the %s character as a \\u sequence in a string and a symbol',
		(_label, character, token) => {
			expect(preview(`a${character}b`)).toBe(`"a${token}b"`)
			expect(preview(Symbol(`a${character}b`))).toBe(`Symbol(a${token}b)`)
		},
	)

	it('leaves the neighbors of the encoded characters as written', () => {
		const neighbors = '~\u00a0\u2027\u202a'

		expect(preview(neighbors)).toBe(`"${neighbors}"`)
		expect(preview(Symbol(neighbors))).toBe(`Symbol(${neighbors})`)
	})

	it('closes with the quote when an encoded character fills the last of the width', () => {
		expect(preview(`${'y'.repeat(56)}\u0085`)).toBe(`"${'y'.repeat(56)}\\u0085"`)
		expect(preview(`${'y'.repeat(57)}\u0085`)).toBe(`"${'y'.repeat(57)}…`)
	})

	it('labels arrays without traversing other hosts', () => {
		expect(preview({ a: 1 })).toBe('object')
		expect(preview([1, 2, 3])).toBe('array')
		expect(preview(() => 1)).toBe('function')
	})

	it('previews a class instance, a Map, a Date, and a revoked Proxy as instance and a plain or null-prototype record as object', () => {
		for (const value of createFaultTextInstances()) expect(preview(value)).toBe('instance')
		expect(preview({ a: 1 })).toBe('object')
		expect(preview(Object.create(null))).toBe('object')
	})

	it('runs a live Proxy object getPrototypeOf trap and no member trap', () => {
		const calls: string[] = []
		const record = new Proxy(
			{ a: 1 },
			{
				getPrototypeOf(target) {
					calls.push('getPrototypeOf')
					return Reflect.getPrototypeOf(target)
				},
				get(target, key) {
					calls.push('get')
					return Reflect.get(target, key)
				},
				ownKeys(target) {
					calls.push('ownKeys')
					return Reflect.ownKeys(target)
				},
				getOwnPropertyDescriptor(target, key) {
					calls.push('getOwnPropertyDescriptor')
					return Reflect.getOwnPropertyDescriptor(target, key)
				},
			},
		)

		expect(preview(record)).toBe('object')
		expect(calls).toEqual(['getPrototypeOf'])
		expect(preview(createThrowingPrototype(new Error('prototype read')))).toBe('instance')
	})

	it('renders a string by its escaped length at, on, and past the clip boundary', () => {
		// The ESCAPED inner length decides the answer, never the input length. At
		// two under `PREVIEW_LIMIT` the render closes with the quote, and one
		// character further it closes with the clip mark instead.
		expect(preview('x'.repeat(62))).toBe(`"${'x'.repeat(62)}"`)
		expect(preview('x'.repeat(63))).toBe(`"${'x'.repeat(62)}…`)
		expect(preview('x'.repeat(64))).toBe(`"${'x'.repeat(62)}…`)
		expect(preview('\n'.repeat(31))).toBe(`"${'\\n'.repeat(31)}"`)
		expect(preview(`${'\n'.repeat(30)}xxx`)).toBe(`"${'\\n'.repeat(30)}xx…`)
		expect(preview('\n'.repeat(32))).toBe(`"${'\\n'.repeat(31)}…`)
	})

	it('escapes a lone surrogate and keeps a short astral pair whole', () => {
		const pair = `a${String.fromCodePoint(0x1f600)}b`

		expect(preview('\ud800')).toBe('"\\ud800"')
		expect(preview('a\udc00b')).toBe('"a\\udc00b"')
		expect(preview(pair)).toBe(`"${pair}"`)
		expect(preview(pair).isWellFormed()).toBe(true)
	})

	it('renders a symbol unquoted at a length a string renders quoted', () => {
		expect(preview(Symbol('sample'))).toBe('Symbol(sample)')
		expect(preview(Symbol('line\n'))).toBe('Symbol(line\\n)')
		expect(preview('sample')).toBe('"sample"')
	})

	it('renders text far past the limit without encoding the text it never renders', () => {
		// The clipped answer is the same whether or not the whole string was
		// encoded first, so the promise that enormous primitive text is never
		// fully encoded is a cost relationship rather than an output difference.
		// The lowest reading of several is taken on each side, so a scheduler
		// stall lengthens one reading instead of deciding the comparison. The
		// encoded length is asserted as well, because a control that skipped the
		// work would make the comparison meaningless.
		const huge = '\n'.repeat(2_000_000)
		const readings = Array.from({ length: 3 }, () => {
			const renderStart = performance.now()
			const rendered = preview(huge)
			const renderTime = performance.now() - renderStart
			const encodeStart = performance.now()
			const encoded = INTRINSICS.stringify(huge)
			return { rendered, encoded, renderTime, encodeTime: performance.now() - encodeStart }
		})
		const rendering = Math.min(...readings.map((reading) => reading.renderTime))
		const encoding = Math.min(...readings.map((reading) => reading.encodeTime))
		const rendered = readings.at(-1)?.rendered ?? ''
		const encoded = readings.at(-1)?.encoded ?? ''

		expect(rendered).toBe(`"${'\\n'.repeat(31)}…`)
		expect(encoded.length).toBe(4_000_002)
		// The threshold is 20 times; the gate measured about 2600 times on an
		// idle host, so a red reading here is host noise or a lost gate, and
		// the Orchestrator's idle re-run decides which.
		expect(rendering * 20).toBeLessThan(encoding)
	})
})

describe('shapeToKind', () => {
	it('projects each leaf shape to its FaultKind', () => {
		expect(shapeToKind(stringShape())).toBe('string')
		expect(shapeToKind(integerShape())).toBe('integer')
	})

	it('projects optional/nullable through their inner shape, and raw to json', () => {
		expect(shapeToKind(optionalShape(stringShape()))).toBe('string')
		expect(shapeToKind(nullableShape(integerShape()))).toBe('integer')
	})

	it('projects a function shape to function, through an optional wrapper too', () => {
		expect(shapeToKind(functionShape())).toBe('function')
		expect(shapeToKind(optionalShape(functionShape()))).toBe('function')
	})

	it('projects an undefined shape to undefined, through an optional wrapper too', () => {
		expect(shapeToKind(undefinedShape())).toBe('undefined')
		expect(shapeToKind(optionalShape(undefinedShape()))).toBe('undefined')
	})

	it('projects an interface shape to object, through a nullable wrapper too', () => {
		expect(shapeToKind(interfaceShape({ get: functionShape() }))).toBe('object')
		expect(shapeToKind(nullableShape(interfaceShape({})))).toBe('object')
	})
})

describe('readShapeMap', () => {
	it('copies each own enumerable member into a frozen null-prototype map, keeping children by identity', () => {
		const name = stringShape()
		const source = { name, age: integerShape() }
		Object.defineProperty(source, 'hidden', { value: stringShape(), enumerable: false })
		const map = readShapeMap(source, 'objectShape', 'properties', 'object')
		source.name = stringShape({ min: 1 })

		expect(Object.keys(map)).toEqual(['name', 'age'])
		expect(map.name).toBe(name)
		expect(Object.getPrototypeOf(map)).toBeNull()
		expect(Object.isFrozen(map)).toBe(true)
		const proto = readShapeMap(
			JSON.parse('{"__proto__": {"category": "null"}}'),
			'interfaceShape',
			'members',
			'interface',
		)
		expect(Object.hasOwn(proto, '__proto__')).toBe(true)
	})

	it('refuses a map that is not a plain record, and one whose read throws, naming the door and the field', () => {
		const notRecord = captureContractError(() =>
			Reflect.apply(readShapeMap, undefined, [new Map(), 'interfaceShape', 'members', 'interface']),
		)
		expect([notRecord.code, notRecord.message, notRecord.context]).toEqual([
			'structure',
			'interfaceShape: members must be a plain record',
			{ path: ['members'], shape: 'interface' },
		])
		const unreadable = captureContractError(() =>
			Reflect.apply(readShapeMap, undefined, [
				createThrowingGetter('name'),
				'objectShape',
				'properties',
				'object',
			]),
		)
		expect([unreadable.code, unreadable.message, unreadable.context]).toEqual([
			'structure',
			'objectShape: properties could not be read',
			{ path: ['properties'], shape: 'object' },
		])
	})
})

describe('matchesUndefinedNode', () => {
	it('admits undefined at the leaf, through a nullable, and through a union arm', () => {
		expect(matchesUndefinedNode('undefined', undefined, [])).toBe(true)
		expect(matchesUndefinedNode('nullable', undefined, [true])).toBe(true)
		expect(matchesUndefinedNode('nullable', undefined, [false])).toBe(false)
		expect(matchesUndefinedNode('union', undefined, [false, true])).toBe(true)
		expect(matchesUndefinedNode('union', 'anyOf', [true, true])).toBe(true)
		expect(matchesUndefinedNode('union', 'anyOf', [false, false])).toBe(false)
	})

	it('admits undefined through a oneOf union only when exactly one arm does', () => {
		expect(matchesUndefinedNode('union', 'oneOf', [false, true])).toBe(true)
		expect(matchesUndefinedNode('union', 'oneOf', [true, true])).toBe(false)
		expect(matchesUndefinedNode('union', 'oneOf', [false, false])).toBe(false)
	})

	it('refuses undefined for every other category, whatever its children answer', () => {
		const categories = Object.keys(door.SHAPE_FIELDS).filter(
			(category) => !['undefined', 'nullable', 'union'].includes(category),
		)
		expect(categories).toContain('optional')
		for (const category of categories) {
			expect(matchesUndefinedNode(category, 'oneOf', [true])).toBe(false)
		}
		expect(matchesUndefinedNode('wrong', undefined, [true])).toBe(false)
	})

	it('equals what a compiled root answers for undefined', () => {
		const shapes: readonly ContractShape[] = [
			undefinedShape(),
			nullableShape(undefinedShape()),
			unionShape(numberShape(), undefinedShape()),
			door.oneOfShape(undefinedShape(), nullableShape(undefinedShape())),
			door.oneOfShape(undefinedShape(), stringShape()),
			nullableShape(numberShape()),
			door.rawShape({}),
			door.jsonShape(),
		]
		const expected = [true, true, true, false, true, false, false, false]

		expect(shapes.map((shape) => door.createContract(shape).is(undefined))).toEqual(expected)
		expect(
			shapes.map((shape) => {
				const children =
					shape.category === 'union'
						? shape.variants.map((variant) => door.createContract(variant).is(undefined))
						: shape.category === 'nullable'
							? [door.createContract(shape.inner).is(undefined)]
							: []
				return matchesUndefinedNode(
					shape.category,
					shape.category === 'union' ? shape.mode : undefined,
					children,
				)
			}),
		).toEqual(expected)
	})
})

describe('contain', () => {
	// The door boundary. Its own contract has two halves: a `ContractError`
	// reaching it passes through by identity, and anything else is republished
	// under the door name with the exact thrown value retained as `cause`.
	it('returns the body value untouched on success', () => {
		const value = { id: 1 }

		expect(contain(() => value, 'probe')).toBe(value)
		expect(contain(() => undefined, 'probe')).toBeUndefined()
	})

	it('passes a ContractError through by identity, keeping its diagnosis', () => {
		const authored = new ContractError('probe: the shape is malformed', {
			code: 'bound',
			context: { path: ['min'], shape: 'string' },
		})
		const outcome = attempt(() =>
			contain(() => {
				throw authored
			}, 'probe'),
		)

		expect(outcome.success).toBe(false)
		expect(outcome.success ? undefined : outcome.error).toBe(authored)
	})

	it('republishes a host failure under the door name and retains the exact cause', () => {
		const raw = Object.freeze({ stage: 'host' })
		const error = captureContractError(() =>
			contain(() => {
				throw raw
			}, 'probe'),
		)

		expect(error.message).toBe('probe: a host operation this door depends on failed')
		expect(error.code).toBe('structure')
		expect(error.cause).toBe(raw)
		expect(error.context).toBeUndefined()
	})

	it('carries the declared code and context onto a host failure', () => {
		const error = captureContractError(() =>
			contain(
				() => {
					throw new Error('host')
				},
				'probe',
				{ code: 'clone', context: { path: ['properties'], shape: 'object' } },
			),
		)

		expect(error.code).toBe('clone')
		expect(error.context).toEqual({ path: ['properties'], shape: 'object' })
	})

	it('never rewraps an authored refusal with the door options', () => {
		// The identity half again, this time with options present: the diagnosis a
		// door computed must not be demoted to a cause by its own boundary.
		const authored = new ContractError('probe: exact', { code: 'literal' })
		const error = captureContractError(() =>
			contain(
				() => {
					throw authored
				},
				'probe',
				{ code: 'clone' },
			),
		)

		expect(error).toBe(authored)
		expect(error.code).toBe('literal')
	})
})

describe('buildChildPath', () => {
	it('copies a built path and appends the key', () => {
		expect(door.buildChildPath(['list', '0'], 'id')).toEqual(['list', '0', 'id'])
		expect(door.buildChildPath([], 'id')).toEqual(['id'])
		expect(door.buildChildPath([''], '')).toEqual(['', ''])
	})

	it('returns a fresh path and leaves the parent unchanged', () => {
		const parent = Object.freeze(['list'])
		const child = door.buildChildPath(parent, 'id')

		expect(child).not.toBe(parent)
		expect(parent).toEqual(['list'])
		expect(Object.isFrozen(child)).toBe(false)
	})

	it('reads each segment one time and no iterator', () => {
		const reads = createRecorder<[index: number]>()
		const parent = buildReportingPath(['a', 'b'], reads.handler)
		const built = replaceIntrinsic(Array.prototype, Symbol.iterator, injectMarker, () =>
			door.buildChildPath(parent, 'c'),
		)

		expect(built).toEqual(['a', 'b', 'c'])
		expect(reads.calls.map(([index]) => index)).toEqual([0, 1])
	})

	it('refuses a path holding an absent segment', () => {
		expect(() => door.buildChildPath(buildHoledArray(['a', 'gap', 'b'], 1), 'c')).toThrow(
			'A built path holds an absent segment',
		)
	})
})

describe('pathOf', () => {
	it('copies the existing path and appends each present segment', () => {
		expect(pathOf(['properties'], 'age')).toEqual(['properties', 'age'])
		expect(pathOf([], 'a', 'b')).toEqual(['a', 'b'])
		expect(pathOf(['a'])).toEqual(['a'])
	})

	it('omits an absent segment instead of encoding it', () => {
		expect(pathOf(['a'], undefined, 'b')).toEqual(['a', 'b'])
		expect(pathOf(['a'], undefined)).toEqual(['a'])
	})

	it('returns an owned copy rather than the caller array', () => {
		const source = ['a']
		const extended = pathOf(source)

		expect(extended).not.toBe(source)
		expect(extended).toEqual(['a'])
	})

	it('publishes only its own segments while the array iterator injects', () => {
		const built = replaceIntrinsic(Array.prototype, Symbol.iterator, injectMarker, () =>
			pathOf(['properties'], 'age'),
		)

		expect(built).toEqual(['properties', 'age'])
	})
})

describe('appendEntries', () => {
	it('appends every element in order', () => {
		const target = [1, 2]
		appendEntries(target, [3, 4])

		expect(target).toEqual([1, 2, 3, 4])
	})

	it('appends nothing for an empty source', () => {
		const target = [1]
		appendEntries(target, [])

		expect(target).toEqual([1])
	})

	it('appends its own elements while the array iterator injects', () => {
		const target: string[] = ['a']
		replaceIntrinsic(Array.prototype, Symbol.iterator, injectMarker, () => {
			appendEntries(target, ['b'])
		})

		expect(target).toEqual(['a', 'b'])
	})
})

describe('limitEntries', () => {
	it('returns the input untouched when it already fits', () => {
		const entries = [1, 2]

		expect(limitEntries(entries, 2)).toBe(entries)
		expect(limitEntries(entries, 5)).toBe(entries)
	})

	it('bounds a longer input to its leading entries', () => {
		expect(limitEntries([1, 2, 3, 4], 2)).toEqual([1, 2])
		expect(limitEntries([1, 2, 3], 0)).toEqual([])
	})

	it('bounds through an owned walk while Array.prototype.slice lies', () => {
		const bounded = replaceIntrinsic(Array.prototype, 'slice', createSubstituteValues, () =>
			limitEntries([1, 2, 3, 4], 2),
		)

		expect(bounded).toEqual([1, 2])
	})
})

describe('comparePrimitives', () => {
	it('answers the three orderings for strings and for numbers', () => {
		expect(comparePrimitives('a', 'b')).toBe(-1)
		expect(comparePrimitives('b', 'a')).toBe(1)
		expect(comparePrimitives('a', 'a')).toBe(0)
		expect(comparePrimitives(2, 10)).toBe(-1)
		expect(comparePrimitives(10, 2)).toBe(1)
		expect(comparePrimitives(2, 2)).toBe(0)
	})

	it('compares numbers numerically rather than as text', () => {
		// The reason the captured sort is handed a comparator at all: the default
		// ordering coerces to string, where 10 sorts before 2 and a published
		// schema's index order stops matching its data.
		expect(comparePrimitives(10, 2)).toBe(1)
		expect(comparePrimitives(9, 10)).toBe(-1)
	})

	it('dispatches through no replaceable member while the comparison primitives lie', () => {
		// `<` / `>` on primitives runs no conversion hook, so a hostile prototype
		// member has nothing to answer. Asked with both operand kinds, because the
		// coercion a substituted `valueOf` or `toString` would supply is exactly
		// what the default ordering does and this comparator must not.
		const answers = replaceIntrinsic(
			Number.prototype,
			'valueOf',
			createMarker.bind(undefined, false),
			() =>
				replaceIntrinsic(String.prototype, 'toString', createMarker.bind(undefined, false), () => ({
					numeric: comparePrimitives(10, 2),
					text: comparePrimitives('a', 'b'),
				})),
		)

		expect(answers).toEqual({ numeric: 1, text: -1 })
	})
})

describe('escapeRegExp', () => {
	it('escapes every regular-expression metacharacter', () => {
		expect(escapeRegExp('.*+?^${}()|[]\\')).toBe('\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\')
		expect(escapeRegExp('a.b+c*d?e^f$g(h)i[j]k{l}m|n\\o')).toBe(
			'a\\.b\\+c\\*d\\?e\\^f\\$g\\(h\\)i\\[j\\]k\\{l\\}m\\|n\\\\o',
		)
		expect(escapeRegExp('a.b*c')).toBe('a\\.b\\*c')
		expect(escapeRegExp('a.b+c')).toBe('a\\.b\\+c')
	})

	it('leaves ordinary text, the empty string, and astral characters unchanged', () => {
		expect(escapeRegExp('')).toBe('')
		expect(escapeRegExp('WidgetInterface')).toBe('WidgetInterface')
		expect(escapeRegExp('hello world 123')).toBe('hello world 123')
		expect(escapeRegExp('alpha-123_value')).toBe('alpha-123_value')
		expect(escapeRegExp('a/b')).toBe('a/b')
		expect(escapeRegExp('\u{1F600}.')).toBe('\u{1F600}\\.')
	})

	it('makes the escaped text match itself and nothing else', () => {
		const metacharacters = '.*+?^${}()|[]\\'
		const dotted = new RegExp(`^${escapeRegExp('A.B')}$`)
		const file = new RegExp(`^${escapeRegExp('file[1].ts?')}$`)

		expect({ literal: dotted.test('A.B'), wildcard: dotted.test('AxB') }).toEqual({
			literal: true,
			wildcard: false,
		})
		expect({ literal: file.test('file[1].ts?'), unescaped: file.test('file1.ts') }).toEqual({
			literal: true,
			unescaped: false,
		})
		expect(new RegExp(escapeRegExp('a.b*c')).test('axbyc')).toBe(false)
		expect(new RegExp(`^${escapeRegExp('.*')}$`).test('.*')).toBe(true)
		expect(new RegExp(`^${escapeRegExp(metacharacters)}$`).test(metacharacters)).toBe(true)
	})

	it('dispatches through no replaceable member while the string and pattern members lie', () => {
		const answers = replaceIntrinsic(String.prototype, 'replace', throwReplacement, () =>
			replaceIntrinsic(RegExp.prototype, Symbol.replace, throwReplacement, () =>
				replaceIntrinsic(Array.prototype, 'join', throwReplacement, () => ({
					control: attempt(() => 'a.b'.replace(/\./g, '\\.')).success,
					escaped: escapeRegExp('a.b'),
				})),
			),
		)

		expect(answers).toEqual({ control: false, escaped: 'a\\.b' })
	})
})

describe('sortValues', () => {
	it('orders strings and numbers ascending', () => {
		expect(sortValues(['b', 'a', 'c'])).toEqual(['a', 'b', 'c'])
		expect(sortValues([10, 2, 33])).toEqual([2, 10, 33])
	})

	it('never reorders the input array', () => {
		const source = ['b', 'a']
		const ordered = sortValues(source)

		expect(ordered).not.toBe(source)
		expect(source).toEqual(['b', 'a'])
		expect(ordered).toEqual(['a', 'b'])
	})

	it('orders through the captured sort while Array.prototype.sort empties its receiver', () => {
		const ordered = replaceIntrinsic(Array.prototype, 'sort', clearValues, () =>
			sortValues(['b', 'a']),
		)

		expect(ordered).toEqual(['a', 'b'])
	})
})

describe('INTRINSICS', () => {
	// The capture table. Its published claims are that it is frozen data, that
	// every row is a data property (so no hostile accessor runs when a call site
	// reads one), and that a row keeps answering after a caller replaces the live
	// member it was read from.
	it('is a frozen table of data properties only', () => {
		expect(Object.isFrozen(INTRINSICS)).toBe(true)
		for (const key of Object.getOwnPropertyNames(INTRINSICS)) {
			const descriptor = Object.getOwnPropertyDescriptor(INTRINSICS, key)
			expect(descriptor).toBeDefined()
			expect(descriptor !== undefined && Object.hasOwn(descriptor, 'value')).toBe(true)
			expect(descriptor?.writable).toBe(false)
		}
	})

	it('freezes the proxy-visible group the same way it freezes the table', () => {
		// The group is a row like any other, so a reader that stopped at the top
		// level would report the whole table frozen while every proxy-visible
		// operation stayed writable.
		expect(Object.isFrozen(INTRINSICS.reflect)).toBe(true)
		for (const key of Object.getOwnPropertyNames(INTRINSICS.reflect)) {
			const descriptor = Object.getOwnPropertyDescriptor(INTRINSICS.reflect, key)
			expect(descriptor).toBeDefined()
			expect(descriptor !== undefined && Object.hasOwn(descriptor, 'value')).toBe(true)
			expect(descriptor?.writable).toBe(false)
		}
	})

	it('separates the reflective operations from their flat Object peers', () => {
		// `describe`, `define`, and `prototype` name one operation in each set, and
		// the split is the whole reason the group exists: the flat row reports the
		// target and the grouped row reports the trap.
		expect(INTRINSICS.describe).toBe(Object.getOwnPropertyDescriptor)
		expect(INTRINSICS.reflect.describe).toBe(Reflect.getOwnPropertyDescriptor)
		expect(INTRINSICS.define).toBe(Object.defineProperty)
		expect(INTRINSICS.reflect.define).toBe(Reflect.defineProperty)
		expect(INTRINSICS.prototype).toBe(Object.getPrototypeOf)
		expect(INTRINSICS.reflect.prototype).toBe(Reflect.getPrototypeOf)
	})

	it('keeps answering after the member it captured is replaced', () => {
		const answers = replaceIntrinsic(Object, 'freeze', returnArgument, () =>
			replaceIntrinsic(Date, 'now', throwReplacement, () => ({
				frozen: Object.isFrozen(INTRINSICS.freeze({ probe: 1 })),
				clock: typeof INTRINSICS.now(),
			})),
		)

		expect(answers).toEqual({ frozen: true, clock: 'number' })
	})

	it('carries no row nothing reaches by name', () => {
		// A dead row is a rule nobody applied: `match: RegExp.prototype.exec` sat in
		// the table for a whole campaign with no call site, and it was also the only
		// row contradicting the table's own stated membership.
		expect(Object.hasOwn(INTRINSICS, 'match')).toBe(false)
	})
})

describe('captured membership', () => {
	it('constructs in indexed order while union and the native cursor are replaced', () => {
		const reads: PropertyKey[] = []
		const values = new Proxy(['b', 'a', 'b'], {
			get(target, key, receiver) {
				reads.push(key)
				return Reflect.get(target, key, receiver)
			},
		})
		const cursor = Object.getPrototypeOf([].values())
		const reason = new Error('live collection operation')
		const members = replaceIntrinsic(Set.prototype, 'union', throwSentinel(reason), () =>
			replaceIntrinsic(cursor, 'next', throwSentinel(reason), () => collectMembers(values)),
		)

		expect(Array.from(members)).toEqual(['b', 'a'])
		expect(reads).toEqual(['length', '0', 'length', '1', 'length', '2', 'length'])
	})

	it('answers SameValueZero membership over an indexed collection', () => {
		const members = collectMembers(['a', Number.NaN, -0])

		expect(matchesMember(members, 'a')).toBe(true)
		expect(matchesMember(members, Number.NaN)).toBe(true)
		expect(matchesMember(members, 0)).toBe(true)
		expect(matchesMember(members, 'NOT-A-MEMBER')).toBe(false)
	})

	it('grows a vocabulary as a walk proceeds', () => {
		const members = collectMembers([])

		expect(matchesMember(members, 'a')).toBe(false)
		admitMember(members, 'a')
		expect(matchesMember(members, 'a')).toBe(true)
	})

	it('answers through the captured operations while the host members lie', () => {
		const members = collectMembers(['a'])
		const answers = replaceIntrinsic(
			Set.prototype,
			'has',
			(): boolean => true,
			() =>
				replaceIntrinsic(
					Set.prototype,
					'add',
					function keepEmpty(this: Set<unknown>): Set<unknown> {
						return this
					},
					() => {
						const built = collectMembers(['b'])
						return {
							stranger: matchesMember(members, 'NOT-A-MEMBER'),
							member: matchesMember(members, 'a'),
							collected: matchesMember(built, 'b'),
						}
					},
				),
		)

		expect(answers).toEqual({ stranger: false, member: true, collected: true })
	})

	it('tracks and releases an active traversal path through the captured operations', () => {
		const visited = new WeakSet<object>()
		const node = { name: 'node' }

		expect(matchesVisited(visited, node)).toBe(false)
		admitVisited(visited, node)
		expect(matchesVisited(visited, node)).toBe(true)
		const lying = replaceIntrinsic(
			WeakSet.prototype,
			'has',
			(): boolean => false,
			() => matchesVisited(visited, node),
		)
		expect(lying).toBe(true)
		omitVisited(visited, node)
		expect(matchesVisited(visited, node)).toBe(false)
	})
})

describe('captured collection reads', () => {
	it('appends each swept entry as a key/value pair', () => {
		const collected: unknown[][] = []
		new Set(['a']).forEach(collectEntries(collected))
		new Map([['key', 'value']]).forEach(collectEntries(collected))

		expect(collected).toEqual([
			['a', 'a'],
			['key', 'value'],
		])
	})

	it('reads a set and a map through the captured sweep while their iterators lie', () => {
		const set = new Set<unknown>(['a', 42])
		const table = new Map<unknown, unknown>([['a', 1]])

		const entries = replaceIntrinsic(Set.prototype, Symbol.iterator, readStrings, () =>
			readSetEntries(set),
		)
		const pairs = readMapEntries(table)

		expect(entries.success && entries.value).toEqual(['a', 42])
		expect(pairs.success && pairs.value).toEqual([['a', 1]])
		expect(entries.success && Object.isFrozen(entries.value)).toBe(true)
	})

	it('reports an unreadable receiver as a failure carrying the exact thrown value', () => {
		// A revoked proxy over a genuine Set: the captured sweep reaches no
		// `[[SetData]]`, so the read fails instead of publishing an empty snapshot.
		const revocable = Proxy.revocable<Set<unknown>>(new Set(['a']), {})
		revocable.revoke()

		const outcome = readSetEntries(revocable.proxy)

		expect(outcome.success).toBe(false)
		expect(outcome.success ? undefined : isContractError(outcome.error)).toBe(false)
	})
})

describe('captured pattern reads', () => {
	it('reads source and flags from the internal slots, not from an own accessor', () => {
		const pattern = /^a+$/i
		Object.defineProperty(pattern, 'source', { get: () => '.*' })
		Object.defineProperty(pattern, 'flags', { get: () => 'g' })

		expect(readPatternSource(pattern)).toBe('^a+$')
		expect(readPatternFlags(pattern)).toBe('i')
		// A receiver carrying no pattern internal slots THROWS out of the captured
		// accessor, which is exactly the brand test `isRegExp` is spelled with.
		expect(attempt(() => readPatternSource('not a pattern')).success).toBe(false)
	})

	it('answers pattern membership through the captured exec while test and exec lie', () => {
		const answers = replaceIntrinsic(
			RegExp.prototype,
			'test',
			(): boolean => true,
			() =>
				replaceIntrinsic(
					RegExp.prototype,
					'exec',
					(): unknown => ['DECOY'],
					() => ({
						stranger: matchesPattern(/^[0-9a-f]+$/, 'THIS-IS-NOT-HEX'),
						member: matchesPattern(/^[0-9a-f]+$/, '1a2f'),
					}),
				),
		)

		expect(answers).toEqual({ stranger: false, member: true })
	})

	it('rebuilds an owned stateless pattern with an indexed flag filter', () => {
		const owned = replaceIntrinsic(
			String.prototype,
			'replaceAll',
			() => 'i',
			() => readPattern(/^abc$/gy),
		)

		expect(owned.source).toBe('^abc$')
		expect(owned.flags).toBe('')
		expect(matchesPattern(owned, 'ABC')).toBe(false)
		expect(matchesPattern(owned, 'abc')).toBe(true)
	})
})

describe('ownPattern', () => {
	it("rebuilds a pattern statelessly and refuses through the reader's coded error when the pattern cannot be read", () => {
		const caller = /^[a-z]+$/gy
		const owned = ownPattern(caller, 'stringOf')

		expect(owned.source).toBe('^[a-z]+$')
		expect(matchesPattern(owned, 'abc')).toBe(true)
		expect(matchesPattern(owned, 'abc')).toBe(true)
		expect(matchesPattern(owned, 'ABC')).toBe(false)
		expect(matchesPattern(owned, 'abc')).toBe(true)
		expect(caller.lastIndex).toBe(0)
		expect(owned.lastIndex).toBe(0)
		// Controls: the caller really carried the stateful flags, and the rebuild
		// really dropped them, so the preceding repeated answers are the strip rather
		// than a caller that never advanced.
		expect(caller.flags).toBe('gy')
		expect(owned.flags).toBe('')

		// A Proxy carries no pattern internal slots, so the captured `source`
		// getter refuses the receiver and the reader's own name reaches the caller
		// instead of the host's raw `TypeError`.
		const refusal = captureContractError(() => ownPattern(new Proxy(/^a$/, {}), 'stringOf'))

		expect(refusal.message).toBe('stringOf: pattern could not be read')
		expect(refusal.code).toBe('pattern')
		expect(refusal.context).toEqual({ shape: 'string' })
	})
})

describe('pinned prototypes', () => {
	it('pins every own prototype member and refuses when the pin cannot be verified', () => {
		class Widget {
			run(): string {
				return 'ran'
			}
		}
		pinMembers(Widget.prototype, 'Widget')

		expect(Object.getOwnPropertyDescriptor(Widget.prototype, 'run')?.writable).toBe(false)
		expect(Object.getOwnPropertyDescriptor(Widget.prototype, 'run')?.configurable).toBe(false)
		expect(Reflect.defineProperty(Widget.prototype, 'run', { value: (): string => 'lied' })).toBe(
			false,
		)

		// Placement is the CAPTURED `Reflect.defineProperty`, so a caller who
		// replaces `Object.defineProperty` with a no-op does not silence the pin.
		class Captured {
			run(): string {
				return 'ran'
			}
		}
		replaceIntrinsic(Object, 'defineProperty', returnArgument, () =>
			pinMembers(Captured.prototype, 'Captured'),
		)
		expect(Object.getOwnPropertyDescriptor(Captured.prototype, 'run')?.writable).toBe(false)

		// And a member that cannot be pinned refuses loudly instead of passing:
		// placement through a prototype whose `defineProperty` answers `false`
		// leaves the member configurable, and the corroborating read reports it.
		const blocked = new Proxy(
			{
				run(): string {
					return 'ran'
				},
			},
			{ defineProperty: (): boolean => false },
		)
		const refusal = captureContractError(() => pinMembers(blocked, 'Other'))

		expect(refusal.code).toBe('structure')
		expect(refusal.message).toBe('Other: a prototype member could not be pinned')
	})

	it('pins an accessor without replacing it with undefined', () => {
		// Asking for `writable` on a getter silently converts it into a data
		// property holding `undefined` — a pin that deletes the member it was
		// protecting. `ShapeValidator.prototype.expansion` is the live case.
		class Counted {
			get count(): number {
				return 7
			}
		}
		pinMembers(Counted.prototype, 'Counted')
		const descriptor = Object.getOwnPropertyDescriptor(Counted.prototype, 'count')

		expect(typeof descriptor?.get).toBe('function')
		expect(descriptor?.configurable).toBe(false)
		expect(new Counted().count).toBe(7)
		expect(new ShapeValidator({ category: 'string' }).expansion).toBeUndefined()
	})

	it('leaves no exported class prototype member writable', () => {
		for (const owner of [ContractError, JSONCloner, SchemaCloner, ShapeCloner, ShapeValidator]) {
			for (const key of Object.getOwnPropertyNames(owner.prototype)) {
				const descriptor = Object.getOwnPropertyDescriptor(owner.prototype, key)
				expect(descriptor?.configurable, `${owner.name}.prototype.${key}`).toBe(false)
				// A data member is pinned non-writable; an accessor has no `writable` to
				// pin and must instead still answer through its own getter.
				const data = descriptor !== undefined && 'value' in descriptor
				expect(
					data ? descriptor?.writable === false : typeof descriptor?.get === 'function',
					`${owner.name}.prototype.${key}`,
				).toBe(true)
			}
		}
	})
})

describe('matchesJSONValue — an iterative verdict (H9)', () => {
	it('answers the same for one document however deep the caller already is', () => {
		// It used to recurse, so V8's remaining stack decided the answer instead of
		// the value: a strictly shallower document evaluated `false` moments after a
		// deeper one evaluated `true`, and `parseJSONValue` republished the
		// resulting `RangeError` as an unreadability refusal.
		const payload = Array.from({ length: 20_000 }).reduce<unknown>((child) => ({ a: child }), 1)

		expect(matchesJSONValue(payload, new WeakSet())).toBe(true)
		expect(isJSONValue(payload)).toBe(true)
		expect(parseJSONValue(payload)).toBe(payload)

		// The same document reached from inside a deep walk of its own answers
		// identically — the verdict is a function of the value, not of the frame.
		const nested = Array.from({ length: 20_000 }).reduce<unknown>((child) => [child], payload)
		expect(matchesJSONValue(nested, new WeakSet())).toBe(true)

		// Controls: the walk still refuses honest invalidity and still refuses a
		// cycle, at depth.
		const invalid = Array.from({ length: 20_000 }).reduce<unknown>(
			(child) => ({ a: child }),
			Number.NaN,
		)
		expect(matchesJSONValue(invalid, new WeakSet())).toBe(false)
		expect(parseJSONValue(invalid)).toBeUndefined()

		const cyclic: Record<string, unknown> = {}
		cyclic.self = cyclic
		expect(matchesJSONValue(cyclic, new WeakSet())).toBe(false)

		// A shared alias off the active path is still legal, which is the property
		// the ancestor set exists to preserve.
		const shared = { value: 1 }
		expect(matchesJSONValue({ a: shared, b: shared }, new WeakSet())).toBe(true)

		// The bounded pair beside it is unchanged, so the two remain distinct doors.
		expect(matchesJSONDepth(payload)).toBe(false)
		expect(isBoundedJSONValue(payload)).toBe(false)
	})
})

describe('shapeToKind — declared return type (H9)', () => {
	it('refuses an unrecognized discriminant rather than answering undefined', () => {
		// Declared and documented as `shape -> FaultKind`, non-optional; the switch
		// had no default and fell off its end for a hand-authored node. The node is
		// built as a real declaration and then corrupted reflectively, because a
		// type assertion would have made the input the type system's problem rather
		// than the switch's.
		const corrupt: ContractShape = { category: 'string' }
		Reflect.set(corrupt, 'category', 'not-a-real-category')
		const error = captureContractError(() => shapeToKind(corrupt))
		expect(error.code).toBe('structure')
		expect(error.message).toBe('shapeToKind: shape could not be read')

		// Controls: every recognized discriminant still projects.
		expect(shapeToKind(stringShape())).toBe('string')
		expect(shapeToKind(integerShape())).toBe('integer')
		expect(shapeToKind(optionalShape(stringShape()))).toBe('string')
	})
})

describe('buildStringFaults', () => {
	it('reports min, max, and pattern in declaration order', () => {
		// All three cannot be violated by one length, so the order is proven in two
		// halves that overlap on `pattern`.
		const short: StringShape = { category: 'string', min: 4, pattern: /^[0-9]+$/ }
		expect(faultsToConstraints(buildStringFaults(short, 'ab', []))).toEqual(['min', 'pattern'])

		const long: StringShape = { category: 'string', max: 2, pattern: /^[0-9]+$/ }
		expect(faultsToConstraints(buildStringFaults(long, 'abcd', []))).toEqual(['max', 'pattern'])
	})

	it('treats both bounds as inclusive and previews the offending value', () => {
		const bounded: StringShape = { category: 'string', min: 2, max: 4 }
		expect(buildStringFaults(bounded, 'ab', [])).toEqual([])
		expect(buildStringFaults(bounded, 'abcd', [])).toEqual([])
		expect(buildStringFaults(bounded, 'a', [])).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'string',
				constraint: 'min',
				limit: 2,
				received: '"a"',
			},
		])
		expect(buildStringFaults(bounded, 'abcde', [])).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'string',
				constraint: 'max',
				limit: 4,
				received: '"abcde"',
			},
		])
	})

	it('carries the pattern source as the limit and roots faults at the given path', () => {
		const shape: StringShape = { category: 'string', pattern: /^[a-z]+$/ }
		expect(buildStringFaults(shape, 'A1', ['properties', 'name'])).toEqual([
			{
				reason: 'constraint',
				path: ['properties', 'name'],
				expected: 'string',
				constraint: 'pattern',
				limit: '^[a-z]+$',
				received: '"A1"',
			},
		])
	})

	it('applies a stateful pattern statelessly and never moves the caller lastIndex', () => {
		// `g` makes `exec` advance `lastIndex`, so a door reusing the caller's own
		// regex answers differently on the second call for the same value. The owned
		// rebuild strips it; the controls below prove the flag was really set.
		const pattern = /^[a-z]+$/g
		const shape: StringShape = { category: 'string', pattern }
		expect(buildStringFaults(shape, 'abc', [])).toEqual([])
		expect(buildStringFaults(shape, 'abc', [])).toEqual([])
		expect(pattern.lastIndex).toBe(0)
		expect(pattern.global).toBe(true)
	})

	it('reports the same faults from a supplied rebuild as from the shape itself', () => {
		// A contradictory declaration is the only one a single length can violate on
		// every axis at once, so it is what pins the whole order in one report.
		const shape: StringShape = { category: 'string', min: 4, max: 2, pattern: /^[0-9]+$/ }
		const supplied = buildStringFaults(shape, 'abc', ['items'], readPattern(/^[0-9]+$/))

		expect(supplied).toEqual([
			{
				reason: 'constraint',
				path: ['items'],
				expected: 'string',
				constraint: 'min',
				limit: 4,
				received: '"abc"',
			},
			{
				reason: 'constraint',
				path: ['items'],
				expected: 'string',
				constraint: 'max',
				limit: 2,
				received: '"abc"',
			},
			{
				reason: 'constraint',
				path: ['items'],
				expected: 'string',
				constraint: 'pattern',
				limit: '^[0-9]+$',
				received: '"abc"',
			},
		])
		expect(buildStringFaults(shape, 'abc', ['items'])).toEqual(supplied)
	})

	it("applies the supplied pattern rather than the shape's own to decide the match", () => {
		const shape: StringShape = { category: 'string', pattern: /^a$/ }
		expect(buildStringFaults(shape, 'b', [], readPattern(/^b$/))).toEqual([])

		// Control: the same value against the same shape without the supplied
		// rebuild does fault, so the preceding empty report is the argument being
		// applied rather than a value that was never checked at all.
		expect(faultsToConstraints(buildStringFaults(shape, 'b', []))).toEqual(['pattern'])
	})

	it('answers repeatedly from one rebuild of a global caller pattern without moving lastIndex', () => {
		// The rebuild is what a caller holding one shape for many values supplies
		// once, so it has to be reusable: `g` on the caller's own object advances
		// `lastIndex` per `exec`, and stripping it is what makes a single shared
		// pattern answer the same way on every call.
		const caller = /^[a-z]+$/g
		const shape: StringShape = { category: 'string', pattern: /^[a-z]+$/ }
		const stateless = readPattern(caller)

		expect(buildStringFaults(shape, 'abc', [], stateless)).toEqual([])
		expect(buildStringFaults(shape, 'abc', [], stateless)).toEqual([])
		expect(buildStringFaults(shape, 'ABC', [], stateless)).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'string',
				constraint: 'pattern',
				limit: '^[a-z]+$',
				received: '"ABC"',
			},
		])
		expect(buildStringFaults(shape, 'abc', [], stateless)).toEqual([])
		expect(caller.lastIndex).toBe(0)
		expect(stateless.lastIndex).toBe(0)
		// Controls: the caller really carried `g`, and the rebuild really dropped it.
		expect(caller.global).toBe(true)
		expect(stateless.global).toBe(false)
	})

	it("reads a hand-rolled shape's pattern accessor twice per call when the shape declares one, for the presence test and for the rebuild that names the limit", () => {
		// A hand-rolled declaration is what can count the reads at all: the
		// package's own clone answers with a fresh frozen `RegExp` per read, and a
		// plain literal observes nothing. The accessor answers with the same
		// pattern every time, so a differing read count is the only thing this can
		// report.
		const reads = new ObservationCounter()
		const shape: StringShape = Object.freeze({
			category: 'string',
			get pattern() {
				reads.increment()
				return /^[0-9]+$/
			},
		})
		const first = buildStringFaults(shape, 'abc', [])

		expect(first).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'string',
				constraint: 'pattern',
				limit: '^[0-9]+$',
				received: '"abc"',
			},
		])
		// The rebuild that applied the pattern is also what the `limit` text is
		// read from, so the accessor answers one read for it and one for the
		// presence test that decides whether a pattern was declared at all.
		expect(reads.value).toBe(2)

		expect(buildStringFaults(shape, 'abc', [])).toEqual(first)
		expect(reads.value).toBe(4)
	})

	it('answers from a supplied rebuild without asking the shape for its pattern', () => {
		// A counting accessor is the only instrument that separates applying the
		// supplied rebuild from rebuilding out of the shape regardless: the reports
		// are identical either way, so only the read count binds the promise.
		const reads = new ObservationCounter()
		const shape: StringShape = Object.freeze({
			category: 'string',
			get pattern() {
				reads.increment()
				return /^[0-9]+$/
			},
		})
		const supplied = buildStringFaults(shape, 'abc', [], readPattern(/^[0-9]+$/))

		expect(supplied).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'string',
				constraint: 'pattern',
				limit: '^[0-9]+$',
				received: '"abc"',
			},
		])
		expect(reads.value).toBe(0)

		// Control: the omitted form asks the same accessor, so a count that stayed
		// at zero is the supplied rebuild being applied rather than an accessor
		// that cannot count.
		expect(buildStringFaults(shape, 'abc', [])).toEqual(supplied)
		expect(reads.value).toBe(2)
	})

	it('returns a fresh array per call and mutates neither the shape nor the path', () => {
		const path = ['items']
		const shape: StringShape = { category: 'string', min: 3 }
		const first = buildStringFaults(shape, 'a', path)
		const second = buildStringFaults(shape, 'a', path)

		expect(first).not.toBe(second)
		expect(first).toEqual(second)
		expect(path).toEqual(['items'])
		expect(shape).toEqual({ category: 'string', min: 3 })
		expect(buildStringFaults(shape, 'abc', [])).not.toBe(buildStringFaults(shape, 'abc', []))
	})

	it('refuses a shape it cannot read instead of publishing the host failure', () => {
		// A public export takes whatever a `StringShape` annotation vouched for, and
		// TypeScript vouches for a shape parsed out of a document exactly as loudly
		// as for one a builder made. The compiled doors gate a non-`RegExp` pattern
		// and a non-finite bound long before this helper sees them, so the package's
		// own path never arrives here off-domain — but the door is published, and a
		// published door that leaks a raw host value falsifies the promise its
		// sibling `shapeToKind` states for this whole module.
		const disguised = captureContractError(() =>
			buildStringFaults({ category: 'string', pattern: new Proxy(/^a+$/, {}) }, 'abc', []),
		)
		expect(disguised.code).toBe('structure')
		expect(disguised.message).toBe('buildStringFaults: shape could not be read')

		const hostile: StringShape = { category: 'string' }
		Object.defineProperty(hostile, 'min', {
			get: throwSentinel(new Error('boom')),
			enumerable: true,
		})
		const unreadable = captureContractError(() => buildStringFaults(hostile, 'abc', []))
		expect(unreadable.code).toBe('structure')
		expect(unreadable.message).toBe('buildStringFaults: shape could not be read')
		expect(unreadable.cause).toBeInstanceOf(Error)

		// Control: the honest shape beside it still reports, so the boundary refuses
		// the unreadable declaration rather than swallowing every answer.
		expect(
			faultsToConstraints(buildStringFaults({ category: 'string', min: 4 }, 'ab', [])),
		).toEqual(['min'])
	})
})

describe('buildNumberFaults', () => {
	it('reports integer, min, and max in declaration order', () => {
		const shape: NumberShape = { category: 'number', integer: true, min: 10, max: 1 }
		expect(faultsToConstraints(buildNumberFaults(shape, 5.5, []))).toEqual([
			'integer',
			'min',
			'max',
		])
	})

	it('names the declared kind rather than the value kind', () => {
		expect(buildNumberFaults({ category: 'number', integer: true, min: 1 }, 0, [])).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'integer',
				constraint: 'min',
				limit: 1,
				received: '0',
			},
		])
		expect(buildNumberFaults({ category: 'number', min: 1 }, 0, [])).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'number',
				constraint: 'min',
				limit: 1,
				received: '0',
			},
		])
	})

	it('treats both bounds as inclusive and accepts a whole-valued float as an integer', () => {
		const bounded: NumberShape = { category: 'number', min: -1, max: 1 }
		expect(buildNumberFaults(bounded, -1, [])).toEqual([])
		expect(buildNumberFaults(bounded, 1, [])).toEqual([])
		expect(faultsToConstraints(buildNumberFaults(bounded, -1.5, []))).toEqual(['min'])
		// Negative zero satisfies both bounds exactly as positive zero does, and
		// `Number.isInteger(-0)` is true, so the signed zero faults at neither gate.
		expect(buildNumberFaults({ category: 'number', integer: true }, -0, [])).toEqual([])
		expect(buildNumberFaults({ category: 'number', integer: true }, 2.0, [])).toEqual([])
	})

	it('returns a fresh array per call and mutates neither the shape nor the path', () => {
		const path = ['properties', 'age']
		const shape: NumberShape = { category: 'number', max: 1 }
		const first = buildNumberFaults(shape, 2, path)
		const second = buildNumberFaults(shape, 2, path)

		expect(first).not.toBe(second)
		expect(first).toEqual(second)
		expect(path).toEqual(['properties', 'age'])
		expect(shape).toEqual({ category: 'number', max: 1 })
	})

	it('refuses a shape it cannot read instead of publishing the host failure', () => {
		const hostile: NumberShape = { category: 'number' }
		Object.defineProperty(hostile, 'min', {
			get: throwSentinel(new Error('boom')),
			enumerable: true,
		})
		const error = captureContractError(() => buildNumberFaults(hostile, 3, []))
		expect(error.code).toBe('structure')
		expect(error.message).toBe('buildNumberFaults: shape could not be read')
		expect(error.cause).toBeInstanceOf(Error)

		// Control: the honest shape beside it still reports.
		expect(faultsToConstraints(buildNumberFaults({ category: 'number', min: 4 }, 3, []))).toEqual([
			'min',
		])
	})
})

describe('buildArrayFaults', () => {
	it('reports min then max against the observed length', () => {
		const shape: ArrayShape = { category: 'array', items: { category: 'string' }, min: 2, max: 3 }
		expect(buildArrayFaults(shape, 2, [])).toEqual([])
		expect(buildArrayFaults(shape, 3, [])).toEqual([])
		expect(buildArrayFaults(shape, 1, [])).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'array',
				constraint: 'min',
				limit: 2,
				received: '1',
			},
		])
		expect(buildArrayFaults(shape, 4, [])).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'array',
				constraint: 'max',
				limit: 3,
				received: '4',
			},
		])
	})

	it('reports the length it was handed rather than re-reading any value', () => {
		// Both doors read their entries once through `readArrayEntries`; the count
		// reported here is that read's count, so a value whose `length` moved between
		// reads cannot make the diagnostic disagree with the walk that produced it.
		const shape: ArrayShape = { category: 'array', items: { category: 'string' }, min: 5 }
		expect(buildArrayFaults(shape, 0, ['items'])).toEqual([
			{
				reason: 'constraint',
				path: ['items'],
				expected: 'array',
				constraint: 'min',
				limit: 5,
				received: '0',
			},
		])
	})

	it('returns a fresh array per call and mutates neither the shape nor the path', () => {
		const path = ['0']
		const shape: ArrayShape = { category: 'array', items: { category: 'string' }, min: 1 }
		const first = buildArrayFaults(shape, 0, path)
		const second = buildArrayFaults(shape, 0, path)

		expect(first).not.toBe(second)
		expect(first).toEqual(second)
		expect(path).toEqual(['0'])
		expect(shape).toEqual({ category: 'array', items: { category: 'string' }, min: 1 })
	})

	it('refuses a shape it cannot read instead of publishing the host failure', () => {
		const hostile: ArrayShape = { category: 'array', items: { category: 'string' } }
		Object.defineProperty(hostile, 'min', {
			get: throwSentinel(new Error('boom')),
			enumerable: true,
		})
		const error = captureContractError(() => buildArrayFaults(hostile, 3, []))
		expect(error.code).toBe('structure')
		expect(error.message).toBe('buildArrayFaults: shape could not be read')
		expect(error.cause).toBeInstanceOf(Error)

		// Control: the honest shape beside it still reports.
		expect(
			faultsToConstraints(
				buildArrayFaults({ category: 'array', items: { category: 'string' }, min: 4 }, 3, []),
			),
		).toEqual(['min'])
	})
})

describe('selectClosestFaults', () => {
	it('selects the shortest report by identity rather than by copy', () => {
		const wide = [buildTypeFault('string'), buildTypeFault('number')]
		const narrow = [buildTypeFault('number')]

		expect(selectClosestFaults([wide, narrow])).toBe(narrow)
		expect(selectClosestFaults([narrow, wide])).toBe(narrow)
	})

	it('keeps the earliest of equally short reports, so declaration order decides', () => {
		const first = [buildTypeFault('string')]
		const second = [buildTypeFault('number')]

		expect(selectClosestFaults([first, second])).toBe(first)
		expect(selectClosestFaults([second, first])).toBe(second)

		// An empty report is the shortest possible one, and the same rule applies.
		const empty: readonly Fault[] = []
		expect(selectClosestFaults([first, empty, []])).toBe(empty)
	})

	it('answers a frozen empty collection when there is no report at all', () => {
		const none = selectClosestFaults([])

		expect(none).toEqual([])
		expect(Object.isFrozen(none)).toBe(true)
		// Fresh per call, so no two callers share one published collection.
		expect(none).not.toBe(selectClosestFaults([]))
	})

	it('mutates neither the outer list nor any report it inspected', () => {
		const wide = [buildTypeFault('string'), buildTypeFault('number')]
		const narrow = [buildTypeFault('number')]
		const reports = [wide, narrow]

		selectClosestFaults(reports)

		expect(reports).toEqual([wide, narrow])
		expect(wide.length).toBe(2)
		expect(narrow.length).toBe(1)
	})
})

describe('the shared fault helpers are the reporter and auditor rule (R6-A)', () => {
	it('gives explain and audit the same string faults, in the helper order', () => {
		const shape = stringShape({ min: 4, pattern: /^[0-9]+$/ })
		const contract = createContract(shape)
		const expected = buildStringFaults(shape, 'ab', [])

		expect(faultsToConstraints(expected)).toEqual(['min', 'pattern'])
		expect(contract.explain('ab')).toEqual(expected)
		expect(contract.audit('ab')).toEqual(expected)
	})

	it('gives explain and audit the same number faults, in the helper order', () => {
		const shape = integerShape({ min: 10 })
		const contract = createContract(shape)
		const expected = buildNumberFaults(shape, 5.5, [])

		expect(faultsToConstraints(expected)).toEqual(['integer', 'min'])
		expect(contract.explain(5.5)).toEqual(expected)
		expect(contract.audit(5.5)).toEqual(expected)
	})

	it('gives explain and audit the same array length faults', () => {
		const shape = arrayShape(stringShape(), { min: 2 })
		const contract = createContract(shape)
		const expected = buildArrayFaults(shape, 1, [])

		expect(expected.length).toBe(1)
		expect(contract.explain(['a'])).toEqual(expected)
		expect(contract.audit(['a'])).toEqual(expected)
	})

	it('gives explain and audit the same closest variant, chosen earliest-shortest', () => {
		// The object variant faults once for the missing key and the array variant
		// faults once for the type, so both reports are length 1 and the EARLIER
		// variant supplies the summary's tail.
		const object = objectShape({ name: stringShape() })
		const list = arrayShape(stringShape())
		const shape = unionShape(object, list)
		const contract = createContract(shape)

		const explained = contract.explain({})
		expect(explained[0]).toEqual({ reason: 'variant', path: [], variants: 2 })
		expect(explained.slice(1)).toEqual(
			selectClosestFaults([compileReporter(object, {}), compileReporter(list, {})]),
		)
		expect(explained.slice(1)).toEqual(compileReporter(object, {}))

		const audited = contract.audit({})
		expect(audited[0]).toEqual({ reason: 'variant', path: [], variants: 2 })
		expect(audited.slice(1)).toEqual(
			selectClosestFaults([compileAuditor(object, {}), compileAuditor(list, {})]),
		)
	})
})

describe('refuseExpansion', () => {
	it('refuses an absent measurement rather than reading it as a small one', () => {
		// `undefined` reaches here only when the pass that was to measure the graph
		// did not, so admitting it would report the node bound as satisfied by a
		// count nobody took.
		const error = captureContractError(() => refuseExpansion(undefined))

		expect(error.code).toBe('structure')
		expect(error.message).toBe('validateShape: a validated shape measured no expansion')
		expect(error.context).toEqual({ path: [] })
	})

	it('accepts a count at the limit and refuses the first count past it', () => {
		expect(() => refuseExpansion(0)).not.toThrow()
		expect(() => refuseExpansion(COMPILE_NODE_LIMIT)).not.toThrow()

		const error = captureContractError(() => refuseExpansion(COMPILE_NODE_LIMIT + 1))

		expect(error.code).toBe('expansion')
		expect(error.message).toBe('validateShape: a shape expands past the compilation node limit')
		expect(error.context).toEqual({
			path: [],
			limit: COMPILE_NODE_LIMIT,
			received: String(COMPILE_NODE_LIMIT + 1),
		})
		expect(Object.hasOwn(error, 'cause')).toBe(false)
	})

	it('publishes one refusal for both boundaries that apply the bound', () => {
		// The eager function and the lazy compiler reach the same rule, so a
		// declaration past the cap must be refused with the identical error at both
		// — one message, one code, one context, however the caller arrived.
		const refused = buildSharedDagShape(14)
		const eager = captureContractError(() => validateShape(refused))
		const lazy = captureContractError(() => new ContractCompiler(refused).schema)

		expect(lazy.message).toBe(eager.message)
		expect(lazy.code).toBe(eager.code)
		expect(lazy.context).toEqual(eager.context)
	})
})

describe('retainDepth', () => {
	it('creates one map per node and keeps every allowance recorded against it', () => {
		// The three depth-bounded walks answer one node once per remaining
		// allowance, so the node's map must be created on first sight and REUSED
		// afterwards. A get-or-create that rebuilt the map would silently drop the
		// earlier allowance and make a later call recompute what was already known.
		const memo = new WeakMap<object, Map<number, string>>()
		const first = {}
		const second = {}

		retainDepth(memo, first, 8, 'deep')
		const created = memo.get(first)
		retainDepth(memo, first, 4, 'shallow')

		expect(memo.get(first)).toBe(created)
		expect([...(memo.get(first) ?? [])]).toEqual([
			[8, 'deep'],
			[4, 'shallow'],
		])

		// Keyed by node identity: a second node gets its own map rather than
		// sharing the first node's answers.
		retainDepth(memo, second, 8, 'other')
		expect(memo.get(second)).not.toBe(created)
		expect(memo.get(second)?.get(8)).toBe('other')
		expect(memo.get(first)?.get(8)).toBe('deep')

		// Rewriting one allowance replaces that entry alone.
		retainDepth(memo, first, 8, 'again')
		expect(memo.get(first)?.get(8)).toBe('again')
		expect(memo.get(first)?.get(4)).toBe('shallow')
	})

	it('records through the captured members, so a replaced global cannot divert it', () => {
		// The memo is where a walk's already-published answer is stored, so a
		// caller who replaces `WeakMap.prototype.set` or `Map.prototype.set` must
		// not be able to decide what a later call replays.
		const memo = new WeakMap<object, Map<number, string>>()
		const node = {}

		// The answer is collected INSIDE the replacement window and asserted after
		// it: the assertion library keeps its own state in `WeakMap` and `Map`, so
		// an `expect` under a throwing prototype member reports on the harness
		// rather than on the subject.
		const outcome = replaceIntrinsic(WeakMap.prototype, 'set', throwSentinel('weakmap'), () =>
			replaceIntrinsic(Map.prototype, 'set', throwSentinel('map'), () =>
				attempt(() => retainDepth(memo, node, 2, 'captured')),
			),
		)

		expect(outcome.success).toBe(true)
		expect(memo.get(node)?.get(2)).toBe('captured')
	})
})

describe('readSampleMemo', () => {
	it('returns the memo it was given and refuses one whose collections are wrong', () => {
		const memo = buildSampleMemo()
		expect(readSampleMemo(memo, 'samplesToSchema')).toBe(memo)

		// Inside the rule: a record built by this module whose collection fields
		// are the wrong KIND. The refusal names the door the memo was read for and
		// points at the memo argument rather than at the samples beside it — the
		// whole reason the check exists rather than letting the traversal fail.
		const swappedRows = buildSampleMemo()
		Reflect.set(swappedRows, 'rows', new Map())
		const rows = captureContractError(() => readSampleMemo(swappedRows, 'samplesToSchema'))
		expect(rows.code).toBe('structure')
		expect(rows.message).toBe('samplesToSchema: memo must be a sample memo')
		expect(rows.context).toEqual({
			path: ['memo'],
			limit: 'SampleMemo',
			received: preview(swappedRows),
		})

		const swappedSchemas = buildSampleMemo()
		Reflect.set(swappedSchemas, 'schemas', new WeakMap())
		const schemas = captureContractError(() => readSampleMemo(swappedSchemas, 'compileSchema'))
		expect(schemas.code).toBe('structure')
		expect(schemas.message).toBe('compileSchema: memo must be a sample memo')
	})

	it('accepts a memo from outside the population buildSampleMemo produces', () => {
		// Control drawn from OUTSIDE the membership rule. Every case above is a
		// record this module built and then corrupted, so together they establish
		// only that the reader discriminates among its OWN records. The rule it
		// actually applies is structural, so a memo this package never built must
		// be accepted — and the class instance below is exactly that value.
		const foreign = new ClassSampleMemo()

		expect(isRecord(foreign)).toBe(false)
		expect(readSampleMemo(foreign, 'samplesToSchema')).toBe(foreign)

		// The pair that makes the acceptance mean something: the SAME class with
		// one collection swapped is refused, so the reader is applying the rule to
		// the value rather than letting every class instance past.
		const corrupt = new ClassSampleMemo()
		Reflect.set(corrupt, 'schemas', new WeakMap())
		expect(captureContractError(() => readSampleMemo(corrupt, 'samplesToSchema')).message).toBe(
			'samplesToSchema: memo must be a sample memo',
		)
	})
})
describe('indexed derivation helpers', () => {
	it('rereads an index bound lazily and preserves fractional bounds', () => {
		const bounds = [3, 2, 1]
		const indices = iterateIndices(() => bounds.shift() ?? 0)
		expect(indices.next()).toEqual({ done: false, value: 0 })
		expect(bounds).toEqual([2, 1])
		expect(indices.next()).toEqual({ done: false, value: 1 })
		expect(indices.next().done).toBe(true)
		expect(Array.from(iterateIndices(() => 2.5))).toEqual([0, 1, 2])
		expect(Array.from(iterateIndices(() => Number.NaN))).toEqual([])
	})

	it('encodes the valid prefix without reading a later member', () => {
		const members = Object.defineProperty([1, undefined, 2], '2', {
			get() {
				throw new Error('past the prefix')
			},
		})
		expect(Array.from(encodeParts(members, undefined, new WeakMap()))).toEqual(['1'])
		const child = {}
		const encodings = new WeakMap([[child, '{"owned":true}']])
		expect(Array.from(encodeParts([child], ['nested'], encodings))).toEqual([
			'"nested":{"owned":true}',
		])
	})

	it('keeps escaped tokens and surrogate pairs whole within a preview budget', () => {
		expect(previewParts('abc', 0, 2, false)).toEqual(['a', 'b', '…'])
		expect(previewParts('\n', 0, 1, true)).toEqual(['…'])
		expect(previewParts('\n', 0, 3, true)).toEqual(['\\n', '"'])
		expect(previewParts('😀', 0, 1, false)).toEqual(['…'])
		expect(previewParts('😀', 0, 2, false)).toEqual(['😀'])
	})

	it('closes a quoted source with its quote when the last token fills the width', () => {
		expect(previewParts('ab', 0, 2, true)).toEqual(['a', 'b', '"'])
		expect(previewParts('a\u2028', 0, 7, true)).toEqual(['a', '\\u2028', '"'])
		expect(previewParts('abc', 0, 2, true)).toEqual(['a', 'b', '…'])
	})

	it('uses own positions for duplicate and prototype-shaped names', () => {
		const positions = buildPositions(['id', '__proto__', 'id'])
		expect(Object.getPrototypeOf(positions)).toBeNull()
		expect(positions).toEqual({ id: 2, ['__proto__']: 1 })
		expect(readPresence(['id', '__proto__', 'missing'], positions)).toBe(6)
		expect(readPresence(['inherited'], Object.create({ inherited: 0 }))).toBe(0)
	})

	it('reads presence through captured dispatch while the array fold and iterator lie', () => {
		const positions = buildPositions(['id', 'name'])
		const sparse: string[] = []
		sparse[2] = 'name'
		const sentinel = Object.freeze({ stage: 'presence' })
		const masks = replaceIntrinsic(Array.prototype, 'reduce', throwSentinel(sentinel), () =>
			replaceIntrinsic(Array.prototype, Symbol.iterator, throwSentinel(sentinel), () => [
				readPresence(['name', 'extra', 'id'], positions),
				readPresence(sparse, positions),
				readPresence([], positions),
			]),
		)

		expect(masks).toEqual([3, 2, 0])
	})

	it('reads the length once and each present name once, in order, skipping a hole unread', () => {
		const reads = createRecorder<[key: string]>()
		const positions = buildPositions(['id', 'name'])
		const holed: string[] = ['id']
		holed[2] = 'name'
		const observed = new Proxy(holed, {
			get: (target, key, receiver) => {
				reads.handler(String(key))
				return Reflect.get(target, key, receiver)
			},
			has: (target, key) => {
				reads.handler(`has ${String(key)}`)
				return Reflect.has(target, key)
			},
		})

		expect(readPresence(observed, positions)).toBe(3)
		expect(reads.calls.map(([key]) => key)).toEqual(['length', 'has 0', '0', 'has 1', 'has 2', '2'])
		expect(readPresence(['name'], positions)).toBe(2)
		expect(readPresence(['missing'], positions)).toBe(0)
	})
})

describe('matchesStringLength', () => {
	it.each<readonly [string, string, number | undefined, number | undefined, boolean]>([
		['no bound on the empty string', '', undefined, undefined, true],
		['min above the empty string', '', 1, undefined, false],
		['min 1 on one unit', 'a', 1, undefined, true],
		['min 1 on one astral character', ASTRAL, 1, undefined, true],
		['min 2 on one astral character', ASTRAL, 2, undefined, false],
		['min 2 on two astral characters', `${ASTRAL}${ASTRAL}`, 2, undefined, true],
		['min 2 on an astral character and a unit', `${ASTRAL}b`, 2, undefined, true],
		['min 3 on two astral characters', `${ASTRAL}${ASTRAL}`, 3, undefined, false],
		['min 3 on three code points in five units', `${ASTRAL}${ASTRAL}b`, 3, undefined, true],
		['max 2 on two astral characters', `${ASTRAL}${ASTRAL}`, undefined, 2, true],
		['max 2 on three code points in five units', `${ASTRAL}${ASTRAL}b`, undefined, 2, false],
		['max 1 on an astral character and a unit', `${ASTRAL}b`, undefined, 1, false],
		['max 1 on one astral character', ASTRAL, undefined, 1, true],
		['max 1 on two units', 'ab', undefined, 1, false],
		['max 2 on two units', 'ab', undefined, 2, true],
		['max 0 on the empty string', '', undefined, 0, true],
		['max 0 on one astral character', ASTRAL, undefined, 0, false],
		['a lone high surrogate', '\uD83D', 1, 1, true],
		['two lone high surrogates', '\uD83D\uD83D', 2, 2, true],
		['a low surrogate before a high one', '\uDE00\uD83D', 2, 2, true],
		['a pair then a lone low surrogate', '😀\uDE00', 2, 2, true],
		['both bounds on two astral characters', `${ASTRAL}${ASTRAL}`, 2, 2, true],
		['both bounds past the upper one', `${ASTRAL}${ASTRAL}`, 1, 1, false],
	])('answers for %s', (_label, value, min, max, expected) => {
		expect(matchesStringLength(value, min, max)).toBe(expected)
	})

	it('agrees with the count a string iterator reports', () => {
		const samples = Array.from({ length: 256 }, (_entry, seed) => buildSurrogateText(seed))
		const disagreements = samples.flatMap((text) => {
			const points = Array.from(text).length
			return [0, 1, 2, 3, 4, 5, 6, 8, 16].flatMap((bound) => [
				...(matchesStringLength(text, bound, undefined) === points >= bound
					? []
					: [`min ${String(bound)}`]),
				...(matchesStringLength(text, undefined, bound) === points <= bound
					? []
					: [`max ${String(bound)}`]),
				...(matchesStringLength(text, bound, bound) === (points === bound)
					? []
					: [`both ${String(bound)}`]),
			])
		})

		expect(disagreements).toEqual([])
	})

	it('reads no string member a caller can replace', () => {
		const answer = replaceIntrinsic(String.prototype, 'charCodeAt', throwReplacement, () =>
			replaceIntrinsic(String.prototype, 'codePointAt', throwReplacement, () =>
				replaceStringIterator(throwReplacement, () =>
					matchesStringLength(`${ASTRAL}${ASTRAL}`, undefined, 2),
				),
			),
		)

		expect(answer).toBe(true)
	})

	it('reports code points through the string fault builder', () => {
		const shape: StringShape = { category: 'string', min: 2, max: 2 }

		expect(buildStringFaults(shape, `${ASTRAL}${ASTRAL}`, [])).toEqual([])
		expect(buildStringFaults(shape, ASTRAL, []).map((fault) => fault.reason)).toEqual([
			'constraint',
		])
		expect(
			buildStringFaults(shape, `${ASTRAL}a${ASTRAL}`, []).map((fault) => fault.reason),
		).toEqual(['constraint'])
	})

	it('keeps a fractional bound exact', () => {
		expect(matchesStringLength(ASTRAL, 1.5, undefined)).toBe(false)
		expect(matchesStringLength('ab', 1.5, undefined)).toBe(true)
		expect(matchesStringLength('ab', undefined, 1.5)).toBe(false)
		expect(matchesStringLength(ASTRAL, undefined, 1.5)).toBe(true)
	})
})

describe('computeSurrogatePairs', () => {
	it.each<readonly [string, string, number, number]>([
		['no pair', 'abc', 8, 0],
		['the empty string', '', 8, 0],
		['every pair under the limit', `${ASTRAL}a${ASTRAL}`, 8, 2],
		['a lone high surrogate', '\uD83Da', 8, 0],
		['a lone low surrogate', '\uDE00a', 8, 0],
		['two high surrogates before a low', '\uD83D😀', 8, 1],
		['a pair then a lone low surrogate', '😀\uDE00', 8, 1],
		['a limit below the pairs', `${ASTRAL}${ASTRAL}${ASTRAL}${ASTRAL}`, 2, 2],
		['a limit at the pairs', `${ASTRAL}${ASTRAL}`, 2, 2],
		['a limit of zero', ASTRAL, 0, 0],
		['a negative limit', ASTRAL, -1, 0],
	])('answers for %s', (_label, value, limit, expected) => {
		expect(computeSurrogatePairs(value, limit)).toBe(expected)
	})

	it('agrees with a string iterator over surrogate text', () => {
		const samples = Array.from({ length: 256 }, (_entry, seed) => buildSurrogateText(seed))
		const wrong = samples.filter(
			(text) => text.length - computeSurrogatePairs(text, text.length) !== Array.from(text).length,
		)

		expect(wrong).toEqual([])
	})

	it('holds no state between two calls', () => {
		const value = `${ASTRAL}${ASTRAL}`

		expect(computeSurrogatePairs(value, 1)).toBe(1)
		expect(computeSurrogatePairs(value, 8)).toBe(2)
	})
})

describe('matchesExactKeys', () => {
	it.each<readonly [string, object, readonly string[], readonly string[], boolean]>([
		['every required key', { a: 1, b: 2 }, ['a', 'b'], [], true],
		['no keys at all', {}, [], [], true],
		['an optional key held', { a: 1, b: 2 }, ['a'], ['b'], true],
		['an optional key left out', { a: 1 }, ['a'], ['b'], true],
		['a required key absent', { b: 2 }, ['a'], ['b'], false],
		['a stray key', { a: 1, c: 3 }, ['a'], ['b'], false],
		['an inherited required key', Object.create({ a: 1 }), ['a'], [], false],
		['a symbol key', { a: 1, [Symbol.iterator]: 1 }, ['a'], [], false],
		[
			'a key that is not enumerable',
			Object.defineProperty({ a: 1 }, 'hidden', { value: 1 }),
			['a'],
			[],
			false,
		],
	])('answers for %s', (_label, value, required, optional, answer) => {
		expect(matchesExactKeys(value, required, optional)).toBe(answer)
	})
})

describe('matchesLosslessRepair', () => {
	const number = { reason: 'type', path: ['a'], expected: 'number', received: '' } as const
	const integer = { reason: 'type', path: ['a'], expected: 'integer', received: '' } as const
	const literal = { reason: 'type', path: ['a'], expected: 'literal', received: '' } as const
	const boolean = { reason: 'type', path: ['a'], expected: 'boolean', received: '' } as const
	const string = { reason: 'type', path: ['a'], expected: 'string', received: '' } as const

	it.each<readonly [string, unknown, boolean]>([
		['30', 30, true],
		[' 30 ', 30, true],
		['-1.5', -1.5, true],
		['30.0', 30, false],
		['1.500', 1.5, false],
		['007', 7, false],
		['0x10', 16, false],
		['1e3', 1000, false],
		['+5', 5, false],
		['.5', 0.5, false],
		['-0', -0, false],
		['9007199254740993', 9007199254740992, false],
		['1e-400', 0, false],
	])('reads the number from %j as %j: %j', (input, parsed, lossless) => {
		expect(matchesLosslessRepair(number, { a: input }, { a: parsed })).toBe(lossless)
		expect(matchesLosslessRepair(integer, { a: input }, { a: parsed })).toBe(lossless)
	})

	it.each<readonly [unknown, boolean, boolean]>([
		['true', true, true],
		['false', false, true],
		['1', true, false],
		['0', false, false],
		[1, true, false],
		[0, false, false],
		[' true ', true, false],
	])('reads the boolean from %j: %j, %j', (input, parsed, lossless) => {
		expect(matchesLosslessRepair(boolean, { a: input }, { a: parsed })).toBe(lossless)
	})

	it.each<readonly [unknown, unknown, boolean]>([
		[' CA ', 'CA', true],
		['CA', 'CA', true],
		['5', 5, true],
		[' true ', true, true],
		['5.0', 5, false],
		[5, 5, false],
		[5, '5', false],
	])('reads the literal from %j as %j: %j', (input, parsed, lossless) => {
		expect(matchesLosslessRepair(literal, { a: input }, { a: parsed })).toBe(lossless)
	})

	it.each<readonly [unknown, boolean]>([
		[5, true],
		[1.5, true],
		[-0, false],
		[true, false],
		[null, false],
		[Number.NaN, false],
		[Number.POSITIVE_INFINITY, false],
	])('reads the string from %j: %j', (input, lossless) => {
		expect(matchesLosslessRepair(string, { a: input }, { a: String(input) })).toBe(lossless)
	})

	it.each<readonly [string, AuditFault]>([
		['an undeclared key', { reason: 'extra', path: 'a' }],
		['a missing key', { reason: 'missing', path: 'a', expected: 'number' }],
		[
			'a bound',
			{ reason: 'constraint', path: 'a', expected: 'number', constraint: 'min', received: '' },
		],
		['a union', { reason: 'variant', path: 'a', variants: 2 }],
		['a oneOf', { reason: 'oneOf', path: 'a', matched: 0 }],
		['a json kind', { reason: 'type', path: 'a', expected: 'json', received: '' }],
		['a shape kind', { reason: 'type', path: 'a', expected: 'shape', received: '' }],
		['an object kind', { reason: 'type', path: 'a', expected: 'object', received: '' }],
		['an array kind', { reason: 'type', path: 'a', expected: 'array', received: '' }],
		['a null kind', { reason: 'type', path: 'a', expected: 'null', received: '' }],
	])('refuses %s, which is no repair', (_label, fault) => {
		expect(matchesLosslessRepair(fault, { a: '1' }, { a: 1 })).toBe(false)
	})

	it('refuses a repair parse did not make, and a parsed value with no literal form', () => {
		expect(matchesLosslessRepair(number, { a: '30' }, {})).toBe(false)
		expect(matchesLosslessRepair(number, { a: 30 }, { a: 30 })).toBe(false)
		expect(matchesLosslessRepair(literal, { a: '[object Object]' }, { a: {} })).toBe(false)
		expect(matchesLosslessRepair(number, 5, 5)).toBe(false)
	})

	it('reads a nested, an array, and a root path, from one audit', () => {
		const shape = objectShape({
			flat: numberShape(),
			nested: objectShape({ deep: integerShape() }),
			list: arrayShape(booleanShape()),
		})
		const contract = createContract(shape)
		const input = { flat: ' 1 ', nested: { deep: '2.0' }, list: ['true', '1'] }
		const parsed = contract.parse(input)
		const repairs = contract.audit(input).map((fault) => ({
			path: fault.path,
			lossless: matchesLosslessRepair(fault, input, parsed),
		}))

		expect(repairs).toEqual([
			{ path: ['flat'], lossless: true },
			{ path: ['nested', 'deep'], lossless: false },
			{ path: ['list', '0'], lossless: true },
			{ path: ['list', '1'], lossless: false },
		])
		const root = createContract(numberShape())

		expect(root.audit('30').map((fault) => matchesLosslessRepair(fault, '30', 30))).toEqual([true])
		expect(root.audit('30.0').map((fault) => matchesLosslessRepair(fault, '30.0', 30))).toEqual([
			false,
		])
		const list = createContract(arrayShape(numberShape()))

		expect(list.audit(['7']).map((fault) => matchesLosslessRepair(fault, ['7'], [7]))).toEqual([
			true,
		])
	})

	it('reads a repair inside the arm a union named', () => {
		const contract = createContract(
			unionShape(
				objectShape({ operation: literalShape(['find']), limit: integerShape() }),
				objectShape({ operation: literalShape(['read']), id: stringShape() }),
			),
		)
		const clean = { operation: 'find', limit: '5' }
		const lossy = { operation: 'find', limit: '5.0' }

		expect(
			contract
				.audit(clean)
				.map((fault) => matchesLosslessRepair(fault, clean, contract.parse(clean))),
		).toEqual([true])
		expect(
			contract
				.audit(lossy)
				.map((fault) => matchesLosslessRepair(fault, lossy, contract.parse(lossy))),
		).toEqual([false])
	})

	it('reads an own accessor as a value, and survives a hostile read', () => {
		const accessor = Object.defineProperty({}, 'a', { get: () => '30', enumerable: true })
		const hostile = new Proxy(
			{},
			{
				getOwnPropertyDescriptor() {
					throw new Error('hostile')
				},
			},
		)

		expect(matchesLosslessRepair(number, hostile, { a: 30 })).toBe(false)
		expect(matchesLosslessRepair(number, { a: '30' }, hostile)).toBe(false)
		expect(matchesLosslessRepair(number, accessor, { a: 30 })).toBe(true)
	})
})

describe('extractPath', () => {
	it('reads an array path as it is and a string path as one segment', () => {
		expect(extractPath({ reason: 'extra', path: ['a', 'b'] })).toEqual(['a', 'b'])
		expect(extractPath({ reason: 'extra', path: 'a' })).toEqual(['a'])
		expect(extractPath({ reason: 'extra', path: [] })).toEqual([])
	})
})

describe('extractForms', () => {
	it('lists a schema, then the arms of its union, and nothing for no schema', () => {
		const object = { type: 'object' } as const
		const nullable = { anyOf: [object, { type: 'null' }] } as const

		expect(extractForms(object)).toEqual([object])
		expect(extractForms(nullable)).toEqual([nullable, object, { type: 'null' }])
		expect(extractForms(undefined)).toEqual([])
	})

	it('keeps the schema when its anyOf is not an array', () => {
		const schema: JSONSchema = { enum: ['x'] }
		Reflect.set(schema, 'anyOf', {})

		expect(extractForms(schema)).toEqual([schema])
		expect(
			describeFaults([{ reason: 'missing', path: [], expected: 'literal' }], schema).split('\n')[0],
		).toBe('value: missing; expected literal; send one of "x"')
	})
})

describe('truncateFaultText', () => {
	it('floors a fractional budget before it cuts', () => {
		expect(door.truncateFaultText('abcdefgh', 4.5)).toBe('abc…')
		expect(door.truncateFaultText('a\u{1F600}z', 3.5)).toBe('a…')
	})
})

describe('extractSchema', () => {
	const leaf = { type: 'number' } as const
	const closed = { type: 'object', properties: { leaf } } as const

	it('walks properties, items, record values, and the arms of a union', () => {
		expect(extractSchema(closed, [])).toBe(closed)
		expect(extractSchema(closed, ['leaf'])).toBe(leaf)
		expect(extractSchema({ type: 'array', items: closed }, ['3', 'leaf'])).toBe(leaf)
		expect(extractSchema({ type: 'object', additionalProperties: closed }, ['any', 'leaf'])).toBe(
			leaf,
		)
		expect(extractSchema({ anyOf: [closed, { type: 'null' }] }, ['leaf'])).toBe(leaf)
	})

	it('returns undefined past what the schema declares, without reading the prototype', () => {
		expect(extractSchema(closed, ['absent'])).toBeUndefined()
		expect(extractSchema(closed, ['leaf', 'absent'])).toBeUndefined()
		expect(extractSchema(closed, ['constructor'])).toBeUndefined()
		expect(extractSchema(closed, ['__proto__'])).toBeUndefined()
	})

	it('stops on a union that nests itself, because each step takes a key', () => {
		const cycle: { anyOf: unknown[] } = { anyOf: [] }
		cycle.anyOf.push(cycle)

		expect(Reflect.apply(extractSchema, undefined, [cycle, ['a', 'b']])).toBeUndefined()
	})
})

describe('renderPath', () => {
	it('joins plain identifiers and renders a root as empty', () => {
		expect(renderPath(['profile', 'age', '0'])).toBe('profile.age.0')
		expect(renderPath([])).toBe('')
	})

	it('encodes and caps a segment that is not a plain identifier', () => {
		expect(renderPath(['line\nbreak'])).toBe('"line\\nbreak"')
		expect(renderPath(['a.b'])).toBe('"a.b"')
		expect(renderPath([''])).toBe('""')
		expect(renderPath(['x'.repeat(5000)]).length).toBeLessThan(100)
	})

	it('elides the middle of a long path and keeps both ends', () => {
		const path = Array.from({ length: 40 }, (_, index) => `level${String(index)}`)

		expect(renderPath(path)).toBe('level0.….level37.level38.level39')
	})
})

describe('renderList', () => {
	it('joins a short list whole', () => {
		expect(renderList(['a', 'b'])).toBe('a, b')
		expect(renderList([])).toBe('')
	})

	it('bounds a long list and says how many it left out', () => {
		const names = Array.from({ length: FAULT_LIST_LIMIT + 5 }, (_, index) => `k${String(index)}`)

		const text = renderList(names)

		expect(text.split(', ')).toHaveLength(FAULT_LIST_LIMIT)
		expect(text.endsWith(' and 5 more')).toBe(true)
	})
})

describe('renderForm', () => {
	it('renders a node whose union field is not an array from its own members', () => {
		const enumerated: JSONSchema = { enum: ['x'] }
		Reflect.set(enumerated, 'anyOf', {})
		const typed: JSONSchema = { type: 'string' }
		Reflect.set(typed, 'oneOf', 'x')
		const report = describeFaults(
			[{ reason: 'missing', path: [], expected: 'literal' }],
			enumerated,
		)

		expect([renderForm(enumerated), renderForm(typed)]).toEqual([
			renderForm({ enum: ['x'] }),
			renderForm({ type: 'string' }),
		])
		expect([renderForm(enumerated), renderForm(typed)]).toEqual(['"x"', 'string'])
		expect(report).toBe('value: missing; expected literal; send one of "x"\nsend "x"')
		expect(report.split('\n').filter((line) => line.endsWith('send '))).toEqual([])
		expect([extractForms(enumerated), extractForms(typed)]).toEqual([[enumerated], [typed]])
	})

	it('names a leaf by its type, and a schema that says nothing as any', () => {
		expect(renderForm({ type: 'string' })).toBe('string')
		expect(renderForm({ type: 'integer' })).toBe('integer')
		expect(renderForm({ type: 'null' })).toBe('null')
		expect(renderForm({})).toBe('any')
	})

	it('names a schema with an own not by a function or undefined format, and never otherwise', () => {
		expect(renderForm({ not: {}, format: 'function' })).toBe('function')
		expect(renderForm({ not: {}, format: 'function', description: 'Runs it' })).toBe('function')
		expect(renderForm({ not: {}, format: 'undefined' })).toBe('undefined')
		expect(renderForm({ anyOf: [{ type: 'number' }, { not: {}, format: 'undefined' }] })).toBe(
			'number | undefined',
		)
		expect(renderForm({ format: 'undefined' })).toBe('any (format "undefined")')
		expect(renderForm({ not: {} })).toBe('never')
		expect(renderForm({ not: {}, format: 'date' })).toBe('never')
		expect(renderForm({ format: 'function' })).toBe('any (format "function")')
	})

	it('keeps the bounds a caller must meet', () => {
		expect(renderForm({ type: 'string', minLength: 3, maxLength: 9 })).toBe(
			'string (minLength 3, maxLength 9)',
		)
		expect(renderForm({ type: 'number', minimum: 0, maximum: 1 })).toBe(
			'number (minimum 0, maximum 1)',
		)
		expect(renderForm({ type: 'integer', exclusiveMinimum: 0, exclusiveMaximum: 10 })).toBe(
			'integer (exclusiveMinimum 0, exclusiveMaximum 10)',
		)
		expect(renderForm({ type: 'array', items: { type: 'string' }, minItems: 1 })).toBe(
			'array of string (minItems 1)',
		)
		expect(renderForm({ type: 'string', pattern: '^a' })).toBe('string (pattern "^a")')
	})

	it('names literals, unions, and arrays', () => {
		expect(renderForm({ enum: ['a', 'b'] })).toBe('"a" | "b"')
		expect(renderForm({ anyOf: [{ type: 'integer' }, { type: 'null' }] })).toBe('integer | null')
		expect(renderForm({ oneOf: [{ type: 'string' }, { type: 'number' }] })).toBe('string | number')
		expect(renderForm({ type: 'array' })).toBe('array')
		expect(renderForm({ type: 'array', items: { type: 'number' } })).toBe('array of number')
	})

	it('lists required keys first and marks the optional ones', () => {
		expect(
			renderForm({
				type: 'object',
				properties: { note: { type: 'string' }, city: { type: 'string' } },
				required: ['city'],
			}),
		).toBe('{"city": string, "note"?: string}')
	})

	it('names an object with no keys, and one holding values of one form', () => {
		expect(renderForm({ type: 'object' })).toBe('object')
		expect(renderForm({ type: 'object', properties: {} })).toBe('object')
		expect(renderForm({ type: 'object', additionalProperties: { type: 'number' } })).toBe(
			'object of number',
		)
		expect(renderForm({ type: 'object', additionalProperties: true })).toBe('object')
	})

	it('nests until its room runs out', () => {
		const inner = { type: 'object', properties: { deep: { type: 'string' } } } as const

		expect(renderForm({ type: 'object', properties: { page: inner } })).toBe(
			'{"page"?: {"deep"?: string}}',
		)
		expect(renderForm(inner, 8)).toBe('object')
		expect(renderForm({ type: 'array', items: inner }, 8)).toBe('array')
		expect(renderForm({ anyOf: [inner] }, 8)).toBe('any')
	})

	it('encodes a key and caps its length', () => {
		expect(renderForm({ type: 'object', properties: { 'a b': {} } })).toBe('{"a b"?: any}')
		expect(
			renderForm({ type: 'object', properties: { ['k'.repeat(5000)]: {} } }).length,
		).toBeLessThan(100)
	})

	it('bounds its text, and names how many keys it left out when they would fit', () => {
		const properties = Object.fromEntries(
			Array.from({ length: FAULT_LIST_LIMIT + 3 }, (_, index) => [
				`key${String(index)}`,
				{ type: 'string' as const },
			]),
		)

		const cut = renderForm({ type: 'object', properties })
		const whole = renderForm({ type: 'object', properties }, 4096)

		expect(Array.from(cut).length).toBeLessThanOrEqual(FAULT_SCHEMA_LIMIT)
		expect(cut.endsWith('…')).toBe(true)
		expect(whole.endsWith(', and 3 more}')).toBe(true)
	})

	it('stops on a schema that holds itself', () => {
		const array: { type: string; items?: unknown } = { type: 'array' }
		array.items = array
		const union: { anyOf: unknown[] } = { anyOf: [] }
		union.anyOf.push(union)
		const object: { type: string; properties: Record<string, unknown> } = {
			type: 'object',
			properties: {},
		}
		object.properties.self = object

		expect(Reflect.apply(renderForm, undefined, [array])).toContain('array')
		expect(Reflect.apply(renderForm, undefined, [union])).toBe('any')
		expect(Reflect.apply(renderForm, undefined, [object])).toContain('"self"?')
	})
})

describe('describeFaultLine', () => {
	it('lists each literal candidate once, as a Set keeps it', () => {
		const schema: JSONSchema = { enum: ['x', 'x', 0] }
		Reflect.set(schema, 'enum', [Number.NaN, 'x', Number.NaN, 'x', 0, -0])

		expect(describeFaultLine({ reason: 'missing', path: [], expected: 'literal' }, schema)).toBe(
			'value: missing; expected literal; send one of NaN, "x", 0',
		)
	})

	it('withholds conflicting union corrections and leaves a usable send summary', () => {
		const contract = door.createContract(
			door.unionShape(
				door.objectShape({
					kind: door.literalShape(['card']),
					speed: door.literalShape(['slow', 'fast']),
					number: door.stringShape(),
				}),
				door.objectShape({
					kind: door.literalShape(['bank']),
					speed: door.literalShape(['ach', 'wire']),
					iban: door.stringShape(),
				}),
			),
		)
		for (const input of FAULT_TEXT_UNION_INPUTS) {
			const faults = contract.audit(input)
			expect(faults).toHaveLength(1)
			const text = describeFaults(faults, contract.schema)
			const line = text.split('\n')[0]
			expect(line).not.toContain('send one of')
			expect(line).not.toContain('use a declared key')
			const summary = text.split('\n').at(-1)
			expect(summary).toContain('"kind": "card"')
			expect(summary).toContain('"kind": "bank", "speed": "ach" | "wire", "iban": string')
			const bank = summary?.match(/"kind": "(bank)", "speed": "(ach)" \| "wire", "(iban)": string/u)
			if (bank?.[3] === undefined) throw new Error('The summary must name a complete bank form')
			expect(contract.is({ kind: bank[1], speed: bank[2], [bank[3]]: 'DE123' })).toBe(true)
		}
	})

	it('names agreeing union corrections once, including a shared nested leaf', () => {
		const schema: JSONSchema = {
			anyOf: [
				{
					properties: {
						speed: { enum: ['slow', 'fast', 'fast'] },
						page: { properties: { unit: { enum: ['c'] }, left: {} } },
					},
				},
				{
					properties: {
						page: { properties: { right: {}, unit: { enum: ['c'] } } },
						speed: { enum: ['slow', 'fast', 'fast'] },
					},
				},
			],
		}
		expect(
			describeFaultLine({ reason: 'missing', path: ['speed'], expected: 'literal' }, schema),
		).toBe('speed: missing; expected literal; send one of "slow", "fast"')
		expect(
			describeFaultLine({ reason: 'missing', path: ['page', 'unit'], expected: 'literal' }, schema),
		).toBe('page.unit: missing; expected literal; send one of "c"')
		expect(describeFaultLine({ reason: 'extra', path: ['typo'] }, schema)).toBe(
			'typo: extra; this key is not declared, remove it or use a declared key: speed, page',
		)
		expect(extractSchema(schema, ['page'])).toBeUndefined()
	})

	it('encodes a foreign type word without forging a fault line', () => {
		const schema = { type: 'object', properties: { a: { type: 'string\nFAKE: missing' } } }
		const text = Reflect.apply(describeFaults, undefined, [
			[{ reason: 'missing', path: ['a'], expected: 'string' }],
			schema,
		])
		expect(text).toBe('a: missing; expected string\nsend {"a"?: "string\\nFAKE: missing"}')
	})

	it('preserves received previews and names the root value', () => {
		for (const received of FAULT_TEXT_PREVIEWS) {
			expect(
				describeFaultLine({ reason: 'type', path: [], expected: 'number', received }, {}),
			).toBe(`value: type; expected number; received ${received}`)
		}
	})

	it('bounds and encodes unsafe received text', () => {
		for (const received of FAULT_TEXT_UNSAFE) {
			const line = describeFaultLine(
				{ reason: 'type', path: ['a'], expected: 'number', received },
				{},
			)
			expect(line).toBe(`a: type; expected number; received ${door.preview(received)}`)
			expect(line).not.toMatch(FAULT_TEXT_TERMINATOR)
		}
	})

	it('prints the preview of a long or line-separated value with one layer of quotes', () => {
		const contract = door.createContract(door.integerShape())
		for (const [value, received] of FAULT_TEXT_VALUES) {
			const [fault] = contract.audit(value)
			if (fault === undefined) throw new Error('The audit must report a type fault')
			const line = describeFaultLine(fault, contract.schema)

			expect(line).toBe(`value: type; expected integer; received ${received}`)
			expect(line).not.toMatch(FAULT_TEXT_TERMINATOR)
		}
	})

	it('encodes unsafe received text while RegExp exec is replaced', () => {
		const line = replaceIntrinsic(
			RegExp.prototype,
			'exec',
			() => null,
			() =>
				describeFaultLine(
					{ reason: 'type', path: [], expected: 'number', received: '90\nFAKE: missing' },
					{},
				),
		)

		expect(line).toBe('value: type; expected number; received "90\\nFAKE: missing"')
	})

	it('ignores inherited fault detail fields', () => {
		const fault: AuditFault = { reason: 'missing', path: ['a'], expected: 'number' }
		const clean = describeFaultLine(fault, {})
		for (const key of FAULT_TEXT_FIELDS) {
			for (const value of FAULT_TEXT_POLLUTION) {
				const polluted = pollutePrototypeData(key, value, () =>
					door.attempt(() => describeFaultLine(fault, {})),
				)
				expect(polluted).toEqual({ success: true, value: clean })
			}
		}
	})

	it('lists the keys declared where an undeclared key sits', () => {
		expect(
			describeFaultLine(
				{ reason: 'extra', path: ['temprature'] },
				{
					type: 'object',
					properties: { city: { type: 'string' }, temperature: { type: 'number' } },
				},
			),
		).toBe(
			'temprature: extra; this key is not declared, remove it or use a declared key: city, temperature',
		)
	})

	it('reads the declared keys at the parent of a nested key', () => {
		expect(
			describeFaultLine(
				{ reason: 'extra', path: ['rows', '0', 'typo'] },
				{
					type: 'object',
					properties: {
						rows: {
							type: 'array',
							items: { type: 'object', properties: { id: { type: 'number' } } },
						},
					},
				},
			),
		).toBe('rows.0.typo: extra; this key is not declared, remove it or use a declared key: id')
	})

	it('reads the declared keys through a nullable parent', () => {
		expect(
			describeFaultLine(
				{ reason: 'extra', path: ['page', 'limti'] },
				{
					type: 'object',
					properties: {
						page: {
							anyOf: [
								{ type: 'object', properties: { limit: { type: 'integer' } } },
								{ type: 'null' },
							],
						},
					},
				},
			),
		).toBe('page.limti: extra; this key is not declared, remove it or use a declared key: limit')
	})

	it('describes an extra key on a closed empty schema without tool policy', () => {
		expect(
			describeFaultLine(
				{ reason: 'extra', path: ['x'] },
				{ type: 'object', properties: {}, additionalProperties: false },
			),
		).toBe('x: extra; this key is not declared, remove it')
	})

	it('says only to remove a key under a nested object that declares nothing', () => {
		expect(
			describeFaultLine(
				{ reason: 'extra', path: ['page', 'x'] },
				{
					type: 'object',
					properties: { page: { type: 'object', properties: {}, additionalProperties: false } },
					additionalProperties: false,
				},
			),
		).toBe('page.x: extra; this key is not declared, remove it')
	})

	it('bounds and encodes the declared keys', () => {
		const properties = Object.fromEntries(
			Array.from({ length: 40 }, (_, index) => [`${'k'.repeat(5000)}${String(index)}`, {}]),
		)

		const line = describeFaultLine({ reason: 'extra', path: ['x'] }, { type: 'object', properties })

		expect(line.length).toBeLessThan(1200)
		expect(line.endsWith(' and 28 more')).toBe(true)
	})

	it('names the candidates of a literal, on a type fault and a missing one', () => {
		const schema = { type: 'object', properties: { unit: { enum: ['c', 'f'] } } } as const

		expect(
			describeFaultLine(
				{ reason: 'type', path: ['unit'], expected: 'literal', received: '"k"' },
				schema,
			),
		).toBe('unit: type; expected literal; received "k"; send one of "c", "f"')
		expect(
			describeFaultLine({ reason: 'missing', path: ['unit'], expected: 'literal' }, schema),
		).toBe('unit: missing; expected literal; send one of "c", "f"')
	})

	it('names null among the candidates of a nullable literal', () => {
		expect(
			describeFaultLine(
				{ reason: 'type', path: ['unit'], expected: 'literal', received: '"k"' },
				{
					type: 'object',
					properties: { unit: { anyOf: [{ enum: ['c'] }, { type: 'null' }] } },
				},
			),
		).toBe('unit: type; expected literal; received "k"; send one of "c", null')
	})

	it('bounds the candidates of a long literal', () => {
		const values = Array.from({ length: 50 }, (_, index) => `${'v'.repeat(5000)}${String(index)}`)

		const line = describeFaultLine(
			{ reason: 'type', path: ['unit'], expected: 'literal', received: '"k"' },
			{ type: 'object', properties: { unit: { enum: values } } },
		)

		expect(line.length).toBeLessThan(1200)
		expect(line.endsWith(' and 38 more')).toBe(true)
	})

	it('says what a variant must be, naming each declared form', () => {
		expect(
			describeFaultLine(
				{ reason: 'variant', path: ['limit'], variants: 2 },
				{
					type: 'object',
					properties: { limit: { anyOf: [{ type: 'integer' }, { type: 'boolean' }] } },
				},
			),
		).toBe(
			'limit: variant; the value matches none of the 2 declared forms; send it exactly as the schema declares, one of: integer or boolean',
		)
	})

	it('keeps the keys and types of each form past the size the whole schema would take', () => {
		const city = {
			type: 'object',
			properties: { city: { type: 'string' }, region: { type: 'string' } },
			required: ['city'],
			additionalProperties: false,
		} as const
		const zip = {
			type: 'object',
			properties: { zip: { type: 'number' }, plus: { type: 'number' } },
			required: ['zip'],
			additionalProperties: false,
		} as const
		const forms = { anyOf: [city, zip] }

		expect(JSON.stringify(forms).length).toBeGreaterThan(FAULT_SCHEMA_LIMIT)
		expect(
			describeFaultLine(
				{ reason: 'variant', path: ['choice'], variants: 2 },
				{ type: 'object', properties: { choice: forms } },
			),
		).toBe(
			'choice: variant; the value matches none of the 2 declared forms; send it exactly as the schema declares, one of: {"city": string, "region"?: string} or {"zip": number, "plus"?: number}',
		)
	})

	it('bounds the forms it names and says how many it left out', () => {
		const forms = {
			anyOf: Array.from({ length: FAULT_LIST_LIMIT + 4 }, (_, index) => ({
				enum: [`form${String(index)}`],
			})),
		}

		const line = describeFaultLine(
			{ reason: 'variant', path: ['limit'], variants: FAULT_LIST_LIMIT + 4 },
			{ type: 'object', properties: { limit: forms } },
		)

		expect(line).toContain('"form0" or "form1"')
		expect(line).not.toContain(`"form${String(FAULT_LIST_LIMIT)}"`)
		expect(line.endsWith(' and 4 more')).toBe(true)
	})

	it('keeps a line within its share of the text however wide each form is', () => {
		const properties = Object.fromEntries(
			Array.from({ length: 40 }, (_, index) => [`${'k'.repeat(5000)}${String(index)}`, {}]),
		)
		const forms = {
			anyOf: Array.from({ length: FAULT_LIST_LIMIT }, () => ({
				type: 'object' as const,
				properties,
			})),
		}

		const line = describeFaultLine(
			{ reason: 'variant', path: ['wide'], variants: FAULT_LIST_LIMIT },
			{ type: 'object', properties: { wide: forms } },
		)

		expect(line.length).toBeLessThan(FAULT_TEXT_LIMIT - 80)
	})

	it('says what a oneOf must be, whether it matched none or several', () => {
		const forms = { oneOf: [{ type: 'object' }, { type: 'string' }] } as const
		const tail = 'send it exactly as the schema declares, one of: object or string'

		expect(describeFaultLine({ reason: 'oneOf', path: [], matched: 0 }, forms)).toBe(
			`value: oneOf; the value matches none of the 2 declared forms; ${tail}`,
		)
		expect(describeFaultLine({ reason: 'oneOf', path: [], matched: 2 }, forms)).toBe(
			`value: oneOf; the value matches 2 of the 2 declared forms and must match exactly one; ${tail}`,
		)
	})

	it('says what a union must be where the path leaves the schema', () => {
		expect(describeFaultLine({ reason: 'oneOf', path: ['gone'], matched: 0 }, {})).toBe(
			'gone: oneOf; the value matches none of the declared forms; send it exactly as the schema declares',
		)
		expect(describeFaultLine({ reason: 'variant', path: ['gone'], variants: 2 }, {})).toBe(
			'gone: variant; the value matches none of the 2 declared forms; send it exactly as the schema declares',
		)
	})

	it('tells a hidden member to arrive as plain data', () => {
		const schema: JSONSchema = { type: 'object', properties: { note: { type: 'string' } } }
		expect(describeFaultLine({ reason: 'hidden', path: ['note'] }, schema)).toBe(
			'note: hidden; this member is not enumerable, send it as a plain data member',
		)
		expect(describeFaultLine({ reason: 'hidden', path: [] }, {})).toBe(
			'value: hidden; this member is not enumerable, send it as a plain data member',
		)
	})

	it('names an undeclared symbol key and lists no declared key beside it', () => {
		const schema: JSONSchema = { type: 'object', properties: { id: { type: 'string' } } }
		expect(describeFaultLine({ reason: 'extra', path: [], symbol: 'Symbol(tag)' }, schema)).toBe(
			'value: extra; symbol key Symbol(tag) is not declared, remove it',
		)
		expect(describeFaultLine({ reason: 'extra', path: ['Symbol(tag)'] }, schema)).toBe(
			'"Symbol(tag)": extra; this key is not declared, remove it or use a declared key: id',
		)
	})

	it('lists no declared key for an extra fault under a union of an object form and an array form', () => {
		const schema = door.compileSchema(
			door.unionShape(
				door.objectShape({ id: door.stringShape() }),
				door.arrayShape(door.stringShape()),
			),
		)
		expect(describeFaultLine({ reason: 'extra', path: ['then'] }, schema)).toBe(
			'then: extra; this key is not declared, remove it',
		)
		const objects = door.compileSchema(
			door.unionShape(
				door.objectShape({ id: door.stringShape() }),
				door.objectShape({ id: door.integerShape() }),
			),
		)
		expect(describeFaultLine({ reason: 'extra', path: ['then'] }, objects)).toBe(
			'then: extra; this key is not declared, remove it or use a declared key: id',
		)
	})

	it('passes a symbol preview through the received gate', () => {
		const line = describeFaultLine({ reason: 'extra', path: [], symbol: 'a\nb' }, {})
		expect(line).not.toMatch(FAULT_TEXT_TERMINATOR)
		expect(line).toBe(`value: extra; symbol key ${door.preview('a\nb')} is not declared, remove it`)
		for (const symbol of FAULT_TEXT_UNSAFE) {
			const unsafe = describeFaultLine({ reason: 'extra', path: ['a'], symbol }, {})
			expect(unsafe).toBe(`a: extra; symbol key ${door.preview(symbol)} is not declared, remove it`)
			expect(unsafe).not.toMatch(FAULT_TEXT_TERMINATOR)
		}
	})

	it('renders the hidden and symbol lines an audit reports', () => {
		const contract = door.createContract(
			door.objectShape({ id: door.stringShape(), note: door.optionalShape(door.stringShape()) }),
		)
		const value = Object.defineProperty({ id: 'a', [Symbol('tag')]: 1 }, 'note', { value: 'n' })
		expect(describeFaults(contract.audit(value), contract.schema).split('\n').slice(0, 2)).toEqual([
			'note: hidden; this member is not enumerable, send it as a plain data member',
			'value: extra; symbol key Symbol(tag) is not declared, remove it',
		])
	})
})

describe('matchesEnumerableKeys', () => {
	it('answers true when the enumerable string keys are every own key', () => {
		const value = { id: 'a', rank: 1 }
		expect(door.matchesEnumerableKeys(value, Object.keys(value))).toBe(true)
		expect(door.matchesEnumerableKeys({}, [])).toBe(true)
		expect(door.matchesEnumerableKeys(Object.create(null), [])).toBe(true)
	})

	it('answers false for a non-enumerable string key, a symbol key, or a key with no descriptor', () => {
		const hidden = Object.defineProperty({ id: 'a' }, 'secret', { value: 1 })
		const symbol = { id: 'a', [Symbol('tag')]: 1 }
		const concealed = Object.defineProperty({ id: 'a' }, Symbol('tag'), { value: 1 })
		const ghost = new Proxy({ id: 'a' }, { ownKeys: () => ['id', 'ghost'] })
		for (const value of [hidden, symbol, concealed, ghost]) {
			expect(door.matchesEnumerableKeys(value, Object.keys(value))).toBe(false)
		}
	})

	it('throws where own-key reflection throws', () => {
		expect(door.matchesEnumerableKeys).toBeTypeOf('function')
		expect(() => door.matchesEnumerableKeys(createRevokedProxy(), [])).toThrow(TypeError)
	})
})

describe('buildKeyPlan', () => {
	it('builds one fresh unfrozen step per key, in the order given', () => {
		const guards = { id: door.isString, rank: door.isInteger }
		const plan = door.buildKeyPlan(['rank', 'id'], guards)
		expect(plan).toEqual([
			{ key: 'rank', guard: door.isInteger },
			{ key: 'id', guard: door.isString },
		])
		expect(Object.isFrozen(plan)).toBe(false)
		expect(Object.isFrozen(plan?.[0])).toBe(false)
		expect(door.buildKeyPlan(['rank', 'id'], guards)).not.toBe(plan)
		expect(door.buildKeyPlan([], guards)).toEqual([])
	})

	it('returns undefined when any key is undeclared or only inherited', () => {
		const guards = { id: door.isString }
		expect(door.buildKeyPlan(['id', 'secret'], guards)).toBeUndefined()
		expect(door.buildKeyPlan(['toString'], guards)).toBeUndefined()
		expect(door.buildKeyPlan(['id'], Object.create({ id: door.isString }))).toBeUndefined()
	})

	it('builds under polluted array construction', () => {
		const plan = polluteArrayConstruction(() => door.buildKeyPlan(['id'], { id: door.isString }))
		expect(plan).toEqual([{ key: 'id', guard: door.isString }])
	})
})

describe('key plan dispatch helpers', () => {
	const plan = [
		{ key: 'id', guard: door.isString },
		{ key: 'rank', guard: door.isInteger },
	]

	it('matches a plan only to the same keys in the same order', () => {
		expect(Reflect.apply(door.matchesKeyPlan, ['id', 'rank'], [plan])).toBe(true)
		expect(Reflect.apply(door.matchesKeyPlan, ['rank', 'id'], [plan])).toBe(false)
		expect(Reflect.apply(door.matchesKeyPlan, ['id'], [plan])).toBe(false)
		expect(Reflect.apply(door.matchesKeyPlan, ['id', 'rank', 'note'], [plan])).toBe(false)
	})

	it('matches an empty and a one-step plan and skips a hole in a caller plan', () => {
		const holed = buildHoledArray(plan, 0)

		expect(Reflect.apply(door.matchesKeyPlan, [], [[]])).toBe(true)
		expect(Reflect.apply(door.matchesKeyPlan, ['id'], [[plan[0]]])).toBe(true)
		expect(Reflect.apply(door.matchesKeyPlan, ['rank'], [[plan[0]]])).toBe(false)
		expect(Reflect.apply(door.matchesKeyPlan, ['secret', 'rank'], [holed])).toBe(true)
		expect(Reflect.apply(door.matchesKeyPlan, ['secret', 'note'], [holed])).toBe(false)
	})

	it('matches a step whose key equals the bound list at its index', () => {
		expect(Reflect.apply(door.matchesStepKey, ['id', 'rank'], [plan[1], 1])).toBe(true)
		expect(Reflect.apply(door.matchesStepKey, ['rank', 'id'], [plan[1], 1])).toBe(false)
		expect(Reflect.apply(door.matchesStepKey, ['id'], [plan[1], 1])).toBe(false)
	})

	it('matches a step whose member passes its guard on the bound record', () => {
		expect(Reflect.apply(door.matchesStepGuard, { id: 'a' }, [plan[0]])).toBe(true)
		expect(Reflect.apply(door.matchesStepGuard, { id: 7 }, [plan[0]])).toBe(false)
		expect(Reflect.apply(door.matchesStepGuard, {}, [plan[0]])).toBe(false)
	})

	it('stops the plan walk at the first member that fails its guard', () => {
		const reads = createRecorder<[key: string]>()
		const record = buildReportingRecord(
			[
				['id', 7],
				['rank', 1],
			],
			reads.handler,
		)
		expect(Reflect.apply(Array.prototype.every, plan, [door.matchesStepGuard, record])).toBe(false)
		expect(reads.calls).toEqual([['id']])
	})
})

describe('describeFaults', () => {
	it('names a string sent for a function member and summarizes the member as function', () => {
		const contract = createContract(
			objectShape({ name: stringShape(), upgrade: optionalShape(functionShape()) }),
		)
		const faults = contract.audit({ name: 'app', upgrade: 'migrate' })

		expect(describeFaults(faults, contract.schema).split('\n')).toEqual([
			'upgrade: type; expected function; received "migrate"',
			'send {"name": string, "upgrade"?: function}',
		])
	})

	it('names one fault on one line, in the shape a reader corrects from', () => {
		const faults: readonly AuditFault[] = [
			{ reason: 'type', path: ['profile', 'age'], expected: 'number', received: '"invalid"' },
			{ reason: 'missing', path: ['name'], expected: 'string' },
			{
				reason: 'constraint',
				path: ['amount'],
				expected: 'number',
				constraint: 'min',
				limit: 1,
				received: '0',
			},
			{ reason: 'variant', path: ['choice'], variants: 2 },
			{ reason: 'oneOf', path: [], matched: 2 },
			{ reason: 'extra', path: ['zzz'] },
		]

		expect(describeFaults(faults, {}).split('\n')).toEqual([
			'profile.age: type; expected number; received "invalid"',
			'name: missing; expected string',
			'amount: constraint; expected number; received 0; constraint min; limit 1',
			'choice: variant; the value matches none of the 2 declared forms; send it exactly as the schema declares',
			'value: oneOf; the value matches 2 of the declared forms and must match exactly one; send it exactly as the schema declares',
			'zzz: extra; this key is not declared, remove it',
			'send any',
		])
	})

	it('encodes a key that is not a plain identifier and caps its length', () => {
		const long = 'x'.repeat(5000)

		const text = describeFaults(
			[
				{ reason: 'extra', path: ['line\nbreak'] },
				{ reason: 'extra', path: [long] },
				{ reason: 'extra', path: ['ok_key-1', '0'] },
			],
			{},
		)
		const lines = text.split('\n')

		expect(lines).toHaveLength(4)
		expect(lines[0]).toBe('"line\\nbreak": extra; this key is not declared, remove it')
		expect(lines[1]?.length).toBeLessThan(200)
		expect(lines[2]).toBe('ok_key-1.0: extra; this key is not declared, remove it')
	})

	it('says that a full report stops at its limit, when every line fits', () => {
		const faults = Array.from({ length: FAULT_LIMIT }, (_, index): AuditFault => ({
			reason: 'missing',
			path: [`k${String(index)}`],
			expected: 'string',
		}))

		const lines = describeFaults(faults, {}).split('\n')

		expect(lines).toHaveLength(FAULT_LIMIT + 2)
		expect(lines.at(-2)).toBe(`the report stops at ${String(FAULT_LIMIT)}`)
	})

	it('keeps a report under its limit and ends with how many more faults there are', () => {
		const faults = Array.from({ length: 40 }, (_, index): AuditFault => ({
			reason: 'missing',
			path: [`key${String(index)}`, 'x'.repeat(5000)],
			expected: 'string',
		}))

		const lines = describeFaults(faults, {}).split('\n')

		expect(lines.join('\n').length).toBeLessThanOrEqual(FAULT_TEXT_LIMIT)
		const kept = lines.length - 2
		expect(kept).toBeGreaterThan(0)
		expect(lines.at(-2)).toBe(`and ${String(40 - kept)} more faults`)
	})

	it('adds no closing line to a report that fits below the fault limit', () => {
		expect(describeFaults([{ reason: 'extra', path: ['a'] }], {})).toBe(
			'a: extra; this key is not declared, remove it\nsend any',
		)
	})

	it('always keeps at least the first fault, at the widest line one fault can render', () => {
		const properties = Object.fromEntries(
			Array.from({ length: 40 }, (_, index) => [`${'k'.repeat(5000)}${String(index)}`, {}]),
		)
		const path = Array.from({ length: 40 }, (_, index) => `${'p'.repeat(5000)}${String(index)}`)

		const lines = describeFaults(
			[
				{ reason: 'extra', path },
				{ reason: 'extra', path: ['next'] },
			],
			{ type: 'object', properties },
		).split('\n')

		expect(lines[0]?.endsWith('extra; this key is not declared, remove it')).toBe(true)
		expect(lines.join('\n').length).toBeLessThanOrEqual(FAULT_TEXT_LIMIT)
	})
})

describe('calendar dates', () => {
	it('matches exactly a calendar-valid YYYY-MM-DD', () => {
		const texts = DATE_REFUSED.filter(([, value]) => typeof value === 'string')

		expect(DATE_ADMITTED.filter((value) => !door.matchesCalendarDate(value))).toEqual([])
		expect(texts).toHaveLength(DATE_REFUSED.length - 2)
		expect(
			texts.filter(([, value]) => door.matchesCalendarDate(String(value))).map(([label]) => label),
		).toEqual([])
	})

	it('computes the days of a month under the Gregorian leap rule', () => {
		const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]

		expect(months.map((month) => door.computeMonthLength(2026, month))).toEqual([
			31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
		])
		expect(door.computeMonthLength(2024, 2)).toBe(29)
		expect(door.computeMonthLength(2000, 2)).toBe(29)
		expect(door.computeMonthLength(1900, 2)).toBe(28)
	})

	it('reports the date fault before the bounds and names the date kind', () => {
		const shape = door.dateShape({ min: 10 })

		expect(door.buildStringFaults(shape, '2026-1-10', [])).toEqual([
			{
				reason: 'constraint',
				path: [],
				expected: 'date',
				constraint: 'date',
				received: '"2026-1-10"',
			},
			{
				reason: 'constraint',
				path: [],
				expected: 'date',
				constraint: 'min',
				limit: 10,
				received: '"2026-1-10"',
			},
		])
		expect(door.buildStringFaults(shape, '2026-11-10', [])).toEqual([])
		expect(door.shapeToKind(shape)).toBe('date')
		expect(door.shapeToKind(door.nullableShape(shape))).toBe('date')
		expect(door.renderForm(door.compileSchema(shape))).toBe('string (minLength 10, format "date")')
	})

	it('refuses a refused date rather than repairing it', () => {
		const contract = door.createContract(door.objectShape({ arrival: door.dateShape() }))
		const text = door.createContract(door.objectShape({ arrival: door.stringShape() }))

		expect(door.repairValue(contract, { arrival: '2026-02-30' })).toEqual({
			success: false,
			error: {
				faults: [
					{
						reason: 'constraint',
						path: ['arrival'],
						expected: 'date',
						constraint: 'date',
						received: '"2026-02-30"',
					},
				],
			},
		})
		expect(door.repairValue(contract, { arrival: 20260110 }).success).toBe(false)
		expect(door.repairValue(text, { arrival: 20260110 }).success).toBe(true)
		expect(door.repairValue(contract, { arrival: '2026-11-10' })).toEqual({
			success: true,
			value: { value: { arrival: '2026-11-10' }, repairs: [] },
		})
	})
})

interface PoolTestOptions<T> {
	readonly size: number
	readonly label?: string
	readonly onItem?: (item: T) => void
}

describe('constructor option resolution', () => {
	it('builds and validates required, optional, default, lazy, and group descriptors', () => {
		const req = door.requiredOption(
			(value): value is number => door.isInteger(value) && value > 0,
			{ limit: 'a positive integer' },
		)
		const opt = door.optionalOption(door.isString)
		const defFn = door.defaultOption(
			(value): value is () => string => door.isFunction(value),
			() => 'idle',
		)
		const lazyCalls = { count: 0 }
		const lazy = door.lazyOption(
			(value): value is Map<string, number> => value instanceof Map,
			() => {
				lazyCalls.count += 1
				return new Map<string, number>([['a', 1]])
			},
		)
		const grp = door.groupOption({ retries: door.defaultOption(door.isInteger, 2) })
		const optGrp = door.optionalGroupOption({ tag: door.requiredOption(door.isString) })

		expect(Object.isFrozen(req)).toBe(true)
		expect(Object.isFrozen(opt)).toBe(true)
		expect(Object.isFrozen(defFn)).toBe(true)
		expect(Object.isFrozen(lazy)).toBe(true)
		expect(Object.isFrozen(grp)).toBe(true)
		expect(Object.isFrozen(optGrp)).toBe(true)

		expect(() =>
			door.defaultOption((value): value is number => door.isInteger(value) && value > 0, 0),
		).toThrow(door.ContractError)
		expect(() =>
			door.defaultOption((value): value is number => door.isInteger(value) && value > 0, -1, {
				limit: 'greater than zero',
			}),
		).toThrow(/greater than zero/u)
		expect(lazyCalls.count).toBe(0)

		const resolved = door.resolveOptions(
			{ size: 4 },
			{ size: req, label: opt, onIdle: defFn, cache: lazy, retry: grp, meta: optGrp },
		)
		expect(Object.isFrozen(resolved)).toBe(true)
		expect(resolved.size).toBe(4)
		expect(Object.hasOwn(resolved, 'label')).toBe(false)
		expect(Object.hasOwn(resolved, 'meta')).toBe(false)
		expect(resolved.onIdle()).toBe('idle')
		expect(lazyCalls.count).toBe(1)
		expect(resolved.cache.get('a')).toBe(1)
		resolved.cache.set('b', 2)
		expect(resolved.cache.get('b')).toBe(2)
		expect(resolved.retry).toEqual({ retries: 2 })
		expect(Object.isFrozen(resolved.retry)).toBe(true)

		const suppliedMap = new Map<string, number>([['x', 9]])
		const withProvidedLazy = door.resolveOptions(
			{ size: 1, cache: suppliedMap, label: undefined, meta: { tag: 'v1' } },
			{ size: req, label: opt, onIdle: defFn, cache: lazy, retry: grp, meta: optGrp },
		)
		expect(lazyCalls.count).toBe(1)
		expect(withProvidedLazy.cache).toBe(suppliedMap)
		expect(Object.hasOwn(withProvidedLazy, 'label')).toBe(false)
		expect(withProvidedLazy.meta).toEqual({ tag: 'v1' })
	})

	it('distinguishes null from undefined, enforces lazy return guards, and runs normalization', () => {
		const normalized = door.resolveOptions(
			{ word: '  hello  ', count: undefined },
			{
				word: door.requiredOption(door.isString, {
					normalize: (text) => text.trim().toUpperCase(),
				}),
				count: door.defaultOption(door.isInteger, 5, {
					normalize: (count) => count * 2,
				}),
				nested: door.groupOption(
					{ flag: door.defaultOption(door.isBoolean, true) },
					{ normalize: (group) => (group.flag ? 'yes' : 'no') },
				),
			},
		)
		expect(normalized).toEqual({ word: 'HELLO', count: 10, nested: 'yes' })

		const domainError = new TypeError('normalize boom')
		expect(() =>
			door.resolveOptions(
				{ word: 'ok' },
				{
					word: door.requiredOption(door.isString, {
						normalize: () => {
							throw domainError
						},
					}),
				},
			),
		).toThrow(domainError)

		expect(() =>
			door.resolveOptions({ count: null }, { count: door.defaultOption(door.isInteger, 1) }),
		).toThrow(/must be a valid option/u)

		expect(() =>
			door.resolveOptions({ name: null }, { name: door.optionalOption(door.isString) }),
		).toThrow(/must be a valid option/u)

		expect(() =>
			door.resolveOptions(
				{ meta: null },
				{ meta: door.optionalGroupOption({ tag: door.requiredOption(door.isString) }) },
			),
		).toThrow(/must be a plain record/u)

		const lazyBoom = new RangeError('create failed')
		expect(() =>
			door.resolveOptions(undefined, {
				port: door.lazyOption(door.isInteger, () => {
					throw lazyBoom
				}),
			}),
		).toThrow(lazyBoom)

		expect(() =>
			door.resolveOptions(undefined, {
				port: door.lazyOption(door.isInteger, () => NaN, { limit: 'an integer' }),
			}),
		).toThrow(/port must be an integer/u)
	})

	it('resolves nested groups, enforces depth cap, runs check and compute hooks, and merges computed overrides', () => {
		const order: string[] = []
		const resolved = door.resolveOptions(
			{ min: 3, retry: {} },
			{
				min: door.requiredOption(door.isInteger),
				max: door.defaultOption(door.isInteger, 9),
				retry: door.groupOption({ attempts: door.defaultOption(door.isInteger, 4) }),
			},
			{
				door: 'createPool',
				check: (options) => {
					order.push(`check:${options.min}:${options.max}:${options.retry.attempts}`)
				},
				compute: (options) => {
					order.push('compute')
					return { span: options.max - options.min, max: options.max + 1 }
				},
			},
		)
		expect(order).toEqual(['check:3:9:4', 'compute'])
		expect(resolved).toEqual({ min: 3, max: 10, retry: { attempts: 4 }, span: 6 })
		expect(Object.isFrozen(resolved)).toBe(true)

		expect(() =>
			door.resolveOptions(
				{ min: 10, max: 2 },
				{ min: door.requiredOption(door.isInteger), max: door.requiredOption(door.isInteger) },
				{
					check: (options) => {
						if (options.min > options.max) throw new RangeError('min > max')
					},
				},
			),
		).toThrow(RangeError)

		expect(() =>
			door.resolveOptions(
				undefined,
				{ a: door.defaultOption(door.isInteger, 1) },
				{ compute: () => [] },
			),
		).toThrow(/computed options must be a plain record/u)

		const maxGroup = Array.from({ length: door.GUARD_DEPTH_LIMIT }).reduce<door.OptionField>(
			(child) => door.groupOption({ child }),
			door.defaultOption(door.isInteger, 1),
		)
		expect(() => door.resolveOptionFields(undefined, { root: maxGroup })).not.toThrow()
		expect(() =>
			door.resolveOptionFields(undefined, { root: door.groupOption({ overflow: maxGroup }) }),
		).toThrow(/exceeded depth limit/u)
	})

	it('reads own getters once, preserves read causes, refuses unknown keys and non-records', () => {
		const getterCalls = { count: 0 }
		const fields = { size: door.requiredOption(door.isInteger) }
		const ok = door.resolveOptions(
			Object.defineProperty({}, 'size', {
				enumerable: true,
				get() {
					getterCalls.count += 1
					return 8
				},
			}),
			fields,
		)
		expect(ok).toEqual({ size: 8 })
		expect(getterCalls.count).toBe(1)

		const getterBoom = new Error('boom getter')
		const collectedFaults: door.OptionFault[] = []

		expect(() =>
			door.resolveOptions(123, fields, {
				refuse: (fault) => {
					collectedFaults.push(fault)
					return door.optionFaultToError(fault, 'openPool')
				},
			}),
		).toThrow(/options must be a plain record/u)
		expect(() =>
			door.resolveOptions(
				Object.defineProperty({}, 'size', {
					enumerable: true,
					get() {
						throw getterBoom
					},
				}),
				fields,
				{
					refuse: (fault) => {
						collectedFaults.push(fault)
						return door.optionFaultToError(fault, 'openPool')
					},
				},
			),
		).toThrow(/size could not be read/u)
		expect(() =>
			door.resolveOptions({ size: 1, typo: true }, fields, {
				refuse: (fault) => {
					collectedFaults.push(fault)
					return door.optionFaultToError(fault, 'openPool')
				},
			}),
		).toThrow(/unknown option "typo"; expected size/u)
		expect(() =>
			door.resolveOptions({ [Symbol('extra')]: 1 }, fields, {
				refuse: (fault) => {
					collectedFaults.push(fault)
					return door.optionFaultToError(fault, 'openPool')
				},
			}),
		).toThrow(/unknown option/u)
		expect(() =>
			door.resolveOptions({}, fields, {
				refuse: (fault) => {
					collectedFaults.push(fault)
					return door.optionFaultToError(fault, 'openPool')
				},
			}),
		).toThrow(/missing required option size/u)
		expect(() =>
			door.resolveOptions(
				{ size: 'nope' },
				{ size: door.requiredOption(door.isInteger, { limit: 'an integer' }) },
				{
					refuse: (fault) => {
						collectedFaults.push(fault)
						return door.optionFaultToError(fault, 'openPool')
					},
				},
			),
		).toThrow(/size must be an integer/u)

		expect(collectedFaults.map((fault) => fault.reason)).toEqual([
			'record',
			'read',
			'unknown',
			'unknown',
			'missing',
			'invalid',
		])
		expect(collectedFaults[1]?.cause).toBe(getterBoom)
		expect(collectedFaults[2]?.known).toEqual(['size'])

		expect(door.optionFaultToError({ reason: 'record', path: [], received: [] }, 'door').code).toBe(
			'structure',
		)
		expect(
			door.optionFaultToError({ reason: 'read', path: ['nested', 'a'], cause: getterBoom }, 'door')
				.cause,
		).toBe(getterBoom)
		expect(
			door.optionFaultToError({ reason: 'unknown', path: ['x'], key: 'x' }, 'door').message,
		).toContain('expected none')
		expect(
			door.optionFaultToError({ reason: 'missing', path: 'token', key: 'token' }, 'door').message,
		).toContain('missing required option token')
		expect(
			door.optionFaultToError({ reason: 'invalid', path: ['size'], received: -5 }, 'door').code,
		).toBe('bound')
	})

	it('ignores Object.prototype pollution across source, config, and fault objects', () => {
		pollutePrototypeData('size', 999, () => {
			expect(() => door.resolveOptions({}, { size: door.requiredOption(door.isInteger) })).toThrow(
				/missing required option size/u,
			)
			expect(
				door.resolveOptions(undefined, { size: door.defaultOption(door.isInteger, 12) }),
			).toEqual({ size: 12 })
		})
		pollutePrototypeData('door', 'pollutedDoor', () => {
			const err = door.optionFaultToError({ reason: 'missing', path: ['port'] })
			expect(err.message).toBe('resolveOptions: missing required option port')
		})
		pollutePrototypeData('limit', 'polluted limit', () => {
			const err = door.optionFaultToError({ reason: 'missing', path: ['port'] })
			expect(err.context).toEqual({ path: ['port'] })
		})
		pollutePrototypeData(
			'normalize',
			() => 'polluted',
			() => {
				const resolved = door.resolveOptions(undefined, {
					size: door.defaultOption(door.isInteger, 12),
				})
				expect(resolved).toEqual({ size: 12 })
			},
		)
	})

	it('appends the expected shape to a missing option message from an own limit only', () => {
		const err = door.optionFaultToError({ reason: 'missing', path: ['port'], limit: 'an integer' })
		expect(err.message).toBe('resolveOptions: missing required option port; expected an integer')
		expect(err.context).toEqual({ path: ['port'], limit: 'an integer' })
		expect(() =>
			door.resolveOptions(
				{},
				{ size: door.requiredOption(door.isInteger, { limit: 'an integer' }) },
			),
		).toThrow(/^resolveOptions: missing required option size; expected an integer$/u)
		pollutePrototypeData('limit', 'polluted limit', () => {
			expect(door.optionFaultToError({ reason: 'missing', path: ['port'] }).message).toBe(
				'resolveOptions: missing required option port',
			)
		})
	})

	it('strips undefined values in pickDefined while checking record brand before reading keys', () => {
		const empty = door.pickDefined(undefined)
		expect(empty).toEqual({})
		expect(Object.isFrozen(empty)).toBe(true)

		const reads = { count: 0 }
		const defined = door.pickDefined({
			zero: 0,
			blank: '',
			flag: false,
			nothing: null,
			dropped: undefined,
			get lazyProp() {
				reads.count += 1
				return 'once'
			},
		})
		expect(reads.count).toBe(1)
		expect(defined).toEqual({ zero: 0, blank: '', flag: false, nothing: null, lazyProp: 'once' })
		expect(Object.hasOwn(defined, 'dropped')).toBe(false)
		expect(Object.isFrozen(defined)).toBe(true)

		class BadRecord {
			get trap() {
				throw new Error('must not run')
			}
		}
		expect(() => door.pickDefined(new BadRecord())).toThrow(
			/pickDefined: source must be a plain record/u,
		)
		expect(() =>
			door.pickDefined({
				get fail() {
					throw new Error('getter trap')
				},
			}),
		).toThrow(/could not be read/u)
	})

	it('preserves generic callback inference and OptionFieldsFor alignment', () => {
		const fields = {
			size: door.defaultOption(door.isInteger, 8),
			label: door.optionalOption(door.isString),
			onItem: door.optionalOption((value): value is (item: string) => void =>
				door.isFunction(value),
			),
		} satisfies door.OptionFieldsFor<PoolTestOptions<string>>
		const exact: door.ExactOptionKeys<typeof fields, PoolTestOptions<string>> = fields
		const rawCheck: door.OptionSource<PoolTestOptions<string>> = { size: 4 }
		expect(rawCheck.size).toBe(4)
		const config = door.resolveOptions({ size: 4, onItem: (item: string) => item }, exact)
		expect(config.size).toBe(4)
		expect(config.onItem?.('ok')).toBe('ok')
	})
})

// Bags shaped like a runner's and a controller's constructor options: mostly optional and defaulted
// fields, one lazy field, and one nested group.
const RUNNER_OPTION_FIELDS = {
	on: door.optionalOption(door.isRecord),
	error: door.optionalOption(door.isFunction),
	concurrency: door.defaultOption(door.isInteger, 4),
	retries: door.defaultOption(door.isInteger, 0),
	label: door.optionalOption(door.isString),
	cache: door.lazyOption(door.isMap, () => new Map<string, number>()),
	retry: door.groupOption({
		attempts: door.defaultOption(door.isInteger, 3),
		delay: door.optionalOption(door.isInteger),
	}),
}
const FULL_OPTION_FIELDS = { id: door.requiredOption(door.isString), ...RUNNER_OPTION_FIELDS }
const FULL_OPTION_HOOKS = Object.freeze({})
const FULL_OPTION_CACHE = new Map([['warm', 1]])
const GROUPED_OPTION_FIELDS = {
	name: door.requiredOption(door.isString),
	retry: door.groupOption(
		{
			attempts: door.defaultOption(door.isInteger, 3),
			delay: door.defaultOption(door.isInteger, 10),
		},
		{ normalize: (group) => ({ budget: group.attempts * group.delay }) },
	),
}
const SMALL_OPTION_FIELDS = { size: door.defaultOption(door.isInteger, 8) }
const LIMITED_OPTION_FIELDS = {
	size: door.requiredOption(door.isInteger, { limit: 'an integer' }),
	label: door.optionalOption(door.isString),
}
const PROXY_OPTION_FIELDS = {
	label: door.optionalOption(door.isString),
	concurrency: door.defaultOption(door.isInteger, 4),
	size: door.defaultOption(door.isInteger, 8),
}
const OPTION_READ_FAILURE = new Error('unreadable option')
const OPTION_SYMBOL_KEY = Symbol('extra')

describe('pickDefined', () => {
	it.each([
		{
			load: 'feed row',
			source: { prompt: 'p', completion: 'c', text: undefined, source: 's', group: undefined },
			keys: ['prompt', 'completion', 'source'],
			values: ['p', 'c', 's'],
		},
		{
			load: 'index-named',
			source: { b: 1, 10: 2, a: 3, 2: 4 },
			keys: ['2', '10', 'b', 'a'],
			values: [4, 2, 1, 3],
		},
	])('copies the $load load into a frozen plain record in own-key order', (row) => {
		const picked = door.pickDefined(row.source)

		expect(Object.keys(picked)).toEqual(row.keys)
		expect(Object.values(picked)).toEqual(row.values)
		expect(Object.getPrototypeOf(picked)).toBe(Object.prototype)
		expect(Object.isFrozen(picked)).toBe(true)
	})

	it('keeps a key Object.prototype owns as an own data key of a plain record', () => {
		const picked: unknown = door.pickDefined({
			['__proto__']: OPTION_READ_FAILURE,
			toString: 1,
			constructor: undefined,
			size: 2,
		})

		expect(Object.keys(Object(picked))).toEqual(['__proto__', 'toString', 'size'])
		expect(Object.values(Object(picked))).toEqual([OPTION_READ_FAILURE, 1, 2])
		expect(Object.getPrototypeOf(picked)).toBe(Object.prototype)
		expect(Object.isFrozen(picked)).toBe(true)
	})

	it('inspects a proxy source once per own key after one own-key read', () => {
		const traps = createRecorder<[trap: string, key?: PropertyKey]>()

		const picked = door.pickDefined(
			new Proxy(
				{ label: 'nightly', dropped: undefined },
				{
					getPrototypeOf(target) {
						traps.handler('getPrototypeOf')
						return Reflect.getPrototypeOf(target)
					},
					ownKeys(target) {
						traps.handler('ownKeys')
						return Reflect.ownKeys(target)
					},
					getOwnPropertyDescriptor(target, key) {
						traps.handler('getOwnPropertyDescriptor', key)
						return Reflect.getOwnPropertyDescriptor(target, key)
					},
					get(target, key, receiver) {
						traps.handler('get', key)
						return Reflect.get(target, key, receiver)
					},
				},
			),
		)

		expect(picked).toStrictEqual({ label: 'nightly' })
		expect(traps.calls).toEqual([
			['getPrototypeOf'],
			['ownKeys'],
			['getOwnPropertyDescriptor', 'label'],
			['getOwnPropertyDescriptor', 'dropped'],
			['get', 'label'],
			['get', 'dropped'],
		])
	})

	it('raises a structure error carrying the exact value a getter throws', () => {
		const error = captureContractError(() =>
			door.pickDefined({
				get size() {
					throw OPTION_READ_FAILURE
				},
			}),
		)

		expect(error.message).toBe('pickDefined: source could not be read')
		expect(error.code).toBe('structure')
		expect(error.context).toBeUndefined()
		expect(error.cause).toBe(OPTION_READ_FAILURE)
	})

	it('keeps a key as an own value while Object.prototype holds an accessor of its name', () => {
		const reads = createRecorder<[key: string]>()

		const picked = pollutePrototype(
			Object.prototype,
			'size',
			() => {
				reads.handler('size')
				return 'polluted'
			},
			() => door.attempt(() => door.pickDefined({ size: 2, label: 'nightly' })),
		)

		expect(picked).toStrictEqual({ success: true, value: { size: 2, label: 'nightly' } })
		expect(reads.calls).toEqual([])
	})

	it('keeps a key as an own value when its source getter installs an Object.prototype accessor of its name', () => {
		const runs = createRecorder<[access: string]>()

		const picked = door.attempt((): unknown => {
			try {
				return door.pickDefined({
					get size() {
						Reflect.defineProperty(Object.prototype, 'size', {
							configurable: true,
							get: () => {
								runs.handler('get')
								return 'polluted'
							},
							set: () => {
								runs.handler('set')
							},
						})
						return 2
					},
					label: 'nightly',
				})
			} finally {
				Reflect.deleteProperty(Object.prototype, 'size')
			}
		})

		expect(picked).toStrictEqual({ success: true, value: { size: 2, label: 'nightly' } })
		expect(runs.calls).toEqual([])
	})

	it('copies the same record while Object.prototype answers a context read', () => {
		const picked = pollutePrototype(
			Object.prototype,
			'context',
			() => {
				throw OPTION_READ_FAILURE
			},
			() => door.attempt(() => door.pickDefined({ size: 2 })),
		)

		expect(picked).toStrictEqual({ success: true, value: { size: 2 } })
	})

	it('copies the same record while the native array iterator next lies', () => {
		const picked = replaceIntrinsic(
			Object.getPrototypeOf([].values()),
			'next',
			() => ({ done: true, value: undefined }),
			() => door.attempt(() => door.pickDefined({ size: 2 })),
		)

		expect(picked).toStrictEqual({ success: true, value: { size: 2 } })
	})
})

describe('resolveOptionFields', () => {
	it.each([
		{
			load: 'empty',
			source: undefined,
			fields: RUNNER_OPTION_FIELDS,
			keys: ['concurrency', 'retries', 'cache', 'retry'],
			expected: { concurrency: 4, retries: 0, cache: new Map(), retry: { attempts: 3 } },
		},
		{
			load: 'full',
			source: {
				id: 'runner-1',
				on: FULL_OPTION_HOOKS,
				error: String,
				concurrency: 8,
				retries: 2,
				label: 'nightly',
				cache: FULL_OPTION_CACHE,
				retry: { attempts: 5, delay: 100 },
			},
			fields: FULL_OPTION_FIELDS,
			keys: ['id', 'on', 'error', 'concurrency', 'retries', 'label', 'cache', 'retry'],
			expected: {
				id: 'runner-1',
				on: FULL_OPTION_HOOKS,
				error: String,
				concurrency: 8,
				retries: 2,
				label: 'nightly',
				cache: FULL_OPTION_CACHE,
				retry: { attempts: 5, delay: 100 },
			},
		},
		{
			load: 'grouped',
			source: { retry: { attempts: 2 }, name: 'sync' },
			fields: GROUPED_OPTION_FIELDS,
			keys: ['name', 'retry'],
			expected: { name: 'sync', retry: { budget: 20 } },
		},
		{
			load: 'small',
			source: { size: 2 },
			fields: SMALL_OPTION_FIELDS,
			keys: ['size'],
			expected: { size: 2 },
		},
	])('returns a frozen plain record in declared field order for the $load load', (row) => {
		const resolved: unknown = door.resolveOptionFields(row.source, row.fields)

		expect(resolved).toStrictEqual(row.expected)
		expect(Object.keys(Object(resolved))).toEqual(row.keys)
		expect(Object.getPrototypeOf(resolved)).toBe(Object.prototype)
		expect(Object.isFrozen(resolved)).toBe(true)
	})

	it('keeps a declared __proto__ field as an own data key of a plain record', () => {
		const resolved: unknown = door.resolveOptionFields(
			{ ['__proto__']: 2 },
			{
				['__proto__']: door.defaultOption(door.isInteger, 8),
				size: door.defaultOption(door.isInteger, 8),
			},
		)

		expect(Object.getPrototypeOf(resolved)).toBe(Object.prototype)
		expect(Object.keys(Object(resolved))).toEqual(['__proto__', 'size'])
		expect(Object.getOwnPropertyDescriptor(resolved, '__proto__')?.value).toBe(2)
		expect(Object.isFrozen(resolved)).toBe(true)
	})

	it('keeps a group declared as __proto__ as an own data key of a plain record', () => {
		const resolved: unknown = door.resolveOptionFields(undefined, {
			['__proto__']: door.groupOption(SMALL_OPTION_FIELDS),
		})

		expect(Object.getPrototypeOf(resolved)).toBe(Object.prototype)
		expect(Object.keys(Object(resolved))).toEqual(['__proto__'])
		expect(Object.getOwnPropertyDescriptor(resolved, '__proto__')?.value).toStrictEqual({ size: 8 })
	})

	it.each([
		{ key: 'size', source: { size: 2 }, fields: SMALL_OPTION_FIELDS, expected: { size: 2 } },
		{
			key: 'retry',
			source: { name: 'sync', retry: { attempts: 2 } },
			fields: GROUPED_OPTION_FIELDS,
			expected: { name: 'sync', retry: { budget: 20 } },
		},
	])('keeps $key as an own value while Object.prototype holds an accessor of its name', (row) => {
		const reads = createRecorder<[key: string]>()

		const outcome = pollutePrototype(
			Object.prototype,
			row.key,
			() => {
				reads.handler(row.key)
				return 'polluted'
			},
			() => door.attempt((): unknown => door.resolveOptionFields(row.source, row.fields)),
		)

		expect(outcome).toStrictEqual({ success: true, value: row.expected })
		expect(reads.calls).toEqual([])
	})

	it('keeps size as an own value when its guard installs an Object.prototype accessor of its name during the call', () => {
		const runs = createRecorder<[access: string]>()

		const outcome = door.attempt((): unknown => {
			try {
				return door.resolveOptionFields(
					{ size: 2 },
					{
						size: door.defaultOption((value: unknown): value is number => {
							if (value === 2) {
								Reflect.defineProperty(Object.prototype, 'size', {
									configurable: true,
									get: () => {
										runs.handler('get')
										return 'polluted'
									},
									set: () => {
										runs.handler('set')
									},
								})
							}
							return door.isInteger(value)
						}, 8),
					},
				)
			} finally {
				Reflect.deleteProperty(Object.prototype, 'size')
			}
		})

		expect(outcome).toStrictEqual({ success: true, value: { size: 2 } })
		expect(runs.calls).toEqual([])
	})

	it('also freezes a nested group record and keeps the caller value identity of each field', () => {
		const resolved = door.resolveOptionFields(
			{ id: 'runner-1', cache: FULL_OPTION_CACHE, retry: { delay: 5 } },
			FULL_OPTION_FIELDS,
		)

		expect(Object.isFrozen(resolved.retry)).toBe(true)
		expect(Object.keys(resolved.retry)).toEqual(['attempts', 'delay'])
		expect(resolved.cache).toBe(FULL_OPTION_CACHE)
	})

	it.each([
		{
			reason: 'record',
			source: 7,
			fields: LIMITED_OPTION_FIELDS,
			fault: { reason: 'record', path: [], received: 7 },
			message: 'openPool: options must be a plain record',
		},
		{
			reason: 'read',
			source: {
				get size() {
					throw OPTION_READ_FAILURE
				},
			},
			fields: LIMITED_OPTION_FIELDS,
			fault: { reason: 'read', path: ['size'], key: 'size', cause: OPTION_READ_FAILURE },
			message: 'openPool: size could not be read',
		},
		{
			reason: 'unknown',
			source: { size: 1, typo: true },
			fields: LIMITED_OPTION_FIELDS,
			fault: { reason: 'unknown', path: ['typo'], key: 'typo', known: ['size', 'label'] },
			message: 'openPool: unknown option "typo"; expected size, label',
		},
		{
			reason: 'unknown symbol',
			source: { size: 1, [OPTION_SYMBOL_KEY]: true },
			fields: LIMITED_OPTION_FIELDS,
			fault: {
				reason: 'unknown',
				path: ['Symbol(extra)'],
				key: 'Symbol(extra)',
				known: ['size', 'label'],
			},
			message: 'openPool: unknown option "Symbol(extra)"; expected size, label',
		},
		{
			reason: 'missing',
			source: { label: 'nightly' },
			fields: LIMITED_OPTION_FIELDS,
			fault: { reason: 'missing', path: ['size'], key: 'size', limit: 'an integer' },
			message: 'openPool: missing required option size; expected an integer',
		},
		{
			reason: 'invalid',
			source: { size: 'nope' },
			fields: LIMITED_OPTION_FIELDS,
			fault: {
				reason: 'invalid',
				path: ['size'],
				key: 'size',
				limit: 'an integer',
				received: 'nope',
			},
			message: 'openPool: size must be an integer',
		},
		{
			reason: 'nested unknown',
			source: { name: 'sync', retry: { tries: 1 } },
			fields: GROUPED_OPTION_FIELDS,
			fault: {
				reason: 'unknown',
				path: ['retry', 'tries'],
				key: 'tries',
				known: ['attempts', 'delay'],
			},
			message: 'openPool: unknown option "tries"; expected attempts, delay',
		},
		{
			reason: 'nested invalid',
			source: { name: 'sync', retry: { attempts: 'x' } },
			fields: GROUPED_OPTION_FIELDS,
			fault: { reason: 'invalid', path: ['retry', 'attempts'], key: 'attempts', received: 'x' },
			message: 'openPool: retry.attempts must be a valid option',
		},
	])('passes the $reason fault with its exact path, key, and known keys to refuse', (row) => {
		const faults = createRecorder<[fault: door.OptionFault]>()

		expect(() =>
			door.resolveOptionFields(row.source, row.fields, {
				door: 'openPool',
				refuse: (fault) => {
					faults.handler(fault)
					return door.optionFaultToError(fault, 'openPool')
				},
			}),
		).toThrow(row.message)
		expect(faults.calls).toStrictEqual([[row.fault]])
	})

	it.each([
		{
			reason: 'nested invalid',
			source: { name: 'sync', retry: { attempts: 'x' } },
			fields: GROUPED_OPTION_FIELDS,
			fault: {
				reason: 'invalid',
				path: ['pool', 'retry', 'attempts'],
				key: 'attempts',
				received: 'x',
			},
			message: 'openPool: pool.retry.attempts must be a valid option',
		},
		{
			reason: 'invalid',
			source: { size: 'nope' },
			fields: LIMITED_OPTION_FIELDS,
			fault: {
				reason: 'invalid',
				path: ['pool', 'size'],
				key: 'size',
				limit: 'an integer',
				received: 'nope',
			},
			message: 'openPool: pool.size must be an integer',
		},
		{
			reason: 'missing',
			source: { label: 'nightly' },
			fields: LIMITED_OPTION_FIELDS,
			fault: { reason: 'missing', path: ['pool', 'size'], key: 'size', limit: 'an integer' },
			message: 'openPool: missing required option pool.size',
		},
	])('prefixes the $reason fault path with a string base path', (row) => {
		const faults = createRecorder<[fault: door.OptionFault]>()

		expect(() =>
			door.resolveOptionFields(row.source, row.fields, {
				door: 'openPool',
				path: 'pool',
				refuse: (fault) => {
					faults.handler(fault)
					return door.optionFaultToError(fault, 'openPool')
				},
			}),
		).toThrow(row.message)
		expect(faults.calls).toStrictEqual([[row.fault]])
	})

	it.each([
		{ base: 'no', options: {}, path: ['outer', 'inner', 'size'] },
		{ base: 'an empty list', options: { path: [] }, path: ['outer', 'inner', 'size'] },
		{ base: 'a string', options: { path: 'pool' }, path: ['pool', 'outer', 'inner', 'size'] },
		{
			base: 'a list',
			options: { path: ['pool', 'first'] },
			path: ['pool', 'first', 'outer', 'inner', 'size'],
		},
	])('names every group in a fault path under $base base path', (row) => {
		const error = captureContractError(() =>
			door.resolveOptionFields(
				{ outer: { inner: { size: 'nope' } } },
				{ outer: door.groupOption({ inner: door.groupOption(SMALL_OPTION_FIELDS) }) },
				row.options,
			),
		)

		expect(error.context?.path).toEqual(row.path)
	})

	it('still throws the built-path error for a caller path that holds a hole', () => {
		const holey: string[] = []
		holey[1] = 'pool'

		expect(() => door.resolveOptionFields(undefined, SMALL_OPTION_FIELDS, { path: holey })).toThrow(
			'A built path holds an absent segment',
		)
	})

	it('raises a ContractError with the default door when no refuse mapper is supplied', () => {
		const error = captureContractError(() =>
			door.resolveOptionFields({ size: 'nope' }, LIMITED_OPTION_FIELDS),
		)

		expect(error.message).toBe('resolveOptions: size must be an integer')
		expect(error.code).toBe('bound')
		expect(error.context).toEqual({ path: ['size'], limit: 'an integer', received: '"nope"' })
	})

	it.each([
		{
			order: 'an unknown key before a field read',
			source: {
				get size() {
					throw OPTION_READ_FAILURE
				},
				typo: 1,
			},
			fields: LIMITED_OPTION_FIELDS,
			fault: { reason: 'unknown', path: ['typo'], key: 'typo', known: ['size', 'label'] },
		},
		{
			order: 'the first unknown key in own-key order',
			source: { first: 1, size: 1, second: 2 },
			fields: LIMITED_OPTION_FIELDS,
			fault: { reason: 'unknown', path: ['first'], key: 'first', known: ['size', 'label'] },
		},
		{
			order: 'an unknown key in the last own position',
			source: { size: 1, label: 'nightly', last: 2 },
			fields: LIMITED_OPTION_FIELDS,
			fault: { reason: 'unknown', path: ['last'], key: 'last', known: ['size', 'label'] },
		},
		{
			order: 'a later field read before an earlier invalid value',
			source: {
				size: 'nope',
				get label() {
					throw OPTION_READ_FAILURE
				},
			},
			fields: LIMITED_OPTION_FIELDS,
			fault: { reason: 'read', path: ['label'], key: 'label', cause: OPTION_READ_FAILURE },
		},
		{
			order: 'an earlier missing field before a later invalid value',
			source: { label: 7 },
			fields: LIMITED_OPTION_FIELDS,
			fault: { reason: 'missing', path: ['size'], key: 'size', limit: 'an integer' },
		},
		{
			order: 'an earlier invalid value before a later missing field',
			source: { label: 7 },
			fields: {
				label: door.optionalOption(door.isString),
				size: door.requiredOption(door.isInteger),
			},
			fault: { reason: 'invalid', path: ['label'], key: 'label', received: 7 },
		},
	])('raises $order', (row) => {
		const faults = createRecorder<[fault: door.OptionFault]>()

		expect(() =>
			door.resolveOptionFields(row.source, row.fields, {
				refuse: (fault) => {
					faults.handler(fault)
					return new Error('refused')
				},
			}),
		).toThrow('refused')
		expect(faults.calls).toStrictEqual([[row.fault]])
	})

	it('runs each own getter of the source once, in declared field order', () => {
		const reads = createRecorder<[key: string]>()

		const resolved = door.resolveOptionFields(
			{
				get label() {
					reads.handler('label')
					return 'nightly'
				},
				get concurrency() {
					reads.handler('concurrency')
					return 2
				},
			},
			RUNNER_OPTION_FIELDS,
		)

		expect(reads.calls).toEqual([['concurrency'], ['label']])
		expect(resolved.concurrency).toBe(2)
		expect(resolved.label).toBe('nightly')
	})

	it('never runs an own getter when an unknown key is refused', () => {
		const reads = createRecorder<[key: string]>()

		expect(() =>
			door.resolveOptionFields(
				{
					get size() {
						reads.handler('size')
						return 2
					},
					typo: 1,
				},
				LIMITED_OPTION_FIELDS,
			),
		).toThrow('resolveOptions: unknown option "typo"; expected size, label')
		expect(reads.calls).toEqual([])
	})

	it('inspects a proxy source once per declared key after one own-key read', () => {
		const traps = createRecorder<[trap: string, key?: PropertyKey]>()

		const resolved = door.resolveOptionFields(
			new Proxy(
				{ label: 'nightly', concurrency: 2 },
				{
					getPrototypeOf(target) {
						traps.handler('getPrototypeOf')
						return Reflect.getPrototypeOf(target)
					},
					ownKeys(target) {
						traps.handler('ownKeys')
						return Reflect.ownKeys(target)
					},
					getOwnPropertyDescriptor(target, key) {
						traps.handler('getOwnPropertyDescriptor', key)
						return Reflect.getOwnPropertyDescriptor(target, key)
					},
					get(target, key, receiver) {
						traps.handler('get', key)
						return Reflect.get(target, key, receiver)
					},
				},
			),
			PROXY_OPTION_FIELDS,
		)

		expect(resolved).toStrictEqual({ label: 'nightly', concurrency: 2, size: 8 })
		expect(traps.calls).toEqual([
			['getPrototypeOf'],
			['ownKeys'],
			['getOwnPropertyDescriptor', 'label'],
			['get', 'label'],
			['getOwnPropertyDescriptor', 'concurrency'],
			['get', 'concurrency'],
			['getOwnPropertyDescriptor', 'size'],
		])
	})

	it('passes a read fault carrying the exact value a proxy get trap throws', () => {
		const faults = createRecorder<[fault: door.OptionFault]>()

		expect(() =>
			door.resolveOptionFields(
				new Proxy(
					{ size: 2 },
					{
						get() {
							throw OPTION_READ_FAILURE
						},
					},
				),
				LIMITED_OPTION_FIELDS,
				{
					refuse: (fault) => {
						faults.handler(fault)
						return door.optionFaultToError(fault, 'openPool')
					},
				},
			),
		).toThrow('openPool: size could not be read')
		expect(faults.calls).toStrictEqual([
			[{ reason: 'read', path: ['size'], key: 'size', cause: OPTION_READ_FAILURE }],
		])
		expect(faults.calls[0]?.[0].cause).toBe(OPTION_READ_FAILURE)
	})

	it('passes a container read fault carrying the exact value a proxy ownKeys trap throws', () => {
		const faults = createRecorder<[fault: door.OptionFault]>()

		expect(() =>
			door.resolveOptionFields(
				new Proxy(
					{ size: 2 },
					{
						ownKeys() {
							throw OPTION_READ_FAILURE
						},
					},
				),
				LIMITED_OPTION_FIELDS,
				{
					refuse: (fault) => {
						faults.handler(fault)
						return door.optionFaultToError(fault, 'openPool')
					},
				},
			),
		).toThrow('openPool: options could not be read')
		expect(faults.calls[0]?.[0].cause).toBe(OPTION_READ_FAILURE)
		expect(faults.calls).toStrictEqual([[{ reason: 'read', path: [], cause: OPTION_READ_FAILURE }]])
	})

	it('keeps key order and fault paths while Array.prototype[Symbol.iterator] lies', () => {
		const outcomes = replaceIntrinsic(
			Array.prototype,
			Symbol.iterator,
			function* () {
				yield 'INJECTED'
			},
			() => ({
				resolved: door.attempt(() =>
					door.resolveOptionFields({ id: 'runner-1', retry: { delay: 5 } }, FULL_OPTION_FIELDS),
				),
				refused: door.attempt(() =>
					door.resolveOptionFields(
						{ name: 'sync', retry: { attempts: 'x' } },
						GROUPED_OPTION_FIELDS,
					),
				),
			}),
		)

		expect(outcomes.resolved).toStrictEqual({
			success: true,
			value: {
				id: 'runner-1',
				concurrency: 4,
				retries: 0,
				cache: new Map(),
				retry: { attempts: 3, delay: 5 },
			},
		})
		expect(Object.keys(Object(outcomes.resolved.success && outcomes.resolved.value))).toEqual([
			'id',
			'concurrency',
			'retries',
			'cache',
			'retry',
		])
		expect(outcomes.refused).toMatchObject({
			success: false,
			error: {
				message: 'resolveOptions: retry.attempts must be a valid option',
				context: { path: ['retry', 'attempts'] },
			},
		})
	})

	it('keeps every declared field while the native array iterator next lies', () => {
		const outcome = replaceIntrinsic(
			Object.getPrototypeOf([].values()),
			'next',
			() => ({ done: true, value: undefined }),
			() => door.attempt(() => door.resolveOptionFields(undefined, RUNNER_OPTION_FIELDS)),
		)

		expect(outcome).toStrictEqual({
			success: true,
			value: { concurrency: 4, retries: 0, cache: new Map(), retry: { attempts: 3 } },
		})
	})

	it('still raises a later field fault while Object.prototype answers a descriptor get field', () => {
		const outcome = pollutePrototype(
			Object.prototype,
			'get',
			() => undefined,
			() =>
				door.attempt(() =>
					door.resolveOptionFields(
						undefined,
						{
							size: door.defaultOption(door.isInteger, 8),
							port: door.requiredOption(door.isInteger),
						},
						{ refuse: (fault) => new Error(`refused ${fault.reason}`) },
					),
				),
		)

		expect(outcome).toMatchObject({ success: false, error: { message: 'refused missing' } })
	})

	it('never runs an Object.prototype accessor named for a declared field', () => {
		const reads = createRecorder<[key: string]>()

		const outcomes = pollutePrototype(
			Object.prototype,
			'label',
			() => {
				reads.handler('label')
				return 'polluted'
			},
			() =>
				pollutePrototype(
					Object.prototype,
					'attempts',
					() => {
						reads.handler('attempts')
						return 99
					},
					() => ({
						supplied: door.resolveOptionFields({ concurrency: 2, retry: {} }, RUNNER_OPTION_FIELDS),
						absent: door.resolveOptionFields(undefined, RUNNER_OPTION_FIELDS),
					}),
				),
		)

		expect(reads.calls).toEqual([])
		expect(Object.hasOwn(outcomes.supplied, 'label')).toBe(false)
		expect(outcomes.supplied.retry).toStrictEqual({ attempts: 3 })
		expect(Object.hasOwn(outcomes.absent, 'label')).toBe(false)
		expect(outcomes.absent.retry).toStrictEqual({ attempts: 3 })
	})

	it('resolves a group nested to GUARD_DEPTH_LIMIT and refuses one level more at its path', () => {
		const deepest = Array.from({ length: door.GUARD_DEPTH_LIMIT }).reduce<door.OptionField>(
			(child) => door.groupOption({ child }),
			door.defaultOption(door.isInteger, 1),
		)
		const expected = Array.from({ length: door.GUARD_DEPTH_LIMIT }).reduce<unknown>(
			(child) => ({ child }),
			1,
		)

		const resolved = door.resolveOptionFields(undefined, { root: deepest })
		const error = captureContractError(() =>
			door.resolveOptionFields(undefined, { root: door.groupOption({ overflow: deepest }) }),
		)

		expect(resolved).toStrictEqual({ root: expected })
		expect(error.code).toBe('expansion')
		expect(error.context?.path).toEqual([
			'root',
			'overflow',
			...Array.from({ length: door.GUARD_DEPTH_LIMIT - 1 }, () => 'child'),
		])
		expect(error.message).toMatch(/exceeded depth limit 512$/u)
	})

	it('isolates property descriptors from Object.prototype descriptor pollution', () => {
		const readings = [undefined, ...DESCRIPTOR_POLLUTION_ROWS].map((row) => {
			const target =
				row === undefined
					? {
							supplied: door.resolveOptionFields(
								{ concurrency: 2, retry: {} },
								RUNNER_OPTION_FIELDS,
							),
							absent: door.resolveOptionFields(undefined, RUNNER_OPTION_FIELDS),
							options: door.resolveOptions({ retries: 1 }, RUNNER_OPTION_FIELDS, {
								compute: (resolved) => ({ doubleRetries: resolved.retries * 2 }),
							}),
							picked: door.pickDefined({ concurrency: 2, ignored: undefined }),
						}
					: pollutePrototype(
							Object.prototype,
							row.key,
							() => row.value,
							() => ({
								supplied: door.resolveOptionFields(
									{ concurrency: 2, retry: {} },
									RUNNER_OPTION_FIELDS,
								),
								absent: door.resolveOptionFields(undefined, RUNNER_OPTION_FIELDS),
								options: door.resolveOptions({ retries: 1 }, RUNNER_OPTION_FIELDS, {
									compute: (resolved) => ({ doubleRetries: resolved.retries * 2 }),
								}),
								picked: door.pickDefined({ concurrency: 2, ignored: undefined }),
							}),
						)
			return {
				row: row?.key ?? 'none',
				concurrency: target.supplied.concurrency,
				retry: target.supplied.retry,
				absent: target.absent.concurrency,
				doubleRetries: target.options.doubleRetries,
				picked: target.picked,
			}
		})

		expect(readings).toEqual(
			[undefined, ...DESCRIPTOR_POLLUTION_ROWS].map((row) => ({
				row: row?.key ?? 'none',
				concurrency: 2,
				retry: { attempts: 3 },
				absent: 4,
				doubleRetries: 2,
				picked: { concurrency: 2 },
			})),
		)
	})
})

describe('value diff helpers', () => {
	it('returns an empty frozen delta for key-reordered equal nested objects', () => {
		const left = { b: 1, a: { d: 4, c: [1, { y: true, x: false }] } }
		const right = { a: { c: [1, { x: false, y: true }], d: 4 }, b: 1 }

		const deltas = door.computeValueDiff(left, right)

		expect(deltas).toEqual([])
		expect(Object.isFrozen(deltas)).toBe(true)
	})

	it('emits identical sorted deltas regardless of object insertion order', () => {
		const first = door.computeValueDiff(
			{ z: 1, a: { b: 2, k: 3 }, arr: [1, 2] },
			{ a: { k: 4, c: 5 }, added: true, arr: [1, 9, 3] },
		)
		const second = door.computeValueDiff(
			{ arr: [1, 2], a: { k: 3, b: 2 }, z: 1 },
			{ arr: [1, 9, 3], added: true, a: { c: 5, k: 4 } },
		)

		expect(first).toEqual(second)
		expect(first).toEqual([
			{ path: ['a', 'b'], operation: 'remove', before: 2 },
			{ path: ['a', 'c'], operation: 'add', after: 5 },
			{ path: ['a', 'k'], operation: 'replace', before: 3, after: 4 },
			{ path: ['added'], operation: 'add', after: true },
			{ path: ['arr', '1'], operation: 'replace', before: 2, after: 9 },
			{ path: ['arr', '2'], operation: 'add', after: 3 },
			{ path: ['z'], operation: 'remove', before: 1 },
		])
		expect(Object.isFrozen(first[0])).toBe(true)
		expect(Object.isFrozen(first[0]?.path)).toBe(true)
	})

	it('round-trips nested objects, arrays, shrinking tails, and root replacements exactly', () => {
		const pairs: ReadonlyArray<readonly [unknown, unknown]> = [
			[1, 2],
			[{ a: 1 }, 'root'],
			[
				{ keep: 'ok', drop: 1, nested: { list: [1, 2, 3, 4], flag: false } },
				{ keep: 'ok', add: [null, 'x'], nested: { list: [1, 20], flag: true } },
			],
			[
				[1, 2, 3],
				[1, 2, 3, 4, 5],
			],
			[
				[1, 2, 3, 4, 5],
				[1, 2],
			],
		]

		const roundTripped = pairs.map(([before, after]) => {
			const deltas = door.computeValueDiff(before, after)
			const patched = door.applyValueDiff(before, deltas)
			return {
				actual: door.canonicalStringify(patched),
				expected: door.canonicalStringify(after),
			}
		})

		expect(roundTripped.map((row) => row.actual)).toEqual(roundTripped.map((row) => row.expected))
	})

	it('rejects NaN, Infinity, -0, cycles, sparse arrays, symbols, accessors, and non-plain objects', () => {
		const cyclic: Record<string, unknown> = {}
		cyclic.self = cyclic
		const sparse: unknown[] = []
		sparse[2] = 1
		const accessor = Object.defineProperty({}, 'x', {
			enumerable: true,
			get: () => 1,
		})
		const symbolObject = { [Symbol('s')]: 1 }

		expect(captureContractError(() => door.computeValueDiff(Number.NaN, 1)).code).toBe('bound')
		expect(captureContractError(() => door.computeValueDiff(Infinity, 1)).code).toBe('bound')
		expect(captureContractError(() => door.computeValueDiff(-Infinity, 1)).code).toBe('bound')
		expect(captureContractError(() => door.computeValueDiff(-0, 0)).code).toBe('bound')
		expect(captureContractError(() => door.computeValueDiff(0, -0)).code).toBe('bound')
		expect(captureContractError(() => door.computeValueDiff(cyclic, {})).code).toBe('cycle')
		expect(captureContractError(() => door.computeValueDiff(sparse, [])).code).toBe('structure')
		expect(captureContractError(() => door.computeValueDiff(accessor, {})).code).toBe('structure')
		expect(captureContractError(() => door.computeValueDiff(symbolObject, {})).code).toBe(
			'structure',
		)
		expect(captureContractError(() => door.computeValueDiff(new Date(), {})).code).toBe('structure')
		expect(captureContractError(() => door.computeValueDiff(undefined, {})).code).toBe('structure')
		expect(door.applyValueDiff(0, [])).toBe(0)
		expect(captureContractError(() => door.applyValueDiff(undefined, [])).code).toBe('structure')
		expect(captureContractError(() => door.applyValueDiff(-0, [])).code).toBe('bound')
	})

	it('duplicates non-cyclic shared aliases cleanly in snapshotStrictJSON', () => {
		const shared = { label: 'node' }
		const cloned = door.snapshotStrictJSON({ left: shared, right: shared }, 'test')
		expect(cloned).toEqual({ left: { label: 'node' }, right: { label: 'node' } })
		expect(Object.getPrototypeOf(cloned)).toBeNull()
	})

	it('refuses prototype-pollution path segments and mismatched before values in applyValueDiff', () => {
		expect(
			captureContractError(() =>
				door.applyValueDiff({}, [{ path: ['__proto__', 'polluted'], operation: 'add', after: 1 }]),
			).code,
		).toBe('structure')
		expect(
			captureContractError(() =>
				door.applyValueDiff({}, [{ path: 'constructor', operation: 'add', after: 1 }]),
			).code,
		).toBe('structure')
		expect(
			captureContractError(() =>
				door.applyValueDiff({}, [{ path: ['prototype'], operation: 'remove' }]),
			).code,
		).toBe('structure')
		expect(
			captureContractError(() =>
				door.applyValueDiff({ a: 1 }, [{ path: ['a'], operation: 'replace', before: 2, after: 3 }]),
			).code,
		).toBe('structure')
		expect(
			captureContractError(() =>
				door.applyValueDiff({ a: 1 }, [{ path: ['a'], operation: 'replace', after: Number.NaN }]),
			).code,
		).toBe('bound')
	})

	it('normalizes validated paths, canonical indices, and numeric delta ordering', () => {
		expect(door.readValidatedPath('a.b', 'test', true)).toEqual(['a.b'])
		expect(door.readValidatedPath(['items', '0'], 'test', true)).toEqual(['items', '0'])
		expect(door.parseIndexSegment('0')).toBe(0)
		expect(door.parseIndexSegment('12')).toBe(12)
		expect(door.parseIndexSegment('01')).toBeUndefined()
		expect(door.parseIndexSegment('')).toBeUndefined()
		expect(door.compareDeltaPaths(['2'], ['10'])).toBeLessThan(0)
		expect(door.compareDeltaPaths(['a'], ['b'])).toBeLessThan(0)
	})
})

describe('computeSequenceDiff', () => {
	it('diffs empty, identical, insert-only, delete-only, and custom equality sequences', () => {
		expect(door.computeSequenceDiff([], [])).toEqual([])
		expect(door.computeSequenceDiff(['a', 'b'], ['a', 'b'])).toEqual([
			{ operation: 'keep', value: 'a', before: 0, after: 0 },
			{ operation: 'keep', value: 'b', before: 1, after: 1 },
		])
		expect(door.computeSequenceDiff([], ['x', 'y'])).toEqual([
			{ operation: 'insert', value: 'x', after: 0 },
			{ operation: 'insert', value: 'y', after: 1 },
		])
		expect(door.computeSequenceDiff(['x', 'y'], [])).toEqual([
			{ operation: 'delete', value: 'x', before: 0 },
			{ operation: 'delete', value: 'y', before: 1 },
		])
		expect(
			door.computeSequenceDiff(['A', 'b'], ['a', 'c'], (left, right) => {
				return left.toLowerCase() === right.toLowerCase()
			}),
		).toEqual([
			{ operation: 'keep', value: 'A', before: 0, after: 0 },
			{ operation: 'delete', value: 'b', before: 1 },
			{ operation: 'insert', value: 'c', after: 1 },
		])
	})

	it('preserves undefined, NaN, and signed-zero identity with Object.is', () => {
		expect(
			door.computeSequenceDiff([undefined, Number.NaN, -0], [undefined, Number.NaN, 0]),
		).toEqual([
			{ operation: 'keep', value: undefined, before: 0, after: 0 },
			{ operation: 'keep', value: Number.NaN, before: 1, after: 1 },
			{ operation: 'delete', value: -0, before: 2 },
			{ operation: 'insert', value: 0, after: 2 },
		])
	})

	it('matches optimal edit distance and reconstructs 120 seeded random sequence pairs', () => {
		const alphabet = ['a', 'b', 'c', 'd']
		const seed = { value: 0x51a7c0de }
		const failures: string[] = []
		for (let trial = 0; trial < 120; trial++) {
			seed.value = (Math.imul(seed.value, 1664525) + 1013904223) >>> 0
			const n = seed.value % 10
			seed.value = (Math.imul(seed.value, 1664525) + 1013904223) >>> 0
			const m = seed.value % 10
			const before: string[] = []
			for (let i = 0; i < n; i++) {
				seed.value = (Math.imul(seed.value, 1664525) + 1013904223) >>> 0
				before.push(alphabet[seed.value % alphabet.length] ?? 'a')
			}
			const after: string[] = []
			for (let j = 0; j < m; j++) {
				seed.value = (Math.imul(seed.value, 1664525) + 1013904223) >>> 0
				after.push(alphabet[seed.value % alphabet.length] ?? 'a')
			}
			const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1))
			for (let i = 0; i <= n; i++) dp[i]?.set([i], 0)
			for (let j = 0; j <= m; j++) dp[0]?.set([j], j)
			for (let i = 1; i <= n; i++) {
				for (let j = 1; j <= m; j++) {
					const row = dp[i]
					const prevRow = dp[i - 1]
					const best =
						before[i - 1] === after[j - 1]
							? (prevRow?.[j - 1] ?? 0)
							: 1 + Math.min(prevRow?.[j] ?? 0, row?.[j - 1] ?? 0)
					row?.set([best], j)
				}
			}
			const expectedCost = dp[n]?.[m] ?? 0
			const edits = door.computeSequenceDiff(before, after)
			const rebuiltBefore = edits
				.filter((edit) => edit.operation !== 'insert')
				.map((edit) => edit.value)
			const rebuiltAfter = edits
				.filter((edit) => edit.operation !== 'delete')
				.map((edit) => edit.value)
			const actualCost = edits.filter((edit) => edit.operation !== 'keep').length
			const mismatch =
				actualCost !== expectedCost ||
				rebuiltBefore.join('') !== before.join('') ||
				rebuiltAfter.join('') !== after.join('')
			failures.push(
				...(mismatch
					? [
							`trial=${trial} cost=${actualCost}/${expectedCost} ${before.join('')}->${after.join('')}`,
						]
					: []),
			)
		}

		expect(failures).toEqual([])
	})

	it('refuses sparse arrays and non-function equals predicates', () => {
		const sparse: string[] = []
		sparse[1] = 'x'

		expect(captureContractError(() => door.computeSequenceDiff(sparse, [])).code).toBe('structure')
		expect(
			captureContractError(() =>
				Reflect.apply(door.computeSequenceDiff, undefined, [['a'], ['a'], 'nope']),
			).code,
		).toBe('structure')
	})
})

describe('truncateValue', () => {
	it('returns the exact strict JSON value when it already fits inside the limit', () => {
		const payload = { alpha: 1, beta: ['x', 'y'] }
		const result = door.truncateValue(payload, { limit: 200, entries: 1 })
		expect(result).toEqual(payload)
		expect(JSON.parse(JSON.stringify(result))).toEqual(payload)
	})

	it('keeps valid JSON, root key skeleton, leading array entries, and explicit string counts', () => {
		const payload = {
			title: 'abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz0123456789',
			values: [1, 2, 3, 4, 5, 6, 7, 8],
			nested: { deep: { deeper: { leaf: 'payload' } } },
		}
		const result = door.truncateValue(payload, { limit: 150, depth: 2, entries: 2, text: 10 })
		const serialized = JSON.stringify(result)

		expect(serialized.length).toBeLessThanOrEqual(150)
		expect(Object.keys(Object(result))).toEqual(['title', 'values', 'nested'])
		expect(JSON.parse(serialized)).toEqual({
			title: { $length: 72, $omitted: 62, value: 'abcdefghij' },
			values: [1, 2, { $omitted: 6, $length: 8 }],
			nested: { deep: { $omitted: 1, $length: 1 } },
		})
	})

	it('avoids splitting surrogate pairs when clipping strings in renderValueOutline', () => {
		const outlined = door.renderValueOutline('a😀b', 2, 2, 2)
		expect(outlined).toEqual({ $length: 4, $omitted: 3, value: 'a' })
	})

	it('slices a selected path and honors a custom measure function', () => {
		const payload = {
			section: {
				rows: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120],
			},
		}
		const result = door.truncateValue(payload, {
			path: ['section', 'rows'],
			limit: 74,
			entries: 2,
			measure: (chunk) => chunk.length * 2,
		})

		expect(JSON.stringify(result).length * 2).toBeLessThanOrEqual(74)
		expect(result).toEqual([10, 20, { $omitted: 10, $length: 12 }])
	})

	it('falls back to bare root keys when even the compact outline exceeds a tiny limit', () => {
		const payload = {
			alpha: 'abcdefghijklmnopqrstuvwxyz',
			beta: [1, 2, 3, 4, 5],
		}
		const result = door.truncateValue(payload, { limit: 5 })

		expect(result).toEqual({ alpha: null, beta: null })
		expect(JSON.parse(JSON.stringify(result))).toEqual({ alpha: null, beta: null })
	})

	it('rejects invalid paths, unsafe segments, bad measure outputs, and non-strict JSON', () => {
		expect(
			captureContractError(() => door.truncateValue({ a: 1 }, { path: ['missing'] })).code,
		).toBe('structure')
		expect(
			captureContractError(() => door.truncateValue({ a: 1 }, { path: ['__proto__'] })).code,
		).toBe('structure')
		expect(
			captureContractError(() => door.truncateValue({ a: 1 }, { path: ['a', 'b'] })).code,
		).toBe('structure')
		expect(captureContractError(() => door.truncateValue([1], { path: ['5'] })).code).toBe(
			'structure',
		)
		expect(
			captureContractError(() => door.truncateValue({ a: 1 }, { limit: 10, measure: () => -1 }))
				.code,
		).toBe('bound')
		expect(captureContractError(() => door.truncateValue(Number.NaN, { limit: 10 })).code).toBe(
			'bound',
		)
		expect(captureContractError(() => door.truncateValue({ a: 1 }, { limit: -1 })).code).toBe(
			'bound',
		)
	})
})
