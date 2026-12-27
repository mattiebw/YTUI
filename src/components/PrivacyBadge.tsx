import { EyeOff, Globe, Lock } from 'lucide-react';
import type { PrivacyStatus } from '../types';

export const PRIVACY_META: Record<
  PrivacyStatus,
  { label: string; badgeClass: string; icon: typeof Globe }
> = {
  public: {
    label: 'Public',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    icon: Globe,
  },
  unlisted: {
    label: 'Unlisted',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    icon: EyeOff,
  },
  private: {
    label: 'Private',
    badgeClass: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
    icon: Lock,
  },
};

export function PrivacyBadge({ status }: { status: PrivacyStatus }) {
  const meta = PRIVACY_META[status] || PRIVACY_META.private;
  const Icon = meta.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}
    >
      <Icon className="w-3 h-3" />
      {meta.label}
    </span>
  );
}
