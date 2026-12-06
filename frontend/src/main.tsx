import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { LucideProvider } from "lucide-react";
import "@fontsource-variable/onest";
import "@fontsource-variable/space-grotesk";
import "@fontsource/ibm-plex-mono/400.css";
import App from "./App";
import "./styles/base.css";
import "./styles/layout-fixes.css";
import "./styles/control-motion.css";
import "./styles/input-focus.css";
import "./styles/icon-tiles.css";
import "./i18n/localization.css";
import { LanguageProvider } from "./i18n";
import { SessionProvider } from "./components/Session";
import { MotionPreferences } from "./components/MotionPreferences";
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <LucideProvider size={16} strokeWidth={1.75}>
      <LanguageProvider>
        <BrowserRouter basename={import.meta.env.DEV ? "" : "/app"}>
          <MotionPreferences>
            <SessionProvider>
              <App />
            </SessionProvider>
          </MotionPreferences>
        </BrowserRouter>
      </LanguageProvider>
    </LucideProvider>
  </React.StrictMode>,
);
