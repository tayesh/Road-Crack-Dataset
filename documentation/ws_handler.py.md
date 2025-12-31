# `ws_handler.py` Documentation

This document provides a line-by-line explanation of the `ws_handler.py` file.

## Overview

`ws_handler.py` contains the primary logic for handling real-time, bidirectional communication with the client over WebSockets. A single function, `websocket_handler`, manages the entire lifecycle of a client's connection.

Its responsibilities are:
-   Accepting incoming WebSocket connections.
-   Entering a loop to continuously listen for messages from the client.
-   Acting as a **message router**, parsing incoming JSON messages and deciding what to do based on their `type`.
-   Delegating specific tasks to other modules, such as `session_manager` for state management and `reprocessing` for video processing.
-   Handling client disconnections and other errors gracefully.

---

## Code Explanation

### 1. Imports

```python
import os
import json
import traceback
from fastapi import WebSocket, WebSocketDisconnect

# --- Module Imports ---
import session_manager 
from reprocessing import post_process_session
```
- **Standard Libraries:** `json` for parsing incoming messages, `traceback` for printing detailed error information.
- **FastAPI:** `WebSocket` for type hinting and `WebSocketDisconnect` for catching the specific exception when a client disconnects.
- **Local Modules:**
    - `session_manager`: The module responsible for managing the state of active recording sessions in memory.
    - `post_process_session`: The function that runs the video and subtitle processing pipeline.

### 2. The `websocket_handler` function

```python
async def websocket_handler(websocket: WebSocket):
    """
    Manages the WebSocket lifecycle for a single client connection.
    Delegates logic to imported modules.
    """
    await websocket.accept()
    current_session_id = None
    print(f"WebSocket connection accepted from client: {websocket.client}")
```
- **`async def websocket_handler(...)`:** Defines an asynchronous function that will handle one client connection from start to finish.
- **`await websocket.accept()`:** This is the first and most crucial step. It performs the WebSocket handshake and formally accepts the connection from the client.
- **`current_session_id = None`:** Initializes a local variable to keep track of the session ID being handled by this specific connection. This is useful for logging and error handling, especially on disconnect.

### 3. The Main Message Loop

```python
    try:
        while True:
            # Receive and parse control message
            try:
                control_message = await websocket.receive_json()
            except (json.JSONDecodeError, RuntimeError):
                # ... error handling & break ...
                break

            msg_type = control_message.get("type")
            client_session_id = control_message.get("session_id")
```
- **`try...except WebSocketDisconnect`:** The entire function is wrapped in a `try...except` block to gracefully handle cases where the client disconnects unexpectedly.
- **`while True:`:** This loop runs forever, constantly waiting for the next message from the client.
- **`await websocket.receive_json()`:** This line pauses execution and waits for the client to send a message. It expects the message to be in JSON format and automatically parses it into a Python dictionary. It's wrapped in its own `try...except` to handle malformed JSON or a disconnect during the receive operation.
- **`msg_type = ...`, `client_session_id = ...`:** The code extracts the `type` and `session_id` from the parsed message. These are used to route the message to the correct logic block.

### 4. Message Routing

The code uses a series of `if/elif` statements to act as a router based on the `msg_type`.

#### `if msg_type == "start_session":`

```python
            if msg_type == "start_session":
                session = session_manager.get_session(client_session_id)
                if session:
                    session_manager.reconnect_to_session(client_session_id)
                else:
                    # ... get survey_name, user_id
                    session_manager.start_new_session(...)
                
                await websocket.send_json({"type": "session_started", ...})
```
- This block handles the initial setup of a recording session.
- It first checks if a session with the given ID already exists in memory (a reconnect scenario).
- If it doesn't exist, it calls `session_manager.start_new_session` to create the necessary directories and file handles.
- It then sends a `session_started` message back to the client to confirm.

#### `elif msg_type == "chunk":`

```python
            elif msg_type == "chunk":
                # ... get chunk metadata from control_message
                video_data = await websocket.receive_bytes()
                
                if session_manager.add_chunk_to_session(...):
                    await websocket.send_json({"type": "ack", ...})
                else:
                    await websocket.send_json({"type": "error", ...})
```
- This block handles the most frequent message type: an incoming data chunk.
- The data transfer is a **two-step protocol**:
    1. The client first sends a JSON message (`"type": "chunk"`) with all the metadata.
    2. The server, upon receiving this, immediately calls `await websocket.receive_bytes()`, which waits for the subsequent binary payload (the video data itself).
- It then delegates to `session_manager.add_chunk_to_session` to write the data to the correct files.
- Finally, it sends an `ack` (acknowledgment) message back to the client. This `ack` is critical, as it tells the client that the chunk was successfully saved and can be deleted from its local queue.

#### `elif msg_type == "stop_session":`

```python
            elif msg_type == "stop_session":
                print(...)
                await websocket.send_json({"type": "stop_ack", ...})
```
- This message is sent by the client when the user clicks the "Stop Recording" button.
- It's a signal that no *new* chunks will be generated.
- The server simply acknowledges this with a `stop_ack`. It does not finalize the session yet, as it knows the client may still be uploading chunks that were already in its queue.

#### `elif msg_type == "finalize_session":`

```python
            elif msg_type == "finalize_session":
                session, _ = session_manager.finalize_session_files(...)
                if session:
                    post_process_session(session['survey_name'])
                    session_manager.remove_session(client_session_id)
                    await websocket.send_json({"type": "session_finalized", ...})
```
- This is the final step, triggered by the client only after it has received an `ack` for every single chunk of a session.
- **`session_manager.finalize_session_files`:** This function is called first. It closes the open `.webm` file handle and writes all the accumulated metadata from memory into the final `.json` file.
- **`post_process_session(...)`:** It then calls the reusable function from `reprocessing.py` to start the CPU-intensive work of creating the `.srt` and `.mkv` files.
- **`session_manager.remove_session(...)`:** Once processing is initiated, the session is cleared from the server's active memory to free up resources.
- A `session_finalized` message is sent to the client to confirm completion.

### 5. Exception Handling

```python
    except WebSocketDisconnect:
        print(f"Client ... disconnected. Session '{current_session_id}' remains in memory.")
    except Exception as e:
        # ... general error logging ...
```
- **`except WebSocketDisconnect:`:** If the client disconnects abruptly, this block catches the specific exception. It prints a message indicating which session was active. The session data is intentionally kept in memory and on disk, so if the client reconnects, it can resume the upload.
- **`except Exception as e:`:** A general catch-all for any other unexpected errors, which logs the error to the console.
