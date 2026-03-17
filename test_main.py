# test_main.py
# need to import built in test client from fastAPI
from fastapi.testclient import TestClient
# need to import API endpoints from main
from main import backend_app
# need to import pytest for testing logic
import pytest
# need to import calculate_fall_risk function and ConnectionManager class
from main import calculate_fall_risk, ConnectionManager
# need to import os for environment variables
import os

client = TestClient(backend_app)

# --- 3. Testing API Endpoints & Security ---

def test_ml_endpoint_missing_api_key():
    """Ensure the ML endpoint rejects requests from the Pi if the hardware API key is missing."""
    payload = {
        "user_id": "test_user", 
        "sensor_id": "sensor_1",
        "measurement": "posture", 
        "value": 1, 
        "timestamp": "2026-03-16T12:00:00Z"
    }
    # Sending request WITHOUT the X-API-Key header
    response = client.post("/api/v1/ml/data", json=payload)
    
    # It should return 401 Unauthorized or 403 Forbidden
    assert response.status_code in [401, 403], f"Security risk: Endpoint allowed access! Status: {response.status_code}"

def test_ml_endpoint_invalid_data():
    """Ensure Pydantic catches malformed data (e.g., missing a required field) returning a 422."""
    # Use the real API key so we bypass the security check and hit the validation check
    real_api_key = os.getenv("ML_SUBSYSTEM_API_KEY") 
    headers = {"X-API-Key": real_api_key} 
    
    payload = {
        "user_id": "test_user", 
        "sensor_id": "sensor_1",
        "measurement": "posture",
        # "value": 1,  <--- INTENTIONALLY MISSING REQUIRED FIELD
        "timestamp": "2026-03-16T12:00:00Z"
    }
    response = client.post("/api/v1/ml/data", headers=headers, json=payload)
    
    # Now it should successfully reach the payload validation and return 422
    assert response.status_code == 422, f"Expected 422 Validation Error, got {response.status_code}"

def test_report_generation_unauthorized():
    """Ensure the report generation endpoint requires a valid Firebase Bearer token."""
    # Sending request WITHOUT a Firebase Authorization Bearer token
    response = client.get("/api/v1/report/generate")
    
    assert response.status_code in [401, 403], f"Security risk: Allowed report generation without login! Status: {response.status_code}"

# --- 1. Testing Core Clinical Logic ---

# def test_calculate_fall_risk_perfect_health():
#     """Test a completely healthy day with lots of activity and no falls."""
#     score = calculate_fall_risk(
#         fall_count=0, 
#         restless_events=0, 
#         active_hours=4.5, 
#         sts_transitions=15
#     )
#     # score needs to be 0 for success
#     assert score == 0, f"Expected perfect score of 0, got {score}"

# def test_calculate_fall_risk_moderate_warning():
#     """Test a day with no falls, but poor sleep and low sit-to-stand transitions."""
#     # Logic from main.py:
#     # restless_events > 3 -> +5 points
#     # sts_transitions < 10 -> +5 points
#     score = calculate_fall_risk(
#         fall_count=0,
#         restless_events=4,
#         active_hours=2.0,
#         sts_transitions=8
#     )
#     # score needs to be 10 for success
#     assert score == 10, f"Expected score of 10, got {score}"

# def test_calculate_fall_risk_high_danger():
#     """Test a day with a fall and terrible mobility."""
#     # Logic from main.py:
#     # 1 fall -> +25 points
#     # active_hours < 1.0 -> +10 points
#     # sts_transitions < 5 -> +15 points
#     score = calculate_fall_risk(
#         fall_count=1,
#         restless_events=1,
#         active_hours=0.5,
#         sts_transitions=2
#     )
#     # score needs to be 50 for success
#     assert score == 50, f"Expected score of 50, got {score}"

# def test_calculate_fall_risk_max_cap():
#     """Test that multiple falls don't push the score over the 100 maximum limit."""
#     # 5 falls alone is 125 points. The system should cap it at 100.
#     score = calculate_fall_risk(
#         fall_count=5,
#         restless_events=5,
#         active_hours=0.0,
#         sts_transitions=0
#     )
#     # score needs to be 100 for success
#     assert score == 100, f"Expected capped score of 100, got {score}"


# --- 2. Testing WebSocket Connection Manager ---

# Create a dummy mock of a WebSocket so we don't need a real internet connection
# class MockWebSocket:
#     async def accept(self):
#         pass

# @pytest.mark.asyncio
# async def test_connection_manager_add_remove():
#     """Test that viewers are correctly added and removed from memory without crashing."""
#     # creating instance of ConnectionManager class
#     manager = ConnectionManager()
#     # 2 instances of mock websocket class
#     ws1 = MockWebSocket()
#     ws2 = MockWebSocket()
    
#     # Test Adding
#     await manager.connect_viewer(ws1)
#     await manager.connect_viewer(ws2)
#     # making sure 2 viewers are displayed correctly
#     assert len(manager.active_viewers) == 2, "Failed to add viewers"
    
#     # Test Removing
#     manager.disconnect_viewer(ws1)
#     # making sure viewer correctly removed from memory
#     assert len(manager.active_viewers) == 1, "Failed to remove viewer"
#     assert ws2 in manager.active_viewers, "Removed the wrong viewer"
    
#     # Test Safe Removal (removing someone who already disconnected)
#     manager.disconnect_viewer(ws1) # Should not crash
#     assert len(manager.active_viewers) == 1, "Crashed or altered list on double-remove"