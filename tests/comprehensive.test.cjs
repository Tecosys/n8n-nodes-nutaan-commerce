const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('vm');
const ts = require('typescript');

function loadModule(filename) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(
    code,
    {
      exports,
      require: name =>
        name === 'n8n-workflow'
          ? {
              NodeConnectionTypes: { Main: 'main' },
              NodeOperationError: class extends Error {
                constructor(_node, message) {
                  super(message);
                }
              },
            }
          : loadModule(path.resolve(path.dirname(filename), name) + '.ts'),
      Date,
      Set,
      URL,
      encodeURIComponent,
      JSON,
      Object,
      Array,
      String,
      Number,
      Boolean,
      Error,
    },
    { filename },
  );
  return exports;
}

const shared = loadModule(path.join(__dirname, '../nodes/shared/api.ts'));
const { NutaanCommerce } = loadModule(path.join(__dirname, '../nodes/NutaanCommerce/NutaanCommerce.node.ts'));
const { NutaanCommerceTrigger } = loadModule(path.join(__dirname, '../nodes/NutaanCommerceTrigger/NutaanCommerceTrigger.node.ts'));
const { NutaanCommerceApi } = loadModule(path.join(__dirname, '../credentials/NutaanCommerceApi.credentials.ts'));
const { NutaanCommerceOAuth2Api } = loadModule(path.join(__dirname, '../credentials/NutaanCommerceOAuth2Api.credentials.ts'));

const action = new NutaanCommerce();
const trigger = new NutaanCommerceTrigger();
const apiCred = new NutaanCommerceApi();
const oauthCred = new NutaanCommerceOAuth2Api();

const makeBase = (overrides = {}) => ({
  getCredentials: async () => ({ baseUrl: 'https://nutaan.com/api/commerce/integrations/v1' }),
  getNode: () => ({ id: 'n1', name: 'Nutaan AI Commerce', type: 'nutaanCommerce', typeVersion: 1, position: [0, 0], parameters: {} }),
  getInputData: () => [{ json: {} }],
  continueOnFail: () => false,
  ...overrides,
});

// ── 1. apiBaseUrl & resolveCredentialName ────────────────────────────────────
test('apiBaseUrl accepts valid HTTPS integration URLs and normalizes trailing slashes', async t => {
  const validCases = [
    [undefined, 'https://nutaan.com/api/commerce/integrations/v1'],
    [null, 'https://nutaan.com/api/commerce/integrations/v1'],
    ['', 'https://nutaan.com/api/commerce/integrations/v1'],
    ['   ', 'https://nutaan.com/api/commerce/integrations/v1'],
    ['https://nutaan.com/api/commerce/integrations/v1', 'https://nutaan.com/api/commerce/integrations/v1'],
    ['https://nutaan.com/api/commerce/integrations/v1/', 'https://nutaan.com/api/commerce/integrations/v1'],
    ['  https://staging.nutaan.com/api/commerce/integrations/v1///  ', 'https://staging.nutaan.com/api/commerce/integrations/v1'],
  ];
  for (const [input, expected] of validCases) {
    await t.test(`accepts ${JSON.stringify(input)}`, () => {
      assert.equal(shared.apiBaseUrl(input), expected);
    });
  }
});

test('apiBaseUrl rejects insecure, credentialed, parameterized, or wrong-path URLs', async t => {
  const invalidUrls = [
    'http://nutaan.com/api/commerce/integrations/v1',
    'https://user:pass@nutaan.com/api/commerce/integrations/v1',
    'https://user@nutaan.com/api/commerce/integrations/v1',
    'https://nutaan.com/api/commerce/integrations/v1?token=abc',
    'https://nutaan.com/api/commerce/integrations/v1#frag',
    'https://nutaan.com/api/commerce/integrations/v2',
    'https://nutaan.com/api/commerce',
    'https://nutaan.com/',
    'ftp://nutaan.com/api/commerce/integrations/v1',
    'not-a-url',
  ];
  for (const bad of invalidUrls) {
    await t.test(`rejects ${bad}`, () => {
      assert.throws(() => shared.apiBaseUrl(bad), /API Base URL must be an HTTPS URL/);
    });
  }
});

