import {
  type AuthUser,
  type CompatibilityResult,
  type ConfigOption,
  type ConfiguratorCategory,
  type ConfiguratorSelection,
  type DomainCategory,
  type MediaDTO,
  type Page,
  type ProductDTO,
  type ProjectDTO,
  type PublicContentDTO,
  type ResearchDTO,
} from '../types/api';

const TOKEN_KEY = 'ttv_access_token';
const CSRF_KEY = 'ttv_csrf_token';
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthTokens(accessToken: string, csrfToken: string): void {
  localStorage.setItem(TOKEN_KEY, accessToken);
  localStorage.setItem(CSRF_KEY, csrfToken);
}

export function clearAuthTokens(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(CSRF_KEY);
}

function getCookieValue(name: string): string | null {
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getStoredToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const csrf = localStorage.getItem(CSRF_KEY) || getCookieValue('ttv_csrf');
  if (csrf && !headers.has('x-csrf-token')) {
    headers.set('x-csrf-token', csrf);
  }
  if (!(init.body instanceof FormData) && init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    let payload: { error?: { code?: string; message?: string; details?: unknown } } = {};
    try {
      payload = await res.json();
    } catch {
      // ignore non-json
    }
    throw new ApiClientError(
      res.status,
      payload.error?.code || 'HTTP_ERROR',
      payload.error?.message || `Request failed with status ${res.status}`,
      payload.error?.details
    );
  }

  return res.json() as Promise<T>;
}

export const api = {
  // Public
  getContent: (type: string, slug: string) =>
    request<PublicContentDTO>(`/api/public/content/${encodeURIComponent(type)}/${encodeURIComponent(slug)}`),

  getDomains: () => request<{ items: DomainCategory[] }>('/api/public/domains'),

  getProjects: (params: Record<string, string | number | boolean | undefined> = {}) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') q.set(k, String(v));
    }
    return request<Page<ProjectDTO>>(`/api/public/projects?${q.toString()}`);
  },

  getProject: (slug: string) => request<ProjectDTO>(`/api/public/projects/${encodeURIComponent(slug)}`),

  getProducts: (params: Record<string, string | number | boolean | undefined> = {}) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') q.set(k, String(v));
    }
    return request<Page<ProductDTO>>(`/api/public/products?${q.toString()}`);
  },

  getResearch: (params: Record<string, string | number | undefined> = {}) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') q.set(k, String(v));
    }
    return request<Page<ResearchDTO>>(`/api/public/research?${q.toString()}`);
  },

  submitEnquiry: (body: {
    name: string;
    email: string;
    organization?: string;
    subject: string;
    message: string;
    sourcePath?: string;
    honeypot?: string;
  }) => request<{ id: string; reference: string; status: string; createdAt: string }>('/api/public/enquiries', {
    method: 'POST',
    body: JSON.stringify(body),
  }),

  // Configurator
  getConfiguratorOptions: () =>
    request<{
      ruleEngineVersion: string;
      categories: Record<ConfiguratorCategory, ConfigOption[]>;
      rulesCount: number;
    }>('/api/public/configurator/options'),

  evaluateConfiguration: (selection: ConfiguratorSelection) =>
    request<{ result: CompatibilityResult; sessionId: string }>('/api/public/configurator/evaluate', {
      method: 'POST',
      body: JSON.stringify(selection),
    }),

  submitConfiguratorEnquiry: (payload: {
    selection: ConfiguratorSelection;
    contact: {
      name: string;
      email: string;
      organization?: string;
      notes?: string;
      consentAccepted: boolean;
      honeypot?: string;
    };
  }) =>
    request<{ receipt: { id: string; reference: string }; evaluation: CompatibilityResult }>(
      '/api/public/configurator/enquiries',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  // Auth
  login: (email: string, password: string) =>
    request<{ accessToken: string; csrfToken: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  me: () => request<{ user: AuthUser }>('/api/auth/me'),

  getGoogleAuthStatus: () =>
    request<{ enabled: boolean; gmailUserConfigured: boolean; gmailSmtpReady: boolean }>(
      '/api/auth/google/status'
    ),

  // Admin
  adminGet: <T>(path: string) => request<T>(`/api/admin${path}`),

  adminPost: <T>(path: string, body?: unknown) =>
    request<T>(`/api/admin${path}`, {
      method: 'POST',
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    }),

  adminPatch: <T>(path: string, body: unknown) =>
    request<T>(`/api/admin${path}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  adminDelete: <T>(path: string) =>
    request<T>(`/api/admin${path}`, {
      method: 'DELETE',
    }),

  uploadMedia: (file: File, altText: string) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('altText', altText);
    return request<MediaDTO>('/api/admin/media', {
      method: 'POST',
      body: fd,
    });
  },
};
