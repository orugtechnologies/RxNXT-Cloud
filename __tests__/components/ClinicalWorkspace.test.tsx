import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PrescriptionCart, { PrescribedMedicine } from '@/components/prescriptions/PrescriptionCart';
import PrescriptionWorkflow from '@/app/doctor/prescription/page';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => new URLSearchParams('patientId=pat_1'),
}));

jest.mock('qrcode', () => ({
  toDataURL: jest.fn().mockResolvedValue('data:image/png;base64,fakeqr'),
}));

jest.mock('@/components/prescriptions/PrescriptionPrintView', () => ({
  generatePrescriptionPDF: jest.fn().mockReturnValue('data:application/pdf;base64,fakepdf'),
}));

jest.mock('@/components/prescriptions/LivePrescriptionSheet', () => {
  return function MockLivePrescriptionSheet({ patient, medicines, previewOnly }: any) {
    return (
      <div data-testid="live-prescription-sheet" data-preview-only={String(Boolean(previewOnly))}>
        <span>Preview Patient: {patient?.name}</span>
        <span>Preview Meds: {medicines?.length}</span>
      </div>
    );
  };
});

jest.mock('@/components/prescriptions/SaveTemplateModal', () => () => null);
jest.mock('@/components/prescriptions/ReviewPrescriptionModal', () => () => null);
jest.mock('@/components/patients/AddPatientModal', () => () => null);
jest.mock('@/components/subscription/SubscriptionLockoutModal', () => () => null);
jest.mock('@/components/lab/LabReportViewerModal', () => () => null);

const SAMPLE_MEDS: PrescribedMedicine[] = [
  { id: 'm1', name: 'Dolo 650', dosage_form: 'Tablet', strength: '650mg', frequency: '1-0-1', duration: '3 days', instructions: 'After Food' },
  { id: 'm2', name: 'Cetirizine 10mg', dosage_form: 'Tablet', strength: '10mg', frequency: '0-0-1', duration: '3 days', instructions: 'At bedtime' },
  { id: 'm3', name: 'Pantocid 40mg', dosage_form: 'Tablet', strength: '40mg', frequency: '1-0-0', duration: '3 days', instructions: 'Before Food' },
  { id: 'm4', name: 'Azithral', dosage_form: 'Tablet', strength: '500mg', frequency: '1-0-1 (Morning-Night)', duration: '5 days', instructions: 'After Food' },
  { id: 'm5', name: 'Augmentin', dosage_form: 'Tablet', strength: '625mg', frequency: '1-0-1', duration: '5 days', instructions: 'After Food' },
];

