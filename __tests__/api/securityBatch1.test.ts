jest.mock('next/server', () => {
  class MockNextResponse {
    status: number;
    bodyData: any;
    constructor(body: any, init?: any) {
      this.bodyData = body;
      this.status = init?.status || 200;
    }
    async json() {
      return typeof this.bodyData === 'string' ? JSON.parse(this.bodyData) : this.bodyData;
    }
    static json(data: any, init?: any) {
      return new MockNextResponse(data, init);
    }
    static redirect(url: any) {
      return { status: 307, redirectedTo: String(url) };
    }
    static next() {
      return { status: 200, next: true };
    }
  }
  return { NextResponse: MockNextResponse, NextRequest: jest.fn() };
});

jest.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), create: jest.fn(), count: jest.fn() },
    clinic: { findUnique: jest.fn(), update: jest.fn() },
    patient: { findFirst: jest.fn() },
    prescription: { findFirst: jest.fn(), update: jest.fn(), create: jest.fn(), findMany: jest.fn() },
    encounter: { create: jest.fn() },
    prescriptionMedicine: { createMany: jest.fn() },
    pharmacyItem: { updateMany: jest.fn() },
    dispenseLog: { create: jest.fn() },
    queueItem: { findFirst: jest.fn(), update: jest.fn(), count: jest.fn(), create: jest.fn() },
    labOrder: { findUnique: jest.fn(), count: jest.fn(), create: jest.fn(), update: jest.fn() },
    labTestResult: { findUnique: jest.fn(), update: jest.fn() },
    bill: { findFirst: jest.fn(), update: jest.fn() },
    reminder: { updateMany: jest.fn(), create: jest.fn() },
    whatsAppCreditTransaction: { findFirst: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(),
  },
}));

jest.mock('@/lib/auth-server', () => ({
  getAuthenticatedUser: jest.fn(),
}));

jest.mock('next-auth', () => ({
  getServerSession: jest.fn(),
}));

jest.mock('next-auth/jwt', () => ({
  getToken: jest.fn(),
}));

jest.mock('@/lib/subscription', () => ({
  getClinicSubscription: jest.fn().mockResolvedValue({ allowed: true, status: 'ACTIVE', plan: 'PRO_ANNUAL' }),
  renewClinicSubscription: jest.fn().mockResolvedValue({ subscriptionStatus: 'ACTIVE' }),
}));

import { prisma } from '@/lib/prisma';
import { getAuthenticatedUser } from '@/lib/auth-server';
import { getServerSession } from 'next-auth';
import { getToken } from 'next-auth/jwt';
import { POST as dispensePharmacy } from '@/app/api/pharmacy/dispense/route';
import { POST as createLabOrder } from '@/app/api/lab/orders/route';
import { PUT as updateLabResult } from '@/app/api/lab/results/[id]/route';
import { POST as createQueueItem } from '@/app/api/queue/route';
import { GET as getUsers, POST as createUser } from '@/app/api/users/route';
import { POST as clonePrescription } from '@/app/api/prescriptions/clone/route';
import { GET as getPatientDetail } from '@/app/api/patients/[id]/route';
import { PATCH as updateBill } from '@/app/api/billing/[id]/route';
import { GET as getFavorites } from '@/app/api/drugs/favorites/route';
import { POST as renewSubscription } from '@/app/api/subscription/renew/route';
import { POST as rechargeWallet } from '@/app/api/wallet/recharge/route';
import { POST as addSeats } from '@/app/api/clinic/seats/route';
import { POST as walletWebhook } from '@/app/api/wallet/webhook/route';
import { middleware } from '@/middleware';
import { getEffectiveMetaToken, getEffectivePhoneNumberId } from '@/services/whatsappService';

