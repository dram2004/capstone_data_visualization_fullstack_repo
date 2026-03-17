# main.py
import os
import datetime
import time
import json 
import math 
import requests 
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
from firebase_admin import credentials, messaging, auth, firestore, storage
from typing import List, Dict, Any, Optional
import random

# import firebase credentials helper
from firebase_setup import get_firebase_credentials

# imports for report generation
from fpdf import FPDF
from fastapi.responses import StreamingResponse
from io import BytesIO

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
# UPDATED BUCKET NAME
influx_bucket = "S26_patient_data_v1"

try:
    client = InfluxDBClient(url=influx_url, token=influx_token, org=influx_org)
    write_api = client.write_api(write_options=SYNCHRONOUS)
    query_api = client.query_api()
    print(f"Successfully connected to InfluxDB. Target Bucket: {influx_bucket}")
except Exception as e:
    print(f"Error connecting to InfluxDB: {e}")
    client = None

try:
    user_cred = get_firebase_credentials()
    if not firebase_admin._apps:
        firebase_admin.initialize_app(user_cred, {
            'storageBucket': os.getenv("FIREBASE_STORAGE_BUCKET") # getting storage bucket for PDF upload
        })
    # initialize firestore DB and storage bucket
    db = firestore.client()
    bucket = storage.bucket() 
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

