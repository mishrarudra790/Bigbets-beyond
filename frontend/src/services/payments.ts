import { post, tokenHeader } from './api';

interface PayuForm { url: string; fields: Record<string, string> }

/** Sends the buyer to PayU's secure page (cards, UPI and QR are all chosen there). No card details touch this site. */
export async function payNow(registrationId: string, token: string) {
  const { url, fields } = await post<PayuForm>(`/payments/payu/start/${registrationId}`, undefined, tokenHeader(token));
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = url;
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}

export const rupees = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0 })}`;
