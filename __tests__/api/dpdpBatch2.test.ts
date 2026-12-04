import crypto from 'crypto';

jest.mock('next/server', () => {
  class MockNextResponse {
    status: number;
    bodyData: any;
    headers: Map<string, string>;
    constructor(body: any, init?: any) {
      this.bodyData = body;
      this.status = init?.status || 200;
      this.headers = new Map<string, string>(Object.entries(init?.headers || {}));
    }
    async json() {
      return typeof this.bodyData === 'string' ? JSON.parse(this.bodyData) : this.bodyData;
    }
    async text() {
      return typeof this.bodyData === 'string' ? this.bodyData : JSON.stringify(this.bodyData);
    }
    static json(data: any, init?: any) {
      return new MockNextResponse(data, init);
    }
  }
  return { NextResponse: MockNextResponse, NextRequest: jest.fn() };
});

jest.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    clinic: { findUnique: jest.fn() },
    patient: { findFirst: jest.fn(), findMany: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    prescription: { findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn(), create: jest.fn() },
    encounter: { create: jest.fn() },
    prescriptionMedicine: { createMany: jest.fn() },
    reminder: { create: jest.fn(), updateMany: jest.fn() },
    labOrder: { findMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

jest.mock('@/lib/auth-server', () => ({
  getAuthenticatedUser: jest.fn(),
}));

jest.mock('@/lib/subscription', () => ({
  getClinicSubscription: jest.fn().mockResolvedValue({ allowed: true }),
  getClinicWhatsAppUsage: jest.fn().mockResolvedValue({ allowed: true, used: 0, cap: 500 }),
  isDemoEmail: jest.fn().mockReturnValue(false),
}));

jest.mock('@/lib/prescriptionLabHelper', () => {
  const actual = jest.requireActual('@/lib/prescriptionLabHelper');
  return {
    ...actual,
    getCompletedLabReportsForPatient: jest.fn().mockResolvedValue([]),
  };
});

jest.mock('@/services/whatsappService', () => {
  const actual = jest.requireActual('@/services/whatsappService');
  return {
    ...actual,
    sendPrescriptionPDF: jest.fn().mockResolvedValue({ success: true, provider: 'meta' }),
    sendPasswordResetOtp: jest.fn().mockResolvedValue({ success: true, provider: 'meta' }),
    sendWhatsAppServiceReply: jest.fn().mockResolvedValue({ success: true, provider: 'meta' }),
  };
});

import { prisma } from '@/lib/prisma';
import { getAuthenticatedUser } from '@/lib/auth-server';
import {
  maskPhoneForLog,
  sendPrescriptionPDF as mockSendPrescriptionPDF,
  sendPasswordResetOtp as mockSendPasswordResetOtp,
  sendWhatsAppServiceReply as mockSendWhatsAppServiceReply,
} from '@/services/whatsappService';
import { computeOtpHmac } from '@/lib/passwordReset';
import { POST as sendRxPost } from '@/app/api/prescriptions/send/route';
import { POST as saveRxPost } from '@/app/api/prescriptions/save/route';
import { GET as webhookGet, POST as webhookPost } from '@/app/api/webhooks/whatsapp/route';
import { PATCH as patientPatch } from '@/app/api/patients/[id]/route';
import { GET as patientExportGet } from '@/app/api/patients/[id]/export/route';
import { POST as forgotPasswordPost } from '@/app/api/auth/forgot-password/route';
import { POST as resetPasswordPost } from '@/app/api/auth/reset-password/route';
import { PATCH as teamPatch } from '@/app/api/clinic/team/route';
import { POST as superadminResetPost } from '@/app/api/superadmin/users/reset-password/route';

describe('Batch 2: DPDP Consent, STOP Webhook, Lab Gate, Exports & WhatsApp OTP Reset', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = {
      ...originalEnv,
      NEXTAUTH_SECRET: 'test-nextauth-secret-32chars-minimum!',
      META_WA_APP_SECRET: 'meta-app-secret-for-tests',
      META_WA_WEBHOOK_VERIFY_TOKEN: 'rxnxt-verify-token',
    };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('1. Consent Enforcement on Rx Delivery & Scheduling', () => {
    it('blocks POST /api/prescriptions/send with 403 when patient.whatsappConsent is false', async () => {
      (getAuthenticatedUser as jest.Mock).mockResolvedValue({
        id: 'doc_1',
        clinicId: 'clinic_1',
        role: 'doctor',
      });
      (prisma.prescription.findUnique as jest.Mock).mockResolvedValue({
        id: 'rx_1',
        clinicId: 'clinic_1',
        clinic: { id: 'clinic_1', name: 'Care Clinic' },
        patient: { id: 'pat_1', name: 'Ramesh', phone: '+919876543210', whatsappConsent: false },
        encounter: { diagnosis: 'Fever', notes: '' },
        medicines: [],
      });

      const req = {
        json: async () => ({ prescriptionId: 'rx_1' }),
      } as any;
      const res = await sendRxPost(req);
      const json = await res.json();

      expect(res.status).toBe(403);
      expect(json.error).toBe('WHATSAPP_CONSENT_OPTED_OUT');
      expect(mockSendPrescriptionPDF).not.toHaveBeenCalled();
    });

    it('skips creating Reminder rows in POST /api/prescriptions/save when patient.whatsappConsent is false', async () => {
      (getAuthenticatedUser as jest.Mock).mockResolvedValue({
        id: 'doc_1',
        clinicId: 'clinic_1',
        role: 'doctor',
        email: 'doc@clinic.com',
      });
      (prisma.user.findFirst as jest.Mock).mockResolvedValue({
        id: 'doc_1',
        fullName: 'Dr. Test',
        registrationNumber: 'TSMC-12345',
      });
      (prisma.patient.findFirst as jest.Mock).mockResolvedValue({
        id: 'pat_1',
        clinicId: 'clinic_1',
        name: 'Sita',
        whatsappConsent: false,
      });
      const reminderCreateMany = jest.fn().mockResolvedValue({ count: 0 });
      (prisma.$transaction as jest.Mock).mockImplementation(async (cb: any) => {
        const tx = {
          encounter: { create: jest.fn().mockResolvedValue({ id: 'enc_1' }) },
          prescription: {
            create: jest.fn().mockResolvedValue({ id: 'rx_99' }),
            count: jest.fn().mockResolvedValue(0),
            findUnique: jest.fn().mockResolvedValue(null),
            findMany: jest.fn().mockResolvedValue([]),
          },
          prescriptionMedicine: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
          reminder: { updateMany: jest.fn().mockResolvedValue({ count: 0 }), createMany: reminderCreateMany },
          queueItem: {
            findFirst: jest.fn().mockResolvedValue(null),
            update: jest.fn(),
            updateMany: jest.fn().mockResolvedValue({ count: 0 }),
          },
          clinic: { update: jest.fn().mockResolvedValue({}) },
        };
        return await cb(tx);
      });

      const req = {
        json: async () => ({
          patientId: 'pat_1',
          chiefComplaint: 'Cough',
          diagnosis: 'URI',
          enableDailyReminders: true,
          medicines: [
            { name: 'Paracetamol 500mg', frequency: '1-0-1', duration: '3 Days', instructions: 'After food' },
          ],
        }),
      } as any;
      const res = await saveRxPost(req);
      const json = await res.json();

      expect(res.status).toBe(201);
      expect(json.success).toBe(true);
      expect(reminderCreateMany).not.toHaveBeenCalled();
    });
  });

  describe('2. Unreleased Lab Report Gate & Masked PII Logs', () => {
    it('requires releasedToDoctor: true when loading lab reports for prescriptions', async () => {
      const actualHelper = jest.requireActual('@/lib/prescriptionLabHelper');
      (prisma.labOrder.findMany as jest.Mock).mockResolvedValue([]);

      await actualHelper.getCompletedLabReportsForPatient({
        patientId: 'pat_1',
        clinicId: 'clinic_1',
      });

      expect(prisma.labOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            patientId: 'pat_1',
            clinicId: 'clinic_1',
            releasedToDoctor: true,
          }),
        })
      );
    });

    it('masks phone numbers cleanly with maskPhoneForLog', () => {
      expect(maskPhoneForLog('919876543210')).toBe('91******3210');
      expect(maskPhoneForLog('+91 98765 43210')).toBe('91******3210');
      expect(maskPhoneForLog('9876543210')).toBe('******3210');
      expect(maskPhoneForLog(null)).toBe('[no-phone]');
    });
  });

  describe('3. Meta WhatsApp Webhook (/api/webhooks/whatsapp)', () => {
    it('verifies GET challenge only when verify token matches', async () => {
      const okReq = {
        nextUrl: {
          searchParams: new URLSearchParams({
            'hub.mode': 'subscribe',
            'hub.verify_token': 'rxnxt-verify-token',
            'hub.challenge': 'challenge_12345',
          }),
        },
      } as any;
      const okRes = await webhookGet(okReq);
      expect(okRes.status).toBe(200);
      expect(await okRes.text()).toBe('challenge_12345');

      const badReq = {
        nextUrl: {
          searchParams: new URLSearchParams({
            'hub.mode': 'subscribe',
            'hub.verify_token': 'wrong-token',
            'hub.challenge': 'challenge_12345',
          }),
        },
      } as any;
      const badRes = await webhookGet(badReq);
      expect(badRes.status).toBe(403);
    });

    it('rejects unsigned/tampered POST payloads and processes signed STOP & START commands', async () => {
      const stopBody = JSON.stringify({
        entry: [
          {
            changes: [
              {
                value: {
                  messages: [{ from: '919876543210', type: 'text', text: { body: 'STOP' } }],
                },
              },
            ],
          },
        ],
      });

      const badPost = {
        text: async () => stopBody,
        headers: { get: () => 'sha256=deadbeef' },
      } as any;
      const badRes = await webhookPost(badPost);
      expect(badRes.status).toBe(401);

      (prisma.patient.findMany as jest.Mock).mockResolvedValue([
        { id: 'pat_1', phone: '+919876543210' },
      ]);
      (prisma.patient.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.reminder.updateMany as jest.Mock).mockResolvedValue({ count: 2 });

      const sig = 'sha256=' + crypto.createHmac('sha256', 'meta-app-secret-for-tests').update(stopBody).digest('hex');
      const okPost = {
        text: async () => stopBody,
        headers: { get: (name: string) => (name.toLowerCase() === 'x-hub-signature-256' ? sig : null) },
      } as any;
      const okRes = await webhookPost(okPost);
      const okJson = await okRes.json();

      expect(okRes.status).toBe(200);
      expect(okJson.optOutsProcessed).toBe(1);
      expect(prisma.patient.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['pat_1'] } },
        data: { whatsappConsent: false },
      });
      expect(prisma.reminder.updateMany).toHaveBeenCalledWith({
        where: { patientId: { in: ['pat_1'] }, status: 'PENDING' },
        data: { status: 'SUPERSEDED' },
      });
      expect(mockSendWhatsAppServiceReply).toHaveBeenCalled();

      // Now test START opt-in restoration
      const startBody = JSON.stringify({
        entry: [{ changes: [{ value: { messages: [{ from: '919876543210', type: 'text', text: { body: 'START' } }] } }] }],
      });
      const startSig = 'sha256=' + crypto.createHmac('sha256', 'meta-app-secret-for-tests').update(startBody).digest('hex');
      const startPost = {
        text: async () => startBody,
        headers: { get: (name: string) => (name.toLowerCase() === 'x-hub-signature-256' ? startSig : null) },
      } as any;
      const startRes = await webhookPost(startPost);
      const startJson = await startRes.json();
      expect(startRes.status).toBe(200);
      expect(startJson.optInsProcessed).toBe(1);
      expect(prisma.patient.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['pat_1'] } },
        data: { whatsappConsent: true },
      });
    });
  });

  describe('4. Patient Edit, Consent Toggle & DPDP Export', () => {
    it('updates demographics/consent via PATCH and supersedes pending reminders on opt-out', async () => {
      (getAuthenticatedUser as jest.Mock).mockResolvedValue({
        id: 'doc_1',
        clinicId: 'clinic_1',
        role: 'doctor',
      });
      (prisma.patient.findFirst as jest.Mock).mockResolvedValue({
        id: 'pat_1',
        clinicId: 'clinic_1',
      });
      (prisma.patient.update as jest.Mock).mockResolvedValue({
        id: 'pat_1',
        clinicId: 'clinic_1',
        name: 'Anita Rao',
        phone: '+919876543210',
        age: 34,
        gender: 'Female',
        address: 'Hyderabad',
        allergies: 'Penicillin',
        bloodGroup: 'B+',
        whatsappConsent: false,
        createdAt: new Date('2026-11-01T00:00:00Z'),
      });
      (prisma.reminder.updateMany as jest.Mock).mockResolvedValue({ count: 3 });

      const req = {
        json: async () => ({
          name: 'Anita Rao',
          bloodGroup: 'B+',
          allergies: 'Penicillin',
          whatsappConsent: false,
        }),
      } as any;

      const res = await patientPatch(req, { params: { id: 'pat_1' } });
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.patient.whatsappConsent).toBe(false);
      expect(prisma.reminder.updateMany).toHaveBeenCalledWith({
        where: { patientId: 'pat_1', status: 'PENDING' },
        data: { status: 'SUPERSEDED' },
      });
    });

    it('exports JSON and CSV dossiers from GET /api/patients/[id]/export', async () => {
      (getAuthenticatedUser as jest.Mock).mockResolvedValue({
        id: 'doc_1',
        clinicId: 'clinic_1',
        role: 'doctor',
      });
      (prisma.patient.findFirst as jest.Mock).mockResolvedValue({
        id: 'pat_1',
        clinicId: 'clinic_1',
        name: 'Anita Rao',
        phone: '+919876543210',
        age: 34,
        gender: 'Female',
        address: 'Hyderabad',
        allergies: 'None',
        bloodGroup: 'B+',
        whatsappConsent: true,
        createdAt: new Date('2026-11-01T00:00:00Z'),
        updatedAt: new Date('2026-11-01T00:00:00Z'),
        clinic: { id: 'clinic_1', name: 'Care Clinic', phone: '9999999999', email: 'care@clinic.com' },
        encounters: [],
        labOrders: [],
        bills: [],
      });

      const jsonReq = {
        nextUrl: { searchParams: new URLSearchParams({ format: 'json' }) },
      } as any;
      const jsonRes = await patientExportGet(jsonReq, { params: { id: 'pat_1' } });
      expect(jsonRes.status).toBe(200);
      const exported = JSON.parse(await jsonRes.text());
      expect(exported.standard).toBe('DPDP_ACT_2023_PATIENT_DATA_EXPORT');
      expect(exported.patient.name).toBe('Anita Rao');

      const csvReq = {
        nextUrl: { searchParams: new URLSearchParams({ format: 'csv' }) },
      } as any;
      const csvRes = await patientExportGet(csvReq, { params: { id: 'pat_1' } });
      expect(csvRes.status).toBe(200);
      const csvText = await csvRes.text();
      expect(csvText).toContain('PATIENT_PROFILE');
      expect(csvText).toContain('Anita Rao');
    });
  });

  describe('5. WhatsApp OTP Forgot Password & Admin Resets', () => {
    it('sends OTP, enforces rate-limit/attempts, and resets bcrypt password', async () => {
      (prisma.user.findFirst as jest.Mock).mockResolvedValue({
        id: 'user_1',
        email: 'doc@clinic.com',
        phone: '+919876543210',
        status: 'ACTIVE',
        resetOtpRequestedAt: null,
      });
      (prisma.user.update as jest.Mock).mockResolvedValue({});

      const forgotReq = {
        json: async () => ({ identifier: 'doc@clinic.com' }),
      } as any;
      const forgotRes = await forgotPasswordPost(forgotReq);
      expect(forgotRes.status).toBe(200);
      expect(mockSendPasswordResetOtp).toHaveBeenCalledTimes(1);
      const otpSent = (mockSendPasswordResetOtp as jest.Mock).mock.calls[0][1];
      expect(otpSent).toMatch(/^\d{6}$/);

      // Wrong OTP increments attempts
      const expectedHash = computeOtpHmac('user_1', '654321');
      (prisma.user.findFirst as jest.Mock).mockResolvedValue({
        id: 'user_1',
        email: 'doc@clinic.com',
        status: 'ACTIVE',
        resetOtpHash: expectedHash,
        resetOtpExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
        resetOtpAttempts: 0,
      });

      const wrongResetReq = {
        json: async () => ({ identifier: 'doc@clinic.com', otp: '111111', newPassword: 'NewStrongPassword1' }),
      } as any;
      const wrongRes = await resetPasswordPost(wrongResetReq);
      expect(wrongRes.status).toBe(400);
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user_1' },
        data: { resetOtpAttempts: { increment: 1 } },
      });

      // Locked out after 5 attempts
      (prisma.user.findFirst as jest.Mock).mockResolvedValue({
        id: 'user_1',
        email: 'doc@clinic.com',
        status: 'ACTIVE',
        resetOtpHash: expectedHash,
        resetOtpExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
        resetOtpAttempts: 5,
      });
      const lockedRes = await resetPasswordPost({
        json: async () => ({ identifier: 'doc@clinic.com', otp: '654321', newPassword: 'NewStrongPassword1' }),
      } as any);
      expect(lockedRes.status).toBe(429);

      // Valid OTP succeeds and clears OTP columns
      (prisma.user.findFirst as jest.Mock).mockResolvedValue({
        id: 'user_1',
        email: 'doc@clinic.com',
        status: 'ACTIVE',
        resetOtpHash: expectedHash,
        resetOtpExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
        resetOtpAttempts: 0,
      });
      const goodRes = await resetPasswordPost({
        json: async () => ({ identifier: 'doc@clinic.com', otp: '654321', newPassword: 'NewStrongPassword1' }),
      } as any);
      const goodJson = await goodRes.json();
      expect(goodRes.status).toBe(200);
      expect(goodJson.success).toBe(true);
      expect(prisma.user.update).toHaveBeenLastCalledWith({
        where: { id: 'user_1' },
        data: expect.objectContaining({
          resetOtpHash: null,
          resetOtpExpiresAt: null,
          resetOtpAttempts: 0,
        }),
      });
    });

    it('allows clinic admin and superadmin to issue temp password resets cleanly', async () => {
      (getAuthenticatedUser as jest.Mock).mockResolvedValue({
        id: 'admin_1',
        clinicId: 'clinic_1',
        role: 'clinic_admin',
        isClinicAdmin: true,
      });
      (prisma.user.findFirst as jest.Mock).mockResolvedValue({
        id: 'doc_2',
        clinicId: 'clinic_1',
        fullName: 'Dr. Kiran',
        email: 'kiran@clinic.com',
        specialization: 'Cardiology',
      });
      (prisma.clinic.findUnique as jest.Mock).mockResolvedValue({ email: 'owner@clinic.com' });
      (prisma.user.update as jest.Mock).mockResolvedValue({});

      const adminRes = await teamPatch({
        json: async () => ({ doctorId: 'doc_2', action: 'RESET_PASSWORD' }),
      } as any);
      const adminJson = await adminRes.json();
      expect(adminRes.status).toBe(200);
      expect(adminJson.success).toBe(true);
      expect(adminJson.tempPassword).toMatch(/^RxNXT-[A-F0-9]{8}$/);

      (getAuthenticatedUser as jest.Mock).mockResolvedValue({
        id: 'sa_1',
        role: 'superadmin',
      });
      (prisma.user.findFirst as jest.Mock).mockResolvedValue({
        id: 'owner_1',
        email: 'owner@clinic.com',
        fullName: 'Dr. Owner',
        role: 'doctor',
        clinicId: 'clinic_1',
      });

      const saRes = await superadminResetPost({
        json: async () => ({ email: 'owner@clinic.com' }),
      } as any);
      const saJson = await saRes.json();
      expect(saRes.status).toBe(200);
      expect(saJson.success).toBe(true);
      expect(saJson.tempPassword).toMatch(/^RxNXT-[A-F0-9]{8}$/);
    });
  });
});
