// Node-only test seams. `workspace.md`'s project matrix lists this file as
// `src:server`'s setup, and `vite.config.ts` honours that: no project loads it
// through `setupFiles`, and `src:core` still loads only `setup.ts`. Ten
// `src:core` test files nevertheless IMPORT it directly, which is stated here
// rather than left for a reader to infer from the import graph.
//
// The reason is that the boundary is unavoidable, not convenient. A genuine
// foreign realm and a real collection round are host seams; a core test that
// simulated either would be the behavioural fake the test rules forbid, and
// cross-realm acceptance plus release-before-publication are core claims that
// no host-independent construction can drive. The `src:core` project runs in a
// Node environment, so the import resolves; what it does NOT do is make
// `src/core` itself host-dependent, because nothing here is reachable from the
// published graph. The rule this sits beside governs which setup a project
// LOADS; a test's direct import of a host seam is the narrower thing, and it is
// confined to the assertions that genuinely need a host.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { dirname, resolve } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'
import { setFlagsFromString } from 'node:v8'
import { isMainThread } from 'node:worker_threads'
import type { Matrix, MatrixCase, MatrixValue, StateScenario } from '@orkestrel/test'
import { filterMatrixDistinct, requireValue } from '@orkestrel/test'
import type { ContractError, ContractInterface, ContractShape, StringShape } from '@src/core'
import * as core from '@src/core'
import {
	attempt,
	ContractCompiler,
	createContract,
	isContractError,
	isFunction,
	objectOf,
	objectShape,
	optionalShape,
	ShapeValidator,
	stringShape,
} from '@src/core'
import {
	captureContractError,
	ObservedShape,
	pollutePrototypeData,
	ReentrantShape,
	replaceIntrinsic,
} from './setup.js'

/**
 * Requests collection of weakly referenced objects from the real V8 collector.
 *
 * @param references - Weak references to request collection for
 * @returns A promise that settles after bounded pressure and collection rounds
 */
export async function requestWeakReferenceCollection(
	references: ReadonlyArray<WeakRef<object>>,
): Promise<void> {
	setFlagsFromString('--expose_gc')
	try {
		const collector: unknown = runInNewContext('gc')
		if (typeof collector !== 'function') throw new Error('expected an exposed collector')

		const rounds = Array.from({ length: 40 }).values()
		while (!rounds.next().done && references.some((reference) => reference.deref() !== undefined)) {
			await setImmediate()
			const pressure = Array.from({ length: 2_000 }, () => new Uint8Array(4_096))
			Reflect.apply(collector, undefined, [])
			pressure.length = 0
		}
	} finally {
		setFlagsFromString('--no-expose_gc')
	}
}

export function createForeignRegExp(source: string, flags = ''): unknown {
	return runInNewContext('new RegExp(source, flags)', { flags, source })
}

/**
 * Creates a minimal string declaration in a genuine foreign JavaScript realm.
 *
 * @returns A foreign-realm `{ category: 'string' }` record as `unknown`
 */
export function createForeignStringShape(): unknown {
	return runInNewContext("({ category: 'string' })")
}

/**
 * Creates a fresh foreign JavaScript realm's own `Object.prototype`.
 *
 * @remarks
 * Every call builds a new realm, so a test may install an inherited member on
 * the returned prototype without polluting this realm's `Object.prototype` or
 * any other fixture's.
 *
 * @returns A genuine foreign realm's `Object.prototype`
 * @throws {Error} When the foreign realm does not yield an object prototype
 *
 * @example
 * ```ts
 * Object.setPrototypeOf(node, createForeignPrototype()) // still a plain record
 * ```
 */
export function createForeignPrototype(): object {
	const prototype: unknown = runInNewContext('Object.prototype')
	if (typeof prototype !== 'object' || prototype === null) {
		throw new Error('createForeignPrototype: expected a foreign object prototype')
	}
	return prototype
}

/**
 * Creates an ordinary record in a genuine foreign JavaScript realm.
 *
 * @returns A foreign-realm `{ value: 1 }` record as `unknown`
 *
 * @example
 * ```ts
 * isRecord(createForeignRecord()) // true
 * ```
 */
export function createForeignRecord(): unknown {
	return runInNewContext('({ value: 1 })')
}

/** Holds the guards and combinators a combinator bench times, from one contract build. */
export type ContractEntry = Pick<
	typeof core,
	'arrayOf' | 'isFiniteNumber' | 'isRecord' | 'isString' | 'optionalOf' | 'recordOf'
>

/** Holds the settings a bench process reads from its environment. */
export interface BenchSettings {
	/** The build under `tmp/probes/<arm>/index.js`, or `undefined` for `@src/core`. */
	readonly arm: string | undefined
	/** The git blob hash the arm's entry must have. */
	readonly hash: string | undefined
	/** The fraction of a reading's work each reading spins on after its calls. */
	readonly pad: number
	/** The path the process record is written to, or `undefined` for no record. */
	readonly record: string | undefined
}

/** Describes one bench cell: its settings, its title, and the guard calls in one reading. */
export interface BenchCell extends BenchSettings {
	/** The case title the record names. */
	readonly title: string
	/** The back-to-back calls one reading times. */
	readonly calls: number
}

/** Holds one timed reading: the wall of its calls and the wall with its pad. */
export interface BenchSample {
	/** The wall of the calls, in milliseconds. */
	readonly work: number
	/** The reading, in milliseconds: the work, and the pad spun after it. */
	readonly wall: number
}

/** Holds the tinybench latency figures a bench record reports and never gates on. */
export interface BenchLatency {
	/** The count of samples tinybench took. */
	readonly samplesCount: number
	/** The median sample, in milliseconds. */
	readonly p50: number
	/** The mean sample, in milliseconds. */
	readonly mean: number
	/** The fastest sample, in milliseconds. */
	readonly min: number
	/** The slowest sample, in milliseconds. */
	readonly max: number
	/** The relative margin of error of the mean, in percent. */
	readonly rme: number
}

