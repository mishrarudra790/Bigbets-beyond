import { createHmac } from 'crypto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// The mailer is never really called: fetch is replaced, and the address and secret are made up.
const secret = 'test-secret';
let sendMail: typeof import('../src/services/email').sendMail;
beforeAll(async () => {
  Object.assign(process.env, { ABT_MAILER_URL: 'https://mailer.invalid', ABT_MAILER_HMAC_SECRET: secret, EMAIL_VIA_ABT_KINDS: '*' });
  const { EmailLog } = await import('../src/models');
  vi.spyOn(EmailLog, 'create').mockResolvedValue({} as never);
  ({ sendMail } = await import('../src/services/email'));
});
afterEach(() => vi.unstubAllGlobals());

const answer = (status: number, body: object) => {
  const fetch = vi.fn(async (..._: any[]) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
};
const mail = { title: 'Reset your password', paragraphs: ['Dear Asha,'], account: true, button: { label: 'Reset My Password', url: 'https://site.invalid/reset-password#token=abc' } };

describe('ABT-Mailer', () => {
  it('sends a signed request from the team address', async () => {
    const fetch = answer(200, { status: 'enqueued' });
    expect(await sendMail('asha@abtalks.in', 'password_reset', 'Reset Your ABTalksOnAI Password', mail)).toBe('sent');
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toBe('https://mailer.invalid/api/emails/transactional');
    const at = init.headers['X-ABTalks-Timestamp'];
    expect(init.headers['X-ABTalks-Signature']).toBe(`v1=${createHmac('sha256', secret).update(`${at}.${init.body}`).digest('hex')}`);
    expect(JSON.parse(init.body)).toMatchObject({
      eventType: 'summit.password_reset', recipient: { email: 'asha@abtalks.in' }, sensitive: true, category: 'TRANSACTIONAL_ESSENTIAL',
      content: { subject: 'Reset Your ABTalksOnAI Password' }, overrides: { fromEmail: 'team@abtalks.in', fromName: 'ABTalksOnAI' },
    });
  });

  it('reports a refusal as failed, and never mails a made-up test address', async () => {
    answer(401, { error: 'bad signature' });
    expect(await sendMail('asha@abtalks.in', 'password_reset', 'x', mail)).toBe('failed');
    const fetch = answer(200, { status: 'enqueued' });
    expect(await sendMail('asha@example.test', 'password_reset', 'x', mail)).toBe('not_configured');
    expect(fetch).not.toHaveBeenCalled();
  });
});
