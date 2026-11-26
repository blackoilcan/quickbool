const exampleSelect = document.getElementById("exampleSelect");
const codeEditor = document.getElementById("codeEditor");
const runBtn = document.getElementById("runBtn");
const statusBadge = document.getElementById("statusBadge");
const errorBox = document.getElementById("errorBox");
const stageTabs = document.getElementById("stageTabs");
const stageMetrics = document.getElementById("stageMetrics");
const canvas = document.getElementById("edaCanvas");
const jsonInspector = document.getElementById("jsonInspector");
const toggleJsonBtn = document.getElementById("toggleJsonBtn");
const zoomInBtn = document.getElementById("zoomInBtn");
const zoomOutBtn = document.getElementById("zoomOutBtn");
const resetViewBtn = document.getElementById("resetViewBtn");

let examples = [];
let artifacts = null;
let currentStage = 1;
let zoom = 1;
let panX = 0;
let panY = 0;
let dragging = false;
let lastMouse = { x: 0, y: 0 };

function resizeCanvas() {
  const rect = canvas.parentElement.getBoundingClientRect();
  canvas.width = Math.max(400, Math.floor(rect.width));
  canvas.height = Math.max(300, Math.floor(rect.height));
  renderCurrentStage();
}
window.addEventListener("resize", resizeCanvas);

canvas.addEventListener("mousedown", (e) => {
  dragging = true;
  lastMouse = { x: e.clientX, y: e.clientY };
});
window.addEventListener("mouseup", () => { dragging = false; });
window.addEventListener("mousemove", (e) => {
  if (!dragging) return;
  panX += e.clientX - lastMouse.x;
  panY += e.clientY - lastMouse.y;
  lastMouse = { x: e.clientX, y: e.clientY };
  renderCurrentStage();
});

zoomInBtn.onclick = () => { zoom = Math.min(6, zoom * 1.2); renderCurrentStage(); };
zoomOutBtn.onclick = () => { zoom = Math.max(0.25, zoom / 1.2); renderCurrentStage(); };
resetViewBtn.onclick = () => { zoom = 1; panX = 0; panY = 0; renderCurrentStage(); };
toggleJsonBtn.onclick = () => {
  jsonInspector.classList.toggle("hidden");
  updateJsonInspector();
};

stageTabs.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-stage]");
  if (!btn) return;
  currentStage = Number(btn.dataset.stage);
  stageTabs.querySelectorAll("button").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  renderCurrentStage();
  updateJsonInspector();
});

function getStageArtifact(stage) {
  if (!artifacts) return null;
  const map = {
    1: artifacts.qast,
    2: artifacts.optQast,
    3: artifacts.qnl,
    4: artifacts.optQnl,
    5: artifacts.qsim,
    6: artifacts.qtn,
    7: artifacts.qlay,
    8: artifacts.qphy,
    9: artifacts.qmask,
  };
  return map[stage];
}

function updateJsonInspector() {
  if (jsonInspector.classList.contains("hidden")) return;
  const doc = getStageArtifact(currentStage);
  jsonInspector.textContent = doc ? JSON.stringify(doc, null, 2) : "No artifact available.";
}

function drawGrid(ctx, w, h) {
  ctx.strokeStyle = "rgba(148, 163, 184, 0.1)";
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 24) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
  }
  for (let y = 0; y < h; y += 24) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }
}

