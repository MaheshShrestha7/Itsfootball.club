import Script from 'next/script';
import { headers } from 'next/headers';

const GA_ID = 'G-8Q6K8D31GN';

/** Google Analytics 4 tag. Carries this request's CSP nonce (middleware.ts) so the inline config may run. */
export default async function GoogleAnalytics() {
  if (process.env.NODE_ENV !== 'production') return null;
  const csp = (await headers()).get('content-security-policy') || '';
  const nonce = csp.match(/'nonce-([^']+)'/)?.[1];
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" nonce={nonce} />
      <Script id="ga4" strategy="afterInteractive" nonce={nonce}>
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}');`}
      </Script>
    </>
  );
}
