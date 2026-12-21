import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Cpu, Menu, Shield, X } from 'lucide-react';
import { api } from '../lib/api';

interface NavLinkItem {
  label: string;
  path: string;
}

const DEFAULT_LINKS: NavLinkItem[] = [
  { label: 'Technologies', path: '/technologies' },
  { label: 'Aerospace', path: '/aerospace' },
  { label: 'Drones', path: '/drones' },
  { label: 'Projects', path: '/projects' },
  { label: 'Products', path: '/products' },
  { label: 'Research', path: '/research' },
  { label: 'About', path: '/about' },
  { label: 'Contact', path: '/contact' },
];

export const PublicLayout: React.FC = () => {
  const [links, setLinks] = useState<NavLinkItem[]>(DEFAULT_LINKS);
  const [footerNote, setFooterNote] = useState(
    'TechToVate Aerospace & Autonomous Engineering Lab • In-Memory Reference Build'
  );
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    api
      .getContent('navigation', 'main-nav')
      .then((nav) => {
        const body = nav.body as { headerLinks?: NavLinkItem[]; footerNote?: string };
        if (Array.isArray(body.headerLinks) && body.headerLinks.length > 0) {
          setLinks(body.headerLinks);
        }
        if (body.footerNote) {
          setFooterNote(body.footerNote);
        }
      })
      .catch(() => {
        // Keep defaults if unavailable
      });
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0F14] text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0B0F14]/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="h-9 w-9 rounded-lg bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-400 group-hover:bg-cyan-500/25 transition">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <div className="font-semibold tracking-wider text-sm text-white">TECHTOVATE</div>
              <div className="font-mono text-[10px] tracking-widest text-cyan-400 uppercase">
                Engineering Beyond Boundaries
              </div>
            </div>
          </Link>

          <nav className="hidden lg:flex items-center gap-1" aria-label="Main navigation">
            {links.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) =>
                  `px-3 py-1.5 rounded-md text-sm font-medium transition ${
                    isActive
                      ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/admin"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300 transition"
            >
              <Shield className="h-3.5 w-3.5 text-cyan-400" />
              Admin CMS
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="lg:hidden p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white"
              aria-label="Toggle menu"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="lg:hidden border-t border-slate-800 bg-[#0B0F14] px-4 py-3 space-y-1">
            {links.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `block px-3 py-2 rounded-md text-sm ${
                    isActive ? 'bg-cyan-500/15 text-cyan-300' : 'text-slate-300 hover:bg-slate-800/60'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            <Link
              to="/admin"
              onClick={() => setMobileOpen(false)}
              className="block px-3 py-2 rounded-md text-sm text-cyan-400 font-medium"
            >
              Admin CMS Console
            </Link>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-800/80 bg-[#080B0F] py-10 mt-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <div className="font-semibold text-white tracking-wider text-sm">TECHTOVATE PLATFORM</div>
            <p className="text-xs text-slate-400 mt-1">{footerNote}</p>
          </div>
          <div className="flex flex-wrap gap-4 text-xs text-slate-400">
            <Link to="/technologies" className="hover:text-cyan-400">Technologies</Link>
            <Link to="/drones#configurator" className="hover:text-cyan-400">Drone Configurator</Link>
            <Link to="/projects" className="hover:text-cyan-400">Projects</Link>
            <Link to="/research" className="hover:text-cyan-400">Research</Link>
            <Link to="/contact" className="hover:text-cyan-400">Contact</Link>
            <Link to="/admin/login" className="hover:text-cyan-400">Staff Login</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
