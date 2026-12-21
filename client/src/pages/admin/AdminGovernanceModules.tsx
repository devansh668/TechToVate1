import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { api } from '../../lib/api';
import { useAdminAuth } from './AdminAuthContext';

export const AdminUsersModule: React.FC = () => {
  const { hasPermission } = useAdminAuth();
  const [users, setUsers] = useState<Array<{ id: string; email: string; displayName: string; status: string; roles: string[]; roleIds: string[] }>>([]);
  const [roles, setRoles] = useState<Array<{ id: string; name: string }>>([]);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [roleId, setRoleId] = useState('role-editor');
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    Promise.all([
      api.adminGet<{ items: typeof users }>('/users'),
      api.adminGet<{ roles: typeof roles }>('/roles').catch(() => ({ roles: [] })),
    ]).then(([u, r]) => {
      setUsers(u.items);
      if (r.roles.length > 0) setRoles(r.roles);
    });
  };

  useEffect(() => {
    if (hasPermission('USER_MANAGE')) load();
  }, []);

  if (!hasPermission('USER_MANAGE')) {
    return <ForbiddenCard permission="USER_MANAGE" />;
  }

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.adminPost('/users', { email, displayName, password, roleIds: [roleId] });
      setEmail('');
      setDisplayName('');
      setPassword('');
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const toggleStatus = async (u: typeof users[number]) => {
    await api.adminPatch(`/users/${u.id}`, { status: u.status === 'active' ? 'disabled' : 'active' });
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="font-mono text-xs text-cyan-400 uppercase">Identity Management</div>
        <h1 className="text-2xl font-bold text-white mt-1">CMS Users & Accounts</h1>
      </div>
      {error && <div className="rounded border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>}

      <form onSubmit={createUser} className="tech-card p-5 grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
        <input required type="email" placeholder="user@techtovate.com" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white" />
        <input required placeholder="Display Name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white" />
        <input required type="password" placeholder="Password (8+ chars)" value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white" />
        <select value={roleId} onChange={(e) => setRoleId(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white">
          {(roles.length ? roles : [
            { id: 'role-editor', name: 'Editor' },
            { id: 'role-reviewer', name: 'Reviewer' },
            { id: 'role-admin', name: 'Administrator' },
          ]).map((r) => (
            <option key={r.id} value={r.id}>{r.name}</option>
          ))}
        </select>
        <button type="submit" className="rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold py-2 text-sm">
          Create User
        </button>
      </form>

      <div className="tech-card divide-y divide-slate-800">
        {users.map((u) => (
          <div key={u.id} className="p-4 flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-white">{u.displayName}</div>
              <div className="font-mono text-xs text-slate-400">{u.email} • Roles: {u.roles.join(', ')}</div>
            </div>
            <button
              type="button"
              onClick={() => toggleStatus(u)}
              className={`px-3 py-1 rounded text-xs font-mono border ${
                u.status === 'active'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
              }`}
            >
              {u.status.toUpperCase()}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const AdminRolesModule: React.FC = () => {
  const { hasPermission } = useAdminAuth();
  const [roles, setRoles] = useState<Array<{ id: string; name: string; description: string; permissions: string[] }>>([]);
  const [permissions, setPermissions] = useState<Array<{ id: string; code: string; description: string }>>([]);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const load = () => {
    api.adminGet<{ roles: typeof roles; permissions: typeof permissions }>('/roles').then((d) => {
      setRoles(d.roles);
      setPermissions(d.permissions);
    });
  };

  useEffect(() => {
    if (hasPermission('ROLE_MANAGE')) load();
  }, []);

  if (!hasPermission('ROLE_MANAGE')) {
    return <ForbiddenCard permission="ROLE_MANAGE" />;
  }

  const togglePerm = async (role: typeof roles[number], code: string) => {
    setSavedMsg(null);
    const has = role.permissions.includes(code);
    const nextPerms = has ? role.permissions.filter((p) => p !== code) : [...role.permissions, code];
    await api.adminPatch(`/roles/${role.id}`, { permissions: nextPerms });
    setSavedMsg(`Updated permissions for role '${role.name}'.`);
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="font-mono text-xs text-cyan-400 uppercase">RBAC Authorization Matrix</div>
        <h1 className="text-2xl font-bold text-white mt-1">Roles & Fine-Grained Permissions</h1>
      </div>
      {savedMsg && <div className="rounded border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">{savedMsg}</div>}

      <div className="space-y-4">
        {roles.map((r) => (
          <div key={r.id} className="tech-card p-5 space-y-3">
            <div>
              <div className="text-lg font-semibold text-white">{r.name}</div>
              <div className="text-xs text-slate-400">{r.description}</div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {permissions.map((p) => {
                const checked = r.permissions.includes(p.code);
                return (
                  <label
                    key={p.id}
                    className={`flex items-start gap-2 rounded-lg border p-2.5 text-xs cursor-pointer ${
                      checked ? 'border-cyan-500/40 bg-cyan-500/10 text-white' : 'border-slate-800 bg-[#0B0F14] text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePerm(r, p.code)}
                      className="mt-0.5 accent-cyan-400"
                    />
                    <div>
                      <div className="font-mono text-[11px]">{p.code}</div>
                      <div className="text-[11px] text-slate-400">{p.description}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const AdminSettingsAndOutboxModule: React.FC = () => {
  const { hasPermission } = useAdminAuth();
  const [settings, setSettings] = useState<Record<string, unknown> | null>(null);
  const [outbox, setOutbox] = useState<Array<{ id: string; eventType: string; status: string; attempts: number; maxAttempts: number; lastError: string | null; messageId: string | null; idempotencyKey: string }>>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => {
    api.adminGet<Record<string, unknown>>('/settings').then(setSettings);
    api.adminGet<{ items: typeof outbox }>('/outbox').then((r) => setOutbox(r.items));
  };

  useEffect(() => {
    if (hasPermission('SETTINGS_MANAGE')) load();
  }, []);

  if (!hasPermission('SETTINGS_MANAGE')) {
    return <ForbiddenCard permission="SETTINGS_MANAGE" />;
  }

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const updated = await api.adminPatch<Record<string, unknown>>('/settings', settings);
    setSettings(updated);
    setMsg('Platform settings updated.');
  };

  const replayOutbox = async (id: string) => {
    await api.adminPost(`/outbox/${id}/replay`);
    setMsg(`Replayed outbox event ${id}.`);
    load();
  };

  return (
    <div className="space-y-8">
      <div>
        <div className="font-mono text-xs text-cyan-400 uppercase">System Configuration & Reliability</div>
        <h1 className="text-2xl font-bold text-white mt-1">Platform Settings & Async Outbox</h1>
      </div>
      {msg && <div className="rounded border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">{msg}</div>}

      {settings && (
        <form onSubmit={saveSettings} className="tech-card p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-mono text-slate-400 mb-1">SITE TITLE</label>
            <input
              value={String(settings.siteTitle ?? '')}
              onChange={(e) => setSettings({ ...settings, siteTitle: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-mono text-slate-400 mb-1">TAGLINE</label>
            <input
              value={String(settings.tagline ?? '')}
              onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-mono text-slate-400 mb-1">ENQUIRY NOTIFICATION EMAIL</label>
            <input
              value={String(settings.enquiryNotificationEmail ?? '')}
              onChange={(e) => setSettings({ ...settings, enquiryNotificationEmail: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white"
            />
          </div>
          <div className="flex items-center gap-6 pt-5">
            <label className="flex items-center gap-2 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={Boolean(settings.configuratorEnabled)}
                onChange={(e) => setSettings({ ...settings, configuratorEnabled: e.target.checked })}
                className="accent-cyan-400"
              />
              Configurator Enabled
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={Boolean(settings.maintenanceMode)}
                onChange={(e) => setSettings({ ...settings, maintenanceMode: e.target.checked })}
                className="accent-cyan-400"
              />
              Maintenance Mode
            </label>
          </div>
          <button type="submit" className="md:col-span-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold py-2 text-sm">
            Save Settings
          </button>
        </form>
      )}

      <div className="tech-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">Notification Outbox Queue ({outbox.length})</h2>
          <button type="button" onClick={load} className="text-xs font-mono text-cyan-400 inline-flex items-center gap-1">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
        <div className="space-y-2">
          {outbox.map((ev) => (
            <div key={ev.id} className="rounded-lg bg-[#0B0F14] border border-slate-800 p-3 flex items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-mono text-cyan-400">
                  {ev.eventType} • {ev.status.toUpperCase()} ({ev.attempts}/{ev.maxAttempts} attempts)
                </div>
                <div className="text-slate-400 font-mono mt-0.5">
                  Key: {ev.idempotencyKey} {ev.messageId ? `• Msg: ${ev.messageId}` : ''} {ev.lastError ? `• Err: ${ev.lastError}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => replayOutbox(ev.id)}
                className="px-2.5 py-1 rounded border border-cyan-500/40 bg-cyan-500/10 text-cyan-300 font-mono"
              >
                Replay
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const AdminAuditLogModule: React.FC = () => {
  const { hasPermission } = useAdminAuth();
  const [events, setEvents] = useState<Array<{ id: string; actorId: string | null; action: string; entityType: string; entityId: string; requestId: string; createdAt: string; afterData: unknown }>>([]);
  const [entityType, setEntityType] = useState('');

  const load = () => {
    const q = entityType ? `?entityType=${encodeURIComponent(entityType)}` : '';
    api.adminGet<{ items: typeof events }>(`/audit${q}`).then((r) => setEvents(r.items));
  };

  useEffect(() => {
    if (hasPermission('AUDIT_READ')) load();
  }, [entityType]);

  if (!hasPermission('AUDIT_READ')) {
    return <ForbiddenCard permission="AUDIT_READ" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="font-mono text-xs text-cyan-400 uppercase">Immutable Compliance Trail</div>
          <h1 className="text-2xl font-bold text-white mt-1">Audit Log</h1>
        </div>
        <select
          value={entityType}
          onChange={(e) => setEntityType(e.target.value)}
          className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white"
        >
          <option value="">All Entity Types</option>
          <option value="project">project</option>
          <option value="product">product</option>
          <option value="research">research</option>
          <option value="user">user</option>
          <option value="enquiry">enquiry</option>
          <option value="media_asset">media_asset</option>
        </select>
      </div>

      <div className="space-y-2">
        {events.map((ev) => (
          <div key={ev.id} className="tech-card p-3.5 text-xs space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono font-semibold text-cyan-300">{ev.action}</span>
              <span className="font-mono text-slate-400">{ev.createdAt}</span>
            </div>
            <div className="font-mono text-slate-400">
              Entity: {ev.entityType}/{ev.entityId} • Actor: {ev.actorId ?? 'system'} • Req: {ev.requestId}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const ForbiddenCard: React.FC<{ permission: string }> = ({ permission }) => (
  <div className="tech-card p-8 text-center space-y-2 border-rose-500/30">
    <ShieldAlert className="h-8 w-8 text-rose-400 mx-auto" />
    <h2 className="text-lg font-semibold text-white">403 — Insufficient Permissions</h2>
    <p className="text-xs text-slate-400">
      Your active role does not grant <code className="text-rose-300">{permission}</code>.
    </p>
  </div>
);
