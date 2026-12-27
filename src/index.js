const SESSION_COOKIE_NAME = 'memory_aid_session';
const SESSION_TTL_SEC = 30 * 24 * 60 * 60; // 30 days
const PBKDF2_ITERATIONS = 100000;

let schemaInitialized = false;

async function ensureSchema(db) {
  if (schemaInitialized) return;
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS users (
        user_id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id)`),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS cards (
        user_id TEXT NOT NULL,
        card_id TEXT NOT NULL,
        front TEXT NOT NULL,
        back TEXT NOT NULL,
        last_review_time INTEGER NOT NULL,
        interval_sec INTEGER NOT NULL,
        next_review_time INTEGER NOT NULL,
        is_first_answer INTEGER NOT NULL,
        state TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, card_id)
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_cards_user_created ON cards(user_id, created_at)`)
  ]);
  schemaInitialized = true;
}

function bytesToHex(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function hexToBytes(hex) {
  if (hex.length % 2 !== 0) return new Uint8Array(0);
  const arr = new Uint8Array(hex.length / 2);
  for (let i = 0; i < arr.length; i++) {
    arr[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return arr;
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Hex(input) {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

async function pbkdf2Hex(password, saltBytes, iterations) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: iterations,
      hash: 'SHA-256'
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

async function createPasswordHash(password) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const saltHex = bytesToHex(salt);
  const hashHex = await pbkdf2Hex(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${saltHex}$${hashHex}`;
}

async function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length === 4 && parts[0] === 'pbkdf2') {
    const iterations = parseInt(parts[1], 10);
    if (!Number.isFinite(iterations) || iterations <= 0 || iterations > 100000) {
      return false;
    }
    const saltBytes = hexToBytes(parts[2]);
    if (saltBytes.length === 0) return false;
    const computedHex = await pbkdf2Hex(password, saltBytes, iterations);
    return timingSafeEqualHex(computedHex, parts[3]);
  }
  return false;
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  const pairs = cookieHeader.split(';');
  for (let i = 0; i < pairs.length; i++) {
    const idx = pairs[i].indexOf('=');
    if (idx > 0) {
      const k = pairs[i].slice(0, idx).trim();
      const v = pairs[i].slice(idx + 1).trim();
      cookies[k] = v;
    }
  }
  return cookies;
}

function buildSessionCookie(token, isSecure, maxAgeSec) {
  let cookie = `${SESSION_COOKIE_NAME}=${token}; HttpOnly; Path=/; Max-Age=${maxAgeSec}; SameSite=Lax`;
  if (isSecure) {
    cookie += '; Secure';
  }
  return cookie;
}

async function createSession(db, userId) {
  const rawBytes = new Uint8Array(32);
  crypto.getRandomValues(rawBytes);
  const token = bytesToHex(rawBytes);
  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_SEC * 1000;

  await db.batch([
    db.prepare(`DELETE FROM sessions WHERE expires_at < ?1`).bind(now),
    db.prepare(
      `INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?1, ?2, ?3, ?4)`
    ).bind(tokenHash, userId, expiresAt, now)
  ]);

  return token;
}

async function getSessionUser(request, db) {
  const cookies = parseCookies(request.headers.get('Cookie'));
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  const row = await db.prepare(
    `SELECT u.user_id, u.username, s.expires_at
     FROM sessions s
     JOIN users u ON u.user_id = s.user_id
     WHERE s.token_hash = ?1`
  ).bind(tokenHash).first();

  if (!row) return null;
  if (Number(row.expires_at) < now) {
    await db.prepare(`DELETE FROM sessions WHERE token_hash = ?1`).bind(tokenHash).run();
    return null;
  }

  return {
    userId: String(row.user_id),
    username: String(row.username),
    tokenHash: tokenHash
  };
}

function rowToCard(row) {
  return {
    cardId: String(row.card_id),
    userId: String(row.user_id),
    front: String(row.front),
    back: String(row.back),
    t: Number(row.last_review_time),
    d: Number(row.interval_sec),
    nextReviewTime: Number(row.next_review_time),
    isFirstAnswer: Number(row.is_first_answer) === 1,
    state: String(row.state),
    createdAt: Number(row.created_at)
  };
}

async function getUserCards(db, userId) {
  const { results } = await db.prepare(
    `SELECT card_id, user_id, front, back, last_review_time, interval_sec,
            next_review_time, is_first_answer, state, created_at
     FROM cards
     WHERE user_id = ?1
     ORDER BY created_at ASC`
  ).bind(userId).all();

  return (results || []).map(rowToCard);
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  });
}

async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (!url.pathname.startsWith('/api/')) {
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }
      return new Response('Not Found', { status: 404 });
    }

    if (!env.DB) {
      return jsonResponse({ success: false, message: '尚未綁定 D1 資料庫 (DB)' }, 500);
    }

    const isSecure = url.protocol === 'https:';

    try {
      await ensureSchema(env.DB);

      // POST /api/register
      if (url.pathname === '/api/register' && request.method === 'POST') {
        const body = await readJsonBody(request);
        const username = String((body && body.username) || '').trim();
        const password = String((body && body.password) || '');

        if (!username || !password) {
          return jsonResponse({ success: false, message: '請輸入帳號與密碼' }, 400);
        }
        if (username.length > 64) {
          return jsonResponse({ success: false, message: '帳號長度不可超過 64 字元' }, 400);
        }

        const existing = await env.DB.prepare(
          `SELECT user_id FROM users WHERE username = ?1 COLLATE NOCASE`
        ).bind(username).first();

        if (existing) {
          return jsonResponse({ success: false, message: '此帳號已被註冊' }, 409);
        }

        const userId = crypto.randomUUID();
        const passwordHash = await createPasswordHash(password);
        const now = Date.now();

        try {
          await env.DB.prepare(
            `INSERT INTO users (user_id, username, password_hash, created_at) VALUES (?1, ?2, ?3, ?4)`
          ).bind(userId, username, passwordHash, now).run();
        } catch (err) {
          if (String(err && err.message).includes('UNIQUE')) {
            return jsonResponse({ success: false, message: '此帳號已被註冊' }, 409);
          }
          throw err;
        }

        const token = await createSession(env.DB, userId);
        return jsonResponse(
          { success: true, userId, username, cards: [] },
          200,
          { 'Set-Cookie': buildSessionCookie(token, isSecure, SESSION_TTL_SEC) }
        );
      }

      // POST /api/login
      if (url.pathname === '/api/login' && request.method === 'POST') {
        const body = await readJsonBody(request);
        const username = String((body && body.username) || '').trim();
        const password = String((body && body.password) || '');

        if (!username || !password) {
          return jsonResponse({ success: false, message: '請輸入帳號與密碼' }, 400);
        }

        const userRow = await env.DB.prepare(
          `SELECT user_id, username, password_hash FROM users WHERE username = ?1 COLLATE NOCASE`
        ).bind(username).first();

        if (!userRow || !(await verifyPassword(password, String(userRow.password_hash)))) {
          return jsonResponse({ success: false, message: '帳號或密碼錯誤' }, 401);
        }

        const userId = String(userRow.user_id);
        const realUsername = String(userRow.username);
        const [token, cards] = await Promise.all([
          createSession(env.DB, userId),
          getUserCards(env.DB, userId)
        ]);

        return jsonResponse(
          { success: true, userId, username: realUsername, cards },
          200,
          { 'Set-Cookie': buildSessionCookie(token, isSecure, SESSION_TTL_SEC) }
        );
      }

      // GET /api/me
      if (url.pathname === '/api/me' && request.method === 'GET') {
        const sessionUser = await getSessionUser(request, env.DB);
        if (!sessionUser) {
          return jsonResponse({ success: false, authenticated: false }, 200);
        }

        const cards = await getUserCards(env.DB, sessionUser.userId);
        return jsonResponse({
          success: true,
          authenticated: true,
          userId: sessionUser.userId,
          username: sessionUser.username,
          cards
        });
      }

      // POST /api/logout
      if (url.pathname === '/api/logout' && request.method === 'POST') {
        const cookies = parseCookies(request.headers.get('Cookie'));
        const token = cookies[SESSION_COOKIE_NAME];
        if (token) {
          const tokenHash = await sha256Hex(token);
          await env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?1`).bind(tokenHash).run();
        }
        return jsonResponse(
          { success: true },
          200,
          { 'Set-Cookie': buildSessionCookie('', isSecure, 0) }
        );
      }

      // POST /api/sync
      if (url.pathname === '/api/sync' && request.method === 'POST') {
        const sessionUser = await getSessionUser(request, env.DB);
        if (!sessionUser) {
          return jsonResponse({ success: false, message: '登入已過期，請重新登入' }, 401);
        }

        const body = await readJsonBody(request);
        const cardsToUpsert = body && Array.isArray(body.cards) ? body.cards : [];
        if (cardsToUpsert.length === 0) {
          return jsonResponse({ success: true });
        }

        const validStates = new Set(['new', 'review', 'waiting']);
        const upsertSql = `
          INSERT INTO cards (
            user_id, card_id, front, back, last_review_time,
            interval_sec, next_review_time, is_first_answer, state, created_at
          ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
          ON CONFLICT(user_id, card_id) DO UPDATE SET
            front = excluded.front,
            back = excluded.back,
            last_review_time = excluded.last_review_time,
            interval_sec = excluded.interval_sec,
            next_review_time = excluded.next_review_time,
            is_first_answer = excluded.is_first_answer,
            state = excluded.state,
            created_at = excluded.created_at
        `;

        const statements = [];
        for (let i = 0; i < cardsToUpsert.length; i++) {
          const c = cardsToUpsert[i];
          if (!c || typeof c !== 'object') continue;
          const cardId = String(c.cardId || '').trim();
          const front = String(c.front || '').trim();
          const back = String(c.back || '').trim();
          if (!cardId || !front || !back) continue;

          const t = Number.isFinite(Number(c.t)) ? Math.round(Number(c.t)) : Date.now();
          const d = Number.isFinite(Number(c.d)) && Number(c.d) >= 1 ? Math.round(Number(c.d)) : 4;
          const nextReviewTime = Number.isFinite(Number(c.nextReviewTime)) ? Math.round(Number(c.nextReviewTime)) : t;
          const isFirstAnswer = c.isFirstAnswer ? 1 : 0;
          const state = validStates.has(String(c.state)) ? String(c.state) : 'new';
          const createdAt = Number.isFinite(Number(c.createdAt)) ? Math.round(Number(c.createdAt)) : t;

          statements.push(
            env.DB.prepare(upsertSql).bind(
              sessionUser.userId,
              cardId,
              front,
              back,
              t,
              d,
              nextReviewTime,
              isFirstAnswer,
              state,
              createdAt
            )
          );
        }

        const CHUNK_SIZE = 50;
        for (let i = 0; i < statements.length; i += CHUNK_SIZE) {
          await env.DB.batch(statements.slice(i, i + CHUNK_SIZE));
        }

        return jsonResponse({ success: true });
      }

      return jsonResponse({ success: false, message: 'API 路徑不存在' }, 404);
    } catch (err) {
      return jsonResponse(
        { success: false, message: '伺服器錯誤：' + (err && err.message ? err.message : String(err)) },
        500
      );
    }
  }
};
