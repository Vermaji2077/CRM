import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { CrmStoreProvider } from './context/CrmStoreContext';
import { LanguageProvider } from './context/LanguageContext';
import { AppLayout } from './components/layout/AppLayout';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { RouteProgressBar, RouteLoadingFallback } from './components/common/RouteProgressBar';
import { pageLoaders } from './utils/routePrefetch';

const Login = lazy(() => pageLoaders.login().then((m) => ({ default: m.Login })));
const AdminPanel = lazy(() => pageLoaders.admin().then((m) => ({ default: m.AdminPanel })));
const Dashboard = lazy(() => pageLoaders.dashboard().then((m) => ({ default: m.Dashboard })));
const Leads = lazy(() => pageLoaders.leads().then((m) => ({ default: m.Leads })));
const Contacts = lazy(() => pageLoaders.contacts().then((m) => ({ default: m.Contacts })));
const Companies = lazy(() => pageLoaders.companies().then((m) => ({ default: m.Companies })));
const Deals = lazy(() => pageLoaders.deals().then((m) => ({ default: m.Deals })));
const Tasks = lazy(() => pageLoaders.tasks().then((m) => ({ default: m.Tasks })));
const Activities = lazy(() => pageLoaders.activities().then((m) => ({ default: m.Activities })));
const Reports = lazy(() => pageLoaders.reports().then((m) => ({ default: m.Reports })));
const AiAssistant = lazy(() => pageLoaders.ai().then((m) => ({ default: m.AiAssistant })));
const Tickets = lazy(() => pageLoaders.tickets().then((m) => ({ default: m.Tickets })));
// const Marketing = lazy(() => pageLoaders.marketing().then((m) => ({ default: m.Marketing })));
const KnowledgeBase = lazy(() => pageLoaders.knowledge().then((m) => ({ default: m.KnowledgeBase })));
// const AutomationHub = lazy(() => pageLoaders.automation().then((m) => ({ default: m.AutomationHub })));
const Settings = lazy(() => pageLoaders.settings().then((m) => ({ default: m.Settings })));

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <ThemeProvider>
          <LanguageProvider>
            <ToastProvider>
              <AuthProvider>
                <CrmStoreProvider>
                <BrowserRouter>
                  <RouteProgressBar />
                  <Suspense fallback={<RouteLoadingFallback />}>
                    <Routes>
                      {/* Standalone Full-screen Authentication Routes */}
                      <Route path="/login" element={<Login />} />

                      {/* Authenticated CRM Application Shell */}
                      <Route
                        element={
                          <ProtectedRoute>
                            <AppLayout />
                          </ProtectedRoute>
                        }
                      >
                        <Route path="/" element={<Navigate to="/dashboard" replace />} />
                        <Route path="/dashboard" element={<Dashboard />} />
                        <Route path="/leads" element={<ProtectedRoute requiredPermission="leads.read"><Leads /></ProtectedRoute>} />
                        <Route path="/contacts" element={<ProtectedRoute requiredPermission="contacts.read"><Contacts /></ProtectedRoute>} />
                        <Route path="/companies" element={<ProtectedRoute requiredPermission="companies.read"><Companies /></ProtectedRoute>} />
                        <Route path="/deals" element={<ProtectedRoute requiredPermission="deals.read"><Deals /></ProtectedRoute>} />
                        <Route path="/tasks" element={<ProtectedRoute requiredPermission="tasks.read"><Tasks /></ProtectedRoute>} />
                        <Route path="/activities" element={<Activities />} />
                        <Route path="/reports" element={<ProtectedRoute requiredPermission="reports.read"><Reports /></ProtectedRoute>} />
                        <Route path="/tickets" element={<ProtectedRoute requiredPermission="tickets.read"><Tickets /></ProtectedRoute>} />
                        {/* <Route path="/marketing" element={<ProtectedRoute requiredPermission="campaigns.read"><Marketing /></ProtectedRoute>} /> */}
                        <Route path="/knowledge" element={<ProtectedRoute requiredPermission="kb.read"><KnowledgeBase /></ProtectedRoute>} />
                        {/* <Route
                          path="/automation"
                          element={
                            <ProtectedRoute allowedRoles={['Super Admin', 'Admin', 'Manager']}>
                              <AutomationHub />
                            </ProtectedRoute>
                          }
                        /> */}
                        <Route path="/ai-assistant" element={<AiAssistant />} />
                        <Route path="/ai" element={<Navigate to="/ai-assistant" replace />} />
                        <Route
                          path="/admin"
                          element={
                            <ProtectedRoute allowedRoles={['Super Admin', 'Admin']}>
                              <AdminPanel />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/settings"
                          element={
                            <ProtectedRoute allowedRoles={['Super Admin', 'Admin']}>
                              <Settings />
                            </ProtectedRoute>
                          }
                        />
                        <Route path="*" element={<Navigate to="/dashboard" replace />} />
                      </Route>
                    </Routes>
                  </Suspense>
                </BrowserRouter>
                </CrmStoreProvider>
              </AuthProvider>
            </ToastProvider>
          </LanguageProvider>
        </ThemeProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
