'use client';

import { useState, useEffect, useCallback } from 'react';

export type SidebarState = 'expanded' | 'compact' | 'hidden';

export function useWorkspaceLayout() {
  const [sidebarState, setRawSidebarState] = useState<SidebarState>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('rxnxt_sidebar_state');
      if (saved === 'expanded' || saved === 'compact' || saved === 'hidden') {
        return saved;
      }
      const legacy = localStorage.getItem('rxnxt_sidebar_collapsed');
      if (legacy === 'true') return 'compact';
    }
    return 'expanded';
  });

  const [headerCollapsed, setRawHeaderCollapsed] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('rxnxt_header_collapsed') === 'true';
    }
    return false;
  });

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const LAYOUT_SYNC_EVENT = 'rxnxt_workspace_layout_change';

  // Sync to localStorage and notify other hook instances (e.g. DoctorLayout <-> PrescriptionWorkspace)
  const setSidebarState = useCallback((state: SidebarState | ((prev: SidebarState) => SidebarState)) => {
    setRawSidebarState((prev) => {
      const next = typeof state === 'function' ? state(prev) : state;
      if (typeof window !== 'undefined') {
        localStorage.setItem('rxnxt_sidebar_state', next);
        localStorage.setItem('rxnxt_sidebar_collapsed', next === 'compact' ? 'true' : 'false');
        window.dispatchEvent(new CustomEvent(LAYOUT_SYNC_EVENT, { detail: { sidebarState: next } }));
      }
      return next;
    });
  }, []);

  const setHeaderCollapsed = useCallback((val: boolean | ((prev: boolean) => boolean)) => {
    setRawHeaderCollapsed((prev) => {
      const next = typeof val === 'function' ? val(prev) : val;
      if (typeof window !== 'undefined') {
        localStorage.setItem('rxnxt_header_collapsed', String(next));
        window.dispatchEvent(new CustomEvent(LAYOUT_SYNC_EVENT, { detail: { headerCollapsed: next } }));
      }
      return next;
    });
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarState((prev) => {
      if (prev === 'expanded') return 'compact';
      if (prev === 'compact') return 'hidden';
      return 'expanded';
    });
  }, [setSidebarState]);

  const toggleHeader = useCallback(() => {
    setHeaderCollapsed((prev) => !prev);
  }, [setHeaderCollapsed]);

  const isFullWorkspace = sidebarState === 'hidden' && headerCollapsed;

  const toggleFullWorkspace = useCallback(() => {
    if (isFullWorkspace) {
      // Restore standard layout
      setSidebarState('expanded');
      setHeaderCollapsed(false);
    } else {
      // Maximize full workspace (total collapse from left-to-right AND top-to-bottom)
      setSidebarState('hidden');
      setHeaderCollapsed(true);
    }
  }, [isFullWorkspace, setSidebarState, setHeaderCollapsed]);

  const toggleMobileMenu = useCallback(() => {
    setMobileMenuOpen((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(LAYOUT_SYNC_EVENT, { detail: { mobileMenuOpen: next } }));
      }
      return next;
    });
  }, []);

  // Listen for layout sync events across hook instances
  useEffect(() => {
    const handleSync = (e: Event) => {
      const detail = (e as CustomEvent).detail || {};
      if (detail.sidebarState !== undefined) {
        setRawSidebarState(detail.sidebarState);
      }
      if (detail.headerCollapsed !== undefined) {
        setRawHeaderCollapsed(detail.headerCollapsed);
      }
      if (detail.mobileMenuOpen !== undefined) {
        setMobileMenuOpen(detail.mobileMenuOpen);
      }
    };
    window.addEventListener(LAYOUT_SYNC_EVENT, handleSync);
    return () => window.removeEventListener(LAYOUT_SYNC_EVENT, handleSync);
  }, []);

  // Keyboard shortcut: Ctrl+B or Cmd+B to toggle sidebar, F10 for Full Workspace
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
      } else if (e.key === 'F10') {
        e.preventDefault();
        toggleFullWorkspace();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleSidebar, toggleFullWorkspace]);

  return {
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
  };
}
