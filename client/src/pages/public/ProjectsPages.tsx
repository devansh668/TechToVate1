import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Search, Wrench } from 'lucide-react';
import { StageBadge } from '../../components/StatusBadges';
import { api, ApiClientError } from '../../lib/api';
import { type DomainCategory, type ProjectDTO } from '../../types/api';

export const ProjectListingPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [domains, setDomains] = useState<DomainCategory[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const domain = searchParams.get('domain') ?? '';
  const stage = searchParams.get('stage') ?? '';
  const search = searchParams.get('search') ?? '';
  const sort = searchParams.get('sort') ?? 'newest';
  const page = Number(searchParams.get('page') ?? '1');

  useEffect(() => {
    api.getDomains().then((d) => setDomains(d.items));
  }, []);

  useEffect(() => {
    setLoading(true);
    api
      .getProjects({ domain, stage, search, sort, page, limit: 9 })
      .then((res) => {
        setProjects(res.items);
        setTotal(res.total);
      })
      .finally(() => setLoading(false));
  }, [domain, stage, search, sort, page]);

  const updateFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    next.set('page', '1');
    setSearchParams(next);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div>
        <div className="font-mono text-xs uppercase tracking-wider text-cyan-400">Engineering Portfolio</div>
        <h1 className="text-3xl font-bold text-white mt-1">Published Systems & Case Studies</h1>
        <p className="text-slate-400 mt-1 text-sm">Showing {total} published program(s).</p>
      </div>

      {/* Filters */}
      <div className="tech-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
          <input
            placeholder="Search title, code, stack..."
            value={search}
            onChange={(e) => updateFilter('search', e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] pl-9 pr-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
          />
        </div>
        <select
          value={domain}
          onChange={(e) => updateFilter('domain', e.target.value)}
          className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
        >
          <option value="">All Domains</option>
          {domains.map((d) => (
            <option key={d.id} value={d.slug}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          value={stage}
          onChange={(e) => updateFilter('stage', e.target.value)}
          className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
        >
          <option value="">All Stages</option>
          <option value="concept">Concept</option>
          <option value="prototype">Prototype</option>
          <option value="testing">Testing</option>
          <option value="field_trial">Field Trial</option>
          <option value="deployed">Deployed</option>
        </select>
        <select
          value={sort}
          onChange={(e) => updateFilter('sort', e.target.value)}
          className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
        >
          <option value="newest">Sort: Newest Published</option>
          <option value="featured">Sort: Featured First</option>
          <option value="title">Sort: Title A–Z</option>
        </select>
      </div>

      {loading ? (
        <div className="text-center py-12 font-mono text-sm text-slate-400">Loading published projects...</div>
      ) : projects.length === 0 ? (
        <div className="tech-card p-10 text-center text-slate-400">No published projects match the selected filters.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {projects.map((p) => (
            <Link
              key={p.id}
              to={`/projects/${p.slug}`}
              className="tech-card overflow-hidden hover:border-cyan-500/40 transition flex flex-col"
            >
              {p.media?.[0] && (
                <img
                  src={p.media[0].publicUrl}
                  alt={p.media[0].altText}
                  className="h-44 w-full object-cover border-b border-slate-800"
                />
              )}
              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-cyan-400">{p.projectCode}</span>
                    <StageBadge stage={p.stage} />
                  </div>
                  <h2 className="text-lg font-semibold text-white mt-2">{p.title}</h2>
                  <p className="text-sm text-slate-400 mt-1 line-clamp-2">{p.summary}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {p.technologyStack.slice(0, 4).map((t) => (
                    <span key={t} className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 font-mono text-[11px] text-slate-300">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};

export const ProjectDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const [project, setProject] = useState<ProjectDTO | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!slug) return;
    setNotFound(false);
    api
      .getProject(slug)
      .then(setProject)
      .catch((err) => {
        if (err instanceof ApiClientError && err.status === 404) {
          setNotFound(true);
        }
      });
  }, [slug]);

  if (notFound) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center space-y-4">
        <div className="font-mono text-sm text-rose-400">HTTP 404 — NOT FOUND</div>
        <h1 className="text-3xl font-bold text-white">Project Not Found or Unpublished</h1>
        <p className="text-slate-400 text-sm">
          Public routes only expose published engineering records. Draft and archived items are never publicly disclosed.
        </p>
        <Link to="/projects" className="inline-flex items-center gap-2 text-cyan-400 hover:text-cyan-300 text-sm">
          <ArrowLeft className="h-4 w-4" /> Back to Portfolio
        </Link>
      </div>
    );
  }

  if (!project) {
    return <div className="mx-auto max-w-5xl px-4 py-16 font-mono text-sm text-slate-400">Loading project specification...</div>;
  }

  const body = (project.body ?? {}) as { overview?: string; highlights?: string[] };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <Link to="/projects" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-cyan-400">
        <ArrowLeft className="h-4 w-4" /> Back to Projects
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-xs px-2.5 py-1 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-300">
              {project.projectCode}
            </span>
            <StageBadge stage={project.stage} />
            {project.domainName && (
              <span className="text-xs font-mono text-slate-400">{project.domainName}</span>
            )}
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-white">{project.title}</h1>
          <p className="text-slate-300 text-base leading-relaxed">{project.summary}</p>
          {body.overview && <p className="text-sm text-slate-400 leading-relaxed">{body.overview}</p>}
        </div>

        <div className="lg:col-span-5 tech-card p-3">
          {project.media?.[0] ? (
            <img
              src={project.media[0].publicUrl}
              alt={project.media[0].altText}
              className="w-full rounded-lg border border-slate-800"
            />
          ) : (
            <div className="h-56 flex items-center justify-center font-mono text-xs text-slate-500">NO MEDIA</div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="tech-card p-6 space-y-2">
          <div className="font-mono text-xs uppercase text-rose-400">Engineering Problem</div>
          <p className="text-sm text-slate-200 leading-relaxed">{project.problem}</p>
        </div>
        <div className="tech-card p-6 space-y-2">
          <div className="font-mono text-xs uppercase text-emerald-400">System Solution</div>
          <p className="text-sm text-slate-200 leading-relaxed">{project.solution}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 tech-card p-6 space-y-4">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Wrench className="h-4 w-4 text-cyan-400" /> Verified Specifications
          </h2>
          {project.specifications ? (
            <div className="divide-y divide-slate-800">
              {Object.entries(project.specifications).map(([k, v]) => (
                <div key={k} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="text-slate-400">{k}</span>
                  <span className="font-mono text-cyan-300">{String(v)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-400">No specification table attached.</p>
          )}
          {project.outcome && (
            <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-4 text-sm text-emerald-200 flex gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-xs uppercase font-mono">Validated Outcome</div>
                <p className="mt-1">{project.outcome}</p>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 tech-card p-6 space-y-4">
          <h2 className="text-lg font-semibold text-white">Technology Stack</h2>
          <div className="flex flex-wrap gap-2">
            {project.technologyStack.map((tech) => (
              <span
                key={tech}
                className="px-3 py-1 rounded-lg bg-[#0B0F14] border border-slate-700 font-mono text-xs text-cyan-300"
              >
                {tech}
              </span>
            ))}
          </div>
          {Array.isArray(body.highlights) && body.highlights.length > 0 && (
            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="text-xs font-mono uppercase text-slate-400">Highlights</div>
              {body.highlights.map((h) => (
                <div key={h} className="text-xs text-slate-300 flex items-start gap-2">
                  <span className="text-cyan-400">•</span>
                  <span>{h}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
