import type { Asset, MaintenanceRecord } from "../types";
import type { AssetInsight, SignalInsight } from "./insights";

/**
 * Suggested checks: what a maintenance team should physically look at, and why.
 *
 * Like the rest of the analysis layer this is deterministic and explainable. It is a small knowledge base of
 * failure mechanisms (per equipment family, per parameter, per direction) that is *selected and ranked* from the
 * investigation's own evidence, not a fixed list per asset:
 *
 *   1. the equipment family (pump, valve, motor...) decides which components and mechanisms are plausible
 *   2. each abnormal parameter and its direction (high / low) selects the mechanisms that can produce that symptom
 *   3. related parameters corroborate or weaken a mechanism (pressure high + flow low points at a discharge
 *      restriction; temperature high with normal current points at cooling rather than load)
 *   4. maintenance history ties a check to work that was actually done, and says whether the deviation began after it
 *   5. generic engineering checks (instrument verification, history review) fill in last, and instrument
 *      verification is promoted only when nothing corroborates the abnormal parameter
 *
 * Sentry does not store component-level configuration, so every mechanism check is worded as a possibility to
 * rule in or out ("where fitted", "can indicate"), never as a diagnosis, and design-dependent checks are gated on
 * what the asset's type, name and model say (e.g. no impeller check for a metering pump).
 */

export type Tier = "asset" | "evidence" | "general";
export interface SuggestedCheck {
  id: string;
  title: string;
  why: string;
  tier: Tier;
  score: number;
  /** Signal this check responds to, and the observation that triggered it. Shown once per signal, on its first check. */ signal?: string;
  lead?: string;
}
export interface SuggestedChecks {
  checks: SuggestedCheck[];
  /** Set when the available asset information limits how specific the checks can be. */ caveat?: string;
}

type Family =
  | "pump"
  | "motor"
  | "valve"
  | "generator"
  | "compressor"
  | "turbine"
  | "fan"
  | "conveyor"
  | "boiler"
  | "transformer"
  | "generic";
type Canon =
  | "vibration"
  | "temperature"
  | "pressure"
  | "flow"
  | "current"
  | "voltage"
  | "response"
  | "position"
  | "speed"
  | "other";
type Dir = "high" | "low";

export interface CheckSignal {
  name: string;
  canon: Canon;
  /** Direction of the abnormal condition. 'normal' for a signal that is not deviating. */
  dir: Dir | "normal";
  severity: "none" | "mild" | "moderate" | "severe";
  unit?: string;
  latest?: number;
  lo?: number;
  hi?: number;
  /** Latest versus baseline, in percent. */
  changePct?: number;
  /** Outside its expected range (as opposed to drifting inside it). */
  outside?: boolean;
  /** Flagged by the analysis as moving toward a limit but not deviating yet. */
  emerging?: boolean;
}
export interface WorkItem {
  title: string;
  description?: string;
  ageDays: number;
}
export interface CheckContext {
  type: string;
  name: string;
  model?: string;
  manufacturer?: string;
  signals: CheckSignal[];
  /** Days the primary deviation has lasted. */
  deviationDays?: number;
  work: WorkItem[];
  peers: string[];
  /** Signals whose data is missing or low-confidence, so a reading cannot be taken at face value. */
  dataIssues: string[];
}

/* ------------------------------------------------------------ classification */

const FAMILY: [Family, RegExp][] = [
  ["pump", /pump/],
  ["motor", /motor/],
  ["valve", /valve|damper/],
  ["generator", /generator|genset|alternator/],
  ["compressor", /compressor/],
  ["turbine", /turbine/],
  ["fan", /\bfan\b|blower/],
  ["conveyor", /conveyor|belt/],
  ["boiler", /boiler|steam generator/],
  ["transformer", /transformer/],
];
export function familyOf(type: string, name = ""): Family {
  const t = type.toLowerCase(),
    n = name.toLowerCase();
  return (
    FAMILY.find(([, re]) => re.test(t))?.[0] ??
    FAMILY.find(([, re]) => re.test(n))?.[0] ??
    "generic"
  );
}
const CANON: [Canon, RegExp][] = [
  ["vibration", /vibr/i],
  ["temperature", /temp/i],
  ["pressure", /press/i],
  ["flow", /flow/i],
  ["response", /response|stroke time|travel time/i],
  ["position", /position|opening/i],
  ["current", /current|amp/i],
  ["voltage", /volt/i],
  ["speed", /speed|rpm/i],
];
export const canonOf = (name: string): Canon =>
  CANON.find(([, re]) => re.test(name))?.[0] ?? "other";

/* ----------------------------------------------------------------- evidence */

type X = {
  c: CheckContext;
  s: CheckSignal;
  fam: Family;
  by: Partial<Record<Canon, CheckSignal>>;
  hint: Hints;
};
interface Hints {
  pd: boolean;
  control: boolean;
  isolation: boolean;
  diesel: boolean;
  oilFilled: boolean;
}
const hintsOf = (c: CheckContext): Hints => {
  const h = `${c.name} ${c.model ?? ""}`.toLowerCase();
  return {
    pd: /positive|gear|screw|piston|diaphragm|plunger|metering|dosing|peristaltic|lobe|progressive/.test(
      h,
    ),
    control: /control|regulat|modulat|throttl/.test(h),
    isolation: /isolat|shut-?off|block|stop valve|on-off|gate|ball/.test(h),
    diesel: /diesel/.test(h),
    oilFilled: /oil/.test(h),
  };
};
const num = (n: number) =>
  String(Math.abs(n) >= 100 ? Math.round(n) : Math.round(n * 100) / 100);
/** One factual clause about a signal, from whatever numbers are available. */
export function observe(s: CheckSignal): string {
  const u = s.unit ? ` ${s.unit}` : "",
    where = s.dir === "high" ? "above" : "below",
    // The baseline comparison has its own direction: it can be opposite to the range breach.
    fromBase = (s.changePct ?? 0) > 0 ? "above" : "below";
  const big = s.changePct !== undefined && Math.abs(s.changePct) >= 5;
  if (s.outside && s.latest !== undefined) {
    const range =
      s.lo !== undefined && s.hi !== undefined
        ? ` its expected range (${s.lo}–${s.hi}${u})`
        : " its expected range";
    return `${s.name} is ${num(s.latest)}${u}, ${where}${range}${big ? ` and ${Math.round(Math.abs(s.changePct!))}% ${fromBase} its baseline` : ""}`;
  }
  if (big)
    return `${s.name} is ${Math.round(Math.abs(s.changePct!))}% ${fromBase} its baseline`;
  return `${s.name} is ${s.dir === "high" ? "elevated" : "low"}`;
}
const list = (xs: string[]) =>
  xs.length < 2
    ? xs.join("")
    : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
const REFERENCE: Partial<Record<Canon, string>> = {
  vibration: "a portable vibration analyzer",
  temperature: "a handheld thermometer or thermal camera",
  pressure: "a calibrated local gauge",
  flow: "a portable ultrasonic flow meter",
  current: "a clamp meter",
  voltage: "a multimeter",
  response: "a stroke-timing test or valve diagnostic",
  position: "a visual or mechanical travel indicator",
  speed: "a handheld tachometer",
};
const abn = (s?: CheckSignal) => !!s && s.dir !== "normal";
const is = (s: CheckSignal | undefined, d: Dir | "normal") =>
  !!s && s.dir === d;
