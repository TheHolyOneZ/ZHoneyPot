import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/globals.css";
import "./lib/motion";
import { App, applyTheme } from "./App";
import { initHomeDir } from "./lib/format";
import type { Theme } from "./lib/types";

applyTheme((localStorage.getItem("zhp-theme") as Theme | null) ?? "dark");

initHomeDir().finally(() => {
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
});
