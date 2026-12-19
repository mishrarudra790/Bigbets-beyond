import { MotionConfig } from 'framer-motion';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { Spinner } from './components/ui';
import { EventProvider } from './context/EventContext';
import { ParticipantProvider } from './context/ParticipantContext';
import PublicLayout from './layouts/PublicLayout';
import Home from './pages/Home';
import Login from './pages/Login';
import './index.css';

// The admin area is a separate chunk that public visitors never download.
// Secondary pages load on demand, so the homepage ships only what it shows.
const BookingPage = lazy(() => import('./pages/BookingPage'));
const Experience = lazy(() => import('./pages/Experience'));
const GuestRoom = lazy(() => import('./pages/GuestRoom'));
const LegalPage = lazy(() => import('./pages/LegalPage'));
const LobbyRooms = lazy(() => import('./pages/LobbyRooms'));
const SpeakerPage = lazy(() => import('./pages/SpeakerPage'));
const VirtualRooms = lazy(() => import('./pages/VirtualRooms'));
const ForgotPassword = lazy(() => import('./pages/PasswordPages').then((m) => ({ default: m.ForgotPassword })));
const ResetPassword = lazy(() => import('./pages/PasswordPages').then((m) => ({ default: m.ResetPassword })));
const VerifyEmail = lazy(() => import('./pages/PasswordPages').then((m) => ({ default: m.VerifyEmail })));
const ScanInvite = lazy(() => import('./pages/ScanInvite'));
const Register = lazy(() => import('./pages/Register')); // keeps the phone-number library out of the first page load
const Invite = lazy(() => import('./pages/Invite'));
const GuestJoin = lazy(() => import('./pages/GuestJoin'));
const AdminApp = lazy(() => import('./pages/admin/AdminApp'));

const NotFound = () => (
  <div className="container-x py-24 text-center">
    <h1 className="h-section">Page not found</h1>
    <Link to="/" className="btn-primary mt-6">Go home</Link>
  </div>
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <MotionConfig reducedMotion="user">
        <EventProvider>
         <ParticipantProvider>
          <Suspense fallback={<Spinner />}>
            <Routes>
              <Route element={<PublicLayout />}>
                <Route index element={<Home />} />
                <Route path="register" element={<Register />} />
                <Route path="scan" element={<ScanInvite />} />
                <Route path="login" element={<Login />} />
                <Route path="forgot-password" element={<ForgotPassword />} />
                <Route path="reset-password" element={<ResetPassword />} />
                <Route path="verify-email" element={<VerifyEmail />} />
                <Route path="terms" element={<LegalPage key="terms" type="terms" />} />
                <Route path="privacy" element={<LegalPage key="privacy" type="privacy" />} />
                <Route path="refund-policy" element={<LegalPage key="refund" type="refund" />} />
                <Route path="disclaimer" element={<LegalPage key="disclaimer" type="disclaimer" />} />
                <Route path="speakers/:id" element={<SpeakerPage />} />
                <Route path="guest/join" element={<GuestJoin />} />
                <Route path="guest/room/:id" element={<GuestRoom />} />
                <Route path="lobby/rooms" element={<LobbyRooms />} />
                <Route path="virtual-rooms" element={<VirtualRooms />} />
                <Route path="experience/:key" element={<Experience />} />
                <Route path="invite/:tier" element={<Invite />} />
                <Route path="booking/:id" element={<BookingPage />} />
                <Route path="*" element={<NotFound />} />
              </Route>
              <Route path="admin/*" element={<AdminApp />} />
            </Routes>
          </Suspense>
         </ParticipantProvider>
        </EventProvider>
      </MotionConfig>
    </BrowserRouter>
  </StrictMode>,
);
