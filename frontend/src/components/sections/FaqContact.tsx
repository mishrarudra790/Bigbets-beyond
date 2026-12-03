import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useEvent } from '../../context/EventContext';
import { errorMessage, post } from '../../services/api';
import { Alert, Field, SectionHead } from '../ui';

export function Faqs() {
  const { event } = useEvent();
  const faqs = [
    ['Is the summit online?', 'Yes. It is a global virtual event, so you can join from anywhere.'],
    ['Who is it for?', 'Senior professionals, founders, AI experts and students.'],
    ['How does approval work?', 'Free applications stay pending until the organizing team reviews them. Some paid passes also need approval. You will be emailed either way.'],
    ['How long is my seat held while paying?', `A paid seat is held for ${event?.payments.holdMinutes ?? 15} minutes. If payment is not completed, the seat is released.`],
    ['Which payment methods are accepted?', 'UPI, debit cards, credit cards and net banking, plus international cards where the payment provider supports them. Card details are handled by the provider and never stored by us.'],
    ['How do I join my virtual room?', 'Once you are confirmed and assigned to a room, open your private booking link and press "Join room".'],
    ['Can I get a refund?', 'Refunds are reviewed and issued by the organizers. Use the contact form with your Registration ID.'],
  ];
  return (
    <section id="faqs" className="border-t border-white/5 py-20">
      <div className="container-x">
        <SectionHead eyebrow="FAQs" title="Good questions, answered" />
        <div className="max-w-3xl space-y-3">
          {faqs.map(([q, a]) => (
            <details key={q} className="glass group px-5">
              <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-4 font-medium">
                {q}<span className="text-xl text-gold transition group-open:rotate-45">+</span>
              </summary>
              <p className="pb-5 text-sm text-soft">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

const schema = z.object({
  name: z.string().trim().min(2, 'Enter your name'),
  email: z.string().trim().email('Enter a valid email'),
  subject: z.string().trim().min(1, 'Add a subject'),
  message: z.string().trim().min(10, 'At least 10 characters').max(3000),
});

export function Contact() {
  const { event } = useEvent();
  const [result, setResult] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });

  const submit = handleSubmit(async (values) => {
    try {
      await post('/contact', values);
      reset();
      setResult({ tone: 'success', text: 'Thank you. Your message has been received.' });
    } catch (e) {
      setResult({ tone: 'error', text: errorMessage(e) });
    }
  });

  return (
    <section id="contact" className="border-t border-white/5 py-20">
      <div className="container-x grid gap-10 lg:grid-cols-2">
        <div>
          <SectionHead eyebrow="Contact" title="Talk to the organizers" text="Questions about registration, speaking or partnerships? Send us a note." />
          {event?.contactEmail && <a className="text-gold underline" href={`mailto:${event.contactEmail}`}>{event.contactEmail}</a>}
        </div>
        <form onSubmit={submit} noValidate className="glass grid gap-4 p-6 sm:grid-cols-2">
          <Field label="Name" error={errors.name?.message}><input className="input" autoComplete="name" {...register('name')} /></Field>
          <Field label="Email" error={errors.email?.message}><input className="input" type="email" autoComplete="email" {...register('email')} /></Field>
          <div className="sm:col-span-2"><Field label="Subject" error={errors.subject?.message}><input className="input" {...register('subject')} /></Field></div>
          <div className="sm:col-span-2"><Field label="Message" error={errors.message?.message}><textarea className="input" rows={4} {...register('message')} /></Field></div>
          <div className="space-y-3 sm:col-span-2">
            <button className="btn-gold w-full sm:w-auto" disabled={isSubmitting}>{isSubmitting ? 'Sending…' : 'Send message'}</button>
            {result && <Alert tone={result.tone}>{result.text}</Alert>}
          </div>
        </form>
      </div>
    </section>
  );
}
