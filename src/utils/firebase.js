// IMPORTS: only need initialize app, getMessaging, getToken, and isSupported
import { initializeApp } from 'firebase/app';
import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';

// --- CONFIGURATION (USE ENVIRONMENT VARIABLES SAVED IN VERCEL) ---
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID
};

const VAPID_KEY = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;

// --- Initialization ---
// Check if keys are loaded (helpful for debugging Vercel deployments)
if (!firebaseConfig.apiKey) {
  console.warn("Firebase Config Keys are missing! Check Vercel Environment Variables.");
}
// --- Initialization ---
const app = initializeApp(firebaseConfig);

// --- LAZY-LOADED MESSAGING ---
let messaging = null; 
let messagingSupported = null; 

const getMessagingInstance = async () => {
  if (messagingSupported === null) {
    messagingSupported = (typeof window !== 'undefined') && (await isSupported());
  }
  if (messagingSupported) {
    if (!messaging) { 
      messaging = getMessaging(app);
    }
    return messaging;
  }
  return null; 
};

// --- Token Function (FIXED) ---
export const getFirebaseToken = async () => {
    const messagingInstance = await getMessagingInstance(); 
    if (!messagingInstance) {
        console.log("Firebase Messaging not supported in this browser.");
        return null;
    }

    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        console.log('Notification permission granted.');

        // --- FIX: Explicitly register the Service Worker first ---
        // This prevents the race condition where getToken tries to find a SW before it's ready.
        const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
        await navigator.serviceWorker.ready; // Wait for it to be active

        // Pass the 'registration' to getToken so it uses the one we just set up
        const token = await getToken(messagingInstance, { 
            vapidKey: VAPID_KEY,
            serviceWorkerRegistration: registration 
        });
        return token;
      } else {
        console.log('Unable to get permission to notify.');
        return null;
      }
    } catch (err) {
      console.error('An error occurred while retrieving token. ', err);
      return null;
    }
};

// --- Foreground Message Listener ---
export const onForegroundMessage = (callback) => {
  const getMsging = async () => {
    const messagingInstance = await getMessagingInstance();
    if (messagingInstance) {
      onMessage(messagingInstance, (payload) => {
        console.log('Foreground message received: ', payload);
        
        // --- ⏱️ LATENCY CALCULATION ---
        // Ensure the backend actually attached the send_time before doing math
        if (payload.data && payload.data.sent_timestamp) {
            const receiveTime = Date.now();
            const sendTime = parseInt(payload.data.sent_timestamp, 10);
            const latency = receiveTime - sendTime;
            
            console.log(`🚨 FALL DETECTED IN: ${payload.data.location || 'Unknown'}`);
            console.log(`⏱️ End-to-End FCM Latency: ${latency} ms`);
        }
        // ------------------------------

        callback(payload); // Passes the payload to your UI dashboard components
      });
    }
  };
  getMsging();
};