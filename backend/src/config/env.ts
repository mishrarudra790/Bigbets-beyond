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
  HOLD_MINUTES: z.coerce.number().min(1).default(15),

  PAYMENT_SANDBOX: bool,
  RAZORPAY_KEY_ID: z.string().default(''),
  RAZORPAY_KEY_SECRET: z.string().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().default(''),
  STRIPE_SECRET_KEY: z.string().default(''),
  STRIPE_WEBHOOK_SECRET: z.string().default(''),

  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  MAIL_FROM: z.string().default('Virtual AI Event Summit <no-reply@example.com>'),
  CONTACT_EMAIL: z.string().default(''),
});

// A blank line in .env (KEY=) means "not set", so defaults still apply.
export const env = schema.parse(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== '')));
export const isProd = env.NODE_ENV === 'production';

if (isProd) {
  const problems: string[] = [];
  if (env.JWT_SECRET.startsWith('dev-only') || env.JWT_SECRET.length < 32) problems.push('JWT_SECRET must be a random string of 32+ characters');
  if (env.LINK_SECRET.startsWith('dev-only') || env.LINK_SECRET.length < 32) problems.push('LINK_SECRET must be a random string of 32+ characters');
  if (env.PAYMENT_SANDBOX) problems.push('PAYMENT_SANDBOX must not be enabled in production');
  if (env.RAZORPAY_KEY_ID && (!env.RAZORPAY_KEY_SECRET || !env.RAZORPAY_WEBHOOK_SECRET)) problems.push('Razorpay requires KEY_SECRET and WEBHOOK_SECRET');
  if (env.STRIPE_SECRET_KEY && !env.STRIPE_WEBHOOK_SECRET) problems.push('Stripe requires STRIPE_WEBHOOK_SECRET');
  if (problems.length) throw new Error(`Unsafe production configuration:\n - ${problems.join('\n - ')}`);
}
