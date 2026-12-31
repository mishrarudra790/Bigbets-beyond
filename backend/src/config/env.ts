import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true } as dotenv.DotenvConfigOptions);

const bool = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(5000),
  MONGODB_URI: z.string().default('mongodb://127.0.0.1:27018/ai_summit?replicaSet=rs0'),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  JWT_SECRET: z.string().default('dev-only-jwt-secret-change-me-please-0000'),
  LINK_SECRET: z.string().default('dev-only-link-secret-change-me-please-000'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  TRUST_PROXY: z.coerce.number().default(1),
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  MAIL_FROM: z.string().default('Virtual AI Event Summit <no-reply@example.com>'),
  // ABT-Mailer (Amazon SES). EMAIL_VIA_ABT_KINDS is * or a comma list of email types; anything else uses SMTP.
  ABT_MAILER_URL: z.string().default(''),
  ABT_MAILER_HMAC_SECRET: z.string().default(''),
  EMAIL_VIA_ABT_KINDS: z.string().default(''),
  MAIL_FROM_EMAIL: z.string().default('team@abtalks.in'),
  MAIL_FROM_NAME: z.string().default('ABTalksOnAI'),
  CONTACT_EMAIL: z.string().default(''),
  CRON_SECRET: z.string().default(''),
  // Video for the small rooms. Without JITSI_DOMAIN the rooms say so instead of faking a meeting.
  JITSI_DOMAIN: z.string().default(''),
  JITSI_APP_ID: z.string().default(''),
  JITSI_APP_SECRET: z.string().default(''),
  // PayU. Leave blank to keep paid registration unavailable. Never commit these.
  PAYU_KEY: z.string().default(''),
  PAYU_SALT: z.string().default(''),
  PAYU_MODE: z.enum(['test', 'live']).default('test'),
});

// A blank line in .env (KEY=) means "not set", so defaults still apply.
export const env = schema.parse(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== '')));
export const isProd = env.NODE_ENV === 'production';

if (isProd) {
  const problems: string[] = [];
  if (env.JWT_SECRET.startsWith('dev-only') || env.JWT_SECRET.length < 32) problems.push('JWT_SECRET must be a random string of 32+ characters');
  if (env.LINK_SECRET.startsWith('dev-only') || env.LINK_SECRET.length < 32) problems.push('LINK_SECRET must be a random string of 32+ characters');
  if (problems.length) throw new Error(`Unsafe production configuration:\n - ${problems.join('\n - ')}`);
}
