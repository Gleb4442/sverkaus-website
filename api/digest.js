'use strict';

const {
  extractSecretFromHeaders,
  verifySecret,
  deliverDigest,
} = require('./_lib/digest.js');

const MAX_BODY_BYTES = 128 * 1024;

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [key, value] of Object.entries(extraHeaders)) {
    res.setHeader(key, value);
  }
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      return req.body;
    }
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body);
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
      throw Object.assign(new Error('Request body exceeds 128 KB limit.'), { code: 'PAYLOAD_TOO_LARGE' });
    }
    try {
      return JSON.parse(raw);
    } catch {
      throw Object.assign(new Error('Invalid JSON body.'), { code: 'INVALID_JSON' });
    }
  }

  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw Object.assign(new Error('Request body exceeds 128 KB limit.'), { code: 'PAYLOAD_TOO_LARGE' });
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    throw Object.assign(new Error('Empty request body.'), { code: 'INVALID_JSON' });
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error('Invalid JSON body.'), { code: 'INVALID_JSON' });
  }
}

function createDigestHandler({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  return async function handler(req, res) {
    if (req.method !== 'POST') {
      return sendJson(
        res,
        405,
        { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Only POST requests are supported.' },
        { Allow: 'POST' }
      );
    }

    const webhookSecret = env.DIGEST_WEBHOOK_SECRET || '';
    const botToken = env.TELEGRAM_BOT_TOKEN || '';
    const chatId = env.TELEGRAM_CHAT_ID || '';

    if (!webhookSecret || !botToken || !chatId) {
      console.error('[digest] Missing required environment variables.');
      return sendJson(res, 500, {
        ok: false,
        code: 'MISCONFIGURED',
        error: 'Server is missing required Telegram or webhook configuration.',
      });
    }

    const providedSecret = extractSecretFromHeaders(req.headers);
    if (!verifySecret(providedSecret, webhookSecret)) {
      return sendJson(res, 401, {
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'Invalid or missing webhook authorization.',
      });
    }

    let payload;
    try {
      payload = await readJsonBody(req);
    } catch (error) {
      const status = error.code === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
      return sendJson(res, status, {
        ok: false,
        code: error.code || 'INVALID_JSON',
        error: error.message,
      });
    }

    try {
      const result = await deliverDigest({
        payload,
        botToken,
        chatId,
        fetchImpl,
      });
      return sendJson(res, 200, result);
    } catch (error) {
      if (error.code === 'INVALID_PAYLOAD') {
        return sendJson(res, 400, {
          ok: false,
          code: 'INVALID_PAYLOAD',
          error: error.message,
        });
      }
      if (error.code === 'TELEGRAM_API_ERROR') {
        console.error('[digest] Telegram delivery failed:', error.message);
        return sendJson(res, 502, {
          ok: false,
          code: 'TELEGRAM_API_ERROR',
          error: error.message,
          ...(error.deliveredMessageIds?.length
            ? { delivered_message_ids: error.deliveredMessageIds }
            : {}),
        });
      }
      console.error('[digest] Unexpected error:', error);
      return sendJson(res, 500, {
        ok: false,
        code: 'INTERNAL_ERROR',
        error: 'Unexpected internal error while delivering digest.',
      });
    }
  };
}

const handler = createDigestHandler();
handler.createDigestHandler = createDigestHandler;

module.exports = handler;
