import { builtinModules } from "node:module";
import { defineConfig } from "vite";

const STATIC_EXTERNALS = ["obsidian", "electron", "@codemirror", "@lezer"];
const BUILTIN_SET = new Set(
  builtinModules.flatMap((mod) => [mod, mod.startsWith("node:") ? mod.slice(5) : `node:${mod}`]),
);

function isExternal(id) {
  if (BUILTIN_SET.has(id)) return true;
  if (id.startsWith("node:") && BUILTIN_SET.has(id.slice(5))) return true;
  return STATIC_EXTERNALS.some((pkg) => id === pkg || id.startsWith(`${pkg}/`));
}

export default defineConfig(({ mode }) => {
  const prod = mode !== "development";
  return {
    publicDir: false,
    logLevel: "info",
    build: {
      lib: { entry: "src/main.ts", formats: ["cjs"], fileName: () => "main.js" },
      outDir: ".",
      emptyOutDir: false,
      copyPublicDir: false,
      target: "es2022",
      minify: prod,
      sourcemap: prod ? false : "inline",
      reportCompressedSize: false,
      watch: prod ? null : {},
      rolldownOptions: {
        external: isExternal,
        output: {
          exports: "default",
          codeSplitting: false,
          strict: true,
        },
      },
    },
  };
});
