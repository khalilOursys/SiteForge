import { useRef, type MouseEvent, type ReactNode } from 'react';

interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  tone?: 'sky' | 'amber';
}

/**
 * High-performance cursor-tracking spotlight card (Linear / Vercel 2026 pattern).
 * Updates CSS custom properties directly on the DOM node with zero React re-renders.
 */
export function SpotlightCard({
  children,
  className = '',
  tone = 'sky',
}: SpotlightCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
    el.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
    el.style.setProperty('--spot-opacity', '1');
  };

  const handleMouseLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty('--spot-opacity', '0');
  };

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`liquid-glass spotlight-card ${
        tone === 'amber' ? 'spotlight-card-amber' : ''
      } ${className}`}
    >
      {children}
    </div>
  );
}
