import { boot, createUser, emitAck } from './helpers.js';
import { User } from '../models/User.js';

let ctx;
beforeAll(async () => { ctx = await boot('lms_t1'); });
afterAll(async () => { await ctx.close(); });

describe('authentication & accounts', () => {
  test('no public registration route exists', async () => {
    for (const p of ['/api/auth/register', '/api/auth/signup', '/api/register']) {
      const r = await ctx.api.post(p).send({ name: 'x', email: 'x@x.io', password: 'Abcdefg1', role: 'student' });
      expect(r.status).toBe(404);
    }
  });

  test('admin creates trainer and student; passwords are bcrypt hashed', async () => {
    const t = await createUser(ctx, 'trainer', 1);
    const s = await createUser(ctx, 'student', 1);
    expect(t.status).toBe(200);
    expect(s.user.role).toBe('student');
    const raw = await User.findOne({ email: 'trainer1@test.io' }).select('+passwordHash');
    expect(raw.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(raw.passwordHash).not.toContain(t.password);
    ctx.t1 = t; ctx.s1 = s;
  });

  test('wrong password, unknown email and wrong portal give the same invalid message', async () => {
    const a = await ctx.api.post('/api/auth/login').send({ email: 'trainer1@test.io', password: 'Nope12345', portal: 'trainer' });
    const b = await ctx.api.post('/api/auth/login').send({ email: 'ghost@test.io', password: 'Nope12345', portal: 'trainer' });
    const c = await ctx.api.post('/api/auth/login').send({ email: 'trainer1@test.io', password: ctx.t1.password, portal: 'student' });
    for (const r of [a, b, c]) { expect(r.status).toBe(401); expect(r.body.message).toBe('Invalid email or password'); }
  });

  test('role-based access: student/trainer cannot use admin APIs', async () => {
    expect((await ctx.api.get('/api/admin/users').set(ctx.s1.h)).status).toBe(403);
    expect((await ctx.api.post('/api/admin/users').set(ctx.t1.h).send({ name: 'Evil', email: 'e@e.io', role: 'student' })).status).toBe(403);
    expect((await ctx.api.get('/api/admin/users')).status).toBe(401);
  });

  test('validation: duplicate email, bad email, weak password', async () => {
    const dup = await ctx.api.post('/api/admin/users').set(ctx.adminAuth.h).send({ name: 'Dup', email: 'student1@test.io', role: 'student' });
    expect(dup.status).toBe(409);
    expect((await ctx.api.post('/api/admin/users').set(ctx.adminAuth.h).send({ name: 'Bad', email: 'nope', role: 'student' })).status).toBe(400);
    expect((await ctx.api.post('/api/admin/users').set(ctx.adminAuth.h).send({ name: 'Weak', email: 'w@w.io', role: 'student', password: 'abc' })).status).toBe(400);
  });

  test('deactivation: blocks login with inactive message AND kills existing sessions immediately', async () => {
    const x = await createUser(ctx, 'student', 9);
    expect((await ctx.api.get('/api/auth/me').set(x.h)).status).toBe(200);
    const sock = await ctx.connect(x.token);
    const gone = new Promise((r) => sock.on('account:deactivated', r));
    const dc = new Promise((r) => sock.on('disconnect', r));
    const off = await ctx.api.patch(`/api/admin/users/${x.id}/status`).set(ctx.adminAuth.h).send({ status: 'inactive' });
    expect(off.body.user.status).toBe('inactive');
    await gone; await dc;
    const me = await ctx.api.get('/api/auth/me').set(x.h);
    expect(me.status).toBe(403);
    expect(me.body.code).toBe('ACCOUNT_INACTIVE');
    const login = await ctx.api.post('/api/auth/login').send({ email: x.email, password: x.password, portal: 'student' });
    expect(login.status).toBe(403);
    expect(login.body.message).toMatch(/inactive/i);
    await expect(ctx.connect(x.token)).rejects.toThrow();
    await ctx.api.patch(`/api/admin/users/${x.id}/status`).set(ctx.adminAuth.h).send({ status: 'active' });
    expect((await ctx.api.get('/api/auth/me').set(x.h)).status).toBe(200);
  });

  test('deleted account loses access', async () => {
    const x = await createUser(ctx, 'student', 8);
    expect((await ctx.api.delete(`/api/admin/users/${x.id}`).set(ctx.adminAuth.h)).status).toBe(200);
    expect((await ctx.api.get('/api/auth/me').set(x.h)).status).toBe(401);
  });

  test('admin can change own password (validated); trainers cannot', async () => {
    const bad = await ctx.api.post('/api/profile/password').set(ctx.adminAuth.h).send({ currentPassword: 'Admin@12345', newPassword: 'short', confirmPassword: 'short' });
    expect(bad.status).toBe(400);
    const mismatch = await ctx.api.post('/api/profile/password').set(ctx.adminAuth.h).send({ currentPassword: 'Admin@12345', newPassword: 'Newpass123', confirmPassword: 'Newpass124' });
    expect(mismatch.status).toBe(400);
    expect((await ctx.api.post('/api/profile/password').set(ctx.t1.h).send({ currentPassword: 'x', newPassword: 'Newpass123', confirmPassword: 'Newpass123' })).status).toBe(403);
    const ok = await ctx.api.post('/api/profile/password').set(ctx.adminAuth.h).send({ currentPassword: 'Admin@12345', newPassword: 'Newpass123', confirmPassword: 'Newpass123' });
    expect(ok.status).toBe(200);
    expect((await ctx.login('admin@test.io', 'Newpass123', 'admin')).status).toBe(200);
    await ctx.api.post('/api/profile/password').set(ctx.adminAuth.h).send({ currentPassword: 'Newpass123', newPassword: 'Admin@12345', confirmPassword: 'Admin@12345' });
  });

  test('login and logout are recorded in the activity log', async () => {
    await ctx.api.post('/api/auth/logout').set(ctx.t1.h);
    const { ActivityLog } = await import('../models/Comms.js');
    expect(await ActivityLog.countDocuments({ action: 'login' })).toBeGreaterThan(0);
    expect(await ActivityLog.countDocuments({ action: 'logout', role: 'trainer' })).toBe(1);
    expect(await ActivityLog.countDocuments({ action: 'login_failed' })).toBeGreaterThan(0);
  });
});

describe('teams & real-time assignment sync', () => {
  test('team creation syncs trainer + student portals over Socket.IO and enforces single-team rule', async () => {
    const ts = await ctx.connect(ctx.t1.token);
    const ss = await ctx.connect(ctx.s1.token);
    const tEvt = new Promise((r) => ts.on('assignment:changed', r));
    const sEvt = new Promise((r) => ss.on('assignment:changed', r));
    const tn = new Promise((r) => ts.on('notification:new', r));
    const r = await ctx.api.post('/api/admin/teams').set(ctx.adminAuth.h).send({ name: 'Alpha', trainerId: ctx.t1.id, studentIds: [ctx.s1.id] });
    expect(r.status).toBe(201);
    expect((await tEvt).type).toBe('team');
    expect((await sEvt).type).toBe('team');
    expect((await tn).title).toMatch(/New students/);

    const prof = await ctx.api.get('/api/profile').set(ctx.s1.h);
    expect(prof.body.trainer.name).toBe('trainer 1');
    const t2 = await createUser(ctx, 'trainer', 2);
    const clash = await ctx.api.post('/api/admin/teams').set(ctx.adminAuth.h).send({ name: 'Beta', trainerId: t2.id, studentIds: [ctx.s1.id] });
    expect(clash.status).toBe(409);
    const dupIds = await ctx.api.post('/api/admin/teams').set(ctx.adminAuth.h).send({ name: 'Gamma', trainerId: t2.id, studentIds: [ctx.s1.id, ctx.s1.id] });
    expect(dupIds.status).toBe(400);
    const wrong = await ctx.api.post('/api/admin/teams').set(ctx.adminAuth.h).send({ name: 'Delta', trainerId: ctx.s1.id, studentIds: [] });
    expect(wrong.status).toBe(400);
    ctx.team = r.body.team;
  });

  test('chat socket is refused for unassigned pairs (set up later)', async () => {
    const s2 = await createUser(ctx, 'student', 2);
    const sock = await ctx.connect(s2.token);
    const ack = await emitAck(sock, 'chat:send', { toUserId: ctx.t1.id, text: 'hi' });
    expect(ack.ok).toBe(false);
  });

  test('removing a student updates the team; deleting a team frees students', async () => {
    const s3 = await createUser(ctx, 'student', 3);
    const add = await ctx.api.patch(`/api/admin/teams/${ctx.team._id}`).set(ctx.adminAuth.h).send({ studentIds: [ctx.s1.id, s3.id] });
    expect(add.body.team.students).toHaveLength(2);
    const rm = await ctx.api.patch(`/api/admin/teams/${ctx.team._id}`).set(ctx.adminAuth.h).send({ studentIds: [ctx.s1.id] });
    expect(rm.body.team.students).toHaveLength(1);
    const t2 = await User.findOne({ email: 'trainer2@test.io' });
    const mv = await ctx.api.post('/api/admin/teams').set(ctx.adminAuth.h).send({ name: 'Beta', trainerId: String(t2._id), studentIds: [s3.id] });
    expect(mv.status).toBe(201);
    expect((await ctx.api.delete(`/api/admin/teams/${mv.body.team._id}`).set(ctx.adminAuth.h)).status).toBe(200);
  });
});