const steady = (s?: CheckSignal) => !!s && s.dir === "normal";

interface Boost {
  when: (x: X) => boolean;
  add: number;
  note: (x: X) => string;
}
interface Cand {
  id: string;
  /** Parameter and direction that make this mechanism plausible. */
  on: [Canon, Dir];
  title: string;
  why: string | ((x: X) => string);
  weight: number;
  tier?: Tier;
  gate?: (x: X) => boolean;
  boosts?: Boost[];
}
const B = (when: Boost["when"], add: number, note: Boost["note"]): Boost => ({
  when,
  add,
  note,
});
const withs = (x: X, ...cs: Canon[]) =>
  cs.map((k) => x.by[k]).filter(abn) as CheckSignal[];
const clause = (xs: CheckSignal[]) => xs.map(observe).join(" and ");
/** True when the asset has had no recorded work for a long time: relevant to wear- and friction-type mechanisms. */
const longSinceWork = (x: X) =>
  x.c.work.length > 0 && Math.min(...x.c.work.map((w) => w.ageDays)) >= 90;

/* -------------------------------------------------------- mechanism library */

const PUMP: Cand[] = [
  // vibration high
  {
    id: "pump-bearings",
    on: ["vibration", "high"],
    weight: 6,
    title: "Inspect the pump and motor bearings and check lubrication",
    why: "Rising vibration is a common early sign of bearing wear or lubricant starvation; check for noise, play, and lubricant level and condition.",
    boosts: [
      B(
        (x) => is(x.by.temperature, "high"),
        3,
        (x) =>
          `${observe(x.by.temperature!)}, which fits friction heating from a degrading bearing.`,
      ),
      B(
        longSinceWork,
        1,
        () =>
          "No work has been recorded against this asset in the last 90 days.",
      ),
    ],
  },
  {
    id: "pump-align",
    on: ["vibration", "high"],
    weight: 5,
    title: "Check coupling condition and shaft alignment",
    why: "Misalignment or a worn coupling element produces elevated vibration (typically at 1× and 2× running speed) and loads bearings and seals.",
    boosts: [
      B(
        (x) => is(x.by.current, "high"),
        1,
        () => "Rising motor current can accompany added mechanical load.",
      ),
    ],
  },
  {
    id: "pump-impeller-unbalance",
    on: ["vibration", "high"],
    weight: 4,
    title: "Inspect the impeller for damage, erosion or deposits",
    gate: (x) => !x.hint.pd,
    why: "Material loss or uneven build-up on the impeller upsets rotor balance and raises vibration at running speed.",
    boosts: [
      B(
        (x) => abn(x.by.flow) || abn(x.by.pressure),
        2,
        (x) =>
          `${clause(withs(x, "flow", "pressure"))}, which would also fit impeller damage or wear.`,
      ),
    ],
  },
  {
    id: "pump-cavitation",
    on: ["vibration", "high"],
    weight: 2,
    title:
      "Check suction conditions for cavitation (strainer, suction level, valve position)",
    gate: (x) => !x.hint.pd,
    why: "Cavitation causes broadband vibration and is driven by suction restriction or low suction head.",
    boosts: [
      B(
        (x) => is(x.by.pressure, "low") || is(x.by.flow, "low"),
        4,
        (x) =>
          `${clause(withs(x, "pressure", "flow").filter((s) => s.dir === "low"))}, consistent with a suction-side problem.`,
      ),
    ],
  },
  {
    id: "pump-mounting",
    on: ["vibration", "high"],
    weight: 2,
    title: "Check baseplate, anchor bolts and pipe strain at the pump flanges",
    why: "Loose mounting or piping forces pulling on the casing raise vibration and can drive the pump out of alignment.",
  },
  // pressure high
  {
    id: "pump-discharge-restriction",
    on: ["pressure", "high"],
    weight: 6,
    title:
      "Inspect the discharge line, isolation valves and check valve for restriction",
    why: "A partly closed valve, a blockage or a sticking check valve downstream raises discharge pressure.",
    boosts: [
      B(
        (x) => is(x.by.flow, "low"),
        4,
        (x) =>
          `${observe(x.by.flow!)}; high pressure with low flow is the typical pattern of a downstream restriction.`,
      ),
    ],
  },
  {
    id: "pump-downstream-dp",
    on: ["pressure", "high"],
    weight: 5,
    title:
      "Check differential pressure across downstream heat exchangers, filters and strainers for fouling",
    gate: (x) => is(x.by.flow, "low"),
    why: "Fouling of equipment in the discharge circuit adds resistance, which raises pump pressure while flow falls. Comparing pressure drop across each item locates it.",
  },
  {
    id: "pump-pressure-demand",
    on: ["pressure", "high"],
    weight: 3,
    title:
      "Confirm system demand, control valve position and pump speed setpoint",
    why: "Discharge pressure also rises when the pump is run faster or the system is throttled by control; confirm this was not an operating change.",
    boosts: [
      B(
        (x) => steady(x.by.flow) || is(x.by.flow, "high"),
        2,
        () =>
          "Flow has not fallen, so a change in operating point is plausible.",
      ),
    ],
  },
  // pressure low
  {
    id: "pump-suction",
    on: ["pressure", "low"],
    weight: 6,
    title:
      "Inspect suction strainer, suction line and tank level; check for air ingress",
    why: "Restricted suction, low suction head or air entering the line reduces the pressure the pump can develop.",
    boosts: [
      B(
        (x) => is(x.by.flow, "low"),
        2,
        (x) => `${observe(x.by.flow!)}, consistent with starved suction.`,
      ),
      B(
        (x) => is(x.by.vibration, "high"),
        2,
        () => "Raised vibration can accompany cavitation or air entrainment.",
      ),
    ],
  },
  {
    id: "pump-wear",
    on: ["pressure", "low"],
    weight: 5,
    title: "Inspect impeller and wear-ring clearances for wear or damage",
    gate: (x) => !x.hint.pd,
    why: "Wear or damage reduces developed head; internal leakage across worn clearances lowers pressure and flow together.",
    boosts: [
      B(
        (x) => is(x.by.flow, "low"),
        2,
        () => "Pressure and flow have fallen together.",
      ),
      B(
        longSinceWork,
        1,
        () =>
          "No work has been recorded against this asset in the last 90 days.",
      ),
    ],
  },
  {
    id: "pump-pd-element",
    on: ["pressure", "low"],
    weight: 5,
    title:
      "Inspect the pumping element and relief valve for wear or internal leakage",
    gate: (x) => x.hint.pd,
    why: "In positive-displacement designs, worn clearances or a relief valve passing fluid reduce delivered pressure.",
  },
  {
    id: "pump-leak-bypass",
    on: ["pressure", "low"],
    weight: 3,
    title:
      "Check for discharge-side leaks and open bypass or recirculation lines",
    why: "Leakage or an open bypass lets pressure bleed away downstream of the pump.",
    boosts: [
      B(
        (x) => steady(x.by.flow) || is(x.by.flow, "high"),
        3,
        () =>
          "Flow has not fallen, which points downstream of the pump rather than at its performance.",
      ),
    ],
  },
  // flow low
  {
    id: "pump-flow-restriction",
    on: ["flow", "low"],
    weight: 6,
    gate: (x) => !is(x.by.pressure, "high"),
    title:
      "Inspect suction and discharge lines, strainers and valve line-up for restrictions",
    why: "Fouled strainers, blockages or partly closed valves reduce flow; the pressure pattern shows which side to look at first.",
    boosts: [
      B(
        (x) => is(x.by.pressure, "high"),
        3,
        () =>
          "Pressure is high, which locates the restriction downstream of the pump.",
      ),
      B(
        (x) => is(x.by.pressure, "low"),
        3,
        () =>
          "Pressure is low, which locates the problem on the suction side or inside the pump.",
      ),
    ],
  },
  {
    id: "pump-flow-impeller",
    on: ["flow", "low"],
    weight: 5,
    title: "Inspect the impeller for wear, damage or blockage",
    gate: (x) => !x.hint.pd && !is(x.by.pressure, "high"),
    why: "A worn, damaged or partly blocked impeller cannot move the design flow at the same speed.",
    boosts: [
      B(
        (x) => is(x.by.current, "low"),
        2,
        () =>
          "Falling motor current is consistent with reduced hydraulic load.",
      ),
    ],
  },
  {
    id: "pump-prime",
    on: ["flow", "low"],
    weight: 3,
    title:
      "Check for loss of prime, vapour lock or air ingress on the suction side",
    gate: (x) => !is(x.by.pressure, "high"),
    why: "A pump that is drawing air or running partly dry delivers less flow and usually draws less current.",
    boosts: [
      B(
        (x) => is(x.by.current, "low"),
        4,
        (x) =>
          `${observe(x.by.current!)}, which fits a pump that is not fully loaded with liquid.`,
      ),
    ],
  },
  {
    id: "pump-drive",
    on: ["flow", "low"],
    weight: 2,
    title: "Check drive speed (VFD setpoint or belt/coupling slip)",
    gate: (x) => !is(x.by.pressure, "high"),
    why: "Delivered flow falls with pump speed; confirm the drive is turning the pump at the expected speed.",
  },
  // current high / low
  {
    id: "pump-drag",
    on: ["current", "high"],
    weight: 6,
    title:
      "Check for mechanical drag: bearings, seal or packing friction, impeller rubbing",
    why: "Motor current rises when the pump needs more torque, for example from a tight gland, failing bearings or an impeller contacting the casing or wear ring.",
    boosts: [
      B(
        (x) => is(x.by.vibration, "high"),
        3,
        (x) =>
          `${observe(x.by.vibration!)}, which supports a mechanical cause.`,
      ),
      B(
        (x) => is(x.by.temperature, "high"),
        2,
        () => "Temperature is also up, consistent with friction.",
      ),
    ],
  },
  {
    id: "pump-runout",
    on: ["current", "high"],
    weight: 4,
    title:
      "Check whether the pump is running out on its curve (low downstream resistance, open bypass)",
    why: "A centrifugal pump draws more power at higher flow; an open bypass or a ruptured line can load the motor this way.",
    gate: (x) => !x.hint.pd,
    boosts: [
      B(
        (x) => is(x.by.flow, "high"),
        4,
        (x) => `${observe(x.by.flow!)}.`,
      ),
    ],
  },
  {
    id: "pump-unloaded",
    on: ["current", "low"],
    weight: 5,
    title:
      "Check for loss of prime, dry running, a closed suction or discharge valve, or a failed coupling",
    why: "Motor current drops when the pump is no longer loaded with liquid or is not being driven through the coupling.",
    boosts: [
      B(
        (x) => is(x.by.flow, "low"),
        3,
        (x) => `${observe(x.by.flow!)}.`,
      ),
    ],
  },
  // temperature high
  {
    id: "pump-temp-bearing",
    on: ["temperature", "high"],
    weight: 6,
    title: "Inspect bearing housings, lubricant level and cooling arrangements",
    why: "Temperature rise at the pump is most often friction: insufficient or degraded lubricant, overloaded bearings or lost cooling.",
    boosts: [
      B(
        (x) => is(x.by.vibration, "high"),
        3,
        (x) => `${observe(x.by.vibration!)}, which points toward the bearings.`,
      ),
    ],
  },
  {
    id: "pump-temp-seal",
    on: ["temperature", "high"],
    weight: 4,
    title:
      "Inspect the shaft seal or packing for dry running or over-tightening",
    why: "A seal running dry or packing set too tight generates frictional heat and often shows leakage or a hot gland.",
  },
  {
    id: "pump-temp-lowflow",
    on: ["temperature", "high"],
    weight: 3,
    title:
      "Check for prolonged operation at low flow or against a closed valve",
    gate: (x) => !x.hint.pd,
    why: "At low flow most shaft power is converted to heat in the pumped liquid, raising casing temperature.",
    boosts: [
      B(
        (x) => is(x.by.flow, "low"),
        4,
        (x) => `${observe(x.by.flow!)}.`,
      ),
    ],
  },
];

