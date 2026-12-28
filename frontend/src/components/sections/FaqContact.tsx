import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { useEvent } from '../../context/EventContext';
import { errorMessage, post } from '../../services/api';
import { Alert, ArrowOut, Fancy, Field, SectionHead } from '../ui';

export function Faqs() {
  const faqs = [
    ['Is the summit online?', 'Yes. It is a global virtual event, so you can join from anywhere.'],
    ['Who is it for?', 'Senior professionals, founders, AI experts and students.'],
    ['When is my seat confirmed?', 'Immediately after you register. Log in with your email and password to see your booking.'],
    ['How do I join my virtual room?', 'Once you are confirmed and assigned to a room, log in and press "Join room".'],
  ];
  return (
    <section id="faqs" className="section">
      <div className="container-x grid gap-8 lg:grid-cols-[2fr_3fr] lg:gap-16">
        <div>
          <p className="eyebrow">Attendee guide</p>
          <h2 className="h-section"><Fancy text="Good questions" /></h2>
          <Link to="/#contact" className="btn-ghost mt-7">Contact us<ArrowOut /></Link>
        </div>
        <div className="rows">
          {faqs.map(([q, a]) => (
            <details key={q} className="group border-b border-[#b8d6ff30]">
              <summary className="flex min-h-[76px] cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-medium tracking-[-0.015em] transition hover:text-neon">
                {q}<span aria-hidden className="text-2xl font-normal text-neon transition group-open:rotate-45">+</span>
              </summary>
              <p className="max-w-2xl pb-7 leading-relaxed text-soft">{a}</p>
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
    <section id="contact" className="section">
      <div className="container-x grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
        <div>
          <SectionHead eyebrow="Contact the organizers" title="Get in touch" text="Questions about registration, speaking or partnerships? Send us a note." />
          {event?.contactEmail && <a className="text-neon underline" href={`mailto:${event.contactEmail}`}>{event.contactEmail}</a>}
        </div>
        <form onSubmit={submit} noValidate className="glass grid gap-5 p-6 sm:grid-cols-2 sm:p-9">
          <Field label="Name" error={errors.name?.message}><input className="input" autoComplete="name" {...register('name')} /></Field>
          <Field label="Email" error={errors.email?.message}><input className="input" type="email" autoComplete="email" {...register('email')} /></Field>
          <div className="sm:col-span-2"><Field label="Subject" error={errors.subject?.message}><input className="input" {...register('subject')} /></Field></div>
          <div className="sm:col-span-2"><Field label="Message" error={errors.message?.message}><textarea className="input" rows={4} {...register('message')} /></Field></div>
          <div className="space-y-3 sm:col-span-2">
            <button className="btn-primary w-full sm:w-auto" disabled={isSubmitting}>{isSubmitting ? 'Sending…' : 'Send message'}</button>
            {result && <Alert tone={result.tone}>{result.text}</Alert>}
          </div>
        </form>
      </div>
    </section>
  );
}