# --- Class for PDF Generation ---
class GuardianSenseReport(FPDF):
    def header(self):
        self.set_font('Arial', 'B', 16)
        self.cell(0, 10, 'GuardianSense AI: Clinical Mobility Report', 0, 1, 'C')
        self.set_font('Arial', 'I', 10)
        self.cell(0, 10, f'Generated: {datetime.datetime.now().strftime("%Y-%m-%d %H:%M")}', 0, 1, 'C')
        self.line(10, 30, 200, 30) # Horizontal line under header
        self.ln(10)

    def footer(self):
        self.set_y(-15)
        self.set_font('Arial', 'I', 8)
        self.cell(0, 10, f'Page {self.page_no()}', 0, 0, 'C')

    def draw_activity_rings(self, stats):
        import math 
        
        # Move to Top Section
        self.set_y(40) 
        self.set_font('Arial', 'B', 14)
        self.cell(0, 10, 'Daily Activity Goals', 0, 1, 'C')
        
        # Center of the rings
        cx, cy = 105, 95
        
        # GOAL CONFIGURATION (Hours)
        GOAL_STAND = 4.0
        GOAL_SIT = 12.0
        GOAL_LAY = 8.0

        # Configuration: (Label, Actual, Goal, Color_R, Color_G, Color_B, Radius)
        rings = [
            ("Standing", stats['active_hours'], GOAL_STAND, 255, 206, 86, 35),   # Yellow
            ("Sitting", stats['sitting_hours'], GOAL_SIT, 54, 162, 235, 28),     # Blue
            ("Laying", stats['laying_hours'], GOAL_LAY, 75, 192, 192, 21)        # Teal
        ]
        
        for label, hours, goal, r, g, b, radius in rings:
            # A. Draw Background Track (Light Gray)
            self.set_draw_color(240, 240, 240)
            self.set_line_width(5)
            self.ellipse(cx - radius, cy - radius, radius * 2, radius * 2, style='D')
            
            # B. Draw Progress Arc (Goal Based)
            # Full ring = Goal Met. Cap at 100% (360 degrees) for visual cleanliness
            progress_fraction = min(hours / goal, 1.0)
            
            if progress_fraction > 0:
                self.set_draw_color(r, g, b)
                self.set_line_width(5)
                
                start_angle = -90
                end_angle = -90 + (progress_fraction * 360)
                step = 5 
                
                current_angle = start_angle
                x1 = cx + radius * math.cos(math.radians(current_angle))
                y1 = cy + radius * math.sin(math.radians(current_angle))
                
                while current_angle < end_angle:
                    next_angle = current_angle + step
                    if next_angle > end_angle: next_angle = end_angle
                    
                    x2 = cx + radius * math.cos(math.radians(next_angle))
                    y2 = cy + radius * math.sin(math.radians(next_angle))
                    
                    self.line(x1, y1, x2, y2)
                    x1, y1 = x2, y2
                    current_angle = next_angle
                    if current_angle >= end_angle: break

        # Legend (Positioned to the right of rings)
        self.set_xy(150, 75)
        self.set_font('Arial', '', 9)
        self.set_text_color(0, 0, 0) # Reset text color
        
        for label, hours, goal, r, g, b, _ in rings:
            self.set_fill_color(r, g, b)
            self.rect(150, self.get_y() + 2, 4, 4, 'F')
            self.set_xy(156, self.get_y())
            # Show Actual / Goal
            self.cell(0, 8, f"{label}: {hours:.1f} / {goal} hrs", 0, 1)
            self.set_xy(150, self.get_y() + 2) # Spacer

        # Push Cursor Down for next section
        self.set_y(145) 

    def add_stats_table(self, stats):
        self.set_y(150) # Force vertical position
        self.set_font('Arial', 'B', 14)
        self.set_text_color(0, 0, 0)
        self.cell(0, 10, 'Clinical Metrics (Last 24h)', 0, 1, 'L')
        self.ln(2)
        
        # Table Header settings
        self.set_fill_color(50, 50, 50) # Dark Gray Header
        self.set_text_color(255, 255, 255) # White Text
        self.set_font('Arial', 'B', 10)
        self.set_line_width(0.2)
        
        # Draw Header
        col_width = 95
        height = 10
        self.cell(col_width, height, 'Metric', 1, 0, 'C', True)
        self.cell(col_width, height, 'Observed Value', 1, 1, 'C', True)
        
        # Table Body settings
        self.set_font('Arial', '', 10)
        self.set_text_color(0, 0, 0) # Back to Black
        
        metrics = [
            ("Sit-to-Stand Transitions", f"{stats['sts_transitions']} transitions"),
            ("Active Duration (Standing)", f"{stats['active_hours']:.1f} hours"),
            ("Sedentary Duration (Sitting)", f"{stats['sitting_hours']:.1f} hours"),
            ("Restless Sleep Events", f"{stats['restless_events']} events"),
            ("Detected Falls", f"{stats['fall_count']} events")
        ]
        
        # Zebra striping for readability
        fill = False
        self.set_fill_color(240, 240, 240) # Light Gray
        
        for name, value in metrics:
            self.cell(col_width, height, f"  {name}", 1, 0, 'L', fill)
            self.cell(col_width, height, value, 1, 1, 'C', fill)
            fill = not fill # Toggle fill

        self.ln(10)

    def add_score_card(self, score):
        # Move to Bottom
        self.set_y(230)
        self.set_font('Arial', 'B', 14)
        self.cell(0, 10, 'Fall Risk Assessment', 0, 1, 'C')
        
        self.set_xy(10, 240)
        self.set_fill_color(250, 250, 250)
        self.rect(10, 240, 190, 30, 'F')
        
        self.set_xy(10, 245)
        self.set_font('Arial', 'B', 12)
        self.set_text_color(100, 100, 100)
        self.cell(190, 10, 'OVERALL RISK SCORE (0-100)', 0, 1, 'C')
        
        # --- FIXED LOGIC: Low Score = Safe, High Score = Danger ---
        if score < 30:
            self.set_text_color(0, 150, 0) # Green
            verdict = "LOW RISK"
        elif score < 70:
            self.set_text_color(255, 140, 0) # Orange
            verdict = "MODERATE RISK"
        else:
            self.set_text_color(220, 0, 0) # Red
            verdict = "HIGH RISK"
            
        self.set_font('Arial', 'B', 24)
        self.cell(190, 15, f"{score} - {verdict}", 0, 1, 'C')
        self.set_text_color(0,0,0) 

    def add_ai_summary_page(self, summary):
        # Create a new page dedicated to the AI summary
        self.add_page()
        self.set_font('Arial', 'B', 14)
        self.cell(0, 10, 'AI Clinical Analysis & Historical Trends', 0, 1, 'L')
        self.ln(5)
        
        self.set_font('Arial', '', 11)
        # Use multi_cell to wrap text nicely and handle newlines
        self.multi_cell(0, 7, summary)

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

