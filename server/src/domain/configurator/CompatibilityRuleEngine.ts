import { type ValidationResult } from '../errors.js';
import {
  type CompatibilityResult,
  type ConfiguratorCategory,
  type ConfiguratorSelection,
  type DateTime,
  type RuleResult,
  type RuleSeverity,
  type UUID,
} from '../types.js';

export interface ConfigOption {
  id: UUID;
  category: ConfiguratorCategory;
  code: string;
  label: string;
  specs: Record<string, unknown>;
  active: boolean;
  createdAt: DateTime;
}

export type CompatibilityRuleType =
  | 'requires_platform_type'
  | 'incompatible_pair'
  | 'min_spec_threshold'
  | 'max_spec_threshold'
  | 'advisory_note';

export interface CompatibilityRuleRecord {
  id: UUID;
  sourceOptionId: UUID;
  targetOptionId: UUID | null;
  ruleType: CompatibilityRuleType;
  expression: Record<string, unknown>;
  severity: RuleSeverity;
  message: string;
}

export interface EvaluationContext {
  selection: ConfiguratorSelection;
  platform: ConfigOption | null;
  frame: ConfigOption | null;
  propulsion: ConfigOption | null;
  payloads: ConfigOption[];
  electronics: ConfigOption[];
  storedRules: CompatibilityRuleRecord[];
}

export interface ICompatibilityRule {
  readonly id: string;
  readonly name: string;
  evaluate(ctx: EvaluationContext): RuleResult[];
}

