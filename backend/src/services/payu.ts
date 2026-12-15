import crypto from 'crypto';
import { env } from '../config/env';
import { clientUrls, safeEqual } from '../utils';

export const payuConfigured = () => Boolean(env.PAYU_KEY && env.PAYU_SALT);
export const payuUrl = () => (env.PAYU_MODE === 'live' ? 'https://secure.payu.in/_payment' : 'https://test.payu.in/_payment');
/** PayU posts the buyer back here (and its server-to-server webhook can use the same address). */
export const payuReturnUrl = () => `${clientUrls[0]}/api/payments/payu/return`;

const sha512 = (s: string) => crypto.createHash('sha512').update(s).digest('hex');
export const money = (n: number) => n.toFixed(2);

// PayU rejects most punctuation in these fields.
const plain = (s: string, max: number) => s.replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export interface PayuOrder { txnid: string; amount: number; productinfo: string; firstname: string; email: string; phone: string; registrationId: string }

/** The form fields the browser posts to PayU. The salt never leaves the server; only the hash does. */
export function buildPayuRequest(o: PayuOrder) {
  const fields = {
    key: env.PAYU_KEY,
    txnid: o.txnid,
    amount: money(o.amount),
    productinfo: plain(o.productinfo, 100) || 'Summit ticket',
    firstname: plain(o.firstname, 60).split(' ')[0] || 'Guest',
    email: o.email,
    phone: o.phone.replace(/\D/g, '').slice(-10),
    surl: payuReturnUrl(),
    furl: payuReturnUrl(),
    udf1: o.registrationId,
    udf2: '', udf3: '', udf4: '', udf5: '',
  };
  const hash = sha512([fields.key, fields.txnid, fields.amount, fields.productinfo, fields.firstname, fields.email, fields.udf1, fields.udf2, fields.udf3, fields.udf4, fields.udf5, '', '', '', '', '', env.PAYU_SALT].join('|'));
  return { url: payuUrl(), fields: { ...fields, hash } };
}

/** Checks the hash PayU sends with every result, so a forged "success" is rejected. */
export function verifyPayuResponse(b: Record<string, string>) {
  const parts = [env.PAYU_SALT, b.status, '', '', '', '', '', b.udf5 ?? '', b.udf4 ?? '', b.udf3 ?? '', b.udf2 ?? '', b.udf1 ?? '', b.email, b.firstname, b.productinfo, b.amount, b.txnid, b.key];
  if (b.additionalCharges) parts.unshift(b.additionalCharges);
  if (!b.hash || b.key !== env.PAYU_KEY) return false;
  return safeEqual(sha512(parts.join('|')), String(b.hash).toLowerCase());
}
