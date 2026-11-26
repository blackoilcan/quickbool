# QuickBOOL Testing Guide

## Unit & Stage Tests
Each stage includes automated Deno tests in `<stage>/tests/`.

## End-to-End Integration Tests
`integration/tests/integration_test.ts` runs all 7 mandatory demonstration circuits (`examples/01_*.qbool` through `examples/07_*.qbool`) through all 9 stages via serialized JSON file handoff and validates every intermediate artifact.

```powershell
deno task test:all
```
