import { setSharingConsentHandler } from '../packages/tabitomo-core/src/privacy';
import { installDesignTheme } from './designTheme';
import './index.css';
import { createRoot } from "react-dom/client";
import { AppRouter } from './AppRouter';

installDesignTheme();
setSharingConsentHandler(async (request) => window.confirm(request.message));

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(<AppRouter />);
}