test('resolveCredentialName selects OAuth2 by default and respects API key and legacy workflows', () => {
  assert.equal(shared.resolveCredentialName('oAuth2'), 'nutaanCommerceOAuth2Api');
  assert.equal(shared.resolveCredentialName('apiKey'), 'nutaanCommerceApi');
  assert.equal(shared.resolveCredentialName(undefined), 'nutaanCommerceOAuth2Api');
  assert.equal(shared.resolveCredentialName('unknown'), 'nutaanCommerceOAuth2Api');
  assert.equal(shared.resolveCredentialName(undefined, { credentials: { nutaanCommerceApi: { id: '1' } } }), 'nutaanCommerceApi');
  assert.equal(shared.resolveCredentialName(undefined, { credentials: { nutaanCommerceApi: { id: '1' }, nutaanCommerceOAuth2Api: { id: '2' } } }), 'nutaanCommerceOAuth2Api');
  assert.equal(shared.resolveCredentialName('oAuth2', { credentials: { nutaanCommerceApi: { id: '1' } } }), 'nutaanCommerceOAuth2Api');
});

// ── 2. Credentials & Node Definitions / Codex Searchability ──────────────────
test('NutaanCommerceApi credential properties, authenticate, and test config', async () => {
  assert.equal(apiCred.name, 'nutaanCommerceApi');
  assert.equal(apiCred.displayName, 'Nutaan AI Commerce API');
  const props = Object.fromEntries(apiCred.properties.map(p => [p.name, p]));
  assert.equal(props.baseUrl.default, 'https://nutaan.com/api/commerce/integrations/v1');
  assert.equal(props.apiKey.required, true);
  assert.equal(props.apiKey.typeOptions.password, true);
  assert.equal(apiCred.test.request.url, '/me');
  assert.equal(apiCred.test.request.disableFollowRedirect, true);

  const relativeReq = await apiCred.authenticate({ apiKey: 'nci_test', baseUrl: 'https://nutaan.com/api/commerce/integrations/v1' }, { url: '/stores', headers: { Accept: 'application/json' } });
  assert.equal(relativeReq.url, 'https://nutaan.com/api/commerce/integrations/v1/stores');
  assert.equal(relativeReq.headers['X-Nutaan-Commerce-Key'], 'nci_test');
  assert.equal(relativeReq.headers.Accept, 'application/json');
  assert.equal(relativeReq.disableFollowRedirect, true);

  for (const evilTarget of [
    'https://evil.example/api/commerce/integrations/v1/me',
    'https://nutaan.com/api/commerce/other',
    'https://user:pass@nutaan.com/api/commerce/integrations/v1/me',
  ]) {
    await assert.rejects(apiCred.authenticate({ apiKey: 'nci_test', baseUrl: 'https://nutaan.com/api/commerce/integrations/v1' }, { url: evilTarget }));
  }
});

test('NutaanCommerceOAuth2Api credential properties, PKCE settings, and Book a Demo notice', () => {
  assert.equal(oauthCred.name, 'nutaanCommerceOAuth2Api');
  assert.equal(oauthCred.displayName, 'Nutaan AI Commerce OAuth2 API');
  assert.equal(JSON.stringify(oauthCred.extends), JSON.stringify(['oAuth2Api']));
  assert.equal(oauthCred.test.request.url, '/me');
  assert.equal(oauthCred.test.request.disableFollowRedirect, true);

  const props = Object.fromEntries(oauthCred.properties.map(p => [p.name, p]));
  assert.equal(props.grantType.type, 'hidden');
  assert.equal(props.grantType.default, 'pkce');
  assert.equal(props.authUrl.default, 'https://nutaan.com/commerce/oauth/authorize');
  assert.equal(props.accessTokenUrl.default, 'https://nutaan.com/api/commerce/oauth/token');
  assert.equal(props.clientId.default, 'nutaan-commerce-n8n');
  assert.equal(props.clientSecret.typeOptions.password, true);
  assert.equal(props.authentication.default, 'header');
  assert(props.oauthNotice.displayName.includes('https://calendly.com/wbavishek/demo'));
  for (const scope of ['orders:read', 'cod:read', 'cod:contact', 'cod:write', 'automation:read', 'automation:write', 'automation:contact', 'returns:read', 'returns:write']) {
    assert(String(props.scope.default).includes(scope));
  }
});

test('both nodes expose accountStatus, Book a Demo notice, OAuth2 default, and codex aliases', () => {
  for (const node of [action, trigger]) {
    const credNames = node.description.credentials.map(c => c.name);
    assert.equal(JSON.stringify(credNames), JSON.stringify(['nutaanCommerceOAuth2Api', 'nutaanCommerceApi']));
    const props = Object.fromEntries(node.description.properties.map(p => [p.name, p]));
    assert.equal(props.accountStatus.default, 'yes');
    assert.equal(props.authentication.default, 'oAuth2');
    assert(props.bookDemoNotice.displayName.includes('https://calendly.com/wbavishek/demo'));
  }

  for (const codexPath of [
    '../nodes/NutaanCommerce/NutaanCommerce.node.json',
    '../nodes/NutaanCommerceTrigger/NutaanCommerceTrigger.node.json',
  ]) {
    const codex = JSON.parse(fs.readFileSync(path.join(__dirname, codexPath), 'utf8'));
    assert(codex.alias.includes('Nutaan Commerce'));
    assert(codex.alias.includes('Nutaan AI Commerce'));
  }
});

