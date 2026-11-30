'use strict';

const crypto = require('node:crypto');

const MAX_TELEGRAM_LENGTH = 4096;
const ALLOWED_PARSE_MODES = new Set(['HTML', 'MarkdownV2', 'Markdown', 'plain']);

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function safeHttpUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function stripHtmlTags(text) {
  return String(text ?? '')
    .replace(/<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
      const cleanLabel = label.replace(/<[^>]+>/g, '').trim();
      return cleanLabel && cleanLabel !== href ? `${cleanLabel} (${href})` : href;
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:b|strong|i|em|u|ins|s|strike|del|code|pre|blockquote|tg-spoiler)[^>]*>/gi, '')
    .replaceAll('&quot;', '"')
    .replaceAll('&gt;', '>')
    .replaceAll('&lt;', '<')
    .replaceAll('&amp;', '&');
}

function verifySecret(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false;
  const cleanProvided = provided.trim();
  const cleanExpected = expected.trim();
  if (!cleanProvided || !cleanExpected) return false;
  const a = crypto.createHash('sha256').update(cleanProvided, 'utf8').digest();
  const b = crypto.createHash('sha256').update(cleanExpected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

function extractSecretFromHeaders(headers = {}) {
  const normalized = {};
  for (const [k, v] of Object.entries(headers || {})) {
    if (v != null) normalized[k.toLowerCase()] = Array.isArray(v) ? v[0] : String(v);
  }
  const auth = normalized['authorization'];
  if (typeof auth === 'string') {
    const match = auth.match(/^Bearer\s+(.+)$/i);
    if (match) return match[1].trim();
  }
  if (typeof normalized['x-webhook-secret'] === 'string') {
    return normalized['x-webhook-secret'].trim();
  }
  return '';
}

function renderStructuredDigest(payload) {
  const sections = [];

  const headerLines = [];
  if (payload.title) headerLines.push(`<b>${escapeHtml(String(payload.title).trim())}</b>`);
  if (payload.date) headerLines.push(`<i>${escapeHtml(String(payload.date).trim())}</i>`);
  if (headerLines.length) sections.push(headerLines.join('\n'));

  if (payload.summary) {
    sections.push(escapeHtml(String(payload.summary).trim()));
  }

  for (const block of payload.blocks || []) {
    if (!block || typeof block !== 'object') continue;
    const lines = [];
    if (block.heading) {
      lines.push(`<b>${escapeHtml(String(block.heading).trim())}</b>`);
    }
    const items = Array.isArray(block.items) ? block.items : [];
    for (const item of items) {
      if (typeof item === 'string') {
        const clean = item.trim();
        if (clean) lines.push(`• ${escapeHtml(clean)}`);
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      const title = item.title ? String(item.title).trim() : '';
      const body = item.text ? String(item.text).trim() : '';
      const source = item.source ? String(item.source).trim() : '';
      const url = safeHttpUrl(item.url);

      let line = '• ';
      if (title && url && !source) {
        line += `<a href="${escapeHtml(url)}">${escapeHtml(title)}</a>`;
        if (body) line += ` — ${escapeHtml(body)}`;
      } else {
        if (title) line += `<b>${escapeHtml(title)}</b>`;
        if (title && body) line += ' — ';
        if (body) line += escapeHtml(body);
        if (url) {
          const linkLabel = source || 'ссылка';
          line += ` (<a href="${escapeHtml(url)}">${escapeHtml(linkLabel)}</a>)`;
        } else if (source) {
          line += ` (${escapeHtml(source)})`;
        }
      }
      if (line.trim() !== '•') lines.push(line);
    }
    if (lines.length) sections.push(lines.join('\n'));
  }

  if (payload.footer) {
    sections.push(`<i>${escapeHtml(String(payload.footer).trim())}</i>`);
  }

  return sections.join('\n\n').trim();
}

function normalizePayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw Object.assign(new Error('Request body must be a JSON object.'), { code: 'INVALID_PAYLOAD' });
  }

  const disablePreview = payload.disable_web_page_preview !== undefined
    ? Boolean(payload.disable_web_page_preview)
    : true;
  const disableNotification = Boolean(payload.disable_notification);

  const hasText = typeof payload.text === 'string' && payload.text.trim().length > 0;
  const hasBlocks = Array.isArray(payload.blocks) && payload.blocks.length > 0;

  if (!hasText && !hasBlocks) {
    throw Object.assign(
      new Error('Payload must include non-empty "text" or "blocks".'),
      { code: 'INVALID_PAYLOAD' }
    );
  }

  if (hasText) {
    let parseMode = payload.parse_mode === undefined ? 'HTML' : payload.parse_mode;
    if (parseMode === null || parseMode === '') parseMode = 'plain';
    if (typeof parseMode !== 'string' || !ALLOWED_PARSE_MODES.has(parseMode)) {
      throw Object.assign(
        new Error('Invalid "parse_mode". Allowed: HTML, MarkdownV2, Markdown, plain.'),
        { code: 'INVALID_PAYLOAD' }
      );
    }
    return {
      text: payload.text.trim(),
      parseMode: parseMode === 'plain' ? null : parseMode,
      disableWebPagePreview: disablePreview,
      disableNotification,
    };
  }

  const rendered = renderStructuredDigest(payload);
  if (!rendered) {
    throw Object.assign(
      new Error('Structured digest produced empty text.'),
      { code: 'INVALID_PAYLOAD' }
    );
  }
  return {
    text: rendered,
    parseMode: 'HTML',
    disableWebPagePreview: disablePreview,
    disableNotification,
  };
}

function isSafeSplitIndex(text, index, isHtml) {
  if (!isHtml) return true;
  const slice = text.slice(0, index);
  const lastLt = slice.lastIndexOf('<');
  const lastGt = slice.lastIndexOf('>');
  if (lastLt > lastGt) return false;

  // Avoid splitting inside an open <a>...</a> link.
  const openAnchors = (slice.match(/<a\b[^>]*>/gi) || []).length;
  const closeAnchors = (slice.match(/<\/a>/gi) || []).length;
  if (openAnchors > closeAnchors) return false;

  return true;
}

function findBestSplitIndex(text, maxLength, isHtml) {
  const windowText = text.slice(0, maxLength + 1);

  const candidates = [
    { sep: '\n\n', minRatio: 0.25 },
    { sep: '\n', minRatio: 0.2 },
    { sep: ' ', minRatio: 0.15 },
  ];

  for (const { sep, minRatio } of candidates) {
    let pos = windowText.lastIndexOf(sep);
    while (pos >= Math.floor(maxLength * minRatio)) {
      if (isSafeSplitIndex(text, pos, isHtml)) {
        return { splitAt: pos, skip: sep.length };
      }
      pos = windowText.lastIndexOf(sep, pos - 1);
    }
  }

  if (isHtml) {
    let pos = maxLength;
    while (pos > Math.floor(maxLength * 0.5)) {
      if (isSafeSplitIndex(text, pos, true)) {
        return { splitAt: pos, skip: 0 };
      }
      pos -= 1;
    }
  }

  return { splitAt: maxLength, skip: 0 };
}

function splitMessage(text, { maxLength = MAX_TELEGRAM_LENGTH, parseMode = null } = {}) {
  const clean = String(text ?? '').trim();
  if (!clean) return [];
  if (clean.length <= maxLength) return [clean];

  const isHtml = parseMode === 'HTML';
  const chunks = [];
  let remaining = clean;

  while (remaining.length > maxLength) {
    const { splitAt, skip } = findBestSplitIndex(remaining, maxLength, isHtml);
    const head = remaining.slice(0, splitAt).trimEnd();
    if (head) chunks.push(head);
    remaining = remaining.slice(splitAt + skip).trimStart();
  }

  if (remaining) chunks.push(remaining);
  return chunks;
}

function isTelegramParseError(status, description = '') {
  if (status !== 400) return false;
  return /can't parse entities|can't find end of|unsupported start tag|unexpected end tag|unclosed/i.test(
    String(description)
  );
}

async function sendTelegramChunk({
  fetchImpl,
  botToken,
  chatId,
  text,
  parseMode,
  disableWebPagePreview,
  disableNotification,
}) {
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;

  const callApi = async (body) => {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    return { status: response.status, ok: response.ok && Boolean(data?.ok), data };
  };

  const baseBody = {
    chat_id: chatId,
    text,
    ...(parseMode ? { parse_mode: parseMode } : {}),
    ...(disableWebPagePreview ? { link_preview_options: { is_disabled: true } } : {}),
    ...(disableNotification ? { disable_notification: true } : {}),
  };

  const first = await callApi(baseBody);
  if (first.ok) {
    return {
      messageId: first.data.result?.message_id ?? null,
      fallbackPlain: false,
    };
  }

  if (parseMode && isTelegramParseError(first.status, first.data?.description)) {
    const plainText = parseMode === 'HTML' ? stripHtmlTags(text) : text;
    const fallbackBody = {
      chat_id: chatId,
      text: plainText.slice(0, MAX_TELEGRAM_LENGTH),
      ...(disableWebPagePreview ? { link_preview_options: { is_disabled: true } } : {}),
      ...(disableNotification ? { disable_notification: true } : {}),
    };
    const second = await callApi(fallbackBody);
    if (second.ok) {
      return {
        messageId: second.data.result?.message_id ?? null,
        fallbackPlain: true,
      };
    }
    throw Object.assign(
      new Error(second.data?.description || `Telegram API error (${second.status})`),
      { code: 'TELEGRAM_API_ERROR', status: second.status }
    );
  }

  throw Object.assign(
    new Error(first.data?.description || `Telegram API error (${first.status})`),
    { code: 'TELEGRAM_API_ERROR', status: first.status }
  );
}

async function deliverDigest({
  payload,
  botToken,
  chatId,
  fetchImpl = globalThis.fetch,
  maxLength = MAX_TELEGRAM_LENGTH,
}) {
  const normalized = normalizePayload(payload);
  const chunks = splitMessage(normalized.text, {
    maxLength,
    parseMode: normalized.parseMode,
  });

  const messageIds = [];
  let fallbackPlain = false;

  for (const chunk of chunks) {
    try {
      const sent = await sendTelegramChunk({
        fetchImpl,
        botToken,
        chatId,
        text: chunk,
        parseMode: normalized.parseMode,
        disableWebPagePreview: normalized.disableWebPagePreview,
        disableNotification: normalized.disableNotification,
      });
      if (sent.messageId != null) messageIds.push(sent.messageId);
      if (sent.fallbackPlain) fallbackPlain = true;
    } catch (error) {
      error.deliveredMessageIds = messageIds;
      throw error;
    }
  }

  return {
    ok: true,
    chunks: chunks.length,
    message_ids: messageIds,
    parse_mode: normalized.parseMode,
    fallback_plain: fallbackPlain,
  };
}

module.exports = {
  MAX_TELEGRAM_LENGTH,
  escapeHtml,
  safeHttpUrl,
  stripHtmlTags,
  verifySecret,
  extractSecretFromHeaders,
  renderStructuredDigest,
  normalizePayload,
  splitMessage,
  isTelegramParseError,
  deliverDigest,
};
