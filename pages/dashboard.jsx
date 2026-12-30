import Head from 'next/head';
import Dashboard from '../client/src/Dashboard.jsx';

export default function DashboardPage() {
  return (
    <>
      <Head><title>Dashboard · Alumnx Assistant</title></Head>
      <Dashboard />
    </>
  );
}

// Rendered by the server. As a static page, Amplify sends it without a file type and browsers download it.
export const getServerSideProps = () => ({ props: {} });
