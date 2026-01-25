GuardianSense System Documentation
This repository contains the full source code for the GuardianSense Data Visualization & UI Subsystem. It consists of a FastAPI Backend for secure data ingestion and querying, and a Next.js Frontend for real-time monitoring, historical analysis, and 3D point cloud visualization.

🚀 INSTRUCTIONS FOR USE OF GUARDIANSENSE WEB-INTERFACE
1. Start the Backend Server
The backend handles database connections, authentication, and API requests.

Navigate to the Backend folder.

Run the FastAPI server using Uvicorn:

Bash

uvicorn main:backend_app --reload
Status: Backend server is now running at http://127.0.0.1:8000.

2. Start the Frontend Server
The frontend provides the user dashboard and visualization interface.

Navigate to the frontend folder: guardiansense-ui.

Run the Next.js development server:

Bash

npm run dev
Status: Web dashboard is now running at http://localhost:3000.

3. Start the Fake Point Cloud Server (Simulation)
This emulates the Raspberry Pi sending live LiDAR data over a WebSocket.

Stay in the guardiansense-ui folder.

Open a new terminal.

Run the emulation script:

Bash

node fake-points-server.js
Status: Server creating fake point cloud is running on port 8765. It can now be streamed from the Point Cloud page in the dashboard.

4. Populate Data for Charts
To visualize historical trends, you must generate synthetic data.

Open the Backend folder in a new terminal.

Run the data generation script:

Bash

python datagen.py
Status: This adds ~2500 data points (postures) spanning a 24-hour period and ~24 emergency fall events to the InfluxDB database.

📱 Mobile Notifications Setup (Optional)
If you need to run the app on your phone to demonstrate mobile push notifications, you must tunnel your localhost to a secure public URL (HTTPS).

Start Ngrok Tunnel:

Go to frontend folder: guardiansense-ui.

Run:

Bash

./ngrok http 3000
Update Backend CORS:

Copy the HTTPS URL provided by Ngrok (e.g., https://random-id.ngrok-free.app).

Open Backend/main.py.

Add this URL to the origins list in the CORS middleware configuration.

Restart the Backend server.

On Your Phone:

Open the Ngrok link in Safari (iOS) or Chrome (Android).

Add the site to Home Screen (Required for iOS Web Push).

Open the app from the Home Screen and log in. You can now receive notifications.

⚡ Triggering Emergency Alerts (Testing)
To verify the alert system from the command line, use curl.

Set your API Key variable:

Bash

API_KEY="SICK_LIDAR_BOMBASTIC_ML_UPLOAD"
Trigger Alert (Laptop User):

Bash

curl -X POST 'http://127.0.0.1:8000/api/v1/ml/emergency' \
  -H "X-API-Key: $API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{
    "user_id": "7XTbHxI2BFOxwcvSNVhDSuGMbsK2",
    "location": "Quick Demo Test"
  }'
Trigger Alert (Phone User): (Replace user_id with the UID of the account logged in on the phone)

Bash

curl -X POST 'http://127.0.0.1:8000/api/v1/ml/emergency' \
  -H "X-API-Key: $API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{
    "user_id": "quKMzoFW10UFkHSkpmmxsSNfhS33",
    "location": "Quick Demo Test"
  }'
📚 Backend Documentation (main.py)
The backend is built with FastAPI. It acts as the secure gatekeeper between the UI, the ML subsystem, and the databases (InfluxDB & Firebase).

Core Security Dependencies
get_current_user:

Purpose: Secures user-facing endpoints (Dashboard).

Mechanism: Extracts the Bearer token (JWT) from the request header. Uses firebase_admin.auth.verify_id_token to validate it.

Returns: The decoded token containing the user's uid.

get_api_key:

Purpose: Secures machine-to-machine endpoints (ML Subsystem).

Mechanism: Checks the X-API-Key header against the server's stored secret (ML_SUBSYSTEM_API_KEY).

Data Models (Pydantic)
These models define the strict data structures accepted by the API.

MLDataPoint: Structure for sensor readings sent by the ML system. Contains user_id, sensor_id, measurement, value, and an optional timestamp.

MLEmergencyAlert: Structure for fall alerts. Contains user_id, location, and timestamp.

DeviceRegistration: Used by the frontend to send its FCM token. Contains device_token.

Response Models: TimeDataPoint, FallEvent, SummaryStats, PosturePercentage define the shape of data returned to the dashboard.

Helper Functions
log_2_DB(measurement, tags, fields, timestamp):

Function: Writes a single data point to InfluxDB Cloud.

Logic: Creates a Point object, adds tags (like user_id) for indexing, adds fields (values), and sets the timestamp. Uses the asynchronous write_api.

send_FCM_alert(token, user_id, location):

Function: Sends a high-priority push notification via Firebase Cloud Messaging.

Logic: Constructs a messaging.Message with a data payload (Title, Body). Sets Android priority to high and APNs (iOS) priority to 10 (critical) to ensure delivery even in doze mode.

