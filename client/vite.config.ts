import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    // Requests to /api go to our Hono server, so the browser sees one origin.
    proxy: { "/api": "http://127.0.0.1:3001" },
  },
});
