import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // `host: true` lets phones on the same Wi-Fi open the lobby.
  server: { port: 5173, strictPort: true, host: true },
});
