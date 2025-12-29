import os
import json
import asyncio
import base64
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from datetime import datetime

app = FastAPI()

UPLOAD_DIR = "uploads"
METADATA_DIR = "metadata"
os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(METADATA_DIR, exist_ok=True)

chunk_counter = 0  # counter for chunks

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    global chunk_counter

    try:
        while True:
                        data = await websocket.receive_text()
                        msg = json.loads(data)
            
                        if msg.get("type") == "video_chunk":
                            chunk_counter += 1
                            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
                            video_filename = os.path.join(UPLOAD_DIR, f"chunk_{chunk_counter}_{timestamp}.webm")
                            metadata_filename = os.path.join(METADATA_DIR, f"chunk_{chunk_counter}_{timestamp}.json")
            
                            # Decode video blob
                            video_blob = base64.b64decode(msg["blob"])
            
                            # --- Logging ---
                            print("--- Received data ---")
                            print(f"Raw message (first 100 chars): {data[:100]}")
                            print(f"Parsed message type: {msg.get('type')}")
                            print(f"Decoded blob size: {len(video_blob)} bytes")
                            print(f"Saving to {video_filename}")
                            print("---------------------")
                            # --- End Logging ---
            
                            with open(video_filename, "wb") as f:
                                f.write(video_blob)

                            # Save metadata
                            with open(metadata_filename, "w") as f:
                                json.dump(msg["metadata"], f, indent=2)

                            await websocket.send_text(json.dumps({
                                "status": "ok",
                                "chunkId": chunk_counter
                            }))

                        elif msg.get("type") == "stop":
                            await websocket.send_text(json.dumps({"status": "recording_stopped"}))
                            break

    except WebSocketDisconnect:
        print("Client disconnected")
    except Exception as e:
        print("Error:", e)
        await websocket.close()

# Optional: function to assemble MKV later
def assemble_mkv(chunks_dir=UPLOAD_DIR, metadata_dir=METADATA_DIR, output="output.mkv"):
    """
    Use FFmpeg to:
    - Concatenate video chunks
    - Add subtitles or metadata track
    """
    pass

@app.get("/")
async def root():
    return {"status": "ok", "message": "Backend is running"}

