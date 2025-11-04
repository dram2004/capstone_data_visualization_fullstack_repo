// Import and initialize the Firebase SDK
importScripts("https://www.gstatic.com/firebasejs/8.10.0/firebase-app.js");
importScripts("https://www.gstatic.com/firebasejs/8.10.0/firebase-messaging.js");

// firebase config object:
const firebaseConfig = {
    apiKey: "AIzaSyC-0165jbjb2xEQ_6FDZ11eEwro0AeZ_SQ",
    authDomain: "emergency-notif-guardiansense.firebaseapp.com",
    projectId: "emergency-notif-guardiansense",
    storageBucket: "emergency-notif-guardiansense.firebasestorage.app",
    messagingSenderId: "678751428439",
    appId: "1:678751428439:web:496f9a7ee34b49a904a812",
    measurementId: "G-QS51SZQZ8G"
  };

firebase.initializeApp(firebaseConfig);

const messaging = firebase.messaging();

// This handler will be called when a notification is received
// while the page is in the background or closed.
messaging.setBackgroundMessageHandler((payload) => {
    // payload is the full message object received from FastAPI server
    console.log("Received background message ", payload);

    const notificationTitle = payload.data.title;
    const notificationOptions = {
        body: payload.data.body,
        icon: '/notification_icon.jpg' // Keep this commented out for now
    };
    // creates and displays the pop-up on the user's desktop with built n browser API
    return self.registration.showNotification(notificationTitle, notificationOptions);
}); 