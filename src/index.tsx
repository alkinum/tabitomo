import { installDesignTheme } from './designTheme';
import './index.css';
import { createRoot } from "react-dom/client";
import { AppRouter } from './AppRouter';

installDesignTheme();

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(<AppRouter />);
}