describe('Batch 1 Security & Multi-Tenant Hardening', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('never falls back to hardcoded Meta credentials in any environment', () => {
    const prevEnv = process.env.NODE_ENV;
    delete process.env.META_WA_ACCESS_TOKEN;
    delete process.env.META_WA_PHONE_NUMBER_ID;
    (process.env as any).NODE_ENV = 'production';

    expect(getEffectiveMetaToken()).toBe('');
    expect(getEffectivePhoneNumberId()).toBe('');

    (process.env as any).NODE_ENV = prevEnv;
  });

  it('fails closed on Razorpay webhook when RAZORPAY_WEBHOOK_SECRET is unset', async () => {
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    const res = await walletWebhook({
      text: async () => JSON.stringify({ event: 'payment.captured' }),
      headers: { get: () => null },
    } as any);
    expect(res.status).toBe(503);
  });

  it('blocks non-admin associate doctors from billing, wallet, seats, and staff provisioning', async () => {
    (getAuthenticatedUser as jest.Mock).mockResolvedValue({
      id: 'assoc_doc',
      clinicId: 'clinic_A',
      role: 'doctor',
      isClinicAdmin: false,
    });

    const renewRes = await renewSubscription({ json: async () => ({ plan: 'ENTERPRISE' }) } as any);
    expect(renewRes.status).toBe(403);

    const walletRes = await rechargeWallet({ json: async () => ({ packageId: 'PACK_2000' }) } as any);
    expect(walletRes.status).toBe(403);

    const seatRes = await addSeats({ json: async () => ({ seatsToAdd: 5 }) } as any);
    expect(seatRes.status).toBe(403);

    const usersGetRes = await getUsers();
    expect(usersGetRes.status).toBe(403);

    const usersPostRes = await createUser({
      json: async () => ({ email: 'x@clinic.test', fullName: 'Escalated', role: 'superadmin' }),
    } as any);
    expect(usersPostRes.status).toBe(403);
  });

  it('prevents clinic_admin from creating a superadmin user and rejects weak passwords', async () => {
    (getAuthenticatedUser as jest.Mock).mockResolvedValue({
      id: 'admin_a',
      clinicId: 'clinic_A',
      role: 'doctor',
      isClinicAdmin: true,
    });

    const escRes = await createUser({
      json: async () => ({ email: 'evil@clinic.test', fullName: 'Evil', role: 'superadmin' }),
    } as any);
    expect(escRes.status).toBe(400);

    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
    const weakPwRes = await createUser({
      json: async () => ({ email: 'nurse@clinic.test', fullName: 'Nurse A', role: 'nurse', password: '123' }),
    } as any);
    expect(weakPwRes.status).toBe(400);
  });

  it('blocks unpaid/unverified self-service billing activation in production', async () => {
    const prevEnv = process.env.NODE_ENV;
    delete process.env.RAZORPAY_KEY_SECRET;
    delete process.env.ALLOW_BETA_SELF_SERVICE_BILLING;
    (process.env as any).NODE_ENV = 'production';

    (getAuthenticatedUser as jest.Mock).mockResolvedValue({
      id: 'admin_a',
      clinicId: 'clinic_A',
      role: 'clinic_admin',
      isClinicAdmin: true,
    });

    const renewRes = await renewSubscription({ json: async () => ({ plan: 'ENTERPRISE' }) } as any);
    expect(renewRes.status).toBe(402);

    const walletRes = await rechargeWallet({ json: async () => ({ packageId: 'PACK_5000' }) } as any);
    expect(walletRes.status).toBe(402);

    const seatRes = await addSeats({ json: async () => ({ seatsToAdd: 2 }) } as any);
    expect(seatRes.status).toBe(402);

    (process.env as any).NODE_ENV = prevEnv;
  });

  it('rejects negative or out-of-range seatsToAdd on /api/clinic/seats', async () => {
    (getAuthenticatedUser as jest.Mock).mockResolvedValue({
      id: 'admin_a',
      clinicId: 'clinic_A',
      role: 'clinic_admin',
      isClinicAdmin: true,
    });
    const badSeatRes = await addSeats({ json: async () => ({ seatsToAdd: -5 }) } as any);
    expect(badSeatRes.status).toBe(400);
  });

  it('blocks cross-clinic IDORs on pharmacy dispense, lab orders, and queue creation', async () => {
    // Pharmacy dispense rejects foreign/insufficient item
    (getAuthenticatedUser as jest.Mock).mockResolvedValue({
      id: 'pharm_a',
      clinicId: 'clinic_A',
      role: 'pharmacist',
      fullName: 'Pharmacist A',
    });
    (prisma.prescription.findFirst as jest.Mock).mockResolvedValue({
      id: 'rx_a1',
      clinicId: 'clinic_A',
      patientId: 'pat_a1',
      patient: { name: 'Pat A' },
    });
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb) =>
      cb({
        dispenseLog: { create: jest.fn().mockResolvedValue({ id: 'd_1', items: [] }) },
        pharmacyItem: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
        prescription: { update: jest.fn() },
      })
    );
    const dispenseRes = await dispensePharmacy({
      json: async () => ({
        prescriptionId: 'rx_a1',
        items: [{ pharmacyItemId: 'foreign_item_clinic_B', quantity: 1, unitPrice: 10 }],
      }),
    } as any);
    expect(dispenseRes.status).toBe(500);

    // Lab order clears foreign queueItemId without calling update
    (getAuthenticatedUser as jest.Mock).mockResolvedValue({
      id: 'doc_a',
      clinicId: 'clinic_A',
      role: 'doctor',
    });
    (prisma.patient.findFirst as jest.Mock).mockResolvedValue({ id: 'pat_a1', clinicId: 'clinic_A' });
    (prisma.user.findFirst as jest.Mock).mockResolvedValue({ id: 'doc_a' });
    (prisma.queueItem.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.labOrder.count as jest.Mock).mockResolvedValue(0);
    (prisma.labOrder.create as jest.Mock).mockResolvedValue({ id: 'ord_1', tests: [] });

    await createLabOrder({
      json: async () => ({
        patientId: 'pat_a1',
        queueItemId: 'queue_from_clinic_B',
        tests: [{ testName: 'CBC', price: 300 }],
      }),
    } as any);
    expect(prisma.queueItem.update).not.toHaveBeenCalled();

    // Queue rejects foreign patientId
    (prisma.patient.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.user.findFirst as jest.Mock).mockResolvedValue({ id: 'doc_a' });
    const queueRes = await createQueueItem({
      json: async () => ({ patientId: 'pat_from_clinic_B', doctorId: 'doc_a' }),
    } as any);
    expect(queueRes.status).toBe(404);
  });

  it('enforces RBAC on prescription clone, lab results, billing PATCH, favorites GET, and receptionist PHI masking', async () => {
    (getAuthenticatedUser as jest.Mock).mockResolvedValue({
      id: 'rec_a',
      clinicId: 'clinic_A',
      role: 'receptionist',
    });

    const cloneRes = await clonePrescription({ json: async () => ({ sourcePrescriptionId: 'rx_1' }) } as any);
    expect(cloneRes.status).toBe(403);

    const labRes = await updateLabResult(
      { json: async () => ({ results: [] }) } as any,
      { params: { id: 'test_1' } }
    );
    expect(labRes.status).toBe(403);

    // Receptionist gets demographics & bills ONLY, encounters masked
    (prisma.patient.findFirst as jest.Mock).mockResolvedValue({
      id: 'pat_1',
      clinicId: 'clinic_A',
      name: 'Pat 1',
      createdAt: new Date(),
      bills: [{ id: 'bill_1' }],
      queueItems: [],
      encounters: [{ id: 'enc_1', createdAt: new Date(), diagnosis: 'Confidential Diagnosis', prescription: null }],
    });
    const patRes = await getPatientDetail({} as any, { params: { id: 'pat_1' } });
    expect(patRes.status).toBe(200);
    const patJson = await patRes.json();
    expect(patJson.encounters).toEqual([]);
    expect(patJson.bills).toHaveLength(1);

    // Pharmacist cannot modify bills via PATCH
    (getAuthenticatedUser as jest.Mock).mockResolvedValue({
      id: 'pharm_a',
      clinicId: 'clinic_A',
      role: 'pharmacist',
    });
    const billPatchRes = await updateBill(
      { json: async () => ({ paymentStatus: 'PAID' }) } as any,
      { params: { id: 'bill_1' } }
    );
    expect(billPatchRes.status).toBe(403);

    // Unauthenticated GET /api/drugs/favorites returns 401
    (getAuthenticatedUser as jest.Mock).mockResolvedValue(null);
    const favRes = await getFavorites();
    expect(favRes.status).toBe(401);
  });

  it('rejects unverified/dummy session cookies in middleware and blocks deactivated users in getAuthenticatedUser', async () => {
    (getToken as jest.Mock).mockResolvedValue(null);
    const mwRes: any = await middleware({
      nextUrl: { pathname: '/doctor/dashboard' },
      url: 'http://localhost/doctor/dashboard',
      cookies: { get: () => ({ value: 'forged_cookie' }) },
    } as any);
    expect(mwRes.status).toBe(307);
    expect(mwRes.redirectedTo).toContain('/login');

    // Non-admin cannot pass middleware into /admin/*
    (getToken as jest.Mock).mockResolvedValue({ id: 'doc_2', role: 'doctor', status: 'ACTIVE', isClinicAdmin: false });
    const adminMwRes: any = await middleware({
      nextUrl: { pathname: '/admin/team' },
      url: 'http://localhost/admin/team',
      cookies: { get: () => ({ value: 'valid_jwt' }) },
    } as any);
    expect(adminMwRes.status).toBe(307);
    expect(adminMwRes.redirectedTo).toContain('/doctor/dashboard');

    // Real getAuthenticatedUser rejects INACTIVE user from DB immediately
    const realAuthServer = jest.requireActual('@/lib/auth-server');
    (getServerSession as jest.Mock).mockResolvedValue({
      user: { id: 'inactive_doc', email: 'doc@clinic.test', role: 'doctor', clinicId: 'clinic_A' },
    });
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'inactive_doc',
      status: 'INACTIVE',
      role: 'doctor',
      clinicId: 'clinic_A',
      clinic: { name: 'Clinic A', email: 'owner@clinic.test' },
    });
    const liveAuth = await realAuthServer.getAuthenticatedUser();
    expect(liveAuth).toBeNull();
  });
});