const MOTOR: Cand[] = [
  {
    id: "motor-cooling",
    on: ["temperature", "high"],
    weight: 6,
    title:
      "Inspect cooling airflow: fan, vents, cooling fins and surrounding ambient conditions",
    why: "Blocked vents, a fouled fan or hot surroundings raise winding temperature without any increase in load.",
    boosts: [
      B(
        (x) => steady(x.by.current),
        4,
        () =>
          "Current is normal, which points toward cooling rather than load.",
      ),
    ],
  },
  {
    id: "motor-overload",
    on: ["temperature", "high"],
    weight: 4,
    title:
      "Check loading of the motor and the driven equipment for overload or mechanical drag",
    why: "Sustained load above rating heats the windings roughly in proportion to the square of the current.",
    boosts: [
      B(
        (x) => is(x.by.current, "high"),
        5,
        (x) => `${observe(x.by.current!)}, consistent with overload.`,
      ),
    ],
  },
  {
    id: "motor-winding",
    on: ["temperature", "high"],
    weight: 4,
    title: "Check supply voltage balance and winding insulation condition",
    why: "Phase imbalance, under/over-voltage or degrading insulation create extra heat; an insulation resistance test and a phase-current comparison can separate them.",
    boosts: [
      B(
        (x) => abn(x.by.voltage),
        3,
        (x) => `${observe(x.by.voltage!)}.`,
      ),
    ],
  },
  {
    id: "motor-bearing-heat",
    on: ["temperature", "high"],
    weight: 3,
    title: "Check bearing temperature and lubrication at both ends",
    why: "Failing or over-greased bearings add heat that conducts into the frame.",
    boosts: [
      B(
        (x) => is(x.by.vibration, "high"),
        4,
        (x) => `${observe(x.by.vibration!)}.`,
      ),
    ],
  },
  {
    id: "motor-vib-bearings",
    on: ["vibration", "high"],
    weight: 6,
    title: "Inspect motor bearings and lubrication",
    why: "Bearing wear or lubricant degradation is the most common cause of rising motor vibration.",
    boosts: [
      B(
        (x) => is(x.by.temperature, "high"),
        3,
        (x) => `${observe(x.by.temperature!)}.`,
      ),
    ],
  },
  {
    id: "motor-vib-align",
    on: ["vibration", "high"],
    weight: 5,
    title: "Check shaft alignment, coupling condition and soft foot",
    why: "Misalignment and an uneven foot distort the frame and load the bearings.",
  },
  {
    id: "motor-vib-balance",
    on: ["vibration", "high"],
    weight: 3,
    title: "Check rotor and coupling balance and mounting bolts",
    why: "Unbalance and loose mounting raise vibration at running speed.",
  },
  {
    id: "motor-vib-electrical",
    on: ["vibration", "high"],
    weight: 2,
    title:
      "Check for electrical causes: rotor bar condition, air-gap eccentricity, supply imbalance",
    why: "Electrical faults show up as vibration at twice line frequency; a spectrum or current signature analysis can separate them from mechanical causes.",
    tier: "evidence",
    boosts: [
      B(
        (x) => is(x.by.current, "high") || abn(x.by.voltage),
        3,
        () => "Current or voltage is also abnormal.",
      ),
    ],
  },
  {
    id: "motor-current-load",
    on: ["current", "high"],
    weight: 6,
    title:
      "Check the driven equipment for added load or drag (bearings, seals, process conditions)",
    why: "Current follows shaft load, so a sustained rise usually starts in what the motor is driving.",
    boosts: [
      B(
        (x) => is(x.by.vibration, "high") || is(x.by.temperature, "high"),
        2,
        () => "Other mechanical indicators are also abnormal.",
      ),
    ],
  },
  {
    id: "motor-current-supply",
    on: ["current", "high"],
    weight: 4,
    title:
      "Check supply voltage and phase balance at the motor terminals; inspect terminations",
    why: "Low voltage or unbalanced phases force higher current for the same load; loose terminations add heat.",
    boosts: [
      B(
        (x) => is(x.by.voltage, "low"),
        4,
        (x) => `${observe(x.by.voltage!)}.`,
      ),
    ],
  },
  {
    id: "motor-current-low",
    on: ["current", "low"],
    weight: 5,
    title:
      "Check coupling or belt for slip or failure, and whether the load has been removed",
    why: "Current falls when the shaft is no longer loaded, for example a sheared coupling key or a slipping belt.",
  },
  {
    id: "motor-voltage",
    on: ["voltage", "low"],
    weight: 5,
    title: "Check the upstream supply, protection devices and terminations",
    why: "Low terminal voltage points to the supply side: tap settings, loose connections or heavy upstream loads. Thermography can find hot joints.",
  },
  {
    id: "motor-voltage-high",
    on: ["voltage", "high"],
    weight: 5,
    title: "Check upstream transformer tap settings and supply regulation",
    why: "Over-voltage stresses insulation and is usually set upstream of the motor.",
  },
];

