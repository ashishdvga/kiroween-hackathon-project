// Pure helpers for the Decap GitHub OAuth handler (Requirement 204).
// Nothing here reads process.env; callers pass values in.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const REQUIRED_ENV = [
  "GITHUB_OAUTH_CLIENT_ID",
  "GITHUB_OAUTH_CLIENT_SECRET",
] as const;

/** Returns the NAME of the first missing or empty variable, never a value (204.4, 204.8). */
export function missingEnv(
  env: Record<string, string | undefined>,
): string | null {
  for (const name of REQUIRED_ENV) {
    const value = env[name];
    if (typeof value !== "string" || value.trim() === "") return name;
  }
  return null;
}

/** 32 random bytes, hex encoded (64 chars) (204.6). */
export function newState(): string {
  return randomBytes(32).toString("hex");
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * Constant-time equality. Both values are hashed first, so the buffers passed to
 * timingSafeEqual always have equal length and the check does not leak length.
 * Returns false for missing or empty values. Never throws (204.7).
 */
export function statesMatch(
  cookieState: string | undefined | null,
  queryState: string | undefined | null,
): boolean {
  try {
    if (typeof cookieState !== "string" || typeof queryState !== "string") {
      return false;
    }
    if (cookieState === "" || queryState === "") return false;
    return timingSafeEqual(digest(cookieState), digest(queryState));
  } catch {
    return false;
  }
}

export type DecapResult = { token: string } | { error: string };

/**
 * Decap's message format:
 *   authorization:github:success:{"token":"...","provider":"github"}
 *   authorization:github:error:{"message":"..."}
 */
export function formatDecapMessage(result: DecapResult): string {
  if ("token" in result) {
    return `authorization:github:success:${JSON.stringify({
      token: result.token,
      provider: "github",
    })}`;
  }
  return `authorization:github:error:${JSON.stringify({
    message: result.error,
  })}`;
}

/** JSON for embedding inside an inline <script>: no `<`, `>`, `&` or line separators. */
function scriptJson(value: string): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * HTML for the OAuth callback popup (204.3, 204.9, 204.10).
 * Handshake: post "authorizing:github" (carries no secret), wait for Decap's reply,
 * then post the final message only if the reply came from the deployment origin,
 * and only to that origin. The wildcard target is never used for the final message.
 */
export function renderCallbackHtml(message: string, origin: string): string {
  const msg = scriptJson(message);
  const org = scriptJson(origin);
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Authorizing</title></head>
<body>
<p>Authorizing&hellip;</p>
<script>
(function () {
  var message = ${msg};
  var origin = ${org};
  var opener = window.opener;
  if (!opener) { return; }
  function receive(e) {
    if (e.origin !== origin) { return; }
    window.removeEventListener("message", receive, false);
    opener.postMessage(message, origin);
    window.close();
  }
  window.addEventListener("message", receive, false);
  opener.postMessage("authorizing:github", "*");
})();
</script>
</body>
</html>
`;
}
