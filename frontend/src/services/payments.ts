import { post, tokenHeader } from './api';

interface PayuForm { url: string; fields: Record<string, string> }

/** Runs a purchase step. If the price moved since it was shown, the buyer is asked before it is repeated. */
export async function withPrice<T>(shown: number | undefined, step: (expectedPrice: number | undefined) => Promise<T>): Promise<T> {
  try {
    return await step(shown);
  } catch (e: any) {
    const error = e?.response?.data?.error;
    if (error?.code !== 'PRICE_CHANGED' || !window.confirm(`The price has changed to ${rupees(error.details.price)}. Do you want to continue with this amount?`)) throw e;
    return withPrice(error.details.price, step);
  }
}

/** Sends the buyer to PayU's secure page (cards, UPI and QR are all chosen there). No card details touch this site. */
export async function payNow(registrationId: string, token: string, amount?: number) {
  const { url, fields } = await withPrice(amount, (expectedPrice) => post<PayuForm>(`/payments/payu/start/${registrationId}`, { expectedPrice }, tokenHeader(token)));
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
