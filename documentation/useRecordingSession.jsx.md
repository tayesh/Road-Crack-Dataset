# `useRecordingSession.jsx` Documentation

This document provides a line-by-line explanation of the `useRecordingSession.jsx` custom React hook.

## Overview

The `useRecordingSession` hook is the heart of the data capture process. It orchestrates the browser's media and location APIs to record video, audio, and GPS data simultaneously.

Its primary responsibilities are:
-   Enumerating available cameras and managing camera selection.
-   Starting a recording session, which includes:
    -   Creating a session record in IndexedDB.
    -   Notifying the backend server via WebSocket.
    -   Accessing the camera and microphone to create a `MediaStream`.
    -   Starting GPS tracking.
-   Handling the incoming data from the `MediaRecorder`, chunking it, and saving it to IndexedDB.
-   Stopping the recording session and cleaning up all resources (camera, GPS, etc.).

---

## Code Explanation

### 1. Imports and Configuration

```javascript
import { useRef, useState, useEffect, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useIndexedDB } from './useIndexedDB';

const RECORDING_TIMESLICE_MS = 1000; // Record in 1-second chunks
```
- **Imports:** Core React hooks, a function to generate UUIDs for session IDs, and the `useIndexedDB` hook to interact with the local database.
- **`RECORDING_TIMESLICE_MS`:** A constant set to `1000`. This tells the `MediaRecorder` to fire its `ondataavailable` event every 1 second, effectively creating 1-second video chunks.

### 2. Hook Definition and Parameters

```javascript
export const useRecordingSession = (
  wsSenders, 
  tryUpload, 
  videoRef, 
  isAskingForSurveyName, 
  setIsAskingForSurveyName, 
  surveyNameInput, 
  setSurveyNameInput
) => {
  // ...
};
```
- This hook is complex and takes several arguments, mostly from its parent component (`Home.jsx`), to coordinate with other hooks and manage UI state.
- **`wsSenders`:** An object containing `{ sendJsonMessage, userId }` from the `useWebSocket` and `useUserId` hooks.
- **`tryUpload`:** A function from the `useUploadQueue` hook that pokes the uploader to check for new chunks.
- **`videoRef`:** A ref to the `<video>` element in the UI for displaying the camera preview.
- **Other params:** State variables and setters for managing the "Enter Survey Name" UI flow.

### 3. State and Refs

```javascript
  const { sendJsonMessage, userId } = wsSenders;
  const { addSession, ... } = useIndexedDB();

  // --- State Management ---
  const [isRecording, setIsRecording] = useState(false);
  const [currentLocation, setCurrentLocation] = useState(null);
  // ...and more state

  // --- Refs ---
  const geoWatchIdRef = useRef(null);
  const locationRef = useRef(null); 
  const currentRecordingSessionIdRef = useRef(null);
  // ...and more refs
```
- The hook first destructures the functions it needs from its props (`wsSenders`, `useIndexedDB`).
- **State Variables:** It defines several state variables to manage the UI, such as `isRecording` (to show/hide buttons), `currentLocation` (to display GPS data), `videoDevices` (to populate the camera dropdown), etc.
- **Refs:** It uses refs to hold instances of browser API objects (`recorderRef`, `streamRef`) and other values that don't need to trigger UI re-renders, such as the ID of the currently active recording session (`currentRecordingSessionIdRef`).

### 4. Device Enumeration (`getDevices`)

```javascript
  const getDevices = useCallback(async () => {
    try {
      // ... logic to get user media and enumerate devices ...
      const backCamera = videoDevs.find(d => d.label.toLowerCase().includes('back'));
      setSelectedDeviceId(backCamera ? backCamera.deviceId : videoDevs[0].deviceId);
      // ... stop temporary stream
    } catch (err) {
      // ... error handling
    }
  }, []);
```
- This function asks the user for camera/microphone permissions using `navigator.mediaDevices.getUserMedia`.
- If permission is granted, it then calls `navigator.mediaDevices.enumerateDevices` to get a list of all available media devices.
- It filters this list to find only video inputs (`videoinput`).
- It then attempts to intelligently pre-select the back camera of a mobile device by looking for "back" or "rear" in the device label. If not found, it defaults to the first camera in the list.
- Finally, it immediately stops the temporary stream used for getting permissions, as the real stream will be created when recording starts.

### 5. Starting a Recording (`startRecording`)

This is the most complex function in the hook.

