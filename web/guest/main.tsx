import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../styles.css";
import { drawInLanguage } from "../ui/language.ts";
import { App } from "./App.tsx";
import { Boundary } from "./Boundary.tsx";
import { MyGifts } from "./MyGifts.tsx";

const publicId = location.pathname.split("/")[2] ?? "";

const root = createRoot(document.getElementById("root")!);
drawInLanguage(() =>
  root.render(
    <StrictMode>
      <Boundary>
        {location.pathname === "/my-gifts" ? <MyGifts /> : <App publicId={publicId} />}
      </Boundary>
    </StrictMode>,
  ),
);
