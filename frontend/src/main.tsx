import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { LucideProvider } from "lucide-react";
import "@fontsource-variable/onest";
import "./lib/appearance";
import App from "./App";
import "./styles/tokens.css";
import "./styles/base.css";
import "./components/controls/controls.css";
import { LanguageProvider } from "./i18n";
import { SessionProvider } from "./components/Session";
import { MotionPreferences } from "./components/MotionPreferences";
// Every page opens at the top, as the router's scroll-to-top did on reload.
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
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
