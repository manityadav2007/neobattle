import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import passport from '../config/passport';
import authRoutes from '../routes/auth.routes';

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use(passport.initialize());
  app.use('/api/auth', authRoutes);
  return app;
}

test('auth - removed Google/Discord OAuth and exchange endpoints return 404', async () => {
  const app = createTestApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;

  try {
    const getRoutes = [
      '/api/auth/google',
      '/api/auth/google/callback',
      '/api/auth/discord',
      '/api/auth/discord/callback',
    ];

    for (const route of getRoutes) {
      const res = await fetch(`http://127.0.0.1:${port}${route}`, { redirect: 'manual' });
      assert.equal(res.status, 404, `Expected 404 for removed route GET ${route}`);
    }

    const exchangeRes = await fetch(`http://127.0.0.1:${port}/api/auth/oauth-exchange`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'test-code' }),
    });
    assert.equal(exchangeRes.status, 404, 'Expected 404 for removed route POST /api/auth/oauth-exchange');
  } finally {
    server.close();
  }
});

test('auth - standard email/password login validation remains active', async () => {
  const app = createTestApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email', password: '' }),
    });

    assert.equal(res.status, 400, 'Expected 400 for invalid login payload');
    const body = await res.json();
    assert.equal(body.success, false);
  } finally {
    server.close();
  }
});
