import React, { useEffect, useState } from 'react';
import { Building2, CheckCircle2, Mail, MapPin, Phone, Send } from 'lucide-react';
import { api } from '../../lib/api';
import { type PublicContentDTO } from '../../types/api';

export const AboutPage: React.FC = () => {
  const [about, setAbout] = useState<PublicContentDTO | null>(null);

  useEffect(() => {
    api.getContent('about', 'company-overview').then(setAbout).catch(() => {});
  }, []);

  const body = (about?.body ?? {}) as {
    foundedYear?: number;
    headquarters?: string;
    missionStatement?: string;
    leadership?: Array<{ name: string; role: string; focus: string }>;
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 space-y-12">
      <div className="space-y-4">
        <div className="font-mono text-xs uppercase tracking-wider text-cyan-400">Company & Mission</div>
        <h1 className="text-3xl sm:text-4xl font-bold text-white">{about?.title || 'About TechToVate Engineering'}</h1>
        <p className="text-base text-slate-300 max-w-3xl leading-relaxed">
          {body.missionStatement || about?.summary}
        </p>
        <div className="flex flex-wrap gap-4 pt-2 text-xs font-mono text-slate-400">
          {body.foundedYear && <span>Founded: {body.foundedYear}</span>}
          {body.headquarters && <span>HQ: {body.headquarters}</span>}
        </div>
      </div>

      <section className="space-y-4">
        <h2 className="text-2xl font-bold text-white">Engineering Leadership</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {(body.leadership ?? []).map((leader) => (
            <div key={leader.name} className="tech-card p-6 space-y-2">
              <div className="font-mono text-xs text-cyan-400">{leader.role}</div>
              <h3 className="text-lg font-semibold text-white">{leader.name}</h3>
              <p className="text-sm text-slate-400">{leader.focus}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const [about, setAbout] = useState<PublicContentDTO | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [organization, setOrganization] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<{ id: string; reference: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getContent('about', 'company-overview').then(setAbout).catch(() => {});
  }, []);

  const contactInfo = ((about?.body as { contactInfo?: Record<string, string> })?.contactInfo ?? {}) as Record<
    string,
    string
  >;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.submitEnquiry({
        name,
        email,
        organization: organization || undefined,
        subject,
        message,
        sourcePath: '/contact',
        honeypot,
      });
      setReceipt({ id: res.id, reference: res.reference });
      setName('');
      setEmail('');
      setOrganization('');
      setSubject('');
      setMessage('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
      <div className="lg:col-span-5 space-y-6">
        <div>
          <div className="font-mono text-xs uppercase tracking-wider text-cyan-400">Collaboration & Enquiries</div>
          <h1 className="text-3xl font-bold text-white mt-1">Contact TechToVate</h1>
          <p className="text-sm text-slate-400 mt-2">
            Submit technical enquiries, research collaboration proposals, or custom aerospace integration requests.
          </p>
        </div>

        <div className="tech-card p-6 space-y-4 text-sm text-slate-300">
          <div className="flex items-start gap-3">
            <Mail className="h-4 w-4 text-cyan-400 mt-1" />
            <div>
              <div className="text-xs font-mono text-slate-400">EMAIL</div>
              <div>{contactInfo.email || 'engineering@techtovate.com'}</div>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Phone className="h-4 w-4 text-cyan-400 mt-1" />
            <div>
              <div className="text-xs font-mono text-slate-400">DIRECT LINE</div>
              <div>{contactInfo.phone || '+91 (80) 4120-8900'}</div>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <MapPin className="h-4 w-4 text-cyan-400 mt-1" />
            <div>
              <div className="text-xs font-mono text-slate-400">LAB FACILITY</div>
              <div>{contactInfo.address || 'Aerospace SEZ, Devanahalli, Bengaluru'}</div>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Building2 className="h-4 w-4 text-cyan-400 mt-1" />
            <div>
              <div className="text-xs font-mono text-slate-400">HOURS</div>
              <div>{contactInfo.officeHours || 'Mon–Fri, 09:00–18:30 IST'}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="lg:col-span-7">
        <form onSubmit={handleSubmit} className="tech-card p-6 space-y-4">
          <h2 className="text-xl font-semibold text-white">Send Engineering Enquiry</h2>

          {receipt && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200 flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Enquiry Persisted & Queued</div>
                <div className="font-mono text-xs mt-1">Reference ID: {receipt.reference}</div>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            className="hidden"
            aria-hidden="true"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-mono text-slate-400 mb-1">NAME *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-mono text-slate-400 mb-1">EMAIL *</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-mono text-slate-400 mb-1">ORGANIZATION</label>
            <input
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-mono text-slate-400 mb-1">SUBJECT *</label>
            <input
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-mono text-slate-400 mb-1">TECHNICAL MESSAGE *</label>
            <textarea
              required
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold px-5 py-2.5 text-sm transition disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Submitting...' : 'Submit Enquiry'}
          </button>
        </form>
      </div>
    </div>
  );
};
