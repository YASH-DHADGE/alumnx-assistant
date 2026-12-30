import Head from 'next/head';
import '../client/src/styles.css';
import '../client/src/dashboard.css';

const ICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='9' fill='%230b5c4f'/%3E%3Cpath d='M9 23 16 8l7 15M12 18h8' fill='none' stroke='white' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E";

export default function Page({ Component, pageProps }) {
  return (
    <>
      <Head>
        <title>Alumnx Assistant</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content" />
        <meta name="theme-color" content="#0b5c4f" />
        <link rel="icon" href={ICON} />
      </Head>
      <Component {...pageProps} />
    </>
  );
}
