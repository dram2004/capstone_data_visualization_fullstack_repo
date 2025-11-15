# imports for application and environment variables
import os
import datetime
from fastapi import FastAPI, HTTPException, Depends, Security, status
from pydantic import BaseModel
from dotenv import load_dotenv
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials, APIKeyHeader

# imports for influxDB
from influxdb_client import InfluxDBClient, Point, WritePrecision
from influxdb_client.client.write_api import SYNCHRONOUS
from influxdb_client.client.exceptions import InfluxDBError

# imports for firebase_admin
import firebase_admin
from firebase_admin import credentials, messaging, auth, firestore
from typing import List, Dict, Any # For type hinting
import random # For mock data

# load the environment variables for initial config
load_dotenv()

# creat object for app
backend_app = FastAPI(
    title="GuardianSense Backend API",
    version="1.0.0"
)

# --- CORS configuration block ---
# Define the "origins" (websites) that are allowed to call this API
origins = [
    "http://localhost:3000",
    "http://10.244.231.159:3000",
    "https://3f50d865fbd4.ngrok-free.app"  #ngrok url to test APN
]

backend_app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,       # Allow the origins list
    allow_credentials=True,    # Allow cookies
    allow_methods=["*"],       # Allow all methods
    allow_headers=["*"],       # Allow all headers
)

# --- Database & Service Initialization ---

# InfluxDB
influx_url = os.getenv("INFLUXDB_URL","https://us-central1-1.gcp.cloud2.influxdata.com")
influx_token = os.getenv("INFLUXDB_TOKEN")
influx_org = "dev team" # Make sure this matches your InfluxDB org
influx_bucket = "Patient_Data_GuardianSense"

try:
    client = InfluxDBClient(url=influx_url, token=influx_token, org=influx_org)
    write_api = client.write_api(write_options=SYNCHRONOUS)
    query_api = client.query_api()
    print("Successfully connected to InfluxDB.")
except Exception as e:
    print(f"Error connecting to InfluxDB: {e}")
    client = None

# Firebase
try:
    user_cred = credentials.Certificate("emergency-notif-guardiansense-firebase-PK.json")
    firebase_admin.initialize_app(user_cred)
    db = firestore.client() # Firestore client
    print("Successfully connected to Firebase Admin & Firestore.")
except Exception as e:
    print(f"Error connecting to Firebase: {e}")
    db = None

# --- Security 1: JWT for Users (Frontend) ---
token_auth_scheme = HTTPBearer()

async def get_current_user(creds: HTTPAuthorizationCredentials = Depends(token_auth_scheme)):
    """
    A dependency to validate the Firebase ID Token (JWT) from the Authorization header.
    Returns the decoded token (which includes the user's UID) if valid.
    """
    if not creds:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        token = creds.credentials
        decoded_token = auth.verify_id_token(token)
        return decoded_token
    except Exception as e:
        print(f"Error verifying token: {e}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )

# --- Security 2: API Key for ML Subsystem ---
ML_API_KEY = os.getenv("ML_SUBSYSTEM_API_KEY")
api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)

async def get_api_key(api_key: str = Security(api_key_header)):
    """
    A dependency to validate the secret API key from the ML subsystem.
    """
    if not ML_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, 
            detail="API key not configured on server"
        )
    if not api_key or api_key != ML_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing API Key",
        )
    return True

# --- Pydantic Data Models ---

# For user frontend
class DeviceRegistration(BaseModel):
    device_token: str

# For ML subsystem
class MLDataPoint(BaseModel):
    user_id: str # The UID of the user this data belongs to
    sensor_id: str
    measurement: str
    value: float

class MLEmergencyAlert(BaseModel):
    user_id: str # The UID of the user who fell
    location: str

# For data query responses
class TimeDataPoint(BaseModel): time: str; value: float
class FallEvent(BaseModel): time: str; location: str; notified: bool
class SummaryStats(BaseModel): total_events_last_hour: int; fall_events_last_hour: int


# --- Helper Functions ---
async def log_2_DB(measurement: str, tags: dict, fields: dict):
    if not client:
        print("influxDB client not available, Skipping logging of data")
        return
    point = Point(measurement).time(datetime.datetime.utcnow(), WritePrecision.NS)
    for key, value in tags.items(): point = point.tag(key, value)
    for key, value in fields.items(): point = point.field(key, value)
    try:
        write_api.write(bucket=influx_bucket, org=influx_org, record=point)
        print(f"Successfully logged '{measurement}' for user {tags.get('user_id')}")
    except Exception as e:
        print(f"Error logging to InfluxDB: {e}")

async def send_FCM_alert(token: str, user_id: str, location: str):
    try:
        message = messaging.Message(
            data={
                "title": "🚨 EMERGENCY: Fall Detected! 🚨",
                "body": f"A potential fall has been detected for user {user_id} near {location}."
            },
            android=messaging.AndroidConfig(priority="high"),
            apns=messaging.APNSConfig(
                payload=messaging.APNSPayload(aps=messaging.Aps(content_available=True)),
                headers={"apns-priority": "10"}
            ),
            token=token,
        )
        response = messaging.send(message)
        print(f"Successfully sent FCM message: {response}")
        return response
    except Exception as e:
        print(f"Error sending FCM message: {e}")
        return None

# --- API Endpoints ---

@backend_app.get("/")
def read_root():
    """A simple public endpoint to check if the API is running."""
    return {"status": "GuardianSense API is running"}

# --- USER-FACING ENDPOINTS (Secured by JWT) ---

