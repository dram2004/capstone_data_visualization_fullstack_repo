import asyncio
import aiohttp
import time
from datetime import datetime
import os
from dotenv import load_dotenv

load_dotenv() # <--- This pulls in the .env variables
API_KEY = os.getenv("ML_SUBSYSTEM_API_KEY")

# --- CONFIGURATION ---
TARGET_URL = "https://capstone-data-visualization-fullstack-repo-804735043069.europe-west1.run.app/api/v1/ml/data"


TOTAL_REQUESTS = 500
CONCURRENT_SENSORS = 25 # How many requests to fire at the exact same time

headers = {"X-API-Key": API_KEY, "Content-Type": "application/json"}

async def fire_request(session, request_id):
    payload = {
        "user_id": "stress_test_user",
        "sensor_id": f"sensor_{request_id % 10}", # Simulate 10 different sensors
        "measurement": "posture",
        "value": 1, 
        "timestamp": datetime.utcnow().isoformat() + "Z"
    }
    
    try:
        async with session.post(TARGET_URL, headers=headers, json=payload) as response:
            return response.status
    except Exception as e:
        return str(e)

async def run_stress_test():
    print(f"🚀 Firing {TOTAL_REQUESTS} requests at {TARGET_URL}...")
    print(f"🚦 Concurrency level: {CONCURRENT_SENSORS} simultaneous connections")
    
    start_time = time.time()
    
    # We use a Semaphore to strictly limit how many requests run at the exact same time
    semaphore = asyncio.Semaphore(CONCURRENT_SENSORS)
    
    async def bound_request(session, req_id):
        async with semaphore:
            return await fire_request(session, req_id)

    async with aiohttp.ClientSession() as session:
        tasks = [bound_request(session, i) for i in range(TOTAL_REQUESTS)]
        results = await asyncio.gather(*tasks)

    end_time = time.time()
    duration = end_time - start_time
    
    # Tally the results
    successes = results.count(200)
    validation_errors = results.count(422)
    server_errors = results.count(500)
    others = len(results) - (successes + validation_errors + server_errors)

    print("\n📊 --- STRESS TEST RESULTS ---")
    print(f"Time Taken:   {duration:.2f} seconds")
    print(f"Throughput:   {TOTAL_REQUESTS / duration:.2f} requests/second")
    print(f"✅ Success (200): {successes}")
    print(f"⚠️ Bad Data (422): {validation_errors}")
    print(f"❌ Crashes (500):  {server_errors}")
    if others > 0:
        print(f"❓ Other errors:  {others}")
        from collections import Counter
        print(f"🔍 Exact breakdown of all responses: {dict(Counter(results))}")

if __name__ == "__main__":
    # Windows users might need to set the event loop policy, but on Mac this is fine
    asyncio.run(run_stress_test())