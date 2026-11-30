/**
 * Multi-layered purple & sky-blue caustic orbs behind the pure OLED #000000
 * (or crisp white) canvas so Liquid Glass panels, menu bars, cards, and pills
 * visibly refract luminous color across every surface.
 */
export function AmbientGlassBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Top-left behind the floating Menu Bar */}
      <div
        className="orael-orb-a absolute -top-24 -left-20 h-[520px] w-[460px] rounded-full blur-[110px]"
        style={{
          background:
            'radial-gradient(circle, rgba(139, 92, 246, 0.40) 0%, rgba(124, 58, 237, 0.16) 48%, transparent 76%)',
        }}
      />
      {/* Bottom-left behind the Menu Bar footer */}
      <div
        className="orael-orb-b absolute -bottom-24 -left-16 h-[420px] w-[400px] rounded-full blur-[105px]"
        style={{
          background:
            'radial-gradient(circle, rgba(56, 189, 248, 0.34) 0%, rgba(139, 92, 246, 0.12) 50%, transparent 76%)',
        }}
      />
      {/* Top-right sweeping sky-blue caustic */}
      <div
        className="orael-orb-b absolute -top-8 -right-24 h-[560px] w-[560px] rounded-full blur-[125px]"
        style={{
          background:
            'radial-gradient(circle, rgba(56, 189, 248, 0.34) 0%, rgba(14, 165, 233, 0.12) 50%, transparent 76%)',
        }}
      />
      {/* Center-top subtle crystalline violet refraction */}
      <div
        className="orael-orb-a absolute top-[22%] left-[38%] h-[360px] w-[420px] rounded-full blur-[130px]"
        style={{
          background:
            'radial-gradient(circle, rgba(167, 139, 250, 0.20) 0%, rgba(56, 189, 248, 0.10) 50%, transparent 76%)',
        }}
      />
      {/* Center-bottom subtle violet & sky glow */}
      <div
        className="orael-orb-a absolute -bottom-32 left-1/2 h-[480px] w-[580px] -translate-x-1/2 rounded-full blur-[130px]"
        style={{
          background:
            'radial-gradient(circle, rgba(139, 92, 246, 0.30) 0%, rgba(56, 189, 248, 0.14) 50%, transparent 76%)',
        }}
      />
    </div>
  );
}
