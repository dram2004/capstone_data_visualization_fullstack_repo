/** @type {import('next').NextConfig} */
const nextConfig = {
  // Add this rewrites function
  async rewrites() {
    return [
      {
        source: '/api/:path*', // Matches any request starting with /api/
        destination: 'http://127.0.0.1:8000/api/:path*', // Forwards it to your FastAPI backend
      },
    ];
  },
};

export default nextConfig;
