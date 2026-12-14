import {
  LayoutDashboard,
  Users,
  Building2,
  Target,
  CalendarClock,
  FilePlus2,
  FileText,
  CheckCircle2,
  Handshake,
  BarChart3,
  Settings,
  UserCircle,
  type LucideIcon,
} from 'lucide-react';
import type { AppModule } from '../types';

export interface NavItem {
  module: AppModule;
  label: string;
  path: string;
  description: string;
  icon: LucideIcon;
  section: 'core' | 'quotations' | 'administration';
}

export const NAV_ITEMS: readonly NavItem[] = [
  {
    module: 'dashboard',
    label: 'Dashboard',
    path: '/dashboard',
    description: 'Pipeline metrics, recent leads, follow-up schedule, and approval overview.',
    icon: LayoutDashboard,
    section: 'core',
  },
  {
    module: 'users',
    label: 'Users',
    path: '/users',
    description: 'Manage team accounts, reporting hierarchy, roles, and active status.',
    icon: Users,
    section: 'administration',
  },
  {
    module: 'clients',
    label: 'Clients',
    path: '/clients',
    description: 'B2B customer directory with GSTIN, PAN, billing addresses, and credit terms.',
    icon: Building2,
    section: 'core',
  },
  {
    module: 'leads',
    label: 'Projects',
    path: '/leads',
    description: 'Capture, qualify, assign, and track B2B sales inquiries from enquiry to closure.',
    icon: Target,
    section: 'core',
  },
  {
    module: 'follow-ups',
    label: 'Follow-ups',
    path: '/follow-ups',
    description: 'Schedule calls, meetings, site visits, and track client follow-up outcomes.',
    icon: CalendarClock,
    section: 'core',
  },
  {
    module: 'quotation-requests',
    label: 'Quotation Requests',
    path: '/quotation-requests',
    description: 'Raise and assign technical quotation requests from sales to quotation executives.',
    icon: FilePlus2,
    section: 'quotations',
  },
  {
    module: 'quotations',
    label: 'Quotations',
    path: '/quotations',
    description: 'Prepare GST-compliant Indian B2B quotations with line items, revisions, and PDF export.',
    icon: FileText,
    section: 'quotations',
  },
  {
    module: 'approvals',
    label: 'Approvals',
    path: '/approvals',
    description: 'Multi-level pricing and discount approval queue for sales, senior, and upper management.',
    icon: CheckCircle2,
    section: 'quotations',
  },
  {
    module: 'negotiations',
    label: 'Negotiations',
    path: '/negotiations',
    description: 'Track client counter-offers, commercial revisions, and negotiation rounds.',
    icon: Handshake,
    section: 'quotations',
  },
  {
    module: 'reports',
    label: 'Reports',
    path: '/reports',
    description: 'Sales conversion funnels, quotation win rates, executive performance, and revenue exports.',
    icon: BarChart3,
    section: 'administration',
  },
  {
    module: 'settings',
    label: 'Settings',
    path: '/settings',
    description: 'Company GSTIN, PAN, bank details, default quotation terms, and approval thresholds.',
    icon: Settings,
    section: 'administration',
  },
  {
    module: 'profile',
    label: 'Profile',
    path: '/profile',
    description: 'View your account details, reporting manager, role permissions, and password settings.',
    icon: UserCircle,
    section: 'administration',
  },
] as const;

export function getNavItemByModule(module: AppModule): NavItem {
  const item = NAV_ITEMS.find((entry) => entry.module === module);
  if (!item) {
    throw new Error(`Unknown navigation module: ${module}`);
  }
  return item;
}
