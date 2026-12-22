// Times the field read a database pays per condition per row, the presence mask every compiled
// object guard derives per call, the constructor option bag a runner resolves, the one-field bag a
// per-call entity resolves, the feed row a corpus reader copies, and the preview a refusal carries.
// Each answer is asserted before its cell is timed, and each preview cell annotates its median
// latency in milliseconds.
import {
	buildPositions,
	ContractError,
	defaultOption,
	groupOption,
	isFunction,
	isInteger,
	isMap,
	isRecord,
	isString,
	lazyOption,
	optionalOption,
	pickDefined,
	preview,
	readPresence,
	requiredOption,
	resolveField,
	resolveOptionFields,
} from '@src/core'
import { ROW_BENCH_VALUE } from '../../setup.js'
import { expect, it } from 'vitest'

const NAMES = Object.freeze(Object.keys(ROW_BENCH_VALUE))
const POSITIONS = buildPositions(['id', 'organization', 'rank', 'body', 'active'])
const NESTED = Object.freeze({ row: ROW_BENCH_VALUE })
// A runner's option bag: mostly optional and defaulted fields, one lazy field, one nested group.
const RUNNER_FIELDS = {
	on: optionalOption(isRecord),
	error: optionalOption(isFunction),
	concurrency: defaultOption(isInteger, 4),
	retries: defaultOption(isInteger, 0),
	label: optionalOption(isString),
	cache: lazyOption(isMap, () => new Map<string, number>()),
	retry: groupOption({
		attempts: defaultOption(isInteger, 3),
		delay: optionalOption(isInteger),
	}),
}
const FULL_FIELDS = { id: requiredOption(isString), ...RUNNER_FIELDS }
const FULL_HOOKS = Object.freeze({})
const FULL_CACHE = new Map([['warm', 1]])
const FULL_SOURCE = Object.freeze({
	id: 'runner-1',
	on: FULL_HOOKS,
	error: String,
	concurrency: 8,
	retries: 2,
	label: 'nightly',
	cache: FULL_CACHE,
	retry: Object.freeze({ attempts: 5, delay: 100 }),
})
// A corpus reader's row: each key present, half of them undefined.
const FEED_ROW = Object.freeze({
	prompt: 'p',
	completion: 'c',
	text: undefined,
	source: 's',
	group: undefined,
	domain: undefined,
})
const OPTION_REFUSE = (fault: { readonly reason: string }): Error => new Error(fault.reason)

it('resolves an absent runner option bag to its defaults', async ({ bench }) => {
	expect(
		resolveOptionFields(undefined, RUNNER_FIELDS, { door: 'new Runner', refuse: OPTION_REFUSE }),
	).toStrictEqual({ concurrency: 4, retries: 0, cache: new Map(), retry: { attempts: 3 } })
	const result = await bench('resolves an absent runner option bag to its defaults', {}, () => {
		resolveOptionFields(undefined, RUNNER_FIELDS, { door: 'new Runner', refuse: OPTION_REFUSE })
	}).run({ time: 1000 })
	expect(result.state).toBe('completed')
})

it('resolves a runner option bag that supplies every field', async ({ bench }) => {
	expect(
		resolveOptionFields(FULL_SOURCE, FULL_FIELDS, { door: 'new Runner', refuse: OPTION_REFUSE }),
	).toStrictEqual({ ...FULL_SOURCE, retry: { attempts: 5, delay: 100 } })
	const result = await bench('resolves a runner option bag that supplies every field', {}, () => {
		resolveOptionFields(FULL_SOURCE, FULL_FIELDS, { door: 'new Runner', refuse: OPTION_REFUSE })
	}).run({ time: 1000 })
	expect(result.state).toBe('completed')
})

it('resolves a one-field option bag declared at the call', async ({ bench }) => {
	expect(
		resolveOptionFields(
			{ cache: FULL_CACHE },
			{ cache: requiredOption(isMap) },
			{ door: 'new Merge', refuse: OPTION_REFUSE },
		),
	).toStrictEqual({ cache: FULL_CACHE })
	const result = await bench('resolves a one-field option bag declared at the call', {}, () => {
		resolveOptionFields(
			{ cache: FULL_CACHE },
			{ cache: requiredOption(isMap) },
			{ door: 'new Merge', refuse: OPTION_REFUSE },
		)
	}).run({ time: 1000 })
	expect(result.state).toBe('completed')
})

