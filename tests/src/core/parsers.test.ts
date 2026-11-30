import { describe, expect, it } from 'vitest'
import {
	attempt,
	arrayOf,
	isArray,
	isBoolean,
	isFiniteNumber,
	isInteger,
	isJSONPrimitive,
	isJSONValue,
	isNull,
	isNumber,
	isRecord,
	isString,
	JSON_SCHEMA_TYPES,
	literalOf,
	parseArray,
	parseArrayField,
	parseBoolean,
	parseBooleanField,
	parseEnum,
	parseEnumValues,
	parseEnumField,
	parseInteger,
	parseIntegerField,
	parseJSON,
	parseJSONAs,
	parseJSONValue,
	parseJSONValueField,
	parseNull,
	parseNullField,
	parseNumber,
	parseNumberField,
	parseRecord,
	parseRecordField,
	parseString,
	parseStringField,
	recordOf,
} from '@src/core'
import {
	buildSparseArray,
	acceptRecognition,
	captureContractError,
	createRevokedArrayProxy,
	createThrowingGetter,
	denyRecognition,
	replaceIntrinsic,
	soundnessViolations,
	throwHostileAccess,
} from '../../setup.js'

describe('primitive parsers', () => {
	it('`parseString` returns strings as-is and coerces finite numbers', () => {
		expect(parseString('hi')).toBe('hi')
		expect(parseString('')).toBe('')
		expect(parseString(42)).toBe('42')
		expect(parseString(-3.5)).toBe('-3.5')
		expect(parseString(Number.NaN)).toBeUndefined()
		expect(parseString(Number.POSITIVE_INFINITY)).toBeUndefined()
		expect(parseString(true)).toBeUndefined()
		expect(parseString({})).toBeUndefined()
		expect(parseString(null)).toBeUndefined()
	})

	it('`parseNumber` accepts finite numbers and numeric strings', () => {
		expect(parseNumber(42)).toBe(42)
		expect(Object.is(parseNumber(-0), -0)).toBe(true)
		expect(parseNumber('42')).toBe(42)
		expect(parseNumber(' 3.14 ')).toBe(3.14)
		expect(parseNumber('  42')).toBe(42)
		expect(parseNumber('')).toBeUndefined()
		expect(parseNumber('   ')).toBeUndefined()
		expect(parseNumber('abc')).toBeUndefined()
		expect(parseNumber(Number.NaN)).toBeUndefined()
		expect(parseNumber(Number.POSITIVE_INFINITY)).toBeUndefined()
		expect(parseNumber(true)).toBeUndefined()
		// Clause-A edge sweep: JS numeric-literal quirks Number(...) honors.
		expect(parseNumber('0x10')).toBe(16)
		expect(parseNumber('.5')).toBe(0.5)
		expect(parseNumber('5.')).toBe(5)
		expect(parseNumber('1e999')).toBeUndefined()
		expect(parseNumber('1_000')).toBeUndefined()
	})

	it('`parseInteger` rejects fractional numbers', () => {
		expect(parseInteger(42)).toBe(42)
		expect(Object.is(parseInteger(-0), -0)).toBe(true)
		expect(parseInteger('42')).toBe(42)
		expect(parseInteger(3.14)).toBeUndefined()
		expect(parseInteger('3.14')).toBeUndefined()
		expect(parseInteger('abc')).toBeUndefined()
		expect(parseInteger(2 ** 53)).toBe(2 ** 53)
	})

	it('`parseBoolean` accepts booleans and their string/number spellings', () => {
		expect(parseBoolean(true)).toBe(true)
		expect(parseBoolean(false)).toBe(false)
		expect(parseBoolean('true')).toBe(true)
		expect(parseBoolean('false')).toBe(false)
		expect(parseBoolean('1')).toBe(true)
		expect(parseBoolean('0')).toBe(false)
		expect(parseBoolean(1)).toBe(true)
		expect(parseBoolean(0)).toBe(false)
		expect(parseBoolean('yes')).toBeUndefined()
		expect(parseBoolean(2)).toBeUndefined()
		expect(parseBoolean(null)).toBeUndefined()
	})

	it('`parseNull` accepts only null, returning null (not undefined) on success', () => {
		expect(parseNull(null)).toBeNull()
		expect(parseNull('null')).toBeUndefined()
		expect(parseNull(undefined)).toBeUndefined()
		expect(parseNull(0)).toBeUndefined()
	})
})

