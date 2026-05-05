// POST /functions/v1/flinks-authorize
// Body: {}
// Returns: { iframe_url: string, redirect_uri: string }
//
// The client opens iframe_url inside a WebView. When the user finishes the bank
// login, Flinks posts a `loginId` back via JS postMessage; the client then
// calls /flinks-ingest with that loginId to land the data server-side.

import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { flinksConfigured, FLINKS_IFRAME_BASE_FULL } from '../_shared/flinks.ts';
import { structuredLog } from '../_shared/audit.ts';

const REDIRECT_URI = Deno.env.get('VELO_FLINKS_REDIRECT') ?? 'velo://flinks/callback';

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  const cors = corsHeaders(req);
  const requestId = req.headers.get('x-request-id') ?? crypto.randomUUID();

  try {
    if (req.method !== 'POST') throw Errors.invalidInput('method not allowed');

    const auth = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!auth) throw Errors.unauthorized();

    if (!flinksConfigured()) {
      throw Errors.internal('Flinks not configured (FLINKS_API_BASE / FLINKS_CUSTOMER_ID / FLINKS_SECRET_KEY)');
    }

    // Build the Connect iframe URL with our parameters. Flinks reads these
    // and posts back loginId/institution via window.postMessage.
    const params = new URLSearchParams({
      demo: Deno.env.get('FLINKS_DEMO') ?? 'false',
      redirectUrl: REDIRECT_URI,
      consentEnable: 'true',
      institutionFilterEnable: 'true',
      backgroundColor: '06080E',           // KLAR bg
      foregroundColor1: 'C9AB72',          // KLAR gold
      eventsUrl: '',                        // optional postback URL — unused, we read from JS
      // Flinks recommends NOT exposing customerId in the URL; instance is fine
    });

    const iframe_url = `${FLINKS_IFRAME_BASE_FULL}/v2/?${params.toString()}`;
    structuredLog('info', requestId, { msg: 'flinks authorize started', user_request: requestId });
    return jsonResponse({ iframe_url, redirect_uri: REDIRECT_URI }, 200, cors, requestId);
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});
