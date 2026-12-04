import { NextResponse, NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';

function getAuthSecret(): string | undefined {
  return process.env.NEXTAUTH_SECRET || (process.env.NODE_ENV === 'production' ? undefined : 'rxnxt-local-dev-secret-key-2024');
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const isSuperadminRoute = pathname.startsWith('/superadmin/dashboard');
  const isProtectedDashboard =
    pathname.startsWith('/doctor') ||
    pathname.startsWith('/receptionist') ||
    pathname.startsWith('/pharmacist') ||
    pathname.startsWith('/nurse') ||
    pathname.startsWith('/lab') ||
    pathname.startsWith('/admin');

  if (isSuperadminRoute || isProtectedDashboard) {
    const token = await getToken({ req, secret: getAuthSecret() });

    if (!token || (token.status && token.status !== 'ACTIVE')) {
      const target = isSuperadminRoute ? '/superadmin/login' : '/login';
      return NextResponse.redirect(new URL(target, req.url));
    }

    const role = ((token.role as string) || '').toLowerCase().replace('_', '');

    if (isSuperadminRoute && role !== 'superadmin') {
      return NextResponse.redirect(new URL('/superadmin/login', req.url));
    }

    if (pathname.startsWith('/admin') && !token.isClinicAdmin && role !== 'superadmin') {
      return NextResponse.redirect(new URL('/doctor/dashboard', req.url));
    }
  }

  return NextResponse.next();
}
