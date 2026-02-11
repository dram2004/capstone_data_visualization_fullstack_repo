import requests
import datetime
import random
import time
from tqdm import tqdm
import os
from dotenv import load_dotenv

# --- CONFIGURATION ---
load_dotenv() 

# Target your Cloud Run Backend
FASTAPI_URL = "https://capstone-data-visualization-fullstack-repo-804735043069.europe-west1.run.app"
ML_API_KEY = os.getenv("ML_SUBSYSTEM_API_KEY")
USER_ID = "7XTbHxI2BFOxwcvSNVhDSuGMbsK2" 

# Settings for High-Density Short-Term Test
DURATION_MINUTES = 60
TOTAL_POINTS = 1000 

headers = {
    "X-API-Key": ML_API_KEY,
    "Content-Type": "application/json"
}

def generate_hourly_data():
    print(f"Generating {TOTAL_POINTS} points for the last {DURATION_MINUTES} minutes...")
    data = []
    
    now = datetime.datetime.utcnow()
    start_time = now - datetime.timedelta(minutes=DURATION_MINUTES)
    
    # Calculate step size
    total_seconds = DURATION_MINUTES * 60
    time_step = total_seconds / TOTAL_POINTS
    
    current_time = start_time
    
    # Define a clean pattern for the hour to test transitions
    # Format: (minutes_duration, posture_value)
    # 0=Laying, 1=Sitting, 2=Standing
    pattern = [
        (15, 1), # 15 mins Sitting
        (10, 2), # 10 mins Standing (Activity)
        (20, 1), # 20 mins Sitting
        (15, 0)  # 15 mins Laying (Rest)
    ]
    
    for duration_mins, posture in pattern:
        segment_end = current_time + datetime.timedelta(minutes=duration_mins)
        
        while current_time < segment_end and len(data) < TOTAL_POINTS:
            # Add the point
            timestamp_str = current_time.strftime("%Y-%m-%dT%H:%M:%S.%fZ")
            
            payload = {
                "user_id": USER_ID,
                "sensor_id": "hourly_test_script",
                "measurement": "posture",
                "value": posture, # Integer 0, 1, 2
                "timestamp": timestamp_str
            }
            data.append(payload)
            
            # Increment time
            current_time += datetime.timedelta(seconds=time_step)
            
    return data

def send_data(data_points):
    print(f"Sending {len(data_points)} points to {FASTAPI_URL}...")
    
    url = f"{FASTAPI_URL}/api/v1/ml/data"
    
    # Use tqdm for progress bar
    for payload in tqdm(data_points, desc="Uploading"):
        try:
            resp = requests.post(url, json=payload, headers=headers)
            if resp.status_code != 200:
                tqdm.write(f"Error {resp.status_code}: {resp.text}")
        except Exception as e:
            tqdm.write(f"Request failed: {e}")

if __name__ == "__main__":
    if not ML_API_KEY:
        print("❌ Error: ML_SUBSYSTEM_API_KEY not found in .env")
        exit(1)
        
    points = generate_hourly_data()
    send_data(points)
    
    # Also trigger 1 fake fall in the middle of the hour for the log
    fall_payload = {
        "user_id": USER_ID,
        "location": "Hourly Test Fall",
        "timestamp": (datetime.datetime.utcnow() - datetime.timedelta(minutes=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
    }
    requests.post(f"{FASTAPI_URL}/api/v1/ml/emergency", json=fall_payload, headers=headers)
    print("✅ Hourly data + 1 Fall event sent successfully.")