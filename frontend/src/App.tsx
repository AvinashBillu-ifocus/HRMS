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
import { POPage } from './pages/POPage';
import { OfferResponsePage } from './pages/OfferResponsePage';
import { DocumentSubmissionPage } from './pages/DocumentSubmissionPage';

export const App: React.FC = () => {
  return (
    <HRMSProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/offer-response/:token" element={<OfferResponsePage />} />
          <Route path="/documents-submit/:token" element={<DocumentSubmissionPage />} />
          <Route
            path="/*"
            element={
              <AppLayout>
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
                  <Route path="/clients/:id" element={<ClientDetailsPage />} />
                  <Route path="/po" element={<POPage />} />
                  <Route path="*" element={<Navigate to="/offered-candidates" replace />} />
                </Routes>
              </AppLayout>
            }
          />
        </Routes>
      </BrowserRouter>
    </HRMSProvider>
  );
};

export default App;
