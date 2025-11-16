# Backend/datagen.py
import requests
import datetime
import random
import time
from tqdm import tqdm # For progress bar
import os
from dotenv import load_dotenv

# --- CONFIGURATION ---
load_dotenv() # Load  .env file

FASTAPI_URL = "http://127.0.0.1:8000" # URL for backend
ML_API_KEY = os.getenv("ML_SUBSYSTEM_API_KEY") # Get key from .env

USER_ID = "7XTbHxI2BFOxwcvSNVhDSuGMbsK2" # e.g., "z8f...T7Y2"
# ---------------------

TOTAL_POINTS = 2500 # Total posture points to generate
DURATION_HOURS = 24
FALLS_PER_HOUR = 1

# Check if config is valid
if not ML_API_KEY:
    print("Error: ML_SUBSYSTEM_API_KEY not found in .env file.")
    exit()
if USER_ID == "YOUR_FIREBASE_UID":
    print("Error: Please edit this script and set the USER_ID variable to your Firebase UID.")
    exit()

headers = {
    "X-API-Key": ML_API_KEY,
    "Content-Type": "application/json"
}
# defining the classifications for postures
posture_mapping = {"laying": 0, "sitting": 1, "standing": 2}

# --- 1. Generate Posture Data ---
def generate_posture_story():
    print(f"Generating realistic 24-hour posture data for user {USER_ID}...")
    postures = []
    now = datetime.datetime.utcnow()
    start_time = now - datetime.timedelta(hours=DURATION_HOURS)
    
    # Simple daily story: [duration_hours, posture]
    story = [
        (8, "laying"),  # Sleep
        (1, "sitting"), # Breakfast
        (1, "standing"),# Morning activity
        (4, "sitting"), # Work/Lunch
        (1, "standing"),# Afternoon activity
        (5, "sitting"), # Evening
        (4, "laying"),  # Relaxing/Pre-sleep
    ]
    
    current_time = start_time
    # --- THIS IS THE FIX ---
    # Calculate the time step between each point
    time_step = datetime.timedelta(hours=DURATION_HOURS) / TOTAL_POINTS 

    for duration_hrs, posture in story:
        end_time = current_time + datetime.timedelta(hours=duration_hrs)
        
        # Generate points sequentially in this time block
        while current_time < end_time and len(postures) < TOTAL_POINTS:
            # Assign the posture and the current, sequential time
            postures.append((current_time, posture_mapping[posture]))
            # Move time forward for the *next* point
            current_time += time_step
    # --- END OF FIX ---
        
    print(f"Generated {len(postures)} posture data points.")
    return postures

# --- 2. Generate Fall Data ---
def generate_fall_data():
    print(f"Generating {DURATION_HOURS * FALLS_PER_HOUR} random fall events...")
    falls = []
    now = datetime.datetime.utcnow()
    start_time = now - datetime.timedelta(hours=DURATION_HOURS)
    
    for hour in range(DURATION_HOURS):
        for _ in range(FALLS_PER_HOUR):
            # Pick a random time in that hour
            sec_offset = random.randint(0, 3599)
            fall_time = start_time + datetime.timedelta(hours=hour, seconds=sec_offset)
            location = random.choice(["Living Room", "Kitchen", "Bedroom", "Bathroom"])
            falls.append((fall_time, location))
        
    print(f"Generated {len(falls)} fall data points.")
    return falls

# --- 3. Send Data to Server ---
def send_data_to_server(data, endpoint, type_name):
    print(f"Sending {len(data)} {type_name} events to {endpoint}...")
    
    # Sort by timestamp to send in chronological order
    data.sort(key=lambda x: x[0])
    
    for timestamp, item in tqdm(data, desc=f"Sending {type_name}"):
        payload = {}
        # --- THIS IS THE FIX ---
        # We must send the historical timestamp to the server.
        # We also convert it to a standard string (ISO format).
        timestamp_str = timestamp.isoformat() + "Z"
        
        if type_name == "posture":
            payload = {
                "user_id": USER_ID,
                "sensor_id": "posture_sensor_01",
                "measurement": "posture",
                "value": item, # item is 0, 1, or 2
                "timestamp": timestamp_str  # <-- ADDED
            }
        elif type_name == "fall":
            payload = {
                "user_id": USER_ID,
                "location": item, # item is the location string
                "timestamp": timestamp_str # <-- ADDED
            }
        
        try:
            response = requests.post(endpoint, headers=headers, json=payload)
            if response.status_code != 200:
                tqdm.write(f"Error: {response.status_code} - {response.text}")
        except Exception as e:
            tqdm.write(f"Request failed: {e}")
        
        time.sleep(0.001) # Add a tiny 1ms sleep just to be safe

# --- Main ---
if __name__ == "__main__":
    posture_data = generate_posture_story()
    fall_data = generate_fall_data()

    send_data_to_server(posture_data, f"{FASTAPI_URL}/api/v1/ml/data", "posture")
    send_data_to_server(fall_data, f"{FASTAPI_URL}/api/v1/ml/emergency", "fall")
    
    print("Data generation complete.")