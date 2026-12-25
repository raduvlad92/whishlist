import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../styles.css";
import { App } from "./App.tsx";

const publicId = location.pathname.split("/")[2] ?? "";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App publicId={publicId} />
  </StrictMode>,
);
