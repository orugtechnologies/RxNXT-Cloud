'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import PatientSearchUI, { Patient } from '@/components/patients/PatientSearchUI';
import AddPatientModal from '@/components/patients/AddPatientModal';
import DrugSearchUI from '@/components/drugs/DrugSearchUI';
import PrescriptionCart, { PrescribedMedicine } from '@/components/prescriptions/PrescriptionCart';
import SaveTemplateModal from '@/components/prescriptions/SaveTemplateModal';
import ReviewPrescriptionModal from '@/components/prescriptions/ReviewPrescriptionModal';
import { generatePrescriptionPDF } from '@/components/prescriptions/PrescriptionPrintView';
import TemplateManagementUI from '@/components/prescriptions/TemplateManagementUI';
import AIPatientSummaryCard from '@/components/patients/AIPatientSummaryCard';
import ProtocolPacksBar from '@/components/prescriptions/ProtocolPacksBar';
import QuickTestAndDripPanel, { InvestigationItem, DayCareProcedureItem } from '@/components/prescriptions/QuickTestAndDripPanel';
import QuickSymptomsDiagnosis from '@/components/prescriptions/QuickSymptomsDiagnosis';
import FrequentDrugsBar from '@/components/drugs/FrequentDrugsBar';
import QuickAdviceChips from '@/components/prescriptions/QuickAdviceChips';
import LivePrescriptionSheet from '@/components/prescriptions/LivePrescriptionSheet';
import SubscriptionLockoutModal from '@/components/subscription/SubscriptionLockoutModal';
import LabReportViewerModal from '@/components/lab/LabReportViewerModal';
import { useWorkspaceLayout } from '@/hooks/useWorkspaceLayout';
import { getSmartClinicalDefaults } from '@/lib/prescriptionClinicalDefaults';
import {
  Menu,
  Eye,
  Printer,
  Send,
  AlertCircle,
  FlaskConical,
  History,
  X,
  Copy,
  Maximize2,
  Minimize2,
  Calendar,
  Activity,
} from 'lucide-react';

function PrescriptionWorkflowContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab = searchParams.get('tab');

  const {
    sidebarState,
    headerCollapsed,
    isFullWorkspace,
    toggleSidebar,
    toggleHeader,
    toggleFullWorkspace,
    toggleMobileMenu,
  } = useWorkspaceLayout();

  const [patient, setPatient] = useState<Patient | null>(null);
  const [patientEncounters, setPatientEncounters] = useState<any[]>([]);
  const [showAddPatient, setShowAddPatient] = useState(false);
  const [newPatientQuery, setNewPatientQuery] = useState('');

  const [medicines, setMedicines] = useState<PrescribedMedicine[]>([]);
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [notes, setNotes] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');

  // Diagnostic tests & Day-care drips
  const [selectedTests, setSelectedTests] = useState<InvestigationItem[]>([]);
  const [selectedDrips, setSelectedDrips] = useState<DayCareProcedureItem[]>([]);
  const [queueToPharmacy, setQueueToPharmacy] = useState(true);
  const [showLabDrawer, setShowLabDrawer] = useState(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);

  const [queueId, setQueueId] = useState<string | null>(null);
  const [sendingForTests, setSendingForTests] = useState(false);
  const [patientLabOrders, setPatientLabOrders] = useState<any[]>([]);
  const [selectedReportData, setSelectedReportData] = useState<any | null>(null);
  const [showLabViewer, setShowLabViewer] = useState(false);

  const setQuickFollowUp = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    setFollowUpDate(d.toISOString().split('T')[0]);
  };

  const [saving, setSaving] = useState(false);
  const [, setFetchingPastRx] = useState(false);
  const [showSaveTemplate, setShowSaveTemplate] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [prescriptionId, setPrescriptionId] = useState<string | undefined>();
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [templateKey, setTemplateKey] = useState(0);

  const [showLockoutModal, setShowLockoutModal] = useState(false);
  const [lockoutInfo, setLockoutInfo] = useState<{ isUsageLocked?: boolean; prescriptionsCount?: number } | null>(null);

  const [startTime, setStartTime] = useState<number | null>(null);
  const [creationMethod, setCreationMethod] = useState<'MANUAL' | 'TEMPLATE'>('MANUAL');
  const [lastTimeTaken, setLastTimeTaken] = useState<number | null>(null);

  const [doctorContext, setDoctorContext] = useState<any>({});

  const fetchPatientLabOrders = async (pid: string) => {
    try {
      const labRes = await fetch(`/api/lab/orders?patientId=${pid}`);
      if (labRes.ok) {
        const labJson = await labRes.json();
        setPatientLabOrders(labJson.data || []);
      }
    } catch (labErr) {
      console.warn('Failed to fetch patient lab orders:', labErr);
    }
  };

  const handleOpenTestReport = async (orderId: string, testId?: string) => {
    try {
      const res = await fetch(`/api/lab/orders/${orderId}`);
      if (res.ok) {
        const json = await res.json();
        const full = json.data;
        const comp = testId
          ? full.tests?.find((t: any) => t.id === testId) || full.tests?.[0]
          : full.tests?.find((t: any) => t.status === 'COMPLETED') || full.tests?.[0];
        if (comp) {
          setSelectedReportData({
            orderNumber: full.orderNumber,
            orderDate: full.createdAt,
            clinicName: full.clinic?.name,
            clinicAddress: full.clinic?.address,
            clinicPhone: full.clinic?.phone,
            patient: full.patient,
            doctorName: full.doctor?.fullName,
            technicianName: comp.technicianName,
            testName: comp.testName,
            category: comp.category,
            results: comp.results || [],
            impression: comp.impression,
            isAbnormal: comp.isAbnormal,
            completedAt: comp.completedAt,
          });
          setShowLabViewer(true);
        }
      }
    } catch (e) {
      console.error('Failed to view lab report:', e);
    }
  };

  useEffect(() => {
    fetch('/api/doctor/me')
      .then(res => res.json())
      .then(data => setDoctorContext(data))
      .catch(err => console.error('Error fetching doctor context:', err));
  }, []);

  useEffect(() => {
    const cloneId = searchParams.get('clone');
    const paramPatientId = searchParams.get('patient') || searchParams.get('patientId');
    const paramQueueId = searchParams.get('queueId');
    if (paramQueueId) setQueueId(paramQueueId);

    if (cloneId) {
      setFetchingPastRx(true);
      fetch(`/api/prescriptions/${cloneId}`)
        .then(res => res.json())
        .then(async (json) => {
          if (json.data) {
            setPatient(json.data.patient);
            if (!startTime) setStartTime(Date.now());
            setChiefComplaint(json.data.chiefComplaint || '');
            setDiagnosis(json.data.diagnosis || '');
            setNotes(json.data.notes || '');

            const medsToLoad = (json.data.medicines || []).map((m: any) => ({
              id: Math.random().toString(36).substr(2, 9),
              generic_id: m.drugId,
              name: m.name,
              dosage_form: m.dosage_form,
              strength: m.strength,
              route: m.route,
              frequency: m.frequency,
              duration: m.duration,
              instructions: m.instructions,
            }));

            setMedicines(medsToLoad);

            const targetPatientId = json.data.patient?.id || paramPatientId;
            if (targetPatientId) {
              fetchPatientLabOrders(targetPatientId);
              try {
                const histRes = await fetch(`/api/patients/${targetPatientId}`);
                if (histRes.ok) {
                  const histJson = await histRes.json();
                  setPatientEncounters(histJson.encounters || []);
                }
              } catch (e) {
                console.error('Error fetching patient history on clone:', e);
              }
            }
          }
        })
        .catch(err => console.error('Error cloning prescription:', err))
        .finally(() => setFetchingPastRx(false));
    } else if (paramPatientId) {
      setFetchingPastRx(true);
      fetchPatientLabOrders(paramPatientId);
      fetch(`/api/patients/${paramPatientId}`)
        .then(res => res.json())
        .then(json => {
          if (json.patient) {
            setPatient(json.patient);
            setPatientEncounters(json.encounters || []);
            if (!startTime) setStartTime(Date.now());

            return fetch(`/api/prescriptions/recent?patientId=${paramPatientId}`)
              .then(r => r.json())
              .then(rxJson => {
                if (rxJson.data && rxJson.data.medicines && rxJson.data.medicines.length > 0) {
                  setChiefComplaint(rxJson.data.chiefComplaint || '');
                  setDiagnosis(rxJson.data.diagnosis || '');
                  setNotes(rxJson.data.notes || '');
                  setMedicines(rxJson.data.medicines);
                }
              });
          }
        })
        .catch(err => console.error('Error loading patient from URL:', err))
        .finally(() => setFetchingPastRx(false));
    }
  }, [searchParams]);

  // Global Doctor Hotkeys ('/' for search, Ctrl+Enter to finish)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes((document.activeElement?.tagName || ''))) {
        const searchInput = document.getElementById('drug-search-input') as HTMLInputElement | null;
        if (searchInput) {
          e.preventDefault();
          searchInput.focus();
          searchInput.select();
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (patient && medicines.length > 0) {
          const validation = validatePrescriptionMedicines();
          if (!validation.isValid) {
            alert(validation.message);
            return;
          }
          setShowReview(true);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [patient, medicines]);

  const handlePatientSelect = async (selectedPatient: Patient) => {
    setPatient(selectedPatient);
    setPatientEncounters([]);
    if (!startTime) setStartTime(Date.now());
    setFetchingPastRx(true);

    try {
      const res = await fetch(`/api/prescriptions/recent?patientId=${selectedPatient.id}`);
      if (res.ok) {
        const json = await res.json();
        if (json.data && json.data.medicines && json.data.medicines.length > 0) {
          setChiefComplaint(json.data.chiefComplaint || '');
          setDiagnosis(json.data.diagnosis || '');
          setNotes(json.data.notes || '');
          setMedicines(json.data.medicines);
        }
      }

      const histRes = await fetch(`/api/patients/${selectedPatient.id}`);
      if (histRes.ok) {
        const histJson = await histRes.json();
        setPatientEncounters(histJson.encounters || []);
        if (histJson.patient) {
          setPatient(histJson.patient);
        }
      }

      await fetchPatientLabOrders(selectedPatient.id);
    } catch (err) {
      console.error('Error fetching past rx:', err);
    } finally {
      setFetchingPastRx(false);
    }
  };

  const handleCopyEncounterToCart = (encounter: any) => {
    if (!encounter) return;
    if (!chiefComplaint && (encounter.chief_complaint || encounter.chiefComplaint)) {
      setChiefComplaint(encounter.chief_complaint || encounter.chiefComplaint || '');
    }
    if (!diagnosis && encounter.diagnosis) {
      setDiagnosis(encounter.diagnosis);
    }
    const encMeds: PrescribedMedicine[] = (encounter.medicines || []).map((m: any) => ({
      id: Math.random().toString(36).substr(2, 9),
      generic_id: m.drug_id || m.drugId || m.generic_id,
      name: m.medicine_name || m.name || m.customName || 'Medicine',
      dosage_form: m.dosage_form || m.dosageForm || '',
      strength: m.strength || '',
      route: m.route || '',
      frequency: m.frequency || '1-0-1',
      duration: m.duration || '5 days',
      instructions: m.instructions || 'After Food',
    }));
    if (encMeds.length > 0) {
      setMedicines(encMeds);
      setCreationMethod('TEMPLATE');
    }
    setShowHistoryDrawer(false);
  };

  const handleDrugSelect = (drug: any) => {
    const smart = getSmartClinicalDefaults(drug.brand_name || drug.generic_name, drug.generic_name);
    const newMed: PrescribedMedicine = {
      id: Math.random().toString(36).substr(2, 9),
      generic_id: drug.generic_id,
      brand_id: drug.brand_id,
      name: drug.brand_name || drug.generic_name,
      dosage_form: drug.dosage_form,
      strength: drug.strength,
      route: drug.route,
      frequency: drug.default_frequency || smart.frequency,
      duration: drug.default_duration || smart.duration,
      instructions: drug.default_instructions || smart.instructions,
    };
    setMedicines(prev => [...prev, newMed]);
    if (!startTime) setStartTime(Date.now());
  };

  const loadTemplate = (meds: PrescribedMedicine[]) => {
    setMedicines(prev => [...prev, ...meds]);
    setCreationMethod('TEMPLATE');
    if (!startTime) setStartTime(Date.now());
  };

  const updateMedicine = (id: string, updates: Partial<PrescribedMedicine>) => {
    setMedicines(prev => prev.map(m => (m.id === id ? { ...m, ...updates } : m)));
  };

  const removeMedicine = (id: string) => {
    setMedicines(prev => prev.filter(m => m.id !== id));
  };

  const validatePrescriptionMedicines = () => {
    if (medicines.length === 0) {
      return { isValid: false, message: 'Please add at least one medicine to the prescription.' };
    }

    const missingDetails: string[] = [];
    medicines.forEach((m, idx) => {
      const missing: string[] = [];
      if (!m.frequency || !m.frequency.trim()) missing.push('Frequency');
      if (!m.duration || !m.duration.trim()) missing.push('Duration');
      if (!m.instructions || !m.instructions.trim()) missing.push('Instructions');

      if (missing.length > 0) {
        missingDetails.push(`• ${m.name || `Medicine #${idx + 1}`}: Missing ${missing.join(', ')}`);
      }
    });

    if (missingDetails.length > 0) {
      return {
        isValid: false,
        message: `Please complete all mandatory details for each prescribed medicine before proceeding:\n\n${missingDetails.join('\n')}`,
      };
    }

    return { isValid: true, message: '' };
  };

  const handleToggleTest = (test: InvestigationItem) => {
    setSelectedTests(prev =>
      prev.some(t => t.id === test.id) ? prev.filter(t => t.id !== test.id) : [...prev, test]
    );
  };

  const handleToggleDrip = (drip: DayCareProcedureItem) => {
    setSelectedDrips(prev =>
      prev.some(d => d.id === drip.id) ? prev.filter(d => d.id !== drip.id) : [...prev, drip]
    );
  };

  const handleSendForTests = async () => {
    if (!patient) return alert('Patient is required');
    if (selectedTests.length === 0 && selectedDrips.length === 0) {
      return alert('Please select at least one Test or Drip/Procedure to order.');
    }

    setSendingForTests(true);
    try {
      const testDripItems = [
        ...selectedTests.map(t => ({
          description: t.name,
          quantity: 1,
          unitPrice: t.price,
          totalPrice: t.price,
          itemType: 'OTHER',
        })),
        ...selectedDrips.map(d => ({
          description: d.name,
          quantity: 1,
          unitPrice: d.price,
          totalPrice: d.price,
          itemType: 'OTHER',
        })),
      ];

      const otherFeeTotal = testDripItems.reduce((sum, i) => sum + i.totalPrice, 0);

      await fetch('/api/billing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: patient.id,
          consultationFee: 0,
          otherFee: otherFeeTotal,
          discount: 0,
          paymentStatus: 'PENDING',
          notes: `Ordered: ${[...selectedTests.map(t => t.name), ...selectedDrips.map(d => d.name)].join(', ')}`,
          items: testDripItems,
        }),
      });

      if (selectedTests.length > 0) {
        await fetch('/api/lab/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            patientId: patient.id,
            doctorId: doctorContext?.doctorId || undefined,
            queueItemId: queueId || undefined,
            tests: selectedTests.map(t => ({
              testName: t.name,
              category: t.category,
            })),
          }),
        }).catch(err => console.warn('Lab order creation warning:', err));
      }

      if (queueId) {
        await fetch(`/api/queue/${queueId}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'IN_PROCEDURE' }),
        });
      }

      alert(
        `✅ Patient sent for Tests & Day-Care Procedures.\n\n• Ordered: ${[...selectedTests.map(t => t.name), ...selectedDrips.map(d => d.name)].join(', ')}\n• Test Fees: ₹${otherFeeTotal} (Payable at Lab Counter)\n• Queue updated to "At Lab / Procedure"`
      );

      setShowLabDrawer(false);
      router.push('/doctor/dashboard');
    } catch (err: any) {
      console.error('Error sending for tests:', err);
      alert('Failed to send for tests: ' + (err.message || 'Network error'));
    } finally {
      setSendingForTests(false);
    }
  };

  const getMappedCompletedLabReports = () => {
    return (patientLabOrders || []).flatMap((ord: any) => {
      return (ord.tests || [])
        .filter((t: any) => t.status === 'COMPLETED')
        .map((t: any) => {
          let parsedResults = [];
          try {
            parsedResults =
              typeof t.results === 'string'
                ? JSON.parse(t.results)
                : Array.isArray(t.results)
                ? t.results
                : [];
          } catch {
            parsedResults = [];
          }
          return {
            orderNumber: ord.orderNumber,
            orderDate: ord.createdAt,
            clinicName: ord.clinic?.name || doctorContext?.clinicName,
            clinicAddress: ord.clinic?.address || doctorContext?.clinicAddress,
            clinicPhone: ord.clinic?.phone || doctorContext?.clinicPhone,
            patient: {
              name: patient?.name || ord.patient?.name || 'Patient',
              age: patient?.age ?? ord.patient?.age,
              gender: patient?.gender || ord.patient?.gender,
              phone: patient?.phone || ord.patient?.phone,
            },
            doctorName: ord.doctor?.fullName || doctorContext?.doctorName,
            technicianName: t.technicianName,
            testName: t.testName,
            category: t.category,
            results: parsedResults,
            impression: t.impression,
          };
        });
    });
  };

  const handleProceedToReview = () => {
    const validation = validatePrescriptionMedicines();
    if (!validation.isValid) {
      alert(validation.message);
      return;
    }
    setShowReview(true);
  };

  const handleDirectPrint = () => {
    if (!patient) return;
    const validation = validatePrescriptionMedicines();
    if (!validation.isValid) {
      alert(validation.message);
      return;
    }
    if (!prescriptionId) {
      // Save & generate official ID cleanly before printing so RX ID and pharmacy sync remain intact
      setShowReview(true);
      return;
    }
    try {
      generatePrescriptionPDF(
        {
          patient,
          medicines,
          chiefComplaint,
          diagnosis,
          notes,
          followUpDate,
          rxId: prescriptionId,
          prescriptionId,
          labReports: getMappedCompletedLabReports(),
          ...doctorContext,
        },
        false
      );
    } catch (err) {
      console.error('Print error:', err);
    }
  };

  const savePrescription = async (enableDailyReminders?: boolean) => {
    if (!patient || medicines.length === 0) return alert('Patient and Medicines are required');
    const validation = validatePrescriptionMedicines();
    if (!validation.isValid) return alert(validation.message);
    setSaving(true);
    try {
      const res = await fetch('/api/prescriptions/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: patient.id,
          chiefComplaint,
          diagnosis,
          notes,
          followUpDate,
          medicines,
          queueToPharmacy,
          timeTakenSeconds: startTime ? Math.floor((Date.now() - startTime) / 1000) : null,
          creationMethod,
          enableDailyReminders: enableDailyReminders !== undefined ? enableDailyReminders : true,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        if (res.status === 401) {
          throw new Error('Your session has expired. Please refresh the page and log in again.');
        }
        if (
          res.status === 403 &&
          (errData.error === 'TRIAL_USAGE_LIMIT_REACHED' || errData.error === 'SUBSCRIPTION_EXPIRED')
        ) {
          setLockoutInfo({
            isUsageLocked: errData.error === 'TRIAL_USAGE_LIMIT_REACHED' || errData.subscription?.isUsageLocked,
            prescriptionsCount: errData.subscription?.prescriptionsCount || 150,
          });
          setShowLockoutModal(true);
          setShowReview(false);
          return;
        }
        throw new Error(errData.message || errData.error || `Server error (${res.status}): Failed to save prescription`);
      }

      const data = await res.json();
      const createdRxId = data.prescriptionId;
      setPrescriptionId(createdRxId);

      try {
        const completedLabReports = getMappedCompletedLabReports();
        const base64 = generatePrescriptionPDF(
          {
            patient,
            medicines,
            chiefComplaint,
            diagnosis,
            notes,
            followUpDate,
            rxId: createdRxId,
            prescriptionId: createdRxId,
            labReports: completedLabReports,
            ...doctorContext,
          },
          true
        ) as string;
        setPdfBase64(base64);

        generatePrescriptionPDF(
          {
            patient,
            medicines,
            chiefComplaint,
            diagnosis,
            notes,
            followUpDate,
            rxId: createdRxId,
            prescriptionId: createdRxId,
            labReports: completedLabReports,
            ...doctorContext,
          },
          false
        );
      } catch (pdfErr) {
        console.warn('PDF rendering warning on client:', pdfErr);
      }
      if (startTime) {
        setLastTimeTaken(Math.floor((Date.now() - startTime) / 1000));
      }
      setIsSuccess(true);
    } catch (err: any) {
      console.error('Prescription save error:', err);
      alert(err.message || 'Error saving prescription');
    } finally {
      setSaving(false);
    }
  };

  const startNewPrescription = () => {
    setPatient(null);
    setPatientEncounters([]);
    setPatientLabOrders([]);
    setMedicines([]);
    setSelectedTests([]);
    setSelectedDrips([]);
    setChiefComplaint('');
    setDiagnosis('');
    setNotes('');
    setFollowUpDate('');
    setShowReview(false);
    setShowPreviewModal(false);
    setShowHistoryDrawer(false);
    setShowLabDrawer(false);
    setIsSuccess(false);
    setPrescriptionId(undefined);
    setPdfBase64(null);
    setStartTime(null);
    setCreationMethod('MANUAL');
    setLastTimeTaken(null);
  };

  const patientAllergies = patient?.allergies;
  const allergyConflicts = patientAllergies
    ? medicines.filter(m => {
        const allergenTerms = patientAllergies.toLowerCase().split(/[,;\s]+/).filter(w => w.length > 2);
        const medName = (m.name || '').toLowerCase();
        return allergenTerms.some(term => medName.includes(term));
      })
    : [];

  if (tab === 'templates') {
    return (
      <div className="h-full overflow-y-auto p-4 sm:p-6">
        <TemplateManagementUI />
      </div>
    );
  }

  const lastVisitDateRaw = patientEncounters?.[0]?.created_at || patientEncounters?.[0]?.createdAt;
  const lastVisitLabel = lastVisitDateRaw
    ? new Date(lastVisitDateRaw).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : null;

  const completedLabTests = (patientLabOrders || []).flatMap((o: any) =>
    (o.tests || []).filter((t: any) => t.status === 'COMPLETED').map((t: any) => ({ ...t, orderId: o.id }))
  );

  const labSelectionCount = selectedTests.length + selectedDrips.length;

  return (
    <div className="h-full flex flex-col overflow-hidden bg-slate-50">
      {/* 1. Sticky Top Patient Bar (~48px) */}
      <header className="h-12 shrink-0 bg-white border-b border-slate-200 px-3 sm:px-4 flex items-center justify-between gap-2 z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Hamburger button replacing floating vertical MENU tab */}
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined' && window.innerWidth < 768) {
                toggleMobileMenu();
              } else {
                toggleSidebar();
              }
            }}
            aria-label="Toggle navigation sidebar"
            title={sidebarState === 'hidden' ? 'Show Sidebar' : 'Cycle / Hide Sidebar (Ctrl+B)'}
            className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <Menu size={18} />
          </button>

          {patient ? (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-7 w-7 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-xs shrink-0">
                {patient.name.charAt(0).toUpperCase()}
              </div>
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <span className="font-bold text-slate-900 text-sm truncate">
                  {patient.name}
                </span>
                <span className="text-xs text-slate-600 whitespace-nowrap">
                  {patient.age}y {patient.gender}
                </span>
                {patient.phone && (
                  <span className="text-xs text-slate-500 font-mono hidden sm:inline">
                    • {patient.phone}
                  </span>
                )}
                {patient.allergies && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold">
                    <AlertCircle size={10} />
                    Allergy: {patient.allergies}
                  </span>
                )}
                {patient.vitals && (patient.vitals.bp || patient.vitals.temperature || patient.vitals.spo2) && (
                  <span className="hidden xl:inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium">
                    <Activity size={10} className="text-rose-500" />
                    {patient.vitals.bp && <span>BP {patient.vitals.bp}</span>}
                    {patient.vitals.temperature && <span>{patient.vitals.temperature}°F</span>}
                    {patient.vitals.spo2 && <span>SpO₂ {patient.vitals.spo2}%</span>}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPatient(null)}
                className="text-[11px] font-semibold text-blue-700 hover:underline px-1.5 py-0.5 rounded hover:bg-blue-50 cursor-pointer shrink-0"
              >
                Change
              </button>
            </div>
          ) : (
            <span className="text-sm font-bold text-slate-800">
              Select or Register Patient
            </span>
          )}
        </div>

        {/* Right: Visit Summary, View History, & Workspace Toggles */}
        <div className="flex items-center gap-2 shrink-0">
          {patient && (
            <>
              <span className="hidden md:inline-flex items-center gap-1 text-xs text-slate-600 font-medium">
                {patientEncounters.length > 0 ? (
                  <>
                    <span className="font-semibold text-slate-800">{patientEncounters.length} Prior Visits</span>
                    {lastVisitLabel && <span>• Last: {lastVisitLabel}</span>}
                  </>
                ) : (
                  <span>New Visit</span>
                )}
              </span>

              <button
                type="button"
                onClick={() => setShowHistoryDrawer(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
              >
                <History size={13} />
                <span className="hidden sm:inline">View History</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={toggleHeader}
            title={headerCollapsed ? 'Show Top App Header' : 'Hide Top App Header'}
            className="hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-slate-500 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 cursor-pointer"
          >
            {headerCollapsed ? 'Show Header' : 'Max Height'}
          </button>

          <button
            type="button"
            onClick={toggleFullWorkspace}
            title={isFullWorkspace ? 'Restore Sidebar & Header' : 'Maximize Workspace (F10)'}
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 cursor-pointer"
          >
            {isFullWorkspace ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      {!patient ? (
        <div className="flex-1 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-slate-900">Find Patient for Consultation</h2>
            <PatientSearchUI
              onSelect={handlePatientSelect}
              onAddNew={(q) => {
                setNewPatientQuery(q);
                setShowAddPatient(true);
              }}
            />
          </div>
        </div>
      ) : (
        <>
          {/* 2. Main 2-Column Workspace (~35% Left / ~65% Right) */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* Left Column — Clinical Notes (~35% -> 4 cols of 12) */}
            <aside className="lg:col-span-4 bg-white border-r border-slate-200 overflow-y-auto p-3 space-y-3">
              {/* 1. AI Clinical Insight (Compact & Collapsible) */}
              <AIPatientSummaryCard
                patientId={patient.id}
                encounters={patientEncounters}
                compact
                onCopyLastRx={
                  patientEncounters.length > 0 && (patientEncounters[0]?.medicines || []).length > 0
                    ? () => handleCopyEncounterToCart(patientEncounters[0])
                    : undefined
                }
              />

              {/* 2 & 3. Chief Complaints & Diagnosis / Impression */}
              <QuickSymptomsDiagnosis
                chiefComplaint={chiefComplaint}
                setChiefComplaint={setChiefComplaint}
                diagnosis={diagnosis}
                setDiagnosis={setDiagnosis}
              />

              {/* 4. Doctor's Advice & Follow-up */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                    Doctor&apos;s Advice
                  </h3>
                </div>

                <QuickAdviceChips notes={notes} setNotes={setNotes} compact />

                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Specific advice, dietary notes..."
                  rows={2}
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </aside>

            {/* Right Column — Prescription Engine (~65% -> 8 cols of 12) */}
            <section className="lg:col-span-8 flex flex-col min-h-0 p-3 gap-2.5 overflow-hidden">
              {/* Top 1-Click Search & Quick-Add Strip */}
              <div className="shrink-0 bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
                <ProtocolPacksBar
                  onLoadTemplate={loadTemplate}
                  onOpenSaveModal={() => setShowSaveTemplate(true)}
                  cartCount={medicines.length}
                  refreshKey={templateKey}
                />

                <DrugSearchUI onSelect={handleDrugSelect} />

                <FrequentDrugsBar
                  onAddDrug={(newMed) => {
                    setMedicines(prev => [...prev, newMed]);
                    if (!startTime) setStartTime(Date.now());
                  }}
                  alreadyPrescribedIds={medicines.map(m => m.generic_id || m.brand_id || m.name)}
                />
              </div>

              {/* Ultra-slim Lab Reports Ready Strip (only if completed lab results exist) */}
              {completedLabTests.length > 0 && (
                <div className="shrink-0 bg-purple-50 border border-purple-200 rounded-lg px-3 py-1.5 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-purple-900">
                    <FlaskConical size={14} className="text-purple-700 shrink-0" />
                    <span>Verified Lab Reports Ready:</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {completedLabTests.map((test: any) => {
                      const shortName =
                        test.testName.match(/\((.*?)\)/)?.[1] ||
                        (test.testName.length > 20 ? test.testName.slice(0, 18) + '...' : test.testName);
                      return (
                        <button
                          key={test.id}
                          type="button"
                          onClick={() => handleOpenTestReport(test.orderId, test.id)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 bg-white hover:bg-purple-100 text-purple-900 border border-purple-200 rounded text-[11px] font-semibold cursor-pointer"
                        >
                          <Eye size={11} />
                          <span>{shortName}</span>
                          {test.isAbnormal && <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Prescribed Medicines List */}
              <div className="flex-1 min-h-0 flex flex-col bg-white border border-slate-200 rounded-xl p-3">
                <div className="shrink-0 flex items-center justify-between pb-2">
                  <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Prescribed Medicines ({medicines.length})
                  </h2>
                  {medicines.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMedicines([])}
                      className="text-xs font-semibold text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                    >
                      Clear All
                    </button>
                  )}
                </div>

                {allergyConflicts.length > 0 && (
                  <div className="shrink-0 mb-2 p-2 bg-rose-50 border border-rose-300 rounded-lg text-rose-900 flex items-center gap-2 text-xs">
                    <AlertCircle size={15} className="text-rose-600 shrink-0" />
                    <span>
                      <strong>Allergy Alert:</strong> {patientAllergies} ({allergyConflicts.map(m => m.name).join(', ')})
                    </span>
                  </div>
                )}

                <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
                  <PrescriptionCart
                    medicines={medicines}
                    onUpdate={updateMedicine}
                    onRemove={removeMedicine}
                  />
                </div>

                {/* Follow-up Reminder */}
                <div className="shrink-0 border-t border-slate-200 pt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="text-[11px] font-semibold text-slate-600 mr-0.5 flex items-center gap-1">
                      <Calendar size={11} className="text-slate-400" /> Follow-up:
                    </span>
                    {[
                      { label: '3d', days: 3 },
                      { label: '5d', days: 5 },
                      { label: '7d', days: 7 },
                      { label: '1M', days: 30 },
                    ].map(opt => (
                      <button
                        key={opt.days}
                        type="button"
                        onClick={() => setQuickFollowUp(opt.days)}
                        className="px-2 py-0.5 bg-slate-100 hover:bg-blue-50 hover:text-blue-800 text-slate-700 rounded text-[11px] font-semibold cursor-pointer transition-colors"
                      >
                        {opt.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setFollowUpDate('')}
                      className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded text-[11px] font-medium cursor-pointer"
                    >
                      SOS
                    </button>
                  </div>
                  <input
                    type="date"
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                    className="border border-slate-300 rounded px-1.5 py-0.5 text-[11px] outline-none focus:ring-1 focus:ring-blue-600"
                  />
                </div>
              </div>
            </section>
          </div>

          {/* 3. Sticky Bottom Dispatch Bar (~56px) */}
          <footer className="h-14 shrink-0 bg-white border-t border-slate-200 px-3 sm:px-4 flex items-center justify-between gap-3 z-20">
            {/* Left: Queue Toggles */}
            <div className="flex items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={queueToPharmacy}
                  onChange={(e) => setQueueToPharmacy(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span>Queue to In-House Pharmacy</span>
              </label>

              <button
                type="button"
                onClick={() => setShowLabDrawer(true)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-semibold transition-colors cursor-pointer ${
                  labSelectionCount > 0
                    ? 'bg-blue-50 text-blue-800 border-blue-300'
                    : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70'
                }`}
              >
                <input
                  type="checkbox"
                  readOnly
                  checked={labSelectionCount > 0}
                  className="rounded border-slate-300 text-blue-600 pointer-events-none"
                />
                <span>Queue to Lab{labSelectionCount > 0 ? ` (${labSelectionCount})` : ''}</span>
              </button>
            </div>

            {/* Right: Preview, Print, & Primary WhatsApp CTA */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPreviewModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs transition-colors cursor-pointer"
              >
                <Eye size={14} />
                <span>Preview Rx</span>
              </button>

              <button
                type="button"
                onClick={handleDirectPrint}
                disabled={medicines.length === 0}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs transition-colors disabled:opacity-40 cursor-pointer"
              >
                <Printer size={14} />
                <span>Print</span>
              </button>

              <button
                type="button"
                onClick={handleProceedToReview}
                disabled={medicines.length === 0 || saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Send size={15} />
                <span>Generate &amp; Send Rx via WhatsApp</span>
              </button>
            </div>
          </footer>
        </>
      )}

      {/* On-Demand Prescription Preview Modal */}
      {showPreviewModal && patient && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-100 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-300">
            <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between shrink-0">
              <span className="text-sm font-bold text-slate-900">
                NMC Prescription Preview — {patient.name}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowPreviewModal(false);
                    handleProceedToReview();
                  }}
                  disabled={medicines.length === 0}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                >
                  Generate &amp; Send via WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => setShowPreviewModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <LivePrescriptionSheet
                patient={patient}
                medicines={medicines}
                chiefComplaint={chiefComplaint}
                diagnosis={diagnosis}
                notes={notes}
                followUpDate={followUpDate}
                selectedTests={selectedTests}
                selectedDrips={selectedDrips}
                doctorContext={doctorContext}
                onProceedToReview={() => {
                  setShowPreviewModal(false);
                  handleProceedToReview();
                }}
                onOpenSaveModal={() => setShowSaveTemplate(true)}
                saving={saving}
                previewOnly
              />
            </div>
          </div>
        </div>
      )}

      {/* Patient History & Lab Orders Drawer */}
      {showHistoryDrawer && patient && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="bg-white w-full max-w-lg h-full flex flex-col shadow-2xl border-l border-slate-200">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Visit &amp; Lab History — {patient.name}</h3>
                <p className="text-[11px] text-slate-500">
                  {patientEncounters.length} prior visits • {patientLabOrders.length} lab orders
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryDrawer(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {patientLabOrders.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Lab Investigation History</h4>
                  {patientLabOrders.map((ord: any) => (
                    <div key={ord.id} className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-slate-800">{ord.orderNumber}</span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-slate-200">
                          {ord.status}
                        </span>
                      </div>
                      <div className="space-y-1">
                        {ord.tests?.map((t: any) => (
                          <div key={t.id} className="flex items-center justify-between bg-white px-2 py-1 rounded border border-slate-100">
                            <span className="font-medium text-slate-800">{t.testName}</span>
                            {t.status === 'COMPLETED' ? (
                              <button
                                type="button"
                                onClick={() => handleOpenTestReport(ord.id, t.id)}
                                className="px-2 py-0.5 bg-purple-600 text-white rounded text-[10px] font-semibold cursor-pointer"
                              >
                                View Report
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-400">Processing</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Past Visits</h4>
                {patientEncounters.length === 0 ? (
                  <p className="text-xs text-slate-500">No prior visits recorded.</p>
                ) : (
                  patientEncounters.map((enc: any, idx: number) => (
                    <div key={enc.id || idx} className="p-3 rounded-lg border border-slate-200 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900">
                          {new Date(enc.created_at || enc.createdAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                        {enc.medicines?.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleCopyEncounterToCart(enc)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600 text-white text-[10px] font-semibold cursor-pointer"
                          >
                            <Copy size={10} /> Copy Rx
                          </button>
                        )}
                      </div>
                      {enc.diagnosis && <p className="text-slate-800"><strong>Dx:</strong> {enc.diagnosis}</p>}
                      {(enc.chief_complaint || enc.chiefComplaint) && (
                        <p className="text-slate-600"><strong>CC:</strong> {enc.chief_complaint || enc.chiefComplaint}</p>
                      )}
                      {enc.medicines?.length > 0 && (
                        <p className="text-slate-600">
                          <strong>Meds:</strong> {enc.medicines.map((m: any) => m.medicine_name || m.name).join(', ')}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Lab Tests & Day-Care Drips Drawer */}
      {showLabDrawer && patient && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">Order In-House Lab Tests &amp; Day-Care Procedures</span>
              <button
                type="button"
                onClick={() => setShowLabDrawer(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <QuickTestAndDripPanel
                selectedTests={selectedTests}
                selectedDrips={selectedDrips}
                onToggleTest={handleToggleTest}
                onToggleDrip={handleToggleDrip}
                onSendForTests={handleSendForTests}
                isSending={sendingForTests}
              />
            </div>
          </div>
        </div>
      )}

      {showAddPatient && (
        <AddPatientModal
          initialQuery={newPatientQuery}
          onClose={() => setShowAddPatient(false)}
          onSuccess={(p) => {
            setPatient(p);
            setShowAddPatient(false);
          }}
        />
      )}

      {showSaveTemplate && (
        <SaveTemplateModal
          medicines={medicines}
          onClose={() => setShowSaveTemplate(false)}
          onSuccess={() => {
            setShowSaveTemplate(false);
            setTemplateKey(prev => prev + 1);
            alert('Treatment Group saved successfully!');
          }}
        />
      )}

      {showReview && patient && (
        <ReviewPrescriptionModal
          patient={patient}
          chiefComplaint={chiefComplaint}
          diagnosis={diagnosis}
          medicines={medicines}
          notes={notes}
          followUpDate={followUpDate}
          saving={saving}
          isSuccess={isSuccess}
          prescriptionId={prescriptionId}
          pdfBase64={pdfBase64}
          timeTakenSeconds={lastTimeTaken}
          attachedLabReportsCount={getMappedCompletedLabReports().length}
          onClose={() => {
            if (isSuccess) startNewPrescription();
            else setShowReview(false);
          }}
          onConfirm={savePrescription}
          onNewPrescription={startNewPrescription}
          onGoToDashboard={() => router.push('/doctor/dashboard')}
        />
      )}

      {showLockoutModal && (
        <SubscriptionLockoutModal
          isOpen={showLockoutModal}
          clinicName={doctorContext?.clinicName}
          isTrial={true}
          isUsageLocked={lockoutInfo?.isUsageLocked ?? true}
          prescriptionsCount={lockoutInfo?.prescriptionsCount ?? 150}
          onClose={() => setShowLockoutModal(false)}
        />
      )}

      {showLabViewer && (
        <LabReportViewerModal
          isOpen={showLabViewer}
          onClose={() => setShowLabViewer(false)}
          reportData={selectedReportData}
        />
      )}
    </div>
  );
}

export default function PrescriptionWorkflow() {
  return (
    <Suspense fallback={<div className="p-8">Loading...</div>}>
      <PrescriptionWorkflowContent />
    </Suspense>
  );
}
