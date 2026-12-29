import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { useEvent } from '../../context/EventContext';
import { errorMessage, post } from '../../services/api';
import { addQuestion, useQuestions } from '../../services/questions';
import { dateTime } from '../../utils/format';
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

/** Every question sent from this browser, newest first, each with its answer. */
function MyQuestions() {
  const { list } = useQuestions();
  if (!list.length) return null;
  return (
    <div className="mt-6">
      <h3 className="font-semibold text-ice">Your questions and replies ({list.length})</h3>
      <ul className="mt-3 max-h-80 space-y-3 overflow-y-auto pr-1 text-sm">
        {list.map((q) => (
          <li key={q.id} className="glass p-4">
            <p className="break-words font-medium text-ice">{q.subject}</p>
            <p className="text-xs text-soft">{dateTime(q.createdAt)}</p>
            <p className="mt-1 whitespace-pre-line break-words text-soft">{q.message}</p>
            {q.reply
              ? <p className="mt-2 whitespace-pre-line break-words border-l-2 border-neon pl-3 text-ice"><b className="block text-xs text-neon">Reply</b>{q.reply}</p>
              : <p className="mt-2 text-xs text-neon">Waiting for a reply</p>}
          </li>
        ))}
      </ul>
    </div>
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
      const { id, key } = await post<{ id: string; key: string }>('/contact', values);
      reset();
      setResult({ tone: 'success', text: 'Sent. The reply will appear on this website.' });
      await addQuestion(id, key);
    } catch (e) {
      setResult({ tone: 'error', text: errorMessage(e) });
    }
  });

  return (
    <section id="contact" className="section !py-10 sm:!py-14">
      <div className="container-x grid items-start gap-6 lg:grid-cols-[1fr_minmax(0,30rem)] lg:gap-12">
        <div className="min-w-0">
          <SectionHead eyebrow="Contact the organizers" title="Get in touch" text="Questions about registration, speaking or partnerships? Send us a note." />
          {event?.contactEmail && <a className="text-neon underline" href={`mailto:${event.contactEmail}`}>{event.contactEmail}</a>}
          <MyQuestions />
        </div>
        <form onSubmit={submit} noValidate className="glass grid gap-3 p-4 text-sm sm:grid-cols-2 sm:p-5 [&_.input]:!min-h-[38px] [&_.input]:!py-1.5">
          <Field label="Name" error={errors.name?.message}><input className="input" autoComplete="name" {...register('name')} /></Field>
          <Field label="Email" error={errors.email?.message}><input className="input" type="email" autoComplete="email" {...register('email')} /></Field>
          <div className="sm:col-span-2"><Field label="Subject" error={errors.subject?.message}><input className="input" {...register('subject')} /></Field></div>
          <div className="sm:col-span-2"><Field label="Message" error={errors.message?.message}><textarea className="input" rows={2} {...register('message')} /></Field></div>
          <div className="space-y-2 sm:col-span-2">
            <button className="btn-primary !min-h-[40px] w-full !py-2 text-sm sm:w-auto" disabled={isSubmitting}>{isSubmitting ? 'Sending…' : 'Send message'}</button>
            {result && <Alert tone={result.tone}>{result.text}</Alert>}
          </div>
        </form>
      </div>
    </section>
  );
}
