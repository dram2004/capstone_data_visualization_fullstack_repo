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

  // VAPID KEY:
  const VAPID_KEY = "BBfnPxsCqJ0QdBtAfIFC8eToFdsQzgh7MFeTFJmzeg-qT1XbiA-M1YtSEk7B7FToMuaUeKEPQ8_RRc1N2Ncw8aE";

  // initialize firebase
  firebase.initializeApp(firebaseConfig);

  // create firebase messaging instance
  const messaging = firebase.messaging();

  // get button and token display elements
  const button = document.getElementById("getTokenButton");
const tokenDisplay = document.getElementById("tokenDisplay");

button.addEventListener("click", () => {
    console.log("Requesting notification permission...");
    tokenDisplay.innerText = "Requesting permission...";
    
    // 1. Request permission from the user
    Notification.requestPermission().then((permission) => {
        if (permission === "granted") {
            console.log("Notification permission granted.");
            tokenDisplay.innerText = "Permission granted. Fetching token...";
            
            // 2. Get the token
            return messaging.getToken({ vapidKey: VAPID_KEY });
        } else {
            console.log("Unable to get permission to notify.");
            tokenDisplay.innerText = "Permission was denied.";
        }
    }).then((token) => {
        if (token) {
            console.log("FCM Token:", token);
            tokenDisplay.innerText = token;
        } else {
            console.log("No token received.");
            tokenDisplay.innerText = "No token received. Make sure you are on localhost or HTTPS.";
        }
    }).catch((err) => {
        console.error("An error occurred while retrieving token. ", err);
        tokenDisplay.innerText = "Error: " + err.message;
    });
});


/* 
Test CURL command with devices FCM token:

curl -X 'POST' \
  'http://127.0.0.1:8000/api/v1/emergency' \
  -H 'Content-Type: application/json' \
  -d '{
    "user_id": "web-test-user",
    "device_token": "c2Qv9HHCS15_F3i7gbyuSh:APA91bGXgVP2oNMEyhL4tCHpurWwmrQxkFlpQuD5Sj1v86mY4j4gahOpBYjReFsyv1K7KeBtwG6TtAGp1_TwNE30zlONlncDvnlsMqjI5wDNKcYP5PxZs5w",
    "location": "Desktop Browser"
  }'
*/