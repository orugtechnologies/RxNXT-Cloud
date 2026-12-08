'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Trash2, AlertTriangle, Check, X } from 'lucide-react';

export interface PrescribedMedicine {
  id: string;
  generic_id?: string;
  brand_id?: string;
  name: string;
  dosage_form?: string;
  strength?: string;
  route?: string;
  frequency: string;
  duration: string;
  instructions: string;
}

export interface CartProps {
  medicines?: PrescribedMedicine[];
  items?: PrescribedMedicine[];
  onUpdate: (id: string, updates: Partial<PrescribedMedicine>) => void;
  onRemove: (id: string) => void;
}

const FREQUENCY_OPTIONS = [
  { label: '1-0-0 (Morning only)', value: '1-0-0' },
  { label: '0-1-0 (Afternoon only)', value: '0-1-0' },
  { label: '0-0-1 (Night only)', value: '0-0-1' },
  { label: '1-0-1 (Morning & Night)', value: '1-0-1' },
  { label: '1-1-0 (Morning & Afternoon)', value: '1-1-0' },
  { label: '0-1-1 (Afternoon & Night)', value: '0-1-1' },
  { label: '1-1-1 (Three times a day)', value: '1-1-1' },
  { label: '1-1-1-1 (Four times a day)', value: '1-1-1-1' },
  { label: '0-0-1-0 (Evening 6-8 PM)', value: '0-0-1-0' },
  { label: '1-0-1-0 (Morning & Evening)', value: '1-0-1-0' },
  { label: 'SOS (As needed)', value: 'SOS' },
  { label: 'OD (Once daily)', value: 'OD' },
  { label: 'BD (Twice daily)', value: 'BD' },
  { label: 'TDS (Three times daily)', value: 'TDS' },
  { label: 'QID (Four times daily)', value: 'QID' },
  { label: 'HS (At bedtime)', value: 'HS' },
  { label: 'Every 6 hours', value: 'Every 6 hours' },
  { label: 'Every 8 hours', value: 'Every 8 hours' },
  { label: 'Alternate days', value: 'Alternate days' },
  { label: 'Once a week', value: 'Once a week' },
];

const DURATION_OPTIONS = [
  { label: '1 day', value: '1 day' },
  { label: '2 days', value: '2 days' },
  { label: '3 days', value: '3 days' },
  { label: '5 days', value: '5 days' },
  { label: '7 days', value: '7 days' },
  { label: '10 days', value: '10 days' },
  { label: '14 days', value: '14 days' },
  { label: '15 days', value: '15 days' },
  { label: '21 days', value: '21 days' },
  { label: '1 month / 30 days', value: '1 month' },
  { label: '3 months', value: '3 months' },
  { label: 'Ongoing / Long term', value: 'Ongoing' },
  { label: 'Till review', value: 'Till review' },
  { label: 'SOS (As needed)', value: 'SOS' },
];

const INSTRUCTIONS_OPTIONS = [
  { label: 'After Food', value: 'After Food' },
  { label: 'Before Food', value: 'Before Food' },
  { label: 'At bedtime', value: 'At bedtime' },
  { label: 'With Food', value: 'With Food' },
  { label: 'Empty stomach', value: 'Empty stomach' },
  { label: 'Evening (6-8 PM)', value: 'Evening (6-8 PM)' },
  { label: 'With warm water', value: 'With warm water' },
  { label: 'With milk', value: 'With milk' },
  { label: 'When Needed', value: 'When Needed' },
  { label: 'Apply on affected area', value: 'Apply on affected area' },
  { label: 'Shake well before use', value: 'Shake well before use' },
];

const QUICK_FREQUENCIES = ['1-0-1', '1-1-1', '1-0-0', '0-0-1', '0-1-0', 'OD', 'SOS'];
const QUICK_DURATIONS = ['3 days', '5 days', '7 days', '10 days', '15 days', '1 month'];
const QUICK_INSTRUCTIONS = ['After Food', 'Before Food', 'At bedtime', 'With Food', 'Empty stomach', 'SOS'];

