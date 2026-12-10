import { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import * as api from '../services/api';
import { NAV_ITEMS } from '../utils/navigation';
import { usePermission } from '../utils/permissions';
import { RoleBadge } from './StatusBadge';

export function Layout() {
  const { user, logout } = useAuth();
  const { canAccess } = usePermission();
  const { info } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [submittedQrCount, setSubmittedQrCount] = useState(0);
  const [pendingApprovalCount, setPendingApprovalCount] = useState(0);

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => canAccess(item.module)),
    [canAccess]
  );

  const activeNavItem = useMemo(
    () =>
      NAV_ITEMS.find(
        (item) =>
          location.pathname === item.path ||
          location.pathname.startsWith(`${item.path}/`)
      ),
    [location.pathname]
  );

  useEffect(() => {
    setIsMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (user?.role !== 'QUOTATION_EXECUTIVE') {
      setSubmittedQrCount(0);
      return;
    }

    let cancelled = false;
    const refreshBadge = async () => {
      try {
        const count = await api.getSubmittedQuotationRequestCount();
        if (!cancelled) {
          setSubmittedQrCount(count);
        }
      } catch {
        // Ignore transient errors when badge refreshes
      }
    };

    void refreshBadge();
    const handleUpdate = () => {
      void refreshBadge();
    };
    window.addEventListener(api.QUOTATION_REQUESTS_CHANGED_EVENT, handleUpdate);
    return () => {
      cancelled = true;
      window.removeEventListener(
        api.QUOTATION_REQUESTS_CHANGED_EVENT,
        handleUpdate
      );
    };
  }, [user?.role, location.pathname]);

  useEffect(() => {
    const canSeeApprovalBadge =
      user?.role === 'SENIOR_MANAGER' ||
      user?.role === 'UPPER_MANAGER' ||
      user?.role === 'SUPER_ADMIN';

    if (!canSeeApprovalBadge) {
      setPendingApprovalCount(0);
      return;
    }

    let cancelled = false;
    const refreshApprovalsBadge = async () => {
      try {
        const count = await api.getPendingApprovalCount();
        if (!cancelled) {
          setPendingApprovalCount(count);
        }
      } catch {
        // Ignore transient errors when badge refreshes
      }
    };

    void refreshApprovalsBadge();
    const handleUpdate = () => {
      void refreshApprovalsBadge();
    };
    window.addEventListener(api.APPROVALS_CHANGED_EVENT, handleUpdate);
    return () => {
      cancelled = true;
      window.removeEventListener(api.APPROVALS_CHANGED_EVENT, handleUpdate);
    };
  }, [user?.role, location.pathname]);

  useEffect(() => {
    if (!isMobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMobileOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOpen]);

  const handleLogout = async () => {
    await logout();
    info('Signed out', 'You have been logged out of LeadQuote.');
    navigate('/login', { replace: true });
  };

  const renderBrand = (collapsed: boolean) => (
    <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-700 text-sm font-bold tracking-tight text-white">
          LQ
        </div>
        {!collapsed && (
          <span className="truncate text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            LeadQuote
          </span>
        )}
      </div>
    </div>
  );

  const renderNavLinks = (collapsed: boolean) => (
    <nav
      aria-label="Main navigation"
      className="flex-1 overflow-y-auto px-3 py-4"
    >
      <ul className="space-y-1">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isQrBadge =
            item.module === 'quotation-requests' &&
            user?.role === 'QUOTATION_EXECUTIVE' &&
            submittedQrCount > 0;
          const isApprovalBadge =
            item.module === 'approvals' &&
            (user?.role === 'SENIOR_MANAGER' ||
              user?.role === 'UPPER_MANAGER' ||
              user?.role === 'SUPER_ADMIN') &&
            pendingApprovalCount > 0;

          const badgeCount = isQrBadge
            ? submittedQrCount
            : isApprovalBadge
              ? pendingApprovalCount
              : 0;
          const badgeToneClass = isApprovalBadge
            ? 'bg-rose-600 text-white'
            : 'bg-brand-700 text-white';
          const badgeAriaLabel = isApprovalBadge
            ? `${badgeCount} pending approvals`
            : `${badgeCount} new submitted quotation requests`;

          return (
            <li key={item.module}>
              <NavLink
                to={item.path}
                title={
                  collapsed
                    ? badgeCount > 0
                      ? `${item.label} (${badgeCount} pending)`
                      : item.label
                    : undefined
                }
                className={({ isActive }) =>
                  `group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors whitespace-nowrap ${
                    collapsed ? 'justify-center px-2' : ''
                  } ${
                    isActive
                      ? 'bg-brand-50 font-semibold text-brand-700 ring-1 ring-inset ring-brand-100'
                      : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                        isActive
                          ? 'text-brand-700'
                          : 'text-slate-400 group-hover:text-slate-700'
                      }`}
                      aria-hidden="true"
                    />
                    {!collapsed && (
                      <span className="min-w-0 flex-1 truncate">
                        {item.label}
                      </span>
                    )}
                    {badgeCount > 0 && (
                      <span
                        aria-label={badgeAriaLabel}
                        data-testid={
                          isApprovalBadge ? 'approvals-pending-badge' : undefined
                        }
                        className={
                          collapsed
                            ? `absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none tabular-nums ${badgeToneClass}`
                            : `ml-auto inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold leading-none tabular-nums ${badgeToneClass}`
                        }
                      >
                        {badgeCount}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Collapsible Left Sidebar */}
      <aside
        aria-label="Sidebar"
        className={`hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:shrink-0 lg:flex-col border-r border-slate-200 bg-white transition-[width] duration-200 ${
          isCollapsed ? 'lg:w-[72px]' : 'lg:w-64'
        }`}
      >
        {renderBrand(isCollapsed)}
        {renderNavLinks(isCollapsed)}

        <div className="border-t border-slate-200 p-3">
          <button
            type="button"
            onClick={() => setIsCollapsed((prev) => !prev)}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
              isCollapsed ? 'justify-center px-2' : ''
            }`}
          >
            {isCollapsed ? (
              <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <>
                <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Collapse sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-900/50"
            aria-hidden="true"
            onClick={() => setIsMobileOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[82vw] flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-700 text-sm font-bold text-white">
                  LQ
                </div>
                <span className="text-base font-bold tracking-tight text-slate-900">
                  LeadQuote
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileOpen(false)}
                aria-label="Close navigation menu"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {user && (
              <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {user.fullName}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {user.designation}
                </p>
                <div className="mt-2">
                  <RoleBadge role={user.role} size="sm" />
                </div>
              </div>
            )}
            {renderNavLinks(false)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-2 sm:gap-4 border-b border-slate-200 bg-white px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setIsMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-slate-400 sm:inline">Workspace</span>
              <span className="hidden text-slate-300 sm:inline" aria-hidden="true">
                /
              </span>
              <span className="truncate font-semibold text-slate-900">
                {activeNavItem?.label ?? 'LeadQuote'}
              </span>
            </div>
          </div>

          {user && (
            <div className="flex shrink-0 items-center gap-2 sm:gap-4">
              <div className="flex items-center gap-2 sm:gap-2.5">
                <div className="hidden text-right sm:block">
                  <p className="text-sm font-semibold leading-tight text-slate-900">
                    {user.fullName}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {user.designation}
                  </p>
                </div>
                <span className="max-w-[120px] truncate text-xs font-semibold text-slate-900 sm:hidden">
                  {user.fullName}
                </span>
                <span className="hidden sm:inline-flex">
                  <RoleBadge
                    role={user.role}
                    size="sm"
                    className="sm:px-2.5 sm:py-1 sm:text-xs"
                  />
                </span>
              </div>

              <div
                className="h-6 w-px bg-slate-200"
                aria-hidden="true"
              />

              <button
                type="button"
                onClick={handleLogout}
                aria-label="Logout"
                title="Logout"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 sm:px-3 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 whitespace-nowrap shrink-0"
              >
                <LogOut className="h-4 w-4 text-slate-500" aria-hidden="true" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          )}
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
