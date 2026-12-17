import PassTickets from './PassTickets';
import ExperienceAdmin from './Experience';
import EventTimeAdmin from './EventTime';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../../context/AuthContext';
import AdminLayout from '../../layouts/AdminLayout';
import { AdminLogin, ForgotPassword, ResetPassword } from './AuthPages';
import { EventAdmin, SpeakersAdmin, TicketsAdmin } from './Content';
import { ActivityAdmin, Reports } from './Operations';
import LegalAdmin from './Legal';
import PartnersAdmin from './Partners';
import LobbyAdmin from './Lobby';
import Overview from './Overview';
import Registrations from './Registrations';
import VirtualAdmin from './Virtual';

export default function AdminApp() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="login" element={<AdminLogin />} />
        <Route path="forgot-password" element={<ForgotPassword />} />
        <Route path="reset-password" element={<ResetPassword />} />
        <Route path="dashboard" element={<AdminLayout />}>
          <Route index element={<Overview />} />
          <Route path="registrations" element={<Registrations />} />
          <Route path="speakers" element={<SpeakersAdmin />} />
          <Route path="partners" element={<PartnersAdmin />} />
          {(['stage', 'rooms', 'startup', 'price', 'news'] as const).map((s) => <Route key={s} path={`lobby-${s}`} element={<LobbyAdmin key={s} section={s} />} />)}
          <Route path="event" element={<EventAdmin />} />
          <Route path="event-time" element={<EventTimeAdmin />} />
          <Route path="experience" element={<ExperienceAdmin />} />
          <Route path="virtual" element={<VirtualAdmin />} />
          <Route path="legal" element={<LegalAdmin />} />
          <Route path="tickets" element={<PassTickets />} />
          <Route path="tickets/other" element={<TicketsAdmin />} />
          <Route path="reports" element={<Reports />} />
          <Route path="activity" element={<ActivityAdmin />} />
        </Route>
        <Route path="*" element={<Navigate to="/admin/login" replace />} />
      </Routes>
    </AuthProvider>
  );
}
