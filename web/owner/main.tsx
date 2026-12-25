import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "../styles.css";
import { drawInLanguage } from "../ui/language.ts";
import { App } from "./App.tsx";
import { AuthProvider } from "./auth.tsx";

const root = createRoot(document.getElementById("root")!);
drawInLanguage(() =>
  root.render(
    <StrictMode>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </StrictMode>,
  ),
);