async def send_FCM_alert(token: str, user_id: str, location: str, send_time_ms: str):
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

def calculate_fall_risk(fall_count, restless_events, active_hours, sts_transitions):
    """
    Enhanced Fall Risk Score including Sit-to-Stand (STS) transitions.

    Score starts at 0 and gets points added for each metric detected
    """
    score = 0
    
    # 1. Fall Penalties (Immediate Danger)
    score += (fall_count * 25) # Increased weight for falls
    
    # 2. Sleep/Restlessness Penalties
    if restless_events > 3:
        score += 5
        
    # 3. Mobility/Sedentary Penalties
    if active_hours < 1.0:
        score += 10
        
    # 4. New: Sit-to-Stand Penalty (Functional Strength)
    # If a person stands up fewer than 5 times a day, they are likely immobile.
    if sts_transitions < 5:
        score += 15
    elif sts_transitions < 10:
        score += 5
        
    return min(100, max(0, score))

def process_clinical_data(user_id: str, days: int = 1):
    """
    Fetches raw posture data and calculates clinical metrics + durations.
    Includes normalization to ensure total hours do not exceed 24.
    """
    range_str = f"{days}d"
    
    # Query 1: Posture Data
    posture_query = f'''
    from(bucket: "{influx_bucket}")
      |> range(start: -{range_str})
      |> filter(fn: (r) => r["_measurement"] == "posture")
      |> filter(fn: (r) => r["user_id"] == "{user_id}")
      |> sort(columns: ["_time"], desc: false) 
    '''
    
    # Query 2: Fall Events (Count unique locations)
    fall_query = f'''
    from(bucket: "{influx_bucket}")
      |> range(start: -{range_str})
      |> filter(fn: (r) => r["_measurement"] == "fall_event")
      |> filter(fn: (r) => r["user_id"] == "{user_id}")
      |> filter(fn: (r) => r["_field"] == "location") 
      |> count()
    '''

    stats = {
        "fall_count": 0, "restless_events": 0, "sts_transitions": 0,
        "active_hours": 0.0, "sitting_hours": 0.0, "laying_hours": 0.0
    }

    try:
        # Process Falls
        fall_result = query_api.query(org=influx_org, query=fall_query)
        if fall_result:
            for table in fall_result:
                for r in table.records:
                    stats["fall_count"] += r.get_value()

        # Process Posture
        posture_result = query_api.query(org=influx_org, query=posture_query)
        points = [{"time": r.get_time(), "value": int(r.get_value())} for table in posture_result for r in table.records]

        if points:
            for i in range(1, len(points)):
                prev = points[i-1]
                curr = points[i]
                
                # 1. Sit-to-Stand
                if prev['value'] == 1 and curr['value'] == 2:
                    stats["sts_transitions"] += 1
                
                # 2. Restlessness
                hour = curr['time'].hour 
                if (hour >= 22 or hour < 7) and prev['value'] == 0 and curr['value'] > 0:
                    stats["restless_events"] += 1

                # 3. Duration Accumulation
                duration = abs((curr['time'] - prev['time']).total_seconds())
                
                # Sanity: Ignore gaps > 4 hours
                if duration < 14400: 
                    state = prev['value']
                    if state == 2: stats["active_hours"] += duration
                    elif state == 1: stats["sitting_hours"] += duration
                    elif state == 0: stats["laying_hours"] += duration

            # Convert to hours
            stats["active_hours"] /= 3600.0
            stats["sitting_hours"] /= 3600.0
            stats["laying_hours"] /= 3600.0

            # --- DATA NORMALIZATION FIX ---
            # If total time > 24 hours (due to overlaps), scale everything down
            total_time = stats["active_hours"] + stats["sitting_hours"] + stats["laying_hours"]
            if total_time > 24.0:
                scale_factor = 24.0 / total_time
                stats["active_hours"] *= scale_factor
                stats["sitting_hours"] *= scale_factor
                stats["laying_hours"] *= scale_factor
            
            # Round for display
            stats["active_hours"] = round(stats["active_hours"], 1)
            stats["sitting_hours"] = round(stats["sitting_hours"], 1)
            stats["laying_hours"] = round(stats["laying_hours"], 1)

    except Exception as e:
        print(f"Data Processing Error: {e}")
    
    return stats
    
