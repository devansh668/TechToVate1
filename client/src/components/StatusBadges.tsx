import React from 'react';
import { type ContentStatus, type ProjectStage, type RuleSeverity } from '../types/api';

export const ContentStatusBadge: React.FC<{ status: ContentStatus }> = ({ status }) => {
  const styles: Record<ContentStatus, string> = {
    published: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    in_review: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    draft: 'bg-slate-700/40 text-slate-300 border-slate-600/50',
    archived: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    deleted: 'bg-red-900/40 text-red-300 border-red-700/50',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-mono uppercase border ${styles[status]}`}>
      {status.replace('_', ' ')}
    </span>
  );
};

export const StageBadge: React.FC<{ stage: ProjectStage }> = ({ stage }) => {
  const styles: Record<ProjectStage, string> = {
    deployed: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    field_trial: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    testing: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    prototype: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    concept: 'bg-slate-700/40 text-slate-300 border-slate-600/50',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-mono uppercase border ${styles[stage]}`}>
      {stage.replace('_', ' ')}
    </span>
  );
};

export const SeverityBadge: React.FC<{ severity: RuleSeverity }> = ({ severity }) => {
  const styles: Record<RuleSeverity, string> = {
    PASS: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    WARN: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    BLOCK: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-mono font-semibold border ${styles[severity]}`}>
      {severity}
    </span>
  );
};
