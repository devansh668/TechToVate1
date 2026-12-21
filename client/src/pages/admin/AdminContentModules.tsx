import React, { useEffect, useState } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { ContentStatusBadge, StageBadge } from '../../components/StatusBadges';
import { api } from '../../lib/api';
import {
  type ConfigOption,
  type ConfiguratorCategory,
  type ContentStatus,
  type ContentType,
  type DomainCategory,
  type EnquiryDTO,
  type ProductDTO,
  type ProjectDTO,
  type ProjectStage,
  type PublicContentDTO,
  type ResearchDTO,
  type RuleSeverity,
} from '../../types/api';
import { useAdminAuth } from './AdminAuthContext';

export const LifecycleActions: React.FC<{
  id: string;
  status: ContentStatus;
  version: number;
  onUpdated: () => void;
  onError: (msg: string) => void;
}> = ({ id, status, version, onUpdated, onError }) => {
  const { hasPermission } = useAdminAuth();

  const run = async (action: string, body: Record<string, unknown> = {}) => {
    try {
      await api.adminPost(`/content/${id}/${action}`, { expectedVersion: version, ...body });
      onUpdated();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  return (
    <div className="flex flex-wrap gap-1.5">
      {status === 'draft' && hasPermission('CONTENT_EDIT') && (
        <button
          type="button"
          onClick={() => run('submit')}
          className="px-2 py-1 rounded text-[11px] font-mono bg-sky-500/20 border border-sky-500/40 text-sky-300 hover:bg-sky-500/30"
        >
          Submit Review
        </button>
      )}
      {status === 'in_review' && hasPermission('CONTENT_PUBLISH') && (
        <button
          type="button"
          onClick={() => run('publish', { reviewerNote: 'Approved' })}
          className="px-2 py-1 rounded text-[11px] font-mono bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30"
        >
          Publish
        </button>
      )}
      {status === 'in_review' && hasPermission('CONTENT_REVIEW') && (
        <button
          type="button"
          onClick={() => {
            const note = window.prompt('Reviewer note (required):');
            if (note) void run('request-changes', { note });
          }}
          className="px-2 py-1 rounded text-[11px] font-mono bg-amber-500/20 border border-amber-500/40 text-amber-300 hover:bg-amber-500/30"
        >
          Request Changes
        </button>
      )}
      {status === 'published' && hasPermission('CONTENT_PUBLISH') && (
        <button
          type="button"
          onClick={() => run('unpublish')}
          className="px-2 py-1 rounded text-[11px] font-mono bg-slate-700/40 border border-slate-600 text-slate-300 hover:bg-slate-700"
        >
          Unpublish
        </button>
      )}
      {(status === 'draft' || status === 'in_review' || status === 'published') &&
        hasPermission('ARCHIVE_CONTENT') && (
          <button
            type="button"
            onClick={() => run('archive')}
            className="px-2 py-1 rounded text-[11px] font-mono bg-rose-500/20 border border-rose-500/40 text-rose-300 hover:bg-rose-500/30"
          >
            Archive
          </button>
        )}
      {status === 'archived' && hasPermission('ARCHIVE_CONTENT') && (
        <button
          type="button"
          onClick={() => run('restore')}
          className="px-2 py-1 rounded text-[11px] font-mono bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30"
        >
          Restore
        </button>
      )}
    </div>
  );
};

export const AdminGenericContentModule: React.FC<{
  contentType: ContentType;
  heading: string;
  description: string;
  showConfiguratorAdmin?: boolean;
}> = ({ contentType, heading, description, showConfiguratorAdmin }) => {
  const { hasPermission } = useAdminAuth();
  const [items, setItems] = useState<PublicContentDTO[]>([]);
  const [selected, setSelected] = useState<PublicContentDTO | null>(null);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [summary, setSummary] = useState('');
  const [bodyJson, setBodyJson] = useState('{}');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = () => {
    api.adminGet<{ items: PublicContentDTO[] }>(`/content?type=${contentType}`).then((res) => {
      setItems(res.items);
      if (res.items.length > 0 && !selected) {
        selectItem(res.items[0]);
      }
    });
  };

  useEffect(() => {
    setSelected(null);
    load();
  }, [contentType]);

  const selectItem = (item: PublicContentDTO) => {
    setSelected(item);
    setTitle(item.title);
    setSlug(item.slug);
    setSummary(item.summary ?? '');
    setBodyJson(JSON.stringify(item.body, null, 2));
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    let parsedBody: Record<string, unknown>;
    try {
      parsedBody = JSON.parse(bodyJson);
    } catch {
      setError('Body JSON must be valid JSON.');
      return;
    }

    try {
      if (selected) {
        const updated = await api.adminPatch<PublicContentDTO>(`/content/${selected.id}`, {
          title,
          slug,
          summary: summary || null,
          body: parsedBody,
          expectedVersion: selected.version,
        });
        setMessage(`Saved v${updated.version} successfully.`);
        selectItem(updated);
      } else {
        const created = await api.adminPost<PublicContentDTO>('/content', {
          type: contentType,
          title,
          slug,
          summary: summary || null,
          body: parsedBody,
        });
        setMessage(`Created draft '${created.slug}'.`);
        selectItem(created);
      }
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="font-mono text-xs text-cyan-400 uppercase">CMS Module • {contentType}</div>
          <h1 className="text-2xl font-bold text-white mt-1">{heading}</h1>
          <p className="text-xs text-slate-400 mt-1">{description}</p>
        </div>
        {hasPermission('CONTENT_CREATE') && (
          <button
            type="button"
            onClick={() => {
              setSelected(null);
              setTitle('');
              setSlug('');
              setSummary('');
              setBodyJson('{\n  "overview": ""\n}');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs text-cyan-300"
          >
            <Plus className="h-3.5 w-3.5" /> New Draft
          </button>
        )}
      </div>

      {error && <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>}
      {message && <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">{message}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              onClick={() => selectItem(item)}
              className={`tech-card p-4 cursor-pointer space-y-2 transition ${
                selected?.id === item.id ? 'border-cyan-400' : 'hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-cyan-400">/{item.slug} • v{item.version}</span>
                <ContentStatusBadge status={item.status} />
              </div>
              <div className="text-sm font-semibold text-white">{item.title}</div>
              {item.reviewerNote && (
                <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded p-2">
                  Note: {item.reviewerNote}
                </div>
              )}
              <div onClick={(e) => e.stopPropagation()}>
                <LifecycleActions
                  id={item.id}
                  status={item.status}
                  version={item.version}
                  onUpdated={load}
                  onError={setError}
                />
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleSave} className="lg:col-span-7 tech-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">
              {selected ? `Edit '${selected.slug}' (v${selected.version})` : 'Create New Draft'}
            </h2>
            {selected && <ContentStatusBadge status={selected.status} />}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-mono text-slate-400 mb-1">TITLE</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-mono text-slate-400 mb-1">SLUG</label>
              <input
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono text-white"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-mono text-slate-400 mb-1">SUMMARY</label>
            <input
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-mono text-slate-400 mb-1">STRUCTURED BODY (JSON)</label>
            <textarea
              rows={12}
              value={bodyJson}
              onChange={(e) => setBodyJson(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs font-mono text-cyan-200"
            />
          </div>
          {hasPermission('CONTENT_EDIT') && (
            <button
              type="submit"
              disabled={selected?.status === 'in_review'}
              className="rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold px-4 py-2 text-sm disabled:opacity-40"
            >
              {selected?.status === 'in_review'
                ? 'Locked While In Review'
                : selected
                ? 'Save Draft Revision'
                : 'Create Draft'}
            </button>
          )}
        </form>
      </div>

      {showConfiguratorAdmin && hasPermission('SETTINGS_MANAGE') && <AdminConfiguratorAdminSection />}
    </div>
  );
};

const AdminConfiguratorAdminSection: React.FC = () => {
  const [options, setOptions] = useState<ConfigOption[]>([]);
  const [rules, setRules] = useState<Array<{ id: string; sourceOptionId: string; targetOptionId: string | null; ruleType: string; severity: RuleSeverity; message: string }>>([]);
  const [category, setCategory] = useState<ConfiguratorCategory>('payload');
  const [code, setCode] = useState('');
  const [label, setLabel] = useState('');
  const [specsText, setSpecsText] = useState('{"massGrams": 450, "powerDrawW": 12, "mountInterface": "TTV-QR-60"}');
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => {
    api.adminGet<{ options: ConfigOption[]; rules: typeof rules }>('/configurator').then((d) => {
      setOptions(d.options);
      setRules(d.rules);
    });
  };

  useEffect(() => {
    load();
  }, []);

  const addOption = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    await api.adminPost('/configurator/options', {
      category,
      code,
      label,
      specs: JSON.parse(specsText),
      active: true,
    });
    setCode('');
    setLabel('');
    setMsg('Added configurator subsystem option.');
    load();
  };

  const deleteRule = async (id: string) => {
    await api.adminDelete(`/configurator/rules/${id}`);
    load();
  };

  return (
    <div className="border-t border-slate-800 pt-8 space-y-6">
      <div>
        <div className="font-mono text-xs text-cyan-400 uppercase">Drone Configurator Catalog & Rules</div>
        <h2 className="text-xl font-bold text-white mt-1">Manage Subsystem Options ({options.length}) & Rules ({rules.length})</h2>
      </div>
      {msg && <div className="rounded bg-emerald-500/15 border border-emerald-500/40 p-2.5 text-xs text-emerald-200">{msg}</div>}

      <form onSubmit={addOption} className="tech-card p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-xs font-mono text-slate-400 mb-1">CATEGORY</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ConfiguratorCategory)}
            className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white"
          >
            <option value="platform">platform</option>
            <option value="frame">frame</option>
            <option value="propulsion">propulsion</option>
            <option value="payload">payload</option>
            <option value="electronics">electronics</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-mono text-slate-400 mb-1">CODE</label>
          <input required value={code} onChange={(e) => setCode(e.target.value)} placeholder="PLD-NEW-01" className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono text-white" />
        </div>
        <div>
          <label className="block text-xs font-mono text-slate-400 mb-1">LABEL</label>
          <input required value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Multispectral Camera" className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white" />
        </div>
        <button type="submit" className="rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold py-2 px-4 text-sm">
          Add Option
        </button>
        <div className="md:col-span-4">
          <label className="block text-xs font-mono text-slate-400 mb-1">SPECS JSON</label>
          <input value={specsText} onChange={(e) => setSpecsText(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs font-mono text-cyan-200" />
        </div>
      </form>

      <div className="tech-card p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">Stored Compatibility Matrix Rules</h3>
        {rules.map((r) => (
          <div key={r.id} className="flex items-center justify-between gap-3 rounded-lg bg-[#0B0F14] border border-slate-800 p-3 text-xs">
            <div>
              <span className="font-mono text-cyan-400">[{r.severity}] {r.ruleType}</span> — <span className="text-slate-200">{r.message}</span>
            </div>
            <button type="button" onClick={() => deleteRule(r.id)} className="text-rose-400 hover:text-rose-300">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const AdminDomainsModule: React.FC = () => {
  const { hasPermission } = useAdminAuth();
  const [domains, setDomains] = useState<DomainCategory[]>([]);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [sortOrder, setSortOrder] = useState(5);

  const load = () => api.adminGet<{ items: DomainCategory[] }>('/domains').then((r) => setDomains(r.items));
  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.adminPost('/domains', { name, slug, description, sortOrder, isActive: true });
    setName('');
    setSlug('');
    setDescription('');
    load();
  };

  const toggleActive = async (d: DomainCategory) => {
    await api.adminPost('/domains', { ...d, isActive: !d.isActive });
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="font-mono text-xs text-cyan-400 uppercase">Taxonomy</div>
        <h1 className="text-2xl font-bold text-white mt-1">Engineering Domains</h1>
      </div>

      {hasPermission('CONTENT_EDIT') && (
        <form onSubmit={handleCreate} className="tech-card p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <input required placeholder="Domain Name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white" />
          <input required placeholder="kebab-slug" value={slug} onChange={(e) => setSlug(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono text-white" />
          <input required placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white" />
          <div className="flex gap-2">
            <input type="number" value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value))} className="w-20 rounded-lg border border-slate-700 bg-[#0B0F14] px-2 py-2 text-sm text-white" />
            <button type="submit" className="flex-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold py-2 px-3 text-sm">
              Add Domain
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {domains.map((d) => (
          <div key={d.id} className="tech-card p-4 flex items-start justify-between gap-4">
            <div>
              <div className="font-mono text-xs text-cyan-400">#{d.sortOrder} • /{d.slug}</div>
              <div className="text-base font-semibold text-white mt-1">{d.name}</div>
              <p className="text-xs text-slate-400 mt-1">{d.description}</p>
            </div>
            {hasPermission('CONTENT_EDIT') && (
              <button
                type="button"
                onClick={() => toggleActive(d)}
                className={`px-2.5 py-1 rounded text-xs font-mono border ${
                  d.isActive
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-700 bg-slate-800 text-slate-400'
                }`}
              >
                {d.isActive ? 'ACTIVE' : 'INACTIVE'}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export const AdminProjectsModule: React.FC = () => {
  const { hasPermission } = useAdminAuth();
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [domains, setDomains] = useState<DomainCategory[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [projectCode, setProjectCode] = useState('');
  const [domainId, setDomainId] = useState('');
  const [stage, setStage] = useState<ProjectStage>('prototype');
  const [problem, setProblem] = useState('');
  const [solution, setSolution] = useState('');
  const [stack, setStack] = useState('PX4, ROS 2, CAN-FD');

  const load = () => {
    Promise.all([
      api.adminGet<{ items: ProjectDTO[] }>('/projects'),
      api.adminGet<{ items: DomainCategory[] }>('/domains'),
    ]).then(([p, d]) => {
      setProjects(p.items);
      setDomains(d.items);
      if (!domainId && d.items[0]) setDomainId(d.items[0].id);
    });
  };

  useEffect(() => {
    load();
  }, []);

  const createProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.adminPost('/projects', {
        title,
        slug,
        summary: solution.slice(0, 140),
        projectCode,
        domainId,
        stage,
        problem,
        solution,
        technologyStack: stack.split(',').map((s) => s.trim()).filter(Boolean),
        featured: false,
      });
      setTitle('');
      setSlug('');
      setProjectCode('');
      setProblem('');
      setSolution('');
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="font-mono text-xs text-cyan-400 uppercase">Engineering Portfolio CMS</div>
        <h1 className="text-2xl font-bold text-white mt-1">Projects & Lifecycle Workflow</h1>
      </div>
      {error && <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>}

      {hasPermission('CONTENT_CREATE') && (
        <form onSubmit={createProject} className="tech-card p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Create New Project Draft</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <input required placeholder="Project Title" value={title} onChange={(e) => setTitle(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white" />
            <input required placeholder="slug-kebab-case" value={slug} onChange={(e) => setSlug(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono text-white" />
            <input required placeholder="Code (TTV-UAV-09)" value={projectCode} onChange={(e) => setProjectCode(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono text-white" />
            <div className="flex gap-2">
              <select value={domainId} onChange={(e) => setDomainId(e.target.value)} className="flex-1 rounded-lg border border-slate-700 bg-[#0B0F14] px-2 py-2 text-sm text-white">
                {domains.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <select value={stage} onChange={(e) => setStage(e.target.value as ProjectStage)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-2 py-2 text-sm text-white">
                <option value="concept">concept</option>
                <option value="prototype">prototype</option>
                <option value="testing">testing</option>
                <option value="field_trial">field_trial</option>
                <option value="deployed">deployed</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <textarea required rows={2} placeholder="Engineering problem statement (min 10 chars)..." value={problem} onChange={(e) => setProblem(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white" />
            <textarea required rows={2} placeholder="Technical solution statement (min 10 chars)..." value={solution} onChange={(e) => setSolution(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white" />
          </div>
          <div className="flex gap-3">
            <input required placeholder="Tech stack (comma separated)" value={stack} onChange={(e) => setStack(e.target.value)} className="flex-1 rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono text-white" />
            <button type="submit" className="rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold px-4 py-2 text-sm">Create Draft</button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {projects.map((p) => (
          <div key={p.id} className="tech-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-cyan-400">{p.projectCode}</span>
                <StageBadge stage={p.stage} />
                <ContentStatusBadge status={p.status} />
                <span className="font-mono text-[11px] text-slate-500">v{p.version}</span>
              </div>
              <div className="text-base font-semibold text-white">{p.title}</div>
              <div className="text-xs text-slate-400">/{p.slug} • {p.technologyStack.join(', ')}</div>
            </div>
            <LifecycleActions id={p.id} status={p.status} version={p.version} onUpdated={load} onError={setError} />
          </div>
        ))}
      </div>
    </div>
  );
};

export const AdminProductsModule: React.FC = () => {
  const { hasPermission } = useAdminAuth();
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [sku, setSku] = useState('');
  const [availability, setAvailability] = useState('In Stock');
  const [priceLabel, setPriceLabel] = useState('$1,950');
  const [summary, setSummary] = useState('');

  const load = () => api.adminGet<{ items: ProductDTO[] }>('/products').then((r) => setProducts(r.items));
  useEffect(() => {
    load();
  }, []);

  const createProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.adminPost('/products', { title, slug, sku, availability, priceLabel, summary, featured: false });
      setTitle('');
      setSlug('');
      setSku('');
      setSummary('');
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="font-mono text-xs text-cyan-400 uppercase">Hardware Catalogue CMS</div>
        <h1 className="text-2xl font-bold text-white mt-1">Products & SKUs</h1>
      </div>
      {error && <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>}

      {hasPermission('CONTENT_CREATE') && (
        <form onSubmit={createProduct} className="tech-card p-5 grid grid-cols-1 md:grid-cols-3 gap-3">
          <input required placeholder="Product Name" value={title} onChange={(e) => setTitle(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white" />
          <input required placeholder="slug-kebab" value={slug} onChange={(e) => setSlug(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono text-white" />
          <input required placeholder="SKU (TTV-AVN-99)" value={sku} onChange={(e) => setSku(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono text-white" />
          <input required placeholder="Availability" value={availability} onChange={(e) => setAvailability(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white" />
          <input placeholder="Price Label" value={priceLabel} onChange={(e) => setPriceLabel(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white" />
          <input required placeholder="Summary" value={summary} onChange={(e) => setSummary(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white" />
          <button type="submit" className="md:col-span-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold py-2 text-sm">
            Create Product Draft
          </button>
        </form>
      )}

      <div className="space-y-3">
        {products.map((p) => (
          <div key={p.id} className="tech-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-cyan-400">{p.sku}</span>
                <ContentStatusBadge status={p.status} />
                <span className="font-mono text-[11px] text-slate-500">v{p.version}</span>
              </div>
              <div className="text-base font-semibold text-white mt-1">{p.title}</div>
              <div className="text-xs text-slate-400">{p.availability} • {p.priceLabel}</div>
            </div>
            <LifecycleActions id={p.id} status={p.status} version={p.version} onUpdated={load} onError={setError} />
          </div>
        ))}
      </div>
    </div>
  );
};

export const AdminResearchModule: React.FC = () => {
  const { hasPermission } = useAdminAuth();
  const [articles, setArticles] = useState<ResearchDTO[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [authors, setAuthors] = useState('Dr. Aarav Mehta, Devansh Khanna');
  const [tags, setTags] = useState('avionics, control');
  const [abstract, setAbstract] = useState('');

  const load = () => api.adminGet<{ items: ResearchDTO[] }>('/research').then((r) => setArticles(r.items));
  useEffect(() => {
    load();
  }, []);

  const createResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.adminPost('/research', {
        title,
        slug,
        abstract,
        authors: authors.split(',').map((a) => a.trim()).filter(Boolean),
        tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
      });
      setTitle('');
      setSlug('');
      setAbstract('');
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="font-mono text-xs text-cyan-400 uppercase">Research Publishing</div>
        <h1 className="text-2xl font-bold text-white mt-1">Research Papers & Metadata Gate</h1>
      </div>
      {error && <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>}

      {hasPermission('CONTENT_CREATE') && (
        <form onSubmit={createResearch} className="tech-card p-5 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input required placeholder="Paper Title" value={title} onChange={(e) => setTitle(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white" />
            <input required placeholder="slug-kebab" value={slug} onChange={(e) => setSlug(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono text-white" />
            <input required placeholder="Authors (comma separated)" value={authors} onChange={(e) => setAuthors(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white" />
            <input placeholder="Tags (comma separated)" value={tags} onChange={(e) => setTags(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono text-white" />
          </div>
          <textarea required rows={3} placeholder="Abstract (minimum 20 characters)..." value={abstract} onChange={(e) => setAbstract(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white" />
          <button type="submit" className="rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold px-4 py-2 text-sm">
            Create Research Draft
          </button>
        </form>
      )}

      <div className="space-y-3">
        {articles.map((a) => (
          <div key={a.id} className="tech-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ContentStatusBadge status={a.status} />
                <span className="font-mono text-xs text-slate-400">{a.publishedOn || 'Unpublished'} • v{a.version}</span>
              </div>
              <div className="text-base font-semibold text-white">{a.title}</div>
              <div className="text-xs text-slate-400">Authors: {a.authors.join(', ')}</div>
            </div>
            <LifecycleActions id={a.id} status={a.status} version={a.version} onUpdated={load} onError={setError} />
          </div>
        ))}
      </div>
    </div>
  );
};

export const AdminCompanyEnquiriesModule: React.FC = () => {
  const { hasPermission } = useAdminAuth();
  const [enquiries, setEnquiries] = useState<EnquiryDTO[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadEnquiries = () => {
    if (hasPermission('ENQUIRY_MANAGE')) {
      api.adminGet<{ items: EnquiryDTO[] }>('/enquiries').then((r) => setEnquiries(r.items)).catch((e) => setError((e as Error).message));
    }
  };

  useEffect(() => {
    loadEnquiries();
  }, []);

  const markReviewed = async (id: string) => {
    await api.adminPost(`/enquiries/${id}/review`);
    loadEnquiries();
  };

  const closeEnquiry = async (id: string) => {
    const reason = window.prompt('Close reason:', 'Engineering response sent');
    if (reason === null) return;
    await api.adminPost(`/enquiries/${id}/close`, { reason });
    loadEnquiries();
  };

  return (
    <div className="space-y-10">
      <AdminGenericContentModule
        contentType="about"
        heading="Company Profile & Contact Metadata"
        description="Edit published About page leadership, mission, and public contact information."
      />

      {hasPermission('ENQUIRY_MANAGE') && (
        <div className="border-t border-slate-800 pt-8 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-mono text-xs text-cyan-400 uppercase">Visitor & Configurator Inbox</div>
              <h2 className="text-xl font-bold text-white mt-1">Enquiry Triage Queue ({enquiries.length})</h2>
            </div>
            <button type="button" onClick={loadEnquiries} className="inline-flex items-center gap-1 text-xs font-mono text-cyan-400">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
          {error && <div className="text-xs text-rose-300">{error}</div>}
          <div className="space-y-3">
            {enquiries.map((enq) => (
              <div key={enq.id} className="tech-card p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono text-xs text-cyan-400">
                    {enq.reference} • {enq.sourcePath} • <span className="uppercase text-white">{enq.status}</span>
                  </div>
                  <div className="flex gap-2">
                    {enq.status === 'new' && (
                      <button type="button" onClick={() => markReviewed(enq.id)} className="px-2.5 py-1 rounded text-xs font-mono bg-amber-500/20 border border-amber-500/40 text-amber-300">
                        Mark Reviewed
                      </button>
                    )}
                    {enq.status !== 'closed' && (
                      <button type="button" onClick={() => closeEnquiry(enq.id)} className="px-2.5 py-1 rounded text-xs font-mono bg-emerald-500/20 border border-emerald-500/40 text-emerald-300">
                        Close
                      </button>
                    )}
                  </div>
                </div>
                <div className="text-sm font-semibold text-white">{enq.subject}</div>
                <div className="text-xs text-slate-400">
                  From: {enq.name} ({enq.email}) {enq.organization ? `• ${enq.organization}` : ''}
                </div>
                <pre className="whitespace-pre-wrap text-xs text-slate-300 bg-[#0B0F14] border border-slate-800 rounded p-3 font-sans">
                  {enq.message}
                </pre>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