def generate_ai_summary(stats, risk_score, historical_data=None):
    """
    Sends clinical stats to Cloudflare Workers AI (Llama-3) for summary 
    """
    # get CF credentials
    account_id = os.getenv("CLOUDFLARE_ACCOUNT_ID")
    api_token = os.getenv("CLOUDFLARE_API_TOKEN")

    # verify that credentials were found, or return
    if not account_id or not api_token:
        return "AI summary unavailable (Cloudflare Config is Missing)"
    
    # use llama-3-8b-instruct to get a fast and cooncise medical summary
    # url for calling model in CF
    url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/@cf/meta/llama-3-8b-instruct"
    # header containing my api token
    headers = {"Authorization": f"Bearer {api_token}"}
    
    # Format Past Week Historical Data for the AI
    history_text = ""
    if historical_data and len(historical_data) > 0:
        history_text = "Past Week History:\n"
        for idx, h in enumerate(historical_data):
            # Using idx to show relative days ago, since Llama is better with relative time
            history_text += f"- {idx+1} days ago -> Score: {h['risk_score']}/100, Active: {h['active_hours']}hrs, Falls: {h['falls']}, Sit-to-Stands: {h['sts']}\n"
    else:
        history_text = "No prior historical data available for the past week."
    
    # prompt passing risk score, number of falls detected, sit-to-stand transitions, active standing time , restless sleep events, and week of hsitorical data
    prompt = f"""
    Act as a clinical geriatric assistant. Analyze these daily metrics for a fall-risk patient:
    
    TODAY'S METRICS:
    - Fall Risk Score: {risk_score}/100 (0 is Healthy/Safe, 100 is Critical/High Risk)
    - Detected Falls: {stats['fall_count']}
    - Sit-to-Stand Transitions: {stats['sts_transitions']} (Target: >10)
    - Active (Standing) Time: {stats['active_hours']} hrs (Target: 4.0 hrs)
    - Sleep Restlessness: {stats['restless_events']} events
    
    HISTORICAL CONTEXT:
    {history_text}
    
    Write a detailed clinical summary structured EXACTLY in two paragraphs:
    Paragraph 1 (Current Status): Analyze today's metrics, focusing on fall risk, mobility, and safety. Provide a specific recommendation.
    Paragraph 2 (Historical Trends): Compare today to the historical context provided. Identify any anomalies, positive/negative trends, or significant changes in activity levels over the past week.
    
    Do not use markdown formatting (no asterisks). Keep the tone professional and clinical.
    """
    # define AI payload containing the models role, and the users prompt
    payload = {
        "messages": [
            {"role": "system", "content": "You are a helpful medical assistant."},
            {"role": "user", "content": prompt}
        ],
        "max_tokens": 1000 # make sure it doesnt cut off AI response 
    }

    # call the model inside a try - except block
    try:
        response = requests.post(url, headers=headers, json=payload)
        # get the result json
        result = response.json()
        # ensure that AI successfully send a response
        if result.get('success'):
            return result['result']['response'].strip()
        else:
            print(f"Cloudflare AI Error: {result}")
            return "Clinical summary generation failed"
    except Exception as e:
        print(f"AI Request Failed: {e}")
        return "AI services unavailable"

