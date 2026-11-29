export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth-server';
import { prisma } from '@/lib/prisma';

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user || (!user.isClinicAdmin && user.role !== 'superadmin')) {
    return NextResponse.json({ error: 'Forbidden: Only the clinic owner or administrator can view support staff.' }, { status: 403 });
  }

  try {
    const staff = await prisma.user.findMany({
      where: { 
        clinicId: user.clinicId,
        role: { in: ['receptionist', 'nurse', 'pharmacist', 'lab_technician', 'lab'] }
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' }
    });

    return NextResponse.json({ staff });
  } catch (error: any) {
    console.error('Error fetching staff:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
