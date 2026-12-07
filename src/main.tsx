import ReactDOM from "react-dom/client";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@xterm/xterm/css/xterm.css";
import "./styles.css";
import { App } from "./App";

// No StrictMode: its double-mounted effects would create and destroy native
// browser webviews and terminal processes twice in development.
ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
