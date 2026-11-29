/**
 * Node module resolve hook for running TypeScript scripts without extra
 * dependencies (Node 22.18+ strips types natively). Maps the "@/" alias from
 * tsconfig.json to the project root and adds missing ".ts" extensions.
 */
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function withExt(file) {
  for (const candidate of [file, `${file}.ts`, path.join(file, "index.ts")]) {
    if (path.extname(candidate) && existsSync(candidate)) return candidate;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  let target = null;
  if (specifier.startsWith("@/")) {
    target = withExt(path.join(root, specifier.slice(2)));
  } else if (
    specifier.startsWith(".") &&
    context.parentURL?.startsWith("file:")
  ) {
    const parent = path.dirname(fileURLToPath(context.parentURL));
    target = withExt(path.resolve(parent, specifier));
  }
  if (target) {
    return nextResolve(pathToFileURL(target).href, context);
  }
  return nextResolve(specifier, context);
}
