# main.py
import os
import datetime
import time
import json 
from fastapi import FastAPI, HTTPException, Depends, Security, status, WebSocket, WebSocketDisconnect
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

# import firebase credentials helper
from firebase_setup import get_firebase_credentials

# import trigger_vapi_call from call_agent.py
try:
    from call_agent import trigger_vapi_call
except ImportError: # in case the import didnt work
    print("Warning: call_agent.py not found. AI calls will fail.")
    def trigger_vapi_call(phone): return None


# --- Load Config ---
load_dotenv()
backend_app = FastAPI(title="GuardianSense Backend API", version="1.0.0")

# --- CORS ---
# origins = [
#     "http://localhost:3000",
#     "http://10.244.231.159:3000", # Your phone's IP
#     # Add your ngrok URL here if you use it
#     "https://7ec85d807176.ngrok-free.app"
# ]
backend_app.add_middleware( # allows all origins (at least till after migration)
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Service Initialization ---
# InfluxDB setup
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
# firebase setup
try:
    user_cred = get_firebase_credentials()
    if not firebase_admin._apps:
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
class UserProfileUpdate(BaseModel): phone_number: str 
class MLDataPoint(BaseModel): user_id: str; sensor_id: str; measurement: str; value: Any; timestamp: Optional[str] = None
class MLEmergencyAlert(BaseModel): user_id: str; location: str; timestamp: Optional[str] = None
class TimeDataPoint(BaseModel): time: datetime.datetime; value: Any
class FallEvent(BaseModel): time: datetime.datetime; location: str; notified: bool
class SummaryStats(BaseModel): fall_events_last_hour: int
class PosturePercentage(BaseModel): posture: str; percentage: float
class ActivityStat(BaseModel): description: str; value: str

# --- Class For Connection Manager ---
class ConnectionManager:
    def __init__(self):
        # when initializing class:
        # 1) need to set active viewers to the frontend 
        self.active_viewers: List[WebSocket] = []
        # 2) need to set the source to raspberryPi
        self.active_source: WebSocket | None = None
    
    # method for connecting the viewer --> frontend
    async def connect_viewer(self, websocket: WebSocket):
        await websocket.accept() # waits till connection is accepted by the viewer
        self.active_viewers.append(websocket) # adding websocket to the active_viewers list
        print(f"Viewer has connected via websocket. Total connections: {len(self.active_viewers)}")

    # method for disconnecting the viewer
    def disconnect_viewer(self, websocket: WebSocket):
        if websocket in self.active_viewers: # if websocket exists in active_viewers, remove it
            self.active_viewers.remove(websocket)
            print(f"Viewer disconnected. Remaining: {len(self.active_viewers)}")

    # method for connecting source (Razz)
    async def connect_source(self, websocket: WebSocket):
        # await websocket.accept() # wait until websocket connection accepted by the Pi
        self.active_source = websocket # set the connected websocket to the active source
        print("--- RaspberryPi Successfully Connected ---")
    
    # method for disconnecting the source (Razz leaving)
    def disconnect_source(self):
        self.active_source = None # set active source variable to None
        print("--- RaspberryPi Disconnected ---")

    # method for broadcasting websocket received message to the viewer
    async def broadcast_to_viewers(self, message: str):
        # relay JSON string received from the Pi to all connected frontends
        for connection in self.active_viewers: # loop going through all connections present in active viewers list
            try:
                await connection.send_text(message) # wait till connection finishes sending Json message
            except Exception as e:
                print(f"Error broadcasting to frontend: {e}")

# initialize connection manager object with the name 'manager'
manager = ConnectionManager() 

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
    try:
        # Capture precise send time
        send_time_ms = str(int(time.time() * 1000))
        print(f"--- LATENCY TEST: Sending alert at {send_time_ms} ms ---")
        # build notification message
        message = messaging.Message(
            data={
                "title": "🚨 EMERGENCY: Fall Detected! 🚨",
                "body": f"A potential fall has been detected for user {user_id} near {location}.",
                "sent_timestamp": send_time_ms # <--- ADD THIS FIELD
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
def read_root(): return {"status": "GuardianSense API is running"}

# --- WebSocket Endpoints For Streaming Point Cloud from Pi to Frontend ---
@backend_app.websocket("/ws/viewer")
async def websocket_viewer(websocket: WebSocket):
    await manager.connect_viewer(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect_viewer(websocket)

@backend_app.websocket("/ws/source")
async def websocket_source(websocket: WebSocket):
    # Cloud Run (The Infrastructure) handles the auth before the request 
    # ever reaches this line. If we are here, the connection is authenticated.
    await websocket.accept()
    await manager.connect_source(websocket)
    try:
        while True:
            data = await websocket.receive_text()
            await manager.broadcast_to_viewers(data)
    except WebSocketDisconnect:
        manager.disconnect_source()
    except Exception as e:
        print(f"Source Error: {e}")
        manager.disconnect_source()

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

# endpoint for addiing phone number to users information
@backend_app.post("/api/v1/update-profile") 
async def update_profile(profile: UserProfileUpdate, user_data: Dict[str, Any] = Depends(get_current_user)):
    """
    Updates the user's Firestore profile with a phone number.
    Expected format: E.164 (e.g., +15551234567)
    """
    user_id = user_data.get("uid")
    if not db: 
        raise HTTPException(status_code=500, detail="Firestore client not available")
    
    try:
        user_doc_ref = db.collection("users").document(user_id)
        # set with merge=True ensures we don't overwrite existing fields (like fcm_token)
        # and creates the document if it doesn't exist yet (new users).
        user_doc_ref.set({
            "phone_number": profile.phone_number,
            "updated_at": datetime.datetime.utcnow()
        }, merge=True)
        
        return {"status": "success", "message": f"Profile updated for user {user_id}"}
    except Exception as e:
        print(f"Error updating profile: {e}")
        raise HTTPException(status_code=500, detail="Could not update user profile.")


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
    
    user_id = alert.user_id; location = alert.location
    if not db: raise HTTPException(status_code=500, detail="Firestore client not available")

    token = None
    phone_number = None 
    try:
        user_doc = db.collection("users").document(user_id).get()
        if not user_doc.exists: raise HTTPException(status_code=404, detail="User profile not found")
        
        user_data = user_doc.to_dict()
        # get phone number and fcm token from firestore
        token = user_data.get("fcm_token")
        phone_number = user_data.get("phone_number")

    except Exception as e:
        raise HTTPException(status_code=500, detail="Could not retrieve user profile.")
    
    # send FCM notification
    notified = False
    if token:
        fcm_response = await send_FCM_alert(token=token, user_id=user_id, location=location)
        notified = fcm_response is not None
    
    # trigger AI agent phonecall
    call_initiated = False
    if phone_number:
        try:
            print(f"Attempiting to use Vapi AI voice agent to call {phone_number}...")
            call_result = trigger_vapi_call(phone_number) # call function from call_agent.py
            if call_result:
                call_initiated = True
        except Exception as e:
            print(f"Error triggering Vapi call: {e}")
    else:
        print(f"No phone number found for user {user_id} in Firestore")

    await log_2_DB(
        measurement="fall_event",
        tags={"user_id": user_id, "source": "ml"},
        fields={"location": location, "notified": notified, "call_initiated": call_initiated},
        timestamp=alert.timestamp
    )

    message = f"Emergency processed. FCM: {'Sent' if notified else 'Skipped'}, Call: {'Initiated' if call_initiated else 'Skipped'}"
    status_type = "success" if (notified or call_initiated) else "warning"

    return {"status": status_type, "message": message}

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

@backend_app.get("/api/v1/query/activity-stats", response_model=List[ActivityStat])
async def get_activity_stats(hours: int = 24, user_data: Dict[str, Any] = Depends(get_current_user)):
    """
    Calculates the longest continuous duration spent in each posture 
    based on REAL data from InfluxDB.
    """
    user_id = user_data.get("uid")
    
    # 1. Fetch raw posture data for the time range
    flux_query = f'''
    from(bucket: "{influx_bucket}")
      |> range(start: -{hours}h)
      |> filter(fn: (r) => r["_measurement"] == "posture")
      |> filter(fn: (r) => r["user_id"] == "{user_id}")
      |> sort(columns: ["_time"])
    '''
    
    try:
        result = query_api.query(org=influx_org, query=flux_query)
        points = []
        for table in result:
            for r in table.records:
                points.append({"time": r.get_time(), "value": r.get_value()})
        
        # If no data, return zeros
        if not points:
             return [
                {"description": "Longest time spent laying", "value": "0h 0m"},
                {"description": "Longest time spent sitting", "value": "0h 0m"},
                {"description": "Longest time spent standing", "value": "0h 0m"}
            ]

        # 2. Python Logic: Calculate max streaks
        # 0=Laying, 1=Sitting, 2=Standing
        max_durations = {0: datetime.timedelta(0), 1: datetime.timedelta(0), 2: datetime.timedelta(0)}
        
        current_posture = points[0]['value']
        start_time = points[0]['time']
        
        for i in range(1, len(points)):
            p = points[i]
            # If posture changed, we end the current "streak"
            if p['value'] != current_posture:
                duration = p['time'] - start_time
                
                # Check if this was the longest streak so far for this posture
                if duration > max_durations.get(current_posture, datetime.timedelta(0)):
                    max_durations[current_posture] = duration
                
                # Start tracking the new streak
                current_posture = p['value']
                start_time = p['time']
                
        # Handle the final streak (from the last change until the last data point)
        last_duration = points[-1]['time'] - start_time
        if last_duration > max_durations.get(current_posture, datetime.timedelta(0)):
             max_durations[current_posture] = last_duration

        # 3. Helper to format "1h 30m"
        def format_duration(td):
            total_seconds = int(td.total_seconds())
            hours = total_seconds // 3600
            minutes = (total_seconds % 3600) // 60
            return f"{hours}h {minutes}m"

        return [
            {"description": "Longest time spent laying", "value": format_duration(max_durations[0])},
            {"description": "Longest time spent sitting", "value": format_duration(max_durations[1])},
            {"description": "Longest time spent standing", "value": format_duration(max_durations[2])}
        ]

    except Exception as e:
        print(f"Error calculating activity stats: {e}")
        # Return empty stats on error so dashboard doesn't crash
        return [
            {"description": "Longest time spent laying", "value": "Error"},
            {"description": "Longest time spent sitting", "value": "Error"}
        ]