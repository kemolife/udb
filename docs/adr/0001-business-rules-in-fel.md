# 1. Business rules are written in FEL

Status: accepted, December 2026

## Context

Some rules of uDB decide what may happen to data: what Claude and `udb` can read, when a tab can change production,
and what can go into a table cell. They were spread over Rust and TypeScript, and in a few places the two sides gave
different answers. Nobody could review a rule without reading the code on both sides.

## Decision

These rules live in `features/*.fel`. [FEL](https://github.com/kemolife/FEL-language) checks every combination of inputs
for gaps and contradictions, and compiles the rules to Rust, TypeScript and the pages in `docs/features`. No AI model
is involved, so the same rules always give the same code.

The compiled files are in git. The app does not depend on FEL when it is built or when it runs. You need `fel` only to
change a rule, and CI uses it to check that the compiled files match the rules. `features/fel.version` pins the version.

## Consequences

- A change of a rule is reviewed as a change of one `.fel` file. CI adds a list of the results that change.
- Contributors learn a small language, and FEL is still a prototype whose syntax can change.
- FEL is a personal project of a uDB maintainer.

## If FEL stops

uDB keeps working, because the compiled files are ordinary code without a FEL runtime. We would then:

1. remove the notes "Edit the feature, not this file" and maintain the Rust and TypeScript files by hand
2. delete `features/`, `scripts/features.sh` and the "Rules in FEL" job in CI
3. write tests from the cases in `docs/features`, because `fel` would no longer check that both sides agree
