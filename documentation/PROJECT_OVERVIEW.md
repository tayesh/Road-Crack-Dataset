# Project Documentation: Offline-First Drive Recorder

This document provides a high-level overview of the application's architecture, data flow, and operational constraints.

## Overall Data Flow

This application is designed as an **offline-first** system. This means its primary goal is to reliably capture data on the client-side, even with an unstable or non-existent internet connection. The data is synchronized with the backend server whenever a connection becomes available.

The flow is divided into three main stages:

**1. Client-Side Capture & Storage (Offline Phase):**
-   The user starts a recording session in the browser.
-   A new session is immediately created in the browser's **IndexedDB** (a local, persistent database) with a `RECORDING` status.
-   The browser's `MediaRecorder` API captures video and audio, creating a 1-second data chunk every second.
-   Simultaneously, the `Geolocation` API tracks the user's GPS coordinates.
-   Each 1-second video chunk is combined with its corresponding GPS metadata and saved as a single "chunk" record in IndexedDB with a `QUEUED` status.
-   This process continues entirely offline. The user can start/stop recordings, and all data will be safely queued in the browser's database.

**2. Client-to-Server Synchronization (Online Phase):**
-   A background process on the client continuously monitors the **WebSocket** connection status and the IndexedDB queue.
-   When the WebSocket is connected, the uploader picks a `QUEUED` chunk from IndexedDB.
-   The uploader sends the chunk to the backend via a two-part message: first, a JSON message with metadata (session ID, chunk index, etc.), followed immediately by the binary video data.
-   The backend saves the data and sends back an acknowledgment message (`ack`).
-   Upon receiving the `ack`, the client **deletes** the chunk from its local IndexedDB to free up space.
-   This process repeats until the queue is empty.

**3. Backend Processing & Finalization:**
-   On the backend, the incoming video data is appended to a `.webm` file, and the metadata is stored in memory.
-   Once the client has sent all chunks for a session, it sends a `finalize_session` message.
-   Upon receiving this message, the backend performs the final post-processing pipeline:
    1.  It writes all the collected metadata into a `.json` file.
    2.  It reads this `.json` file to generate a time-stamped subtitle file (`.srt`).
    3.  It uses **FFmpeg** to merge the raw `.webm` video and the new `.srt` subtitles into a final, single `.mkv` video file.
    4.  The temporary `.srt` file is deleted.
-   The final `.mkv` file is now available for download via the HTTP `/download` endpoint.

---

## Data Flow Diagram

This diagram illustrates the sequence of interactions between the user, the frontend React application, and the backend Python server.

```mermaid
sequenceDiagram
    participant User
    participant Frontend (React App)
    participant Backend (Python Server)

    User->>Frontend: Clicks 'Start Recording'
    Frontend->>Frontend: Creates session in IndexedDB (status: RECORDING)
    Frontend->>Backend: WebSocket: send('start_session')
    Backend->>Frontend: WebSocket: send('session_started')
    
    loop Recording & Chunking
        Frontend->>Frontend: Captures 1s video & GPS
        Frontend->>Frontend: Saves chunk to IndexedDB (status: QUEUED)
    end

    loop Background Upload (if connected)
        Frontend->>Frontend: Gets next 'QUEUED' chunk from DB
        Frontend->>Frontend: Updates chunk status to 'UPLOADING'
        Frontend->>Backend: WebSocket: send('chunk' metadata)
        Frontend->>Backend: WebSocket: send(binary video data)
        Backend->>Backend: Appends data to .webm file
        Backend->>Frontend: WebSocket: send('ack')
        Frontend->>Frontend: Deletes chunk from IndexedDB
    end

    User->>Frontend: Clicks 'Stop Recording'
    Frontend->>Frontend: Updates session in IndexedDB (status: PENDING_UPLOAD)
    Frontend->>Backend: WebSocket: send('stop_session')
    Note over Frontend,Backend: Upload queue continues until empty...

    alt All Chunks Uploaded
        Frontend->>Backend: WebSocket: send('finalize_session')
        Backend->>Backend: 1. Writes final .json metadata
        Backend->>Backend: 2. Generates temp .srt from .json
        Backend->>Backend: 3. Runs FFmpeg to merge .webm + .srt -> .mkv
        Backend->>Backend: 4. Deletes temp .srt file
        Backend->>Frontend: WebSocket: send('session_finalized')
        Frontend->>Frontend: Updates session in DB (status: UPLOADED)
    end

    User->>Frontend: Clicks 'View Server Sessions'
    Frontend->>Backend: HTTP GET /sessions
    Backend->>Frontend: Returns list of sessions and their status
    
    alt User Clicks 'Reprocess'
        User->>Frontend: Clicks 'Process MKV' button
        Frontend->>Backend: HTTP POST /reprocess
        Backend->>Backend: Re-runs FFmpeg pipeline
        Backend->>Frontend: Returns success/failure
        Frontend->>Frontend: Triggers automatic download of new MKV
    end
```

---

## Constraints and Limitations

This application, while functional, has several important constraints to be aware of before use in a production environment.

-   **No Real Authentication:** The system uses a browser's `localStorage` to assign a persistent ID. This identifies a browser, not a user. It is not secure and should not be used for sensitive data, as there is no login/password mechanism.

-   **FFmpeg Dependency:** The backend **must** have the `ffmpeg` command-line tool installed and accessible in the system's PATH. Without `ffmpeg`, the final video processing will fail.

-   **Browser API Compatibility:** The application relies heavily on modern browser APIs, including `IndexedDB`, `MediaRecorder`, `WebSocket`, and `Geolocation`. It will not work in older browsers that do not support these features.

-   **`ngrok` for Development:** The current setup uses `ngrok` to expose the local backend to the deployed frontend. This is intended for development and testing only. The free tier of `ngrok` has usage limits and non-permanent URLs. For a production deployment, the backend must be hosted on a proper cloud service (like Render, Heroku, AWS, etc.).

-   **Browser Storage Limits:** IndexedDB has a storage limit which varies by browser and available disk space (often a quota based on total disk size). Very long recording sessions could potentially exceed this limit, causing recording to fail.

-   **No True Live Streaming:** This is not a live-streaming application. It records data locally and uploads it in the background. There will always be a delay between recording and server-side availability.
