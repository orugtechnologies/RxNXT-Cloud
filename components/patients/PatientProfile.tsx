'use client';

import { useState } from 'react';
import { Patient } from '@/types/database';
import { Card, CardContent } from '@/components/ui/card';
import { Phone, Calendar, User, Activity, Edit3, Download, MessageSquare, MessageSquareOff, X, Check } from 'lucide-react';
import { formatDate, capitalize } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import AIPatientSummaryCard from '@/components/patients/AIPatientSummaryCard';

export default function PatientProfile({
  patient,
  onPatientUpdated,
}: {
  patient: Patient;
  onPatientUpdated?: () => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingConsent, setTogglingConsent] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [name, setName] = useState(patient?.name || '');
  const [phone, setPhone] = useState(patient?.phone || '');
  const [age, setAge] = useState(String(patient?.age ?? ''));
  const [gender, setGender] = useState(patient?.gender || 'Male');
  const [bloodGroup, setBloodGroup] = useState(patient?.bloodGroup || '');
  const [allergies, setAllergies] = useState(patient?.allergies || '');
  const [address, setAddress] = useState(patient?.address || '');
  const [whatsappConsent, setWhatsappConsent] = useState(patient?.whatsappConsent !== false);

  if (!patient) return null;

  const isConsented = patient.whatsappConsent !== false;

  const openEditModal = () => {
    setName(patient.name || '');
    setPhone(patient.phone || '');
    setAge(patient.age !== null && patient.age !== undefined ? String(patient.age) : '');
    setGender(patient.gender || 'Male');
    setBloodGroup(patient.bloodGroup || '');
    setAllergies(patient.allergies || '');
    setAddress(patient.address || '');
    setWhatsappConsent(patient.whatsappConsent !== false);
    setEditError(null);
    setIsEditing(true);
  };

  const handleToggleConsent = async () => {
    setTogglingConsent(true);
    try {
      const res = await fetch(`/api/patients/${patient.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ whatsappConsent: !isConsented }),
      });
      if (res.ok) {
        onPatientUpdated?.();
      }
    } finally {
      setTogglingConsent(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/patients/${patient.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          phone,
          age: age ? Number(age) : undefined,
          gender,
          bloodGroup,
          allergies,
          address,
          whatsappConsent,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save changes');
      }
      setIsEditing(false);
      onPatientUpdated?.();
    } catch (err: any) {
      setEditError(err.message || 'Unable to update patient');
    } finally {
      setSaving(false);
    }
  };

  // Generate color based on name length for avatar
  const colors = ['bg-blue-100 text-blue-700', 'bg-emerald-100 text-emerald-700', 'bg-purple-100 text-purple-700', 'bg-rose-100 text-rose-700'];
  const colorIndex = patient.name.length % colors.length;
  const avatarColor = colors[colorIndex];

  return (
    <>
      <Card className="border-0 shadow-md bg-white overflow-hidden relative">
        {/* Decorative top border */}
        <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-clinic-blue to-clinic-emerald" />
        
        <CardContent className="p-6 pt-8">
          <div className="flex flex-col md:flex-row md:items-start gap-6">
            <div className={`h-24 w-24 rounded-full flex items-center justify-center text-3xl font-bold shadow-sm shrink-0 ${avatarColor}`}>
              {patient.name.charAt(0).toUpperCase()}
            </div>
            
            <div className="flex-1 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div>
                  <h2 className="text-3xl font-bold text-slate-900 tracking-tight">{capitalize(patient.name)}</h2>
                  <p className="text-sm text-slate-500 font-medium mt-1 flex items-center gap-2">
                    <Calendar className="h-4 w-4" />
                    Member since {formatDate(patient.created_at, { year: 'numeric', month: 'long' })}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={openEditModal}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit Details
                  </button>
                  <a
                    href={`/api/patients/${patient.id}/export?format=json`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export JSON
                  </a>
                  <a
                    href={`/api/patients/${patient.id}/export?format=csv`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export CSV
                  </a>
                </div>
              </div>
              
              <div className="flex flex-wrap gap-2.5 items-center">
                {patient.age !== null && patient.age !== undefined && (
                  <Badge variant="secondary" className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm py-1 px-3">
                    <User className="h-3 w-3 mr-1" /> {patient.age} years
                  </Badge>
                )}
                {patient.gender && (
                  <Badge variant="secondary" className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm py-1 px-3">
                    <Activity className="h-3 w-3 mr-1" /> {capitalize(patient.gender)}
                  </Badge>
                )}
                {patient.phone && (
                  <Badge variant="secondary" className="bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 text-sm py-1 px-3">
                    <Phone className="h-3 w-3 mr-1" /> {patient.phone}
                  </Badge>
                )}
                {patient.bloodGroup && (
                  <Badge variant="secondary" className="bg-rose-50 text-rose-700 border border-rose-200 text-sm py-1 px-3">
                    {patient.bloodGroup}
                  </Badge>
                )}
                {patient.allergies && (
                  <Badge variant="secondary" className="bg-amber-50 text-amber-800 border border-amber-200 text-sm py-1 px-3">
                    Allergies: {patient.allergies}
                  </Badge>
                )}

                <button
                  type="button"
                  onClick={handleToggleConsent}
                  disabled={togglingConsent}
                  title="Toggle DPDP WhatsApp Rx & Reminder Consent"
                  className={`inline-flex items-center gap-1.5 rounded-full border text-xs font-semibold py-1 px-3 transition-colors disabled:opacity-60 ${
                    isConsented
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                      : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                  }`}
                >
                  {isConsented ? (
                    <>
                      <MessageSquare className="h-3.5 w-3.5" />
                      WhatsApp Opted In
                    </>
                  ) : (
                    <>
                      <MessageSquareOff className="h-3.5 w-3.5" />
                      WhatsApp Opted Out
                    </>
                  )}
                </button>
              </div>

              {patient.address && (
                <p className="text-xs text-slate-500">Address: {patient.address}</p>
              )}

              {/* AI Patient Clinical Summary */}
              <AIPatientSummaryCard patientId={patient.id} />
            </div>
          </div>
        </CardContent>
      </Card>

      {isEditing && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-bold text-base">Edit Patient Details & Consent</h3>
              <button type="button" onClick={() => setIsEditing(false)} className="text-slate-300 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              {editError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg font-medium">
                  {editError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Full Name</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-clinic-blue outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Mobile Number</label>
                  <input
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-clinic-blue outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Age (Years)</label>
                  <input
                    type="number"
                    min={0}
                    max={130}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-clinic-blue outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Gender</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-clinic-blue outline-none"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Blood Group</label>
                  <input
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value)}
                    placeholder="e.g. O+"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-clinic-blue outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Known Allergies</label>
                  <input
                    value={allergies}
                    onChange={(e) => setAllergies(e.target.value)}
                    placeholder="e.g. Penicillin, Sulfa"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-clinic-blue outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Address</label>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Optional residential address"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-clinic-blue outline-none"
                />
              </div>
              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-emerald-50 border border-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={whatsappConsent}
                  onChange={(e) => setWhatsappConsent(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="text-xs text-slate-700">
                  Patient consents to receiving digital prescriptions and dose reminders on WhatsApp. Unchecking pauses pending reminders immediately.
                </span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg text-sm font-bold text-white bg-clinic-emerald hover:bg-clinic-emeraldDark disabled:opacity-60"
                >
                  <Check className="h-4 w-4" />
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
