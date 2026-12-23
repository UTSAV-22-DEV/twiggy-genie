import React from 'react';
import { Flame, ShieldCheck, ShieldAlert, Lock } from 'lucide-react';
import type { Diet, OrderStatus } from '../../types';

export const DietDot: React.FC<{ diet: Diet; jainFriendly?: boolean; showLabel?: boolean }> = ({
  diet,
  jainFriendly,
  showLabel = false,
}) => {
  const styles: Record<Diet, { border: string; dot: string; label: string; text: string }> = {
    veg: {
      border: 'border-[#1B4332]',
      dot: 'bg-[#1B4332]',
      label: jainFriendly ? 'Jain · Veg' : 'Veg',
      text: 'text-[#1B4332]',
    },
    jain: {
      border: 'border-[#2F6F4E]',
      dot: 'bg-[#2F6F4E]',
      label: 'Jain',
      text: 'text-[#2F6F4E]',
    },
    eggetarian: {
      border: 'border-[#B47B15]',
      dot: 'bg-[#B47B15]',
      label: 'Egg',
      text: 'text-[#B47B15]',
    },
    nonveg: {
      border: 'border-[#A32A2A]',
      dot: 'bg-[#A32A2A]',
      label: 'Non-veg',
      text: 'text-[#A32A2A]',
    },
  };
  const s = styles[jainFriendly && diet === 'veg' ? 'jain' : diet];
  return (
    <span className="inline-flex items-center gap-1.5 shrink-0" title={s.label}>
      <span
        className={`w-3.5 h-3.5 rounded-[3px] border ${s.border} flex items-center justify-center bg-white`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      </span>
      {showLabel && <span className={`text-[11px] font-medium ${s.text}`}>{s.label}</span>}
    </span>
  );
};

export const SpiceMeter: React.FC<{ level: 0 | 1 | 2 | 3 | 4; compact?: boolean }> = ({
  level,
  compact = false,
}) => {
  const labels = ['Mild', 'Gentle', 'Medium', 'Spicy', 'Fiery'];
  return (
    <span className="inline-flex items-center gap-0.5" title={`Spice: ${labels[level]}`}>
      {[1, 2, 3, 4].map((i) => (
        <Flame
          key={i}
          className={`w-3 h-3 ${
            i <= level ? 'text-[#C85A2B] fill-[#C85A2B]/80' : 'text-[#DDD6CA]'
          }`}
        />
      ))}
      {!compact && (
        <span className="ml-1 text-[11px] text-[#847B70] font-medium">{labels[level]}</span>
      )}
    </span>
  );
};

export const StatusPill: React.FC<{ status: OrderStatus }> = ({ status }) => {
  const map: Record<OrderStatus, { bg: string; text: string; dot: string; label: string }> = {
    PLACED: { bg: 'bg-[#F2EEE7]', text: 'text-[#59524A]', dot: 'bg-[#847B70]', label: 'Placed' },
    ACCEPTED: { bg: 'bg-[#E8F1EC]', text: 'text-[#1B4332]', dot: 'bg-[#1B4332]', label: 'Accepted' },
    PREPARING: { bg: 'bg-[#FDF5E3]', text: 'text-[#925E08]', dot: 'bg-[#B47B15]', label: 'Preparing' },
    OUT_FOR_DELIVERY: {
      bg: 'bg-[#FCEEE7]',
      text: 'text-[#B24A1F]',
      dot: 'bg-[#C85A2B]',
      label: 'On the way',
    },
    DELIVERED: { bg: 'bg-[#E8F1EC]', text: 'text-[#1B4332]', dot: 'bg-[#1B4332]', label: 'Delivered' },
    CANCELLED: { bg: 'bg-[#FBEAEA]', text: 'text-[#A32A2A]', dot: 'bg-[#A32A2A]', label: 'Cancelled' },
  };
  const s = map[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide ${s.bg} ${s.text}`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${s.dot} ${
          status === 'OUT_FOR_DELIVERY' || status === 'PREPARING' ? 'animate-pulse' : ''
        }`}
      />
      {s.label}
    </span>
  );
};

export const GuardrailChip: React.FC<{
  kind: 'safe' | 'blocked' | 'warn';
  label: string;
}> = ({ kind, label }) => {
  if (kind === 'safe') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#E8F1EC] text-[#1B4332]">
        <ShieldCheck className="w-3 h-3" />
        {label}
      </span>
    );
  }
  if (kind === 'warn') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#FDF5E3] text-[#925E08]">
        <ShieldAlert className="w-3 h-3" />
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#FBEAEA] text-[#A32A2A]">
      <Lock className="w-3 h-3" />
      {label}
    </span>
  );
};
