import type { AuditFault, Infer, AuditFaultShape } from '@src/core'
import { auditFaultShape, createContract, FaultShaper } from '@src/core'
import { inspectPinnedPrototype } from '../../setup.js'
import { describe, expect, expectTypeOf, it } from 'vitest'

describe('FaultShaper', () => {
	it('reuses the lazy declaration and builds independent equivalent declarations', () => {
		expect(auditFaultShape()).toBe(FaultShaper.shape)
		expect(auditFaultShape()).toBe(auditFaultShape())
		const fresh = new FaultShaper().build()
		expect(fresh).not.toBe(auditFaultShape())
		expect(fresh).toEqual(auditFaultShape())
		expect(createContract(fresh).is({ reason: 'extra', path: [] })).toBe(true)
		expectTypeOf<Infer<AuditFaultShape>>().toExtend<AuditFault>()
	})

	it('admits a type fault that expected a function', () => {
		expect(
			createContract(new FaultShaper().build()).is({
				reason: 'type',
				path: ['upgrade'],
				expected: 'function',
				received: '"migrate"',
			}),
		).toBe(true)
	})

	it('pins prototype members and freezes its constructor while keeping lazy static shape caching', () => {
		for (const member of inspectPinnedPrototype(FaultShaper.prototype)) {
			expect(member.configurable).toBe(false)
			expect(member.writable).toBe(false)
			expect(member.replaced).toBe(false)
		}
		expect(Object.isFrozen(FaultShaper)).toBe(true)
		const desc = Object.getOwnPropertyDescriptor(FaultShaper, 'shape')
		expect(desc?.configurable).toBe(false)
		expect(typeof desc?.get).toBe('function')
		expect(() => Object.defineProperty(FaultShaper, 'shape', { get: () => undefined })).toThrow(
			TypeError,
		)
		expect(FaultShaper.shape).toBe(FaultShaper.shape)
	})
})
