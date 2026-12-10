import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { AppModule, ModuleAction } from '../types';
import { usePermission } from '../utils/permissions';
import { UnauthorizedPage } from '../pages/common/UnauthorizedPage';

export interface ProtectedRouteProps {
  children: ReactNode;
  module?: AppModule;
  action?: ModuleAction;
}

export function ProtectedRoute({
  children,
  module,
  action = 'view',
}: ProtectedRouteProps) {
  const { isAuthenticated, isLoading } = useAuth();
  const { can } = usePermission();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand-700" />
          <p className="text-sm font-medium text-slate-600">Loading workspace...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (module && !can(module, action)) {
    return <UnauthorizedPage attemptedModule={module} />;
  }

  return <>{children}</>;
}
