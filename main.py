# main.py
import os
import datetime
from fastapi import FastAPI, HTTPException, Depends, Security, status
from pydantic import BaseModel
from dotenv import load_dotenv
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials, APIKeyHeader

# InfluxDB
from influxdb_client import InfluxDBClient, Point, WritePrecision
from influxdb_client.client.write_api import SYNCHRONOUS
from influxdb_client.client.exceptions import InfluxDBError

# Firebase
import firebase_admin
from firebase_admin import credentials, messaging, auth, firestore
from typing import List, Dict, Any, Optional
import random

# --- Load Config ---
load_dotenv()
backend_app = FastAPI(title="GuardianSense Backend API", version="1.0.0")

# --- CORS ---
origins = [
    "http://localhost:3000",
    "http://10.244.231.159:3000", # Your phone's IP
    # Add your ngrok URL here if you use it
]
backend_app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Service Initialization ---
influx_url = os.getenv("INFLUXDB_URL")
influx_token = os.getenv("INFLUXDB_TOKEN")
influx_org = "dev team"
influx_bucket = "patient_datav3"

try:
    client = InfluxDBClient(url=influx_url, token=influx_token, org=influx_org)
    write_api = client.write_api(write_options=SYNCHRONOUS)
    query_api = client.query_api()
    print("Successfully connected to InfluxDB.")
except Exception as e:
    print(f"Error connecting to InfluxDB: {e}")
    client = None

try:
    user_cred = credentials.Certificate("emergency-notif-guardiansense-firebase-PK.json")
    firebase_admin.initialize_app(user_cred)
    db = firestore.client()
    print("Successfully connected to Firebase Admin & Firestore.")
except Exception as e:
    print(f"Error connecting to Firebase: {e}")
    db = None

# --- Security ---
token_auth_scheme = HTTPBearer()
ML_API_KEY = os.getenv("ML_SUBSYSTEM_API_KEY")
api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)

async def get_current_user(creds: HTTPAuthorizationCredentials = Depends(token_auth_scheme)):
    try:
        token = creds.credentials
        decoded_token = auth.verify_id_token(token)
        return decoded_token
    except Exception as e:
        raise HTTPException(status_code=401, detail="Invalid authentication credentials")

async def get_api_key(api_key: str = Security(api_key_header)):
    if not ML_API_KEY:
        raise HTTPException(status_code=500, detail="API key not configured on server")
    if not api_key or api_key != ML_API_KEY:
        raise HTTPException(status_code=401, detail="Invalid or missing API Key")
    return True

# --- Pydantic Models ---
class DeviceRegistration(BaseModel): device_token: str
class MLDataPoint(BaseModel): user_id: str; sensor_id: str; measurement: str; value: Any; timestamp: Optional[str] = None
class MLEmergencyAlert(BaseModel): user_id: str; location: str; timestamp: Optional[str] = None
class TimeDataPoint(BaseModel): time: datetime.datetime; value: Any
class FallEvent(BaseModel): time: datetime.datetime; location: str; notified: bool
class SummaryStats(BaseModel): fall_events_last_hour: int
class PosturePercentage(BaseModel): posture: str; percentage: float
class ActivityStat(BaseModel): description: str; value: str

# --- Helper Functions (No change) ---
async def log_2_DB(measurement: str, tags: dict, fields: dict, timestamp: Optional[str] = None):
    # ... (same as your current file) ...
    if not client: return
    # Create the point and manually set its time
    point = Point(measurement)
    if timestamp:
        point = point.time(timestamp) # Use the historical timestamp
    else:
        point = point.time(datetime.datetime.utcnow(), WritePrecision.NS) # Fallback to now
    
    for key, value in tags.items(): point = point.tag(key, value)
    for key, value in fields.items(): point = point.field(key, value)
    try:
        write_api.write(bucket=influx_bucket, org=influx_org, record=point)
        print(f"Successfully logged '{measurement}' for user {tags.get('user_id')}")
    except Exception as e:
        print(f"Error logging to InfluxDB: {e}")

async def send_FCM_alert(token: str, user_id: str, location: str):
    # ... (same as your current file) ...
    try:
        message = messaging.Message(data={"title": "🚨 EMERGENCY: Fall Detected! 🚨", "body": f"A potential fall has been detected for user {user_id} near {location}."}, token=token)
        response = messaging.send(message)
        print(f"Successfully sent FCM message: {response}")
        return response
    except Exception as e:
        print(f"Error sending FCM message: {e}")
        return None

# --- API Endpoints ---

@backend_app.get("/")
def read_root(): return {"status": "GuardianSense API is running"}

