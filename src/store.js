// In-memory store. Data resets on restart — swapping this module for a real
// database (MongoDB/Postgres) is the obvious next step; routes only use the
// functions below, so nothing else would need to change.
const crypto = require('node:crypto');

const STATUSES = ['applied', 'screening', 'interview', 'offer', 'rejected', 'withdrawn'];

const users = new Map();        // email -> { id, email, passwordHash }
const applications = new Map(); // id -> application

function createUser(email, passwordHash) {
  const user = { id: crypto.randomUUID(), email, passwordHash };
  users.set(email, user);
  return user;
}

function findUserByEmail(email) {
  return users.get(email) || null;
}

function createApplication(ownerId, fields) {
  const now = new Date().toISOString();
  const app = {
    id: crypto.randomUUID(),
    ownerId,
    company: fields.company,
    role: fields.role,
    status: fields.status || 'applied',
    location: fields.location || '',
    salary: fields.salary || '',
    link: fields.link || '',
    notes: fields.notes || '',
    appliedAt: fields.appliedAt || now.slice(0, 10),
    createdAt: now,
    updatedAt: now,
  };
  applications.set(app.id, app);
  return app;
}

function listApplications(ownerId, status) {
  return [...applications.values()]
    .filter((a) => a.ownerId === ownerId && (!status || a.status === status))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function getApplication(ownerId, id) {
  const app = applications.get(id);
  return app && app.ownerId === ownerId ? app : null;
}

function updateApplication(ownerId, id, fields) {
  const app = getApplication(ownerId, id);
  if (!app) return null;
  Object.assign(app, fields, { updatedAt: new Date().toISOString() });
  return app;
}

function deleteApplication(ownerId, id) {
  if (!getApplication(ownerId, id)) return false;
  applications.delete(id);
  return true;
}

function statsFor(ownerId) {
  const mine = listApplications(ownerId);
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const app of mine) byStatus[app.status] += 1;
  return { total: mine.length, byStatus };
}

module.exports = {
  STATUSES, createUser, findUserByEmail, createApplication,
  listApplications, getApplication, updateApplication,
  deleteApplication, statsFor,
};
