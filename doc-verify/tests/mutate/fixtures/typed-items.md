# Architecture Decisions

## Work map

- Engine list-item facts
  - Design record and fact vocabulary [mem](nowledgemem://note/14)

## Decisions

- #decision Keep remark-parse without remark-gfm
  - #rationale Zero new dependencies and no GFM side-effects on tables or autolinks
  - #tradeoff Checkbox prefix parsed directly from the first paragraph text node
- #claim Demand-gated grounding keeps non-item modules at zero overhead
  - #evidence Item extraction is skipped when no core.item* predicate or item evidence is referenced
- [ ] #action Add native typed-items mutation table
- [ ] #open Evaluate wikilink alias normalization
- [x] #question Should item IDs use section-scoped paths?
  - #answer Yes, `<S>#<k>` and `<Parent>.<k>` are collision-free
