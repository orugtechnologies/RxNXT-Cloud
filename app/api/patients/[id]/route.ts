import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth-server';
import { prisma } from '@/lib/prisma';

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const patient = await prisma.patient.findFirst({
      where: { id: params.id, clinicId: user.clinicId },
      include: {
        bills: {
          orderBy: { createdAt: 'desc' },
          include: {
            items: true
          }
        },
        queueItems: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            bp: true,
            pulse: true,
            temperature: true,
            weight: true,
            height: true,
            spo2: true,
            createdAt: true,
          }
        },
        encounters: {
          orderBy: { createdAt: 'desc' },
          include: {
            prescription: {
              include: {
                medicines: {
                  include: {
                    drug: true
                  }
                }
              }
            }
          }
        }
      }
    });

    if (!patient) return NextResponse.json({ error: 'Patient not found' }, { status: 404 });

    const latestVitals = patient.queueItems[0] || null;

    // Format to match what the frontend hook expects
    const formattedPatient = {
      id: patient.id,
      name: patient.name,
      phone: patient.phone ?? '',
      age: patient.age ?? 0,
      gender: patient.gender ?? '',
      address: patient.address ?? null,
      allergies: patient.allergies ?? null,
      bloodGroup: patient.bloodGroup ?? null,
      whatsappConsent: patient.whatsappConsent ?? true,
      vitals: latestVitals ? {
        bp: latestVitals.bp,
        pulse: latestVitals.pulse,
        temperature: latestVitals.temperature,
        weight: latestVitals.weight,
        height: latestVitals.height,
        spo2: latestVitals.spo2,
      } : null,
      clinic_id: patient.clinicId,
      created_at: patient.createdAt.toISOString(),
    };

    const isClinicalRole = ['doctor', 'clinic_admin', 'admin', 'nurse', 'lab_technician', 'lab', 'labtechnician', 'pharmacist', 'superadmin'].includes(
      (user.role || '').toLowerCase()
    );

    const formattedEncounters = isClinicalRole ? patient.encounters.map(enc => ({
      id: enc.id,
      created_at: enc.createdAt.toISOString(),
      chief_complaint: enc.chiefComplaint,
      diagnosis: enc.diagnosis,
      notes: enc.notes,
      follow_up_date: enc.followUpDate,
      prescription_id: enc.prescription?.id ?? null,
      medicines: enc.prescription ? enc.prescription.medicines.map(med => ({
        id: med.id,
        drug_id: med.drugId,
        medicine_name: med.customName ?? med.drug?.brandName ?? med.drug?.genericName ?? 'Unknown',
        dosage_form: med.dosageForm,
        strength: med.strength,
        route: med.route,
        frequency: med.frequency,
        duration: med.duration,
        instructions: med.instructions
      })) : []
    })) : [];

    return NextResponse.json({ 
      patient: formattedPatient,
      encounters: formattedEncounters,
      bills: patient.bills || []
    });
  } catch (err: any) {
    console.error('[Patient Detail API Error]:', err);
    return NextResponse.json({ error: 'Internal server error retrieving patient data.' }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const allowedRoles = ['doctor', 'clinic_admin', 'admin', 'receptionist', 'nurse', 'superadmin'];
  if (!allowedRoles.includes((user.role || '').toLowerCase())) {
    return NextResponse.json({ error: 'Forbidden: Insufficient permissions to update patient records' }, { status: 403 });
  }

  try {
    const existing = await prisma.patient.findFirst({
      where: user.role === 'superadmin' ? { id: params.id } : { id: params.id, clinicId: user.clinicId },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Patient not found' }, { status: 404 });
    }

    const body = await request.json();
    const updateData: Record<string, any> = {};

    if (body.name !== undefined) {
      const trimmed = String(body.name || '').trim();
      if (!trimmed) {
        return NextResponse.json({ error: 'Patient name cannot be empty' }, { status: 400 });
      }
      updateData.name = trimmed;
    }

    if (body.phone !== undefined) {
      const rawPhone = String(body.phone || '').trim();
      if (!rawPhone) {
        return NextResponse.json({ error: 'Mobile number cannot be empty' }, { status: 400 });
      }
      let cleanPhone = rawPhone.replace(/(?!^\+)[^\d]/g, '').replace(/^0+/, '');
      if (!cleanPhone.startsWith('+') && cleanPhone.length === 10) {
        cleanPhone = `+91${cleanPhone}`;
      }
      updateData.phone = cleanPhone;
    }

    if (body.age !== undefined && body.age !== null && body.age !== '') {
      const parsedAge = Number(body.age);
      if (!Number.isFinite(parsedAge) || parsedAge < 0 || parsedAge > 130) {
        return NextResponse.json({ error: 'Age must be between 0 and 130' }, { status: 400 });
      }
      updateData.age = Math.round(parsedAge);
    }

    if (body.gender !== undefined) {
      updateData.gender = body.gender ? String(body.gender).trim() : null;
    }
    if (body.address !== undefined) {
      updateData.address = body.address ? String(body.address).trim() : null;
    }
    if (body.allergies !== undefined) {
      updateData.allergies = body.allergies ? String(body.allergies).trim() : null;
    }
    if (body.bloodGroup !== undefined) {
      updateData.bloodGroup = body.bloodGroup ? String(body.bloodGroup).trim() : null;
    }
    if (typeof body.whatsappConsent === 'boolean') {
      updateData.whatsappConsent = body.whatsappConsent;
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'No valid update fields supplied' }, { status: 400 });
    }

    const updated = await prisma.patient.update({
      where: { id: existing.id },
      data: updateData,
    });

    // DPDP Section 6(4): Withdrawal of consent stops future scheduled reminders immediately
    if (updateData.whatsappConsent === false) {
      await prisma.reminder.updateMany({
        where: {
          patientId: existing.id,
          status: 'PENDING',
        },
        data: { status: 'SUPERSEDED' },
      });
    }

    return NextResponse.json({
      success: true,
      patient: {
        id: updated.id,
        name: updated.name,
        phone: updated.phone ?? '',
        age: updated.age ?? 0,
        gender: updated.gender ?? '',
        address: updated.address ?? null,
        allergies: updated.allergies ?? null,
        bloodGroup: updated.bloodGroup ?? null,
        whatsappConsent: updated.whatsappConsent ?? true,
        clinic_id: updated.clinicId,
        created_at: updated.createdAt.toISOString(),
      },
    });
  } catch (err: any) {
    console.error('[Patient PATCH API Error]:', err);
    return NextResponse.json({ error: 'Failed to update patient record' }, { status: 500 });
  }
}
