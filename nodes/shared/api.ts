import { NodeOperationError } from 'n8n-workflow';
import type { INode } from 'n8n-workflow';

export const DEFAULT_BASE_URL = 'https://nutaan.com/api/commerce/integrations/v1';
export type NutaanCredentialName = 'nutaanCommerceOAuth2Api' | 'nutaanCommerceApi';

/** Never accept credentials in a URL or silently follow a redirect with the API key. */
export function apiBaseUrl(value: unknown, node?: INode): string {
  try {
    const url = new URL(typeof value === 'string' && value.trim() ? value.trim() : DEFAULT_BASE_URL);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
        url.pathname.replace(/\/+$/, '') !== '/api/commerce/integrations/v1') throw new Error();
    return `${url.origin}/api/commerce/integrations/v1`;
  } catch {
    const message = 'API Base URL must be an HTTPS URL ending in /api/commerce/integrations/v1, without credentials, query parameters or fragments.';
    throw new NodeOperationError(node ?? { id: 'nutaanCommerceApi', name: 'Nutaan AI Commerce API', type: 'nutaanCommerceApi', typeVersion: 1, position: [0, 0], parameters: {} }, message);
  }
}

/** Resolve whether this node uses OAuth2 (default) or API key credentials. */
export function resolveCredentialName(authValue: unknown, node?: INode): NutaanCredentialName {
  if (authValue === 'apiKey') return 'nutaanCommerceApi';
  if (authValue === 'oAuth2') return 'nutaanCommerceOAuth2Api';
  const attached = node?.credentials;
  if (attached?.nutaanCommerceApi && !attached?.nutaanCommerceOAuth2Api) return 'nutaanCommerceApi';
  return 'nutaanCommerceOAuth2Api';
}
