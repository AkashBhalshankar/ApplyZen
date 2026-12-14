import { Icon } from './icons';

/** Quiet placeholder for a list with nothing in it yet. */
export function Empty({ icon, title, hint }: { icon: string; title: string; hint: string }) {
  return (
    <div className="glass p-8 text-center space-y-2">
      <span className="mx-auto w-10 h-10 rounded-full bg-(--tint) t2 grid place-items-center"><Icon name={icon} size={18} /></span>
      <div className="text-sm font-medium">{title}</div>
      <div className="text-xs t2 max-w-xs mx-auto">{hint}</div>
    </div>
  );
}