const VALVE: Cand[] = [
  // response time high
  {
    id: "valve-actuator",
    on: ["response", "high"],
    weight: 6,
    title:
      "Check actuator supply pressure, tubing and actuator seals or diaphragm",
    why: "Low or restricted actuator air or hydraulic supply, leaking tubing, or a worn diaphragm or piston seal slows the stroke.",
    boosts: [
      B(
        longSinceWork,
        1,
        () =>
          "No work has been recorded against this asset in the last 90 days.",
      ),
    ],
  },
  {
    id: "valve-stem",
    on: ["response", "high"],
    weight: 6,
    title: "Inspect the stem and packing for binding or excess friction",
    why: "Over-tightened or degraded packing, stem corrosion or galling, and dried lubricant add friction that lengthens the stroke.",
    boosts: [
      B(
        longSinceWork,
        2,
        (x) =>
          `The most recent recorded work was ${Math.min(...x.c.work.map((w) => w.ageDays))} days ago.`,
      ),
    ],
  },
  {
    id: "valve-positioner",
    on: ["response", "high"],
    weight: 5,
    title:
      "Check the positioner (where fitted): feedback linkage, calibration and I/P converter",
    gate: (x) => !x.hint.isolation || x.hint.control,
    why: "A drifting positioner, loose feedback linkage or a partly blocked I/P converter delays the valve reaching its commanded position.",
  },
  {
    id: "valve-solenoid",
    on: ["response", "high"],
    weight: 4,
    title: "Check the solenoid or pilot valve and exhaust ports (where fitted)",
    gate: (x) => x.hint.isolation || !x.hint.control,
    why: "On on/off valves, a sluggish solenoid or a restricted exhaust port slows the actuator in one direction.",
  },
  {
    id: "valve-internals",
    on: ["response", "high"],
    weight: 3,
    title: "Check for deposits, debris or wear on the plug, seat and guides",
    why: "Build-up or damage inside the body adds resistance to movement, particularly if the process differential pressure is high.",
    boosts: [
      B(
        (x) => abn(x.by.pressure) || abn(x.by.flow),
        3,
        (x) =>
          `${clause(withs(x, "pressure", "flow"))}, which may reflect internal obstruction.`,
      ),
    ],
  },
  {
    id: "valve-stroke-test",
    on: ["response", "high"],
    weight: 4,
    tier: "evidence",
    title:
      "Time the open and close strokes separately and compare commanded vs actual position",
    why: "A slowdown in one direction points at that direction’s actuation path (spring return, exhaust restriction); both directions point at shared friction or supply.",
  },
  // position tracking
  {
    id: "valve-position",
    on: ["position", "high"],
    weight: 5,
    title:
      "Compare commanded vs actual position; check feedback linkage and positioner calibration",
    why: "A position that departs from command indicates a feedback, linkage or actuator problem rather than a process change.",
  },
  {
    id: "valve-position-low",
    on: ["position", "low"],
    weight: 5,
    title:
      "Check whether the valve reaches commanded position: actuator thrust, stem binding, travel stops",
    why: "A valve that stops short of command may be limited by supply pressure, friction or mechanical stops.",
  },
  // process side
  {
    id: "valve-flow-low",
    on: ["flow", "low"],
    weight: 6,
    title:
      "Confirm the valve reaches full open and inspect the trim for obstruction",
    why: "Reduced flow through a valve is consistent with it not fully opening, or with debris or deposits in the body or trim.",
    boosts: [
      B(
        (x) => abn(x.by.response) || abn(x.by.position),
        3,
        () =>
          "Valve movement is also abnormal, supporting an actuator or stem cause.",
      ),
    ],
  },
  {
    id: "valve-flow-high",
    on: ["flow", "high"],
    weight: 5,
    title: "Check for trim wear, seat leakage or the valve sticking open",
    why: "Excess flow through a valve that should be throttled or closed can result from eroded trim or a seat that no longer seals.",
  },
  {
    id: "valve-dp-high",
    on: ["pressure", "high"],
    weight: 5,
    title:
      "Check whether the valve is stuck closed or partly closed; compare upstream and downstream pressure",
    why: "Pressure building upstream of a valve can mean it is not passing the commanded flow.",
  },
  {
    id: "valve-dp-low",
    on: ["pressure", "low"],
    weight: 5,
    title:
      "Check for a valve stuck open, seat leakage or a leak in the valve body or packing",
    why: "Pressure that will not build can reflect leakage past the seat or externally.",
  },
  {
    id: "valve-temp",
    on: ["temperature", "high"],
    weight: 5,
    title:
      "Check for seat or packing leakage and a hot process leak near the valve",
    why: "Leakage past the seat passes hot fluid downstream, and failing packing can show external leakage and heating of the stem area.",
  },
];

