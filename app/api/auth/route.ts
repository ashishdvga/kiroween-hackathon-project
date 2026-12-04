// OAuth start route for Decap CMS on Vercel (Requirement 204.1, 204.4, 204.6, 204.8).
import { missingEnv, newState } from "@/lib/oauth";

export async function GET(request: Request): Promise<Response> {
  const missing = missingEnv(process.env);
  if (missing) {
    return new Response(`Missing environment variable: ${missing}`, {
      status: 500,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  const origin = new URL(request.url).origin;
  const state = newState();

  const authorize = new URL("https://github.com/login/oauth/authorize");
  authorize.searchParams.set("client_id", process.env.GITHUB_OAUTH_CLIENT_ID!);
  authorize.searchParams.set("redirect_uri", `${origin}/api/auth/callback`);
  authorize.searchParams.set("scope", "repo");
  authorize.searchParams.set("state", state);

  const headers = new Headers({
    Location: authorize.toString(),
    "Cache-Control": "no-store",
  });
  headers.append(
    "Set-Cookie",
    `oauth_state=${state}; Path=/api/auth; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
  );
  return new Response(null, { status: 302, headers });
}
