import { useLayoutEffect } from 'react';
import PassTickets from './PassTickets';
import TicketDesignAdmin from './TicketDesign';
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
import MainStageAdmin from './MainStage';
import HomepageAdmin from './Homepage';
import VenueAdmin from './Venue';
import EventModeAdmin from './EventMode';
import { TempEventEditor, TempEventRegistrations } from './TempEvents';
import AdsHub from './AdsHub';
import SecurityAdmin from './Security';
import RegistrationFormAdmin from './RegistrationForm';
import Overview from './Overview';
import Messages from './Messages';
import GuestsAdmin from './Guests';
import StartupsAdmin from './Startups';
import { useAdminSite } from './adminSite';
import Registrations from './Registrations';
import VirtualAdmin from './Virtual';

/** One Registrations page: it lists the people of whichever website is live. */
function LiveRegistrations() {
  const { key } = useAdminSite();
  return key === 'summit' || key === 'normal' ? <Registrations /> : <TempEventRegistrations eventId={key} />;
}

export default function AdminApp() {
  // The admin area keeps its light theme; the public site is dark.
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = 'admin';
    return () => { delete document.documentElement.dataset.theme; };
  }, []);
  return (
    <AuthProvider>
      <Routes>
        <Route path="login" element={<AdminLogin />} />
        <Route path="forgot-password" element={<ForgotPassword />} />
        <Route path="reset-password" element={<ResetPassword />} />
        <Route path="dashboard" element={<AdminLayout />}>
          <Route index element={<Overview />} />
          <Route path="registrations" element={<LiveRegistrations />} />
          <Route path="messages" element={<Messages />} />
          <Route path="guests" element={<GuestsAdmin />} />
          <Route path="startups" element={<StartupsAdmin />} />
          <Route path="speakers" element={<SpeakersAdmin />} />
          <Route path="partners" element={<PartnersAdmin />} />
          {(['stage', 'rooms', 'startup', 'price', 'news'] as const).map((s) => <Route key={s} path={`lobby-${s}`} element={<LobbyAdmin key={s} section={s} />} />)}
          <Route path="main-stage" element={<MainStageAdmin />} />
          <Route path="homepage" element={<HomepageAdmin />} />
          <Route path="3d-design" element={<VenueAdmin />} />
          <Route path="event-mode" element={<EventModeAdmin />} />
          <Route path="event-mode/events/:id" element={<TempEventEditor />} />
          <Route path="event-mode/events/:id/registrations" element={<TempEventRegistrations />} />
          <Route path="registration-form" element={<RegistrationFormAdmin />} />
          <Route path="ads" element={<AdsHub />} />
          {/* Older addresses open the matching tab of the same section. */}
          <Route path="ad-schedule" element={<AdsHub key="schedule" tab="schedule" />} />
          <Route path="ad-analytics" element={<AdsHub key="analytics" tab="analytics" />} />
          <Route path="ad-history" element={<AdsHub key="history" tab="history" />} />
          <Route path="event" element={<EventAdmin />} />
          <Route path="event-time" element={<EventTimeAdmin />} />
          <Route path="experience" element={<ExperienceAdmin />} />
          <Route path="virtual" element={<VirtualAdmin />} />
          <Route path="legal" element={<LegalAdmin />} />
          <Route path="tickets" element={<PassTickets />} />
          <Route path="tickets/other" element={<TicketsAdmin />} />
          <Route path="tickets/security" element={<SecurityAdmin />} />
          <Route path="tickets/design" element={<TicketDesignAdmin />} />
          <Route path="reports" element={<Reports />} />
          <Route path="activity" element={<ActivityAdmin />} />
        </Route>
        <Route path="*" element={<Navigate to="/admin/login" replace />} />
      </Routes>
    </AuthProvider>
  );
}
