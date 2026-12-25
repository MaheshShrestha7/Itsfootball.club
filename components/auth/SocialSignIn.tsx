'use client';

import { useEffect, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase/client';
import { oauthReturnUrl } from '@/lib/slugs';

// "Continue with Google / Facebook" above the email sign-in. Supabase sends the person to the provider
// and back with a session. The way back is always on SITE_URL, never a club's own domain (SEC17-1):
// someone signing in on yourclub.com comes back to itsfootball.club/{club}/... signed in there.

type Provider = 'google' | 'facebook';

/** Providers switched on for this build (Workers Builds variable NEXT_PUBLIC_SOCIAL_SIGNIN, e.g. "google,facebook").
 *  Off until each is set up in Supabase, so nobody meets a half-configured button. */
export const SOCIAL_PROVIDERS = (process.env.NEXT_PUBLIC_SOCIAL_SIGNIN || '')
  .split(',').map(s => s.trim().toLowerCase()).filter((p): p is Provider => p === 'google' || p === 'facebook');

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function FacebookMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="#fff" />
      <path fill="#1877F2" d="M16.67 15.47 17.2 12h-3.33V9.75c0-.95.47-1.88 1.95-1.88h1.51V4.92s-1.37-.23-2.68-.23c-2.74 0-4.53 1.66-4.53 4.66V12H7.08v3.47h3.04v8.39a12.1 12.1 0 0 0 3.75 0v-8.39h2.8z" />
    </svg>
  );
}

/**
 * The two provider buttons and an "or" line under them.
 * returnPath: the page to come back to, e.g. `/${slug}/member?join=1`; this page when left out.
 */
export default function SocialSignIn({ returnPath, clubSlug, divider = 'or use your email', onError }: {
  returnPath?: string;
  /** The club whose page this is, so a club domain's /admin comes back as SITE_URL/{slug}/admin */
  clubSlug?: string;
  divider?: string;
  onError?: (message: string) => void;
}) {
  const [busy, setBusy] = useState<Provider | null>(null);
  // Coming back after a refusal or a failure (e.g. a Facebook account with no email): say so here
  useEffect(() => {
    const params = new URLSearchParams(window.location.search + '&' + window.location.hash.slice(1));
    const reason = params.get('error_description');
    if (!reason) return;
    onError?.(/email/i.test(reason)
      ? 'We couldn\'t get an email address from that account. Please use your email instead.'
      : 'That sign-in didn\'t finish. Please try again, or use your email instead.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const go = async (provider: Provider) => {
    const client = getSupabaseClient();
    if (!client) return onError?.('Sign-in is not available right now.');
    setBusy(provider);
    const { error } = await client.auth.signInWithOAuth({
      provider,
      options: { redirectTo: oauthReturnUrl(window.location.origin, returnPath || window.location.pathname + window.location.search, clubSlug), ...(provider === 'facebook' ? { scopes: 'email' } : {}) },
    });
    // On success the browser is already leaving for the provider
    if (error) {
      setBusy(null);
      onError?.('Could not reach ' + (provider === 'google' ? 'Google' : 'Facebook') + '. Please try again.');
    }
  };
  if (!SOCIAL_PROVIDERS.length) return null;
  return (
    <div className="auth-social">
      {SOCIAL_PROVIDERS.includes('google') && <button type="button" className="auth-social-btn is-google" disabled={!!busy} aria-busy={busy === 'google'} onClick={() => go('google')}>
        {busy === 'google' ? <span className="auth-spinner" aria-hidden="true" /> : <GoogleMark />}
        <span>Continue with Google</span>
      </button>}
      {SOCIAL_PROVIDERS.includes('facebook') && <button type="button" className="auth-social-btn is-facebook" disabled={!!busy} aria-busy={busy === 'facebook'} onClick={() => go('facebook')}>
        {busy === 'facebook' ? <span className="auth-spinner" aria-hidden="true" /> : <FacebookMark />}
        <span>Continue with Facebook</span>
      </button>}
      {divider && <div className="auth-or" role="separator"><span>{divider}</span></div>}
    </div>
  );
}