describe('structural parsers', () => {
	it('`parseRecord` narrows a plain record by reference', () => {
		const record = { a: 1 }
		expect(parseRecord(record)).toBe(record)
		const frozen = Object.freeze({ a: 1 })
		expect(parseRecord(frozen)).toBe(frozen)
		const nullPrototype = Object.assign(Object.create(null), { a: 1 })
		expect(parseRecord(nullPrototype)).toBe(nullPrototype)
		const inherited = Object.create({ inherited: 1 })
		expect(parseRecord(inherited)).toBeUndefined()
		expect(parseRecord([])).toBeUndefined()
		expect(parseRecord(null)).toBeUndefined()
		expect(parseRecord(new Date())).toBeUndefined()
	})

	it('`parseRecord` refuses a record whose advertised property cannot be read', () => {
		const error = captureContractError(() => parseRecord(createThrowingGetter()))
		expect(error.code).toBe('structure')
		expect(error.message).toBe('parseRecord: value could not be read')
	})

	it('`parseArray` narrows an array by reference, optionally guarding elements', () => {
		const numbers = [1, 2, 3]
		expect(parseArray(numbers)).toBe(numbers)
		expect(parseArray(numbers, isNumber)).toBe(numbers)
		expect(parseArray([1, '2'], isNumber)).toBeUndefined()
		expect(parseArray('x')).toBeUndefined()
		expect(parseArray({})).toBeUndefined()
	})

	it('`parseArray` returns undefined for hostile input and throwing element guards', () => {
		const hostile = createRevokedArrayProxy()
		expect(() => parseArray(hostile, isString)).not.toThrow()
		expect(parseArray(hostile, isString)).toBeUndefined()
		expect(() =>
			parseArray(['value'], (_value: unknown): _value is string => throwHostileAccess()),
		).not.toThrow()
		expect(
			parseArray(['value'], (_value: unknown): _value is string => throwHostileAccess()),
		).toBeUndefined()
	})

	it('`parseArray` rejects sparse arrays when guarding elements', () => {
		expect(parseArray(buildSparseArray(), isString)).toBeUndefined()
	})

	it('`parseArray` refuses split index membership and accepts the dense control', () => {
		const split = new Proxy([1, 2], {
			ownKeys() {
				return ['0', 'length']
			},
			getOwnPropertyDescriptor(target, property) {
				return property === '0' ? undefined : Reflect.getOwnPropertyDescriptor(target, property)
			},
		})

		expect(parseArray(split, isNumber)).toBeUndefined()
		expect(parseArray([1, 2], isNumber)).toEqual([1, 2])
	})

	it('`parseArray` reads dense indices rather than caller-defined iteration', () => {
		const value = [1, 2]
		Object.defineProperty(value, Symbol.iterator, {
			value() {
				throw new Error('iterator must not run')
			},
		})

		expect(parseArray(value, isNumber)).toBe(value)
	})

	it('`parseArray` returns undefined for a malformed array length view', () => {
		const value = new Proxy([1, 2, 3], {
			get(target, key, receiver) {
				return key === 'length' ? -1 : Reflect.get(target, key, receiver)
			},
		})

		expect(parseArray(value, isNumber)).toBeUndefined()
	})

	it('`parseEnum` matches one of the allowed literals', () => {
		const allowed: readonly ['a', 'b'] = ['a', 'b']
		expect(parseEnum('a', allowed)).toBe('a')
		expect(parseEnum('b', allowed)).toBe('b')
		expect(parseEnum('c', allowed)).toBeUndefined()
		expect(parseEnum(1, allowed)).toBeUndefined()
	})

	it('`parseEnum` widens to number and boolean literals, matching by identity only', () => {
		expect(parseEnum(1, [1, 2])).toBe(1)
		expect(parseEnum(true, [true, false])).toBe(true)
		// No cross-type coercion — a numeric-looking string never matches a number literal.
		expect(parseEnum('1', [1])).toBeUndefined()
		// Object.is semantics: NaN matches its own literal (unlike ===).
		expect(parseEnum(Number.NaN, [Number.NaN])).toBe(Number.NaN)
	})

	it('`parseEnum` preserves signed-zero soundness with literalOf SameValueZero membership', () => {
		const allowed: readonly [0] = [0]

		expect(literalOf(...allowed)(-0)).toBe(true)
		expect(Object.is(parseEnum(-0, allowed), -0)).toBe(true)
	})

	it('`parseEnum` answers an empty, a holed, and a one-member vocabulary and a match at either end', () => {
		const holed = ['a', 'b']
		Reflect.deleteProperty(holed, '1')

		expect(parseEnum('a', [])).toBeUndefined()
		expect(parseEnum('a', ['a'])).toBe('a')
		expect(parseEnum('b', ['a'])).toBeUndefined()
		expect(parseEnum('a', holed)).toBeUndefined()
		expect(parseEnum('z', ['z', 'y', 'x'])).toBe('z')
		expect(parseEnum('x', ['z', 'y', 'x'])).toBe('x')
	})

	it('`parseEnum` returns undefined when the allowed array is a revoked Proxy', () => {
		const allowed = createRevokedArrayProxy<string>()

		expect(() => parseEnum('value', allowed)).not.toThrow()
		expect(parseEnum('value', allowed)).toBeUndefined()
	})

	it('`parseEnum` ignores caller-defined vocabulary iteration alongside `parseEnumField`', () => {
		const allowed = ['indexed']
		const iterated = ['iterated']
		Object.defineProperty(allowed, Symbol.iterator, {
			value: iterated[Symbol.iterator].bind(iterated),
		})

		expect(parseEnum('indexed', allowed)).toBe('indexed')
		expect(parseEnum('iterated', allowed)).toBeUndefined()
		expect(parseEnumField({ value: 'indexed' }, 'value', allowed)).toBe('indexed')
		expect(parseEnumField({ value: 'iterated' }, 'value', allowed)).toBeUndefined()
	})

	it('`parseEnum` asks membership of its own snapshot while the array members lie', () => {
		const answers = replaceIntrinsic(Array.prototype, 'includes', acceptRecognition, () =>
			replaceIntrinsic(Array.prototype, 'some', acceptRecognition, () => [
				parseEnum('zzz', ['a', 'b']),
				parseEnum('b', ['a', 'b']),
				parseEnum(0, [-0]),
			]),
		)

		expect(answers).toEqual([undefined, 'b', 0])
	})

	it('`parseEnum` refuses an impossible reported length without caller iteration', () => {
		const iterated = ['iterated']
		const allowed = new Proxy(['indexed'], {
			get(target, key, receiver) {
				if (key === 'length') return 2 ** 32
				if (key === Symbol.iterator) return iterated[Symbol.iterator].bind(iterated)
				return Reflect.get(target, key, receiver)
			},
		})

		expect(parseEnum('iterated', allowed)).toBeUndefined()
	})

	it('`parseJSONValue` narrows a cycle-safe JSON tree by reference', () => {
		const tree = { nested: [1, 'x', null] }
		expect(parseJSONValue(tree)).toBe(tree)
		expect(parseJSONValue(Number.NaN)).toBeUndefined()
		expect(parseJSONValue(Number.POSITIVE_INFINITY)).toBeUndefined()
		expect(parseJSONValue(() => 1)).toBeUndefined()
		expect(parseJSONValue(new Date())).toBeUndefined()

		const cyclic: Record<string, unknown> = { a: 1 }
		cyclic.self = cyclic
		expect(parseJSONValue(cyclic)).toBeUndefined()
	})

	it('`parseJSONValue` distinguishes an unreadable tree from an invalid JSON value', () => {
		expect(parseJSONValue(Number.NaN)).toBeUndefined()
		const error = captureContractError(() => parseJSONValue(createThrowingGetter()))
		expect(error.code).toBe('structure')
		expect(error.message).toBe('parseJSONValue: value could not be read')
	})
})

