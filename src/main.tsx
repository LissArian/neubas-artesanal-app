import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { FirebaseErrorBoundary } from "./components/FirebaseErrorBoundary";
import "./index.css";

// Tier-1 Google Maps Platform quota defense (Demo Key)
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
};
const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(" ");
  if (
    msg.includes("OverQuotaMapError") ||
    msg.includes("QuotaExceededError")
  ) {
    window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
  }
};

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // ignore registration error in restricted preview iframes
    });
  });
}

createRoot(document.getElementById("root")!).render(
  <FirebaseErrorBoundary>
    <App />
  </FirebaseErrorBoundary>
);