/** Runs a sampling function under fixed tinybench options and returns its latency figures. */
export type BenchRun = (
	sample: () => { readonly overriddenDuration: number },
	options: { readonly time: number; readonly iterations: number; readonly warmup: boolean },
) => Promise<{ readonly latency: BenchLatency }>

/** Holds the record one bench process writes for one cell. */
export interface BenchRecord {
	/** The arm the process loaded, `source` for `@src/core`. */
	readonly arm: string
	/** The case title. */
	readonly cell: string
	/** The back-to-back calls one reading times. */
	readonly calls: number
	/** The pad fraction. */
	readonly pad: number
	/** Every warmup reading, in order, in milliseconds. */
	readonly warmups: readonly number[]
	/** Every sample reading, in order, in milliseconds. */
	readonly samples: readonly number[]
	/** The wall of each sample's calls, in order, in milliseconds. */
	readonly work: readonly number[]
	/** The other load over the samples, a fraction of the host's logical processors. */
	readonly load: number
	/** The Node version. */
	readonly node: string
	/** The V8 version. */
	readonly engine: string
	/** True if the bench ran in a worker thread; false otherwise. */
	readonly threaded: boolean
	/** The entry's git blob hash, absent for `@src/core`. */
	readonly hash: string | undefined
	/** The process's V8 and Node flags. */
	readonly flags: readonly string[]
	/** The tinybench figures beside the samples. */
	readonly tinybench: {
		readonly count: number
		readonly p50: number
		readonly mean: number
		readonly min: number
		readonly max: number
		readonly rme: number
	}
}

/** Holds the CPU and wall clocks read at one moment, for an other-load reading. */
export interface HostTimes {
	/** The busy time summed over every logical processor, in milliseconds. */
	readonly busy: number
	/** This process's user and system CPU time, in milliseconds. */
	readonly own: number
	/** The monotonic wall clock, in milliseconds. */
	readonly wall: number
	/** The logical processor count. */
	readonly processors: number
}

/**
 * Computes the git blob hash of a file's bytes, as `git hash-object` prints it.
 *
 * @param bytes - The file's bytes
 * @returns The lowercase hexadecimal SHA-1 of the blob header and the bytes
 *
 * @example
 * ```ts
 * computeBlobHash(new Uint8Array()) // 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391'
 * ```
 */
export function computeBlobHash(bytes: Uint8Array): string {
	return createHash('sha1')
		.update(`blob ${String(bytes.byteLength)}\0`)
		.update(bytes)
		.digest('hex')
}

/**
 * Checks whether a module namespace exports every guard and combinator a combinator
 * bench times.
 *
 * @param value - The module namespace
 * @returns True if each timed member is a function; false otherwise
 *
 * @example
 * ```ts
 * isContractEntry(await import('@src/core')) // true
 * ```
 */
export function isContractEntry(value: unknown): value is ContractEntry {
	return objectOf({
		arrayOf: isFunction,
		isFiniteNumber: isFunction,
		isRecord: isFunction,
		isString: isFunction,
		optionalOf: isFunction,
		recordOf: isFunction,
	})(value)
}

/**
 * Loads one contract build for a bench, refusing a missing or stale entry.
 *
 * @remarks
 * The entry is `tmp/probes/<arm>/index.js` under `root`, imported at run time through its
 * resolved path. With no arm, it returns `@src/core` and checks no hash.
 *
 * @param arm - One lowercase word naming the build, or `undefined` for `@src/core`
 * @param expected - The git blob hash the entry must have
 * @param root - The workspace root. Default: the directory above this module
 * @returns The entry's timed guards and combinators
 * @throws {Error} When the arm is not one lowercase word, no hash is expected, the entry
 * is missing, its hash differs from the expected one, or it lacks a timed member
 *
 * @example
 * ```ts
 * const { arrayOf, isString } = await loadContractEntry('baseline', hash)
 * ```
 */
export async function loadContractEntry(
	arm: string | undefined,
	expected: string | undefined,
	root = fileURLToPath(new URL('..', import.meta.url)),
): Promise<ContractEntry> {
	if (arm === undefined) return core
	if (!/^[a-z]+$/.test(arm)) {
		throw new Error(`loadContractEntry: the arm ${arm} is not one lowercase word`)
	}
	if (expected === undefined) {
		throw new Error(`loadContractEntry: the ${arm} arm names no expected hash`)
	}
	const path = resolve(root, 'tmp', 'probes', arm, 'index.js')
	if (!existsSync(path)) {
		throw new Error(`loadContractEntry: ${path} is missing; build and copy it first`)
	}
	const hash = computeBlobHash(readFileSync(path))
	if (hash !== expected) {
		throw new Error(`loadContractEntry: ${path} is stale; its hash ${hash} is not ${expected}`)
	}
	const entry: unknown = await import(pathToFileURL(path).href)
	if (!isContractEntry(entry)) {
		throw new Error(`loadContractEntry: ${path} lacks a guard or combinator the bench times`)
	}
	return entry
}

/**
 * Reads a bench process's settings from its environment.
 *
 * @remarks
 * Reads `COMBINATORS_ARM`, `COMBINATORS_HASH`, `COMBINATORS_PAD`, and
 * `COMBINATORS_RECORD`. An absent pad is 0.
 *
 * @param environment - The process environment
 * @returns The settings
 * @throws {Error} When the pad is not a finite non-negative number
 *
 * @example
 * ```ts
 * readBenchSettings({ COMBINATORS_PAD: '0.25' }).pad // 0.25
 * ```
 */
export function readBenchSettings(
	environment: Readonly<Record<string, string | undefined>>,
): BenchSettings {
	const pad = Number(environment.COMBINATORS_PAD ?? '0')
	if (!Number.isFinite(pad) || pad < 0) {
		throw new Error(`readBenchSettings: the pad ${String(environment.COMBINATORS_PAD)} is invalid`)
	}
	return Object.freeze({
		arm: environment.COMBINATORS_ARM,
		hash: environment.COMBINATORS_HASH,
		pad,
		record: environment.COMBINATORS_RECORD,
	})
}

