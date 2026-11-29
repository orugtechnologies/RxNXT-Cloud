'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import AppSidebar from '@/components/layout/AppSidebar';
import AppHeader from '@/components/layout/AppHeader';
import SubscriptionBanner from '@/components/subscription/SubscriptionBanner';
import { useWorkspaceLayout } from '@/hooks/useWorkspaceLayout';
import { Loader2, PanelLeftOpen, PanelLeft, ChevronsDown, Minimize2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, profile, isLoading } = useAuth();
  const {
    sidebarState,
    setSidebarState,
    headerCollapsed,
    setHeaderCollapsed,
    isFullWorkspace,
    toggleSidebar,
    toggleHeader,
    toggleFullWorkspace,
    mobileMenuOpen,
    setMobileMenuOpen,
    toggleMobileMenu,
  } = useWorkspaceLayout();

  const router = useRouter();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="h-8 w-8 animate-spin text-clinic-emerald" />
      </div>
    );
  }

  if (!user) {
    // The middleware should catch this, but just in case
    if (typeof window !== 'undefined') {
      router.push('/login');
    }
    return null;
  }

  // PENDING guard: block PENDING doctors from accessing dashboard
  if (user.status === 'PENDING' && typeof window !== 'undefined') {
    const isPendingPage = window.location.pathname === '/pending';
    if (!isPendingPage) {
      router.push('/pending');
      return null;
    }
  }

  // Role-based routing: ensure non-doctors go to their respective dashboards
  if (typeof window !== 'undefined' && user.status !== 'PENDING') {
    const path = window.location.pathname;
    if (user.role === 'super_admin' || user.role === 'superadmin') {
      router.push('/superadmin/dashboard');
      return null;
    }
    if (user.role === 'receptionist' && !path.startsWith('/receptionist')) {
      router.push('/receptionist/dashboard');
      return null;
    }
    if (user.role === 'pharmacist' && !path.startsWith('/pharmacist')) {
      router.push('/pharmacist/dashboard');
      return null;
    }
    if (user.role === 'nurse' && !path.startsWith('/nurse')) {
      router.push('/nurse/dashboard');
      return null;
    }
    if ((user.role === 'lab_technician' || user.role === 'lab' || user.role === 'labtechnician') && !path.startsWith('/lab')) {
      router.push('/lab/dashboard');
      return null;
    }
    // Block non-admin associate doctors from accessing clinic administration pages
    if (user.role === 'doctor' && !user.isClinicAdmin && path.startsWith('/admin')) {
      router.push('/doctor/dashboard');
      return null;
    }
  }

  const isHidden = sidebarState === 'hidden';
  const isCompact = sidebarState === 'compact';

  return (
    <div className="min-h-screen bg-slate-50 flex relative">
      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div 
          className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-sm md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Floating Left Edge Button when Sidebar is Completely Hidden */}
      {isHidden && (
        <button
          onClick={() => setSidebarState('expanded')}
          className="fixed left-0 top-20 z-40 bg-white hover:bg-blue-50 border border-slate-200 border-l-0 rounded-r-xl py-3 px-2 shadow-md text-slate-600 hover:text-blue-600 transition-all flex flex-col items-center gap-1.5 group cursor-pointer animate-in fade-in slide-in-from-left-2"
          title="Open Navigation Menu (Expand Sidebar)"
        >
          <PanelLeftOpen className="h-4 w-4 text-blue-600 group-hover:scale-110 transition-transform" />
          <span className="text-[10px] font-bold uppercase tracking-wider [writing-mode:vertical-lr] text-slate-500 group-hover:text-blue-600">Menu</span>
        </button>
      )}

      {/* Floating Top Controls Pill when Header is Collapsed */}
      {headerCollapsed && (
        <div className="fixed top-2 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-slate-900/90 hover:bg-slate-900 backdrop-blur-md text-white text-xs font-medium py-1.5 px-3.5 rounded-full shadow-xl transition-all border border-slate-700/60 animate-in fade-in slide-in-from-top-2">
          <button
            onClick={() => setSidebarState(isHidden ? 'expanded' : 'hidden')}
            className="flex items-center gap-1 hover:text-blue-400 cursor-pointer"
            title="Toggle Sidebar"
          >
            <PanelLeft className="h-3.5 w-3.5 text-blue-400" />
            <span>{isHidden ? 'Show Sidebar' : 'Hide Sidebar'}</span>
          </button>
          <span className="text-slate-600">•</span>
          <button
            onClick={toggleHeader}
            className="flex items-center gap-1 hover:text-emerald-400 cursor-pointer"
            title="Restore Top Header"
          >
            <ChevronsDown className="h-3.5 w-3.5 text-emerald-400" />
            <span>Show Header</span>
          </button>
          <span className="text-slate-600">•</span>
          <button
            onClick={toggleFullWorkspace}
            className="flex items-center gap-1 hover:text-rose-400 cursor-pointer"
            title="Exit Fullscreen / Focus Mode"
          >
            <Minimize2 className="h-3.5 w-3.5 text-rose-400" />
            <span>Restore All</span>
          </button>
        </div>
      )}

      {/* Sidebar */}
      <div className={cn(
        "fixed inset-y-0 left-0 z-50 transform transition-all duration-300 ease-in-out",
        mobileMenuOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0",
        isHidden && "md:-translate-x-full pointer-events-none"
      )}>
        <AppSidebar 
          userRole={user.role} 
          userName={profile?.full_name || user.email} 
          isClinicAdmin={user.isClinicAdmin}
          collapsed={isCompact} 
          sidebarState={sidebarState}
          onSetSidebarState={setSidebarState}
          onToggle={toggleSidebar} 
        />
      </div>

      {/* Main Content Area */}
      <div className={cn(
        "flex-1 flex flex-col min-w-0 transition-all duration-300 ease-in-out",
        sidebarState === 'expanded' ? "md:ml-[256px]" : sidebarState === 'compact' ? "md:ml-[72px]" : "md:ml-0"
      )}>
        <AppHeader 
          userName={profile?.full_name || user.email} 
          userRole={user.role} 
          collapsed={isCompact}
          sidebarState={sidebarState}
          headerCollapsed={headerCollapsed}
          isFullWorkspace={isFullWorkspace}
          onToggleSidebar={toggleSidebar}
          onToggleHeader={toggleHeader}
          onToggleFullWorkspace={toggleFullWorkspace}
          onMenuToggle={toggleMobileMenu} 
        />
        
        <main className={cn(
          "flex-1 overflow-x-clip animate-fade-in transition-all duration-300",
          headerCollapsed ? "mt-2 p-2 sm:p-4 lg:p-6" : "mt-16 p-4 sm:p-6 lg:p-8"
        )}>
          <SubscriptionBanner />
          {children}
        </main>
      </div>
    </div>
  );
}
