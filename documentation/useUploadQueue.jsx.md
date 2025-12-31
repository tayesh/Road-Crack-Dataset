# `useUploadQueue.jsx` Documentation

This document provides a line-by-line explanation of the `useUploadQueue.jsx` custom React hook.

## Overview

The `useUploadQueue` hook is the engine that drives the data synchronization between the client and the server. It operates in the background, ensuring that video and metadata chunks saved in the local IndexedDB are reliably uploaded to the backend.

Its core responsibilities include:
-   Periodically checking for chunks that need to be uploaded.
-   Implementing a locking mechanism to ensure only one chunk is uploaded at a time.
-   Sending chunk data (metadata and binary video) over the WebSocket connection.
-   Processing acknowledgment (`ack`) and error messages from the server.
-   Updating the status of chunks and sessions in IndexedDB based on server responses.
-   Triggering the final "session finalization" step once all chunks for a session are uploaded.

---

## Code Explanation

### 1. Imports and Configuration

```javascript
import { useRef, useState, useEffect, useCallback } from 'react';
import { useIndexedDB } from './useIndexedDB';

const MAX_CHUNK_RETRIES = 5;
```
- **Imports:** Core React hooks and the `useIndexedDB` hook, which is essential for reading and updating the upload queue.
- **`MAX_CHUNK_RETRIES`:** A constant defining how many times the uploader should retry a chunk that has failed before giving up on it permanently.

### 2. Hook Definition and Initialization

```javascript
export const useUploadQueue = (wsSenders, currentRecordingSessionIdRef, setUploadCompleteNotification, webSocketStatus) => {
  const { sendJsonMessage, sendBinaryMessage, userId } = wsSenders;
  const { ... } = useIndexedDB();

  const [isUploaderActive, setIsUploaderActive] = useState(false);
  const isUploadingChunkRef = useRef(false);
};
```
- **Parameters:** The hook receives functions and state from other hooks to coordinate its work.
    - `wsSenders`: Functions for sending data over the WebSocket.
    - `currentRecordingSessionIdRef`: A ref to the ID of the session currently being recorded.
    - `setUploadCompleteNotification`: A function to trigger a UI notification.
    - `webSocketStatus`: The current status of the WebSocket connection.
- **`isUploaderActive`:** A state variable used to indicate in the UI whether the uploader is currently active.
- **`isUploadingChunkRef`:** A critical ref used as a **lock**. It prevents the uploader from trying to send multiple chunks at the same time, which could lead to data corruption or race conditions.

### 3. Core Upload Logic (`tryUpload`)

This is the main function that performs the upload of a single chunk.

```javascript
  const tryUpload = useCallback(async (manualSessionId = null) => {
    // 1. Check lock and WebSocket connection
    if (isUploadingChunkRef.current) return;
    if (webSocketStatus !== 'Connected') return;

    // 2. Set lock and state
    setIsUploaderActive(true);
    isUploadingChunkRef.current = true;
    
    // 3. Get the next available chunk from IndexedDB
    const chunk = await getNextChunkForUpload(manualSessionId);

    if (!chunk) {
      // No work to do, release lock and return
      isUploadingChunkRef.current = false;
      setIsUploaderActive(false);
      return;
    }
    
    // 4. Update chunk status to 'UPLOADING'
    await updateChunkStatus(chunk.id, 'UPLOADING', Date.now(), chunk.retryCount + 1);

    // 5. Construct the control message
    const controlMessage = { /* ...metadata, session_id, etc... */ };
    
    // 6. Send data over WebSocket
    try {
        const jsonSent = sendJsonMessage(controlMessage);
        const binarySent = sendBinaryMessage(chunk.videoBlob);
        if (!jsonSent || !binarySent) throw new Error("WebSocket send failed.");
    } catch (error) {
        // 7. Handle send failure
        await updateChunkStatus(chunk.id, 'FAILED', Date.now(), chunk.retryCount + 1);
        isUploadingChunkRef.current = false; // Release lock
    }
  }, [/* ...dependencies... */]);
```
1.  **Check Guards:** It first checks if another upload is already in progress (`isUploadingChunkRef`) or if the WebSocket is not connected. If either is true, it exits immediately.
2.  **Acquire Lock:** It sets the `isUploadingChunkRef` lock to `true` to prevent other calls to `tryUpload` from running.
3.  **Get Chunk:** It calls `getNextChunkForUpload()` from the `useIndexedDB` hook to find a piece of work.
4.  **Update Status:** It immediately marks the chunk as `'UPLOADING'` in the database. This prevents other workers from picking up the same chunk.
5.  **Prepare Message:** It constructs the JSON control message that will be sent to the server right before the binary data.
6.  **Send Data:** It sends the JSON message and then the binary video data (`videoBlob`).
7.  **Handle Failure:** If the send operation fails (e.g., the WebSocket disconnects at that exact moment), it catches the error, marks the chunk as `'FAILED'` in the database, and releases the lock. The chunk will be picked up again for a retry later.

### 4. Server Message Processing (`processWebSocketMessage`)

This function acts as a router for all incoming messages from the WebSocket server. The parent component (`Home.jsx`) passes the messages to this function.

```javascript
  const processWebSocketMessage = useCallback(async (msg) => {
    // ...
  }, [/* ...dependencies... */]);
```

- **`if (msg.type === 'ack')`:** This is the most important handler.
    - When the server acknowledges receipt of a chunk (`ack`), this block is executed.
    - **`await deleteChunk(acknowledgedChunkId)`:** The chunk is deleted from the local IndexedDB, as it is now safely on the server.
    - **Update Session Progress:** It increments the `uploadedChunks` count on the parent session object.
    - **Check for Finalization:** After updating the count, it checks if all chunks for that session have been uploaded. If they have, AND if the session is not the one currently being recorded, it sends the `finalize_session` message to the server, telling it to start post-processing.
    - **Release Lock & Continue:** It releases the upload lock (`isUploadingChunkRef.current = false`) and immediately calls `tryUpload()` again to start sending the next chunk without delay.

- **`if (msg.type === 'session_finalized')`:**
    - When the server confirms that post-processing is complete, this block runs.
    - It updates the session status in IndexedDB to `'UPLOADED'`.
    - It triggers the "Upload Complete!" notification in the UI.

- **`if (msg.type === 'error')`:**
    - If the server sends an error message related to a specific chunk, this block marks that chunk as `'FAILED'` in IndexedDB so it can be retried later. It then releases the lock and tries to upload the next chunk.

### 5. Background Polling (`useEffect`)

```javascript
  useEffect(() => {
    const uploadPollingInterval = setInterval(() => {
        requestAnimationFrame(() => tryUpload());
    }, 1000); 

    return () => clearInterval(uploadPollingInterval);
  }, [tryUpload]);
```
- This `useEffect` hook sets up an interval that calls `tryUpload` every 1 second.
- This polling mechanism ensures that even if the uploader stops (e.g., due to network loss), it will periodically try to restart itself. It acts as a safety net to keep the upload queue moving whenever possible.
- The `requestAnimationFrame` is used to ensure the upload logic runs efficiently without blocking the UI thread.

### 6. Return Value

```javascript
  return {
    isUploaderActive,
    processWebSocketMessage,
    manualUploadTrigger,
  };
```
- The hook returns:
    - **`isUploaderActive`:** The boolean state for the UI.
    - **`processWebSocketMessage`:** The critical message-handling function, which is passed to the parent component's WebSocket handler.
    - **`manualUploadTrigger`:** A function that can be connected to a UI button to manually start the upload process for a specific session.
