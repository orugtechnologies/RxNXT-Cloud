'use client';

import { usePathname } from 'next/navigation';
import { Menu, Bell, LogOut, Maximize2, Minimize2, ChevronsUp, PanelLeft, PanelLeftOpen } from 'lucide-react';
import { capitalize, cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { SidebarState } from '@/hooks/useWorkspaceLayout';

interface AppHeaderProps {
  userName: string;
  userRole: string;
  collapsed?: boolean;
  sidebarState?: SidebarState;
  headerCollapsed?: boolean;
  onMenuToggle: () => void;
  onToggleSidebar?: () => void;
  onToggleHeader?: () => void;
  onToggleFullWorkspace?: () => void;
  isFullWorkspace?: boolean;
}

export default function AppHeader({ 
  userName, 
  userRole, 
  collapsed = false, 
  sidebarState,
  headerCollapsed = false,
  onMenuToggle,
  onToggleSidebar,
  onToggleHeader,
  onToggleFullWorkspace,
  isFullWorkspace = false
}: AppHeaderProps) {
  const pathname = usePathname() || '';
  const { signOut } = useAuth();
  
  // Determine page title based on route
  let pageTitle = 'Dashboard';
  if (pathname.includes('/prescription')) pageTitle = 'New Prescription';
  else if (pathname.includes('/patients/')) pageTitle = 'Patient History';
  else if (pathname.includes('/settings')) pageTitle = 'Clinic Settings';
  else if (pathname.includes('/lab')) pageTitle = 'Diagnostic Laboratory';
  else if (pathname.includes('/pharmacist')) pageTitle = 'Pharmacy Counter';
  else if (pathname.includes('/receptionist')) pageTitle = 'Front Desk Reception';
  else if (pathname.includes('/nurse')) pageTitle = 'Nurse Dashboard';
  else if (pathname.includes('/admin/billing')) pageTitle = 'Billing & Invoices';
  else if (pathname.includes('/admin/team')) pageTitle = 'Manage Doctors';
  else if (pathname.includes('/admin/staff')) pageTitle = 'Support Staff';

  const safeRole = (userRole || 'doctor').replace(/_/g, ' ');
  const safeName = userName || 'User';

  const isHidden = sidebarState === 'hidden';
  const isCompact = sidebarState === 'compact' || (!sidebarState && collapsed);

  return (
    <header className={cn(
      "h-16 fixed top-0 right-0 z-30 flex items-center justify-between px-4 sm:px-6 bg-white/90 backdrop-blur-md border-b border-slate-200 shadow-sm transition-all duration-300",
      headerCollapsed ? "-translate-y-full opacity-0 pointer-events-none" : "translate-y-0 opacity-100",
      isHidden ? "left-0 md:left-0" : isCompact ? "left-0 md:left-[72px]" : "left-0 md:left-[256px]"
    )}>
      <div className="flex items-center gap-3">
        <button 
          onClick={onMenuToggle}
          aria-label="Toggle navigation menu"
          className="p-2 -ml-2 rounded-lg text-slate-500 hover:bg-slate-100 md:hidden cursor-pointer"
        >
          <Menu className="h-5 w-5" />
        </button>

        {onToggleSidebar && (
          <button
            onClick={onToggleSidebar}
            aria-label={isHidden ? "Expand sidebar" : "Collapse sidebar"}
            title={isHidden ? "Expand Navigation Sidebar (Ctrl+B)" : "Collapse Sidebar Completely (Ctrl+B)"}
            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-100 hidden md:flex items-center justify-center transition-colors cursor-pointer"
          >
            {isHidden ? <PanelLeftOpen className="h-5 w-5 text-blue-600" /> : <PanelLeft className="h-5 w-5" />}
          </button>
        )}
        
        <h1 className="text-xl font-bold text-slate-800">{pageTitle}</h1>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        {/* Full Workspace Mode Toggle Button */}
        {onToggleFullWorkspace && (
          <button
            onClick={onToggleFullWorkspace}
            title={isFullWorkspace ? "Exit Full Workspace" : "Maximize Clinical Workspace (Collapse sidebar & header for maximum space)"}
            className={cn(
              "px-2.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer text-xs font-semibold border",
              isFullWorkspace
                ? "bg-blue-600 text-white border-blue-600 shadow-sm hover:bg-blue-700"
                : "text-slate-600 hover:text-blue-700 hover:bg-blue-50 border-slate-200"
            )}
          >
            {isFullWorkspace ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            <span className="hidden md:inline">{isFullWorkspace ? 'Exit Focus' : 'Full Workspace'}</span>
          </button>
        )}

        {/* Collapse Header Only Button */}
        {onToggleHeader && (
          <button
            onClick={onToggleHeader}
            title="Collapse top header (Press F10 for Full Screen)"
            className="p-2 text-slate-400 hover:text-blue-600 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <ChevronsUp className="h-4 w-4" />
          </button>
        )}

        <button className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors relative cursor-pointer" aria-label="Notifications">
          <Bell className="h-5 w-5" />
          <span className="absolute top-2 right-2 h-2 w-2 bg-rose-500 rounded-full border border-white"></span>
        </button>
        
        <div className="h-8 w-px bg-slate-200 hidden sm:block"></div>
        
        <div className="flex items-center gap-3">
          <div className="hidden sm:block text-right">
            <p className="text-sm font-semibold text-slate-700 leading-none mb-1">
              {safeName}
            </p>
            <p className="text-xs text-clinic-emerald font-medium leading-none">
              {capitalize(safeRole)}
            </p>
          </div>
          <div className="h-9 w-9 rounded-full bg-gradient-to-tr from-clinic-blue to-clinic-emerald flex items-center justify-center text-white text-sm font-bold shadow-md ring-2 ring-white">
            {safeName?.charAt(0).toUpperCase() || 'U'}
          </div>
        </div>

        {/* Quick Header Sign Out fallback */}
        <button
          onClick={signOut}
          title="Sign Out"
          className="p-2 text-slate-400 hover:text-red-600 rounded-full hover:bg-red-50 transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
