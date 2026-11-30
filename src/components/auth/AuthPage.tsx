import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Eye, EyeOff, ArrowRight, Sparkles, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useOrael } from '../../context/OraelContext.tsx';
import { backend, backendMode } from '../../services/backend.ts';
import { OraelLogo3D } from '../ui/OraelLogo3D.tsx';
import { PerspectiveCard } from '../ui/PerspectiveCard.tsx';
import { AmbientGlassBackground } from '../ui/AmbientGlassBackground.tsx';

type AuthMode = 'login' | 'signup' | 'forgot';

export function AuthPage() {
  const { signIn, signUp, signInDemo } = useOrael();
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [recoveryStep, setRecoveryStep] = useState<'request' | 'verify'>('request');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [devHintCode, setDevHintCode] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await signIn(email.trim(), password);
      } else if (mode === 'signup') {
        await signUp(email.trim(), password, fullName.trim());
      } else if (mode === 'forgot') {
        if (recoveryStep === 'request') {
          const res = await backend.forgotPassword(email.trim());
          setInfoMsg(res.message);
          if (res.localRecoveryCode) {
            setDevHintCode(res.localRecoveryCode);
            setRecoveryStep('verify');
          }
        } else {
          await backend.resetPasswordLocal(email.trim(), recoveryCode.trim(), newPassword);
          setInfoMsg('Password updated. You can now sign in with your new password.');
          setMode('login');
          setRecoveryStep('request');
          setDevHintCode(null);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await signInDemo();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start demo workspace.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="orael-canvas-bg relative flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <AmbientGlassBackground />
      <motion.div
        initial={{ opacity: 0, y: 16, rotateX: 3 }}
        animate={{ opacity: 1, y: 0, rotateX: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        style={{ transformPerspective: 1000 }}
        className="relative z-10 w-full max-w-[396px]"
      >
        {/* Brand Identity */}
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-3.5">
            <OraelLogo3D size={44} />
          </div>
          <span className="text-[15px] font-semibold tracking-[0.14em] text-[var(--text-primary)]">
            ORAEL
          </span>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Make time feel intentional.
          </p>
        </div>

        {/* Auth Card */}
        <PerspectiveCard interactive={false} className="p-7 shadow-[var(--shadow-md)]">
          <div className="orael-glass-pill mb-6 flex items-center gap-1 rounded-xl p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`relative flex-1 rounded-lg py-2 text-xs font-medium transition-colors ${
                mode === 'login'
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {mode === 'login' && (
                <motion.span
                  layoutId="auth-mode-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="orael-glass absolute inset-0 rounded-lg"
                />
              )}
              <span className="relative z-10">Sign in</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`relative flex-1 rounded-lg py-2 text-xs font-medium transition-colors ${
                mode === 'signup'
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {mode === 'signup' && (
                <motion.span
                  layoutId="auth-mode-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="orael-glass absolute inset-0 rounded-lg"
                />
              )}
              <span className="relative z-10">Create account</span>
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-lg bg-[var(--rose-soft)] px-3.5 py-2.5 text-xs text-[var(--rose)]"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2 rounded-lg bg-[var(--sky-soft)] px-3.5 py-2.5 text-xs text-[var(--sky)]"
            >
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div>
                <p>{infoMsg}</p>
                {devHintCode && (
                  <p className="mt-1 font-mono font-semibold">
                    Local recovery code: {devHintCode}
                  </p>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div className="orael-field">
                <label
                  htmlFor="auth-full-name"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Full name
                </label>
                <input
                  id="auth-full-name"
                  name="full_name"
                  type="text"
                  autoComplete="name"
                  enterKeyHint="next"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Mercer"
                  className="orael-input w-full rounded-lg border px-3.5 py-2.5 text-sm"
                />
              </div>
            )}

            <div className="orael-field">
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
              >
                Email address
              </label>
              <input
                id="auth-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                required
                data-error="auth-email-error"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="orael-input w-full rounded-lg border px-3.5 py-2.5 text-sm"
              />
              <div id="auth-email-error" className="orael-error-msg">
                <span role="img" aria-label="Error">
                  !
                </span>
                Enter a valid email address.
              </div>
            </div>

            {mode !== 'forgot' && (
              <div className="orael-field">
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setRecoveryStep('request');
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className="text-[11px] font-medium text-[var(--sky)] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>

                {mode === 'signup' && (
                  <p
                    id="signup-pw-rules"
                    className="orael-rules-list mb-1.5 text-[11px] text-[var(--text-tertiary)]"
                  >
                    Minimum 8 characters. Password managers supported.
                  </p>
                )}

                <div className="relative">
                  <input
                    id="auth-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    enterKeyHint="done"
                    minLength={8}
                    required
                    aria-describedby={mode === 'signup' ? 'signup-pw-rules' : undefined}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="orael-input w-full rounded-lg border py-2.5 pr-10 pl-3.5 text-sm"
                  />
                  <button
                    type="button"
                    aria-pressed={showPassword}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="orael-btn-ghost absolute top-1/2 right-1.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md"
                  >
                    {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'forgot' && recoveryStep === 'verify' && (
              <>
                <div className="orael-field">
                  <label
                    htmlFor="recovery-code"
                    className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    6-digit recovery code
                  </label>
                  <input
                    id="recovery-code"
                    name="code"
                    type="text"
                    inputMode="numeric"
                    required
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value)}
                    className="orael-input w-full rounded-lg border px-3.5 py-2.5 font-mono text-sm"
                  />
                </div>
                <div className="orael-field">
                  <label
                    htmlFor="recovery-new-password"
                    className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    New password
                  </label>
                  <input
                    id="recovery-new-password"
                    name="new_password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="orael-input w-full rounded-lg border px-3.5 py-2.5 text-sm"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="orael-btn-primary mt-1 flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-medium disabled:opacity-60"
            >
              <span>
                {submitting
                  ? 'Please wait…'
                  : mode === 'login'
                    ? 'Sign in to ORAEL'
                    : mode === 'signup'
                      ? 'Create ORAEL account'
                      : recoveryStep === 'request'
                        ? 'Send recovery instructions'
                        : 'Set new password'}
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>

            {mode === 'forgot' && (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setRecoveryStep('request');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className="w-full text-center text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Back to sign in
              </button>
            )}
          </form>

          {backendMode === 'local' && (
            <div className="mt-6 border-t pt-5">
              <button
                type="button"
                disabled={submitting}
                onClick={handleDemo}
                className="orael-btn-secondary flex w-full items-center justify-center gap-2 rounded-lg px-3.5 py-2.5 text-xs"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--sky)]" />
                <span>Explore Demo Workspace</span>
              </button>
            </div>
          )}
        </PerspectiveCard>
      </motion.div>
    </div>
  );
}
