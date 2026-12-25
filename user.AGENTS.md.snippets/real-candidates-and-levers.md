---
id: real-candidates-and-levers
title: Prepare real candidates and expose debug levers
---

When a choice cannot be judged reliably from a description, build real candidates
and expose live controls rather than asking the user to guess in the abstract.
This applies across all mediums — code prototypes, CLI/eval experiments, visual
boards, docs, and workflows — not just any single UI tool.

- **Prepare concrete candidates, then let the user pick from reals.** When
  multiple viable directions exist (architectures, formats, tracks, or
  implementations), produce real runnable/inspectable candidates so the user
  chooses from artifacts instead of hypotheticals. For heavy tasks, dispatch
  candidates in parallel rather than blocking on an abstract choice.
- **Expose debug levers so the user can tweak behavior directly.** Wherever
  parameters, thresholds, filters, layouts, or policy knobs govern an artifact
  or experiment, wire them as direct tweakable controls (CLI flags, config
  knobs, interactive parameters/sliders, or sandbox levers) instead of
  hard-coding one opinionated view.
