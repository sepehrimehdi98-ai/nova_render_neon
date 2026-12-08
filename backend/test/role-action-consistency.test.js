'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { openStore } = require('../lib/platform/store');
const { start } = require('../product-server');
const { startPortal } = require('../../scripts/portal-server.cjs');

test('six password accounts keep role actions, private data and shared results consistent across portals and restart', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'nova-role-actions-'));
  const filename = path.join(folder, 'test.sqlite');
  const previous = process.env.APP_ORIGINS;
  const password = 'Isolated-role-consistency-2026!';
  const accounts = Object.fromEntries(['admin', 'teacher', 'student'].flatMap(role => [1, 2].map(n => [role + n, { role, username: role + n, cookie: '' }])));
  let store, app, base, checks = 0;
  const gateways = [], urls = {};
  async function launch() {
    store = await openStore({ filename, url: '' });
    app = await start({ port: 0, demo: false, store });
    base = 'http://127.0.0.1:' + app.server.address().port;
  }
  async function call(key, route, body, expected = 200, options = {}) {
    const user = accounts[key] || { role: 'student', cookie: '' };
    const origin = urls[user.role];
    const response = await fetch(origin + '/api/platform/portal/' + user.role + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { origin: options.origin || origin, 'content-type': 'application/json', cookie: options.cookie ?? user.cookie },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30000)
    });
    const data = await response.json();
    assert.equal(response.status, expected, key + ' ' + route + ': ' + JSON.stringify(data));
    checks++;
    if (response.headers.get('set-cookie') && key in accounts) {
      const cookie = response.headers.get('set-cookie');
      assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Strict/); assert.doesNotMatch(cookie, /Domain=/i);
      user.cookie = cookie.split(';')[0];
    }
    return data;
  }
  try {
    await launch();
    await app.platform.bootstrap({ username: 'admin1', name: 'مدیر یک', password });
    for (const role of ['admin', 'teacher', 'student']) {
      const gateway = startPortal({ role, port: 0, upstream: base }); gateways.push(gateway);
      await once(gateway, 'listening'); urls[role] = 'http://127.0.0.1:' + gateway.address().port;
    }
    process.env.APP_ORIGINS = Object.values(urls).join(',');
    await call('anonymous', '/me', undefined, 401);
    await call('admin1', '/login', { username: 'admin1', password });
    const second = await call('admin1', '/admin/secondary-admins', { username: 'admin2', name: 'مدیر دو', currentPassword: password, password }, 201);
    accounts.admin2.id = second.id;
    for (const key of ['teacher1', 'teacher2', 'student1', 'student2']) {
      const u = accounts[key]; u.id = (await call('admin1', '/users', { username: u.username, name: key, role: u.role, password }, 201)).id;
    }
    // Real password logins arrive together; role must come from the database, never the request.
    await Promise.all(Object.entries(accounts).map(async ([key, u]) => {
      const result = await call(key, '/login', { username: u.username, password, role: 'admin' });
      assert.equal(result.user.role, u.role); u.id = result.user.id;
    }));
    assert.equal(new Set(Object.values(accounts).map(u => u.id)).size, 6);
    const beforeCookie = accounts.student1.cookie;
    await call('student1', '/login', { username: 'student1', password: 'incorrect-password' }, 401);
    assert.equal(accounts.student1.cookie, beforeCookie);
    await call('student1', '/login', { username: "' OR 1=1 --", password }, 401);
    await call('student1', '/login', { demoRole: 'admin' }, 401);
    await call('student1', '/login', { username: 'admin2', password }, 403);
    await call('student1', '/me', undefined, 401, { cookie: beforeCookie.slice(0, -1) + (beforeCookie.endsWith('0') ? '1' : '0') });
    await call('student1', '/me', undefined, 401, { cookie: accounts.teacher1.cookie });
    for (const key of ['teacher1', 'teacher2', 'student1', 'student2']) {
      await call(key, '/users', undefined, 403);
      await call(key, '/courses', { title: 'Forbidden role mutation' }, 403);
      await call(key, '/admin/secondary-admins', { username: 'illegal', name: 'Illegal', currentPassword: password, password }, 403);
    }
    // All six roles can save their own notes; another user's ID never grants access.
    const notes = {};
    for (const key of Object.keys(accounts)) notes[key] = (await call(key, '/notes', { body: 'Private ' + key }, 200)).id;
    for (const key of Object.keys(accounts)) {
      const list = (await call(key, '/notes')).notes;
      assert.equal(list.length, 1); assert.equal(list[0].id, notes[key]);
      const foreign = key === 'student1' ? 'student2' : 'student1';
      await call(key, '/notes', { id: notes[foreign], body: 'Attempt to overwrite' }, 404);
      await call(key, '/notes/delete', { id: notes[foreign] });
    }
    assert.equal((await call('student1', '/notes')).notes[0].body, 'Private student1');
    await call('student1', '/notes', { body: 'Cross-site write' }, 403, { origin: 'https://untrusted.invalid' });
    assert.equal((await call('student1', '/notes')).notes.length, 1);
    const cid = (await call('admin2', '/courses', { title: 'Role consistency fixture' }, 201)).id;
    for (const key of ['teacher1', 'teacher2', 'student1', 'student2']) await call('admin1', '/courses/' + cid + '/members', { userId: accounts[key].id, active: true });
    const other = (await call('admin1', '/courses', { title: 'Unassigned fixture' }, 201)).id;
    for (const key of ['teacher1', 'teacher2', 'student1', 'student2']) await call(key, '/courses/' + other, undefined, 403);
    const doc = { title: 'Original publication', completion: { video: false, practice: false, quiz: false }, blocks: [{ id: 't', kind: 'text', body: 'Published content' }], exercise: { prompt: 'Try a value' }, quiz: [{ prompt: 'One?', options: ['A', 'B'], correct: 0 }] };
    const lid = (await call('teacher1', '/courses/' + cid + '/lessons', doc, 201)).id;
    await call('student1', '/lessons/' + lid, undefined, 403);
    await call('teacher2', '/lessons/' + lid + '/publish', { draftRev: 1 });
    await call('admin2', '/courses/' + cid + '/status', { status: 'published' });
    for (const key of ['student1', 'student2']) assert.equal((await call(key, '/lessons/' + lid)).content.title, doc.title);
    // Different teachers compete for the same draft: one wins and stale publication is rejected.
    const edits = await Promise.all(['teacher1', 'teacher2'].map(async (key, i) => {
      const r = await fetch(urls.teacher + '/api/platform/portal/teacher/lessons/' + lid, { method: 'POST', headers: { origin: urls.teacher, cookie: accounts[key].cookie, 'content-type': 'application/json' }, body: JSON.stringify({ ...doc, title: 'Draft ' + i, draftRev: 1 }) });
      return r.status;
    }));
    assert.deepEqual(edits.sort(), [200, 409]);
    await call('admin1', '/lessons/' + lid + '/publish', { draftRev: 1 }, 409);
    const winning = await call('teacher2', '/lessons/' + lid);
    assert.equal((await call('student2', '/lessons/' + lid)).content.title, doc.title);
    await call('admin1', '/lessons/' + lid + '/publish', { draftRev: 2 });
    for (const key of ['student1', 'student2']) assert.equal((await call(key, '/lessons/' + lid)).content.title, winning.content.title);
    // Personal lesson notes are isolated and optimistic revisions prevent silent lost edits.
    for (const key of ['student1', 'student2']) await call(key, '/lesson-note', { lessonId: lid, body: key + ' lesson note', revision: 0 });
    await call('student1', '/lesson-note', { lessonId: lid, body: 'Stale', revision: 0 }, 409);
    assert.equal((await call('student2', '/lesson-note?lessonId=' + lid)).body, 'student2 lesson note');
    const startsAt = new Date(Date.now() + 3600000).toISOString(), endsAt = new Date(Date.now() + 7200000).toISOString();
    const eventIds = [];
    for (const key of ['teacher1', 'teacher2', 'admin1', 'admin2']) {
      const event = await call(key, '/courses/' + cid + '/class-events', { title: 'Class ' + key, kind: 'class', startsAt, endsAt, lessonId: lid }, 201); eventIds.push(event.id);
    }
    for (const key of ['student1', 'student2']) {
      const plans = (await call(key, '/planner?all=1')).items;
      for (const id of eventIds) assert(plans.some(p => p.id === id));
      await call(key, '/courses/' + cid + '/class-events', { title: 'Forbidden', kind: 'class', startsAt, endsAt }, 403);
    }
    for (const key of ['teacher1', 'teacher2', 'admin1', 'admin2']) {
      const events = (await call(key, '/staff/events?course=' + cid)).events;
      for (const id of eventIds) assert(events.some(e => e.target_id === id));
    }
    const planBody = { title: 'Private plan', kind: 'study', priority: 'normal', startsAt, endsAt, courseId: cid };
    const plan = await call('student1', '/planner', planBody, 201);
    assert(!(await call('student2', '/planner?all=1')).items.some(p => p.id === plan.id));
    await call('student2', '/planner', { ...planBody, id: plan.id, revision: 1 }, 404);
    const eid = (await call('teacher2', '/courses/' + cid + '/exams', { title: 'Weighted shared exam', questions: [{ prompt: 'One', options: ['A', 'B'], correct: 0, points: 1 }, { prompt: 'Two', options: ['A', 'B'], correct: 1, points: 3 }], showResults: true, opensAt: new Date(Date.now() - 60000).toISOString(), closesAt: endsAt, durationMinutes: 30, status: 'published' }, 201)).id;
    for (const [key, answers, score] of [['student1', [0, 0], 25], ['student2', [1, 1], 75]]) {
      await call(key, '/exams/' + eid + '/start', {});
      const replies = await Promise.all([0, 1].map(() => call(key, '/exams/' + eid + '/submit', { answers, revision: 0, score: 100, userId: accounts.student1.id })));
      for (const r of replies) { assert.equal(r.attempt.score, score); assert.equal(r.summary,null); assert.equal(r.review,null); }
      assert.equal((await call(key, '/exams/' + eid + '/attempt')).attempt.score, score);
    }
    for (const key of ['teacher1', 'teacher2', 'admin1', 'admin2']) {
      const progress = await call(key, '/courses/' + cid + '/progress');
      assert.equal(progress.summary.average, 50); assert.equal(progress.summary.students, 2);
      assert.deepEqual(progress.students.map(s => s.average).sort((a, b) => a - b), [25, 75]);
    }
    assert.equal(Number((await store.tx(q => q.one("SELECT COUNT(*) AS n FROM nova_audit WHERE action='exam.submit' AND target_id=?", [eid]))).n), 2);
    await call('admin2', '/courses/' + cid + '/members', { userId: accounts.student2.id, active: false });
    await call('student2', '/lessons/' + lid, undefined, 403);
    await call('student2', '/exams/' + eid + '/attempt', undefined, 403);
    assert(!(await call('student2', '/courses')).courses.some(c => c.id === cid));
    assert.equal((await call('teacher1', '/courses/' + cid + '/progress')).summary.average, 25);
    await call('admin1', '/courses/' + cid + '/members', { userId: accounts.student2.id, active: true });
    assert.equal((await call('student2', '/exams/' + eid + '/attempt')).attempt.score, 75);
    // A real process/store restart preserves records and all six valid sessions.
    await Promise.all(gateways.splice(0).map(g => new Promise(resolve => g.close(resolve))));
    await app.close(); app = null; await launch();
    for (const role of ['admin', 'teacher', 'student']) {
      const gateway = startPortal({ role, port: 0, upstream: base }); gateways.push(gateway);
      await once(gateway, 'listening'); urls[role] = 'http://127.0.0.1:' + gateway.address().port;
    }
    process.env.APP_ORIGINS = Object.values(urls).join(',');
    await Promise.all(Object.entries(accounts).map(async ([key, u]) => assert.equal((await call(key, '/me')).user.id, u.id)));
    assert.equal((await call('student1', '/exams/' + eid + '/attempt')).attempt.score, 25);
    assert.equal((await call('student2', '/exams/' + eid + '/attempt')).attempt.score, 75);
    assert.equal((await call('student2', '/lesson-note?lessonId=' + lid)).body, 'student2 lesson note');
    // Password rotation invalidates every session of that account, without affecting peers.
    const secondSession = await call('student1', '/login', { username: 'student1', password }); assert.equal(secondSession.user.id, accounts.student1.id);
    const newerCookie = accounts.student1.cookie;
    await call('student1', '/account/password', { currentPassword: password, password: password + '-changed' });
    await call('student1', '/me', undefined, 401, { cookie: beforeCookie });
    await call('student1', '/me', undefined, 401, { cookie: newerCookie });
    assert.equal((await call('student2', '/me')).user.id, accounts.student2.id);
    await call('admin2', '/users/' + accounts.teacher2.id + '/active', { active: false });
    await call('teacher2', '/me', undefined, 401);
    assert.equal((await call('teacher1', '/me')).user.id, accounts.teacher1.id);
    await call('admin2', '/logout', {}); await call('admin2', '/me', undefined, 401);
    assert.equal((await call('admin1', '/me')).user.id, accounts.admin1.id);
    await call('student1', '/login', { username: 'student1', password }, 401);
    await call('student1', '/login', { username: 'student1', password: password + '-changed' });
    await call('student1', '/logout', {}); await call('student1', '/me', undefined, 401);
    await store.tx(q => q.run('UPDATE nova_sessions SET expires_at=? WHERE user_id=?', [new Date(Date.now() - 60000).toISOString(), accounts.student2.id]));
    await call('student2', '/me', undefined, 401);
    assert.equal((await call('teacher1', '/me')).user.id, accounts.teacher1.id);
    console.log('Six-account role consistency: ' + checks + ' HTTP checks; exact weighted reports, private isolation, restart and revocation verified.');
  } finally {
    for (const gateway of gateways) await new Promise(resolve => gateway.close(resolve));
    if (app) await app.close();
    if (previous === undefined) delete process.env.APP_ORIGINS; else process.env.APP_ORIGINS = previous;
    await fs.rm(folder, { recursive: true, force: true });
  }
});
