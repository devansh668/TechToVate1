import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Cpu, Layers, Plane, ShieldAlert } from 'lucide-react';
import { DroneConfigurator } from '../../components/DroneConfigurator';
import { StageBadge } from '../../components/StatusBadges';
import { api } from '../../lib/api';
import { type DomainCategory, type ProjectDTO, type PublicContentDTO } from '../../types/api';

export const TechnologyIndexPage: React.FC = () => {
  const [domains, setDomains] = useState<DomainCategory[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);

  useEffect(() => {
    Promise.all([api.getDomains(), api.getProjects({ limit: 50 })]).then(([d, p]) => {
      setDomains(d.items);
      setProjects(p.items);
    });
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div>
        <div className="font-mono text-xs uppercase tracking-wider text-cyan-400">Technology Index</div>
        <h1 className="text-3xl font-bold text-white mt-1">Core Engineering Domains</h1>
        <p className="text-slate-400 mt-2 max-w-3xl">
          Every published capability domain maps directly to verified engineering projects, test hardware, and research publications.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {domains.map((dom) => {
          const domProjects = projects.filter((p) => p.domainId === dom.id);
          return (
            <div key={dom.id} className="tech-card p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="font-mono text-xs text-cyan-400 uppercase">{dom.slug}</span>
                  <h2 className="text-xl font-semibold text-white mt-1">{dom.name}</h2>
                </div>
                <Layers className="h-5 w-5 text-cyan-400" />
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">{dom.description}</p>
              <div className="pt-3 border-t border-slate-800 space-y-2">
                <div className="text-xs font-mono text-slate-400 uppercase">
                  Published Projects ({domProjects.length})
                </div>
                {domProjects.map((p) => (
                  <Link
                    key={p.id}
                    to={`/projects/${p.slug}`}
                    className="flex items-center justify-between rounded-lg bg-[#0B0F14] border border-slate-800 px-3 py-2 text-sm hover:border-cyan-500/40 transition"
                  >
                    <span className="text-slate-200">{p.title}</span>
                    <StageBadge stage={p.stage} />
                  </Link>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const AerospacePage: React.FC = () => {
  const [content, setContent] = useState<PublicContentDTO | null>(null);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);

  useEffect(() => {
    Promise.all([
      api.getContent('aerospace', 'aerospace-division'),
      api.getProjects({ domain: 'aerospace-systems', limit: 12 }),
    ]).then(([c, p]) => {
      setContent(c);
      setProjects(p.items);
    });
  }, []);

  const body = (content?.body ?? {}) as {
    divisionCode?: string;
    mission?: string;
    capabilities?: string[];
    environmentalSpecs?: Record<string, string>;
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 space-y-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-4">
          <div className="inline-flex items-center gap-2 font-mono text-xs text-cyan-400 uppercase">
            <Plane className="h-4 w-4" />
            {body.divisionCode || 'DIV-AERO-01'}
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-white">
            {content?.title || 'Aerospace Systems & Stratospheric Instrumentation'}
          </h1>
          <p className="text-slate-300 leading-relaxed">{body.mission || content?.summary}</p>
          <div className="space-y-2 pt-2">
            {(body.capabilities ?? []).map((cap) => (
              <div key={cap} className="flex items-start gap-2.5 text-sm text-slate-200">
                <CheckCircle2 className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
                <span>{cap}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="lg:col-span-5 tech-card p-4 space-y-4">
          {content?.media?.[0] && (
            <img
              src={content.media[0].publicUrl}
              alt={content.media[0].altText}
              className="w-full rounded-lg border border-slate-800"
            />
          )}
          {body.environmentalSpecs && (
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(body.environmentalSpecs).map(([k, v]) => (
                <div key={k} className="rounded-lg bg-[#0B0F14] border border-slate-800 p-3">
                  <div className="text-[10px] font-mono uppercase text-slate-400">{k}</div>
                  <div className="text-xs font-mono text-cyan-300 mt-1">{v}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <section className="space-y-4">
        <h2 className="text-2xl font-bold text-white">Aerospace Division Programs</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {projects.map((p) => (
            <Link key={p.id} to={`/projects/${p.slug}`} className="tech-card p-5 hover:border-cyan-500/40 transition">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-cyan-400">{p.projectCode}</span>
                <StageBadge stage={p.stage} />
              </div>
              <h3 className="text-lg font-semibold text-white mt-2">{p.title}</h3>
              <p className="text-sm text-slate-400 mt-1">{p.summary}</p>
              <div className="mt-3 text-xs text-cyan-400 inline-flex items-center gap-1">
                Read Technical Case Study <ArrowRight className="h-3.5 w-3.5" />
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
};

export const DronesPage: React.FC = () => {
  const [content, setContent] = useState<PublicContentDTO | null>(null);

  useEffect(() => {
    api.getContent('drones', 'drone-division').then(setContent).catch(() => {});
  }, []);

  const body = (content?.body ?? {}) as {
    divisionCode?: string;
    overview?: string;
    safetyBoundary?: string;
    missionProfiles?: Array<{ name: string; endurance: string; payload: string }>;
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 space-y-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-4">
          <div className="inline-flex items-center gap-2 font-mono text-xs text-cyan-400 uppercase">
            <Cpu className="h-4 w-4" />
            {body.divisionCode || 'DIV-UAV-02'}
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-white">
            {content?.title || 'Autonomous Drones & Interactive Configurator'}
          </h1>
          <p className="text-slate-300 leading-relaxed">{body.overview || content?.summary}</p>
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 flex gap-2.5">
            <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              {body.safetyBoundary ||
                'Conceptual compatibility evaluation only. Never treat a configurator output as flight-certified without formal engineering validation.'}
            </span>
          </div>
        </div>

        <div className="lg:col-span-5 grid grid-cols-1 gap-3">
          {(body.missionProfiles ?? []).map((mp) => (
            <div key={mp.name} className="tech-card p-4 flex items-center justify-between">
              <div>
                <div className="font-semibold text-white text-sm">{mp.name}</div>
                <div className="text-xs text-slate-400 mt-0.5">{mp.payload}</div>
              </div>
              <span className="font-mono text-xs text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-1 rounded">
                {mp.endurance}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="border-t border-slate-800 pt-10 space-y-4">
        <div>
          <div className="font-mono text-xs uppercase tracking-wider text-cyan-400">
            Interactive Subsystem Builder
          </div>
          <h2 className="text-2xl font-bold text-white mt-1">Drone Compatibility Configurator</h2>
          <p className="text-sm text-slate-400 mt-1">
            Select Platform, Frame, Propulsion, Payloads, and Electronics. All mass budget, electrical envelope, and mount rules are evaluated server-side.
          </p>
        </div>
        <DroneConfigurator />
      </div>
    </div>
  );
};
