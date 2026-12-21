import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Package, Search, X } from 'lucide-react';
import { api } from '../../lib/api';
import { type ProductDTO, type ResearchDTO } from '../../types/api';

export const ProductListingPage: React.FC = () => {
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [search, setSearch] = useState('');
  const [availability, setAvailability] = useState('');

  useEffect(() => {
    api.getProducts({ search, availability, limit: 24 }).then((res) => setProducts(res.items));
  }, [search, availability]);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div>
        <div className="font-mono text-xs uppercase tracking-wider text-cyan-400">Hardware Catalogue</div>
        <h1 className="text-3xl font-bold text-white mt-1">Avionics, Propulsion & Airframes</h1>
        <p className="text-sm text-slate-400 mt-1">Production-verified hardware modules available for integration.</p>
      </div>

      <div className="tech-card p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
          <input
            placeholder="Search by SKU or product name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] pl-9 pr-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
          />
        </div>
        <select
          value={availability}
          onChange={(e) => setAvailability(e.target.value)}
          className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
        >
          <option value="">All Availability</option>
          <option value="In Stock">In Stock</option>
          <option value="Lead Time">Lead Time</option>
          <option value="Custom Order">Custom Order</option>
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {products.map((prod) => {
          const specs = ((prod.body as { specs?: Record<string, unknown> })?.specs ?? {}) as Record<string, unknown>;
          return (
            <div key={prod.id} className="tech-card p-6 flex flex-col justify-between space-y-5">
              <div className="flex gap-4 items-start">
                {prod.media?.[0] ? (
                  <img
                    src={prod.media[0].publicUrl}
                    alt={prod.media[0].altText}
                    className="h-24 w-24 rounded-lg object-cover border border-slate-800 shrink-0"
                  />
                ) : (
                  <div className="h-24 w-24 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
                    <Package className="h-6 w-6 text-slate-500" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-cyan-400">{prod.sku}</span>
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                      {prod.availability}
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold text-white mt-1">{prod.title}</h2>
                  <p className="text-sm text-slate-400 mt-1">{prod.summary}</p>
                </div>
              </div>

              {Object.keys(specs).length > 0 && (
                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-800">
                  {Object.entries(specs).map(([k, v]) => (
                    <div key={k} className="text-xs">
                      <span className="text-slate-500">{k}: </span>
                      <span className="font-mono text-slate-200">{String(v)}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-slate-800">
                <span className="font-mono text-base font-bold text-white">{prod.priceLabel || 'Request Quote'}</span>
                <Link
                  to="/contact"
                  className="rounded-lg bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-300 px-3.5 py-1.5 text-xs font-medium transition"
                >
                  Request Datasheet / Quote
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const ResearchIndexPage: React.FC = () => {
  const [articles, setArticles] = useState<ResearchDTO[]>([]);
  const [tag, setTag] = useState('');
  const [search, setSearch] = useState('');
  const [activeArticle, setActiveArticle] = useState<ResearchDTO | null>(null);

  useEffect(() => {
    api.getResearch({ tag, search, limit: 24 }).then((res) => setArticles(res.items));
  }, [tag, search]);

  const allTags = Array.from(new Set(articles.flatMap((a) => a.tags)));

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div>
        <div className="font-mono text-xs uppercase tracking-wider text-cyan-400">Research & Publications</div>
        <h1 className="text-3xl font-bold text-white mt-1">Technical Papers & Flight Benchmarks</h1>
        <p className="text-sm text-slate-400 mt-1">Peer-reviewed aerospace control, SLAM, and fault-tolerance research.</p>
      </div>

      <div className="tech-card p-4 flex flex-col md:flex-row gap-3 items-center">
        <div className="relative flex-1 w-full">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
          <input
            placeholder="Search paper title, abstract, author..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] pl-9 pr-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setTag('')}
            className={`px-2.5 py-1 rounded text-xs font-mono border ${
              tag === '' ? 'border-cyan-400 bg-cyan-500/15 text-cyan-300' : 'border-slate-800 text-slate-400'
            }`}
          >
            all
          </button>
          {allTags.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTag(t)}
              className={`px-2.5 py-1 rounded text-xs font-mono border ${
                tag === t ? 'border-cyan-400 bg-cyan-500/15 text-cyan-300' : 'border-slate-800 text-slate-400'
              }`}
            >
              #{t}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        {articles.map((art) => (
          <article key={art.id} className="tech-card p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {art.tags.map((t) => (
                  <span key={t} className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-cyan-300">
                    #{t}
                  </span>
                ))}
              </div>
              <span className="font-mono text-xs text-slate-400">{art.publishedOn || 'Published'}</span>
            </div>
            <h2 className="text-xl font-semibold text-white">{art.title}</h2>
            <div className="text-xs text-slate-400 font-mono">Authors: {art.authors.join(', ')}</div>
            <p className="text-sm text-slate-300 leading-relaxed">{art.abstract}</p>
            <button
              type="button"
              onClick={() => setActiveArticle(art)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300 pt-1"
            >
              <BookOpen className="h-4 w-4" /> Read Full Paper
            </button>
          </article>
        ))}
      </div>

      {activeArticle && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="tech-card max-w-3xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="font-mono text-xs text-cyan-400">{activeArticle.publishedOn}</div>
                <h2 className="text-2xl font-bold text-white mt-1">{activeArticle.title}</h2>
                <div className="text-xs font-mono text-slate-400 mt-1">{activeArticle.authors.join(' • ')}</div>
              </div>
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                className="p-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="rounded-lg bg-[#0B0F14] border border-slate-800 p-4 text-sm text-slate-300">
              <div className="font-mono text-xs uppercase text-cyan-400 mb-1">Abstract</div>
              {activeArticle.abstract}
            </div>
            <div className="space-y-4">
              {((activeArticle.body as { sections?: Array<{ heading: string; content: string }> })?.sections ?? []).map(
                (sec) => (
                  <div key={sec.heading} className="space-y-1">
                    <h3 className="text-base font-semibold text-white">{sec.heading}</h3>
                    <p className="text-sm text-slate-300 leading-relaxed">{sec.content}</p>
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
