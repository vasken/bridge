# dds-wasm (vendored)

The double-dummy solver from `@bridge-tools/dd` 0.2.2 (MIT), optimised with Binaryen. The package's
own JavaScript still loads it, so the two versions must match.

**Why:** the published file was built without optimisation. Its recursive search function has 7,670 local
variables, so on iOS 27 it overflowed a web worker's stack ("Maximum call stack size exceeded") and the
computer couldn't play a card. Here no function has more than 25. The answers are the same.

- Made with `wasm-opt compiled.wasm -O3 -o compiled.wasm`, Binaryen version 134
- SHA-256 before: `759182fa89863d73cf1efb3f24686ec492bde3b1d5d78a4396396c41d73e584e`
- SHA-256 after: `bbc7ffcde52bef13acd7b0f2bd23843730000da40b89ea434c21914edce1737d`

When `@bridge-tools/dd` is updated, make this file again from the new one, compare the two
solvers' answers, and play a hand on a real iPhone: simulators don't show the problem.
