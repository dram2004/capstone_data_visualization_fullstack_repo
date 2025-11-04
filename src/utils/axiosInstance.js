import axios from 'axios';
import { getAuth } from 'firebase/auth';

// Create a new Axios instance
const axiosInstance = axios.create({
  // We use relative paths (like /api/v1/...), so no baseURL is needed.
  // The Next.js rewrite in 'next.config.mjs' will handle forwarding
  // the request to your FastAPI backend at http://127.0.0.1:8000
});

// --- This is the interceptor ---
// It "intercepts" every request *before* it gets sent.
axiosInstance.interceptors.request.use(
  async (config) => {
    // Get the current Firebase auth instance
    const auth = getAuth();
    // Get the currently logged-in user
    const user = auth.currentUser;

    if (user) {
      // If the user is logged in, get their ID Token (JWT)
      const token = await user.getIdToken();
      
      // Add the token to the Authorization header
      // This is what your FastAPI bouncer ('get_current_user') is looking for
      config.headers['Authorization'] = `Bearer ${token}`;
    }
    
    // Send the request on its way
    return config;
  },
  (error) => {
    // Handle any errors during the request setup
    return Promise.reject(error);
  }
);

export default axiosInstance;