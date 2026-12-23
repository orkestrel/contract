import type {
	AuditorFunction,
	ContractInterface,
	ContractRefusal,
	ContractShape,
	Guard,
	LazyContractInterface,
	OwnerFunction,
	Parser,
	RandomFunction,
	ReporterFunction,
	Result,
	SeederFunction,
} from './types.js'
import { INTRINSICS } from './constants.js'
import { ownShape } from './cloners.js'
import { ContractError } from './errors.js'
import { attempt, contain, failure, isFailure, pinMembers } from './helpers.js'
import { ContractCompiler } from './ContractCompiler.js'
import { ShapePass } from './ShapePass.js'

/**
 * Owns a contract whose function members compile together on the first call to any.
 *
 * @remarks
 * Construction takes ownership of an unsealed declaration through the {@link ownShape} helper
 * and keeps a sealed declaration directly, so later mutation of the caller's declaration cannot
 * alter the published schema or deferred artifacts. Each published member is a plain function
 * with one identity, so destructuring and spreading compile nothing.
 *
 * A compile can still fail for the host's reasons: a first call near the stack limit,
 * or a host whose members were replaced after this contract was created, which it
 * refuses to compile on because the result would outlive the replacement. Neither says
 * anything about a later call, which compiles afresh. Until then a guard answers
 * false, a parser answers `undefined` value, and the `own` member returns a refusal carrying
 * the failure as its cause, while the diagnostic and seed members publish the failure as
 * their doors do.
 *
 * @example
 * ```ts
 * const contract = new LazyContract(objectShape({ id: stringShape() })).publish()
 * contract.is({ id: 'a' }) // true
 * ```
 */
export class LazyContract implements LazyContractInterface {
	readonly #shape: ContractShape
	#pending: ContractCompiler | undefined
	#bundle: ContractInterface<unknown> | undefined

	/**
	 * Retains an owned declaration for deferred contract publication.
	 *
	 * @param shape - The contract declaration to own and publish
	 * @throws {ContractError} Thrown when an unsealed declaration cannot be owned
	 */
	constructor(shape: ContractShape) {
		const owned = contain(
			() => (ShapePass.expansionOf(shape) !== undefined ? shape : ownShape(shape)),
			'LazyContract',
		)
		this.#shape = owned
	}

	/**
	 * Compiles the schema from the owned declaration and publishes the deferred contract bundle.
	 *
	 * @returns The frozen contract bundle, in the key order the `ContractCompiler` class uses
	 * @throws {ContractError} Thrown when the owned declaration cannot emit a valid schema
	 */
	publish(): ContractInterface<unknown> {
		return contain(() => {
			const source = this.#bundle ?? (this.#pending ??= new ContractCompiler(this.#shape))
			return INTRINSICS.freeze({
				schema: source.schema,
				is: this.#is(),
				parse: this.#parse(),
				audit: this.#audit(),
				explain: this.#explain(),
				generate: this.#generate(),
				own: this.#own(),
			})
		}, 'LazyContract.publish')
	}

	#is(): Guard<unknown> {
		return (value: unknown): value is unknown => {
			const bundle = this.#bundle ?? this.#attempt()
			return bundle !== undefined && bundle.is(value)
		}
	}

	#parse(): Parser<unknown> {
		return (value: unknown): unknown => {
			const bundle = this.#bundle ?? this.#attempt()
			return bundle === undefined ? undefined : bundle.parse(value)
		}
	}

	// The bundle's type declares the value alone, so each diagnostic is read at the type it
	// compiled under, which also takes a root path.
	#audit(): AuditorFunction {
		return (value: unknown, path?: readonly string[]) => {
			const audit: AuditorFunction = (this.#bundle ?? this.#settle('compileAuditor')).audit
			return audit(value, path)
		}
	}

	#explain(): ReporterFunction {
		return (value: unknown, path?: readonly string[]) => {
			const explain: ReporterFunction = (this.#bundle ?? this.#settle('compileReporter')).explain
			return explain(value, path)
		}
	}

	#generate(): SeederFunction<unknown> {
		return (random?: RandomFunction): unknown =>
			(this.#bundle ?? this.#settle('compileGenerator')).generate(random)
	}

	// A compile that fails is a refusal like any other read failure, because `own` never throws.
	#own(): OwnerFunction<unknown> {
		return <V>(value: V): Result<V, ContractRefusal> => {
			const settled = attempt(() => this.#bundle ?? this.#settle('own'))
			if (isFailure(settled)) return failure({ faults: [], cause: settled.error })
			return settled.value.own(value)
		}
	}

	#attempt(): ContractInterface<unknown> | undefined {
		attempt(() => this.#settle('createContract'))
		return this.#bundle
	}

	// The pending compiler is dropped before it compiles, because a failure settles a
	// compiler for good, and this one must not answer a later call. The bundle alone is
	// kept after it compiles, so the compiler and its working set are free.
	#settle(door: string): ContractInterface<unknown> {
		return contain(() => {
			if (ShapePass.tampered()) {
				throw new ContractError(
					`${door}: a host member this contract compiles on was replaced after it was created`,
					{ code: 'structure', context: { path: [], shape: 'contract' } },
				)
			}
			const compiler = this.#pending ?? new ContractCompiler(this.#shape)
			this.#pending = undefined
			const bundle = compiler.contract
			this.#bundle = bundle
			return bundle
		}, door)
	}

	static {
		pinMembers(LazyContract.prototype, 'LazyContract')
	}
}
