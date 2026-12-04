'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Search, UserPlus, Users, Loader2 } from 'lucide-react';

export interface Patient {
  id: string;
  name: string;
  phone: string;
  age: number;
  gender: string;
  allergies?: string | null;
  whatsappConsent?: boolean;
  vitals?: {
    bp?: string;
    pulse?: string;
    temperature?: string;
    weight?: string;
    spo2?: string;
  };
}

export interface PatientSearchUIProps {
  onSelect: (patient: Patient) => void;
  onAddNew: (query: string) => void;
  clearTrigger?: number;
}

export default function PatientSearchUI({ onSelect, onAddNew, clearTrigger }: PatientSearchUIProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (clearTrigger !== undefined) {
      setQuery('');
      setResults([]);
    }
  }, [clearTrigger]);

  useEffect(() => {
    if (query.trim().length < 3) {
      setResults([]);
      return;
    }

    const fetchPatients = async () => {
      setLoading(true);
      if (abortRef.current) abortRef.current.abort();
      const abortController = new AbortController();
      abortRef.current = abortController;

      try {
        const res = await fetch(`/api/patients?q=${encodeURIComponent(query)}`, { signal: abortController.signal });
        const { data } = await res.json();
        setResults(data || []);
      } catch (err: any) {
        if (err.name !== 'AbortError') console.error(err);
      } finally {
        if (abortRef.current === abortController) setLoading(false);
      }
    };

    const timer = setTimeout(fetchPatients, 300);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <div className="relative w-full">
      <div className="relative flex items-center group">
        <Search className="absolute left-4 text-slate-400 group-focus-within:text-blue-600 transition-colors" size={20} />
        <input
          type="text"
          placeholder="Search by Mobile Number (Recommended) or Name..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full pl-12 pr-4 py-3.5 bg-slate-50/70 border border-slate-300 rounded-lg text-sm focus:bg-white focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none transition-all shadow-sm text-slate-900"
        />
        {loading && <Loader2 className="absolute right-4 animate-spin text-blue-600" size={20} />}
      </div>
      
      {(query.length >= 3 || results.length > 0) && (
        <ul className="absolute z-50 w-full mt-2 bg-white border border-slate-200 rounded-lg shadow-2xl max-h-80 overflow-y-auto animate-in fade-in slide-in-from-top-2">
          {results.length > 0 ? (
            <div className="px-3 py-2 text-xs font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 bg-slate-50/80">Matching Patients</div>
          ) : null}
          
          {results.map(p => (
            <li key={p.id} onClick={() => { onSelect(p); setQuery(''); setResults([]); }} className="p-4 hover:bg-slate-50 cursor-pointer border-b border-slate-50 flex items-center group transition-colors">
              <div className="h-10 w-10 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center font-bold mr-4 group-hover:bg-blue-600 group-hover:text-white transition-colors">
                {p.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <p className="font-bold text-slate-900 text-base">{p.name}</p>
                <p className="text-sm text-slate-500 mt-0.5 flex items-center gap-2">
                  <span className="font-bold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded text-xs">{p.phone}</span> 
                  <span>• {p.age}y • {p.gender}</span>
                </p>
              </div>
            </li>
          ))}
          <li onClick={() => { onAddNew(query); setQuery(''); setResults([]); }} className="p-4 bg-slate-50 hover:bg-blue-50/70 cursor-pointer text-blue-700 flex items-center font-bold border-t border-slate-100 transition-colors">
            <UserPlus size={18} className="mr-3" /> Add New Patient "{query}"
          </li>
        </ul>
      )}
      
      {query.length === 0 && (
        <div className="mt-8 text-center text-slate-400 flex flex-col items-center justify-center py-6">
          <Users size={48} className="mb-3 opacity-20" />
          <p className="text-sm font-medium">Search for an existing patient<br/>or add a new one to begin.</p>
        </div>
      )}
    </div>
  );
}
