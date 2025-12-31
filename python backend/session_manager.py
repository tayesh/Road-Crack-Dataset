# python backend/session_manager.py

import os
import re
import json

# --- In-Memory Session Management ---
# This dictionary stores file handles and metadata for active recording sessions.
active_sessions = {}
DATA_DIR = "data"
os.makedirs(DATA_DIR, exist_ok=True)

def sanitize_filename(name):
    """Sanitizes a string for use as a valid filename."""
    name = name.strip().replace(" ", "_")
    name = re.sub(r'(?u)[^-\w.]', '', name)
    return name

def get_session(session_id):
    """Retrieves an active session by its ID."""
    return active_sessions.get(session_id)

def remove_session(session_id):
    """Removes a session from the active sessions dictionary."""
    if session_id in active_sessions:
        del active_sessions[session_id]
        print(f"Session '{session_id}' removed from memory.")

def start_new_session(session_id, survey_name_from_client, user_id=None):
    """Initializes a brand-new recording session."""
    survey_name = survey_name_from_client or f"session_{session_id}"
    sanitized_name = sanitize_filename(survey_name)

    session_dir = os.path.join(DATA_DIR, sanitized_name)
    os.makedirs(session_dir, exist_ok=True)
    
    webm_path = os.path.join(session_dir, f"{sanitized_name}.webm")
    json_path = os.path.join(session_dir, f"{sanitized_name}.json")
    
    try:
        video_file_handle = open(webm_path, "wb")
        
        session = {
            "user_id": user_id, # Store the user ID
            "survey_name": sanitized_name,
            "base_path": session_dir,
            "webm_path": webm_path,
            "json_path": json_path,
            "video_file_handle": video_file_handle,
            "metadata_accumulator": {},
            "last_received_chunk_index": -1
        }
        active_sessions[session_id] = session
        print(f"Started new session '{session_id}' for user '{user_id}' with survey '{sanitized_name}'.")
        return session
    except IOError as e:
        print(f"Error opening files for new session '{session_id}': {e}")
        return None

def reconnect_to_session(session_id):
    """Handles logic for a client reconnecting to an existing session."""
    session = get_session(session_id)
    if not session:
        return None
        
    print(f"Session '{session_id}' already active. Client reconnected.")

    # Re-open file handle if it was closed
    if session["video_file_handle"].closed:
        try:
            session["video_file_handle"] = open(session["webm_path"], "ab")
            print(f"Re-opened WebM file {session['webm_path']} for appending.")
        except IOError as e:
            print(f"Error re-opening file for session '{session_id}': {e}")
            return None # Cannot proceed if file can't be opened

    # Load existing metadata to reconstruct state
    if os.path.exists(session["json_path"]):
        try:
            with open(session["json_path"], "r", encoding="utf-8") as f:
                existing_metadata_list = json.load(f)
            # Reconstruct accumulator and last chunk index from the file
            session["metadata_accumulator"] = {i: entry for i, entry in enumerate(existing_metadata_list)}
            session["last_received_chunk_index"] = max(session["metadata_accumulator"].keys()) if session["metadata_accumulator"] else -1
            print(f"Loaded existing metadata for session '{session_id}'. Last chunk index: {session['last_received_chunk_index']}.")
        except (json.JSONDecodeError, IOError) as e:
            print(f"Warning: Could not load existing JSON for session '{session_id}': {e}. Metadata will be accumulated from scratch.")
            session["metadata_accumulator"] = {}
            session["last_received_chunk_index"] = -1
    
    return session

def add_chunk_to_session(session_id, chunk_index, metadata, video_data, survey_name=None, user_id=None):
    """
    Writes a video chunk and its metadata to the session.
    If the session doesn't exist, it creates it on the fly (upsert).
    Returns True on success, False on failure.
    """
    session = get_session(session_id)
    if not session:
        print(f"Session '{session_id}' not found in memory. Creating it on-the-fly.")
        session = start_new_session(session_id, survey_name, user_id)
        if not session:
            print(f"FATAL: Could not create new session '{session_id}' on the fly for survey '{survey_name}'.")
            return False

    # Idempotency: Only write new chunks
    if chunk_index > session["last_received_chunk_index"]:
        from file_writer import write_video_chunk
        if write_video_chunk(session, video_data):
            session["metadata_accumulator"][chunk_index] = metadata
            session["last_received_chunk_index"] = chunk_index
            print(f"Received and wrote chunk {chunk_index} for session '{session['survey_name']}'.")
            return True
        else:
            print(f"Failed to write video chunk {chunk_index} for session '{session['survey_name']}'.")
            return False
    else:
        print(f"Ignoring re-transmitted/older chunk {chunk_index} for session '{session['survey_name']}'.")
        return True # Still a success from client's POV


def finalize_session_files(session_id):
    """Closes file handles and writes the final metadata JSON."""
    session = get_session(session_id)
    if not session:
        return None, None

    # Close the video file to ensure all data is flushed
    if session.get("video_file_handle"):
        session["video_file_handle"].close()

    from file_writer import write_final_metadata
    sorted_metadata = write_final_metadata(
        session["json_path"], 
        session["metadata_accumulator"],
        session.get("user_id") # Pass the user_id
    )
    
    if sorted_metadata is not None:
        print(f"Session '{session['survey_name']}' finalized. Raw .webm and .json saved.")
        return session, sorted_metadata
    else:
        print(f"Failed to write final metadata for session '{session['survey_name']}'.")
        return session, None
