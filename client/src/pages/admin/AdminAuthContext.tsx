import React, { createContext, useContext, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, KeyRound, Mail, Shield } from 'lucide-react';
import { api, clearAuthTokens, setAuthTokens } from '../../lib/api';
import { type AuthUser } from '../../types/api';

interface AdminAuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  hasPermission: (perm: string) => boolean;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue>({
  user: null,
  loading: true,
  hasPermission: () => false,
  refreshUser: async () => {},
  logout: async () => {},
});

export const useAdminAuth = () => useContext(AdminAuthContext);

export const AdminAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = async () => {
    try {
      const res = await api.me();
      setUser(res.user);
    } catch {
      clearAuthTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshUser();
  }, []);

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    clearAuthTokens();
    setUser(null);
  };

  const hasPermission = (perm: string) => Boolean(user?.permissions?.includes(perm));

  return (
    <AdminAuthContext.Provider value={{ user, loading, hasPermission, refreshUser, logout }}>
      {children}
    </AdminAuthContext.Provider>
  );
};

export const RequireAdminAuth: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAdminAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0F14] flex items-center justify-center font-mono text-sm text-cyan-400">
        Verifying session & RBAC claims...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/admin/login" replace />;
  }
  return <>{children}</>;
};

const DEMO_ACCOUNTS = [
  { label: 'Administrator', email: 'admin@techtovate.com', pass: 'Admin@12345!' },
  { label: 'Reviewer', email: 'reviewer@techtovate.com', pass: 'Review@12345!' },
  { label: 'Editor', email: 'editor@techtovate.com', pass: 'Editor@12345!' },
];

export const AdminLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, refreshUser } = useAdminAuth();
  const [email, setEmail] = useState('admin@techtovate.com');
  const [password, setPassword] = useState('Admin@12345!');
  const [error, setError] = useState<string | null>(searchParams.get('error'));
  const [submitting, setSubmitting] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);

  useEffect(() => {
    const queryErr = searchParams.get('error');
    if (queryErr) setError(queryErr);
  }, [searchParams]);

  useEffect(() => {
    void api
      .getGoogleAuthStatus()
      .then((s) => setGoogleEnabled(s.enabled))
      .catch(() => setGoogleEnabled(false));
  }, []);

  if (user) {
    return <Navigate to="/admin" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.login(email, password);
      setAuthTokens(res.accessToken, res.csrfToken);
      await refreshUser();
      navigate('/admin', { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0F14] blueprint-grid flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <Link to="/" className="inline-flex items-center gap-2 text-xs font-mono text-slate-400 hover:text-cyan-400">
          <ArrowLeft className="h-4 w-4" /> Return to Public Website
        </Link>

        <form onSubmit={handleSubmit} className="tech-card p-7 space-y-5 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">TechToVate CMS Console</h1>
              <p className="text-xs text-slate-400">RBAC-Protected Authoring & Operations</p>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-mono text-slate-400 mb-1">EMAIL</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-mono text-slate-400 mb-1">PASSWORD</label>
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold py-2.5 text-sm transition disabled:opacity-50"
          >
            <KeyRound className="h-4 w-4" />
            {submitting ? 'Authenticating...' : 'Sign In to CMS'}
          </button>

          {googleEnabled && (
            <>
              <div className="relative flex items-center gap-2 text-[10px] font-mono uppercase text-slate-500">
                <div className="h-px flex-1 bg-slate-800" />
                <span>or</span>
                <div className="h-px flex-1 bg-slate-800" />
              </div>
              <a
                href="/api/auth/google"
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 hover:border-cyan-400 hover:text-cyan-300 text-slate-100 font-semibold py-2.5 text-sm transition"
              >
                <Mail className="h-4 w-4 text-cyan-400" />
                Continue with Gmail / Google
              </a>
            </>
          )}

          <div className="pt-3 border-t border-slate-800 space-y-2">
            <div className="text-[11px] font-mono text-slate-400 uppercase">Seeded Role Presets</div>
            <div className="grid grid-cols-3 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.label}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword(acc.pass);
                  }}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-mono text-slate-300 hover:border-cyan-400 hover:text-cyan-300 transition"
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