describe('Clinical Workspace 2-Column Refactor & Inline Cart Rows', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (global.fetch as jest.Mock) = jest.fn(async (url: string) => {
      if (url.includes('/api/doctor/me')) {
        return { ok: true, json: async () => ({ doctorName: 'Dr. Anand', clinicName: 'Samatha Clinic' }) };
      }
      if (url.includes('/api/patients/pat_1')) {
        return {
          ok: true,
          json: async () => ({
            patient: { id: 'pat_1', name: 'Mathew', age: 36, gender: 'Male', phone: '+919966773614', whatsappConsent: true },
            encounters: [
              {
                id: 'enc_1',
                created_at: '2026-11-29T10:00:00Z',
                chief_complaint: 'Cold & Runny Nose, Cough',
                diagnosis: 'Acute Viral URI',
                medicines: [
                  { drug_id: 'd1', medicine_name: 'Dolo 650', dosage_form: 'Tablet', strength: '650mg', frequency: '1-0-1', duration: '3 days', instructions: 'After Food' },
                ],
              },
            ],
          }),
        };
      }
      if (url.includes('/api/prescriptions/recent')) {
        return {
          ok: true,
          json: async () => ({
            data: {
              chiefComplaint: 'Cold & Runny Nose, Cough',
              diagnosis: 'Acute Viral URI',
              notes: '',
              medicines: SAMPLE_MEDS,
            },
          }),
        };
      }
      if (url.includes('/api/templates')) {
        return { ok: true, json: async () => ({ data: [] }) };
      }
      if (url.includes('/api/drugs/preferences')) {
        return {
          ok: true,
          json: async () => ({
            data: [
              { id: 'fp1', drugId: 'd10', name: 'Pan 40mg', genericName: 'Pantoprazole', dosage_form: 'Tablet', strength: '40mg', route: 'Oral', frequency: '1-0-0', duration: '5 days', instructions: 'Before Food' },
            ],
          }),
        };
      }
      if (url.includes('/api/lab/orders')) {
        return { ok: true, json: async () => ({ data: [] }) };
      }
      return { ok: true, json: async () => ({}) };
    }) as any;
  });

  describe('PrescriptionCart compact rows & inline popovers', () => {
    it('renders 5 compact rows and updates frequency, duration, and instructions inline', () => {
      const onUpdate = jest.fn();
      const onRemove = jest.fn();

      render(<PrescriptionCart medicines={SAMPLE_MEDS} onUpdate={onUpdate} onRemove={onRemove} />);

      expect(screen.getByText('Dolo 650')).toBeInTheDocument();
      expect(screen.getByText('Augmentin')).toBeInTheDocument();
      // Annotated frequency is stripped cleanly on pill display
      expect(screen.getAllByText('1-0-1').length).toBe(3);

      // Click frequency pill for Dolo 650
      fireEvent.click(screen.getByLabelText('Edit frequency for Dolo 650'));
      fireEvent.click(screen.getByRole('button', { name: '1-1-1' }));
      expect(onUpdate).toHaveBeenCalledWith('m1', { frequency: '1-1-1' });

      // Click duration pill for Dolo 650
      fireEvent.click(screen.getByLabelText('Edit duration for Dolo 650'));
      fireEvent.click(screen.getByRole('button', { name: '7 days' }));
      expect(onUpdate).toHaveBeenCalledWith('m1', { duration: '7 days' });

      // Click instructions pill for Dolo 650
      fireEvent.click(screen.getByLabelText('Edit instructions for Dolo 650'));
      fireEvent.click(screen.getByRole('button', { name: 'Before Food' }));
      expect(onUpdate).toHaveBeenCalledWith('m1', { instructions: 'Before Food' });
    });
  });

  describe('PrescriptionWorkflow 2-column viewport layout & Preview modal', () => {
    it('renders sticky top patient bar, 2-column workspace, sticky dispatch CTA, and opens Preview Rx on demand', async () => {
      const { container } = render(<PrescriptionWorkflow />);

      await waitFor(() => {
        expect(screen.getByText('Mathew')).toBeInTheDocument();
        expect(screen.getByText('Prescribed Medicines (5)')).toBeInTheDocument();
        expect(screen.getByText(/My Frequent Drugs/i)).toBeInTheDocument();
      });

      // Outer container locks to full viewport height without page scroll
      expect(container.firstChild).toHaveClass('h-full', 'flex', 'flex-col', 'overflow-hidden');

      // Clutter removed: no Clinical Workspace h1 marketing banner or live preview column by default
      expect(screen.queryByText('Zero-Typing Faster Prescription Generator')).not.toBeInTheDocument();
      expect(screen.queryByTestId('live-prescription-sheet')).not.toBeInTheDocument();

      // Primary sections & sticky bar controls are present simultaneously
      expect(screen.getByText('Chief Complaints')).toBeInTheDocument();
      expect(screen.getByText('Diagnosis / Impression')).toBeInTheDocument();
      expect(screen.getByText("Doctor's Advice")).toBeInTheDocument();
      expect(screen.getByText('Follow-up:')).toBeInTheDocument();
      expect(screen.getByText('Prescribed Medicines (5)')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Generate & Send Rx via WhatsApp/i })).toBeEnabled();
      expect(screen.getByText('Queue to In-House Pharmacy')).toBeInTheDocument();

      // Click Preview Rx to open on-demand NMC preview modal
      fireEvent.click(screen.getByRole('button', { name: /Preview Rx/i }));
      expect(screen.getByTestId('live-prescription-sheet')).toHaveAttribute('data-preview-only', 'true');
      expect(screen.getByText('Preview Meds: 5')).toBeInTheDocument();
    });
  });
});
