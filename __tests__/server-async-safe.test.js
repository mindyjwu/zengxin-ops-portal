/** 非同步路由出錯（例如資料庫斷線）要回 500，不能變成 unhandled rejection 讓程序結束。 */
const request = require('supertest');
const express = require('express');
const { createApp } = require('../server/app');
require('../server/async-safe');

describe('async route errors', () => {
  test('a database that starts failing gives 500 on every call and no unhandled rejection', async () => {
    const { createDb } = require('../server/db');
    const { seed } = require('../server/seed');
    const real = await createDb(); await seed(real);
    let broken = false;
    const db = { ...real, query: (...a) => (broken ? Promise.reject(new Error('db down')) : real.query(...a)) };
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const app = createApp({ db, verifyGoogle: async () => ({ email: 'a@example.test', emailVerified: true, hd: 'corp.test' }), config: { sessionSecret: 'x'.repeat(40), allowedDomain: 'corp.test' } });
    const login = await request(app).post('/auth/google').send({ idToken: 'x' });
    const cookie = login.headers['set-cookie'];
    expect(login.status).toBe(200);
    broken = true;
    const rejections = [];
    const onRej = e => rejections.push(e);
    process.on('unhandledRejection', onRej);
    const r1 = await request(app).get('/api/requests').set('Cookie', cookie);
    const r2 = await request(app).get('/api/requests').set('Cookie', cookie);
    await new Promise(r => setTimeout(r, 50));
    process.off('unhandledRejection', onRej);
    spy.mockRestore(); broken = false; await real.close();
    expect([r1.status, r2.status]).toEqual([500, 500]);
    expect(rejections).toEqual([]);
  });

  test('async and sync throws become a json 500; normal async handlers still work', async () => {
    const app = express();
    app.get('/x', async () => { throw new Error('boom'); });
    app.get('/y', () => { throw new Error('sync boom'); });
    app.get('/ok', async (req, res) => res.json({ ok: true }));
    app.use((err, req, res, next) => res.status(500).json({ error: 'server_error' }));   // eslint-disable-line no-unused-vars
    expect((await request(app).get('/x')).body).toEqual({ error: 'server_error' });
    expect((await request(app).get('/y')).body).toEqual({ error: 'server_error' });
    expect((await request(app).get('/ok')).body).toEqual({ ok: true });
  });
});