// Strip parenthetical notation in UI display (e.g. "1-0-1 (Morning-Night)" -> "1-0-1")
export function cleanFrequencyNotation(freq?: string | null): string {
  if (!freq) return '';
  return freq.replace(/\s*\([^)]*\)/g, '').trim() || freq;
}

type PopoverField = 'frequency' | 'duration' | 'instructions';

export default function PrescriptionCart({ medicines, items, onUpdate, onRemove }: CartProps) {
  const medList = items || medicines || [];
  const [activePopover, setActivePopover] = useState<{ medId: string; field: PopoverField } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Close popover on click outside or Escape
  useEffect(() => {
    if (!activePopover) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActivePopover(null);
    };
    const handleMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setActivePopover(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [activePopover]);

  const isDosingMismatch = (freq?: string, inst?: string) => {
    const f = cleanFrequencyNotation(freq).trim();
    const i = (inst || '').toLowerCase().trim();
    return (
      (f === '1-1-1' || f === '1-0-1' || f === '1-1-0' || f === '1-0-0' || f === 'TDS' || f === 'BD') &&
      i.includes('bedtime')
    );
  };

  const handleFrequencySelect = (med: PrescribedMedicine, newFreq: string) => {
    const updates: Partial<PrescribedMedicine> = { frequency: newFreq };
    const currentInst = (med.instructions || '').trim().toLowerCase();

    if (newFreq === '0-0-1' || newFreq === 'HS') {
      updates.instructions = 'At bedtime';
    } else if (newFreq === '1-0-0') {
      if (!currentInst || currentInst.includes('bedtime')) {
        updates.instructions = 'Before Food';
      }
    } else if (newFreq === '1-1-1' || newFreq === '1-0-1' || newFreq === '1-1-0' || newFreq === 'TDS' || newFreq === 'BD') {
      if (!currentInst || currentInst.includes('bedtime')) {
        updates.instructions = 'After Food';
      }
    } else if (newFreq === 'SOS') {
      if (!currentInst || currentInst.includes('bedtime')) {
        updates.instructions = 'When Needed';
      }
    }

    onUpdate(med.id, updates);
    setActivePopover(null);
  };

  const handleInstructionSelect = (med: PrescribedMedicine, newInst: string) => {
    const updates: Partial<PrescribedMedicine> = { instructions: newInst };
    const freq = cleanFrequencyNotation(med.frequency).trim();

    if (newInst === 'At bedtime' && (freq === '1-0-0' || freq === '1-1-1' || freq === '1-1-0')) {
      updates.frequency = '0-0-1';
    }

    onUpdate(med.id, updates);
    setActivePopover(null);
  };

  const togglePopover = (medId: string, field: PopoverField) => {
    setActivePopover(prev =>
      prev && prev.medId === medId && prev.field === field ? null : { medId, field }
    );
  };

  if (medList.length === 0) {
    return (
      <div className="py-8 px-4 text-center bg-slate-50/70 rounded-lg border border-dashed border-slate-200 flex flex-col items-center justify-center">
        <p className="text-xs font-semibold text-slate-500">
          No medicines prescribed yet
        </p>
        <p className="text-[11px] text-slate-400 mt-0.5">
          Tap a Protocol Pack, Frequent Drug, or press / to search medicines.
        </p>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
      {medList.map((med, index) => {
        const isMismatch = isDosingMismatch(med.frequency, med.instructions);
        const isFreqOpen = activePopover?.medId === med.id && activePopover.field === 'frequency';
        const isDurOpen = activePopover?.medId === med.id && activePopover.field === 'duration';
        const isInstOpen = activePopover?.medId === med.id && activePopover.field === 'instructions';
        const isIncomplete = !med.frequency?.trim() || !med.duration?.trim() || !med.instructions?.trim();
        const openUpwards = index >= 2 && index >= medList.length - 2;
        const popoverPosClass = openUpwards ? 'bottom-full mb-1.5' : 'top-full mt-1.5';

        return (
          <div
            key={med.id}
            className={`relative px-3 py-2 min-h-[42px] flex items-center justify-between gap-2 transition-colors ${
              isIncomplete ? 'bg-amber-50/40' : 'hover:bg-slate-50/80'
            }`}
          >
            {/* Left: Index + Drug Name + Form/Strength */}
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="text-slate-400 font-bold text-xs w-4 shrink-0 select-none">
                {index + 1}.
              </span>
              <span className="font-bold text-slate-900 text-xs sm:text-[13px] truncate">
                {med.name}
              </span>
              {(med.dosage_form || med.strength) && (
                <span className="text-[11px] text-slate-500 font-medium hidden sm:inline truncate shrink-0">
                  {[med.dosage_form, med.strength].filter(Boolean).join(' ')}
                </span>
              )}
              {isMismatch && (
                <span
                  title="Frequency and bedtime instruction may conflict"
                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded shrink-0"
                >
                  <AlertTriangle size={10} />
                </span>
              )}
            </div>

            {/* Right: Inline Clickable Pills + Delete */}
            <div className="flex items-center gap-1.5 shrink-0">
              {/* Frequency Pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => togglePopover(med.id, 'frequency')}
                  aria-label={`Edit frequency for ${med.name}`}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                    isFreqOpen
                      ? 'bg-blue-600 text-white border-blue-600'
                      : med.frequency
                      ? 'bg-blue-50 text-blue-800 border-blue-200 hover:border-blue-400'
                      : 'bg-amber-100 text-amber-800 border-amber-300'
                  }`}
                >
                  {cleanFrequencyNotation(med.frequency) || '! Dose'}
                </button>

                {isFreqOpen && (
                  <div className={`absolute right-0 ${popoverPosClass} z-50 w-64 bg-white rounded-xl shadow-xl border border-slate-200 p-2.5 space-y-2 animate-in fade-in duration-100`}>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Frequency</span>
                      <button type="button" onClick={() => setActivePopover(null)} className="text-slate-400 hover:text-slate-700">
                        <X size={13} />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {QUICK_FREQUENCIES.map(q => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => handleFrequencySelect(med, q)}
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border cursor-pointer ${
                            cleanFrequencyNotation(med.frequency) === q
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-slate-100 text-slate-700 border-transparent hover:border-blue-300'
                          }`}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        autoFocus
                        list={`freq-list-${med.id}`}
                        value={med.frequency}
                        onChange={(e) => onUpdate(med.id, { frequency: e.target.value })}
                        placeholder="Custom (e.g. 1-0-1, TDS)"
                        className="flex-1 border border-slate-300 rounded-md px-2 py-1 text-xs outline-none focus:ring-1 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setActivePopover(null)}
                        className="px-2 py-1 bg-slate-900 text-white rounded-md text-[11px] font-semibold cursor-pointer"
                      >
                        <Check size={12} />
                      </button>
                      <datalist id={`freq-list-${med.id}`}>
                        {FREQUENCY_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </datalist>
                    </div>
                  </div>
                )}
              </div>

              {/* Duration Pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => togglePopover(med.id, 'duration')}
                  aria-label={`Edit duration for ${med.name}`}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                    isDurOpen
                      ? 'bg-blue-600 text-white border-blue-600'
                      : med.duration
                      ? 'bg-slate-100 text-slate-800 border-slate-200 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800'
                      : 'bg-amber-100 text-amber-800 border-amber-300'
                  }`}
                >
                  {med.duration || '! Days'}
                </button>

                {isDurOpen && (
                  <div className={`absolute right-0 ${popoverPosClass} z-50 w-64 bg-white rounded-xl shadow-xl border border-slate-200 p-2.5 space-y-2 animate-in fade-in duration-100`}>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Duration</span>
                      <button type="button" onClick={() => setActivePopover(null)} className="text-slate-400 hover:text-slate-700">
                        <X size={13} />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {QUICK_DURATIONS.map(q => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => {
                            onUpdate(med.id, { duration: q });
                            setActivePopover(null);
                          }}
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border cursor-pointer ${
                            med.duration === q
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-slate-100 text-slate-700 border-transparent hover:border-blue-300'
                          }`}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        autoFocus
                        list={`dur-list-${med.id}`}
                        value={med.duration}
                        onChange={(e) => onUpdate(med.id, { duration: e.target.value })}
                        placeholder="e.g. 5 days"
                        className="flex-1 min-w-0 border border-slate-300 rounded-md px-2 py-1 text-xs outline-none focus:ring-1 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const num = parseInt(med.duration) || 5;
                          const next = Math.max(1, num - 1);
                          onUpdate(med.id, { duration: `${next} day${next > 1 ? 's' : ''}` });
                        }}
                        className="px-1.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-bold cursor-pointer"
                      >
                        -1d
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const num = parseInt(med.duration) || 5;
                          const next = num + 1;
                          onUpdate(med.id, { duration: `${next} day${next > 1 ? 's' : ''}` });
                        }}
                        className="px-1.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-bold cursor-pointer"
                      >
                        +1d
                      </button>
                      <button
                        type="button"
                        onClick={() => setActivePopover(null)}
                        className="px-1.5 py-1 bg-slate-900 text-white rounded text-[11px] cursor-pointer"
                      >
                        <Check size={12} />
                      </button>
                      <datalist id={`dur-list-${med.id}`}>
                        {DURATION_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </datalist>
                    </div>
                  </div>
                )}
              </div>

              {/* Instructions Pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => togglePopover(med.id, 'instructions')}
                  aria-label={`Edit instructions for ${med.name}`}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                    isInstOpen
                      ? 'bg-blue-600 text-white border-blue-600'
                      : med.instructions
                      ? 'bg-slate-100 text-slate-700 border-slate-200 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800'
                      : 'bg-amber-100 text-amber-800 border-amber-300'
                  }`}
                >
                  {med.instructions || '+ Timing'}
                </button>

                {isInstOpen && (
                  <div className={`absolute right-0 ${popoverPosClass} z-50 w-64 bg-white rounded-xl shadow-xl border border-slate-200 p-2.5 space-y-2 animate-in fade-in duration-100`}>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Food / Timing</span>
                      <button type="button" onClick={() => setActivePopover(null)} className="text-slate-400 hover:text-slate-700">
                        <X size={13} />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {QUICK_INSTRUCTIONS.map(q => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => handleInstructionSelect(med, q)}
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border cursor-pointer ${
                            med.instructions === q
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-slate-100 text-slate-700 border-transparent hover:border-blue-300'
                          }`}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                    {isMismatch && (
                      <div className="p-2 bg-amber-50 border border-amber-200 rounded text-[10px] text-amber-900 space-y-1">
                        <p className="font-semibold">Daytime frequency paired with bedtime:</p>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onUpdate(med.id, { frequency: '0-0-1', instructions: 'At bedtime' });
                              setActivePopover(null);
                            }}
                            className="px-1.5 py-0.5 bg-white border border-amber-300 rounded font-semibold cursor-pointer"
                          >
                            Set 0-0-1
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdate(med.id, { instructions: 'After Food' });
                              setActivePopover(null);
                            }}
                            className="px-1.5 py-0.5 bg-white border border-amber-300 rounded font-semibold cursor-pointer"
                          >
                            Set After Food
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        autoFocus
                        list={`inst-list-${med.id}`}
                        value={med.instructions}
                        onChange={(e) => onUpdate(med.id, { instructions: e.target.value })}
                        placeholder="Custom instruction"
                        className="flex-1 border border-slate-300 rounded-md px-2 py-1 text-xs outline-none focus:ring-1 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setActivePopover(null)}
                        className="px-2 py-1 bg-slate-900 text-white rounded-md text-[11px] cursor-pointer"
                      >
                        <Check size={12} />
                      </button>
                      <datalist id={`inst-list-${med.id}`}>
                        {INSTRUCTIONS_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </datalist>
                    </div>
                  </div>
                )}
              </div>

              {/* Remove Button */}
              <button
                type="button"
                onClick={() => onRemove(med.id)}
                aria-label={`Remove ${med.name}`}
                className="p-1 text-slate-400 hover:text-rose-600 rounded transition-colors cursor-pointer"
                title="Remove medicine"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
