# ShapePass

How does `ShapePass` prioritize concurrent validation faults (`poison`, `structure`, `cycle`, `domain`) and route `createContract` seal dispatch under clean, polluted, and tampered hosts?

## Reading

- Each row is one rule: every non-blank condition cell must match for the row to fire.
- Blank condition cells impose no restriction on that column.
- `holds` rows describe implemented behavior verified against `'ruled'` and `'today'`.
- `owed <unit>` rows record target behavior not yet delivered; `out` rows are retired.

## Axes

| column    | part      | from                                                         |
| --------- | --------- | ------------------------------------------------------------ |
| surface   | condition | `precedence` (refusal priority) or `dispatch` (seal route)   |
| reentered | condition | Whether validation was reentered (`yes`/`no`)                |
| structure | condition | Whether a structural shape fault exists (`yes`/`no`)         |
| cycle     | condition | Whether the shape graph contains a cycle (`yes`/`no`)        |
| domain    | condition | Whether a leaf domain bound is invalid (`yes`/`no`)          |
| sealed    | condition | Whether the declaration was sealed by a builder (`yes`/`no`) |
| category  | condition | Root shape category (`composite`, `leaf`, `optional`)        |
| host      | condition | Host state (`clean`, `polluted`, `tampered`)                 |
| verdict   | outcome   | Winning error code or compilation dispatch outcome           |

## Precedence

| id           | surface    | reentered | structure | cycle | domain | verdict   | why                                                                         | state | today |
| ------------ | ---------- | --------- | --------- | ----- | ------ | --------- | --------------------------------------------------------------------------- | ----- | ----- |
| shape-pass-1 | precedence | yes       |           |       |        | poison    | Reentry poisons the pass and throws before inspecting any recorded fault.   | holds |       |
| shape-pass-2 | precedence | no        | yes       |       |        | structure | Without reentry a structural fault takes precedence over cycle and domain.  | holds |       |
| shape-pass-3 | precedence | no        | no        | yes   |        | cycle     | With no structural fault a cycle fault takes precedence over domain faults. | holds |       |
| shape-pass-4 | precedence | no        | no        | no    | yes    | domain    | With no reentry, structure, or cycle fault an invalid leaf reports domain.  | holds |       |
| shape-pass-5 | precedence | no        | no        | no    | no     | valid     | With zero active faults recorded ShapePass accepts and returns expansion.   | holds |       |

## Dispatch

| id            | surface  | sealed | category          | host              | verdict | why                                                                                                             | state | today |
| ------------- | -------- | ------ | ----------------- | ----------------- | ------- | --------------------------------------------------------------------------------------------------------------- | ----- | ----- |
| shape-pass-6  | dispatch | yes    | composite         | clean             | lazy    | On a clean host a sealed composite shape with expansion above one returns a LazyContract.                       | holds |       |
| shape-pass-7  | dispatch | yes    | leaf              | clean             | eager   | On a clean host a sealed leaf shape with expansion one compiles eagerly at creation.                            | holds |       |
| shape-pass-8  | dispatch | no     | composite \| leaf | clean             | eager   | An unsealed composite or leaf object compiles eagerly through full ownership validation.                        | holds |       |
| shape-pass-9  | dispatch |        | optional          | clean \| tampered | refused | Root optional shapes refuse compilation with a placement error on clean and tampered hosts.                     | holds |       |
| shape-pass-10 | dispatch |        | composite \| leaf | tampered          | eager   | On a tampered host expansionOf bypasses seals and compiles composite or leaf declarations eagerly without hang. | holds |       |
| shape-pass-11 | dispatch |        |                   | polluted          | refused | On a polluted host Object.prototype carries a shape field so expansionOf bypasses seals and ownership refuses.  | holds |       |
