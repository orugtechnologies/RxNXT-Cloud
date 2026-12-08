'use client';

import React, { useState, useEffect } from 'react';
import { Zap, Plus, Check, Pill } from 'lucide-react';
import { PrescribedMedicine } from '@/components/prescriptions/PrescriptionCart';
import { getSmartClinicalDefaults } from '@/lib/prescriptionClinicalDefaults';

interface FrequentDrug {
  id: string;
  drugId: string;
  name: string;
  genericName: string;
  brandName?: string | null;
  dosage_form: string;
  strength: string;
  route: string;
  frequency: string;
  duration: string;
  instructions: string;
}

interface FrequentDrugsBarProps {
  onAddDrug: (med: PrescribedMedicine) => void;
  alreadyPrescribedIds?: string[];
}

export default function FrequentDrugsBar({ onAddDrug, alreadyPrescribedIds = [] }: FrequentDrugsBarProps) {
  const [frequentDrugs, setFrequentDrugs] = useState<FrequentDrug[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/drugs/preferences')
      .then(res => res.json())
      .then(json => {
        if (json.data && Array.isArray(json.data)) {
          setFrequentDrugs(json.data);
        }
      })
      .catch(err => console.error('Error loading frequent drugs:', err))
      .finally(() => setLoading(false));
  }, []);

  if (loading || frequentDrugs.length === 0) {
    return null;
  }

  const handleChipClick = (drug: FrequentDrug) => {
    const smart = getSmartClinicalDefaults(drug.name, drug.genericName);
    const newMed: PrescribedMedicine = {
      id: Math.random().toString(36).substr(2, 9),
      generic_id: drug.drugId,
      brand_id: drug.drugId,
      name: drug.name,
      dosage_form: drug.dosage_form,
      strength: drug.strength,
      route: drug.route,
      frequency: drug.frequency || smart.frequency,
      duration: drug.duration || smart.duration,
      instructions: drug.instructions || smart.instructions,
    };
    onAddDrug(newMed);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
          <Zap size={12} className="text-blue-600 fill-blue-600" />
          My Frequent Drugs
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {frequentDrugs.slice(0, 10).map(drug => {
          const isAdded = alreadyPrescribedIds.includes(drug.drugId);

          return (
            <button
              key={drug.id}
              type="button"
              onClick={() => handleChipClick(drug)}
              disabled={isAdded}
              className={`text-[11px] font-medium px-2.5 py-1 rounded-md border transition-colors flex items-center gap-1 cursor-pointer ${
                isAdded
                  ? 'bg-blue-50 text-blue-800 border-blue-300 font-semibold cursor-not-allowed'
                  : 'bg-slate-100 text-slate-700 border-transparent hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800'
              }`}
              title={`${drug.name} ${drug.strength || ''}`.trim()}
            >
              <span>{drug.name}</span>
              {drug.strength && (
                <span className="text-[10px] text-slate-500 font-normal">
                  {drug.strength}
                </span>
              )}
              {isAdded ? (
                <Check size={11} className="text-blue-700 stroke-[3]" />
              ) : (
                <Plus size={11} className="text-slate-400" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
