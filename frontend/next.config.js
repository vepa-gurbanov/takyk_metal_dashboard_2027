const dev = process.env.NODE_ENV !== 'production';
const api = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
// what the pages may load and where they may send data; 'unsafe-inline' is needed by Next.js and the print window, 'unsafe-eval' only while developing
const csp = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' blob: data:", "font-src 'self' data:",
  `connect-src 'self' ${api}${dev ? ' ws://localhost:* ws://127.0.0.1:*' : ''}`, "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');
module.exports = {
  reactStrictMode: true, poweredByHeader: false,
  images: { unoptimized: true },   // the image service of Next.js is not used, so it stays off
  headers: async () => [{ source: '/:path*', headers: [
    { key: 'Content-Security-Policy', value: csp }, { key: 'X-Frame-Options', value: 'DENY' }, { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'same-origin' }, { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  ] }],
};
