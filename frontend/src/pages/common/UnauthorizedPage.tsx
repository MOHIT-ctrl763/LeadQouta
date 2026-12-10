import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components';
import type { AppModule } from '../../types';
import { getNavItemByModule } from '../../utils/navigation';
import { usePermission } from '../../utils/permissions';

export interface UnauthorizedPageProps {
  attemptedModule?: AppModule;
  title?: string;
  description?: string;
  backTo?: string;
  backLabel?: string;
}

export function UnauthorizedPage({
  attemptedModule,
  title = 'Access Denied',
  description,
  backTo = '/dashboard',
  backLabel = 'Return to Dashboard',
}: UnauthorizedPageProps) {
  const { roleLabel } = usePermission();
  const moduleLabel = attemptedModule
    ? getNavItemByModule(attemptedModule).label
    : 'this record';

  return (
    <div className="py-8">
      <EmptyState
        icon={ShieldAlert}
        title={title}
        description={
          description ??
          `Your current role (${roleLabel}) does not have permission to view ${moduleLabel}. Contact your Super Admin if you believe this is a mistake.`
        }
        action={
          <Link
            to={backTo}
            className="inline-flex items-center rounded-lg bg-brand-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-800"
          >
            {backLabel}
          </Link>
        }
      />
    </div>
  );
}