it('picks the defined members of a six-key feed row', async ({ bench }) => {
	expect(pickDefined(FEED_ROW)).toStrictEqual({ prompt: 'p', completion: 'c', source: 's' })
	const result = await bench('picks the defined members of a six-key feed row', {}, () => {
		pickDefined(FEED_ROW)
	}).run({ time: 1000 })
	expect(result.state).toBe('completed')
})

it('resolves a one-key path', async ({ bench }) => {
	expect(resolveField(ROW_BENCH_VALUE, 'organization')).toBe('o1')
	const result = await bench('resolves a one-key path', {}, () => {
		resolveField(ROW_BENCH_VALUE, 'organization')
	}).run({ time: 1000 })
	expect(result.state).toBe('completed')
})

it('resolves a two-key path', async ({ bench }) => {
	expect(resolveField(NESTED, ['row', 'organization'])).toBe('o1')
	const result = await bench('resolves a two-key path', {}, () => {
		resolveField(NESTED, ['row', 'organization'])
	}).run({ time: 1000 })
	expect(result.state).toBe('completed')
})

it('derives a presence mask over six names', async ({ bench }) => {
	expect(readPresence(NAMES, POSITIONS)).toBe(31)
	const result = await bench('derives a presence mask over six names', {}, () => {
		readPresence(NAMES, POSITIONS)
	}).run({ time: 1000 })
	expect(result.state).toBe('completed')
})

const SHORT = 'x'.repeat(40)
const LONG = `${'line "quoted" \\ end\n'.repeat(12)}\u2028${'x'.repeat(20_000)}`
const ROUNDS = 5
// A long preview encodes one window of at most `PREVIEW_LIMIT` units where a short one encodes its
// whole text, so the two sit in one cost class. Three runs read the long median at 2.13 to 2.16
// times the short median, each run's five rounds within 5% of their own median, so the bound is 3,
// which leaves the spread room and keeps a per-code-point recursion far outside it.
const LONG_OVER_SHORT = 3
// The error that carries a preview costs more than the preview, as the same three runs read the
// long median at 0.28 to 0.29 of the construction median; the bound is the construction itself.
const LONG_OVER_ERROR = 1

function readMedian(values: readonly number[]): number {
	return [...values].sort((left, right) => left - right)[Math.floor(values.length / 2)] ?? 0
}

function buildError(): ContractError {
	return new ContractError('door: value must be a string', {
		code: 'structure',
		context: { path: ['id'], received: SHORT },
	})
}

const CELLS = [
	{ key: 'short', name: 'previews a short string', run: () => preview(SHORT) },
	{ key: 'long', name: 'previews a long string', run: () => preview(LONG) },
	{ key: 'error', name: 'constructs the error that carries a preview', run: buildError },
] as const

it('previews a long string in the cost class of a short one', async ({ bench, annotate }) => {
	expect(preview(SHORT)).toBe(`"${SHORT}"`)
	expect(preview(LONG).endsWith('…')).toBe(true)
	const readings: Record<string, number[]> = { short: [], long: [], error: [] }
	for (const round of Array.from({ length: ROUNDS }).keys()) {
		expect(round).toBeLessThan(ROUNDS)
		for (const { key, name, run } of CELLS) {
			const result = await bench(name, {}, run).run({ time: 500 })
			expect(result.state).toBe('completed')
			if (result.state === 'completed') readings[key]?.push(result.latency.p50)
		}
	}
	const [short, long, error] = CELLS.map(({ key }) => readMedian(readings[key] ?? []))
	await annotate(`readings ${JSON.stringify(readings)}`, 'reading')
	await annotate(`long over short ${(long ?? 0) / (short ?? 1)}`, 'reading')
	await annotate(`long over error ${(long ?? 0) / (error ?? 1)}`, 'reading')
	expect((long ?? 0) / (short ?? 1)).toBeLessThanOrEqual(LONG_OVER_SHORT)
	expect(long ?? 0).toBeLessThanOrEqual((error ?? 0) * LONG_OVER_ERROR)
})
