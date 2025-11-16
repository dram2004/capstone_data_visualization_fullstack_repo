// IMPORTS: only need initialize app and getMessaging, and getToken functions from Firebase SDK
import { initializeApp } from 'firebase/app';
import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';

// firebase config object: This tells SDK which Firebase Project to connect to, this config is found in firebase console
const firebaseConfig = {
    apiKey: "AIzaSyC-0165jbjb2xEQ_6FDZ11eEwro0AeZ_SQ",
    authDomain: "emergency-notif-guardiansense.firebaseapp.com",
    projectId: "emergency-notif-guardiansense",
    storageBucket: "emergency-notif-guardiansense.firebasestorage.app",
    messagingSenderId: "678751428439",
    appId: "1:678751428439:web:496f9a7ee34b49a904a812",
    measurementId: "G-QS51SZQZ8G"
};
// VAPID KEY: this acts as web push certificate key that proves site is allowed to request tokens, this is also found in firebase console
const VAPID_KEY = "BBfnPxsCqJ0QdBtAfIFC8eToFdsQzgh7MFeTFJmzeg-qT1XbiA-M1YtSEk7B7FToMuaUeKEPQ8_RRc1N2Ncw8aE";

// --- Initialization ---
const app = initializeApp(firebaseConfig);

// --- LAZY-LOADED MESSAGING ---
let messaging = null; // Declare the variable, initially null
let messagingSupported = null; // Cache the support status

// Function to safely initialize messaging only in the browser
const getMessagingInstance = async () => {
  // Check if we already know the support status
  if (messagingSupported === null) {
    messagingSupported = (typeof window !== 'undefined') && (await isSupported());
  }

  if (messagingSupported) {
    if (!messaging) { // Only initialize once
      messaging = getMessaging(app);
    }
    return messaging;
  }
  return null; // Return null if not supported or on server
};

// --- Token Function ---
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
        const token = await getToken(messagingInstance, { vapidKey: VAPID_KEY });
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

// --- Service Worker Registration ---
// We must also check for support before registering the worker
const registerServiceWorker = async () => {
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    const messagingInstance = await getMessagingInstance();
    if (messagingInstance) { // Only register if messaging is supported
      navigator.serviceWorker
        .register('/firebase-messaging-sw.js')
        .then((registration) => {
          console.log('Firebase service worker registered:', registration);
        })
        .catch((err) => {
          console.error('Service worker registration failed:', err);
        });
    }
  }
};

// This function will be called by our React app to set up the foreground listener
export const onForegroundMessage = (callback) => {
  const getMsging = async () => {
    const messagingInstance = await getMessagingInstance();
    if (messagingInstance) {
      // Set up the listener
      onMessage(messagingInstance, (payload) => {
        console.log('Foreground message received: ', payload);
        callback(payload); // Pass the message payload to our React app
      });
    }
  };
  getMsging();
};

// Call the function to register the service worker
registerServiceWorker();
