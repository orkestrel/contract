import { createContract, EvaluationScope } from '@src/core'
import { createRecorder } from '@orkestrel/test'
import {
	buildCleanPlan,
	buildCountedStore,
	captureContractError,
	inspectPinnedPrototype,
	STORE_DECLARATION,
} from '../../setup.js'
import { describe, expect, it } from 'vitest'

describe('EvaluationScope', () => {
	it.each([
		['an object', {}],
		['a function', encodeURI],
	])('opens a scope for %s that recalls a clean answer', (_name, value) => {
		const asked = createRecorder<readonly [unknown]>()
		const plan = buildCleanPlan(asked.handler)
		const answers = EvaluationScope.run(
			(subject) => [
				EvaluationScope.run(plan, subject, [], true),
				EvaluationScope.run(plan, subject, ['again'], true),
			],
			value,
		)
		expect(answers).toEqual([[], []])
		expect(asked.calls).toEqual([[value]])
	})

	it('asks the plan every time about a primitive, which no scope can hold', () => {
		const asked = createRecorder<readonly [unknown]>()
		const plan = buildCleanPlan(asked.handler)
		EvaluationScope.run(
			(subject) => [
				EvaluationScope.run(plan, subject, [], true),
				EvaluationScope.run(plan, subject, [], true),
			],
			'session',
		)
		expect(asked.calls).toEqual([['session'], ['session']])
	})

	it.each(['prototype', 'function'] as const)(
		'reads each declared member of a %s implementation one time across an audit and a parse in one scope',
		(form) => {
			const contract = createContract(STORE_DECLARATION)
			const reads = createRecorder<readonly [string]>()
			const store = buildCountedStore(form, reads.handler)
			const answers = EvaluationScope.run(
				(subject) => [contract.audit(subject), contract.parse(subject)],
				store,
			)
			expect(answers[0]).toEqual([])
			expect(answers[1]).toBe(store)
			expect(reads.calls).toEqual([['get'], ['set'], ['delete']])
			reads.clear()
			contract.audit(store)
			contract.parse(store)
			expect(reads.calls).toEqual([['get'], ['set'], ['delete'], ['get'], ['set'], ['delete']])
		},
	)

	it('pins prototype members, freezes constructor statics, and blocks Symbol.hasInstance redefinition', () => {
		for (const member of inspectPinnedPrototype(EvaluationScope.prototype)) {
			expect(member.configurable).toBe(false)
			expect(member.writable).toBe(false)
			expect(member.replaced).toBe(false)
		}
		expect(Object.isFrozen(EvaluationScope)).toBe(true)
		expect(() =>
			Object.defineProperty(EvaluationScope, Symbol.hasInstance, {
				value: () => true,
				configurable: true,
			}),
		).toThrow(TypeError)
		expect(() => Object.defineProperty(EvaluationScope, 'run', { value: () => undefined })).toThrow(
			TypeError,
		)
		const evalDesc = Object.getOwnPropertyDescriptor(EvaluationScope.prototype, 'evaluate')
		expect(evalDesc?.configurable).toBe(false)
		expect(evalDesc?.writable).toBe(false)
	})

	it('refuses a non-function plan on run and evaluate and memoizes direct evaluate calls', () => {
		const runError = captureContractError(() =>
			Reflect.apply(EvaluationScope.run, EvaluationScope, [null, {}]),
		)
		expect(runError.code).toBe('structure')
		expect(runError.context?.path).toEqual(['plan'])

		const scope = new EvaluationScope()
		const evalError = captureContractError(() =>
			Reflect.apply(Reflect.get(scope, 'evaluate'), scope, [null, {}]),
		)
		expect(evalError.code).toBe('structure')
		expect(evalError.context?.path).toEqual(['plan'])

		const asked = createRecorder<readonly [unknown]>()
		const plan = buildCleanPlan(asked.handler)
		const target = {}
		expect(Reflect.apply(Reflect.get(scope, 'evaluate'), scope, [plan, target, [], true])).toEqual(
			[],
		)
		expect(Reflect.apply(Reflect.get(scope, 'evaluate'), scope, [plan, target, [], true])).toEqual(
			[],
		)
		expect(asked.calls).toEqual([[target]])

		expect(
			Reflect.apply(Reflect.get(scope, 'evaluate'), scope, [plan, 'primitive', [], true]),
		).toEqual([])
		expect(asked.calls).toEqual([[target], ['primitive']])
	})
})
