// Import the 'compat' scripts to work correctly with the v9 modular SDK in your app
importScripts('https://www.gstatic.com/firebasejs/9.22.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.22.0/firebase-messaging-compat.js');

const firebaseConfig = {
    apiKey: "AIzaSyC-0165jbjb2xEQ_6FDZ11eEwro0AeZ_SQ",
    authDomain: "emergency-notif-guardiansense.firebaseapp.com",
    projectId: "emergency-notif-guardiansense",
    storageBucket: "emergency-notif-guardiansense.firebasestorage.app",
    messagingSenderId: "678751428439",
    appId: "1:678751428439:web:496f9a7ee34b49a904a812",
    measurementId: "G-QS51SZQZ8G"
};

// Initialize with the compat method
firebase.initializeApp(firebaseConfig);

const messaging = firebase.messaging();

// Handler for background messages
messaging.onBackgroundMessage((payload) => {
    const receiveTimeMs = Date.now();
    console.log("Received background message ", payload);

    // --- LATENCY CALCULATION ---
    if (payload.data && payload.data.sent_timestamp) {
        const sentTimeMs = parseInt(payload.data.sent_timestamp, 10);
        const latency = receiveTimeMs - sentTimeMs;
        console.log(`--- LATENCY TEST RESULT ---`);
        console.log(`Sent:     ${sentTimeMs}`);
        console.log(`Received: ${receiveTimeMs}`);
        console.log(`Latency:  ${latency} ms`);
        console.log(`---------------------------`);
    }

    const notificationTitle = payload.data.title;
    const notificationOptions = {
        body: payload.data.body,
        icon: '/notification_icon.jpg' // Ensure this file exists in /public
    };

    return self.registration.showNotification(notificationTitle, notificationOptions);
});