```javascript
  const startRecording = useCallback(async () => {
    // 1. Input validation (camera selected, survey name entered, etc.)
    // ...

    try {
      // 2. Create a new session in IndexedDB
      const clientGeneratedSessionId = uuidv4();
      const newSession = { /* ...session data... */ };
      await addSession(newSession);
      currentRecordingSessionIdRef.current = clientGeneratedSessionId;
      
      // 3. Start GPS tracking
      geoWatchIdRef.current = navigator.geolocation.watchPosition(...);

      // 4. Get Media Stream from selected camera
      const stream = await navigator.mediaDevices.getUserMedia({ ... });
      videoRef.current.srcObject = stream;
      
      // 5. Notify the backend server
      if (sendJsonMessage) {
          sendJsonMessage({ type: 'start_session', ... });
      }

      // 6. Initialize and configure MediaRecorder
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm; codecs=vp9,opus' });
      recorderRef.current = recorder;

      // 7. Set up the ondataavailable event handler
      recorder.ondataavailable = async (event) => {
          // ... see next section ...
      };

      // 8. Start recording
      recorder.start(RECORDING_TIMESLICE_MS);
      setIsRecording(true);

    } catch (err) {
      // ... error handling and cleanup ...
    }
  }, [/* ...dependencies... */]);
```
- **`startRecording`** is a large, memoized `async` function that executes the entire startup sequence in order.
1.  **Validation:** It first checks that a camera is selected and a survey name has been provided.
2.  **Create Session:** It generates a unique ID (`uuidv4`) and creates a new session record in IndexedDB with a status of `'RECORDING'`.
3.  **Start GPS:** It starts `navigator.geolocation.watchPosition` to get continuous GPS updates.
4.  **Get Media:** It gets the actual `MediaStream` from the camera and microphone and pipes it to the `<video>` element for the user to see the preview.
5.  **Notify Server:** It sends a `start_session` message over the WebSocket to the backend.
6.  **Init `MediaRecorder`:** It creates the `MediaRecorder` instance, configured to record `webm` video with `vp9` video and `opus` audio codecs.
7.  **`ondataavailable` handler:** (See below).
8.  **Start:** It calls `recorder.start(1000)` to begin recording and generate data every 1 second. It sets the `isRecording` state to `true`, which updates the UI.

#### The `ondataavailable` Handler

This function is the core of the data-chunking process.

```javascript
      recorder.ondataavailable = async (event) => {
        if (event.data.size > 0 && currentRecordingSessionIdRef.current) {
          // Construct the chunk object with video, metadata, and GPS
          const chunkData = {
            sessionId: currentRecordingSessionIdRef.current,
            chunkIndex: chunkIndexRef.current++,
            videoBlob: event.data,
            metadata: { /* ...timestamp and GPS data... */ },
            status: 'QUEUED',
            // ...other retry info
          };
          // Save the chunk to IndexedDB
          await addChunk(chunkData); 

          // Update the session's total chunk count
          const session = await getSession(...);
          session.totalChunks++;
          await updateSession(session);
          
          // "Poke" the uploader to let it know there's new work to do
          requestAnimationFrame(tryUpload);
        }
      };
```
- This event fires every 1 second with a new chunk of video data.
- It constructs a `chunkData` object containing the session ID, a sequential chunk index, the video data itself (`event.data`), the current GPS coordinates, and an initial `status` of `'QUEUED'`.
- It saves this object to the `chunks` store in IndexedDB using `addChunk`.
- It updates the `totalChunks` count on the parent session object.
- Critically, it calls `requestAnimationFrame(tryUpload)`. This is a highly efficient way to signal the `useUploadQueue` hook that a new chunk is available and it should try to upload it if possible.

### 6. Stopping a Recording (`stopRecording`)

```javascript
  const stopRecording = useCallback(async () => {
    recorderRef.current?.stop();
    navigator.geolocation.clearWatch(geoWatchIdRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
    videoRef.current.srcObject = null;
    
    // Update the session status in IndexedDB
    const session = await getSession(...);
    // ... logic to determine if status should be PENDING_UPLOAD or PENDING_FINALIZATION ...
    await updateSession(session);

    // Send stop message to the server
    sendJsonMessage({ type: 'stop_session', ... });
    
    setIsRecording(false);
    currentRecordingSessionIdRef.current = null;
  }, [/* ...dependencies... */]);
```
- This function stops all data capture and cleans up resources.
- It stops the `MediaRecorder`, the GPS watch, and the camera/microphone tracks.
- It updates the session's status in IndexedDB. If all chunks have already been uploaded, the status becomes `PENDING_FINALIZATION`. If chunks are still waiting to be uploaded, it becomes `PENDING_UPLOAD`.
- It sends a `stop_session` message to the server to let it know no more chunks will be generated for this session.
- It resets the `isRecording` state to update the UI.

### 7. Return Value

The hook returns an object containing all the necessary state and functions for the `Home` component to use, such as `isRecording`, `startRecording`, `stopRecording`, the list of `videoDevices`, etc.
