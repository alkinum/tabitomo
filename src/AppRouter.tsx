import { t } from '../packages/tabitomo-core/src/i18n';
import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { LandingPage } from './pages/LandingPage';
import { useLocale } from './locale';
import { hasVisitedApp, rememberAppVisit } from './lib/appVisit';

const App = lazy(() => import('./App').then(module => ({ default: module.App })));
function AppRoute() {
  useEffect(() => { rememberAppVisit(); }, []);
  return <Suspense fallback={<div className="route-loading" role="status">{t('Opening tabitomo…')}</div>}><App /></Suspense>;
}
function HomeRoute() { return hasVisitedApp() ? <Navigate to="/app" replace /> : <LandingPage />; }

export function AppRouter() {
  // Nothing below is memoized, so a language change re-renders every screen in place.
  useLocale();
  return <BrowserRouter><Routes>
    <Route path="/" element={<HomeRoute />} />
    <Route path="/welcome" element={<LandingPage />} />
    <Route path="/app/*" element={<AppRoute />} />
    <Route path="*" element={<main className="route-loading"><h1>{t('Page not found')}</h1><a href="/welcome">{t('Back to tabitomo')}</a></main>} />
  </Routes></BrowserRouter>;
}
