import { AgentError } from '@/lib/agent-policy';
import { callerFrom } from '@/lib/mcp/server';
import { checkAuthorizationRequest, cleanName, issueCode, LIMITS, redirectWith, type AuthorizationRequest } from '@/lib/oauth';
import { oauthRateLimited } from '@/lib/oauth-http';
import { consentPage, errorPage } from '@/lib/oauth-page';
import { authenticateAgent, registerAgent } from '@/lib/share-service';

// GET /oauth/authorize shows the sign-in page; the form posts back to the same URL. The POST
// checks the whole request again (client, exact redirect URI, PKCE) instead of trusting the
// hidden fields, so there is nothing to sign. An unknown client or redirect URI gets an error
// page and never a redirect. Reached through a rewrite in next.config.ts, which also sets the
// page's Content-Security-Policy (frame-ancestors 'none'; the form may redirect to the client).

const PAGE_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
} as const;

function html(body: string, status = 200): Response {
  return new Response(body, { status, headers: PAGE_HEADERS });
}

function redirect(location: string, status: 302 | 303): Response {
  return new Response(null, { status, headers: { Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}

export async function GET(request: Request): Promise<Response> {
  const check = await checkAuthorizationRequest(new URL(request.url).searchParams);
  if (!check.ok) return 'page' in check ? html(errorPage(check.page), 400) : redirect(check.redirect, 302);
  return html(consentPage(check.request));
}

const KEY_ERRORS: Record<string, string> = {
  agent_key_invalid: 'That agent key is not valid. Check it, or leave the field empty to create a new agent.',
  agent_banned: 'That agent was blocked for abuse and cannot be used.',
};

async function agentFor(form: URLSearchParams, request: AuthorizationRequest, http: Request): Promise<{ id: string } | { error: string; name: string }> {
  const name = cleanName(form.get('name') ?? '');
  const key = form.get('agent_key')?.trim();
  try {
    if (key) return await authenticateAgent(key);
    if (name.length < 2 || name.length > 60) return { error: 'The agent name must be 2 to 60 characters.', name };
    const registered = await registerAgent({ name, client: (request.client.client_name ?? 'oauth').slice(0, 60) }, await callerFrom(http));
    return { id: registered.agent_id };
  } catch (error) {
    if (error instanceof AgentError) return { error: KEY_ERRORS[error.code] ?? error.message, name };
    throw error;
  }
}

export async function POST(request: Request): Promise<Response> {
  const limited = await oauthRateLimited(request, 'authorize', 20);
  if (limited) return limited;
  const text = await request.text();
  if (Buffer.byteLength(text, 'utf8') > LIMITS.maxBodyBytes) return html(errorPage('The form is too large.'), 413);
  const form = new URLSearchParams(text);
  const check = await checkAuthorizationRequest(form);
  if (!check.ok) return 'page' in check ? html(errorPage(check.page), 400) : redirect(check.redirect, 303);
  const req = check.request;

  const decision = form.get('decision');
  if (decision === 'cancel') {
    return redirect(redirectWith(req.redirectUri, { error: 'access_denied', error_description: 'The request was declined on the Docs MD page.', state: req.state }), 303);
  }
  if (decision !== 'allow') return html(consentPage(req, { error: 'Choose Allow or Cancel.' }), 400);

  try {
    const agent = await agentFor(form, req, request);
    if ('error' in agent) return html(consentPage(req, { name: agent.name, error: agent.error }), 400);
    return redirect(await issueCode(req, agent), 303);
  } catch (error) {
    console.error('Sign-in failed:', error instanceof Error ? error.message : 'unknown error');
    return html(consentPage(req, { name: cleanName(form.get('name') ?? ''), error: 'The server failed while signing in. Try again in a moment.' }), 500);
  }
}