/**
 * Times one reading: back-to-back calls, then a spin of the pad's share of their wall.
 *
 * @remarks
 * The spin ends once the reading reaches `(1 + pad)` times the calls' wall, so a padded
 * reading drops by exactly `pad / (1 + pad)` when the pad is removed.
 *
 * @param call - The timed call, passed the index of its call within the reading
 * @param calls - The back-to-back calls in the reading
 * @param pad - The fraction of the calls' wall spun after them
 * @returns The calls' wall and the reading
 *
 * @example
 * ```ts
 * measureSample(() => isStrings(strings), 50, 0).wall // the wall of 50 calls
 * ```
 */
export function measureSample(
	call: (round: number) => unknown,
	calls: number,
	pad: number,
): BenchSample {
	const rounds = Array.from({ length: calls }).keys()
	const start = performance.now()
	for (const round of rounds) call(round)
	const work = performance.now() - start
	const deadline = start + work * (1 + pad)
	while (performance.now() < deadline) {
		// The spin reads the clock and nothing else, so the pad adds wall and no work.
	}
	return Object.freeze({ work, wall: pad > 0 ? performance.now() - start : work })
}

/**
 * Times warmup readings until their calls hold at least 1 s and at least 2 readings have
 * passed, at most 30.
 *
 * @param call - The timed call
 * @param calls - The back-to-back calls in each reading
 * @param pad - The fraction of each reading's calls' wall spun after them
 * @returns Every warmup reading, in order
 *
 * @example
 * ```ts
 * measureWarmups(() => isStrings(strings), 50, 0).length // 2 to 30
 * ```
 */
export function measureWarmups(
	call: (round: number) => unknown,
	calls: number,
	pad: number,
): readonly BenchSample[] {
	const warmups: BenchSample[] = []
	while (
		warmups.length < 2 ||
		(warmups.length < 30 && warmups.reduce((total, warmup) => total + warmup.work, 0) < 1_000)
	) {
		warmups.push(measureSample(call, calls, pad))
	}
	return Object.freeze([...warmups])
}

/**
 * Reads the host's busy time, this process's CPU time, and the wall clock.
 *
 * @returns The three clocks and the logical processor count
 *
 * @example
 * ```ts
 * const start = readHostTimes()
 * ```
 */
export function readHostTimes(): HostTimes {
	const processors = cpus()
	const usage = process.cpuUsage()
	return Object.freeze({
		busy: processors.reduce(
			(total, processor) =>
				total +
				processor.times.user +
				processor.times.nice +
				processor.times.sys +
				processor.times.irq,
			0,
		),
		own: (usage.user + usage.system) / 1_000,
		wall: performance.now(),
		processors: processors.length,
	})
}

/**
 * Computes the load other processes put on the host between two readings.
 *
 * @param start - The reading at the window's start
 * @param end - The reading at the window's end
 * @returns The busy time outside this process over the window, as a fraction of every
 * logical processor's wall
 * @throws {Error} When the window holds no wall time
 *
 * @example
 * ```ts
 * computeOtherLoad(start, readHostTimes()) // 0.02 on a quiet host
 * ```
 */
export function computeOtherLoad(start: HostTimes, end: HostTimes): number {
	const elapsed = end.wall - start.wall
	if (!(elapsed > 0)) throw new Error('computeOtherLoad: the window holds no wall time')
	return (end.busy - start.busy - (end.own - start.own)) / (elapsed * end.processors)
}

/**
 * Writes a bench record as JSON, creating its directory and refusing an existing file.
 *
 * @remarks
 * A second write to one path throws, so a process that ran a second case cannot replace
 * the first case's record.
 *
 * @param path - The record's path
 * @param record - The record
 * @throws {Error} When the file already exists or cannot be written
 *
 * @example
 * ```ts
 * writeBenchRecord('tmp/probes/combinators/trial/G1.json', record)
 * ```
 */
export function writeBenchRecord(path: string, record: BenchRecord): void {
	const target = resolve(path)
	mkdirSync(dirname(target), { recursive: true })
	writeFileSync(target, `${JSON.stringify(record, undefined, '\t')}\n`, { flag: 'wx' })
}

/**
 * Measures one bench cell: warmups, 15 samples under the supplied run, the other load
 * over the samples, and the record, written when the cell names a path.
 *
 * @param call - The timed call
 * @param cell - The cell's settings, title, and calls per reading
 * @param run - Runs the sampling function under the fixed tinybench options
 * @returns The record
 * @throws {Error} When the calls per reading are not a positive safe integer, or the
 * record cannot be written
 *
 * @example
 * ```ts
 * await measureCell(() => isStrings(strings), cell, (sample, options) =>
 * 	bench(cell.title, { retainSamples: true }, sample).run(options),
 * )
 * ```
 */
export async function measureCell(
	call: (round: number) => unknown,
	cell: BenchCell,
	run: BenchRun,
): Promise<BenchRecord> {
	if (!Number.isSafeInteger(cell.calls) || cell.calls < 1) {
		throw new Error(`measureCell: ${String(cell.calls)} calls per reading is not a positive count`)
	}
	const warmups = measureWarmups(call, cell.calls, cell.pad)
	const samples: BenchSample[] = []
	const start = readHostTimes()
	const result = await run(
		() => {
			const sample = measureSample(call, cell.calls, cell.pad)
			samples.push(sample)
			return { overriddenDuration: sample.wall }
		},
		{ time: 0, iterations: 15, warmup: false },
	)
	const end = readHostTimes()
	const record: BenchRecord = Object.freeze({
		arm: cell.arm ?? 'source',
		cell: cell.title,
		calls: cell.calls,
		pad: cell.pad,
		warmups: warmups.map((warmup) => warmup.wall),
		samples: samples.map((sample) => sample.wall),
		work: samples.map((sample) => sample.work),
		load: computeOtherLoad(start, end),
		node: process.versions.node,
		engine: process.versions.v8,
		threaded: !isMainThread,
		hash: cell.hash,
		flags: [...process.execArgv],
		tinybench: {
			count: result.latency.samplesCount,
			p50: result.latency.p50,
			mean: result.latency.mean,
			min: result.latency.min,
			max: result.latency.max,
			rme: result.latency.rme,
		},
	})
	if (cell.record !== undefined) writeBenchRecord(cell.record, record)
	return record
}