const GENERATOR: Cand[] = [
  {
    id: "gen-cooling",
    on: ["temperature", "high"],
    weight: 6,
    title:
      "Check the cooling system: coolant level, radiator or heat exchanger, fan drive and air filters",
    why: "Loss of coolant flow or airflow is a common cause of rising temperature in a running generator set.",
  },
  {
    id: "gen-load",
    on: ["temperature", "high"],
    weight: 4,
    title: "Check load against rating and phase balance",
    why: "Sustained load near or above rating raises winding and engine temperature.",
    boosts: [
      B(
        (x) => is(x.by.current, "high"),
        4,
        (x) => `${observe(x.by.current!)}.`,
      ),
    ],
  },
  {
    id: "gen-intake",
    on: ["temperature", "high"],
    weight: 3,
    title:
      "Check combustion air intake and exhaust for restriction (engine-driven sets)",
    why: "A restricted air filter or exhaust raises engine and exhaust temperatures.",
    gate: (x) =>
      x.hint.diesel ||
      /engine|diesel/.test(`${x.c.name} ${x.c.model ?? ""}`.toLowerCase()),
  },
  {
    id: "gen-vib-mounts",
    on: ["vibration", "high"],
    weight: 5,
    title: "Inspect engine and alternator mounts, isolators and the coupling",
    why: "Degraded isolators or a worn coupling transmit vibration and misalign the alternator.",
  },
  {
    id: "gen-vib-bearings",
    on: ["vibration", "high"],
    weight: 5,
    title: "Inspect alternator bearings and check for imbalance",
    why: "Bearing wear or rotor unbalance raises vibration at running speed.",
  },
  {
    id: "gen-vib-engine",
    on: ["vibration", "high"],
    weight: 3,
    title:
      "Check for engine misfire or uneven cylinder contribution (engine-driven sets)",
    why: "Combustion irregularities show up as vibration and speed variation.",
    gate: (x) =>
      x.hint.diesel ||
      /engine/.test(`${x.c.name} ${x.c.model ?? ""}`.toLowerCase()),
  },
  {
    id: "gen-avr",
    on: ["voltage", "high"],
    weight: 6,
    title:
      "Check the automatic voltage regulator (AVR) settings, sensing and excitation",
    why: "Output voltage is held by the AVR and excitation system; sensing faults or drift change it independent of load.",
  },
  {
    id: "gen-avr-low",
    on: ["voltage", "low"],
    weight: 6,
    title:
      "Check the AVR, excitation supply and output connections; compare against load",
    why: "Low output voltage can follow AVR or excitation problems, overload, or poor connections.",
  },
  {
    id: "gen-current",
    on: ["current", "high"],
    weight: 5,
    title: "Check connected load and phase balance",
    why: "Output current follows the connected load; unexpected rise points to the load side.",
  },
];

const TURBINE: Cand[] = [
  {
    id: "turb-vib-rotor",
    on: ["vibration", "high"],
    weight: 6,
    title:
      "Check rotor balance indicators and look for blade deposits or damage",
    why: "Deposits, erosion or blade damage upset rotor balance and raise vibration at running speed.",
  },
  {
    id: "turb-vib-bearings",
    on: ["vibration", "high"],
    weight: 6,
    title:
      "Check lubricating oil supply, oil temperature and bearing condition",
    why: "Journal bearings depend on a stable oil film; low oil pressure or high oil temperature changes rotor dynamics.",
    boosts: [
      B(
        (x) => is(x.by.temperature, "high"),
        4,
        (x) => `${observe(x.by.temperature!)}.`,
      ),
    ],
  },
  {
    id: "turb-vib-align",
    on: ["vibration", "high"],
    weight: 4,
    title: "Check alignment, coupling and casing/seal rubs",
    why: "Misalignment or contact at seals or casing raises vibration, often with a thermal component.",
  },
  {
    id: "turb-temp-lube",
    on: ["temperature", "high"],
    weight: 6,
    title:
      "Check the lube oil cooler, oil level and bearing metal temperatures",
    why: "Bearing and oil temperatures rise when oil cooling is lost or the oil film is breaking down.",
  },
  {
    id: "turb-temp-path",
    on: ["temperature", "high"],
    weight: 4,
    title: "Check the steam or gas path for fouling and the operating load",
    why: "Deposits in the flow path and load above rating shift temperatures through the machine.",
  },
  {
    id: "turb-press",
    on: ["pressure", "low"],
    weight: 5,
    title:
      "Confirm which pressure this measures (inlet, extraction or lube oil) and check the supply, stop and control valves",
    why: "A supply-side restriction or a partly closed control valve lowers inlet pressure; lube oil pressure loss needs prompt attention.",
  },
  {
    id: "turb-press-high",
    on: ["pressure", "high"],
    weight: 5,
    title:
      "Check downstream restriction, exhaust or extraction valves and flow-path fouling",
    why: "Fouled blading or a restricted outlet raises stage pressures.",
  },
  {
    id: "turb-speed",
    on: ["speed", "low"],
    weight: 5,
    title:
      "Check the governor and control valves, steam/gas supply and the speed pick-up",
    why: "Speed that sags from setpoint can come from limited supply, a sticking control valve or governor, or a faulty speed signal.",
  },
  {
    id: "turb-speed-high",
    on: ["speed", "high"],
    weight: 5,
    title:
      "Check the governor and speed sensing; confirm overspeed protection is available",
    why: "Speed above setpoint implicates governor control or speed measurement; protection should be confirmed in service.",
  },
];

const COMPRESSOR: Cand[] = [
  {
    id: "comp-press-low",
    on: ["pressure", "low"],
    weight: 6,
    title:
      "Check for air/gas leaks, inlet filter and valve condition, and unloader or control operation",
    why: "Leaks, a restricted inlet or leaking compression valves reduce the pressure the compressor can hold.",
  },
  {
    id: "comp-press-high",
    on: ["pressure", "high"],
    weight: 5,
    title:
      "Check the unloader or pressure control, discharge restrictions and the relief valve",
    why: "Control or discharge problems let pressure rise above its band; relief valve condition matters for safety.",
  },
  {
    id: "comp-temp",
    on: ["temperature", "high"],
    weight: 6,
    title:
      "Check the intercooler or aftercooler, cooling water or air, and lubricant level and cooler",
    why: "Lost cooling, low lubricant and leaking valves that recompress hot gas all raise discharge temperature.",
  },
  {
    id: "comp-vib",
    on: ["vibration", "high"],
    weight: 6,
    title: "Inspect bearings, coupling alignment, mounting and valve condition",
    why: "Bearing wear, misalignment, loose mounting and worn valves raise vibration.",
  },
  {
    id: "comp-current",
    on: ["current", "high"],
    weight: 5,
    title: "Check discharge pressure setting, mechanical drag and cooling",
    why: "Motor current follows compression load; higher pressure, friction or poor cooling all raise it.",
  },
];

