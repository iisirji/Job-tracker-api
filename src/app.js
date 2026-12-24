// REST API for tracking job applications. Plain node:http, zero dependencies.
const http = require('node:http');
const { signToken, verifyToken, hashPassword, verifyPassword } = require('./auth');
const store = require('./store');

function send(res, code, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) reject(new Error('body too large'));
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch { reject(new Error('invalid JSON')); }
    });
    req.on('error', reject);
  });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateApplication(body, partial = false) {
  const errors = [];
  const clean = {};
  for (const field of ['company', 'role']) {
    if (body[field] !== undefined) {
      if (typeof body[field] !== 'string' || !body[field].trim()) {
        errors.push(`${field} must be a non-empty string`);
      } else clean[field] = body[field].trim();
    } else if (!partial) errors.push(`${field} is required`);
  }
  if (body.status !== undefined) {
    if (!store.STATUSES.includes(body.status)) {
      errors.push(`status must be one of: ${store.STATUSES.join(', ')}`);
    } else clean.status = body.status;
  }
  for (const field of ['location', 'salary', 'link', 'notes', 'appliedAt']) {
    if (body[field] !== undefined) {
      if (typeof body[field] !== 'string') errors.push(`${field} must be a string`);
      else clean[field] = body[field].trim();
    }
  }
  return { errors, clean };
}

function requireAuth(req, res) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  const payload = token && verifyToken(token);
  if (!payload) {
    send(res, 401, { error: 'missing or invalid token' });
    return null;
  }
  return payload;
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;

  if (req.method === 'GET' && path === '/health') {
    return send(res, 200, { status: 'ok' });
  }

  if (req.method === 'POST' && path === '/auth/register') {
    const body = await readJson(req);
    if (!EMAIL_RE.test(body.email || '')) {
      return send(res, 400, { error: 'a valid email is required' });
    }
    if (typeof body.password !== 'string' || body.password.length < 8) {
      return send(res, 400, { error: 'password must be at least 8 characters' });
    }
    if (store.findUserByEmail(body.email)) {
      return send(res, 409, { error: 'email already registered' });
    }
    const user = store.createUser(body.email, hashPassword(body.password));
    return send(res, 201, { token: signToken({ sub: user.id, email: user.email }) });
  }

  if (req.method === 'POST' && path === '/auth/login') {
    const body = await readJson(req);
    const user = store.findUserByEmail(body.email || '');
    if (!user || !verifyPassword(body.password || '', user.passwordHash)) {
      return send(res, 401, { error: 'invalid email or password' });
    }
    return send(res, 200, { token: signToken({ sub: user.id, email: user.email }) });
  }

  if (path === '/applications' || path.startsWith('/applications/') || path === '/stats') {
    const auth = requireAuth(req, res);
    if (!auth) return;

    if (req.method === 'GET' && path === '/stats') {
      return send(res, 200, store.statsFor(auth.sub));
    }
    if (req.method === 'POST' && path === '/applications') {
      const { errors, clean } = validateApplication(await readJson(req));
      if (errors.length) return send(res, 400, { errors });
      return send(res, 201, store.createApplication(auth.sub, clean));
    }
    if (req.method === 'GET' && path === '/applications') {
      const status = url.searchParams.get('status') || undefined;
      if (status && !store.STATUSES.includes(status)) {
        return send(res, 400, { error: `status must be one of: ${store.STATUSES.join(', ')}` });
      }
      return send(res, 200, { applications: store.listApplications(auth.sub, status) });
    }
    const id = path.split('/')[2];
    if (id && req.method === 'GET') {
      const app = store.getApplication(auth.sub, id);
      return app ? send(res, 200, app) : send(res, 404, { error: 'not found' });
    }
    if (id && req.method === 'PATCH') {
      const { errors, clean } = validateApplication(await readJson(req), true);
      if (errors.length) return send(res, 400, { errors });
      const app = store.updateApplication(auth.sub, id, clean);
      return app ? send(res, 200, app) : send(res, 404, { error: 'not found' });
    }
    if (id && req.method === 'DELETE') {
      return store.deleteApplication(auth.sub, id)
        ? send(res, 200, { deleted: true })
        : send(res, 404, { error: 'not found' });
    }
  }

  return send(res, 404, { error: 'not found' });
}

function createServer() {
  return http.createServer((req, res) => {
    handle(req, res).catch((err) => send(res, 400, { error: err.message }));
  });
}

if (require.main === module) {
  const port = process.env.PORT || 3000;
  createServer().listen(port, () =>
    console.log(`job-tracker-api listening on http://localhost:${port}`));
}

module.exports = { createServer, validateApplication };
