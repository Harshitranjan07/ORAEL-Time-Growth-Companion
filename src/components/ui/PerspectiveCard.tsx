import React, { useRef, useState } from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'motion/react';

interface PerspectiveCardProps {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
  onClick?: () => void;
}

const TILT_SPRING = { stiffness: 240, damping: 24, mass: 0.55 };

/**
 * Apple Liquid Glass 3D card driven by compositor MotionValue springs
 * (no React re-render per pointer event) with specular crystal bevels and
 * pointer-tracking caustic light refraction.
 */
export function PerspectiveCard({
  children,
  className = '',
  interactive = true,
  onClick,
}: PerspectiveCardProps) {
  const prefersReduced = useReducedMotion();
  const cardRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);

  const rawRx = useMotionValue(0);
  const rawRy = useMotionValue(0);
  const rawGx = useMotionValue(50);
  const rawGy = useMotionValue(15);

  const rotateX = useSpring(rawRx, TILT_SPRING);
  const rotateY = useSpring(rawRy, TILT_SPRING);
  const glowX = useSpring(rawGx, TILT_SPRING);
  const glowY = useSpring(rawGy, TILT_SPRING);

  const causticBackground = useMotionTemplate`radial-gradient(500px circle at ${glowX}% ${glowY}%, rgba(56, 189, 248, 0.22), rgba(139, 92, 246, 0.16) 40%, transparent 72%)`;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReduced || !interactive || e.pointerType === 'touch') return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    rawRx.set(-(ny - 0.5) * 4.8);
    rawRy.set((nx - 0.5) * 4.8);
    rawGx.set(nx * 100);
    rawGy.set(ny * 100);
    if (!hovered) setHovered(true);
  };

  const resetTilt = () => {
    rawRx.set(0);
    rawRy.set(0);
    rawGx.set(50);
    rawGy.set(15);
    if (hovered) setHovered(false);
  };

  return (
    <motion.div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
      onClick={onClick}
      initial={prefersReduced ? undefined : { opacity: 0, y: 10, scale: 0.988 }}
      animate={
        prefersReduced
          ? undefined
          : {
              opacity: 1,
              scale: interactive && hovered ? 1.006 : 1,
              y: interactive && hovered ? -3.5 : 0,
            }
      }
      whileTap={prefersReduced || !onClick ? undefined : { scale: 0.982 }}
      transition={{ type: 'spring', stiffness: 260, damping: 24, mass: 0.7 }}
      style={{
        transformPerspective: 1200,
        transformStyle: 'preserve-3d',
        rotateX: prefersReduced || !interactive ? 0 : rotateX,
        rotateY: prefersReduced || !interactive ? 0 : rotateY,
        boxShadow: hovered
          ? 'var(--glass-highlight), var(--shadow-sm)'
          : 'var(--glass-highlight), var(--shadow-xs)',
      }}
      className={`orael-card relative overflow-hidden transition-shadow duration-300 ${
        onClick ? 'cursor-pointer' : ''
      } ${className}`}
    >
      {/* Top curved specular crystal rim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/80 to-transparent"
      />
      {/* Left specular glass edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-px bg-gradient-to-b from-white/55 via-white/18 to-transparent"
      />
      {/* Subtle diagonal liquid glass sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-1/2 -left-1/4 h-full w-3/4 rotate-12 bg-gradient-to-b from-white/[0.11] to-transparent opacity-70"
      />

      {/* Interactive pointer-tracking liquid caustic glow */}
      {!prefersReduced && interactive && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: hovered ? 1 : 0,
            background: causticBackground,
          }}
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </motion.div>
  );
}
