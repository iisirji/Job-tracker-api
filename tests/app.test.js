const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { createServer } = require('../src/app');
const { signToken, verifyToken, hashPassword, verifyPassword } = require('../src/auth');

let server;
let base;

before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

async function call(method, path, body, token) {
  const res = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

test('password hashing round-trips and rejects wrong passwords', () => {
  const stored = hashPassword('correct horse');
  assert.ok(verifyPassword('correct horse', stored));
  assert.ok(!verifyPassword('wrong', stored));
});

test('JWT verifies and tampering is rejected', () => {
  const token = signToken({ sub: 'u1' });
  assert.equal(verifyToken(token).sub, 'u1');
  assert.equal(verifyToken(token + 'x'), null);
  assert.equal(verifyToken('not.a.token'), null);
});

test('register, create, list, update, stats, delete flow', async () => {
  const reg = await call('POST', '/auth/register',
    { email: 'a@example.com', password: 'password123' });
  assert.equal(reg.status, 201);
  const token = reg.data.token;

  const dup = await call('POST', '/auth/register',
    { email: 'a@example.com', password: 'password123' });
  assert.equal(dup.status, 409);

  const badLogin = await call('POST', '/auth/login',
    { email: 'a@example.com', password: 'nope-nope' });
  assert.equal(badLogin.status, 401);

  const created = await call('POST', '/applications',
    { company: 'Acme', role: 'SDE Intern', location: 'Remote' }, token);
  assert.equal(created.status, 201);
  assert.equal(created.data.status, 'applied');
  const id = created.data.id;

  const invalid = await call('POST', '/applications',
    { company: 'Acme', role: 'SDE', status: 'hired!!' }, token);
  assert.equal(invalid.status, 400);

  const missing = await call('POST', '/applications', { company: 'Acme' }, token);
  assert.equal(missing.status, 400);

  const updated = await call('PATCH', `/applications/${id}`,
    { status: 'interview' }, token);
  assert.equal(updated.data.status, 'interview');

  const list = await call('GET', '/applications?status=interview', null, token);
  assert.equal(list.data.applications.length, 1);

  const stats = await call('GET', '/stats', null, token);
  assert.equal(stats.data.total, 1);
  assert.equal(stats.data.byStatus.interview, 1);

  const noAuth = await call('GET', '/applications');
  assert.equal(noAuth.status, 401);

  // Another user cannot see or delete the first user's application.
  const reg2 = await call('POST', '/auth/register',
    { email: 'b@example.com', password: 'password123' });
  const other = await call('GET', `/applications/${id}`, null, reg2.data.token);
  assert.equal(other.status, 404);

  const deleted = await call('DELETE', `/applications/${id}`, null, token);
  assert.equal(deleted.status, 200);
  const gone = await call('GET', `/applications/${id}`, null, token);
  assert.equal(gone.status, 404);
});
