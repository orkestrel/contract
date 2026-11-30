# Lazy

How does `LazyContract` resolve its six public doors (`is`, `parse`, `audit`, `explain`, `generate`, `own`) when host integrity varies?

## Reading

- Each row is one rule: every non-blank condition cell must match for the row to fire.
- Blank condition cells impose no restriction on that column.
- `holds` rows describe implemented behavior verified against `'ruled'` and `'today'`.
- `owed <unit>` rows record target behavior not yet delivered; `out` rows are retired.

## Axes

| column  | part      | from                                              |
| ------- | --------- | ------------------------------------------------- |
| from    | condition | `LazyContract` settlement state                   |
| event   | condition | Public contract door called                       |
| host    | condition | Host intrinsic integrity (`clean` or `tampered`)  |
| input   | condition | Sample value validity (`valid` or `invalid`)      |
| to      | outcome   | Resulting `LazyContract` settlement state         |
| outcome | outcome   | Observed return or refusal verdict from that door |

## Doors

| id      | from    | event                        | host     | input   | to      | outcome         | why                                                                                                                | state | today |
| ------- | ------- | ---------------------------- | -------- | ------- | ------- | --------------- | ------------------------------------------------------------------------------------------------------------------ | ----- | ----- |
| lazy-1  | pending | is                           | tampered |         | pending | rejected        | On a tampered host pending is returns false without compiling or settling the contract.                            | holds |       |
| lazy-2  | pending | parse                        | tampered |         | pending | omitted         | On a tampered host pending parse returns undefined without compiling or settling the contract.                     | holds |       |
| lazy-3  | pending | audit \| explain \| generate | tampered |         | pending | throwsStructure | On a tampered host pending audit, explain, and generate throw a structure error and keep the contract pending.     | holds |       |
| lazy-4  | pending | own                          | tampered |         | pending | refusalCause    | On a tampered host pending own returns an empty-faults refusal carrying the host-tamper cause and remains pending. | holds |       |
| lazy-5  | pending | is                           | clean    | valid   | settled | accepted        | On a clean host pending is settles the contract and accepts valid input.                                           | holds |       |
| lazy-6  | pending | is                           | clean    | invalid | settled | rejected        | On a clean host pending is settles the contract and rejects invalid input.                                         | holds |       |
| lazy-7  | pending | parse                        | clean    | valid   | settled | parsed          | On a clean host pending parse settles the contract and returns coerced valid input.                                | holds |       |
| lazy-8  | pending | parse                        | clean    | invalid | settled | omitted         | On a clean host pending parse settles the contract and omits invalid input.                                        | holds |       |
| lazy-9  | pending | audit                        | clean    | valid   | settled | clean           | On a clean host pending audit settles the contract and returns zero faults for valid input.                        | holds |       |
| lazy-10 | pending | audit                        | clean    | invalid | settled | faults          | On a clean host pending audit settles the contract and reports strict faults for invalid input.                    | holds |       |
| lazy-11 | pending | explain                      | clean    | valid   | settled | clean           | On a clean host pending explain settles the contract and returns zero faults for valid input.                      | holds |       |
| lazy-12 | pending | explain                      | clean    | invalid | settled | faults          | On a clean host pending explain settles the contract and reports coercive faults for invalid input.                | holds |       |
| lazy-13 | pending | generate                     | clean    |         | settled | generated       | On a clean host pending generate settles the contract and emits a guard-valid sample value.                        | holds |       |
| lazy-14 | pending | own                          | clean    | valid   | settled | admitted        | On a clean host pending own settles the contract and returns a success result for valid input.                     | holds |       |
| lazy-15 | pending | own                          | clean    | invalid | settled | refusalFaults   | On a clean host pending own settles the contract and returns refusal faults for invalid input.                     | holds |       |
| lazy-16 | settled | is                           |          | valid   | settled | accepted        | Once settled is returns true for valid input regardless of host state after settlement.                            | holds |       |
| lazy-17 | settled | is                           |          | invalid | settled | rejected        | Once settled is returns false for invalid input regardless of host state after settlement.                         | holds |       |
| lazy-18 | settled | parse                        |          | valid   | settled | parsed          | Once settled parse returns parsed data for valid input regardless of host state after settlement.                  | holds |       |
| lazy-19 | settled | parse                        |          | invalid | settled | omitted         | Once settled parse returns undefined for invalid input regardless of host state after settlement.                  | holds |       |
| lazy-20 | settled | audit                        |          | valid   | settled | clean           | Once settled audit returns zero faults for valid input regardless of host state after settlement.                  | holds |       |
| lazy-21 | settled | audit                        |          | invalid | settled | faults          | Once settled audit returns strict faults for invalid input regardless of host state after settlement.              | holds |       |
| lazy-22 | settled | explain                      |          | valid   | settled | clean           | Once settled explain returns zero faults for valid input regardless of host state after settlement.                | holds |       |
| lazy-23 | settled | explain                      |          | invalid | settled | faults          | Once settled explain returns coercive faults for invalid input regardless of host state after settlement.          | holds |       |
| lazy-24 | settled | generate                     |          |         | settled | generated       | Once settled generate produces valid values regardless of host state after settlement.                             | holds |       |
| lazy-25 | settled | own                          |          | valid   | settled | admitted        | Once settled own returns admitted success for valid input regardless of host state after settlement.               | holds |       |
| lazy-26 | settled | own                          |          | invalid | settled | refusalFaults   | Once settled own returns refusal faults for invalid input regardless of host state after settlement.               | holds |       |
