import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { resolve, relative, sep } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vitest/config";

const rootDirectory = process.cwd();
const outputDirectory = resolve(rootDirectory, "dist");
const packageVersion = JSON.parse(
  readFileSync(resolve(rootDirectory, "package.json"), "utf8"),
).version as string;

function listFiles(directory: string): string[] {
  if (!existsSync(directory)) return [];

  return readdirSync(directory).flatMap((entry) => {
    const absolutePath = resolve(directory, entry);
    return statSync(absolutePath).isDirectory() ? listFiles(absolutePath) : [absolutePath];
  });
}

function contentSecurityPolicy(command: "serve" | "build"): string {
  const scripts = command === "serve" ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'";
  const connections = command === "serve" ? "connect-src 'self' ws: wss:" : "connect-src 'self'";
  const styles = command === "serve" ? "style-src 'self' 'unsafe-inline'" : "style-src 'self'";

  return [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "form-action 'self'",
    scripts,
    styles,
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self'",
    command === "serve" ? connections : "connect-src 'none'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "frame-src 'none'",
  ].join("; ");
}

function responseSecurityHeaders(command: "serve" | "build"): Record<string, string> {
  // The document also receives the stricter meta policy (`connect-src 'none'`).
  // The HTTP header permits same-origin fetches so the service worker itself can
  // populate the fixed app-shell cache during installation.
  const policy = command === "build"
    ? contentSecurityPolicy(command).replace("connect-src 'none'", "connect-src 'self'")
    : contentSecurityPolicy(command);
  return {
    "Content-Security-Policy": `${policy}; frame-ancestors 'none'`,
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  };
}

function htmlSecurityPlugin(command: "serve" | "build"): Plugin {
  return {
    name: "letters-to-faraway-html-security",
    enforce: "pre",
    transformIndexHtml(html) {
      // Vite's React refresh bootstrap is inline in development. Production keeps
      // script-src strict and should mirror this policy in the host's HTTP headers.
      return html.replace("__APP_CSP__", contentSecurityPolicy(command));
    },
  };
}

function pwaPrecachePlugin(): Plugin {
  return {
    name: "letters-to-faraway-pwa-precache",
    apply: "build",
    closeBundle() {
      const serviceWorkerSourcePath = resolve(rootDirectory, "public/sw.js");
      const serviceWorkerOutputPath = resolve(outputDirectory, "sw.js");
      const builtPaths = listFiles(outputDirectory)
        .filter((file) => {
          const outputPath = relative(outputDirectory, file).split(sep).join("/");
          return outputPath !== "sw.js" && !outputPath.endsWith(".map");
        })
        .sort();
      const builtFiles = builtPaths.map((file) =>
        relative(outputDirectory, file).split(sep).join("/"),
      );

      const appShell = Array.from(new Set(["/", ...builtFiles.map((file) => `/${file}`)]));
      const cacheHash = createHash("sha256").update(appShell.join("\n"));
      for (const file of builtPaths) cacheHash.update(readFileSync(file));
      const cacheVersion = cacheHash.digest("hex").slice(0, 12);
      const source = readFileSync(serviceWorkerSourcePath, "utf8");
      const injected = source
        .replace("self.__PRECACHE_MANIFEST__", JSON.stringify(appShell))
        .replace("__CACHE_VERSION__", cacheVersion);

      if (injected === source) {
        throw new Error("Service worker precache placeholders were not found.");
      }

      writeFileSync(serviceWorkerOutputPath, injected);
    },
  };
}

export default defineConfig(({ command }) => ({
  define: {
    __APP_VERSION__: JSON.stringify(packageVersion),
  },
  plugins: [react(), htmlSecurityPlugin(command), pwaPrecachePlugin()],
  build: {
    outDir: "dist",
    sourcemap: false,
    target: "es2022",
  },
  server: {
    host: "127.0.0.1",
    strictPort: true,
    headers: responseSecurityHeaders("serve"),
  },
  preview: {
    host: "127.0.0.1",
    strictPort: true,
    headers: responseSecurityHeaders("build"),
  },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    globals: true,
    setupFiles: ["@testing-library/jest-dom/vitest"],
    css: true,
    restoreMocks: true,
    clearMocks: true,
  },
}));
