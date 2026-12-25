import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../styles.css";
import { App } from "./App.tsx";
import { MyGifts } from "./MyGifts.tsx";

const publicId = location.pathname.split("/")[2] ?? "";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {location.pathname === "/my-gifts" ? <MyGifts /> : <App publicId={publicId} />}
  </StrictMode>,
);
