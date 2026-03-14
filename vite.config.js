import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import compression from "vite-plugin-compression";
import { visualizer } from "rollup-plugin-visualizer";

export default defineConfig(({ mode }) => {
  const isProd = mode === "production";
  const analyze = process.env.ANALYZE === "true";

  return {
    plugins: [
      svelte({
        compilerOptions: {
          dev: !isProd,
        },
      }),
      compression({
        algorithm: "gzip",
        ext: ".gz",
        threshold: 1024,
      }),
      compression({
        algorithm: "brotliCompress",
        ext: ".br",
        threshold: 1024,
      }),
      analyze &&
        visualizer({
          filename: "dist/stats.html",
          gzipSize: true,
          brotliSize: true,
          open: false,
        }),
    ].filter(Boolean),
    build: {
      target: "es2020",
      cssTarget: "es2020",
      sourcemap: false,
      reportCompressedSize: true,
      assetsInlineLimit: 1024,
      minify: "esbuild",
      chunkSizeWarningLimit: 350,
      rollupOptions: {
        output: {
          entryFileNames: "assets/[name]-[hash].js",
          chunkFileNames: "assets/[name]-[hash].js",
          assetFileNames: "assets/[name]-[hash][extname]",
          manualChunks(id) {
            if (!id.includes("node_modules")) return undefined;
            if (id.includes("firebase")) return "firebase";
            if (id.includes("@iconify")) return "iconify";
            if (id.includes("svelte")) return "svelte";
            return "vendor";
          },
        },
      },
    },
    optimizeDeps: {
      include: ["firebase/app", "firebase/auth", "firebase/database", "firebase/app-check"],
    },
    server: {
      port: 1710,
      strictPort: true,
      open: false,
    },
    preview: {
      port: 1710,
      strictPort: true,
      open: false,
    },
  };
});
