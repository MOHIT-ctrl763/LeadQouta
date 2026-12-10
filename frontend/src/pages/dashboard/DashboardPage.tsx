import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck2,
  FileClock,
  FileText,
  GitBranch,
  Handshake,
  Phone,
  ShieldCheck,
  Target,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  EmptyState,
  PageHeader,
  RoleBadge,
  StatCard,
  StatusBadge,
} from '../../components';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import * as api from '../../services/api';
import type { DashboardStats } from '../../services/api';
import {
  formatDate,
  formatDateTime,
  formatINR,
  formatTime12h,
} from '../../utils/formatters';
import { getRoleLabel } from '../../utils/permissions';

function toTelHref(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '#';
  if (digits.length === 10) return `tel:+91${digits}`;
  return `tel:+${digits}`;
}

export function DashboardPage() {
  const { user } = useAuth();
  const { error: toastError } = useToast();
  const navigate = useNavigate();

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      const data = await api.getDashboardStats(user);
      setStats(data);
    } catch (err) {
      toastError(
        'Failed to load dashboard',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [user, toastError]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const roleLabel = user ? getRoleLabel(user.role) : '';

  if (isLoading || !stats || !user) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Dashboard"
          description="Loading your role-scoped pipeline and activity overview..."
          breadcrumbs={[
            { label: 'LeadQuote', to: '/dashboard' },
            { label: 'Dashboard' },
          ]}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white p-5"
            >
              <div className="h-4 w-28 rounded bg-slate-200" />
              <div className="mt-4 h-7 w-16 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${user.fullName.split(' ')[0]}`}
        description={`${roleLabel} overview — click any summary card to open the filtered list.`}
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: 'Dashboard' },
        ]}
        actions={
          (user.role === 'SUPER_ADMIN' || user.role === 'SALES_MANAGER') && (
            <Link
              to="/reports"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
            >
              <TrendingUp className="h-4 w-4 text-brand-700" aria-hidden="true" />
              <span>View Reports</span>
            </Link>
          )
        }
      />

      {/* ================================================================= */}
      {/* 1. SUPER ADMIN DASHBOARD                                          */}
      {/* ================================================================= */}
      {stats.role === 'SUPER_ADMIN' && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard
              label="Total Clients"
              value={stats.totalClients}
              subtext="Registered B2B accounts"
              icon={Building2}
              to="/clients"
            />
            <StatCard
              label="Total Leads"
              value={stats.totalLeads}
              subtext="All company inquiries"
              icon={Target}
              to="/leads"
            />
            <StatCard
              label="Active Leads"
              value={stats.activeLeads}
              subtext="Excluding Won & Lost"
              icon={TrendingUp}
              to="/leads?scope=active"
            />
            <StatCard
              label="Pending Follow-ups"
              value={stats.pendingFollowUps}
              subtext={
                stats.overdueFollowUps > 0
                  ? `${stats.overdueFollowUps} overdue`
                  : 'Scheduled & pending'
              }
              icon={CalendarClock}
              tone={stats.overdueFollowUps > 0 ? 'danger' : 'warning'}
              to={
                stats.overdueFollowUps > 0
                  ? '/follow-ups?tab=overdue'
                  : '/follow-ups?tab=today'
              }
            />
            <StatCard
              label="Total Quotation Requests"
              value={stats.totalQuotationRequests}
              subtext={`${stats.newQuotationRequests} newly submitted`}
              icon={ClipboardList}
              to="/quotation-requests"
            />
            <StatCard
              label="Pending Quotations"
              value={stats.pendingQuotations}
              subtext="Draft / Changes Requested"
              icon={FileClock}
              tone="warning"
              to="/quotations?scope=pending"
            />
            <StatCard
              label="Pending Approvals"
              value={stats.pendingApprovalsTotal}
              subtext={`L1: ${stats.pendingLevel1Approvals} · L2: ${stats.pendingLevel2Approvals}`}
              icon={ShieldCheck}
              tone={stats.pendingApprovalsTotal > 0 ? 'danger' : 'default'}
              to="/approvals?tab=pending"
            />
            <StatCard
              label="Approved Quotations"
              value={stats.approvedQuotations}
              subtext="Cleared Level 1 & Level 2"
              icon={FileCheck2}
              tone="success"
              to="/quotations?scope=approved_all"
            />
            <StatCard
              label="Won Leads"
              value={stats.wonLeads}
              subtext="Closed won deals"
              icon={CheckCircle2}
              tone="success"
              to="/leads?status=Won"
            />
            <StatCard
              label="Lost Leads"
              value={stats.lostLeads}
              subtext="Closed lost deals"
              icon={XCircle}
              tone="danger"
              to="/leads?status=Lost"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Bar Chart: Leads by Status */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Leads by Status
                  </h2>
                  <p className="text-xs text-slate-500">
                    Distribution of leads across the sales pipeline (click a bar to filter).
                  </p>
                </div>
                <Link
                  to="/leads"
                  className="text-xs font-semibold text-brand-700 hover:text-brand-800"
                >
                  Open Leads →
                </Link>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={stats.leadsByStatus}
                    margin={{ top: 8, right: 12, left: -16, bottom: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="shortLabel"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      axisLine={{ stroke: '#cbd5e1' }}
                      tickLine={false}
                      interval={0}
                      angle={-20}
                      textAnchor="end"
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: '#f1f5f9' }}
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                        fontSize: '12px',
                      }}
                      formatter={(value) => [value, 'Leads']}
                      labelFormatter={(_label, payload) => {
                        const point = payload?.[0]?.payload as
                          | { status?: string }
                          | undefined;
                        return point?.status ?? '';
                      }}
                    />
                    <Bar
                      dataKey="count"
                      fill="#1d4ed8"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={40}
                      className="cursor-pointer"
                      onClick={(barData) => {
                        const status = (barData as { status?: string })?.status;
                        if (status) {
                          navigate(`/leads?status=${encodeURIComponent(status)}`);
                        }
                      }}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Recent Activity (last 10 ActivityLogs) */}
            <section className="rounded-xl border border-slate-200 bg-white lg:col-span-5">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-brand-700" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-slate-900">
                    Recent Activity
                  </h2>
                </div>
                <span className="text-xs text-slate-500">Last 10 events</span>
              </div>

              {stats.recentActivity.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={Activity}
                    title="No activity recorded yet"
                    description="System actions across leads, quotations, and approvals will appear here."
                  />
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
                  {stats.recentActivity.map((log) => (
                    <li key={log.id} className="px-5 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="truncate text-xs font-semibold text-slate-900">
                            {log.performedByName}
                          </span>
                          <RoleBadge role={log.performedByRole} size="sm" />
                        </div>
                        <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                          {formatDateTime(log.timestamp)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        {log.description}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}

      {/* ================================================================= */}
      {/* 2. SALES MANAGER DASHBOARD                                        */}
      {/* ================================================================= */}
      {stats.role === 'SALES_MANAGER' && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Team Leads"
              value={stats.totalLeads}
              subtext="Team + self-created leads"
              icon={Target}
              to="/leads"
            />
            <StatCard
              label="Active Team Leads"
              value={stats.activeLeads}
              subtext="Excluding Won & Lost"
              icon={TrendingUp}
              to="/leads?scope=active"
            />
            <StatCard
              label="Pending Follow-ups"
              value={stats.pendingFollowUps}
              subtext={
                stats.overdueFollowUps > 0
                  ? `${stats.overdueFollowUps} overdue`
                  : `${stats.todayFollowUpsCount} due today`
              }
              icon={CalendarClock}
              tone={stats.overdueFollowUps > 0 ? 'danger' : 'warning'}
              to={
                stats.overdueFollowUps > 0
                  ? '/follow-ups?tab=overdue'
                  : '/follow-ups?tab=today'
              }
            />
            <StatCard
              label="Team Quotation Requests"
              value={stats.totalQuotationRequests}
              subtext="Across your sales team"
              icon={ClipboardList}
              to="/quotation-requests"
            />
            <StatCard
              label="Approved Quotations"
              value={stats.approvedQuotations}
              subtext={`${stats.approvedToShareQuotations} ready to share`}
              icon={FileCheck2}
              tone="success"
              to="/quotations?scope=approved_all"
            />
            <StatCard
              label="Negotiations in Progress"
              value={stats.negotiationsInProgress}
              subtext="Active counteroffer rounds"
              icon={Handshake}
              to="/negotiations?status=Negotiation"
            />
            <StatCard
              label="Team Won Leads"
              value={stats.wonLeads}
              subtext="Closed won deals"
              icon={CheckCircle2}
              tone="success"
              to="/leads?status=Won"
            />
            <StatCard
              label="Team Lost Leads"
              value={stats.lostLeads}
              subtext="Closed lost deals"
              icon={XCircle}
              tone="danger"
              to="/leads?status=Lost"
            />
          </div>

          {/* Executive Performance Table */}
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Executive Performance
                </h2>
                <p className="text-xs text-slate-500">
                  Sales executives reporting to you — leads, monthly follow-ups, shared quotes, and closures.
                </p>
              </div>
              <Link
                to="/reports"
                className="text-xs font-semibold text-brand-700 hover:text-brand-800"
              >
                Detailed Reports →
              </Link>
            </div>

            {stats.executivePerformance.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={Target}
                  title="No sales executives assigned"
                  description="Active sales executives reporting to you will appear here."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3 whitespace-nowrap">Executive</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">
                        Leads Assigned
                      </th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">
                        Follow-ups Done (This Month)
                      </th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">
                        Quotations Shared
                      </th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Won</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Lost</th>
                      <th className="px-5 py-3 text-right whitespace-nowrap">
                        Won Value
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {stats.executivePerformance.map((row) => (
                      <tr
                        key={row.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="px-5 py-3.5 font-medium text-slate-900 whitespace-nowrap">
                          {row.executiveName}
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-nums text-slate-700">
                          {row.leadsAssigned}
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-nums text-slate-700">
                          {row.followUpsDoneThisMonth}
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-nums text-slate-700">
                          {row.quotationsShared}
                        </td>
                        <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-emerald-700">
                          {row.wonCount}
                        </td>
                        <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-rose-700">
                          {row.lostCount}
                        </td>
                        <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                          {formatINR(row.wonValue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* ================================================================= */}
      {/* 3. SALES EXECUTIVE DASHBOARD                                      */}
      {/* ================================================================= */}
      {stats.role === 'SALES_EXECUTIVE' && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatCard
              label="My Assigned Leads"
              value={stats.totalLeads}
              subtext={`${stats.activeLeads} active · ${stats.wonLeads} won`}
              icon={Target}
              to="/leads"
            />
            <StatCard
              label="Today's Follow-ups"
              value={stats.todayFollowUpsCount}
              subtext="Due today"
              icon={CalendarClock}
              tone="warning"
              to="/follow-ups?tab=today"
            />
            <StatCard
              label="Pending / Overdue Follow-ups"
              value={stats.pendingFollowUps}
              subtext={
                stats.overdueFollowUps > 0
                  ? `${stats.overdueFollowUps} overdue — needs action`
                  : 'All pending on track'
              }
              icon={AlertCircle}
              tone={stats.overdueFollowUps > 0 ? 'danger' : 'default'}
              to={
                stats.overdueFollowUps > 0
                  ? '/follow-ups?tab=overdue'
                  : '/follow-ups?tab=upcoming'
              }
            />
            <StatCard
              label="My Quotation Requests"
              value={stats.totalQuotationRequests}
              subtext="Submitted & draft requests"
              icon={ClipboardList}
              to="/quotation-requests"
            />
            <StatCard
              label="Approved Quotations (to share)"
              value={stats.approvedToShareQuotations}
              subtext="Ready to download & share"
              icon={FileCheck2}
              tone="success"
              to="/quotations?status=Approved"
            />
            <StatCard
              label="Negotiations in Progress"
              value={stats.negotiationsInProgress}
              subtext="Active client discussions"
              icon={Handshake}
              to="/negotiations?status=Negotiation"
            />
          </div>

          {/* Today's Follow-ups List with tel: Call Link */}
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Today&apos;s Follow-ups
                </h2>
                <p className="text-xs text-slate-500">
                  Scheduled follow-ups for today with one-tap call links.
                </p>
              </div>
              <Link
                to="/follow-ups?tab=today"
                className="text-xs font-semibold text-brand-700 hover:text-brand-800"
              >
                Open Follow-ups →
              </Link>
            </div>

            {stats.todayFollowUps.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={CalendarClock}
                  title="No follow-ups due today"
                  description="You are all caught up for today. Check Overdue or Upcoming follow-ups to plan ahead."
                  action={
                    <Link
                      to="/follow-ups?tab=overdue"
                      className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      View Overdue Follow-ups
                    </Link>
                  }
                />
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {stats.todayFollowUps.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/leads/${item.leadId}`}
                          className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                        >
                          {item.leadCode}
                        </Link>
                        <span className="text-sm font-semibold text-slate-900">
                          {item.clientName}
                        </span>
                        <StatusBadge status={item.type} size="sm" />
                      </div>
                      <p className="text-xs text-slate-600">{item.notes}</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {item.contactPerson ? `${item.contactPerson} · ` : ''}
                        Scheduled at {formatTime12h(item.scheduledAt)}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {item.contactPhone && (
                        <a
                          href={toTelHref(item.contactPhone)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
                        >
                          <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Call {item.contactPhone}</span>
                        </a>
                      )}
                      <Link
                        to={`/leads/${item.leadId}`}
                        className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        Open Lead
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {/* ================================================================= */}
      {/* 4. QUOTATION EXECUTIVE DASHBOARD                                  */}
      {/* ================================================================= */}
      {stats.role === 'QUOTATION_EXECUTIVE' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard
            label="New Quotation Requests"
            value={stats.newQuotationRequests}
            subtext="Submitted by sales team"
            icon={ClipboardList}
            highlight={stats.newQuotationRequests > 0}
            to="/quotation-requests?status=Submitted"
          />
          <StatCard
            label="Pending Requests"
            value={stats.pendingQuotationRequests}
            subtext="Under Review / Clarification"
            icon={Clock}
            tone="warning"
            to="/quotation-requests?scope=pending"
          />
          <StatCard
            label="Quotations in Progress"
            value={stats.quotationsInProgress}
            subtext="Draft / Changes Requested"
            icon={FileText}
            tone="warning"
            to="/quotations?scope=pending"
          />
          <StatCard
            label="Pending Approvals"
            value={stats.pendingApprovalsTotal}
            subtext={`L1: ${stats.pendingLevel1Approvals} · L2: ${stats.pendingLevel2Approvals}`}
            icon={ShieldCheck}
            to="/quotations?scope=pending_approvals"
          />
          <StatCard
            label="Approved Quotations"
            value={stats.approvedQuotations}
            subtext="Passed L1 & L2 approval"
            icon={FileCheck2}
            tone="success"
            to="/quotations?scope=approved_all"
          />
          <StatCard
            label="Revision Requests"
            value={stats.revisionRequests}
            subtext="Requested during negotiation"
            icon={GitBranch}
            tone="violet"
            to="/quotations?tab=revision_requests"
          />
        </div>
      )}

      {/* ================================================================= */}
      {/* 5. SENIOR MANAGER / UPPER MANAGER DASHBOARD                       */}
      {/* ================================================================= */}
      {(stats.role === 'SENIOR_MANAGER' || stats.role === 'UPPER_MANAGER') && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Pending Level 1 Approvals"
              value={stats.pendingLevel1Approvals}
              subtext={
                stats.role === 'SENIOR_MANAGER'
                  ? 'Your approval queue (Level 1)'
                  : 'With Senior Manager'
              }
              icon={ShieldCheck}
              highlight={stats.role === 'SENIOR_MANAGER'}
              to={
                stats.role === 'SENIOR_MANAGER'
                  ? '/approvals?tab=pending'
                  : '/quotations?status=Pending%20Level%201%20Approval'
              }
            />
            <StatCard
              label="Pending Level 2 Approvals"
              value={stats.pendingLevel2Approvals}
              subtext={
                stats.role === 'UPPER_MANAGER'
                  ? 'Your approval queue (Level 2)'
                  : 'With Upper Manager'
              }
              icon={ShieldCheck}
              highlight={stats.role === 'UPPER_MANAGER'}
              to={
                stats.role === 'UPPER_MANAGER'
                  ? '/approvals?tab=pending'
                  : '/quotations?status=Pending%20Level%202%20Approval'
              }
            />
            <StatCard
              label="Approved Quotations"
              value={stats.approvedQuotations}
              subtext="Approved & released"
              icon={FileCheck2}
              tone="success"
              to="/approvals?tab=approved"
            />
            <StatCard
              label="Rejected Quotations"
              value={stats.rejectedQuotations}
              subtext="Rejected during approval"
              icon={XCircle}
              tone="danger"
              to="/approvals?tab=rejected_returned"
            />
          </div>

          {/* Oldest Pending Approvals List */}
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Oldest Pending Approvals
                </h2>
                <p className="text-xs text-slate-500">
                  Quotations waiting longest for sign-off (your approval level listed first).
                </p>
              </div>
              <Link
                to="/approvals?tab=pending"
                className="text-xs font-semibold text-brand-700 hover:text-brand-800"
              >
                Open Approval Queue →
              </Link>
            </div>

            {stats.oldestPendingApprovals.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={CheckCircle2}
                  title="No pending approvals"
                  description="All submitted quotations have been reviewed."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3 whitespace-nowrap">Quotation</th>
                      <th className="px-4 py-3 whitespace-nowrap">Client / Lead</th>
                      <th className="px-4 py-3 whitespace-nowrap">Prepared By</th>
                      <th className="px-4 py-3 whitespace-nowrap">Submitted On</th>
                      <th className="px-4 py-3 whitespace-nowrap">Status</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Amount</th>
                      <th className="px-5 py-3 text-right whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {stats.oldestPendingApprovals.map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <span className="font-mono text-xs font-semibold text-brand-700">
                            {item.quotationCode} ({item.revision})
                          </span>
                          {item.isOwnLevel && (
                            <span className="ml-2 inline-flex rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700 ring-1 ring-inset ring-brand-200">
                              Your Level
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-slate-900">{item.clientName}</p>
                          <p className="font-mono text-xs text-slate-500">
                            {item.leadCode}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                          {item.preparedByName}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600 tabular-nums whitespace-nowrap">
                          {formatDate(item.submittedAt)}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <StatusBadge status={item.status} size="sm" />
                        </td>
                        <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                          {formatINR(item.grandTotal)}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <Link
                            to={`/approvals/${item.id}`}
                            className={`inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                              item.isOwnLevel
                                ? 'bg-brand-700 text-white hover:bg-brand-800'
                                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {item.isOwnLevel ? 'Review' : 'View'}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
