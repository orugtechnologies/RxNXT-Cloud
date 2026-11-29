'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useSearchParams } from 'next/navigation';
import { LayoutDashboard, FilePlus, Users, BookOpen, LogOut, ChevronLeft, ChevronRight, Settings, Activity, ShieldCheck, Building2, CreditCard, Package, ClipboardList, ReceiptText, FlaskConical, Stethoscope, UserCog, Pill, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { SidebarState } from '@/hooks/useWorkspaceLayout';

import { Suspense } from 'react';

interface AppSidebarProps {
  userRole: string;
  userName: string;
  isClinicAdmin?: boolean;
  collapsed: boolean;
  onToggle: () => void;
  sidebarState?: SidebarState;
  onSetSidebarState?: (state: SidebarState) => void;
}

function SidebarNavigation({ 
  collapsed, 
  userRole,
  isClinicAdmin 
}: { 
  collapsed: boolean, 
  userRole?: string,
  isClinicAdmin?: boolean 
}) {
  const pathname = usePathname() || '';
  const searchParams = useSearchParams();
  const tab = searchParams ? searchParams.get('tab') : null;

  const role = (userRole || 'doctor').toLowerCase();
  let navGroups: { label: string, items: any[] }[] = [];

  if (role === 'receptionist') {
    navGroups = [
      {
        label: 'Overview',
        items: [
          { name: 'Dashboard', href: '/receptionist/dashboard', icon: LayoutDashboard },
          { name: 'Billing & Invoices', href: '/receptionist/dashboard?tab=billing', icon: ReceiptText },
        ]
      }
    ];
  } else if (role === 'pharmacist') {
    navGroups = [
      {
        label: 'Pharmacy Counter',
        items: [
          { name: 'Dispense Counter', href: '/pharmacist/dashboard', icon: ClipboardList },
          { name: 'Stock & Inventory', href: '/pharmacist/inventory', icon: Package },
        ]
      }
    ];
  } else if (role === 'nurse') {
    navGroups = [
      {
        label: 'Overview',
        items: [
          { name: 'Dashboard', href: '/nurse/dashboard', icon: LayoutDashboard },
        ]
      }
    ];
  } else if (role === 'lab_technician' || role === 'lab' || role === 'labtechnician') {
    navGroups = [
      {
        label: 'Diagnostic Laboratory',
        items: [
          { name: 'Lab Worklist', href: '/lab/dashboard', icon: FlaskConical },
        ]
      }
    ];
  } else if (role === 'clinic_admin' || role === 'admin') {
    navGroups = [
      {
        label: 'Clinic Operations',
        items: [
          { name: 'Manage Doctors', href: '/admin/team', icon: Stethoscope },
          { name: 'Support Staff', href: '/admin/staff', icon: UserCog },
          { name: 'Patient Directory', href: '/doctor/patients', icon: Users },
          { name: 'Lab Diagnostics', href: '/lab/dashboard', icon: FlaskConical },
          { name: 'Pharmacy Stock', href: '/pharmacist/inventory', icon: Package },
        ]
      },
      {
        label: 'Administration',
        items: [
          { name: 'Billing & Invoices', href: '/admin/billing', icon: ReceiptText },
          { name: 'Subscription & Plans', href: '/admin/subscription', icon: CreditCard },
          { name: 'Clinic Settings', href: '/admin/settings', icon: Settings },
          { name: 'Clinic Drugs', href: '/admin/drugs', icon: Pill },
        ]
      }
    ];
  } else {
    // Doctors: Clinical Workflow
    const clinicalGroup = {
      label: 'Clinical',
      items: [
        { name: 'Dashboard', href: '/doctor/dashboard', icon: LayoutDashboard },
        { name: 'New Prescription', href: '/doctor/prescription', icon: FilePlus },
        { name: 'Lab Reports', href: '/lab/dashboard', icon: FlaskConical },
        { name: 'Patients', href: '/doctor/patients', icon: Users },
        { name: 'Templates', href: '/doctor/prescription?tab=templates', icon: BookOpen },
      ]
    };

    if (isClinicAdmin) {
      // Clinic Owner / Doctor with Administration Privileges
      navGroups = [
        clinicalGroup,
        {
          label: 'Insights & Tools',
          items: [
            { name: 'Analytics', href: '/doctor/analytics', icon: Activity },
          ]
        },
        {
          label: 'Administration',
          items: [
            { name: 'Manage Doctors', href: '/admin/team', icon: Stethoscope },
            { name: 'Support Staff', href: '/admin/staff', icon: UserCog },
            { name: 'Billing & Invoices', href: '/admin/billing', icon: ReceiptText },
            { name: 'Subscription & Plans', href: '/admin/subscription', icon: CreditCard },
            { name: 'Clinic Settings', href: '/admin/settings', icon: Settings },
            { name: 'Clinic Drugs', href: '/admin/drugs', icon: Pill },
          ]
        }
      ];
    } else {
      // Associate / Additional Doctor: Clinical workflow ONLY (No clinic administration)
      navGroups = [
        clinicalGroup
      ];
    }
  }

  return (
    <div className="space-y-6">
      {navGroups.map((group, groupIdx) => (
        <div key={groupIdx}>
          {!collapsed && (
            <h3 className="px-6 mb-2 text-xs font-semibold text-slate-400 uppercase tracking-wider">
              {group.label}
            </h3>
          )}
          {collapsed && groupIdx > 0 && <div className="h-4" />}
          
          <div className="space-y-1">
            {group.items.map((item) => {
              const hrefPath = item.href.split('?')[0];
              const hrefQuery = item.href.includes('?') ? item.href.split('?')[1] : '';
              
              let isActive = false;
              
              if (pathname === hrefPath) {
                if (hrefQuery === 'tab=templates') {
                  isActive = tab === 'templates';
                } else if (hrefPath === '/doctor/prescription') {
                  isActive = tab !== 'templates';
                } else {
                  isActive = true;
                }
              } else if (pathname.startsWith(hrefPath) && hrefPath !== '/doctor/dashboard') {
                isActive = true;
              }

              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-3 py-2.5 transition-all duration-200 group relative",
                    isActive && !collapsed 
                      ? "bg-blue-600 text-white shadow-sm pl-4 pr-3 rounded-l-xl rounded-r-none ml-3 mr-0 font-semibold z-10" 
                      : isActive && collapsed 
                      ? "bg-blue-600 text-white rounded-l-xl rounded-r-none ml-2 mr-0 justify-center shadow-sm z-10"
                      : collapsed
                      ? "text-slate-600 hover:bg-slate-100 hover:text-slate-900 mx-3 px-3 rounded-lg justify-center transition-colors font-medium"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 mx-3 px-3 rounded-lg transition-colors font-medium"
                  )}
                >
                  <item.icon className={cn("h-5 w-5 shrink-0", isActive ? "text-white" : "text-slate-400 group-hover:text-clinic-blue")} />
                  
                  {!collapsed && (
                    <span className="font-medium whitespace-nowrap">{item.name}</span>
                  )}

                  {/* Canal Opening to River with Blue Connecting Bar */}
                  {isActive && (
                    <>
                      {/* Top Inverted Canal Flare (widens mouth of canal into the river line) */}
                      <svg 
                        className="absolute -top-3 right-0 w-3 h-3 text-blue-600 pointer-events-none fill-current z-10" 
                        viewBox="0 0 12 12"
                      >
                        <path d="M12 12 H0 A12 12 0 0 0 12 0 Z" />
                      </svg>

                      {/* Bottom Inverted Canal Flare (widens mouth of canal into the river line) */}
                      <svg 
                        className="absolute -bottom-3 right-0 w-3 h-3 text-blue-600 pointer-events-none fill-current z-10" 
                        viewBox="0 0 12 12"
                      >
                        <path d="M12 0 H0 A12 12 0 0 1 12 12 Z" />
                      </svg>

                      {/* Vertical Blue Connecting Bar directly on dividing line bridging canal to river */}
                      <span className="absolute right-0 -top-3 -bottom-3 w-1.5 bg-gradient-to-b from-blue-400 via-sky-300 to-blue-400 rounded-l-xs shadow-[0_0_8px_rgba(59,130,246,0.5)] z-20 pointer-events-none" />
                    </>
                  )}
                  
                  {collapsed && (
                    <div className="absolute left-full ml-4 px-2 py-1 bg-slate-800 text-white text-xs rounded opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity whitespace-nowrap z-50">
                      {item.name}
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function AppSidebar({ 
  userRole, 
  userName, 
  isClinicAdmin,
  collapsed, 
  onToggle,
  sidebarState,
  onSetSidebarState
}: AppSidebarProps) {
  const { signOut } = useAuth();
  const safeRole = (userRole || 'doctor').toLowerCase();
  const safeUserName = userName || 'User';
  const isDoctorAdmin = Boolean(isClinicAdmin);

  const isHidden = sidebarState === 'hidden';
  const isCompact = sidebarState === 'compact' || (!sidebarState && collapsed);
  const isExpanded = !isHidden && !isCompact;

  return (
    <div className={cn(
      "flex flex-col h-full bg-white text-slate-900 transition-all duration-300 ease-in-out border-r border-slate-200 shadow-2xs relative",
      isHidden ? "w-0 overflow-hidden opacity-0 -translate-x-full border-r-0 pointer-events-none" : isCompact ? "w-[72px]" : "w-[256px]"
    )}>
      {/* Logo Area */}
      <div className="h-16 flex items-center justify-between px-4 mt-2 mb-2">
        {isCompact ? (
          <div className="flex items-center justify-center w-full">
            <Image src="/Logo.png" alt="RxNXT" width={36} height={36} className="object-contain" priority />
          </div>
        ) : (
          <>
            <div className="flex items-center justify-center flex-1">
              <Image src="/Logo.png" alt="RxNXT Logo" width={100} height={40} className="object-contain" priority />
            </div>
            {onSetSidebarState && (
              <button
                onClick={() => onSetSidebarState('hidden')}
                title="Collapse sidebar completely (0px)"
                className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer hidden md:block"
              >
                <PanelLeftClose size={16} />
              </button>
            )}
          </>
        )}
      </div>

      {/* Collapse & Total Hide Controls capsule docked on right border */}
      <div className="absolute -right-3.5 top-16 flex flex-col items-center bg-white border border-slate-200/90 rounded-full p-0.5 shadow-md hidden md:flex z-20">
        {isExpanded && (
          <>
            <button 
              onClick={() => onSetSidebarState ? onSetSidebarState('compact') : onToggle()}
              aria-label="Compact to icon rail"
              title="Compact to Icon Rail (72px)"
              className="p-1 rounded-full text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <div className="w-3 h-px bg-slate-100 my-0.5" />
            <button 
              onClick={() => onSetSidebarState ? onSetSidebarState('hidden') : onToggle()}
              aria-label="Total collapse sidebar"
              title="Total Collapse to 0px (Hide Sidebar)"
              className="p-1 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          </>
        )}
        {isCompact && (
          <>
            <button 
              onClick={() => onSetSidebarState ? onSetSidebarState('expanded') : onToggle()}
              aria-label="Expand sidebar"
              title="Expand to Full Width (256px)"
              className="p-1 rounded-full text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <div className="w-3 h-px bg-slate-100 my-0.5" />
            <button 
              onClick={() => onSetSidebarState ? onSetSidebarState('hidden') : onToggle()}
              aria-label="Total collapse sidebar"
              title="Total Collapse to 0px (Hide Sidebar)"
              className="p-1 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden py-6 space-y-2">
        <Suspense fallback={<div className="p-4 text-center text-slate-500 text-sm">Loading...</div>}>
          <SidebarNavigation collapsed={isCompact} userRole={safeRole} isClinicAdmin={isDoctorAdmin} />
        </Suspense>
      </nav>

      {/* User Area */}
      <div className="p-4 border-t border-slate-200 bg-white/50 mt-auto">
        <div className={cn("flex items-center gap-3 mb-4", isCompact && "justify-center")}>
          <div className="h-10 w-10 rounded-full bg-gradient-to-tr from-clinic-blue to-clinic-emerald flex items-center justify-center text-white text-sm font-bold shadow-inner shrink-0">
            {safeUserName?.charAt(0).toUpperCase() || 'U'}
          </div>
          {!isCompact && (
            <div className="min-w-0 flex-1 overflow-hidden">
              <p className="text-sm font-medium text-slate-900 truncate">{safeUserName}</p>
              <p className="text-xs text-slate-500 capitalize truncate">
                {safeRole === 'doctor' 
                  ? (isDoctorAdmin ? 'Clinic Owner & Doctor' : 'Doctor') 
                  : safeRole.replace(/_/g, ' ')}
              </p>
            </div>
          )}
        </div>
        
        <button
          onClick={signOut}
          title="Sign Out"
          className={cn(
            "flex items-center gap-3 w-full px-3 py-2 text-sm font-medium text-slate-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors group mt-2 cursor-pointer",
            isCompact && "justify-center px-0"
          )}
        >
          <LogOut className="h-5 w-5 shrink-0" />
          {!isCompact && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );
}
