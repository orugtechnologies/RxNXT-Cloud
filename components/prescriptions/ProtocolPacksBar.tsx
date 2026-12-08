'use client';

import React, { useEffect, useState } from 'react';
import { Zap, Pill, Plus, Layers, FolderOpen, Loader2, Sparkles, Check } from 'lucide-react';
import { PrescribedMedicine } from './PrescriptionCart';
import QuickTreatmentGroupsPanel from './QuickTreatmentGroupsPanel';

export interface TreatmentGroupItem {
  id?: string;
  drugId?: string;
  generic_id?: string;
  brand_id?: string;
  name: string;
  dosage_form?: string;
  strength?: string;
  route?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
}

export interface TreatmentGroup {
  id: string;
  name: string;
  items: TreatmentGroupItem[];
}

interface ProtocolPacksBarProps {
  onLoadTemplate: (medicines: PrescribedMedicine[]) => void;
  onOpenSaveModal: () => void;
  cartCount: number;
  refreshKey?: number;
}


export const CURATED_PROTOCOL_PACKS: TreatmentGroup[] = [
  {
    id: 'pack-viral-fever',
    name: 'Viral Fever / Flu Pack',
    items: [
      { name: 'Dolo 650', dosage_form: 'Tablet', strength: '650mg', frequency: '1-0-1', duration: '3 days', instructions: 'After Food' },
      { name: 'Cetirizine 10mg', dosage_form: 'Tablet', strength: '10mg', frequency: '0-0-1', duration: '3 days', instructions: 'At Bedtime' },
      { name: 'Pantocid 40mg', dosage_form: 'Tablet', strength: '40mg', frequency: '1-0-0', duration: '3 days', instructions: 'Before Breakfast' },
    ]
  },
  {
    id: 'pack-uri-cough',
    name: 'URI / Cough & Cold',
    items: [
      { name: 'Augmentin 625 Duo', dosage_form: 'Tablet', strength: '625mg', frequency: '1-0-1', duration: '5 days', instructions: 'After Food' },
      { name: 'Montair-LC', dosage_form: 'Tablet', strength: '10mg', frequency: '0-0-1', duration: '5 days', instructions: 'At Bedtime' },
      { name: 'Ascoril D Plus Syrup', dosage_form: 'Syrup', strength: '100ml', frequency: '1-1-1', duration: '5 days', instructions: 'After Food' },
    ]
  },
  {
    id: 'pack-acute-gastro',
    name: 'Acute Gastroenteritis',
    items: [
      { name: 'Norflox-TZ', dosage_form: 'Tablet', strength: 'Standard', frequency: '1-0-1', duration: '3 days', instructions: 'After Food' },
      { name: 'ORS Sachet', dosage_form: 'Powder', strength: '1 Sachet', frequency: 'SOS', duration: '3 days', instructions: 'In 1L Water' },
      { name: 'Pantocid 40mg', dosage_form: 'Tablet', strength: '40mg', frequency: '1-0-0', duration: '3 days', instructions: 'Before Food' },
      { name: 'Voveran 50mg', dosage_form: 'Tablet', strength: '50mg', frequency: 'SOS', duration: '3 days', instructions: 'When Pain Occurs' },
    ]
  },
  {
    id: 'pack-gastritis-gerd',
    name: 'Gastritis & Acidity',
    items: [
      { name: 'Pantocid-DSR', dosage_form: 'Capsule', strength: '40mg', frequency: '1-0-0', duration: '5 days', instructions: 'Before Breakfast' },
      { name: 'Digene Gel', dosage_form: 'Gel', strength: '200ml', frequency: '1-1-1', duration: '5 days', instructions: 'After Meals' },
    ]
  },
  {
    id: 'pack-htn-starter',
    name: 'Hypertension Starter',
    items: [
      { name: 'Telmisartan 40mg', dosage_form: 'Tablet', strength: '40mg', frequency: '1-0-0', duration: '15 days', instructions: 'Morning After Food' },
      { name: 'Amlodipine 5mg', dosage_form: 'Tablet', strength: '5mg', frequency: '0-0-1', duration: '15 days', instructions: 'Night After Food' },
    ]
  },
  {
    id: 'pack-t2dm-starter',
    name: 'Type-2 Diabetes Starter',
    items: [
      { name: 'Metformin 500mg SR', dosage_form: 'Tablet', strength: '500mg', frequency: '1-0-1', duration: '30 days', instructions: 'After Meals' },
      { name: 'Glimepiride 1mg', dosage_form: 'Tablet', strength: '1mg', frequency: '1-0-0', duration: '30 days', instructions: 'Before Breakfast' },
    ]
  }
];

