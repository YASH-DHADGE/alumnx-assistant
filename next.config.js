const headers = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'same-origin' },
];

export default {
  poweredByHeader: false,
  // Read from disk at run time, so it has to be packed with the server.
  outputFileTracingIncludes: { '/api/[...path]': ['./server/data/knowledge-base.md'] },
  outputFileTracingExcludes: { '/*': ['./.data/**', './architecture/**', './docs/**', './samples/**', './.env*', './node_modules/mongodb-memory-server*/**'] },
  headers: async () => [{ source: '/:path*', headers }],
};
