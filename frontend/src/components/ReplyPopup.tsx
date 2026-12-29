import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { markSeen, refreshQuestions, useQuestions } from '../services/questions';

/** Tells a visitor, on whichever page they are, that the organisers have answered. */
export default function ReplyPopup() {
  const { unseen } = useQuestions();

  // Checked on arrival, on returning to the tab and every 20 seconds while it is in view.
  useEffect(() => {
    const check = () => { if (!document.hidden) refreshQuestions(); };
    check();
    const timer = setInterval(check, 20_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('storage', check);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); window.removeEventListener('storage', check); };
  }, []);

  if (!unseen.length) return null;
  const [first] = unseen;
  return (
    <div role="status" className="fixed bottom-4 right-4 z-[60] w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-line bg-slate2 p-5 text-sm text-ice shadow-[var(--shadow-lift)]">
      <p className="font-semibold text-neon">{unseen.length === 1 ? 'You have a reply' : `You have ${unseen.length} new replies`}</p>
      <p className="mt-2 truncate text-soft">{first.subject}</p>
      <p className="mt-1 max-h-32 overflow-y-auto whitespace-pre-line break-words">{first.reply}</p>
      <div className="mt-4 flex gap-2">
        <Link to="/#contact" onClick={markSeen} className="btn-sm !border-neon !text-neon">View all replies</Link>
        <button type="button" className="btn-sm" onClick={markSeen}>Close</button>
      </div>
    </div>
  );
}