# --- USER-FACING (JWT Secured) ---
@backend_app.post("/api/v1/register-device")
async def register_device(registration: DeviceRegistration, user_data: Dict[str, Any] = Depends(get_current_user)):
    # ... (same as your current file) ...
    user_id = user_data.get("uid")
    token = registration.device_token
    if not db: raise HTTPException(status_code=500, detail="Firestore client not available")
    try:
        user_doc_ref = db.collection("users").document(user_id)
        user_doc_ref.update({"fcm_token": token, "fcm_token_updated_at": datetime.datetime.utcnow()})
        return {"status": "success", "message": f"Device registered for user {user_id}"}
    except Exception as e:
        raise HTTPException(status_code=500, detail="Could not register device token.")

# --- ML-FACING (API Key Secured) ---
@backend_app.post("/api/v1/ml/data")
async def write_ml_data(data: MLDataPoint, is_authenticated: bool = Depends(get_api_key)):
    await log_2_DB(
        measurement=data.measurement,
        tags={"sensor_id": data.sensor_id, "user_id": data.user_id},
        fields={"value": data.value},
        timestamp=data.timestamp
    )
    return {"status": "success", "message": f"Data point written for user {data.user_id}"}

@backend_app.post("/api/v1/ml/emergency")
async def trigger_ml_alert(alert: MLEmergencyAlert, is_authenticated: bool = Depends(get_api_key)):
    # ... (same logic as your current file) ...
    user_id = alert.user_id; location = alert.location
    if not db: raise HTTPException(status_code=500, detail="Firestore client not available")
    try:
        user_doc = db.collection("users").document(user_id).get()
        if not user_doc.exists: raise HTTPException(status_code=404, detail="User profile not found")
        token = user_doc.to_dict().get("fcm_token")
    except Exception as e:
        raise HTTPException(status_code=500, detail="Could not retrieve user profile.")
    
    notified = False
    if token:
        fcm_response = await send_FCM_alert(token=token, user_id=user_id, location=location)
        notified = fcm_response is not None
    
    await log_2_DB(
        measurement="fall_event",
        tags={"user_id": user_id, "source": "ml"},
        fields={"location": location, "notified": notified},
        timestamp=alert.timestamp
    )
    if notified: return {"status": "success", "message": "Emergency notification sent and event logged."}
    else: return {"status": "warning", "message": f"Fall event logged, but no device token was registered."}

# --- REAL QUERY ENDPOINTS (JWT Secured) ---
# This is the new section that replaces all mock data.

def get_time_filter(time_range_hours: int, user_id: str):
    """Helper to create the main Flux query filter"""
    return f'''
    from(bucket: "{influx_bucket}")
      |> range(start: -{time_range_hours}h)
      |> filter(fn: (r) => r["_measurement"] == "posture" or r["_measurement"] == "fall_event")
      |> filter(fn: (r) => r["user_id"] == "{user_id}")
    '''

@backend_app.get("/api/v1/query/posture-transitions", response_model=List[TimeDataPoint])
async def get_posture_transitions(hours: int = 24, user_data: Dict[str, Any] = Depends(get_current_user)):
    """Returns raw posture data, downsampled for the transition chart."""
    user_id = user_data.get("uid")
    
    # --- THIS IS THE FIX ---
    # Determine the window period based on the time range
    # e.g., for 24h, group data into 5-minute windows
    # for 1h, group data into 1-minute windows
    window_period = "5m"
    if hours <= 3:
        window_period = "1m"
    elif hours <= 12:
        window_period = "3m"

    # This query groups data into time windows (e.g., 5m)
    # and returns the *last* posture seen in that window.
    # This creates a much cleaner chart.
    flux_query = f'''
    from(bucket: "{influx_bucket}")
      |> range(start: -{hours}h)
      |> filter(fn: (r) => r["_measurement"] == "posture")
      |> filter(fn: (r) => r["user_id"] == "{user_id}")
      |> aggregateWindow(every: {window_period}, fn: last, createEmpty: false)
      |> sort(columns: ["_time"])
    '''
    try:
        result = query_api.query(org=influx_org, query=flux_query)
        data = [{"time": r.get_time(), "value": r.get_value()} for table in result for r in table.records]
        return data
    except Exception as e:
        print(f"Error querying InfluxDB: {e}")
        raise HTTPException(status_code=500, detail="Error fetching posture data")

@backend_app.get("/api/v1/query/latest-posture", response_model=Optional[TimeDataPoint])
async def get_latest_posture(user_data: Dict[str, Any] = Depends(get_current_user)):
    """Returns the single most recent posture."""
    user_id = user_data.get("uid")
    
    # --- THIS IS THE FIX ---
    # Removed the Python comments (#) from inside the query string
    flux_query = f'''
    from(bucket: "{influx_bucket}")
      |> range(start: -24h)
      |> filter(fn: (r) => r["_measurement"] == "posture")
      |> filter(fn: (r) => r["user_id"] == "{user_id}")
      |> last()
    '''
    # --- END OF FIX ---
    
    try:
        result = query_api.query(org=influx_org, query=flux_query)
        # A safer check that also handles "no results found"
        if result and len(result) > 0 and len(result[0].records) > 0:
            r = result[0].records[0]
            return {"time": r.get_time(), "value": r.get_value()}
        return None # No data found
    except Exception as e:
        print(f"Error querying latest posture: {e}") # Added logging
        raise HTTPException(status_code=500, detail="Error fetching latest posture")