/** Resolves the workspace directory holding Markdown decision matrices. */
export const CONTRACT_MATRIX_DIRECTORY: URL = new URL('./fixtures/matrices', import.meta.url)

/** Lists every observable lifecycle state modeled in `compiler.md`. */
export const COMPILER_STATES: readonly string[] = Object.freeze([
	'uncompiled',
	'partial',
	'settled',
	'failed',
])

/** Lists every transition event modeled in `compiler.md`. */
export const COMPILER_EVENTS: readonly string[] = Object.freeze([
	'readSingle',
	'readContract',
	'reenter',
	'fault',
])

/** Lists every slot-completion guard modeled in `compiler.md`. */
export const COMPILER_GUARDS: readonly string[] = Object.freeze([
	'pendingMore',
	'pendingLast',
	'cached',
])

/** Maps domain concepts in `compiler.md` `why` prose to the condition columns that ground them. */
export const COMPILER_SPOKEN_RULES: ReadonlyArray<
	readonly [pattern: RegExp, fields: readonly string[]]
> = Object.freeze([
	[/\bguard\b/iu, ['guard']],
	[/\breentering\b/iu, ['event']],
	[/\bonce settled\b/iu, ['from']],
	[/\bonce failed\b/iu, ['from']],
])

/** Lists every settlement state modeled in `lazy.md`. */
export const LAZY_STATES: readonly string[] = Object.freeze(['pending', 'settled'])

/** Lists every public door modeled as an event in `lazy.md`. */
export const LAZY_EVENTS: readonly string[] = Object.freeze([
	'is',
	'parse',
	'audit',
	'explain',
	'generate',
	'own',
])

/** Lists every host integrity state modeled in `lazy.md`. */
export const LAZY_HOSTS: readonly string[] = Object.freeze(['clean', 'tampered'])

/** Lists every input validity state modeled in `lazy.md`. */
export const LAZY_INPUTS: readonly string[] = Object.freeze(['valid', 'invalid'])

/** Maps domain concepts in `lazy.md` `why` prose to the condition columns that ground them. */
export const LAZY_SPOKEN_RULES: ReadonlyArray<
	readonly [pattern: RegExp, fields: readonly string[]]
> = Object.freeze([
	[/\btampered host\b/iu, ['host']],
	[/\bclean host\b/iu, ['host']],
	[/\bvalid input\b|\binvalid input\b/iu, ['input']],
	[/\bpending\b|\bonce settled\b/iu, ['from']],
])

/** Lists every surface modeled in `shape-pass.md`. */
export const SHAPE_PASS_SURFACES: readonly string[] = Object.freeze(['precedence', 'dispatch'])

/** Lists every binary fault-presence flag modeled in `shape-pass.md`. */
export const SHAPE_PASS_FLAGS: readonly string[] = Object.freeze(['yes', 'no'])

/** Lists every root shape category modeled in `shape-pass.md`. */
export const SHAPE_PASS_CATEGORIES: readonly string[] = Object.freeze([
	'composite',
	'leaf',
	'optional',
])

/** Lists every host state modeled in `shape-pass.md`. */
export const SHAPE_PASS_HOSTS: readonly string[] = Object.freeze(['clean', 'polluted', 'tampered'])

/** Maps domain concepts in `shape-pass.md` `why` prose to the condition columns that ground them. */
export const SHAPE_PASS_SPOKEN_RULES: ReadonlyArray<
	readonly [pattern: RegExp, fields: readonly string[]]
> = Object.freeze([
	[/\breentry\b/iu, ['reentered']],
	[/\bstructural fault\b/iu, ['structure']],
	[/\bcycle fault\b/iu, ['cycle']],
	[/\binvalid leaf\b/iu, ['domain']],
	[/\bpolluted host\b|\btampered host\b|\bclean host\b/iu, ['host']],
	[/\boptional shapes\b/iu, ['category']],
])

type CompilerRootKey =
	| 'schema'
	| 'guard'
	| 'parser'
	| 'auditor'
	| 'reporter'
	| 'generator'
	| 'owner'

const COMPILER_ROOT_KEYS: readonly CompilerRootKey[] = Object.freeze([
	'schema',
	'guard',
	'parser',
	'auditor',
	'reporter',
	'generator',
	'owner',
])

const RETURN_UNDEFINED = (): undefined => undefined

function readCompilerRoot<S extends ContractShape>(
	compiler: ContractCompiler<S>,
	key: CompilerRootKey,
): unknown {
	switch (key) {
		case 'schema':
			return compiler.schema
		case 'guard':
			return compiler.guard
		case 'parser':
			return compiler.parser
		case 'auditor':
			return compiler.auditor
		case 'reporter':
			return compiler.reporter
		case 'generator':
			return compiler.generator
		case 'owner':
			return compiler.owner
	}
}

function classifyCompilerFailure(error: unknown, prior?: ContractError): string {
	if (!isContractError(error)) throw new Error(`Expected ContractError: ${String(error)}`)
	if (prior !== undefined && error === prior) return 'terminalError'
	if (error.message.includes('may not be reentered')) return 'reentryError'
	return 'compileError'
}

