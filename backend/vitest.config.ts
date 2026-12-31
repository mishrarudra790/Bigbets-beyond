import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 600_000, // the first run downloads a MongoDB binary
    fileParallelism: false,
    env: { NODE_ENV: 'test', SMTP_HOST: '', ABT_MAILER_URL: '', ABT_MAILER_HMAC_SECRET: '', EMAIL_VIA_ABT_KINDS: '', CLIENT_URL: 'http://localhost:5173' },
  },
});
