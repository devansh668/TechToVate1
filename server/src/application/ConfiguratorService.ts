import crypto from 'node:crypto';
import {
  CompatibilityRuleEngine,
  type ConfigOption,
} from '../domain/configurator/CompatibilityRuleEngine.js';
import { ConfiguratorSession } from '../domain/entities/ConfiguratorSession.js';
import { NotFoundError, ValidationError } from '../domain/errors.js';
import { type IOptionRepository, type RequestContext } from '../domain/repositories.js';
import {
  type CompatibilityResult,
  type ConfiguratorCategory,
  type ConfiguratorSelection,
  type EnquiryReceipt,
} from '../domain/types.js';
import { type EnquiryService } from './EnquiryAndOutboxService.js';

export class ConfiguratorService {
  private readonly ruleEngine: CompatibilityRuleEngine;

  constructor(
    private readonly optionRepo: IOptionRepository,
    private readonly enquiryService: EnquiryService
  ) {
    this.ruleEngine = new CompatibilityRuleEngine();
  }

  async getCatalog() {
    const options = await this.optionRepo.listOptions(undefined, true);
    const rules = await this.optionRepo.listRules();
    const grouped: Record<ConfiguratorCategory, ConfigOption[]> = {
      platform: [],
      frame: [],
      propulsion: [],
      payload: [],
      electronics: [],
    };
    for (const opt of options) {
      grouped[opt.category].push(opt);
    }
    return {
      ruleEngineVersion: CompatibilityRuleEngine.ENGINE_VERSION,
      categories: grouped,
      rulesCount: rules.length,
    };
  }

  private async resolveSelection(selection: ConfiguratorSelection) {
    const [platform, frame, propulsion, payloads, electronics, storedRules] = await Promise.all([
      selection.platformId ? this.optionRepo.findOptionById(selection.platformId) : Promise.resolve(null),
      selection.frameId ? this.optionRepo.findOptionById(selection.frameId) : Promise.resolve(null),
      selection.propulsionId ? this.optionRepo.findOptionById(selection.propulsionId) : Promise.resolve(null),
      Promise.all((selection.payloadIds ?? []).map((id) => this.optionRepo.findOptionById(id))),
      Promise.all((selection.electronicsIds ?? []).map((id) => this.optionRepo.findOptionById(id))),
      this.optionRepo.listRules(),
    ]);

    if (selection.platformId && !platform) throw new NotFoundError('Selected platform option not found');
    if (selection.frameId && !frame) throw new NotFoundError('Selected frame option not found');
    if (selection.propulsionId && !propulsion) throw new NotFoundError('Selected propulsion option not found');

    const resolvedPayloads = payloads.filter((p): p is ConfigOption => Boolean(p && p.active));
    const resolvedElectronics = electronics.filter((e): e is ConfigOption => Boolean(e && e.active));

    return {
      platform: platform && platform.active ? platform : null,
      frame: frame && frame.active ? frame : null,
      propulsion: propulsion && propulsion.active ? propulsion : null,
      payloads: resolvedPayloads,
      electronics: resolvedElectronics,
      storedRules,
    };
  }

  async evaluate(selection: ConfiguratorSelection, sessionKey?: string): Promise<{
    result: CompatibilityResult;
    sessionId: string;
  }> {
    const resolved = await this.resolveSelection(selection);
    const result = this.ruleEngine.evaluate({
      selection,
      ...resolved,
    });

    const now = new Date();
    const rawKey = sessionKey || crypto.randomUUID();
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');

    const session = new ConfiguratorSession({
      id: crypto.randomUUID(),
      sessionKeyHash: keyHash,
      selections: selection,
      result,
      enquiryId: null,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
    });
    await this.optionRepo.saveSession(session);

    return {
      result,
      sessionId: session.id,
    };
  }

  /**
   * Re-evaluates server-side at submission; never trusts browser-computed compatibility (Page 23).
   */
  async createEnquiry(
    selection: ConfiguratorSelection,
    contact: {
      name: string;
      email: string;
      organization?: string | null;
      notes?: string;
      consentAccepted: boolean;
      honeypot?: string;
    },
    ctx: RequestContext
  ): Promise<{ receipt: EnquiryReceipt; evaluation: CompatibilityResult }> {
    if (!contact.consentAccepted) {
      throw new ValidationError('Engineering review consent acknowledgement is required');
    }

    const resolved = await this.resolveSelection(selection);
    const evaluation = this.ruleEngine.evaluate({
      selection,
      ...resolved,
    });

    const snapshots = {
      platform: resolved.platform ? { id: resolved.platform.id, code: resolved.platform.code, label: resolved.platform.label, specs: resolved.platform.specs } : null,
      frame: resolved.frame ? { id: resolved.frame.id, code: resolved.frame.code, label: resolved.frame.label, specs: resolved.frame.specs } : null,
      propulsion: resolved.propulsion ? { id: resolved.propulsion.id, code: resolved.propulsion.code, label: resolved.propulsion.label, specs: resolved.propulsion.specs } : null,
      payloads: resolved.payloads.map((p) => ({ id: p.id, code: p.code, label: p.label, specs: p.specs })),
      electronics: resolved.electronics.map((e) => ({ id: e.id, code: e.code, label: e.label, specs: e.specs })),
    };

    const summaryLines = [
      `Drone Configurator Submission (Status: ${evaluation.overallStatus})`,
      `Platform: ${resolved.platform?.label ?? 'Unselected'}`,
      `Frame: ${resolved.frame?.label ?? 'Unselected'}`,
      `Propulsion: ${resolved.propulsion?.label ?? 'Unselected'}`,
      `Payloads: ${resolved.payloads.map((p) => p.label).join(', ') || 'None'}`,
      `Electronics: ${resolved.electronics.map((e) => e.label).join(', ') || 'None'}`,
      `Estimated AUW: ${evaluation.metrics.totalMassGrams}g | Endurance: ${evaluation.metrics.estimatedEnduranceMinutes} min`,
      contact.notes ? `Notes: ${contact.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const receipt = await this.enquiryService.create(
      {
        name: contact.name,
        email: contact.email,
        organization: contact.organization ?? null,
        subject: `Drone Configurator Build (${evaluation.overallStatus}) — ${resolved.platform?.code ?? 'CUSTOM'}`,
        message: summaryLines,
        sourcePath: '/drones#configurator',
        honeypot: contact.honeypot,
        metadata: {
          configVersion: '1.0',
          ruleEngineVersion: evaluation.ruleEngineVersion,
          selectedOptionIds: selection,
          optionSnapshots: snapshots,
          overallStatus: evaluation.overallStatus,
          warnings: evaluation.warnings,
          blockedReasons: evaluation.blockedReasons,
          assumptions: evaluation.assumptions,
          advisoryNotice: evaluation.advisoryNotice,
        },
      },
      ctx
    );

    return { receipt, evaluation };
  }
}
