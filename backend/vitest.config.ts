import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 600_000, // the first run downloads a MongoDB binary
    fileParallelism: false,
    env: { NODE_ENV: 'test', PAYMENT_SANDBOX: 'true', SMTP_HOST: '', STRIPE_SECRET_KEY: '', CLIENT_URL: 'http://localhost:5173', HOLD_MINUTES: '15' },
  },
});
