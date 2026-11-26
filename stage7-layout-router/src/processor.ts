import type {
  DRCViolation,
  NetParasitics,
  PlacedComponent,
  PlacedTerminal,
  QLAYDocument,
  QTNDocument,
  RoutedNet,
  RoutingLayerName,
  ViaPoint,
  WireSegment,
} from "../../common/types/index.ts";
import { INTERCONNECT_MODEL } from "../../common/tech/cmos_model.ts";
import { createHeader } from "../../common/utilities/units.ts";
import { assertValid, validateQTN } from "../../common/validators/schema_validator.ts";

interface GridNode {
  gx: number;
  gy: number;
  layer: 0 | 1; // 0 = M1, 1 = M2
}

function aStarRoute(
  start: { xUm: number; yUm: number },
  end: { xUm: number; yUm: number },
  pitch: number,
  maxGx: number,
  maxGy: number,
  occupied: Set<string>,
): { segments: WireSegment[]; vias: ViaPoint[]; bends: number } {
  const sx = Math.max(0, Math.min(maxGx, Math.round(start.xUm / pitch)));
  const sy = Math.max(0, Math.min(maxGy, Math.round(start.yUm / pitch)));
  const ex = Math.max(0, Math.min(maxGx, Math.round(end.xUm / pitch)));
  const ey = Math.max(0, Math.min(maxGy, Math.round(end.yUm / pitch)));

  const key = (n: GridNode) => `${n.gx},${n.gy},${n.layer}`;
  const startNode: GridNode = { gx: sx, gy: sy, layer: 0 };
  const open: Array<{ node: GridNode; g: number; f: number; dir: number }> = [
    { node: startNode, g: 0, f: Math.abs(ex - sx) + Math.abs(ey - sy), dir: -1 },
  ];
  const bestG = new Map<string, number>([[key(startNode), 0]]);
  const cameFrom = new Map<string, GridNode>();
  let goalNode: GridNode | null = null;
  let iterations = 0;

  while (open.length > 0 && iterations++ < 4000) {
    open.sort((a, b) => a.f - b.f);
    const cur = open.shift()!;
    if (cur.node.gx === ex && cur.node.gy === ey) {
      goalNode = cur.node;
      break;
    }

    const neighbors: Array<{ next: GridNode; cost: number; dir: number }> = [
      { next: { gx: cur.node.gx + 1, gy: cur.node.gy, layer: cur.node.layer }, cost: cur.node.layer === 0 ? 1 : 1.4, dir: 0 },
      { next: { gx: cur.node.gx - 1, gy: cur.node.gy, layer: cur.node.layer }, cost: cur.node.layer === 0 ? 1 : 1.4, dir: 0 },
      { next: { gx: cur.node.gx, gy: cur.node.gy + 1, layer: cur.node.layer }, cost: cur.node.layer === 1 ? 1 : 1.4, dir: 1 },
      { next: { gx: cur.node.gx, gy: cur.node.gy - 1, layer: cur.node.layer }, cost: cur.node.layer === 1 ? 1 : 1.4, dir: 1 },
      { next: { gx: cur.node.gx, gy: cur.node.gy, layer: cur.node.layer === 0 ? 1 : 0 }, cost: 2.5, dir: 2 },
    ];

    for (const { next, cost, dir } of neighbors) {
      if (next.gx < 0 || next.gy < 0 || next.gx > maxGx || next.gy > maxGy) continue;
      const k = key(next);
      const isEndpoint = next.gx === ex && next.gy === ey;
      const penalty = (!isEndpoint && occupied.has(k)) ? 8 : 0;
      const bendPenalty = (cur.dir !== -1 && cur.dir !== dir) ? 0.5 : 0;
      const ng = cur.g + cost + penalty + bendPenalty;
      if (ng < (bestG.get(k) ?? Infinity)) {
        bestG.set(k, ng);
        cameFrom.set(k, cur.node);
        const h = Math.abs(ex - next.gx) + Math.abs(ey - next.gy);
        open.push({ node: next, g: ng, f: ng + h, dir });
      }
    }
  }

  if (!goalNode) {
    // Fallback Manhattan L-route
    const midX = end.xUm;
    const segments: WireSegment[] = [];
    if (start.xUm !== midX) {
      segments.push({
        x1Um: start.xUm,
        y1Um: start.yUm,
        x2Um: midX,
        y2Um: start.yUm,
        widthUm: INTERCONNECT_MODEL.metal1WidthUm,
        layer: "M1",
      });
    }
    if (start.yUm !== end.yUm) {
      segments.push({
        x1Um: midX,
        y1Um: start.yUm,
        x2Um: end.xUm,
        y2Um: end.yUm,
        widthUm: INTERCONNECT_MODEL.metal2WidthUm,
        layer: "M2",
      });
    }
    return {
      segments,
      vias: segments.length === 2 ? [{ xUm: midX, yUm: start.yUm, fromLayer: "M1", toLayer: "M2" }] : [],
      bends: segments.length > 1 ? 1 : 0,
    };
  }

  const path: GridNode[] = [];
  let cur: GridNode | undefined = goalNode;
  while (cur) {
    path.push(cur);
    occupied.add(key(cur));
    cur = cameFrom.get(key(cur));
  }
  path.reverse();

  const segments: WireSegment[] = [];
  const vias: ViaPoint[] = [];
  let bends = 0;
  let lastDir: "H" | "V" | null = null;

  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    if (a.layer !== b.layer) {
      vias.push({
        xUm: a.gx * pitch,
        yUm: a.gy * pitch,
        fromLayer: a.layer === 0 ? "M1" : "M2",
        toLayer: b.layer === 0 ? "M1" : "M2",
      });
      continue;
    }
    const dir: "H" | "V" = a.gx !== b.gx ? "H" : "V";
    if (lastDir && lastDir !== dir) bends++;
    lastDir = dir;

    const layer: RoutingLayerName = a.layer === 0 ? "M1" : "M2";
    const widthUm = layer === "M1" ? INTERCONNECT_MODEL.metal1WidthUm : INTERCONNECT_MODEL.metal2WidthUm;
    const x1 = a.gx * pitch;
    const y1 = a.gy * pitch;
    const x2 = b.gx * pitch;
    const y2 = b.gy * pitch;

    const prevSeg = segments[segments.length - 1];
    if (
      prevSeg &&
      prevSeg.layer === layer &&
      ((prevSeg.y1Um === prevSeg.y2Um && y1 === y2 && prevSeg.y1Um === y1) ||
        (prevSeg.x1Um === prevSeg.x2Um && x1 === x2 && prevSeg.x1Um === x1))
    ) {
      prevSeg.x2Um = x2;
      prevSeg.y2Um = y2;
    } else {
      segments.push({ x1Um: x1, y1Um: y1, x2Um: x2, y2Um: y2, widthUm, layer });
    }
  }

  return { segments, vias, bends };
}

