import Icon from './Icon';

/** The single call to action shown to approved participants. */
export default function InviteButton({ onClick, className = '' }: { onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      className={`btn-primary group !min-h-[40px] !gap-2 !px-3.5 whitespace-nowrap shadow-[0_0_0_1px_rgba(0,217,255,0.25),0_8px_26px_-8px_rgba(123,44,255,0.9)] hover:shadow-[0_0_0_1px_rgba(0,217,255,0.6),0_10px_34px_-6px_rgba(0,217,255,0.55)] active:scale-[0.98] min-[420px]:!px-4 ${className}`}
    >
      <Icon name="userPlus" className="h-[18px] w-[18px] transition-transform duration-200 group-hover:scale-110 motion-reduce:group-hover:scale-100" />
      <span className="hidden min-[420px]:inline">Invite Friends</span>
      <span className="sr-only min-[420px]:hidden">Invite Friends</span>
    </button>
  );
}
