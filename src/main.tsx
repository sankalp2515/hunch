import "@fontsource-variable/newsreader";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const App = lazy(() => import("./App").then((m) => ({ default: m.App })));
const Landing = lazy(() => import("./landing/Landing").then((m) => ({ default: m.Landing })));

// Old links (/#sample, /#<saved hunt>) open the app, as they did before the landing page existed.
const path = location.pathname.replace(/\/+$/, "") || "/";
if (path === "/" && location.hash.length > 1) history.replaceState(null, "", `/hunt${location.search}${location.hash}`);
const inApp = location.pathname.replace(/\/+$/, "") === "/hunt";
document.documentElement.dataset.route = inApp ? "hunt" : "landing";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Suspense fallback={null}>{inApp ? <App /> : <Landing />}</Suspense>
  </StrictMode>,
);
