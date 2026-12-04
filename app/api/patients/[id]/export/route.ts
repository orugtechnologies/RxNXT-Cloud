export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth-server';
import { prisma } from '@/lib/prisma';

function csvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = str.replace(/"/g, '""');
  return `"${safe}"`;
}

/**
 * DPDP Section 11 Data Portability Export for a Patient Record
 * GET /api/patients/[id]/export?format=json|csv
 */
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const allowedRoles = ['doctor', 'clinic_admin', 'admin', 'nurse', 'superadmin'];
  if (!allowedRoles.includes((user.role || '').toLowerCase())) {
    return NextResponse.json(
      { error: 'Forbidden: Only authorized clinical or clinic admin roles can export complete patient dossiers' },
      { status: 403 }
    );
  }

  try {
    const patient = await prisma.patient.findFirst({
      where: user.role === 'superadmin' ? { id: params.id } : { id: params.id, clinicId: user.clinicId },
      include: {
        clinic: {
          select: { id: true, name: true, phone: true, email: true },
        },
        encounters: {
          orderBy: { createdAt: 'desc' },
          include: {
            doctor: {
              select: { fullName: true, registrationNumber: true },
            },
            prescription: {
              include: {
                medicines: {
                  include: {
                    drug: {
                      select: { genericName: true, brandName: true },
                    },
                  },
                },
              },
            },
          },
        },
        labOrders: {
          orderBy: { createdAt: 'desc' },
          include: {
            tests: true,
          },
        },
        bills: {
          orderBy: { createdAt: 'desc' },
          include: {
            items: true,
          },
        },
      },
    });

    if (!patient) {
      return NextResponse.json({ error: 'Patient not found' }, { status: 404 });
    }

    const format = (request.nextUrl.searchParams.get('format') || 'json').toLowerCase();
    const safeSlug = patient.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || patient.id;

    if (format === 'csv') {
      const rows: string[][] = [
        ['Section', 'Record ID', 'Date', 'Doctor / Dept', 'Summary / Diagnosis', 'Details / Medicines / Items', 'Amount / Status'],
        [
          'PATIENT_PROFILE',
          patient.id,
          patient.createdAt.toISOString(),
          patient.clinic?.name || '',
          `${patient.name} (${patient.age ?? 'N/A'}y, ${patient.gender ?? 'N/A'})`,
          `Phone: ${patient.phone || ''} | Blood Group: ${patient.bloodGroup || 'N/A'} | Allergies: ${patient.allergies || 'None'} | Address: ${patient.address || ''}`,
          `WhatsApp Consent: ${patient.whatsappConsent ? 'OPTED_IN' : 'OPTED_OUT'}`,
        ],
      ];

      for (const enc of patient.encounters) {
        const meds = enc.prescription?.medicines?.map((m) => {
          const medName = m.customName || m.drug?.brandName || m.drug?.genericName || 'Medicine';
          return `${medName} (${[m.frequency, m.duration, m.instructions].filter(Boolean).join(' • ')})`;
        }).join('; ') || '';

        rows.push([
          'ENCOUNTER_RX',
          enc.prescription?.id || enc.id,
          enc.createdAt.toISOString(),
          `${enc.doctor?.fullName || ''}${enc.doctor?.registrationNumber ? ` (${enc.doctor.registrationNumber})` : ''}`,
          `CC: ${enc.chiefComplaint || ''} | Dx: ${enc.diagnosis || ''}`,
          meds || enc.notes || '',
          enc.followUpDate ? `Follow-up: ${enc.followUpDate}` : '',
        ]);
      }

      for (const order of patient.labOrders) {
        const testsStr = order.tests.map((t) => `${t.testName}: ${t.impression || t.status}`).join('; ');
        rows.push([
          'LAB_ORDER',
          order.id,
          order.createdAt.toISOString(),
          'Diagnostics',
          `Order ${order.orderNumber}`,
          testsStr,
          order.releasedToDoctor ? `Released (${order.status})` : order.status,
        ]);
      }

      for (const bill of patient.bills) {
        const itemsStr = bill.items.map((i) => `${i.description} x${i.quantity} (INR ${i.totalPrice})`).join('; ');
        rows.push([
          'BILL',
          bill.id,
          bill.createdAt.toISOString(),
          'Billing',
          `Bill ${bill.billNumber}`,
          itemsStr,
          `INR ${bill.totalAmount} (${bill.paymentStatus})`,
        ]);
      }

      const csvContent = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
      return new NextResponse(csvContent, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="RxNXT_${safeSlug}_DPDP_Export.csv"`,
        },
      });
    }

    const exportPayload = {
      exportedAt: new Date().toISOString(),
      standard: 'DPDP_ACT_2023_PATIENT_DATA_EXPORT',
      clinic: patient.clinic,
      patient: {
        id: patient.id,
        name: patient.name,
        phone: patient.phone,
        age: patient.age,
        gender: patient.gender,
        address: patient.address,
        allergies: patient.allergies,
        bloodGroup: patient.bloodGroup,
        whatsappConsent: patient.whatsappConsent,
        createdAt: patient.createdAt.toISOString(),
        updatedAt: patient.updatedAt.toISOString(),
      },
      encounters: patient.encounters.map((enc) => ({
        id: enc.id,
        createdAt: enc.createdAt.toISOString(),
        doctorName: enc.doctor?.fullName || null,
        doctorRegistrationNumber: enc.doctor?.registrationNumber || null,
        chiefComplaint: enc.chiefComplaint,
        diagnosis: enc.diagnosis,
        notes: enc.notes,
        followUpDate: enc.followUpDate,
        prescriptionId: enc.prescription?.id || null,
        medicines: enc.prescription?.medicines.map((m) => ({
          name: m.customName || m.drug?.brandName || m.drug?.genericName || 'Unknown',
          dosageForm: m.dosageForm,
          strength: m.strength,
          frequency: m.frequency,
          duration: m.duration,
          instructions: m.instructions,
        })) || [],
      })),
      labOrders: patient.labOrders,
      bills: patient.bills,
    };

    return new NextResponse(JSON.stringify(exportPayload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="RxNXT_${safeSlug}_DPDP_Export.json"`,
      },
    });
  } catch (err: any) {
    console.error('[Patient Export API Error]:', err);
    return NextResponse.json({ error: 'Failed to export patient data' }, { status: 500 });
  }
}