function observeSettledReads(
	shape: ObservedShape,
	compiler: ContractCompiler<StringShape>,
): boolean {
	shape.clear()
	const bundle = compiler.contract
	return (
		compiler.schema === bundle.schema &&
		compiler.guard === bundle.is &&
		compiler.parser === bundle.parse &&
		compiler.auditor === bundle.audit &&
		compiler.reporter === bundle.explain &&
		compiler.generator === bundle.generate &&
		compiler.owner === bundle.own &&
		shape.reads === 0
	)
}

function runCompilerPartialLast(): MatrixCase {
	const observed = new ObservedShape()
	const compiler = new ContractCompiler(observed.shape)
	for (const key of COMPILER_ROOT_KEYS.slice(0, 6)) {
		readCompilerRoot(compiler, key)
	}
	const seventh = compiler.owner
	const settled = isFunction(seventh) && observeSettledReads(observed, compiler)
	return {
		label: 'partial/readSingle/pendingLast',
		subject: { from: 'partial', event: 'readSingle', guard: 'pendingLast' },
		observed: { to: settled ? 'settled' : 'partial', outcome: settled ? 'settled' : 'incomplete' },
	}
}

function runCompilerPartialBundle(): MatrixCase {
	const observed = new ObservedShape()
	const compiler = new ContractCompiler(observed.shape)
	const cachedSchema = compiler.schema
	const bundle = compiler.contract
	const settled = bundle.schema === cachedSchema && observeSettledReads(observed, compiler)
	return {
		label: 'partial/readContract',
		subject: { from: 'partial', event: 'readContract', guard: 'pendingMore' },
		observed: { to: settled ? 'settled' : 'partial', outcome: settled ? 'settled' : 'incomplete' },
	}
}

function runCompilerSettledCase(event: string): MatrixCase {
	const holder: { armed: boolean; reads: number; compiler?: ContractCompiler<StringShape> } = {
		armed: false,
		reads: 0,
	}
	const shape: StringShape = { category: 'string' }
	Object.defineProperty(shape, 'pattern', {
		configurable: true,
		enumerable: true,
		get: () => {
			if (holder.armed) {
				holder.reads += 1
				void holder.compiler?.schema
			}
			return Object.freeze(/^[a-z]+$/)
		},
	})
	const settledShape = new ObservedShape()
	const compiler = new ContractCompiler(settledShape.shape)
	const reentrantCompiler = new ContractCompiler(shape)
	holder.compiler = reentrantCompiler
	const bundle = compiler.contract
	const reentrantBundle = reentrantCompiler.contract
	settledShape.clear()
	holder.armed = true

	if (event === 'readSingle') {
		const same = compiler.schema === bundle.schema && settledShape.reads === 0
		return {
			label: `settled/${event}`,
			subject: { from: 'settled', event, guard: 'cached' },
			observed: { to: 'settled', outcome: same ? 'cached' : 'rebuilt' },
		}
	}
	if (event === 'readContract') {
		const same = compiler.contract === bundle && settledShape.reads === 0
		return {
			label: `settled/${event}`,
			subject: { from: 'settled', event, guard: 'cached' },
			observed: { to: 'settled', outcome: same ? 'cached' : 'rebuilt' },
		}
	}
	if (event === 'reenter') {
		const cachedGuard = reentrantCompiler.guard
		const intact = cachedGuard === reentrantBundle.is && holder.reads === 0
		return {
			label: `settled/${event}`,
			subject: { from: 'settled', event, guard: 'cached' },
			observed: { to: 'settled', outcome: intact ? 'cached' : 'reentered' },
		}
	}
	const cachedParser = compiler.parser
	const stable =
		cachedParser === bundle.parse && isFunction(cachedParser) && settledShape.reads === 0
	return {
		label: `settled/${event}`,
		subject: { from: 'settled', event, guard: 'cached' },
		observed: { to: 'settled', outcome: stable ? 'cached' : 'faulted' },
	}
}

function runCompilerFailedCase(event: string): MatrixCase {
	const compiler = new ContractCompiler<ContractShape>({
		category: 'object',
		properties: {
			a: { category: 'optional', inner: { category: 'number', min: 0 }, default: -5 },
		},
	})
	const initial = captureContractError(() => compiler.schema)
	const replay =
		event === 'readContract'
			? captureContractError(() => compiler.contract)
			: captureContractError(() =>
					readCompilerRoot(
						compiler,
						event === 'readSingle' ? 'schema' : event === 'reenter' ? 'guard' : 'parser',
					),
				)
	return {
		label: `failed/${event}`,
		subject: { from: 'failed', event, guard: 'cached' },
		observed: { to: 'failed', outcome: classifyCompilerFailure(replay, initial) },
	}
}

