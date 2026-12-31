import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { LandingPage } from './pages/LandingPage';
import { hasVisitedApp, rememberAppVisit } from './lib/appVisit';

const App = lazy(() => import('./App').then(module => ({ default: module.App })));
function AppRoute() {
  useEffect(() => { rememberAppVisit(); document.title = 'tabitomo · Translate'; }, []);
  return <Suspense fallback={<div className="route-loading" role="status">Opening tabitomo…</div>}><App /></Suspense>;
}
function HomeRoute() { return hasVisitedApp() ? <Navigate to="/app" replace /> : <LandingPage />; }

export function AppRouter() {
  return <BrowserRouter><Routes>
    <Route path="/" element={<HomeRoute />} />
    <Route path="/welcome" element={<LandingPage />} />
    <Route path="/app/*" element={<AppRoute />} />
    <Route path="*" element={<main className="route-loading"><h1>Page not found</h1><a href="/welcome">Back to tabitomo</a></main>} />
  </Routes></BrowserRouter>;
}
