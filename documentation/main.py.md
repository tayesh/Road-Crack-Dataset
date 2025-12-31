# `main.py` Documentation

This document provides a line-by-line explanation of the `main.py` file, which is the main entry point for the Python backend server.

## Overview

`main.py` is built using the **FastAPI** web framework. It is responsible for defining and handling all the HTTP and WebSocket API endpoints that the frontend client communicates with.

Its primary responsibilities are:
-   Initializing the FastAPI application.
-   Configuring CORS (Cross-Origin Resource Sharing) to allow the frontend to make requests.
-   Defining the primary WebSocket endpoint for real-time data transfer.
-   Defining HTTP endpoints for managing and retrieving session data (`/reprocess`, `/sessions`, `/download`).
-   Serving as the central point that delegates logic to other Python modules like `ws_handler`, `session_manager`, and `reprocessing`.

---

## Code Explanation

### 1. Imports

```python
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
```
- **Standard Libraries:** `os` for interacting with the file system (paths) and `json` for parsing JSON files.
- **FastAPI:** Core components from the FastAPI framework are imported:
    - `FastAPI`: The main class to create the web application.
    - `WebSocket`: For handling WebSocket connections.
    - `HTTPException`: Used to send specific HTTP error responses.
    - `Query`: For defining query parameters.
    - `FileResponse`: For sending files as responses.
    - `CORSMiddleware`: For configuring CORS.
- **Pydantic:** `BaseModel` is used for request data validation.
- **Local Modules:** Functions and variables are imported from other files in the backend:
    - `websocket_handler` from `ws_handler.py`: Contains all the logic for managing a live WebSocket connection.
    - `sanitize_filename`, `DATA_DIR` from `session_manager.py`: Utilities for handling file names and the data directory path.
    - `post_process_session` from `reprocessing.py`: The function that runs the MKV generation pipeline.

### 2. Application and Model Initialization

```python
# --- FastAPI App Initialization ---
app = FastAPI()

# --- Pydantic Models ---
class ReprocessRequest(BaseModel):
    user_id: str
    session_name: str
```
- **`app = FastAPI()`:** Creates an instance of the FastAPI application. This `app` object is what the Uvicorn server runs.
- **`ReprocessRequest(BaseModel)`:** Defines a data model using Pydantic. When a request comes into an endpoint that uses this model, FastAPI automatically validates that the request body is a JSON object containing a `user_id` string and a `session_name` string. If not, it automatically returns a `422 Unprocessable Entity` error.

### 3. CORS Configuration

```python
# --- CORS Configuration ---
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
```
- This section adds the CORS middleware to the application.
- **`allow_origins=["*"]`:** This is the most important part. The `*` is a wildcard that tells browsers to allow **any** origin (any domain) to make requests to this backend. This is necessary for the deployed Netlify frontend (`https://...netlify.app`) to be able to communicate with the backend API (e.g., `https://...ngrok-free.dev`).

### 4. WebSocket Endpoint

```python
@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket_handler(websocket)
```
- **`@app.websocket("/ws")`:** This decorator registers a WebSocket endpoint at the `/ws` path.
- **`async def websocket_endpoint(...)`:** When a client tries to connect to `wss://.../ws`, this function is called.
- **`await websocket_handler(websocket)`:** Instead of containing the logic itself, this endpoint immediately delegates the entire handling of the connection (receiving messages, sending messages, etc.) to the `websocket_handler` function in `ws_handler.py`.

### 5. HTTP Endpoints

#### `POST /reprocess`

```python
@app.post("/reprocess")
async def reprocess_user_sessions(request: ReprocessRequest):
    # ... logic ...
```
- This endpoint is used to trigger on-demand reprocessing of a single session.
- It finds the specified session, verifies the `user_id` to ensure the requester is the owner, and then calls the `post_process_session` function.
- It returns either a success message or an appropriate HTTP error (`404 Not Found`, `403 Forbidden`, `500 Internal Server Error`).

#### `GET /sessions`

```python
@app.get("/sessions")
async def get_sessions(user_id: Optional[str] = Query(None, ...)):
    # ... logic ...
```
- This endpoint is used by the "View Server Sessions" modal on the frontend to get a list of all sessions belonging to a user.
- It scans the `data` directory for all session subfolders.
- For each session, it determines a `status` by checking for the existence of the `.mkv` and `.webm` files:
    - `PROCESSED`: The `.mkv` file exists.
    - `NEEDS_PROCESSING`: The `.mkv` is missing but the `.webm` exists.
    - `MISSING_DATA`: The `.webm` is also missing, so it cannot be processed.
- It filters the results based on the `user_id` provided in the query string.
- It returns a JSON array of session objects, each containing its name, status, and user ID.

#### `GET /download/{session_name}`

```python
@app.get("/download/{session_name}")
async def download_session(session_name: str):
    # ... logic ...
    return FileResponse(mkv_path, media_type='video/x-matroska', ...)
```
- This endpoint serves the final, processed `.mkv` video files for download.
- It takes the `session_name` from the URL path.
- It locates the corresponding `.mkv` file on the server's file system.
- **`return FileResponse(...)`:** It uses FastAPI's `FileResponse` to efficiently stream the file back to the client, telling the browser that the content type is a video file (`video/x-matroska`).

#### `GET /`

```python
@app.get("/")
def root():
    return {"status": "ok", "message": "Backend is running..."}
```
- This is a simple "health check" endpoint. Visiting the base URL of the server returns a simple JSON message, which is a quick way to confirm that the server is running and responsive.
