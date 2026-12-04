// lib/auth.ts
// NextAuth configuration for RxNXT — credentials-based authentication.

import { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import { prisma } from './prisma';

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const cleanEmail = credentials.email.toLowerCase().trim();

        // Look up user in database
        const user = await prisma.user.findUnique({
          where: { email: cleanEmail },
          include: { clinic: true },
        });

        if (!user || !user.password) return null;

        // Block suspended or inactive accounts
        if (user.status && user.status !== 'ACTIVE') {
          return null;
        }

        // Verify password with bcrypt
        const isValid = await bcrypt.compare(credentials.password, user.password);
        if (!isValid) return null;

        const isClinicOwner = Boolean(
          user.clinic?.email && 
          user.clinic.email.toLowerCase().trim() === cleanEmail
        );
        const isClinicAdmin = 
          user.role === 'clinic_admin' || 
          user.role === 'admin' || 
          user.role === 'superadmin' || 
          isClinicOwner;

        return {
          id: user.id,
          email: user.email,
          name: user.fullName,
          role: user.role,
          status: user.status,
          clinicId: user.clinicId,
          clinicName: user.clinic?.name || 'RxNXT Platform',
          isClinicAdmin,
          isClinicOwner,
        };
      },
    }),
  ],

  session: {
    strategy: 'jwt',
    maxAge: 24 * 60 * 60, // 24 hours (daily clinical shift)
  },

  callbacks: {
    async jwt({ token, user }) {
      // On login, copy user fields into the JWT token
      if (user) {
        token.id = user.id;
        token.role = (user as any).role;
        token.status = (user as any).status;
        token.clinicId = (user as any).clinicId;
        token.clinicName = (user as any).clinicName;
        token.isClinicAdmin = (user as any).isClinicAdmin;
        token.isClinicOwner = (user as any).isClinicOwner;
      }

      // If token is missing isClinicAdmin (e.g. existing active session), dynamically resolve it
      if (token.isClinicAdmin === undefined && token.email && token.clinicId) {
        try {
          const clinic = await prisma.clinic.findUnique({
            where: { id: token.clinicId as string },
            select: { email: true }
          });
          const cleanEmail = (token.email as string).toLowerCase().trim();
          const isOwner = Boolean(clinic?.email && clinic.email.toLowerCase().trim() === cleanEmail);
          token.isClinicOwner = isOwner;
          token.isClinicAdmin = token.role === 'clinic_admin' || token.role === 'admin' || token.role === 'superadmin' || isOwner;
        } catch (e) {
          token.isClinicAdmin = token.role === 'clinic_admin' || token.role === 'admin' || token.role === 'superadmin';
        }
      }

      return token;
    },
    async session({ session, token }) {
      // Make user data available in useSession() on the client
      if (session.user) {
        (session.user as any).id = token.id as string;
        (session.user as any).role = token.role as string;
        (session.user as any).status = token.status as string;
        (session.user as any).clinicId = token.clinicId as string;
        (session.user as any).clinicName = token.clinicName as string;
        (session.user as any).isClinicAdmin = (token.isClinicAdmin as boolean) ?? false;
        (session.user as any).isClinicOwner = (token.isClinicOwner as boolean) ?? false;
      }
      return session;
    },
  },

  pages: {
    signIn: '/login',
    error: '/login',
  },

  secret: process.env.NEXTAUTH_SECRET || (process.env.NODE_ENV === 'production' ? undefined : 'rxnxt-local-dev-secret-key-2024'),
};