describe('record-field parsers', () => {
	it('reads and parses fields by key', () => {
		const record: Record<string, unknown> = {
			name: 'Ada',
			count: '42',
			ratio: 3.5,
			active: 'true',
			meta: { nested: 1 },
			tags: [1, 2],
			role: 'admin',
		}
		const allowed: readonly ['admin', 'guest'] = ['admin', 'guest']

		expect(parseStringField(record, 'name')).toBe('Ada')
		expect(parseNumberField(record, 'count')).toBe(42)
		expect(parseIntegerField(record, 'ratio')).toBeUndefined()
		expect(parseBooleanField(record, 'active')).toBe(true)
		expect(parseRecordField(record, 'meta')).toEqual({ nested: 1 })
		expect(parseArrayField(record, 'tags', isNumber)).toEqual([1, 2])
		expect(parseEnumField(record, 'role', allowed)).toBe('admin')
		expect(parseStringField(record, 'missing')).toBeUndefined()
	})

	it('reads and parses nested fields by key path', () => {
		const record: Record<string, unknown> = {
			user: {
				profile: { name: 'Ada', age: '36', admin: 'true' },
				roles: ['admin', 'editor'],
			},
		}
		const allowed: readonly ['admin', 'guest'] = ['admin', 'guest']

		expect(parseStringField(record, ['user', 'profile', 'name'])).toBe('Ada')
		expect(parseNumberField(record, ['user', 'profile', 'age'])).toBe(36)
		expect(parseBooleanField(record, ['user', 'profile', 'admin'])).toBe(true)
		expect(parseRecordField(record, ['user', 'profile'])).toEqual({
			name: 'Ada',
			age: '36',
			admin: 'true',
		})
		expect(parseArrayField(record, ['user', 'roles'], isString)).toEqual(['admin', 'editor'])
		// An array element reached by string index along the path.
		expect(parseEnumField(record, ['user', 'roles', '0'], allowed)).toBe('admin')
	})

	it('rejects inherited fields and roots that are not records', () => {
		const defaults = { role: 'admin', count: 7, flag: true }
		const inherited = Object.create(defaults)
		const nested = { defaults: Object.create(defaults) }

		expect(isRecord(inherited)).toBe(false)
		expect(parseStringField(inherited, 'role')).toBeUndefined()
		expect(parseIntegerField(inherited, 'count')).toBeUndefined()
		expect(parseBooleanField(inherited, 'flag')).toBeUndefined()
		expect(parseEnumField(inherited, 'role', ['admin', 'member'])).toBeUndefined()
		expect(parseStringField(nested, ['defaults', 'role'])).toBeUndefined()
	})

	it('`parseNullField` reads present, absent, and nested paths alongside `parseJSONValueField`', () => {
		const record: Record<string, unknown> = {
			flag: null,
			present: 'not null',
			tree: { nested: [1, 'x', null] },
			user: { profile: { setting: null } },
		}

		expect(parseNullField(record, 'flag')).toBeNull()
		expect(parseNullField(record, 'present')).toBeUndefined()
		expect(parseNullField(record, 'missing')).toBeUndefined()
		expect(parseNullField(record, ['user', 'profile', 'setting'])).toBeNull()

		expect(parseJSONValueField(record, 'tree')).toEqual({ nested: [1, 'x', null] })
		expect(parseJSONValueField(record, 'missing')).toBeUndefined()
		expect(parseJSONValueField(record, ['user', 'profile', 'setting'])).toBeNull()
	})

	it('`parseNullField` never throws against a hostile getter alongside `parseJSONValueField`', () => {
		const hostile = Object.defineProperty({}, 'a', {
			enumerable: true,
			configurable: true,
			get(): unknown {
				throw new Error('hostile getter')
			},
		})
		expect(() => parseNullField(hostile, 'a')).not.toThrow()
		expect(parseNullField(hostile, 'a')).toBeUndefined()
		expect(() => parseJSONValueField(hostile, 'a')).not.toThrow()
		expect(parseJSONValueField(hostile, 'a')).toBeUndefined()
	})
})

