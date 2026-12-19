import { FormEvent, ReactNode, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useParticipant } from '../context/ParticipantContext';
import { accessHeaders, errorMessage, keepVisitor, post } from '../services/api';
import { AccessNotice, Decision, noticeTitle } from './experience';
import { Alert, Field, Spinner } from './ui';
import { AccessContext, usePoll } from './virtual/shared';

/** Shows a hub page only to those the server allows, so typing the address does not get round the rule. */
export default function SectionGate({ sectionKey, needsName, children }: { sectionKey: string; needsName: boolean; children: ReactNode }) {
  const { participant } = useParticipant();
  const [state, setState] = useState<{ key: string; decision: Decision } | null>(null);
  const [error, setError] = useState('');
  const [again, setAgain] = useState(0);
  usePoll(
    () => post<Decision>(`/experience/${sectionKey}/open`).then((decision) => { setState({ key: sectionKey, decision }); setError(''); }, (e) => setError(errorMessage(e))),
    20_000, [sectionKey, participant.status, participant.id, again],
  );

  const decision = state?.key === sectionKey ? state.decision : null;
  const id = decision?.identity?.id;
  const name = decision?.identity?.name;
  const attendee = useMemo(() => (id ? { id, name: name!, headers: accessHeaders() } : null), [id, name]);

  if (!decision) return error ? <Alert>{error}</Alert> : <Spinner />;
  if (!decision.allowed) {
    return (
      <div className="glass mx-auto max-w-md p-6 text-center sm:p-8">
        <h2 className="mb-4 font-display text-2xl font-semibold">{noticeTitle(decision)}</h2>
        <AccessNotice decision={decision} sectionKey={sectionKey} onRetry={() => setAgain((n) => n + 1)} />
      </div>
    );
  }
  if (needsName && !attendee) return <NameForm onDone={() => setAgain((n) => n + 1)} />;
  return <AccessContext.Provider value={attendee}>{children}</AccessContext.Provider>;
}

/** Free sections need no account, only a name to show other people in the room. */
function NameForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      keepVisitor((await post<{ token: string }>('/experience/visitor', { name })).token);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    }
  }
  return (
    <form onSubmit={submit} className="glass mx-auto max-w-md space-y-4 p-6 sm:p-8">
      <h2 className="font-display text-2xl font-semibold">Free to join</h2>
      <p className="text-sm text-soft">No ticket needed. Tell us the name other people will see.</p>
      <Field label="Your name"><input className="input" required minLength={2} maxLength={60} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      {error && <Alert>{error}</Alert>}
      <button className="btn-primary w-full">Continue</button>
      <p className="text-center text-sm text-soft">Already registered? <Link to="/login" className="text-neon underline">Sign in</Link></p>
    </form>
  );
}
