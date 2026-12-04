'use client';

import React, { useState, useEffect, useRef } from 'react';
import { X, CheckCircle, User, Stethoscope, Pill, FileText, Activity, Send, Loader2, Sparkles, Download, AlertCircle, Lock, FlaskConical } from 'lucide-react';
import { PrescribedMedicine } from './PrescriptionCart';
import { Patient } from '../patients/PatientSearchUI';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import FeatureUpsellModal from '@/components/subscription/FeatureUpsellModal';
import { formatDisplayRxId } from '@/lib/prescription-id';

interface ReviewModalProps {
  patient: Patient;
  chiefComplaint: string;
  diagnosis: string;
  medicines: PrescribedMedicine[];
  notes: string;
  followUpDate: string;
  saving: boolean;
  isSuccess?: boolean;
  prescriptionId?: string;
  pdfBase64?: string | null;
  timeTakenSeconds?: number | null;
  attachedLabReportsCount?: number;
  onClose: () => void;
  onConfirm: (enableReminders?: boolean) => void;
  onNewPrescription?: () => void;
  onGoToDashboard?: () => void;
}

export default function ReviewPrescriptionModal({
  patient,
  chiefComplaint,
  diagnosis,
  medicines,
  notes,
  followUpDate,
  saving,
  isSuccess,
  prescriptionId,
  pdfBase64,
  timeTakenSeconds,
  attachedLabReportsCount = 0,
  onClose,
  onConfirm,
  onNewPrescription,
  onGoToDashboard
}: ReviewModalProps) {
  const [isSending, setIsSending] = useState(false);
  const isWhatsappConsented = patient.whatsappConsent !== false;
  const [sendSuccess, setSendSuccess] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [targetPhone, setTargetPhone] = useState(patient.phone || '');
  const [isEditingPhone, setIsEditingPhone] = useState(false);
  const { isAllowed: isMorningAllowed, showUpsell, setShowUpsell } = useFeatureFlag('MORNING_ADHERENCE');
  const [enableDailyReminders, setEnableDailyReminders] = useState(isWhatsappConsented);
  const hasAutoSentRef = useRef(false);

  // Auto-send WhatsApp immediately upon prescription creation if valid phone number and DPDP consent are present
  useEffect(() => {
    if (
      isSuccess &&
      prescriptionId &&
      targetPhone &&
      isWhatsappConsented &&
      !hasAutoSentRef.current &&
      !sendSuccess &&
      !isSending
    ) {
      hasAutoSentRef.current = true;
      sendViaWhatsApp(false);
    }
  }, [isSuccess, prescriptionId, targetPhone, isWhatsappConsented]);

  // If the tier explicitly locks morning adherence or patient opted out, keep reminders toggled off
  useEffect(() => {
    if (!isMorningAllowed || !isWhatsappConsented) {
      setEnableDailyReminders(false);
    }
  }, [isMorningAllowed, isWhatsappConsented]);

  const handleToggleDailyReminders = (checked: boolean) => {
    if (!isWhatsappConsented) {
      return;
    }
    if (checked) {
      if (!isMorningAllowed) {
        setShowUpsell(true);
        return;
      }
      setEnableDailyReminders(true);
    } else {
      setEnableDailyReminders(false);
    }
  };

  const handleDownloadPDF = () => {
    if (pdfBase64) {
      try {
        const dataUri = pdfBase64.startsWith('data:')
          ? pdfBase64
          : `data:application/pdf;base64,${pdfBase64}`;
        const link = document.createElement('a');
        link.href = dataUri;
        link.download = `Prescription_${(patient.name || 'Patient').replace(/\s+/g, '_')}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return;
      } catch (e) {
        console.error('Error downloading PDF from base64:', e);
      }
    }
    if (prescriptionId) {
      window.open(`/api/prescriptions/${prescriptionId}/pdf`, '_blank');
    }
  };

  const sendViaWhatsApp = async (showAlert = true) => {
    if (!prescriptionId) return;
    setIsSending(true);
    setSendError(null);
    try {
      const res = await fetch('/api/prescriptions/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prescriptionId,
          overridePhone: targetPhone,
          pdfBase64: pdfBase64 || undefined
        })
      });
      
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || errData.error || (res.status === 413 ? 'Payload too large to send' : `Failed to send WhatsApp message (${res.status})`));
      }

      setSendSuccess(true);
      setSendError(null);
      if (showAlert) {
        if (timeTakenSeconds) {
          alert(`✅ Prescription sent successfully to ${targetPhone || patient.phone}! (Completed in ${timeTakenSeconds} seconds 🚀)`);
        } else {
          alert(`✅ Prescription sent successfully to ${targetPhone || patient.phone}!`);
        }
      }
    } catch (err: any) {
      console.error(err);
      const msg = err.message || 'Error sending WhatsApp message';
      setSendError(msg);
      if (showAlert) {
        if (err.message === 'WhatsApp is not connected yet') {
          alert('WhatsApp service is still connecting. Please verify your Meta WhatsApp Cloud API credentials and try again.');
        } else {
          alert(msg);
        }
      }
    } finally {
      setIsSending(false);
    }
  };

  if (isSuccess) {
    const handleGoToDashboard = () => {
      if (onGoToDashboard) {
        onGoToDashboard();
      } else {
        window.location.href = '/doctor/dashboard';
      }
    };

    return (
      <div className="fixed inset-0 bg-clinic-navy/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md flex flex-col overflow-hidden relative animate-in zoom-in-95 duration-200 text-center p-8">
          
          {/* Top-Right Cancel (X) Button */}
          <button
            onClick={handleGoToDashboard}
            className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 bg-slate-100 hover:bg-slate-200 p-2 rounded-full transition-colors flex items-center justify-center"
            title="Close & Return to Patient Queue"
            aria-label="Close"
          >
            <X size={20} />
          </button>

          <div className="flex justify-center mb-4">
            <div className={`h-16 w-16 ${sendSuccess ? 'bg-emerald-100 text-emerald-600' : isSending ? 'bg-blue-100 text-blue-600' : 'bg-emerald-100 text-clinic-emerald'} rounded-full flex items-center justify-center transition-all`}>
              {isSending ? (
                <Loader2 className="animate-spin" size={36} />
              ) : (
                <CheckCircle size={36} />
              )}
            </div>
          </div>
          <h2 className="text-2xl font-bold text-clinic-navy mb-1">
            {sendSuccess ? 'Prescription Sent!' : isSending ? 'Sending to Patient WhatsApp...' : 'Prescription Generated!'}
          </h2>
          {prescriptionId && (
            <div className="inline-flex items-center justify-center gap-1.5 px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-full text-xs font-mono font-bold mb-3 mx-auto">
              <span>Rx ID: {formatDisplayRxId(prescriptionId).fullId} ({formatDisplayRxId(prescriptionId).shortId})</span>
            </div>
          )}

          {/* Adherence & Delivery Status Cards */}
          <div className="mb-4 space-y-2">
            {!isWhatsappConsented ? (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-left text-xs text-amber-900 flex items-start gap-2">
                <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Patient Opted Out of WhatsApp</p>
                  <p className="text-amber-800 text-[11px] mt-0.5">
                    Per DPDP consent preferences, automated WhatsApp delivery and dose reminders are paused. Download or print the Rx PDF below.
                  </p>
                </div>
              </div>
            ) : sendSuccess ? (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-left text-xs text-emerald-800 flex items-center gap-2 font-medium">
                <span className="text-base">📱</span>
                <div>
                  <p className="font-bold">WhatsApp Prescription Delivered</p>
                  <p className="text-emerald-700 font-mono text-[11px]">{targetPhone || patient.phone}</p>
                </div>
              </div>
            ) : isSending ? (
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-left text-xs text-blue-800 flex items-center gap-2">
                <Loader2 className="animate-spin text-blue-600 shrink-0" size={16} />
                <span>Sending official PDF & routine schedule to WhatsApp ({targetPhone || patient.phone})...</span>
              </div>
            ) : null}

            {enableDailyReminders && (
              <div className="p-2.5 bg-blue-50/70 border border-blue-200/80 rounded-xl text-left text-xs text-blue-900 flex items-center gap-2">
                <span className="text-base">🔔</span>
                <div>
                  <p className="font-bold text-slate-800">Automated Daily Morning Reminders Active</p>
                  <p className="text-slate-600 text-[11px]">Patient will receive daily 8:00 AM WhatsApp dose alerts for this course.</p>
                </div>
              </div>
            )}
          </div>

          <p className="text-slate-500 mb-4 text-xs">
            Official NMC 2023 Compliant prescription generated for <span className="font-bold text-slate-800">{patient.name}</span>.
          </p>

          {sendError && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-left text-xs text-red-700 space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-red-800">
                <AlertCircle size={14} className="shrink-0" />
                <span>WhatsApp Notice</span>
              </div>
              <p className="break-words">{sendError}</p>
              <p className="text-slate-600 font-medium pt-1">
                You can download the prescription PDF directly below to print or share with the patient.
              </p>
            </div>
          )}

          {sendSuccess && !sendError && (
            <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-left text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle size={16} className="text-emerald-600 shrink-0" />
              <div>
                <p className="font-bold">Prescription Sent via WhatsApp</p>
                <p className="text-emerald-700 text-[11px]">Official NMC-compliant PDF delivered to {targetPhone || patient.phone}.</p>
              </div>
            </div>
          )}
          
          {/* Target WhatsApp Recipient Box */}
          <div className="mb-4 p-3 bg-slate-50 border border-slate-200 rounded-xl text-left text-xs text-slate-700">
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                📱 WhatsApp Recipient
              </span>
              <button 
                type="button" 
                onClick={() => setIsEditingPhone(!isEditingPhone)}
                className="text-xs text-blue-600 hover:underline font-semibold"
              >
                {isEditingPhone ? 'Save' : 'Change number'}
              </button>
            </div>
            {isEditingPhone ? (
              <input
                type="tel"
                value={targetPhone}
                onChange={(e) => setTargetPhone(e.target.value)}
                placeholder="+91 99999 99999"
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm font-mono mt-1 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            ) : (
              <div className="font-mono text-sm font-bold text-slate-900">
                {targetPhone || 'No phone number set'}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <button
              onClick={() => sendViaWhatsApp(true)}
              disabled={isSending || !targetPhone || !isWhatsappConsented}
              title={!isWhatsappConsented ? 'Patient has opted out of WhatsApp messages' : undefined}
              className={`w-full ${sendSuccess ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300' : 'bg-[#25D366] hover:bg-[#20bd5a] text-white'} font-bold py-3 px-6 rounded-xl shadow-md hover:shadow-lg transition-all flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed gap-2`}
            >
              {!isWhatsappConsented ? (
                <><AlertCircle size={18}/> WhatsApp Opted Out (Use PDF Below)</>
              ) : isSending ? (
                <><Loader2 className="animate-spin" size={20}/> Sending...</>
              ) : sendSuccess ? (
                <><Send size={20}/> Resend to WhatsApp {targetPhone ? `(${targetPhone})` : ''}</>
              ) : (
                <><Send size={20}/> Send Rx via WhatsApp {targetPhone ? `(${targetPhone})` : ''}</>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadPDF}
              className="w-full bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold py-3 px-6 rounded-xl transition-all flex items-center justify-center gap-2 text-sm"
            >
              <Download size={18} />
              <span>
                {attachedLabReportsCount > 0
                  ? `Download Complete Dossier (Rx & ${attachedLabReportsCount} Lab Reports)`
                  : 'Download Prescription PDF'}
              </span>
            </button>

            <button
              onClick={onNewPrescription}
              className="w-full bg-white hover:bg-slate-50 text-clinic-navy border border-slate-200 font-bold py-3 px-6 rounded-xl transition-all"
            >
              Start New Prescription
            </button>
            <button
              onClick={handleGoToDashboard}
              className="w-full text-slate-500 hover:text-slate-800 text-xs font-semibold py-2 transition-colors flex items-center justify-center gap-1"
            >
              ← Return to Patient Queue
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-clinic-navy/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden relative animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="bg-clinic-navy px-6 py-4 flex justify-between items-center border-b border-clinic-border shrink-0">
          <h2 className="text-lg font-bold text-white flex items-center">
            <CheckCircle size={20} className="mr-2 text-clinic-emerald" />
            Review Prescription
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white transition-colors bg-white/10 p-1.5 rounded-full">
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-6">
          
          {/* Patient Info */}
          <div className="bg-gray-50 rounded-xl p-4 border border-gray-100 flex items-start gap-4">
            <div className="bg-blue-100 text-blue-700 h-12 w-12 rounded-full flex items-center justify-center font-bold text-xl shrink-0">
              {patient.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <p className="font-bold text-clinic-navy text-lg">{patient.name}</p>
              <p className="text-sm text-gray-500 mt-1">
                {patient.age} years • {patient.gender} {patient.phone ? `• ${patient.phone}` : ''}
              </p>
            </div>
          </div>

          {/* AI Present-Day Treatment Summary Preview Card */}
          <div className="rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50/70 via-white to-blue-50/50 p-4 shadow-sm relative overflow-hidden">
            <div className="flex items-center gap-2 mb-2 pb-2 border-b border-blue-100">
              <div className="p-1 rounded-md bg-blue-600 text-white shadow-xs">
                <Sparkles size={14} className="animate-pulse" />
              </div>
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Treatment Summary (Included in WhatsApp Message)
              </h4>
            </div>

            <div className="space-y-1.5 text-xs text-slate-700">
              {diagnosis && (
                <p><span className="font-bold text-slate-900">🩺 Diagnosis:</span> {diagnosis}</p>
              )}
              
              <div>
                <span className="font-bold text-slate-900">💊 Prescribed Medicines ({medicines.length}):</span>
                <ul className="mt-1 space-y-1 pl-2">
                  {medicines.map((m, idx) => (
                    <li key={idx} className="flex items-center gap-1.5 text-slate-800">
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0"></span>
                      <span className="font-semibold">{m.name}</span>
                      <span className="text-slate-500">
                        ({[m.dosage_form, m.strength].filter(Boolean).join(' ') || 'Standard'}) • Dose: <strong className="text-slate-900">{m.frequency}</strong> for {m.duration} {m.instructions ? `[${m.instructions}]` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {notes && (
                <p className="mt-1 pt-1 border-t border-blue-100/60"><span className="font-bold text-slate-900">📝 Doctor Advice:</span> {notes}</p>
              )}
            </div>

            {/* Attached Diagnostic Lab Reports Notification */}
            {attachedLabReportsCount > 0 && (
              <div className="mt-3 p-2.5 bg-purple-50/80 border border-purple-200/90 rounded-lg flex items-center justify-between shadow-xs">
                <div className="flex items-center gap-2">
                  <FlaskConical size={16} className="text-purple-700 shrink-0" />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-bold text-purple-900">
                        {attachedLabReportsCount} Verified Lab Investigation Report{attachedLabReportsCount > 1 ? 's' : ''} Attached
                      </p>
                      <span className="bg-purple-200 text-purple-900 text-[9px] font-bold px-1.5 py-0.5 rounded">
                        Page 2+
                      </span>
                    </div>
                    <p className="text-[11px] text-purple-700">Merged into unified PDF dossier & sent to WhatsApp at ₹0 extra Meta API cost</p>
                  </div>
                </div>
                <span className="text-xs font-extrabold text-purple-700 bg-white border border-purple-200 px-2 py-0.5 rounded-md">
                  Unified PDF
                </span>
              </div>
            )}

            {/* Optional Daily Reminders Toggle */}
            <div className="mt-3 p-2.5 bg-white border border-blue-100 rounded-lg flex items-center justify-between shadow-xs">
              <div className="flex items-center gap-2">
                <span className="text-base">🔔</span>
                <div>
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs font-bold text-slate-800">Automated Daily Morning Dose Reminders (8:00 AM)</p>
                    {!isMorningAllowed && (
                      <span className="bg-amber-100 text-amber-800 text-[9px] font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5">
                        <Lock size={10} /> Specialist
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {!isWhatsappConsented
                      ? 'Disabled — patient opted out of WhatsApp notifications'
                      : 'Send patient daily morning WhatsApp dose alerts for course duration'}
                  </p>
                </div>
              </div>
              <label className={`relative inline-flex items-center ${!isWhatsappConsented ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
                <input
                  type="checkbox"
                  checked={enableDailyReminders}
                  disabled={!isWhatsappConsented}
                  onChange={(e) => handleToggleDailyReminders(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-clinic-emerald"></div>
              </label>
            </div>
          </div>

          {/* Clinical Info */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-gray-200 rounded-lg p-4">
              <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2 flex items-center">
                <User size={14} className="mr-1.5" /> Chief Complaint
              </h3>
              <p className="text-sm font-medium text-clinic-navy">{chiefComplaint || 'Not specified'}</p>
            </div>
            <div className="border border-gray-200 rounded-lg p-4">
              <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2 flex items-center">
                <Stethoscope size={14} className="mr-1.5" /> Diagnosis
              </h3>
              <p className="text-sm font-medium text-clinic-navy">{diagnosis || 'Not specified'}</p>
            </div>
          </div>

          {/* Medicines */}
          <div>
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3 flex items-center">
              <Pill size={14} className="mr-1.5" /> Prescribed Medicines ({medicines.length})
            </h3>
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-500 uppercase">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Medicine</th>
                    <th className="px-4 py-3 font-semibold">Dosage</th>
                    <th className="px-4 py-3 font-semibold">Frequency</th>
                    <th className="px-4 py-3 font-semibold">Duration</th>
                    <th className="px-4 py-3 font-semibold">Instructions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {medicines.map((med, idx) => (
                    <tr key={idx} className="hover:bg-gray-50/50 transition-colors">
                      <td className="px-4 py-3 font-bold text-clinic-navy">{med.name}</td>
                      <td className="px-4 py-3 text-gray-600">
                        {[med.dosage_form, med.strength].filter(Boolean).join(' ') || 'Standard'}
                      </td>
                      <td className="px-4 py-3 text-gray-600 font-semibold">{med.frequency}</td>
                      <td className="px-4 py-3 text-gray-600 font-semibold">{med.duration}</td>
                      <td className="px-4 py-3 text-gray-600">{med.instructions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Notes & Follow Up */}
          {(notes || followUpDate) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {notes && (
                <div className="border border-gray-200 rounded-lg p-4 bg-yellow-50/30">
                  <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2 flex items-center">
                    <FileText size={14} className="mr-1.5" /> Advice & Notes
                  </h3>
                  <p className="text-sm font-medium text-clinic-navy whitespace-pre-wrap">{notes}</p>
                </div>
              )}
              {followUpDate && (
                <div className="border border-gray-200 rounded-lg p-4 bg-emerald-50/30">
                  <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2 flex items-center">
                    <CheckCircle size={14} className="mr-1.5" /> Follow-up
                  </h3>
                  <p className="text-sm font-bold text-clinic-emeraldDark">
                    {new Date(followUpDate).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="bg-gray-50 px-6 py-4 border-t border-gray-200 flex justify-end gap-3 shrink-0">
          <button 
            onClick={onClose}
            disabled={saving}
            className="px-6 py-2.5 rounded-xl font-bold text-gray-600 hover:bg-gray-200 transition-colors disabled:opacity-50"
          >
            Edit Prescription
          </button>
          <button 
            onClick={() => {
              const incomplete = medicines.some(
                m => !m.frequency?.trim() || !m.duration?.trim() || !m.instructions?.trim()
              );
              if (incomplete) {
                alert('All medicines must have Frequency, Duration, and Instructions specified before generating the prescription.');
                return;
              }
              onConfirm(enableDailyReminders);
            }}
            disabled={saving || medicines.length === 0}
            className="bg-clinic-emerald hover:bg-clinic-emeraldDark text-white font-bold px-8 py-2.5 rounded-xl shadow-md hover:shadow-lg transition-all flex items-center disabled:bg-emerald-300"
          >
            {saving ? (
              <><Activity className="animate-pulse mr-2" size={18}/> Generating...</>
            ) : (
              'Confirm & Generate Rx'
            )}
          </button>
        </div>

      </div>

      <FeatureUpsellModal
        isOpen={showUpsell}
        featureKey="MORNING_ADHERENCE"
        onClose={() => setShowUpsell(false)}
      />
    </div>
  );
}