describe('parse ↔ guard soundness', () => {
	it('`parseString` agrees with `isString`', () => {
		expect(soundnessViolations(isString, parseString)).toEqual([])
	})

	it('`parseNumber` agrees with `isFiniteNumber`', () => {
		expect(soundnessViolations(isFiniteNumber, parseNumber)).toEqual([])
	})

	it('`parseInteger` agrees with `isInteger`', () => {
		expect(soundnessViolations(isInteger, parseInteger)).toEqual([])
	})

	it('`parseBoolean` agrees with `isBoolean`', () => {
		expect(soundnessViolations(isBoolean, parseBoolean)).toEqual([])
	})

	it('`parseRecord` agrees with `isRecord`', () => {
		const records = [{}, { a: 1 }, Object.freeze({ a: 1 }), Object.create(null)]
		for (const record of records) {
			expect(isRecord(record)).toBe(true)
			expect(parseRecord(record)).toBe(record)
		}
	})

	it('`parseArray` agrees with `arrayOf(isNumber)` when guarded', () => {
		expect(soundnessViolations(arrayOf(isNumber), (value) => parseArray(value, isNumber))).toEqual(
			[],
		)
	})

	it('`parseArray` agrees with `isArray` when unguarded', () => {
		expect(soundnessViolations(isArray, (value) => parseArray(value))).toEqual([])
	})

	it('`parseEnum` agrees with `literalOf`', () => {
		const allowed: readonly ['hello', 'abc'] = ['hello', 'abc']
		expect(
			soundnessViolations(literalOf(...allowed), (value) => parseEnum(value, allowed)),
		).toEqual([])
	})

	it('`parseEnum` agrees with `literalOf` for mixed numeric and boolean literals', () => {
		const allowed: readonly [1, 2, true] = [1, 2, true]
		expect(
			soundnessViolations(literalOf(...allowed), (value) => parseEnum(value, allowed)),
		).toEqual([])
	})

	it('`parseNull` agrees with `isNull`', () => {
		expect(soundnessViolations(isNull, parseNull)).toEqual([])
	})

	it('`parseJSONValue` agrees with `isJSONValue`', () => {
		expect(
			soundnessViolations(isJSONValue, (value) => {
				const outcome = attempt(() => parseJSONValue(value))
				return outcome.success ? outcome.value : undefined
			}),
		).toEqual([])
	})
})

