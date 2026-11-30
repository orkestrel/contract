# Compiler

How does `ContractCompiler` transition across single-root reads, contract bundle reads, reentry interruptions, and compilation failures?

## Reading

- Each row is one transition rule: every non-blank condition cell must match for the row to fire.
- Blank condition cells impose no restriction on that column.
- `holds` rows describe implemented behavior verified against `'ruled'` and `'today'`.
- `owed <unit>` rows record target behavior not yet delivered; `out` rows are retired.

## Axes

| column  | part      | from                                                           |
| ------- | --------- | -------------------------------------------------------------- |
| from    | condition | Observable compiler lifecycle state                            |
| event   | condition | Compiler root read or fault injection                          |
| guard   | condition | Slot completion state (`pendingMore`, `pendingLast`, `cached`) |
| to      | outcome   | Resulting observable compiler lifecycle state                  |
| outcome | outcome   | Observed return or refusal verdict                             |

## Transitions

| id          | from                  | event                                          | guard       | to      | outcome       | why                                                                                                                  | state | today |
| ----------- | --------------------- | ---------------------------------------------- | ----------- | ------- | ------------- | -------------------------------------------------------------------------------------------------------------------- | ----- | ----- |
| compiler-1  | uncompiled            | readSingle                                     |             | partial | compiled      | First single root read compiles that family and enters partial with remaining roots pending.                         | holds |       |
| compiler-2  | uncompiled            | readContract                                   |             | settled | settled       | Reading contract from uncompiled compiles all seven roots, releases working collections, and enters settled.         | holds |       |
| compiler-3  | uncompiled \| partial | reenter                                        |             | failed  | reentryError  | Reentering the compiler interrupts the active pass and poisons the instance permanently into failed.                 | holds |       |
| compiler-4  | uncompiled \| partial | fault                                          |             | failed  | compileError  | Throwing a compilation fault releases the working set and settles the compiler permanently into failed.              | holds |       |
| compiler-5  | partial               | readSingle                                     | cached      | partial | cached        | Re-reading a previously compiled root under guard cached returns the exact cached value and stays partial.           | holds |       |
| compiler-6  | partial               | readSingle                                     | pendingMore | partial | compiled      | Compiling another root under guard pendingMore keeps at least one root uncompiled and stays partial.                 | holds |       |
| compiler-7  | partial               | readSingle                                     | pendingLast | settled | settled       | Compiling the seventh root under guard pendingLast completes collection, releases working memory, and settles.       | holds |       |
| compiler-8  | partial               | readContract                                   |             | settled | settled       | Reading contract from partial builds all uncompiled roots together, preserves existing ones, and settles.            | holds |       |
| compiler-9  | settled               | readSingle \| readContract \| reenter \| fault |             | settled | cached        | Once settled every getter returns its cached artifact by identity without re-reading the declaration or failing.     | holds |       |
| compiler-10 | failed                | readSingle \| readContract \| reenter \| fault |             | failed  | terminalError | Once failed every subsequent getter read rethrows the exact terminal ContractError, even for previously built roots. | holds |       |
