import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Compass, Layers, Rocket, ShieldCheck } from 'lucide-react';
import { StageBadge } from '../../components/StatusBadges';
import { api } from '../../lib/api';
import { type DomainCategory, type ProductDTO, type ProjectDTO, type PublicContentDTO } from '../../types/api';

export const HomePage: React.FC = () => {
  const [homeContent, setHomeContent] = useState<PublicContentDTO | null>(null);
  const [domains, setDomains] = useState<DomainCategory[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [products, setProducts] = useState<ProductDTO[]>([]);

  useEffect(() => {
    Promise.all([
      api.getContent('homepage', 'home'),
      api.getDomains(),
      api.getProjects({ featured: true, limit: 3 }),
      api.getProducts({ featured: true, limit: 3 }),
    ])
      .then(([home, doms, projs, prods]) => {
        setHomeContent(home);
        setDomains(doms.items);
        setProjects(projs.items);
        setProducts(prods.items);
      })
      .catch(() => {
        // handled by fallbacks
      });
  }, []);

  const body = (homeContent?.body ?? {}) as {
    heroEyebrow?: string;
    heroHeadline?: string;
    heroSubheadline?: string;
    metrics?: Array<{ label: string; value: string }>;
    pillars?: Array<{ title: string; description: string }>;
  };

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-800/80 blueprint-grid">
        <div className="absolute inset-0 bg-gradient-to-b from-cyan-500/5 via-transparent to-[#0B0F14]" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-mono text-cyan-300">
              <Rocket className="h-3.5 w-3.5" />
              {body.heroEyebrow || 'TECHTOVATE AEROSPACE & AUTONOMOUS SYSTEMS'}
            </div>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-tight">
              {body.heroHeadline || 'Engineering Systems That Fly Further, Think Faster, and Never Compromise Safety.'}
            </h1>
            <p className="text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed">
              {body.heroSubheadline ||
                homeContent?.summary ||
                'TechToVate designs, validates, and deploys mission-grade unmanned aerial vehicles, triple-redundant avionics, and stratospheric telemetry payloads.'}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/drones#configurator"
                className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold px-5 py-3 text-sm transition"
              >
                Launch Drone Configurator
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/projects"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/80 hover:border-cyan-500/50 text-white font-medium px-5 py-3 text-sm transition"
              >
                Explore Engineering Portfolio
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="tech-card p-4 shadow-2xl">
              {homeContent?.media?.[0] ? (
                <img
                  src={homeContent.media[0].publicUrl}
                  alt={homeContent.media[0].altText}
                  className="w-full rounded-lg border border-slate-800"
                />
              ) : (
                <div className="h-64 rounded-lg border border-slate-800 bg-[#0B0F14] flex items-center justify-center font-mono text-xs text-slate-500">
                  TECHTOVATE // SYSTEM TELEMETRY
                </div>
              )}
              <div className="mt-4 grid grid-cols-2 gap-3">
                {(body.metrics ?? [
                  { label: 'Flight Test Hours', value: '14,200+' },
                  { label: 'Avionics Redundancy', value: 'Triple TMR' },
                ]).map((m) => (
                  <div key={m.label} className="rounded-lg bg-[#0B0F14] border border-slate-800/90 p-3">
                    <div className="font-mono text-lg font-bold text-cyan-300">{m.value}</div>
                    <div className="text-xs text-slate-400">{m.label}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Engineering Pillars */}
      {Array.isArray(body.pillars) && body.pillars.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {body.pillars.map((pillar) => (
              <div key={pillar.title} className="tech-card p-6 space-y-2">
                <ShieldCheck className="h-5 w-5 text-cyan-400" />
                <h2 className="text-lg font-semibold text-white">{pillar.title}</h2>
                <p className="text-sm text-slate-400 leading-relaxed">{pillar.description}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Active Engineering Domains */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10">
        <div className="flex items-end justify-between mb-6">
          <div>
            <div className="font-mono text-xs uppercase tracking-wider text-cyan-400">Technology Matrix</div>
            <h2 className="text-2xl font-bold text-white mt-1">Active Engineering Domains</h2>
          </div>
          <Link to="/technologies" className="text-sm text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1">
            All Domains <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {domains.map((d) => (
            <Link
              key={d.id}
              to={`/projects?domain=${encodeURIComponent(d.slug)}`}
              className="tech-card p-5 hover:border-cyan-500/40 transition group"
            >
              <Layers className="h-5 w-5 text-cyan-400 mb-3" />
              <h3 className="font-semibold text-white group-hover:text-cyan-300 transition">{d.name}</h3>
              <p className="text-xs text-slate-400 mt-2 leading-relaxed">{d.description}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured Projects */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
        <div className="flex items-end justify-between mb-6">
          <div>
            <div className="font-mono text-xs uppercase tracking-wider text-cyan-400">Verified Builds</div>
            <h2 className="text-2xl font-bold text-white mt-1">Featured Engineering Projects</h2>
          </div>
          <Link to="/projects" className="text-sm text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1">
            View Portfolio <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {projects.map((proj) => (
            <Link
              key={proj.id}
              to={`/projects/${proj.slug}`}
              className="tech-card overflow-hidden hover:border-cyan-500/40 transition flex flex-col"
            >
              {proj.media?.[0] && (
                <img
                  src={proj.media[0].publicUrl}
                  alt={proj.media[0].altText}
                  className="h-44 w-full object-cover border-b border-slate-800"
                />
              )}
              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-cyan-400">{proj.projectCode}</span>
                    <StageBadge stage={proj.stage} />
                  </div>
                  <h3 className="text-lg font-semibold text-white mt-2">{proj.title}</h3>
                  <p className="text-sm text-slate-400 mt-1 line-clamp-2">{proj.summary}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {proj.technologyStack.slice(0, 3).map((tech) => (
                    <span
                      key={tech}
                      className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 font-mono text-[11px] text-slate-300"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured Hardware Catalogue */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
        <div className="flex items-end justify-between mb-6">
          <div>
            <div className="font-mono text-xs uppercase tracking-wider text-cyan-400">Hardware & Avionics</div>
            <h2 className="text-2xl font-bold text-white mt-1">Featured Products</h2>
          </div>
          <Link to="/products" className="text-sm text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1">
            Browse Catalogue <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {products.map((prod) => (
            <div key={prod.id} className="tech-card p-5 flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-cyan-400">{prod.sku}</span>
                  <span className="text-xs font-mono text-emerald-300">{prod.availability}</span>
                </div>
                <h3 className="text-lg font-semibold text-white mt-2">{prod.title}</h3>
                <p className="text-sm text-slate-400 mt-1">{prod.summary}</p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-slate-800">
                <span className="font-mono text-sm font-semibold text-white">{prod.priceLabel || 'Custom'}</span>
                <Link
                  to="/contact"
                  className="text-xs font-medium text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1"
                >
                  Request Spec Sheet <Compass className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
