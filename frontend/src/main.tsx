import { MotionConfig } from 'framer-motion';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { Spinner } from './components/ui';
import { EventProvider } from './context/EventContext';
import { ParticipantProvider } from './context/ParticipantContext';
import PublicLayout from './layouts/PublicLayout';
import BookingPage from './pages/BookingPage';
import Experience from './pages/Experience';
import GuestRoom from './pages/GuestRoom';
import Home from './pages/Home';
import LegalPage from './pages/LegalPage';
import LobbyRooms from './pages/LobbyRooms';
import Login from './pages/Login';
import SpeakerPage from './pages/SpeakerPage';
import VirtualRooms from './pages/VirtualRooms';
import './index.css';

// The admin area is a separate chunk that public visitors never download.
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
                <Route path="login" element={<Login />} />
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
