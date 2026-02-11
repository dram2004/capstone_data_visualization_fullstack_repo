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
except ImportError: 
    print("Warning: call_agent.py not found. AI calls will fail.")
    def trigger_vapi_call(phone): return None

# --- Load Config ---
load_dotenv()
backend_app = FastAPI(title="GuardianSense Backend API", version="1.0.0")

# --- CORS ---
backend_app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Service Initialization ---
influx_url = os.getenv("INFLUXDB_URL")
influx_token = os.getenv("INFLUXDB_TOKEN")
influx_org = "dev team"
influx_bucket = "S26_patient_data_v1"

try:
    client = InfluxDBClient(url=influx_url, token=influx_token, org=influx_org)
    write_api = client.write_api(write_options=SYNCHRONOUS)
    query_api = client.query_api()
    print("Successfully connected to InfluxDB.")
except Exception as e:
    print(f"Error connecting to InfluxDB: {e}")
    client = None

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
        self.active_viewers: List[WebSocket] = []
        self.active_source: WebSocket | None = None
    
    async def connect_viewer(self, websocket: WebSocket):
        await websocket.accept()
        self.active_viewers.append(websocket)
        print(f"Viewer connected. Total: {len(self.active_viewers)}")

    def disconnect_viewer(self, websocket: WebSocket):
        if websocket in self.active_viewers:
            self.active_viewers.remove(websocket)

    async def connect_source(self, websocket: WebSocket):
        self.active_source = websocket
        print("--- RaspberryPi Connected ---")
    
    def disconnect_source(self):
        self.active_source = None
        print("--- RaspberryPi Disconnected ---")

    async def broadcast_to_viewers(self, message: str):
        for connection in self.active_viewers:
            try:
                await connection.send_text(message)
            except Exception as e:
                print(f"Broadcast error: {e}")

manager = ConnectionManager() 

# --- Helper Functions ---
async def log_2_DB(measurement: str, tags: dict, fields: dict, timestamp: Optional[str] = None):
    if not client: return
    point = Point(measurement)
    if timestamp:
        point = point.time(timestamp)
    else:
        point = point.time(datetime.datetime.utcnow(), WritePrecision.NS)
    
    for key, value in tags.items(): point = point.tag(key, value)
    for key, value in fields.items(): point = point.field(key, value)
    try:
        write_api.write(bucket=influx_bucket, org=influx_org, record=point)
        print(f"Logged '{measurement}' for {tags.get('user_id')}")
    except Exception as e:
        print(f"Error logging to InfluxDB: {e}")

async def send_FCM_alert(token: str, user_id: str, location: str):
    try:
        send_time_ms = str(int(time.time() * 1000))
        message = messaging.Message(
            data={
                "title": "🚨 EMERGENCY: Fall Detected! 🚨",
                "body": f"Potential fall detected for user {user_id} near {location}.",
                "sent_timestamp": send_time_ms
            },
            android=messaging.AndroidConfig(priority="high"),
            apns=messaging.APNSConfig(
                payload=messaging.APNSPayload(aps=messaging.Aps(content_available=True)),
                headers={"apns-priority": "10"}
            ),
            token=token,
        )
        response = messaging.send(message)
        print(f"FCM Sent: {response}")
        return response
    except Exception as e:
        print(f"FCM Error: {e}")
        return None

def get_flux_duration(hours: float) -> str:
    minutes = int(hours * 60)
    if minutes < 1: minutes = 1
    return f"{minutes}m"

# --- API Endpoints ---
@backend_app.get("/")
def read_root(): return {"status": "GuardianSense API is running"}

@backend_app.websocket("/ws/viewer")
async def websocket_viewer(websocket: WebSocket):
    await manager.connect_viewer(websocket)
    try:
        while True: await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect_viewer(websocket)

@backend_app.websocket("/ws/source")
async def websocket_source(websocket: WebSocket):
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

@backend_app.post("/api/v1/register-device")
async def register_device(registration: DeviceRegistration, user_data: Dict[str, Any] = Depends(get_current_user)):
    user_id = user_data.get("uid")
    token = registration.device_token
    if not db: raise HTTPException(status_code=500, detail="Firestore unavailable")
    try:
        db.collection("users").document(user_id).update({"fcm_token": token, "fcm_token_updated_at": datetime.datetime.utcnow()})
        return {"status": "success", "message": "Device registered"}
    except Exception as e:
        raise HTTPException(status_code=500, detail="Registration failed")

@backend_app.post("/api/v1/update-profile") 
async def update_profile(profile: UserProfileUpdate, user_data: Dict[str, Any] = Depends(get_current_user)):
    user_id = user_data.get("uid")
    if not db: raise HTTPException(status_code=500, detail="Firestore unavailable")
    try:
        db.collection("users").document(user_id).set({
            "phone_number": profile.phone_number,
            "updated_at": datetime.datetime.utcnow()
        }, merge=True)
        return {"status": "success", "message": "Profile updated"}
    except Exception as e:
        print(f"Profile Update Error: {e}")
        raise HTTPException(status_code=500, detail="Update failed")

