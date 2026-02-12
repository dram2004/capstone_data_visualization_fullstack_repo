# this file continously sends posture data to database until it is interrupted
# --- sends posture every 2 seconds ---

import requests
import time
import random
from datetime import datetime, timezone
import os 
from dotenv import load_dotenv

# --- CONFIGURATION ---
load_dotenv() # Load .env file

# --- CONFIGURATION ---
# Your Cloud Run Backend URL
BACKEND_URL = "https://capstone-data-visualization-fullstack-repo-804735043069.europe-west1.run.app"
# Or use localhost if testing locally:
# BACKEND_URL = "http://localhost:8000"

# ⚠️ REPLACE THESE WITH YOUR ACTUAL VALUES
USER_ID = "7XTbHxI2BFOxwcvSNVhDSuGMbsK2" 
API_KEY = os.getenv("ML_SUBSYSTEM_API_KEY")

# Endpoints
DATA_ENDPOINT = f"{BACKEND_URL}/api/v1/ml/data"

def send_data_point(value):
    """
    Sends a single posture data point to the backend.
    """
    # Current UTC Time
    timestamp_str = datetime.now(timezone.utc).isoformat()
    
    payload = {
        "user_id": USER_ID,
        "sensor_id": "simulated_lidar_live",
        "measurement": "posture",
        "value": value,
        "timestamp": timestamp_str
    }
    
    headers = {
        "Content-Type": "application/json",
        "X-API-Key": API_KEY
    }
    
    try:
        response = requests.post(DATA_ENDPOINT, json=payload, headers=headers)
        if response.status_code == 200:
            print(f"✅ [200 OK] Sent Posture: {value} at {timestamp_str}")
        else:
            print(f"⚠️ [Error {response.status_code}] {response.text}")
    except Exception as e:
        print(f"❌ Connection Failed: {e}")

def start_live_stream():
    print(f"--- 📡 Starting GuardianSense LIVE Stream ---")
    print(f"Target: {BACKEND_URL}")
    print(f"User:   {USER_ID}")
    print("Press Ctrl+C to stop.\n")

    while True:
        # Simulate semi-realistic behavior
        # 60% Chance: Sitting (1)
        # 30% Chance: Standing (2)
        # 10% Chance: Laying (0) - Taking a nap?
        
        rand_val = random.random()
        
        if rand_val < 0.6:
            posture = 1 # Sitting
        elif rand_val < 0.9:
            posture = 2 # Standing
        else:
            posture = 0 # Laying
            
        send_data_point(posture)
        
        # Wait 2 seconds before next update (Simulates 0.5 Hz refresh rate)
        time.sleep(2)

if __name__ == "__main__":
    start_live_stream()