const FAN: Cand[] = [
  {
    id: "fan-vib-blades",
    on: ["vibration", "high"],
    weight: 6,
    title: "Inspect the impeller or blades for deposits, erosion or damage",
    why: "Uneven build-up or blade damage unbalances the rotor and is a common source of fan vibration.",
  },
  {
    id: "fan-vib-bearings",
    on: ["vibration", "high"],
    weight: 5,
    title: "Inspect bearings, belt or coupling alignment, and mounting",
    why: "Worn bearings, belt/sheave misalignment or loose mounts raise vibration.",
  },
  {
    id: "fan-vib-resonance",
    on: ["vibration", "high"],
    weight: 2,
    title:
      "Check for operation near a structural resonance after any speed or mounting change",
    why: "A speed change or altered support stiffness can move the running speed onto a resonance.",
    tier: "evidence",
  },
  {
    id: "fan-current-high",
    on: ["current", "high"],
    weight: 5,
    title:
      "Check damper position and duct resistance, belt tension and bearing drag",
    why: "Fan power rises with airflow, so open dampers or reduced duct resistance raise current; mechanical drag does too.",
  },
  {
    id: "fan-current-low",
    on: ["current", "low"],
    weight: 5,
    title: "Check for a blocked inlet, closed damper or slipping belt",
    why: "Reduced airflow or a slipping belt unload the motor.",
  },
  {
    id: "fan-temp",
    on: ["temperature", "high"],
    weight: 5,
    title:
      "Check motor and bearing lubrication, motor cooling air and belt tension",
    why: "Friction and poor cooling are the usual causes of rising temperature on fan drives.",
  },
];

const CONVEYOR: Cand[] = [
  {
    id: "conv-current",
    on: ["current", "high"],
    weight: 6,
    title:
      "Check belt tension, idler rotation and belt tracking; look for material build-up or jams",
    why: "Seized idlers, mistracking or material carry-back increase drag and drive current.",
  },
  {
    id: "conv-speed-low",
    on: ["speed", "low"],
    weight: 6,
    title:
      "Check belt slip at the drive pulley (lagging, tension) and the drive and gearbox",
    why: "Belt speed that falls below drive speed indicates slip; a failing drive train does the same.",
  },
  {
    id: "conv-vib",
    on: ["vibration", "high"],
    weight: 5,
    title:
      "Inspect drive bearings, gearbox condition, couplings and idler rolls",
    why: "Worn bearings, gear faults or damaged idlers raise vibration at the drive.",
  },
  {
    id: "conv-temp",
    on: ["temperature", "high"],
    weight: 5,
    title:
      "Check gearbox oil level, drive bearing lubrication and brake or coupling drag",
    why: "Friction in the drive train raises temperature; check for dragging brakes.",
  },
];

const BOILER: Cand[] = [
  {
    id: "boil-press-high",
    on: ["pressure", "high"],
    weight: 6,
    title:
      "Check pressure control, firing rate and steam off-take; confirm relief devices are functional per site procedure",
    why: "Pressure above its band may be a control or demand issue; protective devices should be verified in service.",
  },
  {
    id: "boil-press-low",
    on: ["pressure", "low"],
    weight: 5,
    title: "Check firing, feedwater supply and steam leaks",
    why: "Low pressure follows insufficient heat input, feed problems or leakage.",
  },
  {
    id: "boil-flow-low",
    on: ["flow", "low"],
    weight: 6,
    title:
      "Check the feedwater pump, strainers and control valve for restriction",
    why: "Feed flow is limited by pump performance, fouled strainers and a restricting valve.",
  },
  {
    id: "boil-temp",
    on: ["temperature", "high"],
    weight: 6,
    title:
      "Check for scale or fouling on heat-transfer surfaces and the water level control",
    why: "Scale and fouling insulate tubes and raise metal and flue temperatures; low level can do the same.",
  },
];

const TRANSFORMER: Cand[] = [
  {
    id: "tr-temp-cooling",
    on: ["temperature", "high"],
    weight: 6,
    title:
      "Check cooling fans, radiators and oil level (if oil-filled); confirm ambient conditions",
    why: "Lost cooling or high ambient temperature raise winding and oil temperature.",
  },
  {
    id: "tr-temp-load",
    on: ["temperature", "high"],
    weight: 4,
    title: "Compare loading against nameplate rating and phase balance",
    why: "Sustained load near rating raises temperature.",
    boosts: [
      B(
        (x) => is(x.by.current, "high"),
        4,
        (x) => `${observe(x.by.current!)}.`,
      ),
    ],
  },
  {
    id: "tr-temp-joints",
    on: ["temperature", "high"],
    weight: 3,
    title:
      "Perform thermography on terminations and bushings; consider dissolved-gas analysis for oil-filled units",
    why: "Hot joints and internal faults can raise temperature; DGA detects gases from internal overheating.",
    tier: "evidence",
  },
  {
    id: "tr-voltage",
    on: ["voltage", "low"],
    weight: 5,
    title: "Check tap-changer position and the upstream supply",
    why: "Secondary voltage follows tap setting and primary supply.",
  },
  {
    id: "tr-voltage-high",
    on: ["voltage", "high"],
    weight: 5,
    title: "Check tap-changer position and the upstream supply",
    why: "Secondary voltage follows tap setting and primary supply.",
  },
  {
    id: "tr-current",
    on: ["current", "high"],
    weight: 5,
    title: "Check connected load, phase balance and downstream faults",
    why: "Primary and secondary current follow the load; unexpected rise points downstream.",
  },
];

/** Parameter-level mechanisms for equipment whose family is not recognized. Deliberately general. */
const GENERIC: Cand[] = [
  {
    id: "g-vib",
    on: ["vibration", "high"],
    weight: 5,
    title: "Inspect bearings, alignment, mounting and rotating-part balance",
    why: "Rising vibration commonly comes from bearing wear, misalignment, unbalance or looseness; confirm which with a spectrum if possible.",
  },
  {
    id: "g-temp",
    on: ["temperature", "high"],
    weight: 5,
    title: "Check lubrication, cooling and loading",
    why: "Temperature rise is usually friction, lost cooling or overload; the equipment’s own cooling arrangement should be checked first.",
  },
  {
    id: "g-press-high",
    on: ["pressure", "high"],
    weight: 5,
    title: "Check for downstream restriction, closed valves or control changes",
    why: "Pressure above its band can reflect a downstream restriction or a change in operating point.",
  },
  {
    id: "g-press-low",
    on: ["pressure", "low"],
    weight: 5,
    title: "Check for leaks, upstream restriction or a source problem",
    why: "Pressure below its band can reflect leakage or a supply-side restriction.",
  },
  {
    id: "g-flow-low",
    on: ["flow", "low"],
    weight: 5,
    title: "Check strainers, valve line-up and the equipment moving the flow",
    why: "Reduced flow commonly comes from restriction, fouling or reduced driver performance.",
  },
  {
    id: "g-current-high",
    on: ["current", "high"],
    weight: 5,
    title: "Check the driven load and for mechanical drag",
    why: "Current follows load; a rise points to added load or friction.",
  },
  {
    id: "g-response",
    on: ["response", "high"],
    weight: 5,
    title: "Check the actuator, supply and moving parts for friction",
    why: "Slower response is commonly friction, a weak supply or a degrading actuator.",
  },
  {
    id: "g-voltage",
    on: ["voltage", "low"],
    weight: 4,
    title: "Check the supply and connections",
    why: "Out-of-range voltage points to supply or connection problems.",
  },
  {
    id: "g-voltage-high",
    on: ["voltage", "high"],
    weight: 4,
    title: "Check the supply and regulation",
    why: "Out-of-range voltage points to supply or regulation problems.",
  },
  {
    id: "g-speed",
    on: ["speed", "low"],
    weight: 4,
    title: "Check the drive, load and speed sensing",
    why: "Speed below setpoint comes from drive, load or measurement problems.",
  },
];