/** Collects real `ContractCompiler` `MatrixCase` executions across every rule in `compiler.md`. */
export function collectCompilerMatrixCases(): readonly MatrixCase[] {
	const uncompiledSingleCompiler = new ContractCompiler<ContractShape>({ category: 'string' })
	const firstSchema = uncompiledSingleCompiler.schema
	const uncompiledSingle: MatrixCase = {
		label: 'uncompiled/readSingle',
		subject: { from: 'uncompiled', event: 'readSingle', guard: 'pendingMore' },
		observed: {
			to: firstSchema.type === 'string' ? 'partial' : 'failed',
			outcome: 'compiled',
		},
	}

	const uncompiledContractObserved = new ObservedShape()
	const uncompiledContractCompiler = new ContractCompiler(uncompiledContractObserved.shape)
	void uncompiledContractCompiler.contract
	const uncompiledContract: MatrixCase = {
		label: 'uncompiled/readContract',
		subject: { from: 'uncompiled', event: 'readContract', guard: 'pendingMore' },
		observed: {
			to: observeSettledReads(uncompiledContractObserved, uncompiledContractCompiler)
				? 'settled'
				: 'partial',
			outcome: 'settled',
		},
	}

	const holder: { compiler?: ContractCompiler<StringShape> } = {}
	const reentrant = new ReentrantShape(() => holder.compiler?.schema)
	holder.compiler = new ContractCompiler(reentrant.shape)
	const reentryThrown = captureContractError(() => holder.compiler?.guard)
	const uncompiledReenter: MatrixCase = {
		label: 'uncompiled/reenter',
		subject: { from: 'uncompiled', event: 'reenter', guard: 'pendingMore' },
		observed: {
			to:
				captureContractError(() => holder.compiler?.contract) === reentryThrown
					? 'failed'
					: 'partial',
			outcome: classifyCompilerFailure(reentryThrown),
		},
	}

	const faultyCompiler = new ContractCompiler<ContractShape>({
		category: 'object',
		properties: {
			a: { category: 'optional', inner: { category: 'number', min: 0 }, default: -5 },
		},
	})
	const faultThrown = captureContractError(() => faultyCompiler.schema)
	const uncompiledFault: MatrixCase = {
		label: 'uncompiled/fault',
		subject: { from: 'uncompiled', event: 'fault', guard: 'pendingMore' },
		observed: {
			to:
				captureContractError(() => faultyCompiler.contract) === faultThrown ? 'failed' : 'partial',
			outcome: classifyCompilerFailure(faultThrown),
		},
	}

	const cachedCompiler = new ContractCompiler<ContractShape>({ category: 'string' })
	const cachedBefore = cachedCompiler.schema
	const cachedAfter = cachedCompiler.schema
	const partialCached: MatrixCase = {
		label: 'partial/readSingle/cached',
		subject: { from: 'partial', event: 'readSingle', guard: 'cached' },
		observed: { to: 'partial', outcome: cachedBefore === cachedAfter ? 'cached' : 'compiled' },
	}

	const nextCompiler = new ContractCompiler<ContractShape>({ category: 'string' })
	void nextCompiler.schema
	const partialMore: MatrixCase = {
		label: 'partial/readSingle/pendingMore',
		subject: { from: 'partial', event: 'readSingle', guard: 'pendingMore' },
		observed: { to: 'partial', outcome: isFunction(nextCompiler.guard) ? 'compiled' : 'cached' },
	}

	return filterMatrixDistinct([
		uncompiledSingle,
		uncompiledContract,
		uncompiledReenter,
		uncompiledFault,
		partialCached,
		partialMore,
		runCompilerPartialLast(),
		runCompilerPartialBundle(),
		...COMPILER_EVENTS.map((event) => runCompilerSettledCase(event)),
		...COMPILER_EVENTS.map((event) => runCompilerFailedCase(event)),
	])
}

/** Describes the stateful context used by sequential `ContractCompiler` scenarios. */
export interface CompilerScenarioContext {
	readonly shape: ObservedShape
	readonly compiler: ContractCompiler<StringShape>
	readonly errors: ContractError[]
	readonly cachedSchemas: Array<ContractInterface<unknown>['schema']>
}

/** Creates a fresh sequential scenario context wrapping a live `ContractCompiler`. */
export function createCompilerScenarioContext(): CompilerScenarioContext {
	const shape = new ObservedShape()
	return {
		shape,
		compiler: new ContractCompiler(shape.shape),
		errors: [],
		cachedSchemas: [],
	}
}

/** Lists sequential `StateScenario` paths exercising real `ContractCompiler` transitions. */
export function buildCompilerScenarios(): ReadonlyArray<
	StateScenario<string, string, CompilerScenarioContext>
> {
	return [
		{
			transition: {
				name: 'single read enters partial',
				from: 'uncompiled',
				event: 'readSingle',
				to: 'partial',
			},
			arrange: () => {},
			act: (context) => {
				context.cachedSchemas.push(context.compiler.schema)
			},
			assert: (context) => {
				if (context.cachedSchemas[0]?.type !== 'string') {
					throw new Error('Expected string schema on initial partial read')
				}
			},
		},
		{
			transition: {
				name: 'final seventh read settles compiler and releases source',
				from: 'partial',
				event: 'readSingle',
				to: 'settled',
			},
			arrange: (context) => {
				context.cachedSchemas.push(context.compiler.schema)
				void context.compiler.guard
				void context.compiler.parser
				void context.compiler.auditor
				void context.compiler.reporter
				void context.compiler.generator
			},
			act: (context) => {
				void context.compiler.owner
			},
			assert: (context) => {
				if (!observeSettledReads(context.shape, context.compiler)) {
					throw new Error('Expected settled compiler to preserve identity with zero re-reads')
				}
			},
		},
		{
			transition: {
				name: 'contract read settles from uncompiled',
				from: 'uncompiled',
				event: 'readContract',
				to: 'settled',
			},
			arrange: () => {},
			act: (context) => {
				void context.compiler.contract
			},
			assert: (context) => {
				if (!observeSettledReads(context.shape, context.compiler)) {
					throw new Error('Expected contract read to settle all roots without re-reads')
				}
			},
		},
		{
			transition: {
				name: 'default mismatch settles permanently in failed',
				from: 'uncompiled',
				event: 'fault',
				to: 'failed',
			},
			arrange: () => {},
			act: (context) => {
				const faulty = new ContractCompiler<ContractShape>({
					category: 'object',
					properties: {
						a: { category: 'optional', inner: { category: 'number', min: 0 }, default: -5 },
					},
				})
				context.errors.push(captureContractError(() => faulty.schema))
				context.errors.push(captureContractError(() => faulty.contract))
			},
			assert: (context) => {
				const first = context.errors[0]
				const second = context.errors[1]
				if (first === undefined || first !== second || first.code !== 'structure') {
					throw new Error('Expected identical terminal ContractError across failed compiler reads')
				}
			},
		},
	]
}

function buildLazyTarget(): ContractInterface<{ readonly name: string }> {
	return createContract(objectShape({ name: stringShape({ min: 1 }) }))
}