@backend_app.post("/api/v1/ml/data")
async def write_ml_data(data: MLDataPoint, is_authenticated: bool = Depends(get_api_key)):
    await log_2_DB(
        measurement=data.measurement,
        tags={"sensor_id": data.sensor_id, "user_id": data.user_id},
        fields={"value": data.value},
        timestamp=data.timestamp
    )
    return {"status": "success"}

@backend_app.post("/api/v1/ml/emergency")
async def trigger_ml_alert(alert: MLEmergencyAlert, is_authenticated: bool = Depends(get_api_key)):
    user_id = alert.user_id; location = alert.location
    if not db: raise HTTPException(status_code=500, detail="Firestore unavailable")
    token = None; phone_number = None 
    try:
        user_doc = db.collection("users").document(user_id).get()
        if not user_doc.exists: raise HTTPException(status_code=404, detail="User not found")
        data = user_doc.to_dict()
        token = data.get("fcm_token")
        phone_number = data.get("phone_number")
    except Exception as e:
        raise HTTPException(status_code=500, detail="Profile Error")
    
    notified = False
    if token:
        resp = await send_FCM_alert(token, user_id, location)
        notified = resp is not None
    
    call_initiated = False
    if phone_number:
        try:
            print(f"Calling {phone_number} via Vapi...")
            if trigger_vapi_call(phone_number): call_initiated = True
        except Exception as e:
            print(f"Vapi Error: {e}")
    else:
        print(f"No phone for {user_id}")

    await log_2_DB(
        measurement="fall_event",
        tags={"user_id": user_id, "source": "ml"},
        fields={"location": location, "notified": notified, "call_initiated": call_initiated},
        timestamp=alert.timestamp
    )
    return {"status": "success", "message": f"Processed. FCM: {notified}, Call: {call_initiated}"}

# --- QUERY ENDPOINTS ---

@backend_app.get("/api/v1/query/posture-transitions", response_model=List[TimeDataPoint])
async def get_posture_transitions(hours: float = 24.0, user_data: Dict[str, Any] = Depends(get_current_user)):
    user_id = user_data.get("uid")
    
    # Dynamic windowing
    if hours <= 0.2:   window_period = "10s"
    elif hours <= 1.0: window_period = "1m"
    else:              window_period = "5m"

    range_str = get_flux_duration(hours)
    
    # SAFE MAP: Handles "0", "1", "2" AND "laying", "sitting", "standing"
    flux_query = f'''
    from(bucket: "{influx_bucket}")
      |> range(start: -{range_str})
      |> filter(fn: (r) => r["_measurement"] == "posture")
      |> filter(fn: (r) => r["user_id"] == "{user_id}")
      |> map(fn: (r) => ({{
          _time: r._time,
          _value: if r._value == "0" or r._value == "laying" or r._value == "Laying" then 0
                  else if r._value == "1" or r._value == "sitting" or r._value == "Sitting" then 1
                  else if r._value == "2" or r._value == "standing" or r._value == "Standing" then 2
                  else -1
      }}))
      |> filter(fn: (r) => r._value >= 0)
      |> aggregateWindow(every: {window_period}, fn: last, createEmpty: false)
      |> sort(columns: ["_time"])
    '''
    try:
        result = query_api.query(org=influx_org, query=flux_query)
        data = [{"time": r.get_time(), "value": r.get_value()} for table in result for r in table.records]
        return data
    except Exception as e:
        print(f"Error querying transitions: {e}")
        raise HTTPException(status_code=500, detail="Error fetching data")

@backend_app.get("/api/v1/query/latest-posture", response_model=Optional[TimeDataPoint])
async def get_latest_posture(user_data: Dict[str, Any] = Depends(get_current_user)):
    user_id = user_data.get("uid")
    # No map needed for latest, we process in python
    flux_query = f'''
    from(bucket: "{influx_bucket}")
      |> range(start: -24h)
      |> filter(fn: (r) => r["_measurement"] == "posture")
      |> filter(fn: (r) => r["user_id"] == "{user_id}")
      |> last()
    '''
    try:
        result = query_api.query(org=influx_org, query=flux_query)
        if result and len(result) > 0 and len(result[0].records) > 0:
            r = result[0].records[0]
            val_str = str(r.get_value()).lower()
            # Python-side safety mapping
            if val_str in ["0", "laying"]: val = 0
            elif val_str in ["1", "sitting"]: val = 1
            elif val_str in ["2", "standing"]: val = 2
            else: val = 0
            
            return {"time": r.get_time(), "value": val}
        return None 
    except Exception as e:
        print(f"Latest Posture Error: {e}")
        raise HTTPException(status_code=500, detail="Error fetching latest posture")