API Endpoints
1. ML Subsystem Endpoints (Protected by API Key)
POST /api/v1/ml/data:

Input: MLDataPoint (JSON).

Action: Logs raw sensor data (e.g., posture classification) to InfluxDB tagged with the user's ID.

POST /api/v1/ml/emergency:

Input: MLEmergencyAlert (JSON).

Action:

Look up the user in Firestore to find their registered FCM token.

If a token exists, call send_FCM_alert to notify the user's device.

Log the "fall_event" to InfluxDB, recording whether the notification was successful.

2. User Frontend Endpoints (Protected by JWT)
POST /api/v1/register-device:

Input: DeviceRegistration (JSON).

Action: Updates the user's document in Firestore (users/{uid}) with the new fcm_token. This links a specific phone/browser to a user account.

GET /api/v1/query/posture-transitions:

Action: Queries InfluxDB for posture history. Uses aggregateWindow with a last selector to downsample data, creating a clean "stepped" line chart for visualization.

GET /api/v1/query/posture-percentage:

Action: Uses a complex Flux query with events.duration() to calculate the total time spent in each posture (Laying, Sitting, Standing) and returns percentages for pie/bar charts.

GET /api/v1/query/fall-log:

Action: Retrieves a history of fall events. Uses pivot in Flux to combine "location" and "notified" fields into a single table row for display.

GET /api/v1/query/activity-stats:

Action: Fetches raw posture data and uses Python logic to calculate the "Longest Continuous Streak" for each posture (e.g., "Longest time spent laying: 8h 12m").

💻 Frontend Documentation (guardiansense-ui)
The frontend is a Next.js application using Material-UI (MUI) for components and Firebase for client-side services.

Key Pages
1. Dashboard (src/app/page.js)
This is the main view for the user.

useEffect (Initialization):

Checks if a user is logged in (currentUser).

Calls getFirebaseToken() to request notification permissions.

Calls axiosInstance.post('/register-device') to send the token to the backend.

fetchData function:

Runs in parallel using Promise.all.

Calls all the GET /query/... endpoints to populate the dashboard charts.

Updates local state variables (summaryStats, fallLog, heartRateData) which trigger the UI to re-render.

Visualization:

Uses react-chartjs-2 to render the Posture Transitions (Line chart) and Posture Breakdown (Bar chart).

Uses MUI Table to display the Recent Fall Alerts log.

2. Point Cloud View (src/app/point-cloud/page.js)
This page handles the live 3D stream.

Technology: Uses @react-three/fiber (React wrapper for Three.js) and @foxglove/ws-protocol.

PointCloudScene Component:

Receives a raw array of points [[x,y,z], ...].

Uses useMemo to convert this array into a THREE.BufferGeometry for efficient rendering.

Renders the points inside a <Canvas> with lighting, camera controls (OrbitControls), and a reference grid (Grid).

WebSocket Logic:

Connects to the ws:// (or wss:// via ngrok) server.

Listens for binary messages.

Parses the PointCloud2 binary format using a DataView to extract X, Y, Z float values.

Updates the points state, which triggers a re-render of the 3D scene.

Utilities & Contexts
src/utils/axiosInstance.js:

A wrapper around the standard Axios library.

Interceptor: Automatically retrieves the current user's Firebase ID Token (user.getIdToken()) and attaches it to the Authorization: Bearer ... header of every outgoing request. This ensures all API calls are secure.

src/context/AuthContext.js:

Manages global user state (currentUser).

Provides login, signup, and logout functions.

Monitors Firebase Auth state changes (onAuthStateChanged) to keep the UI in sync with the user's session.

src/utils/firebase.js:

Initializes the Firebase SDK.

getFirebaseToken: Safely checks for browser support (isSupported()), requests notification permission, and retrieves the FCM token.

registerServiceWorker: Ensures the background worker is installed to handle push notifications.

Service Worker (public/firebase-messaging-sw.js)
This script runs in the background, separate from the main page thread.

messaging.setBackgroundMessageHandler:

Listens for push notifications from Firebase when the tab is closed or inactive.

Latency Test Logic: Calculates the time difference between sent_timestamp (from the payload) and Date.now() to verify alert speed.

Display: Uses self.registration.showNotification to generate the system-level pop-up with the "Emergency" title and icon.

🛠️ Simulation Scripts
datagen.py
A Python script used to populate the database for validation and demos.

Logic:

Simulates a "day in the life" schedule (Sleep -> Breakfast -> Work -> Relax).

Generates timestamps sequentially to ensure accurate duration calculations.

Sends data to the backend using the ML_API_KEY for authentication.

fake-points-server.js
A Node.js script that mimics the Raspberry Pi.

Logic:

Starts a WebSocket server on port 8765.

Generates a random 3D cloud of points (shaped like a cube or humanoid).

Broadcasts this data 10 times per second to any connected client (the frontend).
