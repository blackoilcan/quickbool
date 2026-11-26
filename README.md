# QuickBOOL – TypeScript-Based EDA Toolchain

A modular, 9-stage Electronic Design Automation (EDA) toolchain written in **TypeScript** for the **Deno** runtime with **HTML5 Canvas** visualization and **JSON** intermediate formats.

## Pipeline Stages

1. **Stage 1 (`stage1-parser`)**: `.qbool` &rarr; `.qast` (Lexer, Pratt/Recursive-Descent Parser, AST & Semantic Validator)
2. **Stage 2 (`stage2-ast-optimizer`)**: `.qast` &rarr; Optimized `.qast` (Algebraic simplification, Quine–McCluskey minimization, CSE & dead-wire elimination)
3. **Stage 3 (`stage3-netlist-gen`)**: `.qast` &rarr; `.qnl` (Gate-level elaboration of Boolean, arithmetic, `generate`, `module`, `memory`, and `DFF` constructs)
4. **Stage 4 (`stage4-netlist-optimizer`)**: `.qnl` &rarr; Optimized `.qnl` (Buffer/constant collapse, double-inverter removal, structural hashing, critical-path analysis)
5. **Stage 5 (`stage5-logic-simulator`)**: `.qnl` &rarr; `.qsim` (4-state `0/1/X/Z` combinational & clocked sequential simulation, truth tables, loop detection)
6. **Stage 6 (`stage6-transistor-gen`)**: `.qnl` &rarr; `.qtn` (Complementary CMOS PMOS/NMOS expansion using `QuickBOOL-EduCMOS-100nm`)
7. **Stage 7 (`stage7-layout-router`)**: `.qtn` &rarr; `.qlay` (Standard-cell row placement, multi-layer Manhattan A* auto-router, parasitic RC & crosstalk extraction)
8. **Stage 8 (`stage8-physical-simulator`)**: `.qlay + .qtn` &rarr; `.qphy` (First-order RC delay, $\alpha C V^2 f$ dynamic power, leakage, and constraint verification)
9. **Stage 9 (`stage9-mask-generator`)**: `.qlay + .qphy` &rarr; `.qmask` + `.svg` (9-layer CMOS lithography mask generation; blocked if critical violations exist)

## Quick Start

```powershell
# Run the full 9-stage pipeline on a circuit
deno task quickbool examples/02_half_full_adder.qbool

# Launch the interactive Web IDE & 9-stage Canvas workbench
deno task serve

# Run all unit and integration tests
deno task test:all
```
