import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { LANGS } from "./lib/translations.js";
import { getLang, setLang, subscribe, startTranslator } from "./lib/i18n.js";

/* Seletor de idioma sempre visível; ao mudar, a app volta a desenhar-se no novo idioma. */
function Root() {
  const [lang, setL] = useState(getLang());
  useEffect(() => { startTranslator(); return subscribe(setL); }, []);
  return (
    <>
      <select
        data-no-tr aria-label="Language" value={lang} onChange={(e) => setLang(e.target.value)}
        style={{ position: "fixed", top: 8, right: 8, zIndex: 9999, background: "rgba(23,17,29,0.92)", color: "#FFF8F5", border: "1px solid rgba(255,248,245,0.25)", borderRadius: 8, padding: "5px 8px", fontSize: 12 }}
      >
        {LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
      </select>
      <App key={lang} />
    </>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