describe('JSON parsers', () => {
	it('`parseJSON` returns parsed values and undefined on malformed input', () => {
		expect(parseJSON('{"a":1}')).toEqual({ a: 1 })
		expect(parseJSON('[1,2,3]')).toEqual([1, 2, 3])
		expect(parseJSON('"hi"')).toBe('hi')
		expect(parseJSON('42')).toBe(42)
		expect(parseJSON('true')).toBe(true)
		expect(parseJSON('null')).toBeNull()
		expect(parseJSON('not json')).toBeUndefined()
		expect(parseJSON('{bad}')).toBeUndefined()
		expect(parseJSON('')).toBeUndefined()
	})

	it('`parseJSONAs` validates the parsed value with the supplied guard', () => {
		const isConfig = recordOf({ host: isString, tags: arrayOf(isString) })
		expect(parseJSONAs('{"host":"localhost","tags":["a","b"]}', isConfig)).toEqual({
			host: 'localhost',
			tags: ['a', 'b'],
		})
		// Parsed, but the guard rejects it (tags missing).
		expect(parseJSONAs('{"host":"localhost"}', isConfig)).toBeUndefined()
		// Never throws on malformed input.
		expect(parseJSONAs('not json', isConfig)).toBeUndefined()
	})

	it('`parseJSONAs` returns undefined when the supplied guard throws', () => {
		expect(() =>
			parseJSONAs('{"value":true}', (_value: unknown): _value is { readonly value: boolean } =>
				throwHostileAccess(),
			),
		).not.toThrow()
		expect(
			parseJSONAs('{"value":true}', (_value: unknown): _value is { readonly value: boolean } =>
				throwHostileAccess(),
			),
		).toBeUndefined()
	})

	it('`parseJSONAs` composes with `isJSONPrimitive`', () => {
		expect(parseJSONAs('42', isJSONPrimitive)).toBe(42)
		expect(parseJSONAs('"hi"', isJSONPrimitive)).toBe('hi')
		expect(parseJSONAs('null', isJSONPrimitive)).toBeNull()
		expect(parseJSONAs('{"a":1}', isJSONPrimitive)).toBeUndefined()
	})

	it('`JSON_SCHEMA_TYPES` drives the schema-type vocabulary via the shipped primitives', () => {
		expect(parseEnum('object', JSON_SCHEMA_TYPES)).toBe('object')
		expect(parseEnum('integer', JSON_SCHEMA_TYPES)).toBe('integer')
		expect(parseEnum('widget', JSON_SCHEMA_TYPES)).toBeUndefined()
		// literalOf over the same vocabulary is the schema-type guard.
		const isSchemaType = literalOf(...JSON_SCHEMA_TYPES)
		expect(isSchemaType('string')).toBe(true)
		expect(isSchemaType('Date')).toBe(false)
	})
})