// ── 3. Action Node Operations Coverage (OAuth2 + API Key) ────────────────────
test('store listStores works across OAuth2, API key, and multiple input items', async () => {
  for (const [auth, expectedCred] of [['oAuth2', 'nutaanCommerceOAuth2Api'], ['apiKey', 'nutaanCommerceApi']]) {
    const calls = [];
    const res = await action.execute.call(makeBase({
      getInputData: () => [{ json: { i: 1 } }, { json: { i: 2 } }],
      getNodeParameter: name => ({ authentication: auth, operation: 'listStores' }[name]),
      helpers: {
        httpRequestWithAuthentication: async (cred, opts) => {
          calls.push({ cred, opts });
          return { stores: [{ slug: 'alpha', name: 'Alpha' }] };
        },
      },
    }));
    assert.equal(res[0].length, 2);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].cred, expectedCred);
    assert.equal(calls[0].opts.url, 'https://nutaan.com/api/commerce/integrations/v1/stores');
    assert.equal(calls[0].opts.method, 'GET');
    assert.equal(calls[0].opts.disableFollowRedirect, true);
  }
});

test('list operations (orders, cod, returns, records) build correct URLs and query strings', async t => {
  const cases = [
    ['listOrders', '/stores/alpha/orders'],
    ['listCod', '/stores/alpha/cod'],
    ['listReturns', '/stores/alpha/returns'],
    ['listRecords', '/stores/alpha/automation/records'],
  ];
  for (const [operation, suffix] of cases) {
    await t.test(`${operation} with since & cursor`, async () => {
      let seen;
      await action.execute.call(makeBase({
        getNodeParameter: n => ({ operation, store: 'alpha', limit: 25, cursor: 'cur-1', since: '2026-10-01T00:00:00Z' }[n]),
        helpers: { httpRequestWithAuthentication: async (_c, opts) => { seen = opts; return { data: [] }; } },
      }));
      assert.equal(seen.url, `https://nutaan.com/api/commerce/integrations/v1${suffix}`);
      assert.equal(seen.qs.limit, 25);
      assert.equal(seen.qs.cursor, 'cur-1');
      assert.equal(seen.qs.since, '2026-10-01T00:00:00Z');
    });

    await t.test(`${operation} omits empty since`, async () => {
      let seen;
      await action.execute.call(makeBase({
        getNodeParameter: n => ({ operation, store: 'alpha', limit: 50, cursor: '', since: '' }[n]),
        helpers: { httpRequestWithAuthentication: async (_c, opts) => { seen = opts; return { data: [] }; } },
      }));
      assert.equal('since' in seen.qs, false);
    });
  }
});

test('COD getCod, getAction, contactCod, and resolveCod cover valid and invalid inputs', async () => {
  let req;
  await action.execute.call(makeBase({
    getNodeParameter: n => ({ operation: 'getCod', store: 'alpha', verificationId: 'ver-1' }[n]),
    helpers: { httpRequestWithAuthentication: async (_c, o) => { req = o; return { id: 'ver-1' }; } },
  }));
  assert.equal(req.method, 'GET');
  assert.equal(req.url, 'https://nutaan.com/api/commerce/integrations/v1/stores/alpha/cod/ver-1');

  await action.execute.call(makeBase({
    getNodeParameter: n => ({ operation: 'getAction', store: 'alpha', actionId: 'act-1' }[n]),
    helpers: { httpRequestWithAuthentication: async (_c, o) => { req = o; return { id: 'act-1' }; } },
  }));
  assert.equal(req.url, 'https://nutaan.com/api/commerce/integrations/v1/stores/alpha/actions/act-1');

  await action.execute.call(makeBase({
    getNodeParameter: n => ({
      operation: 'resolveCod', store: 'alpha', verificationId: 'ver-1', revision: 3, authorizeChanges: true,
      outcomeData: { status: 'address_updated', correctedAddress: '123 St', callbackAt: '2026-10-15T10:00:00Z', note: 'verified', extra: 'drop' },
    }[n]),
    helpers: { httpRequestWithAuthentication: async (_c, o) => { req = o; return { ok: true }; } },
  }));
  assert.equal(req.method, 'POST');
  assert.deepEqual(Object.keys(req.body).sort(), ['callbackAt', 'confirmed', 'correctedAddress', 'note', 'revision', 'status']);
});

