import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../styles.css";
import { drawInLanguage } from "../ui/language.ts";
import { Privacy } from "./Privacy.tsx";

const root = createRoot(document.getElementById("root")!);
drawInLanguage(() =>
  root.render(
    <StrictMode>
      <Privacy />
    </StrictMode>,
  ),
);
