/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { ManagerApprovalProvider } from './context/ManagerApprovalContext';
import AppLayout from './components/AppLayout';
import ManagerLayout from './components/manager/ManagerLayout';
import Login from './screens/Login';
import ForgotPassword from './screens/auth/ForgotPassword';
import BiometricSetup from './screens/auth/BiometricSetup';
import Dashboard from './screens/Dashboard';
import Attendance from './screens/Attendance';
import Schedule from './screens/Schedule';
import Requests from './screens/Requests';
import Profile from './screens/Profile';
import Notifications from './screens/Notifications';
import Payslip from './screens/Payslip';
import Timesheet from './screens/Timesheet';
import ManagerWorkspaceHub from './screens/manager/ManagerWorkspaceHub';
import ManagerTicketList from './screens/manager/ManagerTicketList';
import ManagerTicketDetail from './screens/manager/ManagerTicketDetail';
import { APP_BUILD_ID } from './buildInfo';

function StaticBuildMarker() {
  return (
    <div className="fixed bottom-1 right-1.5 z-[99999] pointer-events-none select-none text-[9px] font-mono font-medium tracking-tight text-slate-600/90 bg-white/80 backdrop-blur-xs px-1.5 py-0.5 rounded border border-slate-300/80 shadow-xs">
      {APP_BUILD_ID}
    </div>
  );
}

export default function App() {
  return (
    <div className="bg-slate-200 h-screen max-h-screen w-screen overflow-hidden flex items-center justify-center">
      <AppProvider>
        <ManagerApprovalProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/setup-biometric" element={<BiometricSetup />} />
              <Route path="/notifications" element={<Notifications />} />

              {/* Existing Employee Workspace — 100% preserved */}
              <Route path="/" element={<AppLayout />}>
                <Route index element={<Dashboard />} />
                <Route path="schedule" element={<Schedule />} />
                <Route path="attendance" element={<Attendance />} />
                <Route path="timesheet" element={<Timesheet />} />
                <Route path="requests" element={<Requests />} />
                <Route path="payslip" element={<Payslip />} />
                <Route path="profile" element={<Profile />} />
              </Route>

              {/* Isolated Manager Workspace — RBAC guarded inside ManagerLayout */}
              <Route path="/manager" element={<ManagerLayout />}>
                <Route index element={<ManagerWorkspaceHub />} />
                <Route path="approvals/tickets" element={<ManagerTicketList />} />
                <Route path="approvals/tickets/:ticketId" element={<ManagerTicketDetail />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </ManagerApprovalProvider>
      </AppProvider>

      {/* Static Build Fingerprint */}
      <StaticBuildMarker />
    </div>
  );
}