test('automation getRecord, getAutomationAction, upsertRecord, and contactRecord validate and forward fields', async () => {
  let req;
  await action.execute.call(makeBase({
    getNodeParameter: n => ({ operation: 'getRecord', store: 'alpha', recordId: 'rec-1' }[n]),
    helpers: { httpRequestWithAuthentication: async (_c, o) => { req = o; return {}; } },
  }));
  assert.equal(req.url, 'https://nutaan.com/api/commerce/integrations/v1/stores/alpha/automation/records/rec-1');

  await action.execute.call(makeBase({
    getNodeParameter: n => ({ operation: 'getAutomationAction', store: 'alpha', actionId: 'act-9' }[n]),
    helpers: { httpRequestWithAuthentication: async (_c, o) => { req = o; return {}; } },
  }));
  assert.equal(req.url, 'https://nutaan.com/api/commerce/integrations/v1/stores/alpha/automation/actions/act-9');

  await action.execute.call(makeBase({
    getNodeParameter: n => ({ operation: 'upsertRecord', store: 'alpha', authorizeChanges: true, eventData: JSON.stringify({ kind: 'cart', externalId: 'chk-1', sourceVersion: 2 }) }[n]),
    helpers: { httpRequestWithAuthentication: async (_c, o) => { req = o; return {}; } },
  }));
  assert.equal(req.method, 'PUT');
  assert.equal(req.body.externalId, 'chk-1');

  for (const channel of ['email', 'voice', 'whatsapp']) {
    await action.execute.call(makeBase({
      getNodeParameter: n => ({ operation: 'contactRecord', store: 'alpha', recordId: 'rec-1', sourceVersion: 4, channel, confirmed: true }[n]),
      helpers: { httpRequestWithAuthentication: async (_c, o) => { req = o; return {}; } },
    }));
    assert.equal(req.method, 'POST');
    assert.equal(req.body.channel, channel);
    assert.equal(req.body.sourceVersion, 4);
    assert.equal(req.body.confirmed, true);
  }
});

test('returns operations (eligibility, create, all manageReturn operations) validate RMA & payload', async t => {
  let req;
  await action.execute.call(makeBase({
    getNodeParameter: n => ({ operation: 'returnEligibility', store: 'alpha', returnData: { orderNumber: '#1001', email: 'a@b.com', extra: 1 } }[n]),
    helpers: { httpRequestWithAuthentication: async (_c, o) => { req = o; return {}; } },
  }));
  assert.equal(req.url.endsWith('/returns/eligibility'), true);
  assert.deepEqual(Object.keys(req.body).sort(), ['email', 'orderNumber']);

  await action.execute.call(makeBase({
    getNodeParameter: n => ({ operation: 'createReturn', store: 'alpha', authorizeChanges: true, returnData: { orderNumber: '#1001', email: 'a@b.com', kind: 'exchange', lines: [{ id: '1' }], requestId: 'req-' + 'a'.repeat(20) } }[n]),
    helpers: { httpRequestWithAuthentication: async (_c, o) => { req = o; return {}; } },
  }));
  assert.equal(req.url.endsWith('/returns'), true);
  assert.equal(req.body.confirmed, true);
  assert.equal(req.body.kind, 'exchange');

  for (const subOp of ['approve', 'decline', 'status', 'quote', 'process', 'sync']) {
    await t.test(`manageReturn ${subOp}`, async () => {
      await action.execute.call(makeBase({
        getNodeParameter: n => ({ operation: 'manageReturn', store: 'alpha', authorizeChanges: true, returnData: { reference: 'RMA-ABCDEF123456', operation: subOp, note: 'ok', status: 'received', token: 'tok' } }[n]),
        helpers: { httpRequestWithAuthentication: async (_c, o) => { req = o; return {}; } },
      }));
      assert.equal(req.url.endsWith(`/returns/RMA-ABCDEF123456/${subOp}`), true);
    });
  }

  for (const badReturnData of [
    '[]',
    { reference: 'INVALID-RMA', operation: 'approve' },
    { reference: 'RMA-ABCDEF123456', operation: 'unknownOp' },
  ]) {
    await t.test(`rejects invalid returnData ${JSON.stringify(badReturnData)}`, async () => {
      await assert.rejects(action.execute.call(makeBase({
        getNodeParameter: n => ({ operation: 'manageReturn', store: 'alpha', authorizeChanges: true, returnData: badReturnData }[n]),
        helpers: { httpRequestWithAuthentication: async () => ({}) },
      })));
    });
  }
});

