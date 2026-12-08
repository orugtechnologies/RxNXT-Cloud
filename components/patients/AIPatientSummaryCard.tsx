'use client';

import React, { useState, useEffect } from 'react';
import { Sparkles, Activity, UserCheck, ChevronDown, ChevronUp, Copy } from 'lucide-react';

export interface EncounterSummary {
  id?: string;
  created_at?: string;
  createdAt?: string;
  chief_complaint?: string;
  chiefComplaint?: string;
  diagnosis?: string;
  medicines?: any[];
}

interface AIPatientSummaryCardProps {
  patientId?: string;
  encounters?: EncounterSummary[] | null;
  compact?: boolean;
  onCopyLastRx?: () => void;
}

export default function AIPatientSummaryCard({
  patientId,
  encounters: propEncounters,
  compact = false,
  onCopyLastRx,
}: AIPatientSummaryCardProps) {
  const [encounters, setEncounters] = useState<EncounterSummary[] | null>(propEncounters || null);
  const [loading, setLoading] = useState<boolean>(!propEncounters || propEncounters.length === 0);
  const [expanded, setExpanded] = useState<boolean>(false);

  useEffect(() => {
    if (propEncounters && propEncounters.length > 0) {
      setEncounters(propEncounters);
      setLoading(false);
      return;
    }

    if (!patientId) {
      setEncounters([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    fetch(`/api/patients/${patientId}`)
      .then(res => res.json())
      .then(json => {
        if (json && Array.isArray(json.encounters)) {
          setEncounters(json.encounters);
        } else {
          setEncounters([]);
        }
      })
      .catch(err => {
        console.error('Failed to fetch patient history for AI summary:', err);
        setEncounters([]);
      })
      .finally(() => setLoading(false));
  }, [patientId, propEncounters]);

  if (loading) {
    return (
      <div className={compact
        ? 'py-2 px-3 rounded-lg bg-slate-50 border border-slate-200 animate-pulse flex items-center gap-2 text-xs text-slate-500'
        : 'mt-3 p-3.5 rounded-xl border border-indigo-100 bg-gradient-to-r from-indigo-50/50 via-white to-blue-50/30 animate-pulse flex items-center gap-3'
      }>
        <Sparkles className="animate-spin text-blue-600 shrink-0" size={14} />
        <span>Loading clinical insight...</span>
      </div>
    );
  }

  const history = encounters || [];

  if (history.length === 0) {
    if (compact) {
      return (
        <div className="px-3 py-2 rounded-lg bg-emerald-50/70 border border-emerald-200 flex items-center justify-between text-xs text-emerald-900">
          <div className="flex items-center gap-2 font-medium">
            <UserCheck size={14} className="text-emerald-600 shrink-0" />
            <span>First-Time Patient — no prior clinic visits</span>
          </div>
          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
            New
          </span>
        </div>
      );
    }

    return (
      <div className="mt-3 p-3 rounded-xl border border-emerald-200/80 bg-gradient-to-r from-emerald-50/70 to-teal-50/30 flex items-center justify-between text-xs text-emerald-800 shadow-xs">
        <div className="flex items-center gap-2 font-medium">
          <span className="p-1 rounded-md bg-emerald-500 text-white shadow-xs">
            <UserCheck size={14} />
          </span>
          <div>
            <span className="font-semibold text-emerald-900">First-Time Patient</span>
            <p className="text-[10px] text-emerald-700 font-normal">No prior visit history in clinic database.</p>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-emerald-100 font-bold text-emerald-800 text-[10px] tracking-wide uppercase border border-emerald-200">
          New Patient
        </span>
      </div>
    );
  }

  const diagnosesList = Array.from(
    new Set(
      history
        .map(h => h.diagnosis || '')
        .filter(d => d && d.toLowerCase() !== 'general consultation')
    )
  );

  const complaintsList = Array.from(
    new Set(
      history
        .map(h => h.chief_complaint || h.chiefComplaint || '')
        .filter(c => c && c.toLowerCase() !== 'none noted')
    )
  );

  const lastVisit = history[0];
  const lastVisitDateRaw = lastVisit.created_at || lastVisit.createdAt;
  const lastVisitDate = lastVisitDateRaw
    ? new Date(lastVisitDateRaw).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Recent';

  const lastComplaint = (lastVisit.chief_complaint || lastVisit.chiefComplaint || '').trim();
  const lastDiagnosis = (lastVisit.diagnosis || '').trim();
  const lastVisitFocus = [lastDiagnosis, lastComplaint].filter(Boolean).join(' • ') || 'General Consultation';

  const lastMeds = (lastVisit.medicines || [])
    .map((m: any) => m.medicine_name || m.name || m.customName || m.drug?.name)
    .filter(Boolean);

  const allPastMeds = Array.from(
    new Set(
      history.flatMap(h =>
        (h.medicines || []).map((m: any) => m.medicine_name || m.name || m.customName || m.drug?.name).filter(Boolean)
      )
    )
  );

  if (compact) {
    const medsPreview = lastMeds.length > 0 ? lastMeds : allPastMeds;

    return (
      <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles size={13} className="text-blue-600 shrink-0" />
            <span className="font-bold text-slate-800 truncate">AI Insight</span>
            <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.2 rounded">
              {history.length} Visit{history.length > 1 ? 's' : ''}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onCopyLastRx && lastMeds.length > 0 && (
              <button
                type="button"
                onClick={onCopyLastRx}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold text-[10px] transition-colors cursor-pointer"
                title="Clone last prescription medicines into cart"
              >
                <Copy size={10} />
                <span>Copy Last Rx</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpanded(prev => !prev)}
              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-600 hover:text-slate-900 px-1.5 py-0.5 rounded hover:bg-slate-200/70 transition-colors cursor-pointer"
            >
              <span>{expanded ? 'Less' : 'More'}</span>
              {expanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
            </button>
          </div>
        </div>

        <p className="mt-1 text-[11px] text-slate-700 truncate" title={`${lastVisitDate}: ${lastVisitFocus}`}>
          <span className="font-semibold text-slate-900">Last ({lastVisitDate}):</span> {lastVisitFocus}
        </p>
        {medsPreview.length > 0 && (
          <p className="text-[11px] text-slate-600 truncate" title={medsPreview.join(', ')}>
            <span className="font-semibold text-slate-800">Past Meds:</span>{' '}
            {medsPreview.slice(0, 3).join(', ')}
            {medsPreview.length > 3 ? ` (+${medsPreview.length - 3} more)` : ''}
          </p>
        )}

        {expanded && (
          <div className="mt-2 pt-2 border-t border-slate-200 space-y-1 text-[11px] text-slate-700">
            {diagnosesList.length > 0 && (
              <p>
                <span className="font-semibold text-slate-900">Prior Diagnoses:</span> {diagnosesList.join(', ')}
              </p>
            )}
            {complaintsList.length > 0 && diagnosesList.length > 0 && (
              <p>
                <span className="font-semibold text-slate-900">Recurring Complaints:</span> {complaintsList.join(', ')}
              </p>
            )}
            {medsPreview.length > 3 && (
              <p>
                <span className="font-semibold text-slate-900">All Past Meds:</span> {allPastMeds.join(', ')}
              </p>
            )}
            <p className="text-blue-800 font-semibold flex items-center gap-1 pt-0.5">
              <Activity size={11} />
              {history.length > 2
                ? `Frequent visitor (${history.length} visits) — review chronic trends.`
                : `Returning patient (${history.length} prior visit${history.length > 1 ? 's' : ''}).`}
            </p>
          </div>
        )}
      </div>
    );
  }

  const summaryBullets = [
    diagnosesList.length > 0
      ? `Primary Diagnosis History: ${diagnosesList.join(', ')}`
      : `Chief Complaints: ${complaintsList.join(', ') || 'Routine Wellness Checks'}`,
    allPastMeds.length > 0
      ? `Past Medications: ${allPastMeds.slice(0, 4).join(', ')}${allPastMeds.length > 4 ? ` (+${allPastMeds.length - 4} more)` : ''}`
      : `No prior heavy prescription history.`,
    `Last Visit (${lastVisitDate}): ${lastVisitFocus}`,
  ];

  const keyTakeaway = history.length > 2
    ? `Frequent Visitor (${history.length} visits). Check chronic condition trends.`
    : `Returning Patient (${history.length} visit${history.length > 1 ? 's' : ''}). Last seen on ${lastVisitDate}.`;

  return (
    <div className="mt-3 rounded-xl border border-indigo-200/90 bg-gradient-to-br from-indigo-50/90 via-white to-sky-50/40 p-3.5 shadow-sm relative overflow-hidden transition-all duration-200 hover:shadow-md">
      <div className="flex items-center justify-between mb-2.5 border-b border-indigo-100/80 pb-2">
        <div className="flex items-center gap-2">
          <div className="p-1 rounded-lg bg-gradient-to-br from-indigo-600 to-blue-600 text-white shadow-xs">
            <Sparkles size={15} />
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-900 tracking-tight flex items-center gap-1.5">
              AI Clinical Insight
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-extrabold border border-indigo-200">
                {history.length} Prior Visit{history.length > 1 ? 's' : ''}
              </span>
            </h4>
            <p className="text-[10px] text-slate-500 font-normal">
              Synthesized from clinical history • Last visit {lastVisitDate}
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-1.5 text-[11px]">
        {summaryBullets.map((bullet, idx) => (
          <div key={idx} className="flex items-start gap-2 text-slate-700 font-medium leading-normal">
            <span className="mt-1 w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0"></span>
            <span>{bullet}</span>
          </div>
        ))}
      </div>

      <div className="mt-2.5 pt-2 border-t border-indigo-100/70 flex items-center gap-1.5 text-[11px] font-semibold text-indigo-900">
        <Activity size={12} className="text-indigo-600 shrink-0" />
        <span>{keyTakeaway}</span>
      </div>
    </div>
  );
}
