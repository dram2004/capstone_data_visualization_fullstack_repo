/** @type {import('next').NextConfig} */
const nextConfig = {
  // Add this rewrites function
  async rewrites() {
    // want to get Backend URL from environment variable stored in Vercel
    const apiURL = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';

    console.log(`connecting to backend API at: ${apiURL}`);
    return [
      {
        source: '/api/:path*', // Matches any request starting with /api/ --> calls to backend endpoints
        destination: `${apiURL}/api/:path*`, // Forwards it to your FastAPI backend
      },
    ];
  },
};

export default nextConfig;
