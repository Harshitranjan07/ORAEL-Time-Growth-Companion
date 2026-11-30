import { motion, useReducedMotion } from 'motion/react';

export function OraelLogo3D({ size = 32 }: { size?: number }) {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      animate={
        prefersReduced
          ? undefined
          : {
              y: [0, -2.5, 0],
              rotateY: [-4, 4, -4],
            }
      }
      whileHover={prefersReduced ? undefined : { rotateY: 22, rotateX: -14, scale: 1.09 }}
      transition={
        prefersReduced
          ? undefined
          : {
              y: { duration: 4.5, repeat: Infinity, ease: 'easeInOut' },
              rotateY: { duration: 6, repeat: Infinity, ease: 'easeInOut' },
            }
      }
      style={{
        width: size,
        height: size,
        transformPerspective: 540,
        transformStyle: 'preserve-3d',
      }}
      className="relative flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#18181B] via-[#09090B] to-[#000000] shadow-[inset_0_1.5px_0_rgba(255,255,255,0.42),0_10px_24px_rgba(139,92,246,0.38)] ring-1 ring-white/25"
    >
      <svg
        viewBox="0 0 32 32"
        className="h-[62%] w-[62%]"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="orael-ring-grad" x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#A78BFA" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
        </defs>
        <circle cx="16" cy="16" r="10.5" stroke="url(#orael-ring-grad)" strokeWidth="2.1" />
        <path
          d="M16 9.5V16L21 19"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="16" cy="16" r="1.6" fill="#38BDF8" />
      </svg>
    </motion.div>
  );
}
