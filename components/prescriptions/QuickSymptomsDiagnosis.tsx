'use client';

import React, { useState } from 'react';
import { Stethoscope, Activity, Plus, Check, ChevronDown, ChevronUp } from 'lucide-react';

interface QuickSymptomsDiagnosisProps {
  chiefComplaint: string;
  setChiefComplaint: (val: string) => void;
  diagnosis: string;
  setDiagnosis: (val: string) => void;
}

const COMMON_SYMPTOMS = [
  'Fever',
  'Cold & Runny Nose',
  'Cough',
  'Sore Throat',
  'Headache',
  'Body Ache',
  'Abdominal Pain',
  'Loose Motions',
  'Vomiting',
  'Acidity / GERD',
  'Weakness',
  'Loss of Appetite',
  'Breathlessness',
  'Joint Pain',
  'Lower Back Pain',
  'Skin Rash / Itching',
  'Burning Urination',
  'Dizziness / Vertigo',
  'Constipation',
  'Ear Pain',
  'Eye Redness',
  'Chest Discomfort',
];

const COMMON_DIAGNOSES = [
  'Viral Pyrexia',
  'Acute Viral URI',
  'Acute Pharyngitis',
  'Acute Tonsillitis',
  'Acute Gastroenteritis',
  'GERD / Dyspepsia',
  'Urinary Tract Infection (UTI)',
  'Enteric / Typhoid Fever',
  'Allergic Rhinitis',
  'Acute Bronchitis',
  'Tension Headache',
  'Migraine',
  'Acute Gastritis',
  'Myalgia / Muscle Strain',
  'Allergic Dermatitis',
  'Fungal Skin Infection',
  'Essential Hypertension',
  'Type 2 Diabetes Mellitus',
  'Lumbago / Back Strain',
  'Osteoarthritis',
  'Suspected Dengue',
  'Bacterial Conjunctivitis',
];

export default function QuickSymptomsDiagnosis({
  chiefComplaint,
  setChiefComplaint,
  diagnosis,
  setDiagnosis,
}: QuickSymptomsDiagnosisProps) {
  const [showAllSymptoms, setShowAllSymptoms] = useState(false);
  const [showAllDiagnoses, setShowAllDiagnoses] = useState(false);

  const isSymptomActive = (symptom: string) => {
    if (!chiefComplaint) return false;
    const parts = chiefComplaint.split(/[,+]/).map(p => p.trim().toLowerCase());
    return parts.includes(symptom.toLowerCase());
  };

  const isDiagnosisActive = (diag: string) => {
    if (!diagnosis) return false;
    const parts = diagnosis.split(/[,+]/).map(p => p.trim().toLowerCase());
    return parts.includes(diag.toLowerCase());
  };

  const toggleSymptom = (symptom: string) => {
    const parts = chiefComplaint.split(/[,+]/).map(p => p.trim()).filter(Boolean);
    const exists = parts.some(p => p.toLowerCase() === symptom.toLowerCase());
    setChiefComplaint(
      exists
        ? parts.filter(p => p.toLowerCase() !== symptom.toLowerCase()).join(', ')
        : [...parts, symptom].join(', ')
    );
  };

  const toggleDiagnosis = (diag: string) => {
    const parts = diagnosis.split(/[,+]/).map(p => p.trim()).filter(Boolean);
    const exists = parts.some(p => p.toLowerCase() === diag.toLowerCase());
    setDiagnosis(
      exists
        ? parts.filter(p => p.toLowerCase() !== diag.toLowerCase()).join(', ')
        : [...parts, diag].join(', ')
    );
  };

  const displayedSymptoms = showAllSymptoms ? COMMON_SYMPTOMS : COMMON_SYMPTOMS.slice(0, 6);
  const displayedDiagnoses = showAllDiagnoses ? COMMON_DIAGNOSES : COMMON_DIAGNOSES.slice(0, 5);

  return (
    <div className="space-y-3">
      {/* Chief Complaints */}
      <div className="pb-3 border-b border-slate-200 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
            <Stethoscope size={13} className="text-blue-600" />
            Chief Complaints
          </h3>
          <button
            type="button"
            onClick={() => setShowAllSymptoms(prev => !prev)}
            className="text-[10px] font-semibold text-blue-700 hover:underline flex items-center gap-0.5 cursor-pointer"
          >
            {showAllSymptoms ? <>Less <ChevronUp size={11} /></> : <>+{COMMON_SYMPTOMS.length - 6} more <ChevronDown size={11} /></>}
          </button>
        </div>

        <input
          type="text"
          placeholder="e.g. Fever, Cold & Runny Nose, Headache"
          value={chiefComplaint}
          onChange={e => setChiefComplaint(e.target.value)}
          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none bg-white text-slate-900"
        />

        <div className="flex flex-wrap gap-1">
          {displayedSymptoms.map(symptom => {
            const active = isSymptomActive(symptom);
            return (
              <button
                key={symptom}
                type="button"
                onClick={() => toggleSymptom(symptom)}
                className={`text-[11px] font-medium px-2 py-0.5 rounded-md border transition-colors flex items-center gap-1 cursor-pointer select-none ${
                  active
                    ? 'bg-blue-50 text-blue-800 border-blue-300 font-semibold'
                    : 'bg-slate-100 text-slate-700 border-transparent hover:border-slate-300 hover:bg-slate-200/70'
                }`}
              >
                {active ? <Check size={11} className="stroke-[3]" /> : <Plus size={10} className="text-slate-400" />}
                <span>{symptom}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Diagnosis / Clinical Impression */}
      <div className="pb-3 border-b border-slate-200 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
            <Activity size={13} className="text-blue-600" />
            Diagnosis / Impression
          </h3>
          <button
            type="button"
            onClick={() => setShowAllDiagnoses(prev => !prev)}
            className="text-[10px] font-semibold text-blue-700 hover:underline flex items-center gap-0.5 cursor-pointer"
          >
            {showAllDiagnoses ? <>Less <ChevronUp size={11} /></> : <>ICD-10 Quick Pick (+{COMMON_DIAGNOSES.length - 5}) <ChevronDown size={11} /></>}
          </button>
        </div>

        <input
          type="text"
          placeholder="e.g. Viral Pyrexia, Acute Pharyngitis"
          value={diagnosis}
          onChange={e => setDiagnosis(e.target.value)}
          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none bg-white text-slate-900"
        />

        <div className="flex flex-wrap gap-1">
          {displayedDiagnoses.map(diag => {
            const active = isDiagnosisActive(diag);
            return (
              <button
                key={diag}
                type="button"
                onClick={() => toggleDiagnosis(diag)}
                className={`text-[11px] font-medium px-2 py-0.5 rounded-md border transition-colors flex items-center gap-1 cursor-pointer select-none ${
                  active
                    ? 'bg-blue-50 text-blue-800 border-blue-300 font-semibold'
                    : 'bg-slate-100 text-slate-700 border-transparent hover:border-slate-300 hover:bg-slate-200/70'
                }`}
              >
                {active ? <Check size={11} className="stroke-[3]" /> : <Plus size={10} className="text-slate-400" />}
                <span>{diag}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