function invokeLazyDoor(
	contract: ContractInterface<{ readonly name: string }>,
	event: string,
	inputValue: { readonly name: string },
): string {
	switch (event) {
		case 'is':
			return contract.is(inputValue) ? 'accepted' : 'rejected'
		case 'parse':
			return contract.parse(inputValue) === undefined ? 'omitted' : 'parsed'
		case 'audit': {
			const result = attempt(() => contract.audit(inputValue))
			if (!result.success) {
				if (isContractError(result.error) && result.error.code === 'structure') {
					return 'throwsStructure'
				}
				throw new Error(`Unexpected audit error: ${String(result.error)}`)
			}
			return result.value.length === 0 ? 'clean' : 'faults'
		}
		case 'explain': {
			const result = attempt(() => contract.explain(inputValue))
			if (!result.success) {
				if (isContractError(result.error) && result.error.code === 'structure') {
					return 'throwsStructure'
				}
				throw new Error(`Unexpected explain error: ${String(result.error)}`)
			}
			return result.value.length === 0 ? 'clean' : 'faults'
		}
		case 'generate': {
			const result = attempt(() => contract.generate())
			if (!result.success) {
				if (isContractError(result.error) && result.error.code === 'structure') {
					return 'throwsStructure'
				}
				throw new Error(`Unexpected generate error: ${String(result.error)}`)
			}
			return contract.is(result.value) ? 'generated' : 'invalidGenerated'
		}
		case 'own': {
			const result = contract.own(inputValue)
			if (result.success) return 'admitted'
			return result.error.cause !== undefined && result.error.faults.length === 0
				? 'refusalCause'
				: 'refusalFaults'
		}
		default:
			throw new Error(`Unknown lazy door event: ${event}`)
	}
}

function runSingleLazyCase(
	from: 'pending' | 'settled',
	event: string,
	host: 'clean' | 'tampered',
	input: 'valid' | 'invalid',
): MatrixCase {
	const contract = buildLazyTarget()
	if (from === 'settled') contract.is({ name: 'Ada' })
	const sample = input === 'valid' ? { name: 'Ada' } : { name: '' }
	const outcome =
		host === 'tampered'
			? replaceIntrinsic(Array.prototype, 'pop', RETURN_UNDEFINED, () =>
					invokeLazyDoor(contract, event, sample),
				)
			: invokeLazyDoor(contract, event, sample)
	const to =
		from === 'settled'
			? 'settled'
			: host === 'clean'
				? 'settled'
				: replaceIntrinsic(Array.prototype, 'pop', RETURN_UNDEFINED, () =>
							contract.is({ name: 'Ada' }),
					  )
					? 'settled'
					: 'pending'
	return {
		label: `${from}/${event}/${host}/${input}`,
		subject: { from, event, host, input },
		observed: { to, outcome },
	}
}

/** Collects real `LazyContract` `MatrixCase` executions across every rule in `lazy.md`. */
export function collectLazyMatrixCases(): readonly MatrixCase[] {
	const fromStates: ReadonlyArray<'pending' | 'settled'> = ['pending', 'settled']
	const hosts: ReadonlyArray<'clean' | 'tampered'> = ['clean', 'tampered']
	const inputs: ReadonlyArray<'valid' | 'invalid'> = ['valid', 'invalid']
	const cases = fromStates.flatMap((from) =>
		hosts.flatMap((host) =>
			LAZY_EVENTS.flatMap((event) =>
				inputs.map((input) => runSingleLazyCase(from, event, host, input)),
			),
		),
	)
	return filterMatrixDistinct(cases)
}

/** Describes the stateful context used by sequential `LazyContract` scenarios. */
export interface LazyScenarioContext {
	readonly contract: ContractInterface<{ readonly name: string }>
	readonly outcomes: string[]
}

/** Creates a fresh sequential scenario context wrapping a lazy `createContract` bundle. */
export function createLazyScenarioContext(): LazyScenarioContext {
	return { contract: buildLazyTarget(), outcomes: [] }
}

/** Lists sequential `StateScenario` paths proving `LazyContract` tamper suspension, settlement, and stability. */
export function buildLazyScenarios(): ReadonlyArray<
	StateScenario<string, string, LazyScenarioContext>
> {
	return [
		{
			transition: {
				name: 'tampered pending is stays pending',
				from: 'pending',
				event: 'is',
				to: 'pending',
			},
			arrange: () => {},
			act: (context) => {
				const answer = replaceIntrinsic(Array.prototype, 'pop', RETURN_UNDEFINED, () =>
					context.contract.is({ name: 'Ada' }),
				)
				context.outcomes.push(String(answer))
			},
			assert: (context) => {
				if (context.outcomes[0] !== 'false' || !context.contract.is({ name: 'Ada' })) {
					throw new Error(
						'Expected tampered pending door to stay pending and later recover cleanly',
					)
				}
			},
		},
		{
			transition: {
				name: 'clean pending own settles contract',
				from: 'pending',
				event: 'own',
				to: 'settled',
			},
			arrange: () => {},
			act: (context) => {
				const result = context.contract.own({ name: 'Ada' })
				context.outcomes.push(String(result.success))
			},
			assert: (context) => {
				const duringTamper = replaceIntrinsic(Array.prototype, 'pop', RETURN_UNDEFINED, () =>
					context.contract.is({ name: 'Ada' }),
				)
				if (context.outcomes[0] !== 'true' || !duringTamper) {
					throw new Error('Expected settled bundle to stay usable even if host is tampered later')
				}
			},
		},
	]
}

