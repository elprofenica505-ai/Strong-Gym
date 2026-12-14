import { readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
const root = fileURLToPath(new URL("../../src/", import.meta.url));
const dataUrl = (code) =>
  `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;

// Compila los componentes reales; sólo sustituye fronteras externas de Next/datos/contexto.
// No requiere claves, navegador ni servidor de producción.
export function createLoader(overrides = {}) {
  const modules = new Map();
  function load(path) {
    if (modules.has(path)) return modules.get(path);
    const compiled = ts
      .transpileModule(readFileSync(path, "utf8"), {
        fileName: path,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
          jsx: ts.JsxEmit.ReactJSX,
        },
      })
      .outputText.replace(/import "([^"]+)";/g, (_, name) => {
        const url =
          name in overrides
            ? dataUrl(overrides[name])
            : import.meta.resolve(name);
        return `import ${JSON.stringify(url)};`;
      })
      .replace(/from "([^"]+)"/g, (_, name) => {
        if (name in overrides)
          return `from ${JSON.stringify(dataUrl(overrides[name]))}`;
        if (name.startsWith("@/") || name.startsWith(".")) {
          const base = name.startsWith("@/")
            ? resolve(root, name.slice(2))
            : resolve(dirname(path), name);
          // Imports may already carry a .ts/.tsx extension. Keep that exact
          // path first, then fall back to TypeScript's extensionless resolution.
          const file = [base, base + ".ts", base + ".tsx", base + "/index.ts"].find(
            (candidate) => {
              try {
                return statSync(candidate).isFile();
              } catch {
                return false;
              }
            },
          );
          if (!file) throw new Error(`No se pudo resolver ${name}`);
          return `from ${JSON.stringify(load(file))}`;
        }
        return `from ${JSON.stringify(import.meta.resolve(name.startsWith("next/") ? name + ".js" : name))}`;
      });
    const url = dataUrl(compiled);
    modules.set(path, url);
    return url;
  }
  return async (path) => import(load(resolve(root, path)));
}
