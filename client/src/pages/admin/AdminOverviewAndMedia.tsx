import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, FileCheck, Mail, Trash2, Upload, XCircle } from 'lucide-react';
import { ContentStatusBadge } from '../../components/StatusBadges';
import { api } from '../../lib/api';
import { type MediaDTO } from '../../types/api';
import { useAdminAuth } from './AdminAuthContext';

interface OverviewData {
  counts: Record<string, number>;
  reviewQueue: Array<{ id: string; type: string; title: string; status: 'in_review'; version: number; updatedAt: string }>;
  recentItems: Array<{ id: string; type: string; title: string; status: 'draft' | 'in_review' | 'published' | 'archived'; version: number; updatedAt: string }>;
}

export const AdminOverviewModule: React.FC = () => {
  const { hasPermission } = useAdminAuth();
  const [data, setData] = useState<OverviewData | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = () => {
    api.adminGet<OverviewData>('/overview').then(setData);
  };

  useEffect(() => {
    load();
  }, []);

  const handlePublish = async (id: string, version: number) => {
    setFeedback(null);
    try {
      await api.adminPost(`/content/${id}/publish`, { expectedVersion: version, reviewerNote: 'Approved from Overview Queue' });
      setFeedback('Item published atomically and public cache invalidated.');
      load();
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  const handleRequestChanges = async (id: string, version: number) => {
    const note = window.prompt('Enter required reviewer note for requested changes:');
    if (!note) return;
    try {
      await api.adminPost(`/content/${id}/request-changes`, { expectedVersion: version, note });
      setFeedback('Returned to draft with reviewer note.');
      load();
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  if (!data) return <div className="font-mono text-sm text-slate-400">Loading platform overview...</div>;

  const cards = [
    { label: 'Published Items', value: data.counts.publishedTotal, icon: FileCheck, color: 'text-emerald-400' },
    { label: 'In Review Queue', value: data.counts.inReviewTotal, icon: Clock, color: 'text-amber-400' },
    { label: 'Active Drafts', value: data.counts.draftsTotal, icon: CheckCircle2, color: 'text-cyan-400' },
    { label: 'New Enquiries', value: data.counts.newEnquiries, icon: Mail, color: 'text-sky-400' },
    { label: 'Media Assets', value: data.counts.mediaTotal, icon: Upload, color: 'text-indigo-400' },
    { label: 'Outbox Dead-Letter', value: data.counts.outboxDeadLetter, icon: XCircle, color: 'text-rose-400' },
  ];

  return (
    <div className="space-y-8">
      <div>
        <div className="font-mono text-xs text-cyan-400 uppercase">Operations Dashboard</div>
        <h1 className="text-2xl font-bold text-white mt-1">Platform Overview & Review Queue</h1>
      </div>

      {feedback && (
        <div className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 p-3 text-xs text-cyan-200">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="tech-card p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono text-slate-400 uppercase">{c.label}</span>
                <Icon className={`h-4 w-4 ${c.color}`} />
              </div>
              <div className="text-2xl font-bold font-mono text-white mt-2">{c.value}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="tech-card p-5 space-y-4">
          <h2 className="text-base font-semibold text-white">Pending Review Queue ({data.reviewQueue.length})</h2>
          {data.reviewQueue.length === 0 ? (
            <p className="text-xs text-slate-400">No items awaiting review.</p>
          ) : (
            <div className="space-y-3">
              {data.reviewQueue.map((item) => (
                <div key={item.id} className="rounded-lg bg-[#0B0F14] border border-slate-800 p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] text-cyan-400 uppercase">{item.type} • v{item.version}</span>
                    <ContentStatusBadge status={item.status} />
                  </div>
                  <div className="text-sm font-medium text-white">{item.title}</div>
                  <div className="flex gap-2 pt-1">
                    {hasPermission('CONTENT_PUBLISH') && (
                      <button
                        type="button"
                        onClick={() => handlePublish(item.id, item.version)}
                        className="rounded bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-500/30"
                      >
                        Approve & Publish
                      </button>
                    )}
                    {hasPermission('CONTENT_REVIEW') && (
                      <button
                        type="button"
                        onClick={() => handleRequestChanges(item.id, item.version)}
                        className="rounded bg-amber-500/20 border border-amber-500/40 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-500/30"
                      >
                        Request Changes
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="tech-card p-5 space-y-4">
          <h2 className="text-base font-semibold text-white">Recent Content Activity</h2>
          <div className="divide-y divide-slate-800">
            {data.recentItems.map((item) => (
              <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm text-white truncate">{item.title}</div>
                  <div className="font-mono text-[11px] text-slate-400">
                    {item.type} • v{item.version} • {item.updatedAt.slice(0, 10)}
                  </div>
                </div>
                <ContentStatusBadge status={item.status} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const AdminMediaModule: React.FC = () => {
  const { hasPermission } = useAdminAuth();
  const [items, setItems] = useState<MediaDTO[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [altText, setAltText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = () => {
    api.adminGet<{ items: MediaDTO[] }>('/media').then((r) => setItems(r.items));
  };

  useEffect(() => {
    load();
  }, []);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setError(null);
    setSuccess(null);
    try {
      await api.uploadMedia(file, altText);
      setSuccess(`Uploaded '${file.name}' after magic-byte signature verification.`);
      setFile(null);
      setAltText('');
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    setSuccess(null);
    try {
      await api.adminDelete(`/media/${id}`);
      setSuccess('Media asset deleted.');
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="font-mono text-xs text-cyan-400 uppercase">Media Storage</div>
        <h1 className="text-2xl font-bold text-white mt-1">Media Library</h1>
        <p className="text-xs text-slate-400 mt-1">
          Enforces magic-byte inspection (PNG/JPEG/WEBP/SVG), 5MB cap, alt-text requirement, and blocks deletion of published references.
        </p>
      </div>

      {error && <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>}
      {success && <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">{success}</div>}

      {hasPermission('MEDIA_UPLOAD') && (
        <form onSubmit={handleUpload} className="tech-card p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs font-mono text-slate-400 mb-1">IMAGE FILE (PNG/JPG/WEBP/SVG)</label>
            <input
              required
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="w-full text-xs text-slate-300"
            />
          </div>
          <div>
            <label className="block text-xs font-mono text-slate-400 mb-1">ACCESSIBLE ALT TEXT *</label>
            <input
              required
              placeholder="Describe the engineering diagram..."
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold py-2 px-4 text-sm"
          >
            <Upload className="h-4 w-4" /> Upload Asset
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {items.map((m) => (
          <div key={m.id} className="tech-card overflow-hidden flex flex-col">
            <img src={m.publicUrl} alt={m.altText} className="h-40 w-full object-cover border-b border-slate-800 bg-[#0B0F14]" />
            <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
              <div>
                <div className="font-mono text-xs text-cyan-400 truncate">{m.originalName}</div>
                <div className="text-xs text-slate-300 mt-1">{m.altText}</div>
                <div className="font-mono text-[10px] text-slate-500 mt-2">
                  ID: {m.id} • {(m.sizeBytes / 1024).toFixed(1)} KB • Refs: {m.refCount ?? 0}
                </div>
              </div>
              {hasPermission('MEDIA_DELETE') && (
                <button
                  type="button"
                  onClick={() => handleDelete(m.id)}
                  className="inline-flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300 pt-2"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete Asset
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
