# imports
import os
import json
from firebase_admin import credentials

# function that finds firebase_credentials 
def get_firebase_credentials():
    """
    Either loads firebase credentials from an environment variable (cloud/docker) 
    or falls back to the local JSON file if the variable isnt found --> in the case of localhost development
    """

    # first check for docker environment variable
    env_creds = os.getenv("FIREBASE_CREDENTIALS_JSON")

    # check if the firebase credentials json was found, if it was load the creddentials from the variable
    if env_creds:
        print("Found FIREBASE_CREDENTIALS_JSON, loading credentials from environment variable")
        
        try: # try to parse the JSON string from the .env variable
            parsed_creds = json.loads(env_creds)
            return credentials.Certificate(parsed_creds)
        except Exception as e:
            # parsing failed, raise error
            print(f"Error with parsing the credentials from the JSON string: {e}")
            raise e

    # if user running Backend on localhost the code above is ignored
    # fallback to local file
    local_path = "emergency-notif-guardiansense-firebase-PK.json"
    if os.path.exists(local_path): # if the path to the service account key exists return the credentials
        print("Loading firebasee credentials from local file")
        return credentials.Certificate(local_path)

    # if this did not work, raise a file not found error
    raise FileNotFoundError("Could not find emergency-notif-guardiansense-firebase-PK.json")