import requests
import datetime
import random
import time
from tqdm import tqdm # For progress bar
import os
from dotenv import load_dotenv

# --- CONFIGURATION ---
load_dotenv() # Load .env file

# Target URL (Cloud Run)
FASTAPI_URL = "https://capstone-data-visualization-fullstack-repo-804735043069.europe-west1.run.app"
ML_API_KEY = os.getenv("ML_SUBSYSTEM_API_KEY")

# !!! UPDATE THIS TO YOUR REAL UID !!!
USER_ID = "7XTbHxI2BFOxwcvSNVhDSuGMbsK2" 
# ---------------------

# Generate 1 day of data with 1000 points
DAYS_TO_GENERATE = 1
DURATION_HOURS = 24 * DAYS_TO_GENERATE
TOTAL_POINTS = 1000 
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
    """
    Format: (duration_hours, posture_name)
    Note: A 'Sit-to-Stand' (STS) transition only happens when going from 'sitting' directly to 'standing'.
    """
    
    # ---------------------------------------------------------
    # SCENARIO 1: The Original Random Mix
    # ---------------------------------------------------------
    if day_type == "original_work":
        return [
            (7.5, "laying"), (0.5, "standing"), (1.0, "sitting"), 
            (4.0, "sitting"), (1.0, "standing"), (4.0, "sitting"), 
            (1.0, "standing"), (3.0, "sitting"), (2.0, "laying")
        ]
    elif day_type == "original_active":
        return [
            (7.0, "laying"), (1.0, "standing"), (1.0, "sitting"), 
            (3.0, "standing"), (1.0, "sitting"), (3.0, "standing"), 
            (2.0, "sitting"), (2.0, "standing"), (4.0, "laying")
        ]
    elif day_type == "original_lazy":
        return [
            (10.0, "laying"), (1.0, "standing"), (6.0, "sitting"), 
            (1.0, "standing"), (5.0, "sitting"), (1.0, "laying")
        ]
        
    # ---------------------------------------------------------
    # SCENARIO 2: Targeted Active Day
    # Goal: 5 STS Transitions, 4.5 hours active (standing)
    # ---------------------------------------------------------
    elif day_type == "active_day":
        return [
            (8.0, "laying"),     # Sleep
            (0.5, "standing"),   # Wake up (Laying->Standing = No STS)
            (2.0, "sitting"),    # Breakfast
            (1.0, "standing"),   # STS #1
            (3.0, "sitting"),    # Rest
            (1.0, "standing"),   # STS #2
            (2.0, "sitting"),    # Lunch
            (1.0, "standing"),   # STS #3
            (1.5, "sitting"),    # Rest
            (0.5, "standing"),   # STS #4
            (2.0, "sitting"),    # Dinner
            (0.5, "standing"),   # STS #5
            (1.0, "laying")      # Sleep
        ] # Total Standing: 0.5+1+1+1+0.5+0.5 = 4.5 hours. Total STS = 5. Total Time = 24.0 hours.

    # ---------------------------------------------------------
    # SCENARIO 3: Targeted Lazy/Bedridden Day
    # Goal: 1 STS Transition, 2.0 hours active (standing)
    # ---------------------------------------------------------
    elif day_type == "bedridden_day":
        return [
            (12.0, "laying"),    # Long Sleep
            (0.5, "standing"),   # Get out of bed (Laying->Standing = No STS)
            (8.0, "sitting"),    # Sit in chair/couch all day
            (1.5, "standing"),   # STS #1 (Get up for evening routine)
            (2.0, "laying")      # Back to bed
        ] # Total Standing: 0.5+1.5 = 2.0 hours. Total STS = 1. Total Time = 24.0 hours.

# --- 2. Generate Posture Data ---
def generate_posture_story(scenario_mode):
    print(f"Generating realistic {DAYS_TO_GENERATE}-day posture data for user {USER_ID}...")
    print(f"Mode selected: {scenario_mode.upper()}")
    postures = []
    
    # End time is NOW, Start time is 1 day ago
    now = datetime.datetime.utcnow()
    start_time = now - datetime.timedelta(days=DAYS_TO_GENERATE)
    
    current_time = start_time
    
    # Calculate time step based on total points over 1 day
    total_seconds = DURATION_HOURS * 3600
    time_step = datetime.timedelta(seconds=total_seconds / TOTAL_POINTS)

    # Loop through each day
    for day_num in range(DAYS_TO_GENERATE):
        
        # Decide which pattern to use based on mode
        if scenario_mode == "original":
            day_type = random.choice(["original_work", "original_active", "original_lazy"])
        else:
            day_type = scenario_mode
            
        daily_story = get_day_pattern(day_type)
        
        # Process the 24 hours of this day
        for duration_hrs, posture in daily_story:
            end_segment_time = current_time + datetime.timedelta(hours=duration_hrs)
            
            # Add points until we reach the end of this segment
            while current_time < end_segment_time and len(postures) < TOTAL_POINTS:
                postures.append((current_time, posture_mapping[posture]))
                current_time += time_step

    print(f"Generated {len(postures)} posture data points.")
    return postures

# --- 3. Generate Fall Data ---
def generate_fall_data(scenario_mode):
    # If it's a bedridden day, they might be more likely to fall, or you can keep it random.
    # We will keep it 0-1 for realistic daily data.
    total_falls_to_gen = random.randint(0, 1)
    
    if total_falls_to_gen > 0:
        print(f"Generating {total_falls_to_gen} random fall events...")
    
    falls = []
    now = datetime.datetime.utcnow()
    start_time = now - datetime.timedelta(hours=DURATION_HOURS)
    
    for _ in range(total_falls_to_gen):
        random_seconds = random.randint(0, int(DURATION_HOURS * 3600))
        fall_time = start_time + datetime.timedelta(seconds=random_seconds)
        location = random.choice(["Living Room", "Kitchen", "Bedroom", "Bathroom", "Stairs"])
        falls.append((fall_time, location))
        
    return falls

# --- 4. Send Data to Server ---
def send_data_to_server(data, endpoint, type_name):
    if len(data) == 0:
        return
        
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
                tqdm.write(f"Error: {response.status_code} - {response.text}")
        except Exception as e:
            tqdm.write(f"Request failed: {e}")

# --- Main ---
if __name__ == "__main__":
    
    # =====================================================================
    # 🎯 CHOOSE YOUR SCENARIO HERE
    # Options: 
    #   "original"       -> Random mix of typical days
    #   "active_day"     -> 4.5 hrs standing, 5 Sit-to-Stand transitions
    #   "bedridden_day"  -> 2.0 hrs standing, 1 Sit-to-Stand transition
    # =====================================================================
    SCENARIO_MODE = "bedridden_day" 
    
    
    # Generate the data
    posture_data = generate_posture_story(SCENARIO_MODE)
    fall_data = generate_fall_data(SCENARIO_MODE)

    # Send it
    send_data_to_server(posture_data, f"{FASTAPI_URL}/api/v1/ml/data", "posture")
    send_data_to_server(fall_data, f"{FASTAPI_URL}/api/v1/ml/emergency", "fall")
    
    print("\n✅ Data generation and upload complete. You can now generate a clinical report!")