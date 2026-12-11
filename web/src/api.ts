import type { ApiAction, ApiRequestMap, ApiResponseMap, ApiResult } from '../../shared/types';

const URL_KEY = 'budget.backendUrl';
const TOKEN_KEY = 'budget.token';

export function getConnection(): { url: string; token: string } {
  return { url: localStorage.getItem(URL_KEY) ?? '', token: localStorage.getItem(TOKEN_KEY) ?? '' };
}

export function setConnection(url: string, token: string): void {
  localStorage.setItem(URL_KEY, url.trim());
  localStorage.setItem(TOKEN_KEY, token.trim());
}

export function isConnected(): boolean {
  const c = getConnection();
  return !!c.url && !!c.token;
}

/** Calls the Apps Script backend. text/plain avoids a CORS preflight, which Apps Script can't answer. */
export async function call<A extends ApiAction>(action: A, payload: ApiRequestMap[A]): Promise<ApiResponseMap[A]> {
  const { url, token } = getConnection();
  if (!url || !token) throw new Error('Not connected. Add the backend URL and token in Settings.');
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token, action, payload }),
    });
  } catch {
    throw new Error('Could not reach the backend. Check your connection and the backend URL.');
  }
  const text = await res.text();
  let body: ApiResult<A>;
  try {
    body = JSON.parse(text) as ApiResult<A>;
  } catch {
    throw new Error('The backend answered with something unexpected. Is the URL the /exec web app URL?');
  }
  if (!body.ok) throw new Error(body.error);
  return body.data;
}
