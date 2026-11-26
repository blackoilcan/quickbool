# QuickBOOL Language Specification

## Lexical Elements
- **Comments:** `// single-line` and `/* multi-line */`
- **Signals:** `input`, `output`, `wire`, `reg`, `const`, `bit`, `bit[N]`, `memory NAME : bit[W][D];`
- **Constants:** `0`, `false`, `1`, `true`, `X`, `Z`, decimal, `0b...`, `0x...`

## Operator Precedence (Lowest to Highest)
1. `<->` (Equivalence)
2. `->` (Implication)
3. `|`, `NOR`
4. `^`, `~^`
5. `&`, `NAND`
6. `==`, `!=`
7. `<`, `>`, `<=`, `>=`
8. `<<`, `>>`
9. `+`, `-`
10. `*`, `/`, `%`
11. `!` (Unary NOT)

## Hardware Constructs
- **Functions:** `function NAME(A: bit): bit { return ...; }`
- **Modules:** `module NAME(input A: bit, output Y: bit) { ... }` with named port instantiation `.A(sig)`
- **Primitives:** `gate <TYPE> <ID>(inputs...) -> outputs...;` and `buffer <ID>(in) -> out;`
- **Arrays & Generate:** `A[i]`, `A[msb:lsb]`, `replicate(val, N)`, `generate i in 0..N { ... }`
- **Sequential & Memory:** `always @(posedge CLK) { ... }`, `on posedge CLK { ... }`, `<=` non-blocking assignment
- **Physical & Constraints:** `capacitor ID(node = N, capacitance = 5fF);`, `timing { ... }`, `power { ... }`, `physical { ... }`
