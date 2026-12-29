import { useState } from 'react';
import { PageHead } from '../../components/admin';
import { Alert, Async } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { api, errorMessage } from '../../services/api';
import { dateTime } from '../../utils/format';

export interface Message { _id: string; name: string; email: string; subject: string; message: string; createdAt: string; reply?: string }

/** Questions sent from the website: read one, type the answer under it, press send. */
export default function Messages() {
  const { data, loading, error, reload } = useFetch<{ messages: Message[] }>('/admin/activity');
  const [all, setAll] = useState(false);
  const list = data?.messages ?? [];
  const waiting = list.filter((m) => !m.reply);
  const shown = all ? list : waiting;
  return (
    <>
      <PageHead title="Messages"><button className="btn-sm" onClick={reload}>Refresh</button></PageHead>
      <div className="mb-4 flex flex-wrap gap-2">
        <button className={`btn-sm ${all ? '' : '!border-neon !text-neon'}`} onClick={() => setAll(false)}>Waiting for a reply ({waiting.length})</button>
        <button className={`btn-sm ${all ? '!border-neon !text-neon' : ''}`} onClick={() => setAll(true)}>All ({list.length})</button>
      </div>
      <Async loading={loading} error={error} retry={reload} empty={data ? false : undefined}>
        {!shown.length && <p className="glass px-5 py-8 text-center text-sm text-soft">{all ? 'No messages yet.' : 'You have answered everything.'}</p>}
        <ul className="max-w-3xl space-y-4">{shown.map((m) => <Card key={m._id} message={m} onSent={reload} />)}</ul>
      </Async>
    </>
  );
}

function Card({ message: m, onSent }: { message: Message; onSent: () => unknown }) {
  const { can } = useAuth();
  const [text, setText] = useState(m.reply ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send() {
    setBusy(true);
    setError('');
    try {
      await api.post(`/admin/messages/${m._id}/reply`, { reply: text.trim() });
      await onSent();
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(false);
  }
  return (
    <li className="glass p-5">
      <p className="break-words font-semibold">{m.subject}</p>
      <p className="break-words text-xs text-soft">{m.name} · <a className="text-neon" href={`mailto:${m.email}`}>{m.email}</a> · {dateTime(m.createdAt)}</p>
      <p className="mt-2 whitespace-pre-line break-words text-sm">{m.message}</p>
      {can('manager') ? (
        <div className="mt-3">
          <textarea className="input" rows={2} maxLength={3000} aria-label={`Your reply to ${m.name}`} placeholder="Type your reply. They will see it on the website." value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn-primary mt-2" disabled={busy || !text.trim() || text.trim() === m.reply} onClick={send}>{busy ? 'Sending…' : m.reply ? 'Update reply' : 'Send reply'}</button>
        </div>
      ) : m.reply && <p className="mt-3 whitespace-pre-line border-l-2 border-neon pl-3 text-sm">{m.reply}</p>}
      {error && <div className="mt-3"><Alert>{error}</Alert></div>}
    </li>
  );
}
