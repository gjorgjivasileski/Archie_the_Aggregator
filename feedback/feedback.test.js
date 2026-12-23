// Run with node --test feedback/feedback.test.js. All email calls are mocked.
const test = require('node:test');
const assert = require('node:assert/strict');
const { main } = require('./packages/archie/feedback.js');

test('validate before sending, keep routing private and handle provider errors', async t => {
  const input = { message: ' Hello 🦣 ', website: '', requestId: crypto.randomUUID() };
  const headers = { origin: 'https://aggregate.mk', 'content-type': 'application/json' };
  const call = (fields = {}, override = {}) => main({ http: {
    method: 'POST', headers, isBase64Encoded: true,
    body: Buffer.from(JSON.stringify({ ...input, ...fields })).toString('base64'),
    ...override,
  } });
  const send = t.mock.method(globalThis, 'fetch', async () => Response.json({ id: 'fixture' }));
  process.env.FEEDBACK_TO = 'author@example.invalid';
  process.env.FEEDBACK_FROM = 'feedback@example.invalid';
  delete process.env.RESEND_API_KEY;
  assert.equal((await call()).statusCode, 503);
  process.env.RESEND_API_KEY = 'fixture';
  for (const bad of [{ message: ' ' }, { message: 42 }, { message: 'x'.repeat(3001) },
    { website: 'spam' }, { to: 'override' }, { requestId: 'bad' }]) {
    assert.equal((await call(bad)).statusCode, 400);
  }
  assert.equal((await call({}, { method: 'GET' })).statusCode, 405);
  assert.equal((await call({}, { headers: { origin: 'https://other.invalid' } })).statusCode, 403);
  assert.equal((await call({}, { body: '!' })).statusCode, 400);
  assert.equal(send.mock.callCount(), 0);

  const response = await call();
  assert.equal(response.statusCode, 202);
  assert.deepEqual(response.body, { accepted: true });
  const [url, options] = send.mock.calls[0].arguments;
  assert.equal(url, 'https://api.resend.com/emails');
  assert.deepEqual(JSON.parse(options.body), { from: 'feedback@example.invalid',
    to: ['author@example.invalid'], subject: 'Archie feedback', text: 'Hello 🦣' });
  send.mock.mockImplementationOnce(async () => { throw new Error('timeout'); });
  assert.equal((await call()).statusCode, 502);
  assert.equal(send.mock.calls[1].arguments[1].headers['Idempotency-Key'], options.headers['Idempotency-Key']);
  send.mock.mockImplementationOnce(async () => Response.json({}));
  assert.equal((await call()).statusCode, 502);
  assert.equal((await call()).statusCode, 429);
  assert.equal(send.mock.callCount(), 3);
});
