import React from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  BookOpen,
  Building2,
  Compass,
  Cpu,
  ExternalLink,
  FolderKanban,
  Home,
  Image,
  Key,
  Layers,
  LogOut,
  Package,
  Plane,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAdminAuth } from './AdminAuthContext';

export const ADMIN_NAV_ITEMS = [
  { label: 'Overview', to: '/admin', end: true, icon: Activity, perm: 'CONTENT_READ' },
  { label: 'Media Library', to: '/admin/media', icon: Image, perm: 'CONTENT_READ' },
  { label: 'Homepage', to: '/admin/homepage', icon: Home, perm: 'CONTENT_READ' },
  { label: 'Domains', to: '/admin/domains', icon: Layers, perm: 'CONTENT_READ' },
  { label: 'Aerospace', to: '/admin/aerospace', icon: Plane, perm: 'CONTENT_READ' },
  { label: 'Drones & Configurator', to: '/admin/drones', icon: Cpu, perm: 'CONTENT_READ' },
  { label: 'Projects', to: '/admin/projects', icon: FolderKanban, perm: 'CONTENT_READ' },
  { label: 'Products', to: '/admin/products', icon: Package, perm: 'CONTENT_READ' },
  { label: 'Research', to: '/admin/research', icon: BookOpen, perm: 'CONTENT_READ' },
  { label: 'Navigation', to: '/admin/navigation', icon: Compass, perm: 'CONTENT_READ' },
  { label: 'Company / Contact', to: '/admin/company', icon: Building2, perm: 'CONTENT_READ' },
  { label: 'Users', to: '/admin/users', icon: Users, perm: 'USER_MANAGE' },
  { label: 'Roles / Permissions', to: '/admin/roles', icon: Key, perm: 'ROLE_MANAGE' },
  { label: 'Settings & Outbox', to: '/admin/settings', icon: Settings, perm: 'SETTINGS_MANAGE' },
  { label: 'Audit Log', to: '/admin/audit', icon: ShieldCheck, perm: 'AUDIT_READ' },
];

export const AdminShell: React.FC = () => {
  const { user, hasPermission, logout } = useAdminAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login');
  };

  return (
    <div className="min-h-screen bg-[#0B0F14] text-slate-100 flex">
      {/* Sidebar */}
      <aside className="w-64 shrink-0 border-r border-slate-800 bg-[#080B0F] flex flex-col">
        <div className="p-4 border-b border-slate-800">
          <div className="font-semibold text-sm tracking-wider text-white">TECHTOVATE CMS</div>
          <div className="font-mono text-[10px] text-cyan-400 uppercase mt-0.5">
            In-Memory RBAC Console
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {ADMIN_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const allowed = hasPermission(item.perm);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition ${
                    isActive
                      ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                      : allowed
                      ? 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                      : 'text-slate-600 hover:bg-slate-900/50'
                  }`
                }
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {!allowed && <span className="font-mono text-[9px] text-slate-600">LOCK</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-3">
          <div className="rounded-lg bg-[#111722] border border-slate-800 p-2.5">
            <div className="text-xs font-medium text-white truncate">{user?.displayName}</div>
            <div className="font-mono text-[10px] text-cyan-400 truncate">{user?.roles.join(', ')}</div>
            <div className="font-mono text-[10px] text-slate-500 mt-1">
              {user?.permissions.length ?? 0} permission(s)
            </div>
          </div>
          <div className="flex gap-2">
            <Link
              to="/"
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 py-1.5 text-xs text-slate-300 hover:text-white"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Public
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 overflow-y-auto p-6 lg:p-8">
        <Outlet />
      </main>
    </div>
  );
};
