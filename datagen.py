# Backend/datagen.py
import requests
import datetime
import random
import time
from tqdm import tqdm # For progress bar
import os
from dotenv import load_dotenv

# --- CONFIGURATION ---
load_dotenv() # Load .env file

FASTAPI_URL = "https://capstone-data-visualization-fullstack-repo-804735043069.europe-west1.run.app"
ML_API_KEY = os.getenv("ML_SUBSYSTEM_API_KEY")

# !!! UPDATE THIS TO YOUR REAL UID !!!
USER_ID = "7XTbHxI2BFOxwcvSNVhDSuGMbsK2" 
# ---------------------

# Generate 7 days of data
DAYS_TO_GENERATE = 7
DURATION_HOURS = 24 * DAYS_TO_GENERATE
TOTAL_POINTS = 8000 # Increased for 7 days of resolution
FALLS_PER_HOUR = 1

# Check config
if not ML_API_KEY:
    print("Error: ML_SUBSYSTEM_API_KEY not found in .env file.")
    exit()

headers = {
    "X-API-Key": ML_API_KEY,
    "Content-Type": "application/json"
}

posture_mapping = {"laying": 0, "sitting": 1, "standing": 2}

# --- 1. Define Different Daily Patterns ---
def get_day_pattern(day_type):
    # Format: (duration_hours, posture_name)
    # Ensure durations sum to 24 hours
    
    if day_type == "work":
        return [
            (7.5, "laying"),  # Sleep
            (0.5, "standing"),# Morning routine
            (1.0, "sitting"), # Commute/Breakfast
            (4.0, "sitting"), # Work Morning
            (1.0, "standing"),# Lunch/Walk
            (4.0, "sitting"), # Work Afternoon
            (1.0, "standing"),# Commute/Errands
            (3.0, "sitting"), # Relaxing
            (2.0, "laying")   # Sleep
        ]
    elif day_type == "active":
        return [
            (7.0, "laying"),  # Sleep
            (1.0, "standing"),# Morning jog/shower
            (1.0, "sitting"), # Breakfast
            (3.0, "standing"),# Hiking/Shopping/Activity
            (1.0, "sitting"), # Lunch
            (3.0, "standing"),# More Activity
            (2.0, "sitting"), # Dinner/Rest
            (2.0, "standing"),# Evening Walk
            (4.0, "laying")   # Sleep
        ]
    else: # "lazy"
        return [
            (10.0, "laying"), # Long Sleep
            (1.0, "standing"),# Slow morning
            (6.0, "sitting"), # TV/Gaming
            (1.0, "standing"),# Food break
            (5.0, "sitting"), # More relaxing
            (1.0, "laying")   # Nap/Sleep
        ]

# --- 2. Generate Posture Data ---
def generate_posture_story():
    print(f"Generating realistic {DAYS_TO_GENERATE}-day posture data for user {USER_ID}...")
    postures = []
    
    # End time is NOW, Start time is 7 days ago
    now = datetime.datetime.utcnow()
    start_time = now - datetime.timedelta(days=DAYS_TO_GENERATE)
    
    current_time = start_time
    
    # Calculate time step based on total points over 7 days
    total_seconds = DURATION_HOURS * 3600
    time_step = datetime.timedelta(seconds=total_seconds / TOTAL_POINTS)

    # Loop through each day
    for day_num in range(DAYS_TO_GENERATE):
        # Pick a random pattern for this day
        day_type = random.choice(["work", "work", "work", "active", "lazy"]) # Weighted random
        daily_story = get_day_pattern(day_type)
        
        # print(f"  Day {day_num + 1}: Generating '{day_type}' pattern...")

        # Process the 24 hours of this day
        for duration_hrs, posture in daily_story:
            # Define when this segment ends
            end_segment_time = current_time + datetime.timedelta(hours=duration_hrs)
            
            # Add points until we reach the end of this segment
            while current_time < end_segment_time and len(postures) < TOTAL_POINTS:
                postures.append((current_time, posture_mapping[posture]))
                current_time += time_step

    print(f"Generated {len(postures)} posture data points.")
    return postures

# --- 3. Generate Fall Data ---
def generate_fall_data():
    # Make falls rarer for realism (e.g., 2-5 falls total over the week)
    total_falls_to_gen = random.randint(2, 5)
    print(f"Generating {total_falls_to_gen} random fall events over 7 days...")
    
    falls = []
    now = datetime.datetime.utcnow()
    start_time = now - datetime.timedelta(hours=DURATION_HOURS)
    
    for _ in range(total_falls_to_gen):
        # Pick a random second within the entire 7-day period
        random_seconds = random.randint(0, int(DURATION_HOURS * 3600))
        fall_time = start_time + datetime.timedelta(seconds=random_seconds)
        location = random.choice(["Living Room", "Kitchen", "Bedroom", "Bathroom", "Stairs"])
        falls.append((fall_time, location))
        
    print(f"Generated {len(falls)} fall data points.")
    return falls

# --- 4. Send Data to Server ---
def send_data_to_server(data, endpoint, type_name):
    print(f"Sending {len(data)} {type_name} events to {endpoint}...")
    
    # Sort by timestamp
    data.sort(key=lambda x: x[0])
    
    for timestamp, item in tqdm(data, desc=f"Sending {type_name}"):
        payload = {}
        timestamp_str = timestamp.isoformat() + "Z"
        
        if type_name == "posture":
            payload = {
                "user_id": USER_ID,
                "sensor_id": "posture_sensor_01",
                "measurement": "posture",
                "value": item, 
                "timestamp": timestamp_str
            }
        elif type_name == "fall":
            payload = {
                "user_id": USER_ID,
                "location": item,
                "timestamp": timestamp_str
            }
        
        try:
            response = requests.post(endpoint, headers=headers, json=payload)
            if response.status_code != 200:
                # pass
                tqdm.write(f"Error: {response.status_code} - {response.text}")
        except Exception as e:
            tqdm.write(f"Request failed: {e}")
        
        # Fast send
        # time.sleep(0.001)

# --- Main ---
if __name__ == "__main__":
    # Generate the data
    posture_data = generate_posture_story()
    fall_data = generate_fall_data()

    # Send it
    send_data_to_server(posture_data, f"{FASTAPI_URL}/api/v1/ml/data", "posture")
    send_data_to_server(fall_data, f"{FASTAPI_URL}/api/v1/ml/emergency", "fall")
    
    print("Data generation complete.")