export default function ProtocolPacksBar({
  onLoadTemplate,
  onOpenSaveModal,
  cartCount,
  refreshKey = 0
}: ProtocolPacksBarProps) {
  const [templates, setTemplates] = useState<TreatmentGroup[]>([]);

  // Combined packs: User's saved templates first, followed by standard clinical curated packs
  const displayedPacks: TreatmentGroup[] = [
    ...templates,
    ...CURATED_PROTOCOL_PACKS.filter(cp => !templates.some(t => t.name.toLowerCase() === cp.name.toLowerCase()))
  ];
  const [loading, setLoading] = useState(true);
  const [activePackId, setActivePackId] = useState<string | null>(null);
  const [showAllPanel, setShowAllPanel] = useState(false);

  useEffect(() => {
    fetchTemplates();
  }, [refreshKey]);

  const fetchTemplates = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/templates');
      if (res.ok) {
        const json = await res.json();
        setTemplates(json.data || []);
      }
    } catch (err) {
      console.error('Failed to load protocol packs:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleApplyPack = (template: TreatmentGroup) => {
    setActivePackId(template.id);

    const medsToLoad: PrescribedMedicine[] = template.items.map((item) => ({
      id: Math.random().toString(36).substring(2, 11),
      generic_id: item.generic_id || item.drugId,
      brand_id: item.brand_id || item.drugId,
      name: item.name,
      dosage_form: item.dosage_form || '',
      strength: item.strength || '',
      route: item.route || '',
      frequency: item.frequency || '1-0-1',
      duration: item.duration || '5 days',
      instructions: item.instructions || 'After Food'
    }));

    onLoadTemplate(medsToLoad);

    setTimeout(() => {
      setActivePackId(null);
    }, 1200);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Zap size={13} className="text-blue-600 fill-blue-600 shrink-0" />
          <h3 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
            My Protocol Packs
          </h3>
        </div>

        <div className="flex items-center gap-2">
          {cartCount > 0 && (
            <button
              type="button"
              onClick={onOpenSaveModal}
              className="inline-flex items-center text-[11px] font-semibold bg-white text-blue-700 hover:bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md transition-colors cursor-pointer"
              title="Save current cart medicines as a reusable protocol pack"
            >
              <Plus size={12} className="mr-1 stroke-[2.5]" />
              Save Cart as Pack
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowAllPanel(true)}
            className="inline-flex items-center text-[11px] font-semibold text-slate-600 hover:text-slate-900 px-2 py-0.5 rounded-md hover:bg-slate-200/70 transition-colors cursor-pointer"
          >
            <FolderOpen size={12} className="mr-1 text-slate-400" />
            All Packs ({displayedPacks.length})
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {loading ? (
          <div className="flex items-center text-xs text-slate-400 py-1">
            <Loader2 size={12} className="animate-spin mr-1.5 text-blue-600" />
            Loading packs...
          </div>
        ) : displayedPacks.length === 0 ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-0.5">
            <span className="italic">No saved protocol packs yet.</span>
            {cartCount > 0 && (
              <button
                type="button"
                onClick={onOpenSaveModal}
                className="font-semibold text-blue-700 underline hover:text-blue-800 cursor-pointer"
              >
                Save first pack
              </button>
            )}
          </div>
        ) : (
          displayedPacks.slice(0, 4).map((template) => {
            const isActive = activePackId === template.id;

            return (
              <button
                key={template.id}
                type="button"
                onClick={() => handleApplyPack(template)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors border cursor-pointer ${
                  isActive
                    ? 'bg-blue-50 text-blue-800 border-blue-300'
                    : 'bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-800 border-transparent hover:border-blue-200'
                }`}
              >
                {isActive ? (
                  <Check size={12} className="text-blue-700 stroke-[3]" />
                ) : (
                  <Sparkles size={12} className="text-teal-600 shrink-0" />
                )}
                <span>{template.name}</span>
                <span className={`text-[10px] font-semibold px-1.5 py-0.2 rounded ${
                  isActive ? 'bg-white text-blue-700' : 'bg-white/80 text-slate-500'
                }`}>
                  {template.items.length} meds
                </span>
              </button>
            );
          })
        )}
      </div>

      <QuickTreatmentGroupsPanel
        isOpen={showAllPanel}
        onClose={() => setShowAllPanel(false)}
        onLoadTemplate={onLoadTemplate}
      />
    </div>
  );
}