@backend_app.get("/api/v1/query/posture-percentage", response_model=List[PosturePercentage])
async def get_posture_percentage(hours: int = 24, user_data: Dict[str, Any] = Depends(get_current_user)):
    """Calculates the percentage of time spent in each posture."""
    user_id = user_data.get("uid")
    
    # This is the corrected, working Flux query
    flux_query = f'''
    import "contrib/tomhollingworth/events"
    
    base = from(bucket: "{influx_bucket}")
      |> range(start: -{hours}h)
      |> filter(fn: (r) => r["_measurement"] == "posture")
      |> filter(fn: (r) => r["user_id"] == "{user_id}")
      |> events.duration(unit: 1s, columnName: "duration")

    // Get the total duration of all events
    totalDuration = base
      |> sum(column: "duration")
      |> findRecord(fn: (key) => true, idx: 0)

    // Calculate sum for each posture and divide by total
    base
      |> group(columns: ["_value"])
      |> sum(column: "duration")
      |> group()
      |> map(fn: (r) => ({{
            _value: r._value,
            // Use float(v: ...) for both, and use the totalDuration variable
            percentage: (float(v: r.duration) / float(v: totalDuration.duration)) * 100.0
        }}))
      |> map(fn: (r) => ({{
            posture: if r._value == 0 then "Laying"
                     else if r._value == 1 then "Sitting"
                     else "Standing",
            percentage: r.percentage
        }}))
    '''
    try:
        result = query_api.query(org=influx_org, query=flux_query)
        data = [{"posture": r.values.get("posture"), "percentage": r.values.get("percentage")} for table in result for r in table.records]
        
        # Ensure all postures are present, even if 0%
        present_postures = {d["posture"] for d in data}
        if "Laying" not in present_postures: data.append({"posture": "Laying", "percentage": 0.0})
        if "Sitting" not in present_postures: data.append({"posture": "Sitting", "percentage": 0.0})
        if "Standing" not in present_postures: data.append({"posture": "Standing", "percentage": 0.0})
        
        return data
    except Exception as e:
        print(f"Error in percentage query: {e}")
        raise HTTPException(status_code=500, detail="Error calculating percentages")

@backend_app.get("/api/v1/query/fall-log", response_model=List[FallEvent])
async def get_fall_log(hours: int = 24, user_data: Dict[str, Any] = Depends(get_current_user)):
    """Returns a log of all fall events in the time range."""
    user_id = user_data.get("uid")
    
    # This query finds all fall_event fields, pivots them so 'location'
    # and 'notified' are in the same row, and sorts by time.
    flux_query = f'''
    from(bucket: "{influx_bucket}")
      |> range(start: -{hours}h)
      |> filter(fn: (r) => r["_measurement"] == "fall_event")
      |> filter(fn: (r) => r["user_id"] == "{user_id}")
      |> filter(fn: (r) => r["_field"] == "location" or r["_field"] == "notified")
      |> pivot(rowKey:["_time"], columnKey: ["_field"], valueColumn: "_value")
      |> sort(columns: ["_time"], desc: true)
    '''
    
    try:
        result = query_api.query(org=influx_org, query=flux_query)
        data = []
        for table in result:
            for r in table.records:
                # --- THIS IS THE FIX ---
                # Use r.values.get() instead of r.get_value_by_key()
                data.append({
                    "time": r.get_time(),
                    "location": r.values.get("location"),
                    "notified": r.values.get("notified")
                })
        return data
    except Exception as e:
        print(f"Error querying fall log: {e}") # Added logging
        raise HTTPException(status_code=500, detail="Error fetching fall log")

# Note: The "longest duration" query is extremely complex in Flux.
# For a presentation, it's better to calculate this on the client-side
# from the /api/v1/query/posture-transitions data.
# We will create a simple mock endpoint for it for now.
@backend_app.get("/api/v1/query/activity-stats", response_model=List[ActivityStat])
async def get_activity_stats(hours: int = 24, user_data: Dict[str, Any] = Depends(get_current_user)):
    """MOCK: Returns fake activity stats."""
    return [
        {"description": "Longest time spent laying", "value": f"{random.randint(6,9)}h {random.randint(0,59)}m"},
        {"description": "Longest time spent sitting", "value": f"{random.randint(2,5)}h {random.randint(0,59)}m"}
    ]