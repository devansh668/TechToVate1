import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Cpu, Send, ShieldAlert, Sliders } from 'lucide-react';
import { api } from '../lib/api';
import {
  type CompatibilityResult,
  type ConfigOption,
  type ConfiguratorCategory,
  type ConfiguratorSelection,
} from '../types/api';
import { SeverityBadge } from './StatusBadges';

const CATEGORY_META: Array<{ key: ConfiguratorCategory; title: string; multi: boolean; subtitle: string }> = [
  { key: 'platform', title: '1. Platform Class', multi: false, subtitle: 'Mission archetype & gross envelope' },
  { key: 'frame', title: '2. Airframe Chassis', multi: false, subtitle: 'Mount pattern, prop clearance & structural limit' },
  { key: 'propulsion', title: '3. Propulsion & ESC', multi: false, subtitle: 'Motor KV, prop range & current envelope' },
  { key: 'payload', title: '4. Mission Payloads', multi: true, subtitle: 'Sensors, gimbals & mechanical drops' },
  { key: 'electronics', title: '5. Avionics & Battery', multi: true, subtitle: 'Autopilot, battery pack & RTK telemetry' },
];

export const DroneConfigurator: React.FC = () => {
  const [catalog, setCatalog] = useState<Record<ConfiguratorCategory, ConfigOption[]> | null>(null);
  const [selection, setSelection] = useState<ConfiguratorSelection>({
    platformId: null,
    frameId: null,
    propulsionId: null,
    payloadIds: [],
    electronicsIds: [],
  });
  const [evaluation, setEvaluation] = useState<CompatibilityResult | null>(null);
  const [evaluating, setEvaluating] = useState(false);

  // Enquiry conversion state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [organization, setOrganization] = useState('');
  const [notes, setNotes] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitReceipt, setSubmitReceipt] = useState<{ reference: string; status: string } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    api.getConfiguratorOptions().then((data) => {
      setCatalog(data.categories);
      // Pre-select a valid baseline configuration for immediate exploration
      const defaultPlat = data.categories.platform[0]?.id ?? null;
      const defaultFrame = data.categories.frame[0]?.id ?? null;
      const defaultProp = data.categories.propulsion[0]?.id ?? null;
      const defaultPayload = data.categories.payload[0]?.id ? [data.categories.payload[0].id] : [];
      const defaultElec = data.categories.electronics
        .filter((e) => e.code.includes('AEGIS') || e.code.includes('BAT-6S') || e.code.includes('RTK'))
        .map((e) => e.id);

      setSelection({
        platformId: defaultPlat,
        frameId: defaultFrame,
        propulsionId: defaultProp,
        payloadIds: defaultPayload,
        electronicsIds: defaultElec,
      });
    });
  }, []);

  useEffect(() => {
    if (!catalog) return;
    setEvaluating(true);
    const timer = setTimeout(() => {
      api
        .evaluateConfiguration(selection)
        .then((res) => setEvaluation(res.result))
        .finally(() => setEvaluating(false));
    }, 120);
    return () => clearTimeout(timer);
  }, [selection, catalog]);

  const toggleOption = (category: ConfiguratorCategory, id: string, multi: boolean) => {
    setSubmitReceipt(null);
    setSelection((prev) => {
      if (!multi) {
        const key =
          category === 'platform' ? 'platformId' : category === 'frame' ? 'frameId' : 'propulsionId';
        return { ...prev, [key]: prev[key] === id ? null : id };
      }
      const listKey = category === 'payload' ? 'payloadIds' : 'electronicsIds';
      const exists = prev[listKey].includes(id);
      return {
        ...prev,
        [listKey]: exists ? prev[listKey].filter((x) => x !== id) : [...prev[listKey], id],
      };
    });
  };

  const isSelected = (category: ConfiguratorCategory, id: string) => {
    if (category === 'platform') return selection.platformId === id;
    if (category === 'frame') return selection.frameId === id;
    if (category === 'propulsion') return selection.propulsionId === id;
    if (category === 'payload') return selection.payloadIds.includes(id);
    return selection.electronicsIds.includes(id);
  };

  const handleSubmitEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await api.submitConfiguratorEnquiry({
        selection,
        contact: {
          name,
          email,
          organization: organization || undefined,
          notes: notes || undefined,
          consentAccepted,
          honeypot,
        },
      });
      setSubmitReceipt({ reference: res.receipt.reference, status: res.evaluation.overallStatus });
      setEvaluation(res.evaluation);
    } catch (err) {
      setSubmitError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  if (!catalog) {
    return (
      <div className="tech-card p-8 text-center text-slate-400 font-mono text-sm">
        Loading subsystem options from server...
      </div>
    );
  }

  const massPct =
    evaluation && evaluation.metrics.maxTakeoffGrams > 0
      ? Math.min(100, Math.round((evaluation.metrics.totalMassGrams / evaluation.metrics.maxTakeoffGrams) * 100))
      : 0;

  return (
    <div id="configurator" className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left 7 columns: Subsystem selectors */}
      <div className="xl:col-span-7 space-y-6">
        {CATEGORY_META.map((cat) => (
          <section key={cat.key} className="tech-card p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-base font-semibold text-white flex items-center gap-2">
                  <Sliders className="h-4 w-4 text-cyan-400" />
                  {cat.title}
                </h3>
                <p className="text-xs text-slate-400">{cat.subtitle}</p>
              </div>
              <span className="text-[11px] font-mono text-slate-400 uppercase">
                {cat.multi ? 'Multi-select' : 'Single-select'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {catalog[cat.key].map((opt) => {
                const selected = isSelected(cat.key, opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleOption(cat.key, opt.id, cat.multi)}
                    className={`text-left p-3.5 rounded-lg border transition ${
                      selected
                        ? 'border-cyan-400 bg-cyan-500/10 shadow-[0_0_0_1px_rgba(6,182,212,0.35)]'
                        : 'border-slate-800 bg-[#0B0F14]/70 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-cyan-400">{opt.code}</span>
                      {selected && (
                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300">
                          Selected
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-medium text-white mt-1">{opt.label}</div>
                    <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-mono text-slate-400">
                      {Object.entries(opt.specs)
                        .filter(([k]) => !['description', 'compatibleArchetypes', 'supportedMounts', 'subtype'].includes(k))
                        .slice(0, 4)
                        .map(([k, v]) => (
                          <span key={k} className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800">
                            {k}: {String(v)}
                          </span>
                        ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {/* Right 5 columns: Server Compatibility Evaluation + Enquiry Conversion */}
      <div className="xl:col-span-5 space-y-6 xl:sticky xl:top-20">
        <div className="tech-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-cyan-400">
                Server Compatibility Engine
              </div>
              <h3 className="text-lg font-semibold text-white">Live Engineering Evaluation</h3>
            </div>
            {evaluation && <SeverityBadge severity={evaluation.overallStatus} />}
          </div>

          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 flex gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <span>
              {evaluation?.advisoryNotice ??
                'Advisory conceptual evaluation only — never treat as flight-safe or certified without documented engineering validation.'}
            </span>
          </div>

          {evaluating && (
            <div className="text-xs font-mono text-cyan-400">Re-evaluating rules server-side...</div>
          )}

          {evaluation && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-[#0B0F14] border border-slate-800 p-3">
                  <div className="text-[11px] font-mono text-slate-400">EST. ALL-UP WEIGHT</div>
                  <div className="text-lg font-semibold text-white font-mono">
                    {evaluation.metrics.totalMassGrams} g
                  </div>
                  <div className="text-[11px] text-slate-400">
                    MTOW Limit: {evaluation.metrics.maxTakeoffGrams || '—'} g
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        massPct > 100 ? 'bg-rose-500' : massPct > 85 ? 'bg-amber-400' : 'bg-cyan-400'
                      }`}
                      style={{ width: `${massPct}%` }}
                    />
                  </div>
                </div>
                <div className="rounded-lg bg-[#0B0F14] border border-slate-800 p-3">
                  <div className="text-[11px] font-mono text-slate-400">EST. HOVER ENDURANCE</div>
                  <div className="text-lg font-semibold text-white font-mono">
                    {evaluation.metrics.estimatedEnduranceMinutes} min
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Draw: {evaluation.metrics.totalPowerWatts} W • {evaluation.metrics.batteryCapacityWh} Wh
                  </div>
                </div>
              </div>

              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {evaluation.rules.map((r, i) => (
                  <div
                    key={`${r.ruleId}-${i}`}
                    className="rounded-lg border border-slate-800 bg-[#0B0F14]/80 p-3 flex items-start gap-2.5"
                  >
                    {r.severity === 'PASS' ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : r.severity === 'WARN' ? (
                      <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-200">{r.ruleName}</span>
                        <span className="text-[10px] font-mono text-slate-400">{r.severity}</span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">{r.message}</p>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Enquiry Conversion Form (Page 23) */}
        <form onSubmit={handleSubmitEnquiry} className="tech-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-cyan-400" />
            <h4 className="text-sm font-semibold text-white">Submit Build for Engineering Review</h4>
          </div>

          {submitReceipt ? (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200">
              <div className="font-semibold">Configuration Enquiry Recorded</div>
              <div className="font-mono text-xs mt-1">Reference: {submitReceipt.reference}</div>
              <p className="text-xs text-emerald-300/80 mt-1">
                Server re-evaluated status: {submitReceipt.status}. Our aerospace engineers will review your BOM and rule findings.
              </p>
            </div>
          ) : (
            <>
              {submitError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                  {submitError}
                </div>
              )}

              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                className="hidden"
                aria-hidden="true"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  placeholder="Full name *"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                />
                <input
                  required
                  type="email"
                  placeholder="Work email *"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>

              <input
                placeholder="Organization / Lab (optional)"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />

              <textarea
                rows={2}
                placeholder="Mission altitude, environment, or custom payload notes..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />

              <label className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="mt-0.5 accent-cyan-400"
                />
                <span>
                  I understand this conceptual build is advisory only and requires TechToVate engineering validation prior to flight.
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold py-2.5 px-4 text-sm transition disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {submitting ? 'Validating & Submitting...' : 'Submit Conceptual Configuration'}
              </button>
            </>
          )}
        </form>
      </div>
    </div>
  );
};