const LIB: Record<Family, Cand[]> = {
  pump: PUMP,
  motor: MOTOR,
  valve: VALVE,
  generator: GENERATOR,
  compressor: COMPRESSOR,
  turbine: TURBINE,
  fan: FAN,
  conveyor: CONVEYOR,
  boiler: BOILER,
  transformer: TRANSFORMER,
  generic: GENERIC,
};
const FAMILY_LABEL: Record<Family, string> = {
  pump: "pump",
  motor: "motor",
  valve: "valve",
  generator: "generator",
  compressor: "compressor",
  turbine: "turbine",
  fan: "fan",
  conveyor: "conveyor",
  boiler: "boiler",
  transformer: "transformer",
  generic: "equipment",
};

/* ------------------------------------------------------------ history checks */

/** Work that touches a mechanism, mapped to the parameters it could explain. */
const WORK_LINKS: {
  re: RegExp;
  label: string;
  canons: Canon[];
  verify: string;
}[] = [
  {
    re: /bearing|lubric|grease|greas|oil change/,
    label: "bearing or lubrication work",
    canons: ["vibration", "temperature", "current"],
    verify:
      "fit and seating, lubricant quantity and type, alignment after reassembly",
  },
  {
    re: /align|coupling/,
    label: "alignment or coupling work",
    canons: ["vibration", "temperature", "current"],
    verify: "final alignment readings and coupling condition",
  },
  {
    re: /seal|packing|gland/,
    label: "seal or packing work",
    canons: ["temperature", "current", "pressure", "flow"],
    verify: "seal or packing adjustment, flush arrangements, and leakage",
  },
  {
    re: /impeller|wear ring|rotor|overhaul/,
    label: "work on rotating internals",
    canons: ["vibration", "flow", "pressure", "current"],
    verify: "clearances, balance and assembly",
  },
  {
    re: /actuator|positioner|stem|calibrat|stroke|trim|solenoid/,
    label: "actuator, positioner or calibration work",
    canons: ["response", "position", "flow", "pressure"],
    verify: "calibration, linkage and travel settings",
  },
  {
    re: /restart|flush|startup|start-up|outage|shutdown|return to service/,
    label: "a restart or outage",
    canons: [
      "vibration",
      "temperature",
      "pressure",
      "flow",
      "current",
      "response",
      "position",
      "speed",
      "voltage",
    ],
    verify:
      "that valves, strainers and instruments were returned to their normal line-up",
  },
];
const ago = (d: number) =>
  d < 1 ? "today" : `${Math.round(d)} day${Math.round(d) === 1 ? "" : "s"} ago`;

function historyChecks(
  c: CheckContext,
  abnormal: CheckSignal[],
): SuggestedCheck[] {
  const out: SuggestedCheck[] = [],
    seen = new Set<string>();
  const kinds = new Set(abnormal.map((s) => s.canon));
  for (const w of [...c.work].sort((a, b) => a.ageDays - b.ageDays)) {
    if (w.ageDays > 120) continue;
    const text = `${w.title} ${w.description ?? ""}`.toLowerCase();
    const link = WORK_LINKS.find(
      (l) => l.re.test(text) && l.canons.some((k) => kinds.has(k)),
    );
    if (!link || seen.has(link.label)) continue;
    seen.add(link.label);
    const rel =
      c.deviationDays !== undefined && c.deviationDays > 0
        ? w.ageDays > c.deviationDays
          ? `The deviation began after this work (work ${ago(w.ageDays)}, deviation about ${Math.round(c.deviationDays)} day${Math.round(c.deviationDays) === 1 ? "" : "s"} ago); that is a timing correlation, not evidence of cause.`
          : "The deviation began before this work, so it is unlikely to be its cause; check whether the work addressed it."
        : "Timing relative to the deviation is not established.";
    out.push({
      id: `history-${link.label}`,
      tier: "evidence",
      score:
        (link.label === "a restart or outage" ? 3 : 5) +
        (c.deviationDays !== undefined && w.ageDays > c.deviationDays ? 2 : 0),
      title: `Review the "${w.title}" work from ${ago(w.ageDays)}: verify ${link.verify}`,
      why: `This asset had ${link.label} recently. ${rel}`,
    });
  }
  return out;
}

/* -------------------------------------------------------------------- engine */

const SEV = { none: 0, mild: 0.6, moderate: 1, severe: 1.3 };
/** How much a signal's own movement should count: severity, widened by how far it has moved from baseline. */
const prominence = (s: CheckSignal) =>
  SEV[s.severity] * (1 + Math.min(Math.abs(s.changePct ?? 0), 50) / 100);
const TIER_RANK: Record<Tier, number> = { asset: 0, evidence: 1, general: 2 };
const LIMITS: Record<Tier, number> = { asset: 4, evidence: 3, general: 2 };

