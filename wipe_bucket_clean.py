import os
from dotenv import load_dotenv
from influxdb_client import InfluxDBClient

# Load environment variables
load_dotenv()

# Configuration
INFLUX_URL = os.getenv("INFLUXDB_URL")
INFLUX_TOKEN = os.getenv("INFLUXDB_TOKEN")
ORG = "dev team"
BUCKET = "S26_patient_data_v1"

def wipe_bucket():
    print(f"Connecting to InfluxDB at {INFLUX_URL}...")
    
    try:
        client = InfluxDBClient(url=INFLUX_URL, token=INFLUX_TOKEN, org=ORG)
        delete_api = client.delete_api()

        # Delete everything from 1970 to 2050
        start = "1970-01-01T00:00:00Z"
        stop = "2050-01-01T00:00:00Z"
        
        # Predicate to match ALL data
        predicate = '_measurement!=""'

        print(f"🗑️  Wiping bucket '{BUCKET}'...")
        delete_api.delete(start, stop, predicate, bucket=BUCKET, org=ORG)
        
        print("✅ Bucket wiped successfully!")
        client.close()
        
    except Exception as e:
        print(f"❌ Error wiping data: {e}")

if __name__ == "__main__":
    confirm = input(f"Are you sure you want to DELETE ALL DATA in '{BUCKET}'? (y/n): ")
    if confirm.lower() == 'y':
        wipe_bucket()
    else:
        print("Operation cancelled.")