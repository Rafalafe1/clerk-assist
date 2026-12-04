import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";
import { applyTextSize, readTextSize } from "./textSize";

// Set the saved text size before the first render so the page does not jump.
applyTextSize(readTextSize());

const el = document.getElementById("root");
if (el) createRoot(el).render(<StrictMode><App /></StrictMode>);
