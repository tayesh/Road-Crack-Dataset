# python backend/ws_handler.py

import os
import json
import traceback
from fastapi import WebSocket, WebSocketDisconnect

# --- Module Imports ---
# Handles active session logic (creating, finding, updating sessions)
import session_manager 
from reprocessing import post_process_session


async def websocket_handler(websocket: WebSocket):
    """
    Manages the WebSocket lifecycle for a single client connection.
    Delegates logic to imported modules.
    """
    await websocket.accept()
    current_session_id = None # Tracks the session ID for this specific connection
    print(f"WebSocket connection accepted from client: {websocket.client}")

    try:
        while True:
            # Receive and parse control message
            try:
                control_message = await websocket.receive_json()
            except json.JSONDecodeError:
                print(f"Error decoding JSON from client {websocket.client}")
                await websocket.send_json({"type": "error", "message": "Invalid JSON format."})
                continue
            except RuntimeError:
                # This often happens if the socket is closed during receive
                print(f"RuntimeError on receive from {websocket.client}, likely a disconnect.")
                break

            msg_type = control_message.get("type")
            client_session_id = control_message.get("session_id")

            if not client_session_id:
                await websocket.send_json({"type": "error", "message": "session_id is required."})
                continue
            
            current_session_id = client_session_id

            # --- Message Routing ---

            if msg_type == "start_session":
                # Logic to start a new session or reconnect to an existing one
                session = session_manager.get_session(client_session_id)
                if session:
                    session_manager.reconnect_to_session(client_session_id)
                else:
                    survey_name = control_message.get("survey_name")
                    user_id = control_message.get("user_id")
                    session_manager.start_new_session(client_session_id, survey_name, user_id)
                
                await websocket.send_json({"type": "session_started", "session_id": client_session_id})

            elif msg_type == "chunk":
                # Logic to handle incoming video/metadata chunks
                client_chunk_id = control_message.get("client_chunk_id")
                chunk_index = control_message.get("chunk_index")
                metadata = control_message.get("metadata", {})
                survey_name = control_message.get("survey_name")
                user_id = control_message.get("user_id")
                
                try:
                    video_data = await websocket.receive_bytes()
                except RuntimeError:
                    print(f"RuntimeError on receive_bytes from {websocket.client}, likely disconnect.")
                    break
                
                # Pass survey_name and user_id to enable on-the-fly session creation
                if session_manager.add_chunk_to_session(client_session_id, chunk_index, metadata, video_data, survey_name, user_id):
                    await websocket.send_json({
                        "type": "ack", "session_id": client_session_id, "client_chunk_id": client_chunk_id
                    })
                else:
                    # Session not found or write error
                    await websocket.send_json({
                        "type": "error", "session_id": client_session_id, "client_chunk_id": client_chunk_id, "message": "Session not found or failed to write chunk."
                    })

            elif msg_type == "stop_session":
                # Acknowledges that the client has stopped sending chunks
                print(f"Client reported stop for session '{client_session_id}'. Awaiting finalize_session.")
                await websocket.send_json({"type": "stop_ack", "session_id": client_session_id})
            
            elif msg_type == "finalize_session":
                # Finalizes the session, runs post-processing, and cleans up
                session, _ = session_manager.finalize_session_files(client_session_id)

                if session:
                    # Call the reusable post-processing function
                    post_process_session(session['survey_name'])
                    
                    # Clean up the in-memory session object
                    session_manager.remove_session(client_session_id)
                    print(f"Session '{session['survey_name']}' fully processed and memory cleared.")
                    await websocket.send_json({"type": "session_finalized", "session_id": client_session_id})
                else:
                    await websocket.send_json({"type": "error", "session_id": client_session_id, "message": "Session not found for finalization."})

    except WebSocketDisconnect:
        print(f"Client {websocket.client} disconnected. Session '{current_session_id}' remains in memory.")
    except Exception as e:
        print(f"Unhandled exception in WebSocket handler for session '{current_session_id}': {e}")
        traceback.print_exc()
        try:
            await websocket.send_json({"type": "error", "message": f"Server internal error: {e}"})
        except RuntimeError:
            pass # Client is already gone
