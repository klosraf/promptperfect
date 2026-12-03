'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import { createBrowserClient } from '@supabase/ssr';
import { validatePassword } from '@/lib/auth/validation';
import { signInWithGoogle } from '@/lib/auth/signInWithGoogle';
import { AuthDivider } from '@/components/auth/AuthDivider';
import { AuthShell } from '@/components/auth/AuthShell';
import { GoogleIcon } from '@/components/auth/GoogleIcon';
import {
  authGoogleBtnClass,
  authInputClass,
  authLabelClass,
  authPrimaryBtnClass,
} from '@/components/auth/auth-styles';
import { mapOAuthCallbackError } from '@/lib/auth/mapOAuthCallbackError';
import { claimGuestHistoryAfterAuth } from '@/lib/client/claimGuestHistory';
import { getSupabasePublishableKey } from '@/lib/env';
import { writeEnginePrefs } from '@/lib/client/enginePrefsStorage';

const subscribeToNothing = () => () => {};

function readOAuthErrorFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const p = new URLSearchParams(window.location.search);
  const fromOAuth = p.get('error')?.trim();
  return fromOAuth
    ? mapOAuthCallbackError(decodeURIComponent(fromOAuth))
    : '';
}

export default function LoginPage() {
  const router = useRouter();
  const supabase = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    // F7: publishable key wins when set; legacy anon key is the fallback.
    const key = getSupabasePublishableKey();
    if (!url || !key) return null;
    return createBrowserClient(url, key);
  }, []);

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // Prevent browser autofill on sign-in: fields start readOnly and become
  // editable only after the user focuses them (browsers autofill on load, not on focus).
  const [emailEditable, setEmailEditable] = useState(false);
  const [passwordEditable, setPasswordEditable] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [pendingEmail, setPendingEmail] = useState('');
  const [pendingEmailConfirmation, setPendingEmailConfirmation] =
    useState(false);

  // EGM E4: the OAuth error comes from the URL — an external system —
  // so it is derived with useSyncExternalStore (server snapshot: '')
  // instead of copied into state from an effect. It is dismissable:
  // the first form interaction supersedes it (see handlers), which is
  // the one deliberate semantic change vs. the old effect version.
  const oauthError = useSyncExternalStore(
    subscribeToNothing,
    readOAuthErrorFromUrl,
    () => '',
  );
  const [oauthDismissed, setOauthDismissed] = useState(false);
  const displayError =
    error !== '' ? error : oauthDismissed ? '' : oauthError;

  const passwordValidation = validatePassword(password);
  const showPasswordHints = mode === 'signup' && password.length > 0;

  async function handleGoogle() {
    setOauthDismissed(true);
    if (!supabase) {
      setError('Google sign-in is not available');
      return;
    }
    setError('');
    setPendingEmailConfirmation(false);
    const { error: oAuthError } = await signInWithGoogle(supabase);
    if (oAuthError) setError(oAuthError.message);
  }

  async function handleResendConfirmation() {
    if (!supabase || !email.trim()) {
      setError('Enter the email you signed up with above.');
      return;
    }
    setError('');
    const emailRedirectTo =
      typeof window !== 'undefined'
        ? `${window.location.origin}/auth/callback`
        : undefined;
    const { error: resendErr } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      ...(emailRedirectTo
        ? { options: { emailRedirectTo } }
        : {}),
    });
    if (resendErr) {
      setError(resendErr.message);
      return;
    }
    setError(
      'We sent another confirmation link. Check your inbox and spam folder.',
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOauthDismissed(true);
    setError('');
    setLoading(true);
    try {
      if (mode === 'signup') {
        const res = await fetch('/api/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim() || undefined,
            email: email.trim(),
            password,
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          verificationRequired?: boolean;
          email?: string;
          message?: string;
          user?: {
            id: string;
            name: string | null;
            email: string;
            provider?: string;
            model?: string;
          };
          session?: {
            access_token: string;
            refresh_token: string;
          };
        };
        if (!res.ok) {
          setError(data.error || 'Sign up failed');
          return;
        }
        const user = data.user as {
          id: string;
          name: string | null;
          email: string;
          provider: string;
          model: string;
        };
        if (data.verificationRequired) {
          setPendingEmail(data.email ?? email.trim());
          setVerificationSent(true);
          return;
        }
        if (
          supabase &&
          data.session &&
          data.user &&
          typeof data.session.access_token === 'string' &&
          typeof data.session.refresh_token === 'string'
        ) {
          await supabase.auth.setSession({
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
          });
        }
        writeEnginePrefs({
          provider: user.provider ?? 'gemini',
          model: user.model ?? 'gemini-2.0-flash',
        });
        await claimGuestHistoryAfterAuth();
        router.push('/app');
        return;
      }

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const payload = await res.json();
      if (!res.ok) {
        const errBody = payload as {
          error?: string;
          code?: string;
          hint?: string;
        };
        setPendingEmailConfirmation(errBody.code === 'EMAIL_NOT_CONFIRMED');
        setError(errBody.error || 'Invalid email or password');
        return;
      }
      setPendingEmailConfirmation(false);
      const data = payload as {
        session?: { access_token: string; refresh_token: string };
        user: {
          id: string;
          name: string | null;
          email: string;
          provider: string;
          model: string;
        };
      };
      if (
        supabase &&
        data.session &&
        typeof data.session.access_token === 'string' &&
        typeof data.session.refresh_token === 'string'
      ) {
        await supabase.auth.setSession({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        });
      }
      writeEnginePrefs({
        provider: data.user.provider,
        model: data.user.model,
      });
        await claimGuestHistoryAfterAuth();
      router.push('/app');
    } catch {
      setError('Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <div className="mb-6 text-center">
        <Link
          href="/"
          className="inline-block font-heading text-xl font-bold tracking-tight text-foreground transition hover:opacity-80"
        >
          PromptPerfect
        </Link>
      </div>

      <div className="flex gap-1.5 rounded-xl border border-border bg-background/60 p-1">
        <button
          type="button"
          onClick={() => {
            setMode('signin');
            setError('');
            setVerificationSent(false);
            setPendingEmailConfirmation(false);
            setEmailEditable(false);
            setPasswordEditable(false);
          }}
          className={`flex-1 rounded-lg py-2.5 text-sm font-medium transition ${
            mode === 'signin'
              ? 'bg-accent text-white shadow-md shadow-[#4552FF]/25'
              : 'text-foreground-dim hover:text-foreground'
          }`}
        >
          Sign in
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setError('');
            setVerificationSent(false);
            setPendingEmailConfirmation(false);
            setEmailEditable(false);
            setPasswordEditable(false);
          }}
          className={`flex-1 rounded-lg py-2.5 text-sm font-medium transition ${
            mode === 'signup'
              ? 'bg-accent text-white shadow-md shadow-[#4552FF]/25'
              : 'text-foreground-dim hover:text-foreground'
          }`}
        >
          Sign up
        </button>
      </div>

      {verificationSent && mode === 'signup' ? (
        <>
          <div
            className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
            aria-hidden
          >
            ✓
          </div>
          <h1 className="mt-2 text-center font-heading text-2xl font-semibold tracking-tight text-foreground">
            Check your email
          </h1>
          <p className="mt-3 text-center text-sm leading-relaxed text-foreground-dim">
            We sent a verification link to{' '}
            <span className="font-medium text-foreground">{pendingEmail}</span>.
            After you confirm, sign in here with your password.
          </p>
          <button
            type="button"
            onClick={() => {
              setVerificationSent(false);
              setMode('signin');
            }}
            className={`${authPrimaryBtnClass} mt-8 w-full`}
          >
            Back to sign in
          </button>
        </>
      ) : (
        <>
          <h1 className="mt-8 font-heading text-2xl font-semibold tracking-tight text-foreground">
            {mode === 'signin' ? 'Welcome back' : 'Create your account'}
          </h1>
          <p className="mt-1.5 text-sm text-foreground-dim">
            {mode === 'signin'
              ? 'Sign in to continue to PromptPerfect.'
              : 'Start optimizing prompts in minutes.'}
          </p>

          <button
            type="button"
            onClick={handleGoogle}
            disabled={!supabase}
            className={`${authGoogleBtnClass} mt-6`}
          >
            <GoogleIcon />
            Continue with Google
          </button>

          <div className="my-6">
            <AuthDivider />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'signup' && (
          <div>
            <label htmlFor="name" className={authLabelClass}>
              Name
            </label>
            <input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={authInputClass}
              placeholder="Your name"
              autoComplete="name"
            />
          </div>
        )}
        <div>
          <label htmlFor="email" className={authLabelClass}>
            Email
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onFocus={() => setEmailEditable(true)}
            readOnly={mode === 'signin' && !emailEditable}
            required
            className={authInputClass}
            placeholder="you@example.com"
            autoComplete={mode === 'signup' ? 'email' : 'off'}
          />
        </div>
        <div>
          <label htmlFor="password" className={authLabelClass}>
            Password
          </label>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onFocus={() => setPasswordEditable(true)}
              readOnly={mode === 'signin' && !passwordEditable}
              required
              className={`${authInputClass} pr-10`}
              placeholder="••••••••"
              autoComplete={mode === 'signup' ? 'new-password' : 'off'}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center text-muted-foreground transition hover:text-foreground-dim"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden />
              ) : (
                <Eye className="h-4 w-4" aria-hidden />
              )}
            </button>
          </div>
          {mode === 'signin' && (
            <div className="mt-2 flex justify-end">
              <Link
                href="/forgot-password"
                className="text-sm text-foreground-dim transition hover:text-foreground"
              >
                Forgot password?
              </Link>
            </div>
          )}
          {showPasswordHints && (
            <div className="mt-2 space-y-1">
              {passwordValidation.errors.map((err) => (
                <p key={err} className="text-sm text-red-400">
                  {err}
                </p>
              ))}
              {passwordValidation.isValid && (
                <p className="text-sm text-emerald-400/90">
                  ✓ Password meets all requirements
                </p>
              )}
            </div>
          )}
        </div>
        {displayError && (
          <p className="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {displayError}
          </p>
        )}
        {pendingEmailConfirmation && mode === 'signin' && (
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-sm text-amber-100/95">
            <p className="mb-2">
              You must confirm your email before signing in. Open the link in
              the message from PromptPerfect (check spam).
            </p>
            <button
              type="button"
              onClick={() => void handleResendConfirmation()}
              className="text-sm font-medium text-accent-text underline-offset-2 hover:underline"
            >
              Resend confirmation email
            </button>
          </div>
        )}
        <button
          type="submit"
          disabled={loading || (mode === 'signup' && !passwordValidation.isValid)}
          className={authPrimaryBtnClass}
        >
          {loading
            ? mode === 'signup'
              ? 'Creating account…'
              : 'Signing in…'
            : mode === 'signup'
              ? 'Sign up'
              : 'Log in'}
        </button>
      </form>
        </>
      )}

      <p
        className={`mt-8 text-center text-sm text-foreground-dim ${verificationSent && mode === 'signup' ? 'hidden' : ''}`}
      >
        {mode === 'signin' ? (
          <>
            Don&apos;t have an account?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setVerificationSent(false);
              }}
              className="font-medium text-accent-text transition hover:text-accent"
            >
              Sign up
            </button>
          </>
        ) : (
          <>
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setVerificationSent(false);
              }}
              className="font-medium text-accent-text transition hover:text-accent"
            >
              Log in
            </button>
          </>
        )}
      </p>
    </AuthShell>
  );
}
