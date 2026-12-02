import type { ICredentialTestRequest, ICredentialType, Icon, INodeProperties } from 'n8n-workflow';

export class NutaanCommerceOAuth2Api implements ICredentialType {
  name = 'nutaanCommerceOAuth2Api';
  extends = ['oAuth2Api'];
  icon: Icon = { light: 'file:nutaan.svg', dark: 'file:nutaan.dark.svg' };
  documentationUrl = 'https://nutaan.com/nutaan-commerce';
  displayName = 'Nutaan AI Commerce OAuth2 API';

  properties: INodeProperties[] = [
    {
      displayName: 'Have a Nutaan Commerce account? Click <b>Connect my account</b> and enter your email — no API key required. Don\'t have an account yet? <a href="https://calendly.com/wbavishek/demo" target="_blank">Book a demo</a>.',
      name: 'oauthNotice',
      type: 'notice',
      default: '',
    },
    {
      displayName: 'API Base URL',
      name: 'baseUrl',
      type: 'string',
      default: 'https://nutaan.com/api/commerce/integrations/v1',
      description: 'The trusted Nutaan production or staging API ending in /api/commerce/integrations/v1. HTTPS is required.',
    },
    {
      displayName: 'Grant Type',
      name: 'grantType',
      type: 'hidden',
      default: 'pkce',
    },
    {
      displayName: 'Authorization URL',
      name: 'authUrl',
      type: 'hidden',
      default: 'https://nutaan.com/commerce/oauth/authorize',
    },
    {
      displayName: 'Access Token URL',
      name: 'accessTokenUrl',
      type: 'hidden',
      default: 'https://nutaan.com/api/commerce/oauth/token',
    },
    {
      displayName: 'Client ID',
      name: 'clientId',
      type: 'hidden',
      default: 'nutaan-commerce-n8n',
    },
    {
      displayName: 'Client Secret',
      name: 'clientSecret',
      type: 'hidden',
      typeOptions: { password: true },
      default: 'pkce',
    },
    {
      displayName: 'Scope',
      name: 'scope',
      type: 'hidden',
      default: 'orders:read cod:read cod:contact cod:write automation:read automation:write automation:contact returns:read returns:write',
    },
    {
      displayName: 'Auth URI Query Parameters',
      name: 'authQueryParameters',
      type: 'hidden',
      default: '',
    },
    {
      displayName: 'Authentication',
      name: 'authentication',
      type: 'hidden',
      default: 'header',
    },
  ];

  test: ICredentialTestRequest = {
    request: {
      baseURL: '={{($credentials.baseUrl || "https://nutaan.com/api/commerce/integrations/v1").replace(/[/]+$/, "")}}',
      url: '/me',
      disableFollowRedirect: true,
    },
  };
}
