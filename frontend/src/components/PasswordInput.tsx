import { InputHTMLAttributes, forwardRef, useState } from 'react';

const Eye = () => <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>;
const EyeOff = () => <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M17.9 17.9A10.5 10.5 0 0 1 12 19C5.6 19 2 12 2 12a18.6 18.6 0 0 1 5.1-5.9M9.9 5.2A9.7 9.7 0 0 1 12 5c6.4 0 10 7 10 7a18.7 18.7 0 0 1-2.2 3.2M14.1 14.1a3 3 0 1 1-4.2-4.2M2 2l20 20" /></svg>;

/** A password field with an eye button on its right. Hidden by default; the icon switches between Eye and Eye Off. */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>>(({ className = '', ...rest }, ref) => {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input ref={ref} {...rest} type={shown ? 'text' : 'password'} className={`input !pr-12 ${className}`} />
      <button type="button" onClick={() => setShown((s) => !s)} aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-soft transition hover:text-neon focus-visible:text-neon">
        {shown ? <EyeOff /> : <Eye />}
      </button>
    </div>
  );
});
PasswordInput.displayName = 'PasswordInput';
export default PasswordInput;
