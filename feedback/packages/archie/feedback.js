const { createHash } = require('node:crypto');

function reply(statusCode) {
  return {
    statusCode,
    headers: { 'Cache-Control': 'no-store' },
    body: { accepted: statusCode === 202 },
  };
}

// Local burst protection only. Require a shared limit at ingress before launch.
const attempts = new Map();
let resetAt = 0;
let count = 0;
function limited(headers) {
  if (Date.now() >= resetAt) {
    attempts.clear();
    count = 0;
    resetAt = Date.now() + 300000;
  }
  if (count >= 20) return true;
  const address = headers['x-forwarded-for']?.split(',').pop().trim() || 'unknown';
  const key = createHash('sha256').update(address).digest('hex');
  const used = attempts.get(key) || 0;
  if (used >= 3) return true;
  attempts.set(key, used + 1);
  count++;
  return false;
}

async function main({ http }) {
  if (http?.method !== 'POST') return reply(405);
  const headers = http.headers || {};
  if (headers.origin !== 'https://aggregate.mk') return reply(403);
  if (headers['content-type']?.split(';')[0].trim() !== 'application/json') return reply(415);
  if (typeof http.body !== 'string' || http.body.length > 24576) return reply(413);

  let data;
  try {
    const raw = http.isBase64Encoded ? Buffer.from(http.body, 'base64').toString('utf8') : http.body;
    data = JSON.parse(raw);
  } catch {
    return reply(400);
  }
  if (typeof data?.message !== 'string' || !data.message.trim() || data.message.length > 3000 ||
      data.website !== '' || typeof data.requestId !== 'string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(data.requestId) ||
      Object.keys(data).length !== 3) return reply(400);

  const { FEEDBACK_TO: to, FEEDBACK_FROM: from, RESEND_API_KEY: key } = process.env;
  if (!to || !from || !key) return reply(503);
  if (limited(headers)) return reply(429);

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'archie-feedback/' + data.requestId,
      },
      body: JSON.stringify({ from, to: [to], subject: 'Archie feedback', text: data.message.trim() }),
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 429) return reply(429);
    if (!response.ok) return reply(502);
    const result = await response.json();
    return reply(typeof result?.id === 'string' && result.id.trim() ? 202 : 502);
  } catch {
    return reply(502);
  }
}

exports.main = main;
