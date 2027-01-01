import { installDesignTheme } from './designTheme';
import './index.css';
import { createRoot } from "react-dom/client";
import { AppRouter } from './AppRouter';
import { installLocale } from './locale';

installDesignTheme();

const root = document.getElementById("root");
if (root) void installLocale().then(() => createRoot(root).render(<AppRouter />));
