import type { ReactNode } from 'react';
import { motion } from 'motion/react';

const STUDIO_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export type MotionBlockVariant =
  | 'card'
  | 'hero'
  | 'subtle'
  | 'slide-left'
  | 'slide-right'
  | 'scale'
  | 'clip-up'
  | 'tilt-up'
  | 'item';

interface MotionBlockProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  variant?: MotionBlockVariant;
  interactive?: boolean;
  disableMotion?: boolean;
  /** Element to render: `li` inside a list (a `div` child of `ul`/`ol` is invalid). */
  as?: 'div' | 'li';
}

/**
 * 2026 choreographed block reveal engine.
 * Animates compositor-only properties (opacity, transform, filter, clip-path)
 * with spring physics and automatic prefers-reduced-motion support via MotionConfig.
 */
export function MotionBlock({
  children,
  className = '',
  delay = 0,
  variant = 'card',
  interactive = false,
  disableMotion = false,
  as = 'div',
}: MotionBlockProps) {
  if (disableMotion) {
    const Plain = as;
    return <Plain className={className}>{children}</Plain>;
  }
  const Animated = as === 'li' ? motion.li : motion.div;

  const getInitial = () => {
    switch (variant) {
      case 'hero':
        return { opacity: 0, y: 28, scale: 0.98, filter: 'blur(8px)' };
      case 'clip-up':
        return { opacity: 0, y: 24, clipPath: 'inset(0% 0% 100% 0%)' };
      case 'tilt-up':
        return { opacity: 0, y: 34, scale: 0.955, rotateX: 8, filter: 'blur(6px)' };
      case 'slide-left':
        return { opacity: 0, x: -28, y: 10, scale: 0.975, filter: 'blur(4px)' };
      case 'slide-right':
        return { opacity: 0, x: 28, y: 10, scale: 0.975, filter: 'blur(4px)' };
      case 'scale':
        return { opacity: 0, y: 20, scale: 0.94, filter: 'blur(5px)' };
      case 'item':
        return { opacity: 0, y: 16, scale: 0.985 };
      case 'subtle':
        return { opacity: 0, y: 12 };
      case 'card':
      default:
        return { opacity: 0, y: 28, scale: 0.965, filter: 'blur(4px)' };
    }
  };

  const getVisible = () => {
    switch (variant) {
      case 'clip-up':
        return { opacity: 1, y: 0, clipPath: 'inset(0% 0% 0% 0%)' };
      case 'tilt-up':
        return { opacity: 1, y: 0, scale: 1, rotateX: 0, filter: 'blur(0px)' };
      case 'item':
        return { opacity: 1, y: 0, scale: 1 };
      case 'subtle':
        return { opacity: 1, y: 0 };
      default:
        return { opacity: 1, x: 0, y: 0, scale: 1, filter: 'blur(0px)' };
    }
  };

  const clampedDelay = Math.min(delay, 0.52);

  const transition =
    variant === 'card' || variant === 'slide-left' || variant === 'slide-right'
      ? {
          type: 'spring' as const,
          stiffness: 225,
          damping: 25,
          mass: 0.9,
          delay: clampedDelay,
        }
      : {
          duration:
            variant === 'hero'
              ? 0.62
              : variant === 'tilt-up'
                ? 0.64
                : variant === 'clip-up'
                  ? 0.58
                  : variant === 'scale'
                    ? 0.54
                    : 0.46,
          delay: clampedDelay,
          ease: STUDIO_EASE,
        };

  return (
    <Animated
      className={className}
      initial={getInitial()}
      whileInView={getVisible()}
      whileHover={
        interactive
          ? {
              y: -4,
              scale: 1.005,
              transition: { duration: 0.2, ease: STUDIO_EASE },
            }
          : undefined
      }
      viewport={{ once: true, amount: 0.08 }}
      transition={transition}
      style={variant === 'tilt-up' ? { transformOrigin: 'center bottom' } : undefined}
    >
      {children}
    </Animated>
  );
}
