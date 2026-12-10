import { Layers } from 'lucide-react';
import { EmptyState, PageHeader } from '../../components';
import type { AppModule } from '../../types';
import { getNavItemByModule } from '../../utils/navigation';
import { usePermission } from '../../utils/permissions';

export interface ComingSoonPageProps {
  module: AppModule;
}

export function ComingSoonPage({ module }: ComingSoonPageProps) {
  const navItem = getNavItemByModule(module);
  const { getActions, roleLabel } = usePermission();
  const actions = getActions(module);

  return (
    <div className="space-y-6">
      <PageHeader
        title={navItem.label}
        description={navItem.description}
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: navItem.label },
        ]}
      />

      <EmptyState
        icon={navItem.icon ?? Layers}
        title="Coming in next stage"
        description={`The ${navItem.label} module will be built in an upcoming stage on top of the LeadQuote data layer, role permissions, and shared UI components.`}
        action={
          <div className="text-xs text-slate-500">
            <span>Role: {roleLabel}</span>
            <span aria-hidden="true" className="mx-2">
              ·
            </span>
            <span>
              Permitted actions:{' '}
              <span className="font-medium text-slate-700">
                {actions.join(', ')}
              </span>
            </span>
          </div>
        }
      />
    </div>
  );
}
