import type { ContractShape } from '@src/core'
import {
	CLONE_NODE_LIMIT,
	createContract,
	objectShape,
	optionalShape,
	ownShape,
	seededRandom,
	ShapePass,
	stringShape,
} from '@src/core'
import {
	buildAllSealableBuilders,
	buildAlternatingCategoryShape,
	buildCyclicRecord,
	buildGetterFieldShape,
	captureContractError,
	createRevokedProxy,
	inspectPinnedPrototype,
} from '../../setup.js'
import { describe, expect, it } from 'vitest'

describe('ShapePass', () => {
	it('pins every prototype member and freezes constructor statics', () => {
		for (const member of inspectPinnedPrototype(ShapePass.prototype)) {
			expect(member.configurable).toBe(false)
			expect(member.writable).toBe(false)
			expect(member.replaced).toBe(false)
		}
		expect(Object.isFrozen(ShapePass)).toBe(true)
		for (const key of ['seal', 'expansionOf', 'polluted', 'tampered']) {
			const desc = Object.getOwnPropertyDescriptor(ShapePass, key)
			expect(desc?.configurable).toBe(false)
			expect(desc?.writable).toBe(false)
			expect(() => Object.defineProperty(ShapePass, key, { value: () => undefined })).toThrow(
				TypeError,
			)
		}
	})

	it('refuses to seal accessors, live patterns, symbol containers, mutable sub-containers, and cyclic payloads', () => {
		const alternating = buildAlternatingCategoryShape()
		captureContractError(() => Reflect.apply(ShapePass.seal, ShapePass, [alternating]))
		expect(Reflect.apply(ShapePass.expansionOf, ShapePass, [alternating])).toBeUndefined()
		captureContractError(() => Reflect.apply(createContract, undefined, [alternating]))

		const getterMode = buildGetterFieldShape('union', 'mode', 'anyOf')
		Object.defineProperty(getterMode, 'variants', {
			value: Object.freeze([stringShape()]),
			enumerable: true,
			configurable: false,
			writable: false,
		})
		captureContractError(() => Reflect.apply(ShapePass.seal, ShapePass, [getterMode]))
		expect(Reflect.apply(ShapePass.expansionOf, ShapePass, [getterMode])).toBeUndefined()

		const getterMin = buildGetterFieldShape('string', 'min', 1)
		captureContractError(() => Reflect.apply(ShapePass.seal, ShapePass, [getterMin]))
		expect(Reflect.apply(ShapePass.expansionOf, ShapePass, [getterMin])).toBeUndefined()

		const patternShape = stringShape({ pattern: /^[a-z]+$/ })
		expect(ShapePass.expansionOf(patternShape)).toBeUndefined()

		const getterPattern = buildGetterFieldShape('string', 'pattern', Object.freeze(/^[a-z]+$/))
		Reflect.apply(ShapePass.seal, ShapePass, [getterPattern])
		expect(Reflect.apply(ShapePass.expansionOf, ShapePass, [getterPattern])).toBeUndefined()

		const symbolValues = Object.assign(['a'], { [Symbol('tag')]: 1 })
		const symbolLiteral: ContractShape = {
			category: 'literal',
			values: Object.freeze(symbolValues),
		}
		ShapePass.seal(symbolLiteral)
		expect(ShapePass.expansionOf(symbolLiteral)).toBeUndefined()

		const mutableProps: Record<string, ContractShape> = { a: stringShape() }
		const mutableObj: ContractShape = { category: 'object', properties: mutableProps }
		ShapePass.seal(mutableObj)
		expect(ShapePass.expansionOf(mutableObj)).toBeUndefined()
		Reflect.set(mutableProps, 'a', { category: 'bogus' })
		captureContractError(() => createContract(mutableObj))

		const cyclicRaw: Record<string, unknown> = { category: 'raw', schema: buildCyclicRecord() }
		captureContractError(() => Reflect.apply(ShapePass.seal, ShapePass, [cyclicRaw]))
		expect(Reflect.apply(ShapePass.expansionOf, ShapePass, [cyclicRaw])).toBeUndefined()
	})

	it('seals all 20 builders cleanly and compiles identically to unsealed declarations', () => {
		for (const [name, built] of buildAllSealableBuilders()) {
			expect(ShapePass.expansionOf(built)).toBeGreaterThanOrEqual(1)
			const sealed = createContract(built)
			const unsealed = createContract(ownShape(built))
			expect(sealed.schema).toEqual(unsealed.schema)
			const sample = name === 'rawShape' ? 'a' : sealed.generate(seededRandom(7))
			expect(sealed.is(sample)).toBe(unsealed.is(sample))
			expect(sealed.parse(sample)).toEqual(unsealed.parse(sample))
			expect(sealed.audit(sample)).toEqual(unsealed.audit(sample))
			expect(sealed.explain(sample)).toEqual(unsealed.explain(sample))
		}
		const optionalLeaf = optionalShape(stringShape(), { default: 'x' })
		expect(ShapePass.expansionOf(optionalLeaf)).toBeUndefined()
		expect(ShapePass.expansionOf(objectShape({ x: optionalLeaf }))).toBe(3)
	})

	it('validates budget.left at construction and execution without upfront caller mutation', () => {
		const readonlyBudget = Object.freeze({ left: 10 })
		const readonlyError = captureContractError(() =>
			Reflect.construct(ShapePass, [stringShape(), readonlyBudget]),
		)
		expect(readonlyError.code).toBe('structure')

		const getterBudget = Object.defineProperty({}, 'left', {
			get() {
				return 10
			},
			enumerable: true,
			configurable: true,
		})
		expect(
			captureContractError(() => Reflect.construct(ShapePass, [stringShape(), getterBudget])).code,
		).toBe('structure')

		for (const bad of [
			{ left: Number.NaN },
			{ left: Number.POSITIVE_INFINITY },
			{ left: 1.5 },
			createRevokedProxy(),
		]) {
			expect(
				captureContractError(() => Reflect.construct(ShapePass, [stringShape(), bad])).code,
			).toBe('structure')
		}

		// Non-mutation upfront for large caller budget
		const largeBudget = { left: CLONE_NODE_LIMIT + 50 }
		const pass = new ShapePass(objectShape({ a: stringShape() }), largeBudget)
		expect(largeBudget.left).toBe(CLONE_NODE_LIMIT + 50)
		expect(pass.validate()).toBe(2)
		expect(largeBudget.left).toBeLessThan(CLONE_NODE_LIMIT + 50)
		expect(largeBudget.left).toBeGreaterThan(CLONE_NODE_LIMIT)

		// Post-construction mutation to non-writable or invalid value refuses on validate()
		const toctouBudget = { left: 20 }
		const toctouPass = new ShapePass(objectShape({ a: stringShape() }), toctouBudget)
		Object.freeze(toctouBudget)
		expect(captureContractError(() => toctouPass.validate()).code).toBe('structure')

		const nanBudget = { left: 20 }
		const nanPass = new ShapePass(objectShape({ a: stringShape() }), nanBudget)
		nanBudget.left = Number.NaN
		expect(captureContractError(() => nanPass.validate()).code).toBe('structure')
	})
})
