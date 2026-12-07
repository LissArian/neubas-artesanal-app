import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { FirebaseErrorBoundary } from "./components/FirebaseErrorBoundary";
import "./index.css";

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
