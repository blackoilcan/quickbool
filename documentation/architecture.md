# QuickBOOL Architecture & Technology Model

## Modularity
Each of the 9 stages is an independent Deno workspace member with its own `deno.json`, `src/cli.ts`, `src/processor.ts`, `visualizer/canvas.ts`, and `tests/`. Stages communicate exclusively through validated JSON files.

## Educational CMOS Technology Model (`common/tech/cmos_model.ts`)
- **Process:** `QuickBOOL-EduCMOS-100nm`
- **Supply Voltage:** `1.0V`, `Vth_n = 0.25V`, `Vth_p = -0.25V`
- **Nominal Dimensions:** `L = 100nm`, `W_nmos = 250nm`, `W_pmos = 500nm`
- **Electrical:** `R_on = 1200 Ohm`, `C_gate = 0.8 fF`, `C_wire = 0.18 fF/um`, `C_coupling = 0.08 fF/um`
- **Delay Model:** First-order RC Elmore approximation ($t_{gate} = 0.69 R_{on} C_{load} + 10\text{ps}$, $t_{wire} = R_{wire} C_{load}$).
- **Power Model:** $P_{dyn} = \alpha C_{eff} V_{DD}^2 f$ plus per-transistor static leakage.