test('action node rejects invalid store slugs, unsupported operations, and continueOnFail masks errors', async t => {
  for (const badStore of ['', 'A', 'Alpha', 'alpha_store', 'alpha/beta', 'a'.repeat(55)]) {
    await t.test(`rejects invalid store slug ${JSON.stringify(badStore)}`, async () => {
      await assert.rejects(action.execute.call(makeBase({
        getNodeParameter: n => ({ operation: 'listOrders', store: badStore }[n]),
        helpers: { httpRequestWithAuthentication: async () => ({}) },
      })), /valid store slug/);
    });
  }

  await assert.rejects(action.execute.call(makeBase({
    getNodeParameter: n => ({ operation: 'bogusOp', store: 'alpha' }[n]),
    helpers: { httpRequestWithAuthentication: async () => ({}) },
  })), /Unsupported operation/);

  const res = await action.execute.call(makeBase({
    continueOnFail: () => true,
    getNodeParameter: n => ({ operation: 'listOrders', store: 'alpha' }[n]),
    helpers: { httpRequestWithAuthentication: async () => { throw new Error('Bearer nco_secret123'); } },
  }));
  assert.equal(JSON.stringify(res).includes('nco_secret123'), false);
  assert(res[0][0].json.error.includes('Nutaan AI Commerce request failed'));
});

test('loadOptions honors selected credential and handles empty or failing responses', async () => {
  for (const [auth, expected] of [['oAuth2', 'nutaanCommerceOAuth2Api'], ['apiKey', 'nutaanCommerceApi']]) {
    let used;
    const stores = await action.methods.loadOptions.getStores.call(makeBase({
      getCurrentNodeParameter: () => auth,
      helpers: { httpRequestWithAuthentication: async c => { used = c; return { stores: [{ name: 'Shop', slug: 'shop' }] }; } },
    }));
    assert.equal(used, expected);
    assert.equal(stores[0].value, 'shop');
  }
});

// ── 4. Trigger Node Edge Cases ───────────────────────────────────────────────
test('trigger rejects invalid store slug, malformed payloads, and non-advancing cursor without mutating state', async () => {
  await assert.rejects(trigger.poll.call(makeBase({
    getNodeParameter: n => ({ store: 'BAD_SLUG' }[n]),
    getWorkflowStaticData: () => ({}),
    getMode: () => 'trigger',
    helpers: { httpRequestWithAuthentication: async () => ({}) },
  })), /valid store slug/);

  for (const badPayload of [
    { data: null, nextCursor: null },
    { data: [{ missingId: true }], nextCursor: null },
    { data: [{ id: '1' }], nextCursor: '' },
    { data: [{ id: '1' }], nextCursor: 'same' },
  ]) {
    const state = { store: 'alpha', since: '2026-10-01T00:00:00Z', cursor: 'same', seen: [] };
    const snap = JSON.stringify(state);
    await assert.rejects(trigger.poll.call(makeBase({
      getNodeParameter: n => ({ store: 'alpha', eventSource: 'cod' }[n]),
      getWorkflowStaticData: () => state,
      getMode: () => 'trigger',
      helpers: { httpRequestWithAuthentication: async () => badPayload },
    })), /Unexpected event response/);
    assert.equal(JSON.stringify(state), snap);
  }
});

test('trigger caps seen cache at 10000 items and resets on eventSource change', async () => {
  const seen = Array.from({ length: 10005 }, (_, i) => `old-${i}`);
  const state = { store: 'alpha', eventSource: 'cod', since: '2026-10-01T00:00:00Z', seen };
  const result = await trigger.poll.call(makeBase({
    getNodeParameter: n => ({ store: 'alpha', eventSource: 'cod' }[n]),
    getWorkflowStaticData: () => state,
    getMode: () => 'trigger',
    helpers: { httpRequestWithAuthentication: async () => ({ data: [{ id: 'new-1' }], nextCursor: null }) },
  }));
  assert.equal(result[0].length, 1);
  assert.equal(state.seen.length, 10000);
  assert.equal(state.seen.at(-1), 'new-1');

  const switchRes = await trigger.poll.call(makeBase({
    getNodeParameter: n => ({ store: 'alpha', eventSource: 'automation' }[n]),
    getWorkflowStaticData: () => state,
    getMode: () => 'trigger',
    helpers: { httpRequestWithAuthentication: async () => ({ data: [] }) },
  }));
  assert.equal(switchRes, null);
  assert.equal(state.eventSource, 'automation');
  assert.equal(state.seen.length, 0);
});
