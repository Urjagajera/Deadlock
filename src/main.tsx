import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { Landing } from "./pages/Landing.tsx";
import { BoardPage } from "./pages/BoardPage.tsx";
import { AccountPage, AuthPage } from "./auth.tsx";
import "@fontsource-variable/outfit";
import "./styles.css";
import { initDisplayZone } from "./zone.tsx";

initDisplayZone();

function NotFound() {
  return (
    <main className="page narrow">
      <h1>Nothing here</h1>
      <p>
        <Link to="/">Back to Deadlock</Link>
      </p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/b/:boardId" element={<BoardPage mode="edit" />} />
        <Route path="/s/:slug" element={<BoardPage mode="share" />} />
        <Route path="/signin" element={<AuthPage mode="signin" />} />
        <Route path="/signup" element={<AuthPage mode="signup" />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