def save_report_to_history(user_id, pdf_bytes, stats, risk_score, summary):
    """
    Upload PDF to firebase storage and save metadata to users record in firestore
    """
    if not bucket or not db:
        # ensure we have the storage bucket and firestore db access
        print("DB/Storage not initialized properly")
        return None
    
    timestamp = int(time.time())
    # define file name with user id, timestamp, append clinical report
    filename = f"reports/{user_id}/{timestamp}_clinical_report.pdf"

    # upload the PDF to firebase storage
    blob = bucket.blob(filename)
    blob.upload_from_string(pdf_bytes, content_type="application/pdf")
    blob.make_public()
    pdf_url = blob.public_url 

    # upload metadata to firestore
    report_data = {
        "created_at": datetime.datetime.utcnow(),
        "risk_score": risk_score,
        "summary": summary,
        "pdf_url": pdf_url,
        "stats": stats,
        "type": "daily clinical report"
    }

    # add to report subcollection
    db.collection("users").document(user_id).collection("reports").add(report_data)

    return report_data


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
        # get time in ms
        send_time_ms = int(time.time()*1000)
        resp = await send_FCM_alert(token, user_id, location, send_time_ms)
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

# posture transition chart endpoint
@backend_app.get("/api/v1/query/posture-transitions", response_model=List[TimeDataPoint])
async def get_posture_transitions(hours: float = 24.0, user_data: Dict[str, Any] = Depends(get_current_user)):
    user_id = user_data.get("uid")
    
    if hours <= 0.2:   window_period = "10s"
    elif hours <= 1.0: window_period = "1m"
    else:              window_period = "5m"

    range_str = get_flux_duration(hours)
    
    # We treat data as numbers based on your CSV. No casting.
    flux_query = f'''
    from(bucket: "{influx_bucket}")
      |> range(start: -{range_str})
      |> filter(fn: (r) => r["_measurement"] == "posture")
      |> filter(fn: (r) => r["user_id"] == "{user_id}")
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

# endpoint to get the last posture added to DB
@backend_app.get("/api/v1/query/latest-posture", response_model=Optional[TimeDataPoint])
async def get_latest_posture(user_data: Dict[str, Any] = Depends(get_current_user)):
    user_id = user_data.get("uid")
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
            val = r.get_value() # CSV confirms this is integer 0, 1, 2
            return {"time": r.get_time(), "value": val}
        return None 
    except Exception as e:
        print(f"Latest Posture Error: {e}")
        raise HTTPException(status_code=500, detail="Error fetching latest posture")

# posture percentages endpoint
@backend_app.get("/api/v1/query/posture-percentage", response_model=List[PosturePercentage])
async def get_posture_percentage(hours: float = 24.0, user_data: Dict[str, Any] = Depends(get_current_user)):
    user_id = user_data.get("uid")
    range_str = get_flux_duration(hours)
    
    # FIXED: Use duplicate() to safely group by value without losing data for aggregation
    flux_query = f'''
    from(bucket: "{influx_bucket}")
      |> range(start: -{range_str})
      |> filter(fn: (r) => r["_measurement"] == "posture")
      |> filter(fn: (r) => r["user_id"] == "{user_id}")
      |> filter(fn: (r) => r._value >= 0)
      |> duplicate(column: "_value", as: "posture_class")
      |> group(columns: ["posture_class"])
      |> count()
      |> group()
    '''
    try:
        result = query_api.query(org=influx_org, query=flux_query)
        
        counts = {0: 0, 1: 0, 2: 0}
        total = 0
        
        for table in result:
            for r in table.records:
                # The grouped column is now "posture_class", the count is in "_value"
                val = r.values.get("posture_class")
                count = r.get_value() 
                
                try: val = int(val)
                except: continue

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

# fall log endpoint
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

# activity statistics endpoint --> longest time in each posture
@backend_app.get("/api/v1/query/activity-stats", response_model=List[ActivityStat])
async def get_activity_stats(hours: float = 24.0, user_data: Dict[str, Any] = Depends(get_current_user)):
    user_id = user_data.get("uid")
    range_str = get_flux_duration(hours)

    flux_query = f'''
    from(bucket: "{influx_bucket}")
      |> range(start: -{range_str})
      |> filter(fn: (r) => r["_measurement"] == "posture")
      |> filter(fn: (r) => r["user_id"] == "{user_id}")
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
        
        # Ensure initial value is int
        try: current_posture = int(current_posture)
        except: current_posture = 0

        for i in range(1, len(points)):
            p = points[i]
            try: val = int(p['value'])
            except: val = 0
            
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

