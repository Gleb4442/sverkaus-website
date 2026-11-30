'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  verifySecret,
  extractSecretFromHeaders,
  renderStructuredDigest,
  splitMessage,
  deliverDigest,
} = require('../api/_lib/digest.js');
const { createDigestHandler } = require('../api/digest.js');

function mockRes() {
  const headers = {};
  return {
    statusCode: 200,
    headers,
    body: '',
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    end(chunk = '') {
      this.body += chunk;
    },
    json() {
      return JSON.parse(this.body);
    },
  };
}

test('verifySecret and extractSecretFromHeaders support Bearer and X-Webhook-Secret', () => {
  assert.equal(verifySecret('s3cr3t', 's3cr3t'), true);
  assert.equal(verifySecret('wrong', 's3cr3t'), false);
  assert.equal(verifySecret('', 's3cr3t'), false);

  assert.equal(
    extractSecretFromHeaders({ Authorization: 'Bearer my-token' }),
    'my-token'
  );
  assert.equal(
    extractSecretFromHeaders({ 'X-Webhook-Secret': 'alt-token' }),
    'alt-token'
  );
});

test('renderStructuredDigest escapes HTML and builds safe links', () => {
  const html = renderStructuredDigest({
    title: 'Sverkaus · Robotics & <Physical AI>',
    date: '2026-11-28',
    blocks: [
      {
        heading: 'Humanoids',
        items: [
          {
            title: 'Figure & 1X',
            text: 'Cost < $20k',
            url: 'https://example.com/news?a=1&b=2',
            source: 'Reuters',
          },
          {
            title: 'Unsafe link ignored',
            text: 'Should not render javascript: href',
            url: 'javascript:alert(1)',
          },
        ],
      },
    ],
    footer: 'Next issue: Tuesday',
  });

  assert.match(html, /<b>Sverkaus · Robotics &amp; &lt;Physical AI&gt;<\/b>/);
  assert.match(html, /<a href="https:\/\/example\.com\/news\?a=1&amp;b=2">Reuters<\/a>/);
  assert.doesNotMatch(html, /href="javascript:/i);
  assert.match(html, /<i>Next issue: Tuesday<\/i>/);
});

test('splitMessage breaks on paragraph boundaries and avoids splitting inside <a> tags', () => {
  const p1 = '<b>Block 1</b>\n' + 'A'.repeat(120) + ' <a href="https://example.com/very-long-link">Read more</a>';
  const p2 = '<b>Block 2</b>\n' + 'B'.repeat(120);
  const p3 = '<b>Block 3</b>\n' + 'C'.repeat(120);
  const full = [p1, p2, p3].join('\n\n');

  const chunks = splitMessage(full, { maxLength: 220, parseMode: 'HTML' });
  assert.equal(chunks.length, 3);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 220, `chunk too long: ${chunk.length}`);
    const opens = (chunk.match(/<a\b[^>]*>/g) || []).length;
    const closes = (chunk.match(/<\/a>/g) || []).length;
    assert.equal(opens, closes, 'anchor tag must not be split across chunks');
  }
});

test('deliverDigest falls back to plain text when Telegram rejects malformed HTML', async () => {
  const calls = [];
  const fetchImpl = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push(body);
    if (body.parse_mode === 'HTML') {
      return {
        status: 400,
        ok: false,
        async json() {
          return {
            ok: false,
            error_code: 400,
            description: "Bad Request: can't parse entities: Unclosed start tag",
          };
        },
      };
    }
    return {
      status: 200,
      ok: true,
      async json() {
        return { ok: true, result: { message_id: 777 } };
      },
    };
  };

  const result = await deliverDigest({
    payload: { text: '<b>Unclosed bold text with <a href="https://example.com">link</a>' },
    botToken: '123:ABC',
    chatId: '999',
    fetchImpl,
  });

  assert.equal(result.ok, true);
  assert.equal(result.fallback_plain, true);
  assert.deepEqual(result.message_ids, [777]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].parse_mode, 'HTML');
  assert.equal(calls[1].parse_mode, undefined);
  assert.deepEqual(calls[1].link_preview_options, { is_disabled: true });
  assert.match(calls[1].text, /link \(https:\/\/example\.com\)/);
});

test('HTTP handler enforces method, env config, auth, and delivers multi-chunk digest', async () => {
  const sentBodies = [];
  const fetchImpl = async (url, opts) => {
    assert.equal(url, 'https://api.telegram.org/botTEST_TOKEN/sendMessage');
    sentBodies.push(JSON.parse(opts.body));
    return {
      status: 200,
      ok: true,
      async json() {
        return { ok: true, result: { message_id: 100 + sentBodies.length } };
      },
    };
  };

  const handler = createDigestHandler({
    env: {
      DIGEST_WEBHOOK_SECRET: 'top-secret',
      TELEGRAM_BOT_TOKEN: 'TEST_TOKEN',
      TELEGRAM_CHAT_ID: '424242',
    },
    fetchImpl,
  });

  // 405 on GET
  const getRes = mockRes();
  await handler({ method: 'GET', headers: {} }, getRes);
  assert.equal(getRes.statusCode, 405);
  assert.equal(getRes.headers.allow, 'POST');

  // 401 on bad secret
  const unauthRes = mockRes();
  await handler(
    { method: 'POST', headers: { authorization: 'Bearer wrong' }, body: { text: 'hi' } },
    unauthRes
  );
  assert.equal(unauthRes.statusCode, 401);

  // 400 on empty payload
  const badRes = mockRes();
  await handler(
    { method: 'POST', headers: { 'x-webhook-secret': 'top-secret' }, body: {} },
    badRes
  );
  assert.equal(badRes.statusCode, 400);

  // 200 on valid long payload (> 4096 chars -> 2 chunks)
  const longText = Array.from({ length: 50 }, (_, i) =>
    `<b>Item ${i + 1}</b>: ${'Robotics update '.repeat(6)}`
  ).join('\n\n');
  assert.ok(longText.length > 4096);

  const okRes = mockRes();
  await handler(
    {
      method: 'POST',
      headers: { authorization: 'Bearer top-secret' },
      body: { text: longText },
    },
    okRes
  );
  assert.equal(okRes.statusCode, 200);
  const body = okRes.json();
  assert.equal(body.ok, true);
  assert.ok(body.chunks >= 2);
  assert.equal(body.message_ids.length, body.chunks);
  assert.equal(body.fallback_plain, false);
  for (const sent of sentBodies) {
    assert.equal(sent.chat_id, '424242');
    assert.ok(sent.text.length <= 4096);
    assert.deepEqual(sent.link_preview_options, { is_disabled: true });
  }
});