@backend_app.get("/api/v1/query/posture-percentage", response_model=List[PosturePercentage])
async def get_posture_percentage(hours: float = 24.0, user_data: Dict[str, Any] = Depends(get_current_user)):
    user_id = user_data.get("uid")
    range_str = get_flux_duration(hours)
    
    # SAFE MAP: Handles mixed types before grouping
    flux_query = f'''
    from(bucket: "{influx_bucket}")
      |> range(start: -{range_str})
      |> filter(fn: (r) => r["_measurement"] == "posture")
      |> filter(fn: (r) => r["user_id"] == "{user_id}")
      |> map(fn: (r) => ({{
          _time: r._time,
          _value: if r._value == "0" or r._value == "laying" or r._value == "Laying" then 0
                  else if r._value == "1" or r._value == "sitting" or r._value == "Sitting" then 1
                  else if r._value == "2" or r._value == "standing" or r._value == "Standing" then 2
                  else -1
      }}))
      |> filter(fn: (r) => r._value >= 0)
      |> group(columns: ["_value"])
      |> count()
      |> group()
    '''
    try:
        result = query_api.query(org=influx_org, query=flux_query)
        
        counts = {0: 0, 1: 0, 2: 0}
        total = 0
        
        for table in result:
            for r in table.records:
                val = r.values.get("_value")
                count = r.values.get("_value_1") or r.get_value() 
                if val in counts:
                    counts[val] = count
                    total += count
        
        data = []
        if total > 0:
            data.append({"posture": "Laying", "percentage": (counts[0] / total) * 100})
            data.append({"posture": "Sitting", "percentage": (counts[1] / total) * 100})
            data.append({"posture": "Standing", "percentage": (counts[2] / total) * 100})
        else:
            data = [
                {"posture": "Laying", "percentage": 0},
                {"posture": "Sitting", "percentage": 0},
                {"posture": "Standing", "percentage": 0}
            ]
            
        return data
    except Exception as e:
        print(f"Error in percentage query: {e}")
        return [
            {"posture": "Laying", "percentage": 0},
            {"posture": "Sitting", "percentage": 0},
            {"posture": "Standing", "percentage": 0}
        ]

@backend_app.get("/api/v1/query/fall-log", response_model=List[FallEvent])
async def get_fall_log(hours: float = 24.0, user_data: Dict[str, Any] = Depends(get_current_user)):
    user_id = user_data.get("uid")
    range_str = get_flux_duration(hours)

    flux_query = f'''
    from(bucket: "{influx_bucket}")
      |> range(start: -{range_str})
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
                data.append({
                    "time": r.get_time(),
                    "location": r.values.get("location"),
                    "notified": bool(r.values.get("notified"))
                })
        return data
    except Exception as e:
        print(f"Fall Log Error: {e}")
        raise HTTPException(status_code=500, detail="Error fetching logs")

@backend_app.get("/api/v1/query/activity-stats", response_model=List[ActivityStat])
async def get_activity_stats(hours: float = 24.0, user_data: Dict[str, Any] = Depends(get_current_user)):
    user_id = user_data.get("uid")
    range_str = get_flux_duration(hours)

    # Use same safe mapping as others
    flux_query = f'''
    from(bucket: "{influx_bucket}")
      |> range(start: -{range_str})
      |> filter(fn: (r) => r["_measurement"] == "posture")
      |> filter(fn: (r) => r["user_id"] == "{user_id}")
      |> map(fn: (r) => ({{
          _time: r._time,
          _value: if r._value == "0" or r._value == "laying" or r._value == "Laying" then 0
                  else if r._value == "1" or r._value == "sitting" or r._value == "Sitting" then 1
                  else if r._value == "2" or r._value == "standing" or r._value == "Standing" then 2
                  else -1
      }}))
      |> filter(fn: (r) => r._value >= 0)
      |> sort(columns: ["_time"])
    '''
    try:
        result = query_api.query(org=influx_org, query=flux_query)
        points = [{"time": r.get_time(), "value": r.get_value()} for table in result for r in table.records]
        
        def mk_stats(l=0, si=0, st=0):
             return [
                {"description": "Longest time spent laying", "value": l},
                {"description": "Longest time spent sitting", "value": si},
                {"description": "Longest time spent standing", "value": st}
            ]
        
        if not points: return mk_stats("0m", "0m", "0m")

        max_durations = {0: 0, 1: 0, 2: 0} # store seconds
        
        current_posture = points[0]['value']
        start_time = points[0]['time']
        
        for i in range(1, len(points)):
            p = points[i]
            val = p['value']
            if val != current_posture:
                duration = (p['time'] - start_time).total_seconds()
                if duration > max_durations.get(current_posture, 0):
                    max_durations[current_posture] = duration
                current_posture = val
                start_time = p['time']
                
        last_duration = (points[-1]['time'] - start_time).total_seconds()
        if last_duration > max_durations.get(current_posture, 0):
             max_durations[current_posture] = last_duration

        def fmt(secs):
            h = int(secs // 3600)
            m = int((secs % 3600) // 60)
            if h > 0: return f"{h}h {m}m"
            return f"{m}m"

        return mk_stats(fmt(max_durations[0]), fmt(max_durations[1]), fmt(max_durations[2]))

    except Exception as e:
        print(f"Stats Error: {e}")
        return [{"description": "Error", "value": "Check Logs"}]