function num(specs: Record<string, unknown> | undefined, key: string, fallback = 0): number {
  const val = specs?.[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function str(specs: Record<string, unknown> | undefined, key: string, fallback = ''): string {
  const val = specs?.[key];
  return typeof val === 'string' ? val : fallback;
}

function strArray(specs: Record<string, unknown> | undefined, key: string): string[] {
  const val = specs?.[key];
  return Array.isArray(val) ? val.filter((v): v is string => typeof v === 'string') : [];
}

/**
 * Strategy 1: Mass Budget Rule (Page 23)
 */
export class MassBudgetRule implements ICompatibilityRule {
  readonly id = 'RULE_MASS_BUDGET';
  readonly name = 'Mass Budget & Payload Margin';

  evaluate(ctx: EvaluationContext): RuleResult[] {
    if (!ctx.platform || !ctx.frame) {
      return [
        {
          ruleId: this.id,
          ruleName: this.name,
          severity: 'WARN',
          message: 'Select both a platform class and airframe to validate mass budget.',
        },
      ];
    }

    const platformMaxPayload = num(ctx.platform.specs, 'maxPayloadGrams', 0);
    const frameLimit = num(ctx.frame.specs, 'maxPayloadGrams', 0);
    const effectiveLimit = frameLimit > 0 && platformMaxPayload > 0
      ? Math.min(frameLimit, platformMaxPayload)
      : Math.max(frameLimit, platformMaxPayload);

    const payloadMass = ctx.payloads.reduce((sum, p) => sum + num(p.specs, 'massGrams', 0), 0);
    const result = evaluateMassBudget(payloadMass, effectiveLimit);
    return [result];
  }
}

export function evaluateMassBudget(payloadMassGrams: number, frameLimitGrams: number): RuleResult {
  if (frameLimitGrams <= 0) {
    return {
      ruleId: 'RULE_MASS_BUDGET',
      ruleName: 'Mass Budget & Payload Margin',
      severity: 'WARN',
      message: 'Frame payload mass limit metadata is missing; engineering review required.',
      details: { payloadMassGrams, frameLimitGrams },
    };
  }
  if (payloadMassGrams > frameLimitGrams) {
    return {
      ruleId: 'RULE_MASS_BUDGET',
      ruleName: 'Mass Budget & Payload Margin',
      severity: 'BLOCK',
      message: `Selected payload mass (${payloadMassGrams}g) exceeds structural limit (${frameLimitGrams}g).`,
      details: { payloadMassGrams, frameLimitGrams },
    };
  }
  if (payloadMassGrams > frameLimitGrams * 0.85) {
    return {
      ruleId: 'RULE_MASS_BUDGET',
      ruleName: 'Mass Budget & Payload Margin',
      severity: 'WARN',
      message: `Payload mass (${payloadMassGrams}g) uses >85% of limit (${frameLimitGrams}g); high-altitude margin reduced.`,
      details: { payloadMassGrams, frameLimitGrams },
    };
  }
  return {
    ruleId: 'RULE_MASS_BUDGET',
    ruleName: 'Mass Budget & Payload Margin',
    severity: 'PASS',
    message: `Payload mass (${payloadMassGrams}g) is within limit (${frameLimitGrams}g).`,
    details: { payloadMassGrams, frameLimitGrams },
  };
}

/**
 * Strategy 2: Power Envelope Rule (Page 23)
 */
export class PowerEnvelopeRule implements ICompatibilityRule {
  readonly id = 'RULE_POWER_ENVELOPE';
  readonly name = 'Electrical Power & ESC Envelope';

  evaluate(ctx: EvaluationContext): RuleResult[] {
    if (!ctx.propulsion) {
      return [
        {
          ruleId: this.id,
          ruleName: this.name,
          severity: 'WARN',
          message: 'Select a propulsion package to validate voltage, current, and ESC rating.',
        },
      ];
    }

    const battery = ctx.electronics.find((e) => str(e.specs, 'subtype') === 'battery');
    const voltage = battery
      ? num(battery.specs, 'nominalVoltageV', 0)
      : num(ctx.propulsion.specs, 'nominalVoltageV', 0);

    const motorPeakCurrent = num(ctx.propulsion.specs, 'peakCurrentA', 0);
    const payloadWatts = ctx.payloads.reduce((sum, p) => sum + num(p.specs, 'powerDrawW', 0), 0);
    const avionicsWatts = ctx.electronics.reduce((sum, e) => sum + num(e.specs, 'powerDrawW', 0), 0);
    const auxCurrent = voltage > 0 ? (payloadWatts + avionicsWatts) / voltage : 0;
    const totalCurrent = Number((motorPeakCurrent + auxCurrent).toFixed(1));
    const escRating = num(ctx.propulsion.specs, 'escRatingA', 0);

    return [evaluatePowerEnvelope(voltage, totalCurrent, escRating, ctx.propulsion.specs, battery?.specs)];
  }
}

export function evaluatePowerEnvelope(
  voltage: number,
  current: number,
  escRating: number,
  propSpecs?: Record<string, unknown>,
  batterySpecs?: Record<string, unknown>
): RuleResult {
  if (voltage <= 0 || escRating <= 0) {
    return {
      ruleId: 'RULE_POWER_ENVELOPE',
      ruleName: 'Electrical Power & ESC Envelope',
      severity: 'WARN',
      message: 'Voltage or ESC rating specification is incomplete; engineering review required.',
      details: { voltage, current, escRating },
    };
  }

  if (batterySpecs && propSpecs) {
    const minV = num(propSpecs, 'minVoltageV', 0);
    const maxV = num(propSpecs, 'maxVoltageV', 999);
    if (voltage < minV || voltage > maxV) {
      return {
        ruleId: 'RULE_POWER_ENVELOPE',
        ruleName: 'Electrical Power & ESC Envelope',
        severity: 'BLOCK',
        message: `Battery nominal voltage (${voltage}V) is outside propulsion voltage envelope (${minV}V–${maxV}V).`,
        details: { voltage, minV, maxV, current, escRating },
      };
    }
  }

  if (current > escRating) {
    return {
      ruleId: 'RULE_POWER_ENVELOPE',
      ruleName: 'Electrical Power & ESC Envelope',
      severity: 'BLOCK',
      message: `Estimated peak draw (${current}A) exceeds ESC continuous/burst rating (${escRating}A).`,
      details: { voltage, current, escRating },
    };
  }

  if (current > escRating * 0.85) {
    return {
      ruleId: 'RULE_POWER_ENVELOPE',
      ruleName: 'Electrical Power & ESC Envelope',
      severity: 'WARN',
      message: `Peak current (${current}A) approaches ESC rating (${escRating}A); thermal derating review recommended.`,
      details: { voltage, current, escRating },
    };
  }

  return {
    ruleId: 'RULE_POWER_ENVELOPE',
    ruleName: 'Electrical Power & ESC Envelope',
    severity: 'PASS',
    message: `Electrical envelope verified (${voltage}V, ${current}A peak vs ${escRating}A ESC).`,
    details: { voltage, current, escRating },
  };
}

/**
 * Strategy 3: Mount & Interface Compatibility Rule (Page 23)
 */
export class MountCompatibilityRule implements ICompatibilityRule {
  readonly id = 'RULE_MOUNT_COMPATIBILITY';
  readonly name = 'Mechanical Mount & Data Bus Interface';

  evaluate(ctx: EvaluationContext): RuleResult[] {
    if (!ctx.frame || ctx.payloads.length === 0) {
      return [
        {
          ruleId: 'RULE_MOUNT_COMPATIBILITY',
          ruleName: this.name,
          severity: ctx.frame ? 'PASS' : 'WARN',
          message: ctx.frame
            ? 'No payloads attached yet; frame mount pattern ready.'
            : 'Select an airframe to validate mechanical mount patterns.',
        },
      ];
    }

    const frameMounts = strArray(ctx.frame.specs, 'supportedMounts');
    const primaryFrameMount = str(ctx.frame.specs, 'mountPattern', frameMounts[0] ?? '');
    const results: RuleResult[] = [];

    for (const payload of ctx.payloads) {
      const payloadMount = str(payload.specs, 'mountInterface', '');
      const res = evaluateMountCompatibility(
        frameMounts.length > 0 ? frameMounts : primaryFrameMount,
        payloadMount,
        payload.label
      );
      results.push(res);
    }
    return results;
  }
}

export function evaluateMountCompatibility(
  frameMount: string | string[],
  payloadMount: string,
  payloadLabel = 'Payload'
): RuleResult {
  const allowed = Array.isArray(frameMount) ? frameMount : [frameMount].filter(Boolean);
  if (allowed.length === 0 || !payloadMount) {
    return {
      ruleId: 'RULE_MOUNT_COMPATIBILITY',
      ruleName: 'Mechanical Mount & Data Bus Interface',
      severity: 'WARN',
      message: `${payloadLabel}: mount interface specification missing; adapter verification needed.`,
    };
  }
  if (!allowed.includes(payloadMount)) {
    return {
      ruleId: 'RULE_MOUNT_COMPATIBILITY',
      ruleName: 'Mechanical Mount & Data Bus Interface',
      severity: 'BLOCK',
      message: `${payloadLabel} requires '${payloadMount}', incompatible with frame mounts [${allowed.join(', ')}].`,
    };
  }
  return {
    ruleId: 'RULE_MOUNT_COMPATIBILITY',
    ruleName: 'Mechanical Mount & Data Bus Interface',
    severity: 'PASS',
    message: `${payloadLabel} mount interface ('${payloadMount}') matches airframe bay.`,
  };
}

/**
 * Strategy 4: Propulsion Envelope & Platform Archetype Rule (Page 23)
 */
export class PropulsionEnvelopeRule implements ICompatibilityRule {
  readonly id = 'RULE_PROPULSION_ENVELOPE';
  readonly name = 'Platform & Propulsion Thrust Envelope';

  evaluate(ctx: EvaluationContext): RuleResult[] {
    if (!ctx.platform || !ctx.frame || !ctx.propulsion) {
      return [
        {
          ruleId: this.id,
          ruleName: this.name,
          severity: 'WARN',
          message: 'Complete platform, frame, and propulsion selection to verify thrust-to-weight ratio.',
        },
      ];
    }

    const platformKind = str(ctx.platform.specs, 'archetype');
    const frameKinds = strArray(ctx.frame.specs, 'compatibleArchetypes');
    if (frameKinds.length > 0 && platformKind && !frameKinds.includes(platformKind)) {
      return [
        {
          ruleId: this.id,
          ruleName: this.name,
          severity: 'BLOCK',
          message: `Frame '${ctx.frame.label}' is not structurally rated for platform archetype '${platformKind}'.`,
        },
      ];
    }

    const battery = ctx.electronics.find((e) => str(e.specs, 'subtype') === 'battery');
    const result = evaluatePropulsionEnvelope(
      ctx.propulsion.specs,
      ctx.frame.specs,
      battery?.specs
    );
    return [result];
  }
}

export function evaluatePropulsionEnvelope(
  motorSpecs: Record<string, unknown>,
  frameOrPropellerSpecs: Record<string, unknown>,
  batterySpecs?: Record<string, unknown>
): RuleResult {
  const maxPropInch = num(frameOrPropellerSpecs, 'maxPropInch', 0);
  const propRangeMin = num(motorSpecs, 'minPropInch', 0);
  const propRangeMax = num(motorSpecs, 'maxPropInch', 0);
  const motorArchetypes = strArray(motorSpecs, 'compatibleArchetypes');
  const frameArchetypes = strArray(frameOrPropellerSpecs, 'compatibleArchetypes');

  if (
    motorArchetypes.length > 0 &&
    frameArchetypes.length > 0 &&
    !motorArchetypes.some((a) => frameArchetypes.includes(a))
  ) {
    return {
      ruleId: 'RULE_PROPULSION_ENVELOPE',
      ruleName: 'Platform & Propulsion Thrust Envelope',
      severity: 'BLOCK',
      message: `Propulsion architecture [${motorArchetypes.join(', ')}] does not match frame [${frameArchetypes.join(', ')}].`,
    };
  }

  if (maxPropInch > 0 && propRangeMin > 0 && propRangeMin > maxPropInch) {
    return {
      ruleId: 'RULE_PROPULSION_ENVELOPE',
      ruleName: 'Platform & Propulsion Thrust Envelope',
      severity: 'BLOCK',
      message: `Minimum propeller diameter (${propRangeMin}") exceeds airframe clearance (${maxPropInch}").`,
    };
  }

  const kv = num(motorSpecs, 'motorKv', 0);
  const cells = batterySpecs ? num(batterySpecs, 'cells', 0) : 0;
  if (kv > 900 && cells >= 8) {
    return {
      ruleId: 'RULE_PROPULSION_ENVELOPE',
      ruleName: 'Platform & Propulsion Thrust Envelope',
      severity: 'WARN',
      message: `High KV (${kv}) paired with ${cells}S battery requires prop-tip Mach and thermal bench test.`,
    };
  }

  if (!batterySpecs) {
    return {
      ruleId: 'RULE_PROPULSION_ENVELOPE',
      ruleName: 'Platform & Propulsion Thrust Envelope',
      severity: 'WARN',
      message: `Propulsion clearance OK (prop ${propRangeMin}–${propRangeMax}"); select a battery pack to finalize endurance.`,
    };
  }

  return {
    ruleId: 'RULE_PROPULSION_ENVELOPE',
    ruleName: 'Platform & Propulsion Thrust Envelope',
    severity: 'PASS',
    message: `Propulsion envelope satisfied (prop ${propRangeMin}–${propRangeMax}" within ${maxPropInch || propRangeMax}" frame limit).`,
  };
}

/**
 * Strategy 5: Deterministic Stored Rules Evaluator (Page 11: No arbitrary executable expressions)
 */
export class StoredRulesEvaluator implements ICompatibilityRule {
  readonly id = 'RULE_STORED_MATRIX';
  readonly name = 'Engineering Compatibility Matrix';

  evaluate(ctx: EvaluationContext): RuleResult[] {
    const selectedIds = new Set<UUID>();
    if (ctx.platform) selectedIds.add(ctx.platform.id);
    if (ctx.frame) selectedIds.add(ctx.frame.id);
    if (ctx.propulsion) selectedIds.add(ctx.propulsion.id);
    for (const p of ctx.payloads) selectedIds.add(p.id);
    for (const e of ctx.electronics) selectedIds.add(e.id);

    const results: RuleResult[] = [];
    for (const rule of ctx.storedRules) {
      if (!selectedIds.has(rule.sourceOptionId)) continue;
      if (rule.targetOptionId && !selectedIds.has(rule.targetOptionId)) continue;

      if (rule.ruleType === 'incompatible_pair' && rule.targetOptionId && selectedIds.has(rule.targetOptionId)) {
        results.push({
          ruleId: `DB_RULE_${rule.id}`,
          ruleName: 'Component Compatibility Matrix',
          severity: rule.severity,
          message: rule.message,
        });
      } else if (rule.ruleType === 'advisory_note') {
        results.push({
          ruleId: `DB_RULE_${rule.id}`,
          ruleName: 'Engineering Advisory Note',
          severity: rule.severity,
          message: rule.message,
        });
      }
    }
    return results;
  }
}

export class CompatibilityRuleEngine {
  public static readonly ENGINE_VERSION = '1.2.0';
  private readonly rules: ICompatibilityRule[];

  constructor(customRules?: ICompatibilityRule[]) {
    this.rules = customRules ?? [
      new PropulsionEnvelopeRule(),
      new MassBudgetRule(),
      new PowerEnvelopeRule(),
      new MountCompatibilityRule(),
      new StoredRulesEvaluator(),
    ];
  }

  validateCategorySelection(config: ConfiguratorSelection): ValidationResult {
    const errors: string[] = [];
    if (!config.platformId) errors.push('Platform selection is required');
    if (!config.frameId) errors.push('Frame selection is required');
    if (!config.propulsionId) errors.push('Propulsion selection is required');
    return { valid: errors.length === 0, errors };
  }

  evaluate(ctx: EvaluationContext): CompatibilityResult {
    const allResults: RuleResult[] = [];
    const categoryCheck = this.validateCategorySelection(ctx.selection);
    if (!categoryCheck.valid) {
      allResults.push({
        ruleId: 'RULE_COMPLETENESS',
        ruleName: 'Required Subsystem Completeness',
        severity: 'WARN',
        message: categoryCheck.errors.join('; '),
      });
    }

    // Validate electronics completeness (e.g. flight controller)
    const hasFc = ctx.electronics.some((e) => str(e.specs, 'subtype') === 'flight_controller');
    if (!hasFc) {
      allResults.push({
        ruleId: 'RULE_FLIGHT_CONTROLLER',
        ruleName: 'Avionics Flight Controller',
        severity: 'WARN',
        message: 'No flight controller selected; select an autopilot class for complete BOM.',
      });
    }

    for (const rule of this.rules) {
      allResults.push(...rule.evaluate(ctx));
    }

    const blockedReasons = allResults.filter((r) => r.severity === 'BLOCK').map((r) => r.message);
    const warnings = allResults.filter((r) => r.severity === 'WARN').map((r) => r.message);

    let overallStatus: RuleSeverity = 'PASS';
    if (blockedReasons.length > 0) overallStatus = 'BLOCK';
    else if (warnings.length > 0) overallStatus = 'WARN';

    // Compute aggregate mass & endurance estimates
    const frameMass = num(ctx.frame?.specs, 'emptyMassGrams', 0);
    const propMass = num(ctx.propulsion?.specs, 'massGrams', 0);
    const payloadMassGrams = ctx.payloads.reduce((s, p) => s + num(p.specs, 'massGrams', 0), 0);
    const elecMass = ctx.electronics.reduce((s, e) => s + num(e.specs, 'massGrams', 0), 0);
    const totalMassGrams = frameMass + propMass + payloadMassGrams + elecMass;

    const maxTakeoffGrams = num(ctx.frame?.specs, 'maxTakeoffGrams', 0) || num(ctx.platform?.specs, 'maxTakeoffGrams', 0);
    const payloadLimitGrams = Math.min(
      num(ctx.frame?.specs, 'maxPayloadGrams', Infinity),
      num(ctx.platform?.specs, 'maxPayloadGrams', Infinity)
    );
    const normalizedPayloadLimit = Number.isFinite(payloadLimitGrams) ? payloadLimitGrams : 0;

    if (maxTakeoffGrams > 0 && totalMassGrams > maxTakeoffGrams) {
      const msg = `Total all-up weight (${totalMassGrams}g) exceeds MTOW (${maxTakeoffGrams}g).`;
      allResults.push({
        ruleId: 'RULE_MTOW',
        ruleName: 'Maximum Takeoff Weight (MTOW)',
        severity: 'BLOCK',
        message: msg,
      });
      blockedReasons.push(msg);
      overallStatus = 'BLOCK';
    }

    const battery = ctx.electronics.find((e) => str(e.specs, 'subtype') === 'battery');
    const batteryCapacityWh = battery ? num(battery.specs, 'capacityWh', 0) : 0;
    const hoverPowerW = num(ctx.propulsion?.specs, 'nominalHoverWatts', 180) +
      ctx.payloads.reduce((s, p) => s + num(p.specs, 'powerDrawW', 0), 0) +
      ctx.electronics.reduce((s, e) => s + num(e.specs, 'powerDrawW', 0), 0);

    const estimatedEnduranceMinutes =
      batteryCapacityWh > 0 && hoverPowerW > 0
        ? Math.max(1, Math.round((batteryCapacityWh * 0.8 / hoverPowerW) * 60))
        : 0;

    return {
      overallStatus,
      ruleEngineVersion: CompatibilityRuleEngine.ENGINE_VERSION,
      evaluatedAt: new Date().toISOString(),
      rules: allResults,
      warnings,
      blockedReasons,
      assumptions: [
        'Sea-level ISA standard atmospheric density (1.225 kg/m³) assumed for hover endurance estimate.',
        '80% usable battery depth-of-discharge reserve applied.',
        'Conceptual evaluation does not substitute for structural FEA or EMI/EMC bench qualification.',
      ],
      advisoryNotice:
        'Advisory conceptual evaluation only — never treat a conceptual combination as flight-safe or certified without documented engineering validation.',
      metrics: {
        totalMassGrams,
        maxTakeoffGrams,
        payloadMassGrams,
        payloadLimitGrams: normalizedPayloadLimit,
        totalPowerWatts: Math.round(hoverPowerW),
        batteryCapacityWh,
        estimatedEnduranceMinutes,
      },
    };
  }
}
