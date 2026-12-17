import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { EmailSignIn } from "./EmailSignIn";
import "./styles.css";
import { applyTextSize, readTextSize } from "./textSize";
import { applyTheme, readTheme } from "./theme";

// Set the saved text size and colors before the first render so the page does not jump.
applyTextSize(readTextSize());
applyTheme(readTheme());

const el = document.getElementById("root");
if (el) createRoot(el).render(<StrictMode><EmailSignIn><App /></EmailSignIn></StrictMode>);
