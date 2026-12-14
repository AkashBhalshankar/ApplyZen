export function Confetti() {
  const colors = ['#3B5BFF', '#6C8CFF', '#B9C8FF', '#FF6B5B', '#FFD23F'];
  return (
    <div className="fixed inset-0 pointer-events-none z-50" aria-hidden>
      {Array.from({ length: 40 }, (_, i) => (
        <span key={i} ref={(el) => {
          if (!el || el.dataset.go) return;
          el.dataset.go = '1';
          const a = Math.random() * Math.PI - Math.PI;
          const d = 160 + Math.random() * 280;
          el.animate(
            [{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d + 120}px) rotate(${Math.random() * 540}deg)`, opacity: 0 }],
            { duration: 1100 + Math.random() * 500, easing: 'cubic-bezier(.2,0,0,1)', fill: 'forwards' },
          );
        }} className="absolute left-1/2 top-2/3 w-2 h-2 rounded-sm" style={{ background: colors[i % colors.length] }} />
      ))}
    </div>
  );
}