@backend_app.post("/api/v1/register-device")
async def register_device(registration: DeviceRegistration, user_data: Dict[str, Any] = Depends(get_current_user)):
    """
    Stores the FCM device token in the logged-in user's Firestore profile.
    """
    user_id = user_data.get("uid")
    token = registration.device_token
    if not db:
        raise HTTPException(status_code=500, detail="Firestore client not available")
    try:
        user_doc_ref = db.collection("users").document(user_id)
        user_doc_ref.update({"fcm_token": token, "fcm_token_updated_at": datetime.datetime.utcnow()})
        print(f"Registered token for user '{user_id}': {token[:10]}...")
        return {"status": "success", "message": f"Device registered for user {user_id}"}
    except Exception as e:
        print(f"Error updating Firestore: {e}")
        raise HTTPException(status_code=500, detail="Could not register device token.")

@backend_app.get("/api/v1/query/recent-events/{measurement}", response_model=List[TimeDataPoint])
async def get_recent_events(measurement: str, user_data: Dict[str, Any] = Depends(get_current_user)):
    """
    MOCK: Returns fake time-series data for the logged-in user.
    """
    user_id = user_data.get("uid")
    print(f"Received request for recent events: {measurement} for user {user_id}")
    # In a real app, your Flux query would use:
    # |> filter(fn: (r) => r["user_id"] == "{user_id}")
    
    mock_data = []
    now = datetime.datetime.utcnow()
    for i in range(10):
        time = now - datetime.timedelta(minutes=(10 - i) * 5)
        value = random.uniform(60, 100) if measurement == "heart_rate" else random.uniform(0, 1)
        mock_data.append({"time": time.isoformat() + "Z", "value": round(value, 2)})
    return mock_data

@backend_app.get("/api/v1/query/fall-log", response_model=List[FallEvent])
async def get_fall_log(user_data: Dict[str, Any] = Depends(get_current_user)):
    """
    MOCK: Returns fake fall event data for the logged-in user.
    """
    user_id = user_data.get("uid")
    print(f"Received request for fall log for user {user_id}")
    # In a real app, your Flux query would use:
    # |> filter(fn: (r) => r["user_id"] == "{user_id}")
    
    mock_falls = []
    now = datetime.datetime.utcnow()
    locations = ["Living Room", "Kitchen", "Bedroom"]
    for i in range(random.randint(0, 3)):
        time = now - datetime.timedelta(minutes=random.randint(5, 55))
        mock_falls.append({
            "time": time.isoformat() + "Z",
            "location": random.choice(locations),
            "notified": random.choice([True, False])
        })
    mock_falls.sort(key=lambda x: x["time"], reverse=True)
    return mock_falls

@backend_app.get("/api/v1/query/summary-stats", response_model=SummaryStats)
async def get_summary_stats(user_data: Dict[str, Any] = Depends(get_current_user)):
    """
    MOCK: Returns fake summary statistics for the logged-in user.
    """
    user_id = user_data.get("uid")
    print(f"Received request for summary stats for user {user_id}")
    # In a real app, your Flux query would use:
    # |> filter(fn: (r) => r["user_id"] == "{user_id}")
    
    return {
        "total_events_last_hour": random.randint(50, 200),
        "fall_events_last_hour": random.randint(0, 3)
    }

# --- ML-FACING ENDPOINTS (Secured by API Key) ---

@backend_app.post("/api/v1/ml/data")
async def write_ml_data(data: MLDataPoint, is_authenticated: bool = Depends(get_api_key)):
    """
    Receives sensor data from the ML subsystem and logs it to InfluxDB.
    """
    await log_2_DB(
        measurement=data.measurement,
        tags={"sensor_id": data.sensor_id, "user_id": data.user_id}, # Tag with user_id
        fields={"value": data.value}
    )
    return {"status": "success", "message": f"Data point written for user {data.user_id}"}

@backend_app.post("/api/v1/ml/emergency")
async def trigger_ml_alert(alert: MLEmergencyAlert, is_authenticated: bool = Depends(get_api_key)):
    """
    Receives an emergency alert from the ML subsystem for a specific user.
    """
    user_id = alert.user_id
    location = alert.location

    if not db:
        raise HTTPException(status_code=500, detail="Firestore client not available")

    # 1. Look up the token for the user in Firestore
    try:
        user_doc = db.collection("users").document(user_id).get()
        if not user_doc.exists:
            raise HTTPException(status_code=404, detail=f"User profile not found for user_id: {user_id}")
        token = user_doc.to_dict().get("fcm_token")
    except Exception as e:
        raise HTTPException(status_code=500, detail="Could not retrieve user profile.")

    if not token:
        await log_2_DB(
            measurement="fall_event",
            tags={"user_id": user_id, "source": "ml"},
            fields={"location": location, "notified": False, "error": "No token found"}
        )
        return {"status": "warning", "message": f"Fall event logged for {user_id}, but no device token was registered."}

    # 2. Try sending the notification
    fcm_response = await send_FCM_alert(
        token=token,
        user_id=user_id,
        location=location
    )
    notification_sent = fcm_response is not None

    # 3. Log the event to InfluxDB
    await log_2_DB(
        measurement="fall_event",
        tags={"user_id": user_id, "source": "ml"},
        fields={"location": location, "notified": notification_sent}
    )

    if notification_sent:
        return {"status": "success", "message": "ML-triggered notification sent and event logged."}
    else:
        return {"status": "warning", "message": f"Fall event logged, but failed to send notification (token might be invalid)."}