function renderCurrentStage() {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, w, h);
  drawGrid(ctx, w, h);

  if (!artifacts) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "14px monospace";
    ctx.fillText("Click 'Run 9-Stage Pipeline' to compile and visualize.", 24, 40);
    return;
  }

  ctx.save();
  ctx.translate(panX, panY);
  ctx.scale(zoom, zoom);

  if (currentStage === 1) {
    const d = artifacts.qast;
    stageMetrics.textContent = `Stage 1 (.qast) | Signals: ${d.signals.length} | Modules: ${d.modules.length} | Tokens: ${d.tokens?.length ?? 0}`;
    ctx.fillStyle = "#38bdf8"; ctx.font = "bold 13px monospace";
    ctx.fillText("Program AST", 20, 28);
    let y = 52;
    ctx.font = "12px monospace";
    for (const s of d.signals) {
      ctx.fillStyle = "#e2e8f0";
      ctx.fillText(`• ${s.kind} ${s.name}: bit[${s.width}]`, 32, y);
      y += 20;
    }
    for (const st of d.statements.slice(0, 18)) {
      ctx.fillStyle = "#facc15";
      ctx.fillText(`• ${st.type}${st.target ? " -> " + st.target.name : ""}`, 32, y);
      y += 20;
    }
  } else if (currentStage === 2) {
    const r = artifacts.optQast.optimizationReport;
    stageMetrics.textContent = `Stage 2 (Opt .qast) | Eliminated: ${r?.eliminatedNodes ?? 0} | Depth -${r?.estimatedDepthReduction ?? 0} | CSE: ${r?.commonSubexpressionsDetected ?? 0}`;
    ctx.fillStyle = "#34d399"; ctx.font = "bold 13px monospace";
    ctx.fillText("Optimization Passes Applied:", 20, 28);
    ctx.font = "12px monospace";
    (r?.passesApplied ?? []).forEach((p, i) => {
      ctx.fillStyle = "#cbd5e1";
      ctx.fillText(`[OK] ${p}`, 28, 54 + i * 20);
    });
  } else if (currentStage === 3 || currentStage === 4) {
    const d = currentStage === 3 ? artifacts.qnl : artifacts.optQnl;
    const rep = d.optimizationReport;
    stageMetrics.textContent = currentStage === 3
      ? `Stage 3 (.qnl) | Gates: ${d.gates.length} | Nets: ${d.nets.length}`
      : `Stage 4 (Opt .qnl) | Gates: ${rep.originalGateCount} -> ${rep.optimizedGateCount} | Levels: ${rep.logicLevels} | Crit: ${rep.estimatedCriticalPathDelayPs}ps`;
    const crit = new Set(rep?.criticalPathGateIds ?? []);
    let y = 32;
    ctx.font = "12px monospace";
    for (const g of d.gates.slice(0, 24)) {
      ctx.fillStyle = crit.has(g.id) ? "#fb7185" : "#38bdf8";
      ctx.fillText(`${g.id} (${g.type}) : [${g.inputs.join(", ")}] -> ${g.outputs.join(", ")}`, 20, y);
      y += 20;
    }
  } else if (currentStage === 5) {
    const d = artifacts.qsim;
    stageMetrics.textContent = `Stage 5 (.qsim) | Mode: ${d.mode} | Passed: ${d.summary.passed}/${d.summary.totalCases}`;
    const stepW = Math.max(24, Math.min(54, (w - 160) / Math.max(1, d.summary.totalCases)));
    let y = 32;
    for (const tr of d.waveforms.slice(0, 14)) {
      ctx.fillStyle = tr.kind === "clock" ? "#facc15" : tr.kind === "output" ? "#38bdf8" : "#cbd5e1";
      ctx.font = "12px monospace";
      ctx.fillText(tr.signal.slice(0, 14), 16, y + 14);
      ctx.strokeStyle = tr.kind === "clock" ? "#facc15" : tr.kind === "output" ? "#38bdf8" : "#4ade80";
      ctx.lineWidth = 2;
      ctx.beginPath();
      tr.values.forEach((v, idx) => {
        const x = 130 + idx * stepW;
        const yl = v === "1" ? y : v === "0" ? y + 18 : y + 9;
        if (idx === 0) ctx.moveTo(x, yl);
        else {
          const py = tr.values[idx - 1] === "1" ? y : tr.values[idx - 1] === "0" ? y + 18 : y + 9;
          if (py !== yl) ctx.lineTo(x, py);
          ctx.lineTo(x, yl);
        }
        ctx.lineTo(x + stepW, yl);
      });
      ctx.stroke();
      y += 32;
    }
  } else if (currentStage === 6) {
    const d = artifacts.qtn;
    stageMetrics.textContent = `Stage 6 (.qtn) | Transistors: ${d.transistors.length} | GateGroups: ${d.gateGroups.length} | VDD=${d.technology.supplyVoltageV}V`;
    const txById = new Map(d.transistors.map((t) => [t.id, t]));
    let x = 24;
    for (const grp of d.gateGroups.slice(0, 10)) {
      const txs = grp.transistorIds.map((id) => txById.get(id)).filter(Boolean);
      const pmos = txs.filter((t) => t.type === "PMOS");
      const nmos = txs.filter((t) => t.type === "NMOS");
      const bw = Math.max(90, Math.max(pmos.length, nmos.length) * 28 + 16);
      ctx.strokeStyle = "#334155"; ctx.strokeRect(x, 40, bw, 220);
      ctx.fillStyle = "#e2e8f0"; ctx.font = "11px monospace";
      ctx.fillText(`${grp.gateId} (${grp.gateType})`, x + 6, 56);
      pmos.forEach((_, i) => {
        ctx.fillStyle = "#a855f7"; ctx.fillRect(x + 8 + i * 28, 76, 22, 22);
      });
      nmos.forEach((_, i) => {
        ctx.fillStyle = "#3b82f6"; ctx.fillRect(x + 8 + i * 28, 210, 22, 22);
      });
      x += bw + 14;
    }
  } else if (currentStage === 7) {
    const d = artifacts.qlay;
    stageMetrics.textContent = `Stage 7 (.qlay) | ${d.dimensions.widthUm}x${d.dimensions.heightUm}um (${d.dimensions.areaUm2}um2) | Wire: ${d.congestionMetrics.totalWireLengthUm}um | DRC: ${d.drcViolations.length}`;
    const s = Math.min((w - 60) / d.dimensions.widthUm, (h - 60) / d.dimensions.heightUm);
    ctx.save(); ctx.translate(30, 30); ctx.scale(s, s);
    for (const r of d.powerRails) {
      ctx.fillStyle = r.net === "VDD" ? "rgba(239,68,68,0.6)" : "rgba(34,197,94,0.6)";
      ctx.fillRect(r.xUm, r.yUm, r.widthUm, r.heightUm);
    }
    for (const c of d.components) {
      ctx.fillStyle = c.kind === "PMOS" ? "#a855f7" : c.kind === "NMOS" ? "#3b82f6" : "#facc15";
      ctx.fillRect(c.xUm, c.yUm, c.widthUm, c.heightUm);
    }
    for (const rn of d.routedNets) {
      for (const seg of rn.segments) {
        ctx.strokeStyle = seg.layer === "M1" ? "#38bdf8" : "#ec407a";
        ctx.lineWidth = Math.max(0.08, seg.widthUm);
        ctx.beginPath(); ctx.moveTo(seg.x1Um, seg.y1Um); ctx.lineTo(seg.x2Um, seg.y2Um); ctx.stroke();
      }
    }
    ctx.restore();
  } else if (currentStage === 8) {
    const d = artifacts.qphy;
    stageMetrics.textContent = `Stage 8 (.qphy) | Delay: ${d.timing.estimatedDelayPs}ps | Power: ${d.power.totalEstimatedPowerMw}mW | Area: ${d.areaUm2}um2 | Critical: ${d.hasCriticalViolations}`;
    let y = 32;
    ctx.font = "12px monospace";
    for (const c of d.constraintResults) {
      ctx.fillStyle = c.passed ? "#4ade80" : "#f87171";
      ctx.fillText(`[${c.passed ? "PASS" : "FAIL"}] ${c.name}: ${c.actual}${c.unit} (limit ${c.limit}${c.unit})`, 20, y);
      y += 22;
    }
    const maxD = Math.max(1, d.timing.estimatedDelayPs);
    y += 10;
    for (const gd of d.timing.gateDetails.slice(0, 14)) {
      const bw = Math.max(8, ((gd.gateDelayPs + gd.wireDelayPs) / maxD) * (w - 220));
      ctx.fillStyle = "#cbd5e1";
      ctx.fillText(`${gd.gateId} (${gd.gateType})`, 20, y + 12);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(150, y + 2, bw, 12);
      y += 22;
    }
  } else if (currentStage === 9) {
    const d = artifacts.qmask;
    if (!d) {
      stageMetrics.textContent = "Stage 9 (.qmask) | BLOCKED due to critical physical violations";
      ctx.fillStyle = "#f87171"; ctx.font = "bold 14px monospace";
      ctx.fillText("Mask generation blocked by Stage 8 critical violation.", 24, 40);
    } else {
      stageMetrics.textContent = `Stage 9 (.qmask) | Shapes: ${d.shapes.length} | Layers: ${d.layers.length} | Verified: ${d.verified}`;
      const s = Math.min((w - 60) / d.dimensions.widthNm, (h - 60) / d.dimensions.heightNm);
      const colors = new Map(d.layers.map((l) => [l.name, l.colorHex]));
      ctx.save(); ctx.translate(30, 30); ctx.scale(s, s);
      ctx.globalAlpha = 0.55;
      for (const sh of d.shapes) {
        ctx.fillStyle = colors.get(sh.layer) ?? "#fff";
        ctx.fillRect(sh.coords[0], sh.coords[1], sh.coords[2], sh.coords[3]);
      }
      ctx.restore();
    }
  }

  ctx.restore();
}

