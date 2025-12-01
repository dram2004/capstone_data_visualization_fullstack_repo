// IMPORTS: only need initialize app, getMessaging, getToken, and isSupported
import { initializeApp } from 'firebase/app';
import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';

// firebase config object
const firebaseConfig = {
    apiKey: "AIzaSyC-0165jbjb2xEQ_6FDZ11eEwro0AeZ_SQ",
    authDomain: "emergency-notif-guardiansense.firebaseapp.com",
    projectId: "emergency-notif-guardiansense",
    storageBucket: "emergency-notif-guardiansense.firebasestorage.app",
    messagingSenderId: "678751428439",
    appId: "1:678751428439:web:496f9a7ee34b49a904a812",
    measurementId: "G-QS51SZQZ8G"
};

const VAPID_KEY = "BBfnPxsCqJ0QdBtAfIFC8eToFdsQzgh7MFeTFJmzeg-qT1XbiA-M1YtSEk7B7FToMuaUeKEPQ8_RRc1N2Ncw8aE";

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
        callback(payload);
      });
    }
  };
  getMsging();
};