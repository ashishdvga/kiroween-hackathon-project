// OAuth callback route for Decap CMS on Vercel (Requirement 204.3 to 204.10).
// Never log the code, token or client secret.
import {
  formatDecapMessage,
  missingEnv,
  renderCallbackHtml,
  statesMatch,
} from "@/lib/oauth";

const CLEAR_COOKIE =
  "oauth_state=; Path=/api/auth; Max-Age=0; HttpOnly; Secure; SameSite=Lax";

function respond(body: string, status: number, contentType: string): Response {
  const headers = new Headers({
    "Content-Type": contentType,
    "Cache-Control": "no-store",
  });
  headers.append("Set-Cookie", CLEAR_COOKIE);
  return new Response(body, { status, headers });
}

function html(message: string, origin: string): Response {
  return respond(
    renderCallbackHtml(message, origin),
    200,
    "text/html; charset=utf-8",
  );
}

function text(body: string, status: number): Response {
  return respond(body, status, "text/plain; charset=utf-8");
}

function cookieValue(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return undefined;
}

export async function GET(request: Request): Promise<Response> {
  const missing = missingEnv(process.env);
  if (missing) return text(`Missing environment variable: ${missing}`, 500);

  const url = new URL(request.url);
  const origin = url.origin;

  if (!statesMatch(cookieValue(request, "oauth_state"), url.searchParams.get("state"))) {
    return text("Invalid state", 400);
  }

  const githubError = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  if (githubError || !code) {
    return html(
      formatDecapMessage({
        error: githubError ? githubError.slice(0, 200) : "Missing authorization code",
      }),
      origin,
    );
  }

  let token: string | undefined;
  try {
    const res = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: process.env.GITHUB_OAUTH_CLIENT_ID,
        client_secret: process.env.GITHUB_OAUTH_CLIENT_SECRET,
        code,
        redirect_uri: `${origin}/api/auth/callback`,
      }),
      cache: "no-store",
    });
    const data: unknown = await res.json();
    if (data && typeof data === "object" && "access_token" in data) {
      const value = (data as { access_token: unknown }).access_token;
      if (typeof value === "string" && value !== "") token = value;
    }
  } catch {
    token = undefined;
  }

  if (!token) {
    return html(
      formatDecapMessage({ error: "GitHub did not return an access token" }),
      origin,
    );
  }
  return html(formatDecapMessage({ token }), origin);
}
