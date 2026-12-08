'use client';

import React, { useState } from 'react';
import { Plus, Check, ChevronDown, ChevronUp } from 'lucide-react';

const COMMON_ADVICE = [
  'Plenty of warm fluids & hydration',
  'Avoid cold, oily & spicy food',
  'Complete full antibiotic course',
  'Rest for 2–3 days',
  'Steam inhalation twice daily',
  'Warm salt water gargle',
  'Light soft diet',
  'Review SOS if fever persists or breathlessness',
  'Maintain regular BP & sugar monitoring',
  'Take medicines strictly after meals',
];

interface QuickAdviceChipsProps {
  notes: string;
  setNotes: (val: string) => void;
  compact?: boolean;
}

export default function QuickAdviceChips({ notes, setNotes, compact = false }: QuickAdviceChipsProps) {
  const [showAll, setShowAll] = useState(false);

  const isAdviceSelected = (advice: string) => {
    return notes.toLowerCase().includes(advice.toLowerCase());
  };

  const handleToggleAdvice = (advice: string) => {
    if (isAdviceSelected(advice)) {
      const parts = notes.split('\n').filter(line => !line.toLowerCase().includes(advice.toLowerCase()));
      setNotes(parts.join('\n').trim());
    } else {
      const clean = notes.trim();
      setNotes(clean ? `${clean}\n• ${advice}` : `• ${advice}`);
    }
  };

  const list = compact && !showAll ? COMMON_ADVICE.slice(0, 4) : COMMON_ADVICE;

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1">
        {list.map(advice => {
          const selected = isAdviceSelected(advice);
          return (
            <button
              key={advice}
              type="button"
              onClick={() => handleToggleAdvice(advice)}
              className={`text-[11px] font-medium px-2 py-0.5 rounded-md border transition-colors flex items-center gap-1 cursor-pointer ${
                selected
                  ? 'bg-blue-50 text-blue-800 border-blue-300 font-semibold'
                  : 'bg-slate-100 text-slate-700 border-transparent hover:border-slate-300 hover:bg-slate-200/70'
              }`}
            >
              {selected ? <Check size={10} className="stroke-[3]" /> : <Plus size={10} className="text-slate-400" />}
              <span>{advice}</span>
            </button>
          );
        })}
        {compact && (
          <button
            type="button"
            onClick={() => setShowAll(prev => !prev)}
            className="text-[10px] font-semibold text-blue-700 hover:underline px-1.5 py-0.5 flex items-center gap-0.5 cursor-pointer"
          >
            {showAll ? <>Less <ChevronUp size={11} /></> : <>+{COMMON_ADVICE.length - 4} more <ChevronDown size={11} /></>}
          </button>
        )}
      </div>
    </div>
  );
}
