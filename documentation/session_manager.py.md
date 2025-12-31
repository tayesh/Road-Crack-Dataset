# `session_manager.py` Documentation

This document provides a line-by-line explanation of the `session_manager.py` file.

## Overview

`session_manager.py` is the state management hub for the backend. While a recording session is active, all information about it (file paths, open file handles, accumulated metadata) is held in memory in a simple dictionary. This module provides all the functions necessary to create, manage, and tear down these in-memory session objects.

Its primary responsibilities are:
-   Maintaining an in-memory dictionary of all currently active recording sessions.
-   Handling the creation of new sessions, including creating file system directories and opening files for writing.
-   Managing client reconnections to existing sessions.
-   Adding incoming data chunks (video and metadata) to the correct in-memory session object.
-   Finalizing a session by writing all its data to the disk and closing file handles.

---

## Code Explanation

### 1. Module-level Globals

```python
import os
import re
import json

# --- In-Memory Session Management ---
active_sessions = {}
DATA_DIR = "data"
os.makedirs(DATA_DIR, exist_ok=True)
```
- **`active_sessions = {}`:** This is the most important variable in the file. It's a dictionary that serves as the in-memory "database" for all sessions that are currently in progress. The keys are the unique `session_id`s, and the values are dictionary objects containing all the session's information.
- **`DATA_DIR = "data"`:** Defines the name of the root folder where all session data will be stored.
- **`os.makedirs(DATA_DIR, exist_ok=True)`:** This line ensures that the `data` directory is created when the module is first loaded, if it doesn't already exist.

### 2. Helper Functions

```python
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
```
- **`sanitize_filename(name)`:** A security and stability function. It takes a raw "survey name" from the client and cleans it by removing spaces and any characters that are not safe for use in a file or directory name.
- **`get_session(session_id)`:** A simple helper to retrieve a session object from the `active_sessions` dictionary.
- **`remove_session(session_id)`:** A helper to delete a session from the `active_sessions` dictionary. This is called after a session is fully processed to free up server memory.

### 3. Core Session Management Functions

#### `start_new_session`

```python
def start_new_session(session_id, survey_name_from_client, user_id=None):
    # ... sanitize name, create paths ...
    session_dir = os.path.join(DATA_DIR, sanitized_name)
    os.makedirs(session_dir, exist_ok=True)
    
    webm_path = os.path.join(session_dir, f"{sanitized_name}.webm")
    
    try:
        video_file_handle = open(webm_path, "wb")
        
        session = {
            "user_id": user_id,
            "survey_name": sanitized_name,
            "base_path": session_dir,
            "webm_path": webm_path,
            "json_path": json_path,
            "video_file_handle": video_file_handle,
            "metadata_accumulator": {},
            "last_received_chunk_index": -1
        }
        active_sessions[session_id] = session
        return session
    # ... error handling
```
- This function is called when the server receives a `start_session` message for a session it hasn't seen before.
- It creates a dedicated subdirectory for the session inside the `data` folder.
- It opens the `.webm` file in binary write mode (`"wb"`), creating a **file handle**.
- It then constructs the `session` dictionary, which contains all the information needed to manage the session in memory. This includes:
    - The file paths (`webm_path`, `json_path`).
    - The open `video_file_handle`.
    - An empty `metadata_accumulator` dictionary to store incoming GPS data.
    - `last_received_chunk_index` initialized to `-1` to track chunk order and prevent duplicates.
- Finally, it adds this new `session` object to the global `active_sessions` dictionary, keyed by the `session_id`.

#### `reconnect_to_session`

```python
def reconnect_to_session(session_id):
    # ...
    if session["video_file_handle"].closed:
        session["video_file_handle"] = open(session["webm_path"], "ab")
    # ... logic to reload metadata from .json if it exists
```
- This function is designed to handle cases where a client might have disconnected and reconnected to an existing session.
- Its main job is to ensure the file handles are ready for writing again. If a handle was closed, it re-opens it in **append binary** mode (`"ab"`) so new data can be added to the end of the existing file.
- It also includes logic to reload metadata from the `.json` file if it was already partially written, though in the current application flow this is less common.

#### `add_chunk_to_session`

```python
def add_chunk_to_session(session_id, chunk_index, metadata, video_data, ...):
    session = get_session(session_id)
    if not session:
        # "upsert" logic: create the session on-the-fly if it doesn't exist
        session = start_new_session(...)

    # Idempotency Check
    if chunk_index > session["last_received_chunk_index"]:
        from file_writer import write_video_chunk
        if write_video_chunk(session, video_data):
            session["metadata_accumulator"][chunk_index] = metadata
            session["last_received_chunk_index"] = chunk_index
            return True
    else:
        # Ignore old or re-transmitted chunk
        return True
```
- This function is called every time a `chunk` message is received.
- **"Upsert" Logic:** It includes a crucial piece of resilience. If it receives a chunk for a `session_id` that isn't in memory (e.g., if the server restarted), it will automatically call `start_new_session` to create it on the fly.
- **Idempotency:** It checks if the `chunk_index` of the incoming chunk is greater than the last one received. This prevents the server from writing the same chunk twice if the client re-sends it.
- **Delegation:** It calls `write_video_chunk` from `file_writer.py` to perform the actual write operation.
- **Accumulation:** It adds the `metadata` for the chunk to the in-memory `metadata_accumulator` dictionary and updates the `last_received_chunk_index`.

#### `finalize_session_files`

```python
def finalize_session_files(session_id):
    session = get_session(session_id)
    # ...
    if session.get("video_file_handle"):
        session["video_file_handle"].close()

    from file_writer import write_final_metadata
    sorted_metadata = write_final_metadata(...)
    
    return session, sorted_metadata
```
- This function is called when the client sends a `finalize_session` message.
- It closes the open `video_file_handle`, which is critical to ensure all buffered video data is flushed to the disk.
- It then calls `write_final_metadata` from `file_writer.py`, passing the accumulated metadata to be sorted and written to the final `.json` file.
- It returns the session object and the sorted metadata to the caller (`ws_handler`).