export function suggestChecks(c: CheckContext): SuggestedChecks {
  const fam = familyOf(c.type, c.name),
    hint = hintsOf(c);
  const abnormal = c.signals.filter(abn);
  const by: Partial<Record<Canon, CheckSignal>> = {};
  // Where two signals share a canonical kind, keep the more severe.
  for (const s of c.signals)
    if (!by[s.canon] || SEV[s.severity] > SEV[by[s.canon]!.severity])
      by[s.canon] = s;
  const found = new Map<string, SuggestedCheck>(),
    put = (k: SuggestedCheck) => {
      const p = found.get(k.id);
      if (!p || p.score < k.score) found.set(k.id, k);
    };
  const lib = LIB[fam];

  for (const s of abnormal) {
    const x: X = { c, s, fam, by, hint };
    for (const cand of lib) {
      if (
        cand.on[0] !== s.canon ||
        cand.on[1] !== s.dir ||
        (cand.gate && !cand.gate(x))
      )
        continue;
      let score = cand.weight,
        why = typeof cand.why === "string" ? cand.why : cand.why(x);
      const notes: string[] = [];
      for (const b of cand.boosts ?? [])
        if (b.when(x)) {
          score += b.add;
          notes.push(b.note(x));
        }
      // Corroboration raises a mechanism within its own signal; prominence stops a minor signal outranking the main one.
      put({
        id: cand.id,
        title: cand.title,
        why: `${why}${notes.length ? ` ${notes.join(" ")}` : ""}`,
        tier: cand.tier ?? "asset",
        score: score * prominence(s),
        signal: s.name,
        lead: `${observe(s)}${s.emerging ? ", trending away from its normal pattern" : ""}.`,
      });
    }
  }

  for (const h of historyChecks(c, abnormal)) put(h);

  // Corroboration: one abnormal parameter with every related parameter steady can be a measurement issue.
  const related = c.signals.filter(
    (s) => s.dir === "normal" && s.canon !== "other",
  );
  if (abnormal.length === 1 && related.length >= 1) {
    const s = abnormal[0];
    put({
      id: "verify-isolated",
      tier: "evidence",
      score: 6,
      title: `Verify the ${s.name.toLowerCase()} measurement against ${REFERENCE[s.canon] ?? "an independent reference"}`,
      why: `Only ${s.name.toLowerCase()} has moved while ${list(related.slice(0, 3).map((r) => r.name.toLowerCase()))} ${related.length === 1 ? "is" : "are"} steady, so a sensor, mounting or wiring problem should be ruled out alongside a genuine process change.`,
    });
  }
  if (c.dataIssues.length)
    put({
      id: "verify-data",
      tier: "evidence",
      score: 5,
      title: `Check sensor connectivity and data acquisition for ${c.dataIssues.slice(0, 2).join(" and ").toLowerCase()}`,
      why: "Readings for this signal are missing or low-confidence, so its trend cannot be taken at face value until the measurement chain is confirmed.",
    });

  // Peer comparison: separates an asset-specific problem from a process-wide one.
  if (abnormal.length && c.peers.length) {
    const s = abnormal
      .slice()
      .sort((a, b) => SEV[b.severity] - SEV[a.severity])[0];
    put({
      id: "peer",
      tier: "evidence",
      score: 4,
      title: `Compare ${s.name.toLowerCase()} with ${c.peers.slice(0, 2).join(" and ")}`,
      why: "Similar equipment in comparable service helps show whether the change is specific to this asset or shared across the system.",
    });
  }

  // General engineering checks, last.
  const primary = abnormal
    .slice()
    .sort((a, b) => SEV[b.severity] - SEV[a.severity])[0];
  if (!found.has("verify-isolated"))
    put({
      id: "general-calibration",
      tier: "general",
      score: abnormal.length === 1 ? 1 : 2,
      title: primary
        ? `Confirm calibration status of the ${primary.name.toLowerCase()} instrument`
        : "Confirm calibration status of the instruments on this asset",
      why: "Rules out measurement error before concluding that the equipment itself has changed.",
    });
  if (
    !c.work.some(
      (w) =>
        w.ageDays <= 120 &&
        WORK_LINKS.some((l) =>
          l.re.test(`${w.title} ${w.description ?? ""}`.toLowerCase()),
        ),
    )
  )
    put({
      id: "general-history",
      tier: "general",
      score: 1.5,
      title:
        "Review the maintenance history and recent operating changes for this asset",
      why: "A recent change in operation or maintenance can explain a shift that started at a specific time.",
    });

  const picked: SuggestedCheck[] = [];
  for (const tier of ["asset", "evidence", "general"] as Tier[])
    picked.push(
      ...[...found.values()]
        .filter((k) => k.tier === tier)
        .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
        .slice(0, LIMITS[tier]),
    );
  picked.sort((a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier]);
  const led = new Set<string>();
  const checks = picked.map(({ signal, lead, ...k }) => {
    if (!signal || !lead || led.has(signal)) return k;
    led.add(signal);
    return { ...k, why: `${lead} ${k.why}` };
  });

  const specific = picked.some((k) => k.tier === "asset");
  const caveat = !abnormal.length
    ? "No signal is currently outside its pattern, so checks are limited to confirming the data and the reason this investigation was opened."
    : fam === "generic"
      ? "The equipment type is not one Sentry has component guidance for, so these checks are general. Component-level configuration is not recorded."
      : !specific
        ? `Sentry has no ${FAMILY_LABEL[fam]} mechanism guidance for this parameter and direction, so only evidence and general checks are shown.`
        : 'Component-level configuration is not recorded, so checks marked "where fitted" or similar depend on the actual design.';
  return { checks, caveat };
}

/* ------------------------------------------------------------------ adapters */

const sev = (s: SignalInsight): CheckSignal["severity"] =>
  s.state === "Anomalous" || s.state === "Very low"
    ? "severe"
    : s.outside
      ? "moderate"
      : s.deviating
        ? "mild"
        : "none";

/** Context for an organization asset, from the same signal insights the rest of the page uses. */
export function contextFromInsight(
  i: AssetInsight,
  maintenance: MaintenanceRecord[],
  peers: AssetInsight[] = [],
  now = Date.now(),
): CheckContext {
  const flagged = new Set(i.analysis?.supportingSignals ?? []);
  const signals: CheckSignal[] = i.signals
    .filter((s) => s.count > 0)
    .map((s) => {
      const dev = s.deviating,
        emerging =
          !dev &&
          flagged.has(s.name) &&
          s.trend !== "stable" &&
          s.trend !== "unknown";
      const dir: CheckSignal["dir"] = dev
        ? s.outside
          ? s.outside === "above"
            ? "high"
            : "low"
          : (s.shift ?? 0) > 0
            ? "high"
            : "low"
        : emerging
          ? s.trend === "increasing"
            ? "high"
            : "low"
          : "normal";
      return {
        name: s.name,
        canon: canonOf(s.name),
        dir,
        severity: dev ? sev(s) : emerging ? "mild" : "none",
        unit: s.unit,
        latest: s.latest,
        lo: s.lo,
        hi: s.hi,
        changePct: s.changePct,
        outside: !!s.outside,
        emerging,
      };
    });
  const dataIssues = i.quality.gaps
    .filter((g) => g.missing >= Math.max(2, Math.ceil(g.of / 2)))
    .map((g) => g.name);
  return {
    type: i.asset.type,
    name: i.asset.name,
    model: i.asset.model,
    manufacturer: i.asset.manufacturer,
    signals,
    deviationDays: i.startedAt ? i.durationDays : undefined,
    work: maintenance
      .filter((m) => m.assetId === i.asset.id && m.status === "Completed")
      .map((m) => ({
        title: m.title,
        description: m.description,
        ageDays: Math.max(0, (now - m.at) / 864e5),
      })),
    peers: peers.filter((p) => p.health === "normal").map((p) => p.asset.id),
    dataIssues,
  };
}

/** Context for a demo-workspace asset, which records qualitative state and percent change per signal. */
export function contextFromDemoAsset(
  a: Asset,
  work: { title: string; description?: string; t: number }[],
  now: number,
  peers: Asset[] = [],
): CheckContext {
  const signals: CheckSignal[] = a.signals
    .filter((s) => s.state !== "Low confidence")
    .map((s) => {
      const abnormal =
        s.state !== "Normal" &&
        (s.change !== undefined || s.trend !== "stable");
      const dir: CheckSignal["dir"] = !abnormal
        ? "normal"
        : s.trend === "decreasing"
          ? "low"
          : "high";
      const severity: CheckSignal["severity"] = !abnormal
        ? "none"
        : s.state === "Anomalous"
          ? "severe"
          : s.state === "Elevated"
            ? "moderate"
            : "mild";
      return {
        name: s.name,
        canon: canonOf(s.name),
        dir,
        severity,
        changePct:
          s.change !== undefined
            ? dir === "low"
              ? -Math.abs(s.change)
              : s.change
            : undefined,
        outside: abnormal && s.state !== "Slightly elevated",
      };
    });
  return {
    type: a.type,
    name: a.name,
    signals,
    deviationDays: a.startedDaysAgo,
    work: work.map((w) => ({
      title: w.title,
      description: w.description,
      ageDays: Math.max(0, (now - w.t) / 864e5),
    })),
    peers: peers
      .filter(
        (p) => p.id !== a.id && p.status === "normal" && p.type === a.type,
      )
      .sort(
        (x, y) => Number(y.system === a.system) - Number(x.system === a.system),
      )
      .map((p) => p.id),
    dataIssues: a.signals
      .filter((s) => s.state === "Low confidence")
      .map((s) => s.name),
  };
}
