# Backend/call_agent.py

# imports first
import requests
import os 
import json
from dotenv import load_dotenv

# get environment variables from .env: vapi_api_key, vapi_assistant_id, vapi_phone_number_id
load_dotenv() 
VAPI_API_KEY = os.getenv("VAPI_PRIVATE_KEY")
VAPI_ASSISTANT_ID = os.getenv("VAPI_ASSISTANT_ID")
VAPI_PHONE_NUMBER_ID = os.getenv("VAPI_PHONE_NUMBER_ID")

# write function to trigger call to Vapi.AI
def trigger_vapi_call(phone_number):
    """
    function triggers an AI voice call to specified phone number...

    Note: the phone number needs to be registered in Vapi assistant as a number that can outbound calls can be made to 
    --> need to add phone numbers to Firestore and use them when needed based on who is logged in
    """
    if not VAPI_API_KEY or not VAPI_ASSISTANT_ID or not VAPI_PHONE_NUMBER_ID:
        print("Missing VAPI Config... Need to add them all to .env in order to use this function!")
        return 
    
    # define the url where POST requests will be made to 
    url = "https://api.vapi.ai/call/phone" 

    # define headers with API key, and content type
    vapi_header = {
        "Authorization": f"Bearer {VAPI_API_KEY}",
        "Content-Type": "application/json"
    }

    # define payload to include phone number ID, customer (phone number arg), and assistant ID
    payload = {
        "phoneNumberId": VAPI_PHONE_NUMBER_ID,
        "customer": {
            "number": phone_number # phone number being called by the agent
        },
        "assistantId": VAPI_ASSISTANT_ID
    }

    print(f"Initializing GuardianSense AI agent call to {phone_number}")

    try:
        # call vapi using requests.post
        response = requests.post(url, json=payload, headers=vapi_header) # call with vapi url, payload, and vapi_header

        # check status code to confirm it either worked or did not work
        if (response.status_code == 201):
            # get data from response json if call worked
            data = response.json()
            # get call_id from data 
            call_id = data.get('id')
            print(f"Call initiated! Call ID: {call_id}")
            # return data json
            return data
        else: # did not get success status_code
            print(f"Failed to make phonecall. Status: {response.status_code}")
            print(f"Response: {response.text}")
            return None 
    except Exception as e: # in case we got an exception in try block
        print(f"Exception sending Vapi request: {e}")
        return None 


# --- Test Block ---
if __name__ == "__main__":
    # define phone number to call
    callee_phone_num = "+18326830294"
    # call function above
    trigger_vapi_call(callee_phone_num)