async function runPipeline() {
  statusBadge.textContent = "Running...";
  statusBadge.className = "badge idle";
  errorBox.classList.add("hidden");
  try {
    const res = await fetch("/api/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source: codeEditor.value, fileName: exampleSelect.value || "editor.qbool" }),
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error);
    artifacts = data.artifacts;
    statusBadge.textContent = data.maskError ? "Violations" : "Verified";
    statusBadge.className = data.maskError ? "badge err" : "badge ok";
    if (data.maskError) {
      errorBox.textContent = data.maskError;
      errorBox.classList.remove("hidden");
    }
    renderCurrentStage();
    updateJsonInspector();
  } catch (err) {
    statusBadge.textContent = "Error";
    statusBadge.className = "badge err";
    errorBox.textContent = err.message;
    errorBox.classList.remove("hidden");
  }
}

async function init() {
  const res = await fetch("/api/examples");
  examples = await res.json();
  for (const ex of examples) {
    const opt = document.createElement("option");
    opt.value = ex.name;
    opt.textContent = ex.name;
    exampleSelect.appendChild(opt);
  }
  if (examples.length > 0) {
    codeEditor.value = examples[0].source;
  }
  exampleSelect.onchange = () => {
    const found = examples.find((e) => e.name === exampleSelect.value);
    if (found) codeEditor.value = found.source;
  };
  runBtn.onclick = runPipeline;
  resizeCanvas();
  await runPipeline();
}

init();
