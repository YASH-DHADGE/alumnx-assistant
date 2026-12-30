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
