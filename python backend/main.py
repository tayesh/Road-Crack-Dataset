# python backend/main.py

import os
import json
from typing import Optional
from fastapi import FastAPI, WebSocket, HTTPException, Query
from pydantic import BaseModel
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware

# --- Module Imports ---
from ws_handler import websocket_handler
from session_manager import sanitize_filename, DATA_DIR
from reprocessing import post_process_session

# --- FastAPI App Initialization ---
app = FastAPI()

# --- Pydantic Models ---
class ReprocessRequest(BaseModel):
    user_id: str
    session_name: str

# --- CORS Configuration ---
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- WebSocket Endpoint ---
@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket_handler(websocket)

# --- HTTP Endpoints ---

@app.post("/reprocess")
async def reprocess_user_sessions(request: ReprocessRequest):
    user_id_from_request = request.user_id
    session_name_to_process = request.session_name

    session_dir = os.path.join(DATA_DIR, session_name_to_process)
    json_path = os.path.join(session_dir, f"{session_name_to_process}.json")

    if not os.path.isdir(session_dir) or not os.path.exists(json_path):
        raise HTTPException(status_code=404, detail=f"Session '{session_name_to_process}' not found.")

    try:
        with open(json_path, "r", encoding="utf-8") as f:
            metadata = json.load(f)
            owner_id = metadata.get("user_id")
    except (json.JSONDecodeError, IOError) as e:
        raise HTTPException(status_code=500, detail=f"Failed to read session data for '{session_name_to_process}': {e}")
    
    if owner_id != user_id_from_request:
        raise HTTPException(status_code=403, detail="User ID does not match the owner of the session.")
        
    print(f"User '{user_id_from_request}' authorized. Attempting to reprocess session '{session_name_to_process}'.")
    if post_process_session(session_name_to_process):
        return {"status": "success", "message": f"Successfully reprocessed session '{session_name_to_process}'."}
    else:
        raise HTTPException(status_code=500, detail=f"An error occurred during the reprocessing of session '{session_name_to_process}'. Check server logs for details.")

@app.get("/sessions")
async def get_sessions(user_id: Optional[str] = Query(None, description="Filter sessions by user ID")):
    """
    Scans the data directory for all sessions, determines their status (Processed, Needs Processing),
    and returns a list, filtered by user_id if provided.
    """
    sessions = []
    if not os.path.exists(DATA_DIR):
        return []
        
    for session_name in os.listdir(DATA_DIR):
        session_dir = os.path.join(DATA_DIR, session_name)
        if not os.path.isdir(session_dir):
            continue

        json_path = os.path.join(session_dir, f"{session_name}.json")
        if not os.path.exists(json_path):
            continue

        # A session is defined by its JSON file. Now, determine its status.
        session_user_id = None
        try:
            with open(json_path, "r", encoding="utf-8") as f:
                metadata = json.load(f)
            
            if isinstance(metadata, dict):
                session_user_id = metadata.get("user_id")
            else:
                print(f"Warning: Skipping user ID check for {json_path} due to unexpected format.")
        except json.JSONDecodeError:
            print(f"Warning: Could not decode JSON for session {session_name}. Skipping.")
            continue
        
        # Filter by user_id if one was provided
        if user_id and (session_user_id != user_id):
            continue

        # Determine session status
        mkv_path = os.path.join(session_dir, f"{session_name}.mkv")
        webm_path = os.path.join(session_dir, f"{session_name}.webm")
        status = "UNKNOWN"
        
        if os.path.exists(mkv_path):
            status = "PROCESSED"
        elif os.path.exists(webm_path):
            status = "NEEDS_PROCESSING"
        else:
            status = "MISSING_DATA"

        sessions.append({
            "name": session_name,
            "user_id": session_user_id,
            "status": status,
            "download_url": f"/download/{session_name}" if status == "PROCESSED" else None
        })

    return sessions

@app.get("/download/{session_name}")
async def download_session(session_name: str):
    sanitized_name = sanitize_filename(session_name)
    session_dir = os.path.join(DATA_DIR, sanitized_name)
    mkv_path = os.path.join(session_dir, f"{sanitized_name}.mkv")

    if not os.path.exists(mkv_path):
        raise HTTPException(status_code=404, detail="MKV file not found for this session.")
    
    return FileResponse(mkv_path, media_type='video/x-matroska', filename=f"{sanitized_name}.mkv")

@app.get("/")
def root():
    return {"status": "ok", "message": "Backend is running and ready for WebSocket connections."}
