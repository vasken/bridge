# rbb-wasm (vendored)

Browser build of [rusty-bidding-bot](https://github.com/bridge-craftwork/rusty-bidding-bot),
the rule-based bidding engine. Licensed MIT OR Apache-2.0 (see the licence files).

- Version: v0.25.0
- Source: `rbb-wasm.tar.gz` from the GitHub release, unmodified (`demo.html` omitted)
- Archive SHA-256: `bd89a6e6172997677cdbec96797f1f7b04ea39a3385962a37834e1636271bee0`
- `pack.json`: the engine's own rules, `pack/pack.json` in the upstream repository at the same
  tag, unmodified. SHA-256: `f0cdd9b974b7c339a830b0bd5738ac8d81166dcaa89c354b80c8691ab37902b3`.
  `components/bridge-design/extra-rules.ts` adds to it for players with their own system.
- API: `docs/WASM.md` in the upstream repository at the same tag

v0.25.0 is deliberate. v0.26.0 to v0.30.0 read a pass after 1NT-2C-2H/2S as
19-20 balanced, so opponents make wild doubles after Stayman. `rbb-core.test.ts`
covers this.

To upgrade, replace the files from a newer release (`pack.json` from the same tag), update this note, and run
`npx tsx scripts/bidding-check.ts` before shipping it.