function runPrecedenceCombination(
	reentered: 'yes' | 'no',
	structure: 'yes' | 'no',
	cycle: 'yes' | 'no',
	domain: 'yes' | 'no',
): MatrixCase {
	const holder: { validator?: ShapeValidator } = {}
	const props: Record<string, unknown> = {}
	if (reentered === 'yes') {
		const node: Record<string, unknown> = { category: 'string' }
		Object.defineProperty(node, 'pattern', {
			configurable: true,
			enumerable: true,
			get: () => {
				attempt(() => holder.validator?.validate())
				return Object.freeze(/^[a-z]+$/)
			},
		})
		props.reentered = node
	}
	if (domain === 'yes') props.domain = { category: 'number', min: 5, max: 1 }
	if (cycle === 'yes') {
		const selfNode: Record<string, unknown> = { category: 'array' }
		selfNode.items = selfNode
		props.cycle = selfNode
	}
	if (structure === 'yes') props.structure = null
	if (reentered === 'no' && structure === 'no' && cycle === 'no' && domain === 'no') {
		props.valid = { category: 'string' }
	}
	const root = Object.defineProperty({ category: 'object' }, 'properties', {
		configurable: true,
		enumerable: true,
		value: props,
	})
	const validator = new ShapeValidator(root)
	holder.validator = validator
	const result = attempt(() => validator.validate())
	const verdict = result.success
		? 'valid'
		: isContractError(result.error)
			? result.error.message.includes('may not be reentered')
				? 'poison'
				: result.error.code === 'structure'
					? 'structure'
					: result.error.code === 'cycle'
						? 'cycle'
						: 'domain'
			: 'unknown'
	return {
		label: `precedence/${reentered}/${structure}/${cycle}/${domain}`,
		subject: { surface: 'precedence', reentered, structure, cycle, domain },
		observed: { verdict },
	}
}

function executeDispatchProbe(
	shape: ContractShape,
	category: 'composite' | 'leaf' | 'optional',
): string {
	const created = attempt(() => createContract(shape))
	if (!created.success) return 'refused'
	const sample = category === 'composite' ? { name: 'Ada' } : 'Ada'
	const acceptedUnderTamper = replaceIntrinsic(Array.prototype, 'pop', RETURN_UNDEFINED, () =>
		created.value.is(sample),
	)
	return acceptedUnderTamper ? 'eager' : 'lazy'
}

function runDispatchCombination(
	sealed: 'yes' | 'no',
	category: 'composite' | 'leaf' | 'optional',
	host: 'clean' | 'polluted' | 'tampered',
): MatrixCase {
	const leafSealed = stringShape()
	const compositeSealed = objectShape({ name: leafSealed })
	const optionalSealed = optionalShape(leafSealed)
	const shape: ContractShape =
		sealed === 'yes'
			? category === 'composite'
				? compositeSealed
				: category === 'leaf'
					? leafSealed
					: optionalSealed
			: category === 'composite'
				? { category: 'object', properties: { name: { category: 'string' } } }
				: category === 'leaf'
					? { category: 'string' }
					: { category: 'optional', inner: { category: 'string' } }

	const verdict =
		host === 'clean'
			? executeDispatchProbe(shape, category)
			: host === 'tampered'
				? replaceIntrinsic(Array.prototype, 'pop', RETURN_UNDEFINED, () =>
						executeDispatchProbe(shape, category),
					)
				: pollutePrototypeData('min', 'bad', () => executeDispatchProbe(shape, category))

	return {
		label: `dispatch/${sealed}/${category}/${host}`,
		subject: { surface: 'dispatch', sealed, category, host },
		observed: { verdict },
	}
}

/** Collects real `ShapePass` precedence (16) and seal-dispatch (18) `MatrixCase` records. */
export function collectShapePassMatrixCases(): readonly MatrixCase[] {
	const flags: ReadonlyArray<'yes' | 'no'> = ['yes', 'no']
	const categories: ReadonlyArray<'composite' | 'leaf' | 'optional'> = [
		'composite',
		'leaf',
		'optional',
	]
	const hosts: ReadonlyArray<'clean' | 'polluted' | 'tampered'> = ['clean', 'polluted', 'tampered']
	const precedence = flags.flatMap((reentered) =>
		flags.flatMap((structure) =>
			flags.flatMap((cycle) =>
				flags.map((domain) => runPrecedenceCombination(reentered, structure, cycle, domain)),
			),
		),
	)
	const dispatch = flags.flatMap((sealed) =>
		categories.flatMap((category) =>
			hosts.map((host) => runDispatchCombination(sealed, category, host)),
		),
	)
	return filterMatrixDistinct([...precedence, ...dispatch])
}

/** Clones a matrix with the named row removed for negative-control testing. */
export function cloneMatrixWithDroppedRow(matrix: Matrix, id: string): Matrix {
	return {
		...matrix,
		rows: matrix.rows.filter((row) => row.id !== id),
	}
}

/** Clones a matrix with a duplicated row carrying a conflicting outcome value. */
export function cloneMatrixWithConflictingRow(
	matrix: Matrix,
	sourceId: string,
	duplicateId: string,
	key: string,
	value: MatrixValue,
): Matrix {
	const source = requireValue(
		matrix.rows.find((row) => row.id === sourceId),
		`Missing matrix row: ${sourceId}`,
	)
	const conflicting = {
		...source,
		id: duplicateId,
		outcomes: source.outcomes.map((outcome) => (outcome.key === key ? { key, value } : outcome)),
	}
	return {
		...matrix,
		rows: [...matrix.rows, conflicting],
	}
}

/** Clones a matrix with one row's `to` transition target rewritten. */
export function cloneMatrixWithTransitionTarget(matrix: Matrix, id: string, to: string): Matrix {
	return {
		...matrix,
		rows: matrix.rows.map((row) =>
			row.id === id
				? {
						...row,
						outcomes: row.outcomes.map((outcome) =>
							outcome.key === 'to' ? { key: 'to', value: to } : outcome,
						),
					}
				: row,
		),
	}
}

/** Clones a matrix with one row's `why` rationale rewritten. */
export function cloneMatrixWithSpokenWhy(matrix: Matrix, id: string, why: string): Matrix {
	return {
		...matrix,
		rows: matrix.rows.map((row) => (row.id === id ? { ...row, why } : row)),
	}
}
