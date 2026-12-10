/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout, ProtectedRoute, ToastContainer } from './components';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ApprovalDetailPage } from './pages/approvals/ApprovalDetailPage';
import { ApprovalsPage } from './pages/approvals/ApprovalsPage';
import { LoginPage } from './pages/auth/LoginPage';
import { ClientDetailPage } from './pages/clients/ClientDetailPage';
import { ClientsPage } from './pages/clients/ClientsPage';
import { NotFoundPage } from './pages/common/NotFoundPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { FollowUpsPage } from './pages/follow-ups/FollowUpsPage';
import { LeadDetailPage } from './pages/leads/LeadDetailPage';
import { LeadsPage } from './pages/leads/LeadsPage';
import { NegotiationsPage } from './pages/negotiations/NegotiationsPage';
import { ProfilePage } from './pages/profile/ProfilePage';
import { QuotationRequestDetailPage } from './pages/quotation-requests/QuotationRequestDetailPage';
import { QuotationRequestsPage } from './pages/quotation-requests/QuotationRequestsPage';
import { QuotationDetailPage } from './pages/quotations/QuotationDetailPage';
import { QuotationFormPage } from './pages/quotations/QuotationFormPage';
import { QuotationsPage } from './pages/quotations/QuotationsPage';
import { ReportsPage } from './pages/reports/ReportsPage';
import { SettingsPage } from './pages/settings/SettingsPage';
import { UsersPage } from './pages/users/UsersPage';

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />

            <Route
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="/dashboard" replace />} />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute module="dashboard">
                    <DashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/users"
                element={
                  <ProtectedRoute module="users">
                    <UsersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/clients"
                element={
                  <ProtectedRoute module="clients">
                    <ClientsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/clients/:id"
                element={
                  <ProtectedRoute module="clients">
                    <ClientDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/leads"
                element={
                  <ProtectedRoute module="leads">
                    <LeadsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/leads/:id"
                element={
                  <ProtectedRoute module="leads">
                    <LeadDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/follow-ups"
                element={
                  <ProtectedRoute module="follow-ups">
                    <FollowUpsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/quotation-requests"
                element={
                  <ProtectedRoute module="quotation-requests">
                    <QuotationRequestsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/quotation-requests/:id"
                element={
                  <ProtectedRoute module="quotation-requests">
                    <QuotationRequestDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/quotations"
                element={
                  <ProtectedRoute module="quotations">
                    <QuotationsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/quotations/new"
                element={
                  <ProtectedRoute module="quotations" action="create">
                    <QuotationFormPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/quotations/:id"
                element={
                  <ProtectedRoute module="quotations">
                    <QuotationDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/quotations/:id/edit"
                element={
                  <ProtectedRoute module="quotations" action="edit">
                    <QuotationFormPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/approvals"
                element={
                  <ProtectedRoute module="approvals">
                    <ApprovalsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/approvals/:id"
                element={
                  <ProtectedRoute module="approvals">
                    <ApprovalDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/negotiations"
                element={
                  <ProtectedRoute module="negotiations">
                    <NegotiationsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/reports"
                element={
                  <ProtectedRoute module="reports">
                    <ReportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute module="settings">
                    <SettingsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute module="profile">
                    <ProfilePage />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<NotFoundPage />} />
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
          <ToastContainer />
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
