import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { HRMSProvider } from './context/HRMSContext';
import { AppLayout } from './components/layout/AppLayout';
import { OfferedCandidatesPage } from './pages/OfferedCandidatesPage';
import { OfferLetterGenerationPage } from './pages/OfferLetterGenerationPage';
import { CandidateJoinPage } from './pages/CandidateJoinPage';
import { MasterEmployeePage } from './pages/MasterEmployeePage';
import { ClientsPage } from './pages/ClientsPage';
import { ClientDetailsPage } from './pages/ClientDetailsPage';
import { ClientFormPage } from './pages/ClientFormPage';
import { POPage } from './pages/POPage';
import { TimesheetsPage } from './pages/TimesheetsPage';
import { TimesheetApprovalsPage } from './pages/TimesheetApprovalsPage';
import { ClientTimesheetPage } from './pages/ClientTimesheetPage';
import { BillingPage } from './pages/BillingPage';
import { InvoicePage } from './pages/InvoicePage';
import { PaymentsPage } from './pages/PaymentsPage';
import { ManagerTimesheetApprovePage } from './pages/ManagerTimesheetApprovePage';
import { LoginPage } from './pages/LoginPage';
import { getAuthSession } from './services/authService';
import { LeaveManagementPage } from './pages/LeaveManagementPage';
import { LeaveSetupPage } from './pages/LeaveSetupPage';
import { AttendancePage } from './pages/AttendancePage';
import { OfferResponsePage } from './pages/OfferResponsePage';
import { DocumentSubmissionPage } from './pages/DocumentSubmissionPage';

const OnboardingPreview = React.lazy(() => import('./pages/OnboardingPreview'));

const ProtectedAdminApp: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const session = getAuthSession();
  if (!session) {
    return <Navigate to="/login" replace />;
  }
  return <AppLayout>{children}</AppLayout>;
};

export const App: React.FC = () => {
  if (window.location.pathname === '/onboarding-preview') {
    return (
      <React.Suspense fallback="Opening document…">
        <OnboardingPreview />
      </React.Suspense>
    );
  }

  return (
    <HRMSProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/offer-response/:token" element={<OfferResponsePage />} />
          <Route path="/documents-submit/:token" element={<DocumentSubmissionPage />} />
          <Route
            path="/*"
            element={
              <ProtectedAdminApp>
                <Routes>
                  <Route path="/" element={<Navigate to="/offered-candidates" replace />} />
                  <Route path="/offered-candidates" element={<OfferedCandidatesPage />} />
                  <Route
                    path="/offered-candidates/:id/generate-letter"
                    element={<OfferLetterGenerationPage />}
                  />
                  <Route path="/candidate-join" element={<CandidateJoinPage />} />
                  <Route path="/master-employee" element={<MasterEmployeePage />} />
                  <Route path="/clients" element={<ClientsPage />} />
                  <Route path="/clients/new" element={<ClientFormPage />} />
                  <Route path="/clients/:id/edit" element={<ClientFormPage />} />
                  <Route path="/clients/:id" element={<ClientDetailsPage />} />
                  <Route path="/po" element={<POPage />} />
                  <Route path="/timesheets" element={<TimesheetsPage />} />
                  <Route path="/timesheet-approvals" element={<TimesheetApprovalsPage />} />
                  <Route path="/client-timesheet" element={<ClientTimesheetPage />} />
                  <Route path="/billing" element={<BillingPage />} />
                  <Route path="/invoice" element={<InvoicePage />} />
                  <Route path="/payments" element={<PaymentsPage />} />
                  <Route path="/manager-timesheet-approve/:id" element={<ManagerTimesheetApprovePage />} />
                  <Route path="/leave-management" element={<LeaveManagementPage />} />
                  <Route path="/leave-management/balances" element={<LeaveManagementPage key="balances" balanceView />} />
                  <Route path="/leave-management/setup" element={<LeaveSetupPage />} />
                  <Route path="/attendance/*" element={<AttendancePage />} />
                  <Route path="*" element={<Navigate to="/offered-candidates" replace />} />
                </Routes>
              </ProtectedAdminApp>
            }
          />
        </Routes>
      </BrowserRouter>
    </HRMSProvider>
  );
};

export default App;