describe('coercion answered through an unredirectable vocabulary', () => {
	// A coercer that returns a value outside its own allowed list is the guard
	// defect in parser form, and `parseEnum` is the door it arrived through:
	// `Set.prototype.has = () => true` made `parseEnum('zzz', ['a', 'b'])` answer
	// `'zzz'`.

	it('`parseEnum` answers undefined for a non-member while Set.prototype.has answers true', () => {
		const answers = replaceIntrinsic(Set.prototype, 'has', acceptRecognition, () => ({
			member: parseEnum('a', ['a', 'b']),
			stranger: parseEnum('zzz', ['a', 'b']),
			crossType: parseEnum('1', [1]),
		}))

		expect(answers).toEqual({ member: 'a', stranger: undefined, crossType: undefined })
	})

	it('`parseEnum` answers the member while Set.prototype.has answers false', () => {
		const answers = replaceIntrinsic(Set.prototype, 'has', denyRecognition, () =>
			parseEnum('a', ['a', 'b']),
		)

		expect(answers).toBe('a')
	})

	it('`parseEnumField` inherits the same answer through its field reader', () => {
		const answers = replaceIntrinsic(Set.prototype, 'has', acceptRecognition, () => ({
			member: parseEnumField({ role: 'a' }, 'role', ['a', 'b']),
			stranger: parseEnumField({ role: 'zzz' }, 'role', ['a', 'b']),
		}))

		expect(answers).toEqual({ member: 'a', stranger: undefined })
	})

	it('stays sound with its paired guard under the same lie', () => {
		const answers = replaceIntrinsic(Set.prototype, 'has', acceptRecognition, () => {
			const parsed = parseEnum('zzz', ['a', 'b'])
			return { parsed, guarded: literalOf('a', 'b')('zzz') }
		})

		expect(answers).toEqual({ parsed: undefined, guarded: false })
	})
})

describe('parseEnumValues', () => {
	it('ends after the first invalid indexed member without reading later members', () => {
		const values = Object.defineProperty(['a', 'invalid', 'b'], '2', {
			get() {
				throw new Error('past the invalid member')
			},
		})
		expect(Array.from(parseEnumValues(values, ['a', 'b']))).toEqual(['a', undefined])
		expect(Array.from(parseEnumValues(['a', 'b'], ['a', 'b']))).toEqual(['a', 'b'])
		expect(Array.from(parseEnumValues([], ['a']))).toEqual([])
	})
})