# health report generation endpoint
@backend_app.get("/api/v1/report/generate")
async def generate_clinical_report(user_data: Dict[str, Any] = Depends(get_current_user)):
    user_id = user_data.get("uid")
    if not db: raise HTTPException(status_code=500, detail="Firestore unavailable")
    
    # 1. Fetch Today's Data
    stats = process_clinical_data(user_id, days=1)
    
    # 2. Calculate Today's Score
    risk_score = calculate_fall_risk(
        fall_count=stats["fall_count"],
        restless_events=stats["restless_events"],
        active_hours=stats["active_hours"],
        sts_transitions=stats["sts_transitions"]
    )

    # 3. Fetch Historical Data (Last 7 Days)
    historical_data = []
    try:
        # Get past week's reports, ordered newest to oldest
        seven_days_ago = datetime.datetime.utcnow() - datetime.timedelta(days=7)
        past_reports = db.collection("users").document(user_id).collection("reports")\
            .where("created_at", ">=", seven_days_ago)\
            .order_by("created_at", direction=firestore.Query.DESCENDING)\
            .limit(7).stream()
            
        for doc in past_reports:
            data = doc.to_dict()
            old_stats = data.get("stats", {})
            historical_data.append({
                "risk_score": data.get("risk_score", 0),
                "active_hours": old_stats.get("active_hours", 0),
                "falls": old_stats.get("fall_count", 0),
                "sts": old_stats.get("sts_transitions", 0)
            })
    except Exception as e:
        print(f"Warning: Failed to fetch history for AI context: {e}")

    # 4. Generate the AI summary (passing historical data)
    ai_summary = generate_ai_summary(stats, risk_score, historical_data)

    # 5. Generate PDF
    pdf = GuardianSenseReport()
    pdf.add_page()
    
    # Page 1: Graphics and Tables
    pdf.draw_activity_rings(stats)
    pdf.add_stats_table(stats)
    pdf.add_score_card(risk_score)
    
    # Page 2: AI Analysis & Trends (Replaces the cramped bottom-of-page logic)
    pdf.add_ai_summary_page(ai_summary)

    # Get PDF Bytes
    pdf_output = pdf.output() 
    
    # 6. Save to Storage & Database 
    report_record = save_report_to_history(user_id, bytes(pdf_output), stats, risk_score, ai_summary)
    
    if not report_record:
        raise HTTPException(status_code=500, detail="Failed to save report.")
        
    return {
        "status": "success",
        "report_url": report_record['pdf_url'],
        "summary": ai_summary,
        "risk_score": risk_score,
        "generated_at": report_record['created_at']
    }

@backend_app.get("/api/v1/report/history")
async def get_report_history(limit: int=10, user_data: Dict[str, Any] = Depends(get_current_user)):
    # get user id
    user_id = user_data.get("uid")
    if not db: raise HTTPException(status_code=500, detail="DB Unavailable")

    # query reports subcollection and order in DESC
    try:
        # query subcollection
        docs = db.collection("users").document(user_id).collection("reports")\
            .order_by("created_at", direction=firestore.Query.DESCENDING)\
            .limit(limit).stream()
        
        history = []
        for doc in docs:
            data = doc.to_dict() # coonvert the doc json to dictionary
            history.append({
                "id": doc.id,
                "created_at": data.get("created_at"),
                "risk_score": data.get("risk_score"),
                "summary": data.get("summary"),
                "pdf_url": data.get("pdf_url")
                })
        
        # return history list
        return history
    # handle exception
    except Exception as e:
        print(f"History Fetch Error: {e}")
        return []
