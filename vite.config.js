import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" makes the built site work from any path or static host.
export default defineConfig({
  base: "./",
  plugins: [react()],
});