export function processStage7(qtn: QTNDocument): QLAYDocument {
  assertValid<QTNDocument>(qtn, validateQTN, "QTN");

  const pitch = INTERCONNECT_MODEL.gridPitchUm;
  const txMap = new Map(qtn.transistors.map((t) => [t.id, t]));
  const components: PlacedComponent[] = [];
  const powerRails: QLAYDocument["powerRails"] = [];

  const maxRowWidthUm = 28;
  const rowHeightUm = 6.0;
  let curX = 1.0;
  let curRow = 0;

  const rowExtents = new Map<number, number>();

  for (const grp of qtn.gateGroups) {
    const txs = grp.transistorIds.map((id) => txMap.get(id)!).filter(Boolean);
    const pmos = txs.filter((t) => t.type === "PMOS");
    const nmos = txs.filter((t) => t.type === "NMOS");
    const cols = Math.max(1, pmos.length, nmos.length);
    const cellW = cols * 0.75 + 0.5;

    if (curX + cellW > maxRowWidthUm && curX > 1.0) {
      curRow++;
      curX = 1.0;
    }

    const rowY = 1.0 + curRow * rowHeightUm;
    const pmosY = rowY + 0.75;
    const nmosY = rowY + 3.75;

    const placeTx = (t: typeof txs[0], idx: number, yUm: number) => {
      const xUm = Number((curX + 0.25 + idx * 0.75).toFixed(3));
      const wUm = 0.5;
      const hUm = Number(Math.max(0.4, t.widthNm / 1000).toFixed(3));
      const terminals: PlacedTerminal[] = [
        { name: "G", net: t.gate, xUm: Number((xUm + 0.25).toFixed(3)), yUm: Number((yUm + hUm / 2).toFixed(3)), layer: "POLY" },
        { name: "D", net: t.drain, xUm: Number((xUm + 0.1).toFixed(3)), yUm: Number((yUm + hUm / 2).toFixed(3)), layer: "M1" },
        { name: "S", net: t.source, xUm: Number((xUm + 0.4).toFixed(3)), yUm: Number((yUm + hUm / 2).toFixed(3)), layer: "M1" },
      ];
      components.push({
        id: t.id,
        gateGroupId: grp.gateId,
        kind: t.type,
        xUm,
        yUm,
        widthUm: wUm,
        heightUm: hUm,
        terminals,
      });
    };

    pmos.forEach((t, idx) => placeTx(t, idx, pmosY));
    nmos.forEach((t, idx) => placeTx(t, idx, nmosY));

    curX = Number((curX + cellW + 0.5).toFixed(3));
    rowExtents.set(curRow, Math.max(rowExtents.get(curRow) ?? 0, curX));
  }

  // Place capacitors
  for (const cap of qtn.capacitors) {
    const rowY = 1.0 + curRow * rowHeightUm;
    components.push({
      id: cap.id,
      gateGroupId: "CAPACITORS",
      kind: "CAPACITOR",
      xUm: curX,
      yUm: rowY + 2.0,
      widthUm: 1.0,
      heightUm: 1.0,
      terminals: [
        { name: "PLUS", net: cap.node, xUm: curX + 0.5, yUm: rowY + 2.0, layer: "M1" },
        { name: "MINUS", net: "GND", xUm: curX + 0.5, yUm: rowY + 3.0, layer: "M1" },
      ],
    });
    curX += 1.5;
    rowExtents.set(curRow, Math.max(rowExtents.get(curRow) ?? 0, curX));
  }

  const totalWidthUm = Number(Math.max(8, ...Array.from(rowExtents.values()), curX + 0.5).toFixed(2));
  const totalHeightUm = Number(((curRow + 1) * rowHeightUm + 1.5).toFixed(2));

  for (let r = 0; r <= curRow; r++) {
    const rowY = 1.0 + r * rowHeightUm;
    powerRails.push({ net: "VDD", xUm: 0.5, yUm: rowY, widthUm: totalWidthUm - 1.0, heightUm: 0.4, layer: "M1" });
    powerRails.push({ net: "GND", xUm: 0.5, yUm: rowY + 5.0, widthUm: totalWidthUm - 1.0, heightUm: 0.4, layer: "M1" });
  }

  // Collect signal terminals per net (exclude rails and constants)
  const netTerminals = new Map<string, PlacedTerminal[]>();
  for (const c of components) {
    for (const term of c.terminals) {
      if (term.net === "VDD" || term.net === "GND" || term.net.startsWith("CONST_")) continue;
      const arr = netTerminals.get(term.net) ?? [];
      arr.push(term);
      netTerminals.set(term.net, arr);
    }
  }

  const maxGx = Math.ceil(totalWidthUm / pitch);
  const maxGy = Math.ceil(totalHeightUm / pitch);
  const occupied = new Set<string>();
  const routedNets: RoutedNet[] = [];

  for (const [net, terms] of netTerminals.entries()) {
    if (terms.length < 2) continue;
    const segments: WireSegment[] = [];
    const vias: ViaPoint[] = [];
    let bendCount = 0;

    // Minimum-spanning-chain routing between terminals
    const sorted = [...terms].sort((a, b) => a.xUm - b.xUm || a.yUm - b.yUm);
    for (let i = 1; i < sorted.length; i++) {
      const res = aStarRoute(sorted[i - 1], sorted[i], pitch, maxGx, maxGy, occupied);
      segments.push(...res.segments);
      vias.push(...res.vias);
      bendCount += res.bends;
    }

    const totalLengthUm = Number(
      segments.reduce((s, seg) => s + Math.abs(seg.x2Um - seg.x1Um) + Math.abs(seg.y2Um - seg.y1Um), 0).toFixed(3),
    );
    routedNets.push({ net, segments, vias, totalLengthUm, bendCount });
  }

  // Parasitic extraction & crosstalk estimation
  const capByNet = new Map(qtn.capacitors.map((c) => [c.node, c.capacitanceFf]));
  const parasitics: NetParasitics[] = routedNets.map((rn) => {
    const m1Len = rn.segments.filter((s) => s.layer === "M1").reduce((a, s) => a + Math.abs(s.x2Um - s.x1Um) + Math.abs(s.y2Um - s.y1Um), 0);
    const m2Len = rn.segments.filter((s) => s.layer === "M2").reduce((a, s) => a + Math.abs(s.x2Um - s.x1Um) + Math.abs(s.y2Um - s.y1Um), 0);
    const rWire =
      (m1Len / INTERCONNECT_MODEL.metal1WidthUm) * INTERCONNECT_MODEL.metal1SheetResistanceOhmPerSq +
      (m2Len / INTERCONNECT_MODEL.metal2WidthUm) * INTERCONNECT_MODEL.metal2SheetResistanceOhmPerSq +
      rn.vias.length * INTERCONNECT_MODEL.viaResistanceOhm;
    const cWire = rn.totalLengthUm * INTERCONNECT_MODEL.wireCapacitanceFfPerUm;

    // Adjacent net coupling check
    const adjacentNets = new Set<string>();
    let couplingCapFf = 0;
    for (const other of routedNets) {
      if (other.net === rn.net) continue;
      for (const s1 of rn.segments) {
        for (const s2 of other.segments) {
          if (s1.layer !== s2.layer) continue;
          const dist = Math.hypot((s1.x1Um + s1.x2Um) / 2 - (s2.x1Um + s2.x2Um) / 2, (s1.y1Um + s1.y2Um) / 2 - (s2.y1Um + s2.y2Um) / 2);
          if (dist < 1.0) {
            adjacentNets.add(other.net);
            couplingCapFf += 0.25 * INTERCONNECT_MODEL.couplingCapFfPerUmAdjacent;
            break;
          }
        }
      }
    }

    const fanoutTerms = (netTerminals.get(rn.net)?.length ?? 1) - 1;
    const cLoad = cWire + couplingCapFf + fanoutTerms * qtn.technology.gateCapacitanceFf + (capByNet.get(rn.net) ?? 0);
    const crosstalkScore = Number((couplingCapFf / Math.max(0.1, cLoad)).toFixed(3));

    return {
      net: rn.net,
      wireResistanceOhm: Number(rWire.toFixed(3)),
      wireCapacitanceFf: Number(cWire.toFixed(3)),
      couplingCapacitanceFf: Number(couplingCapFf.toFixed(3)),
      loadCapacitanceFf: Number(cLoad.toFixed(3)),
      crosstalkScore,
      adjacentNets: Array.from(adjacentNets),
    };
  });

  // DRC check: component overlaps
  const drcViolations: DRCViolation[] = [];
  for (let i = 0; i < components.length; i++) {
    for (let j = i + 1; j < components.length; j++) {
      const a = components[i];
      const b = components[j];
      const overlapX = a.xUm < b.xUm + b.widthUm && a.xUm + a.widthUm > b.xUm;
      const overlapY = a.yUm < b.yUm + b.heightUm && a.yUm + a.heightUm > b.yUm;
      if (overlapX && overlapY) {
        drcViolations.push({
          code: "DRC_OVERLAP",
          message: `Component overlap between ${a.id} and ${b.id}`,
          xUm: a.xUm,
          yUm: a.yUm,
          componentId: a.id,
        });
      }
    }
  }

  const totalWireLengthUm = Number(routedNets.reduce((s, r) => s + r.totalLengthUm, 0).toFixed(3));

  return {
    ...createHeader("QuickBOOL-Layout", "stage7-layout-router", qtn.sourceFile),
    dimensions: {
      widthUm: totalWidthUm,
      heightUm: totalHeightUm,
      areaUm2: Number((totalWidthUm * totalHeightUm).toFixed(2)),
    },
    layers: ["DIFF", "POLY", "M1", "M2"],
    powerRails,
    components,
    routedNets,
    parasitics,
    drcViolations,
    congestionMetrics: {
      maxTrackDensity: Math.max(1, routedNets.length),
      averageTrackDensity: Number((routedNets.length / Math.max(1, maxGy)).toFixed(2)),
      totalWireLengthUm,
    },
    constraints: qtn.constraints,
  };
}
