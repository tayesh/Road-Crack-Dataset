# `Home.jsx` Documentation

This document provides a line-by-line explanation of the `Home.jsx` component, which serves as the main user interface for the Offline-First Drive Recorder application.

## Overview

`Home.jsx` is the central hub of the application. It integrates various custom hooks to manage state, handle user interactions, and orchestrate the entire process of video recording, local storage, and server upload.

---

## Code Explanation

### 1. Imports

```javascript
import React, { useRef, useState, useEffect, useCallback } from 'react';

// --- Hooks ---
import { useIndexedDB } from '../../hooks/useIndexedDB';
import { useWebSocket } from '../../hooks/useWebSocket';
import { useUploadQueue } from '../../hooks/useUploadQueue';
import { useRecordingSession } from '../../hooks/useRecordingSession';
import { useUserId } from '../../hooks/useUserId';
import SessionsModal from '../SessionsModal';
```
- **React:** Imports the core React library and several essential hooks (`useRef`, `useState`, `useEffect`, `useCallback`) for managing component state, side effects, and performance optimizations.
- **Custom Hooks:** Imports all the custom hooks that encapsulate the application's core logic:
    - `useIndexedDB`: Manages the browser's local database for storing session and video data offline.
    - `useWebSocket`: Handles the persistent WebSocket connection to the backend server.
    - `useUploadQueue`: Manages the queue and logic for uploading video chunks from IndexedDB to the server.
    - `useRecordingSession`: Contains the logic for capturing video and GPS data.
    - `useUserId`: Manages a persistent, unique identifier for the user's browser.
- **`SessionsModal`:** Imports the modal component used to display sessions processed and stored on the server.

### 2. Constants and Component Definition

```javascript
const WEBSOCKET_URL = 'wss://delitescent-cheery-amos.ngrok-free.dev/ws';

const Home = () => {
  // ... component logic
};
```
- **`WEBSOCKET_URL`:** A constant holding the URL for the backend WebSocket endpoint. This is the server address that the application will connect to for real-time communication.
- **`Home`:** The main functional component for the application's UI.

### 3. State Management

```javascript
  // --- Global UI States ---
  const [allRecordingSessions, setAllRecordingSessions] = useState([]);
  const [uploadComplete, setUploadComplete] = useState(false);
  const [isSessionsModalOpen, setIsSessionsModalOpen] = useState(false);
```
- **`allRecordingSessions`:** A state variable that holds an array of all recording sessions currently stored in the local IndexedDB. This is used to render the "Local Recording Sessions" table.
- **`uploadComplete`:** A boolean state that, when `true`, displays a success notification to the user after a session is fully uploaded and finalized on the server.
- **`isSessionsModalOpen`:** A boolean state that controls the visibility of the `SessionsModal` component.

### 4. Hook Initialization

This section is critical as it wires all the different logical units (hooks) together.

```javascript
  // --- Custom Hooks ---
  const userId = useUserId();
  const { isDbReady, ... } = useIndexedDB();
```
- **`useUserId`:** This hook is called to get a unique, persistent ID for the current user/browser.
- **`useIndexedDB`:** Initializes the IndexedDB hook. `isDbReady` is a key boolean that signals when the database is ready to be used, which unlocks most of the app's functionality. Other destructured functions (`getAllSessions`, `deleteSession`, etc.) are methods to interact with the local database.

#### Hooks Initialization (Handling Circular Dependencies)

The hooks in this application depend on each other (e.g., the recording hook needs a function from the WebSocket hook, and the WebSocket hook needs a function from the upload hook). To solve this "chicken-and-egg" problem, the initialization is done in a specific order using `useRef` as placeholders.

```javascript
  // 1. Refs and state for child hooks
  const videoRef = useRef(null);
  const [isAskingForSurveyName, setIsAskingForSurveyName] = useState(false);
  const [surveyNameInput, setSurveyNameInput] = useState('');
  const webSocketMessageHandlerRef = useRef();
```
- **`videoRef`:** A React ref that is attached to the `<video>` element to control it programmatically (e.g., to show the camera preview).
- **`isAskingForSurveyName`, `surveyNameInput`:** State variables to manage the UI for when the app prompts the user to enter a name for the recording session.
- **`webSocketMessageHandlerRef`:** A ref that will hold a reference to the function that processes incoming WebSocket messages. It's used as a placeholder to break a dependency cycle.

```javascript
  // 2. Call useWebSocket...
  const { webSocketStatus, sendJsonMessage, sendBinaryMessage } = useWebSocket(...);
```
- The WebSocket hook is initialized first. It immediately provides the `sendJsonMessage` and `sendBinaryMessage` functions, which other hooks need. It's given a temporary message handler that points to the (currently empty) ref.

```javascript
  // 3. Define a placeholder for manualUploadTrigger...
  const manualUploadTriggerRef = useRef(() => {});
```
- Another ref is created to act as a placeholder for the `manualUploadTrigger` function, which the recording session hook needs.

```javascript
  // 4. Call useRecordingSession...
  const { isRecording, ... } = useRecordingSession(...);
```
- Now, the recording session hook can be initialized. It receives the WebSocket sender functions and the placeholder upload trigger. It provides key state and functions related to recording, like `isRecording`, `startRecording`, and `stopRecording`.

```javascript
  // 5. Call useUploadQueue...
  const { isUploaderActive, processWebSocketMessage, manualUploadTrigger } = useUploadQueue(...);
```
- The upload queue hook is initialized next. It receives the WebSocket sender functions and provides the *real* `processWebSocketMessage` and `manualUploadTrigger` functions.

```javascript
  // 6. Create the real WebSocket message handler...
  const handleWebSocketMessage = useCallback((event) => { ... });
```
- With the real `processWebSocketMessage` function now available from `useUploadQueue`, the actual message handler is created.

```javascript
  // 7. Update the refs with the real functions...
  useEffect(() => {
    webSocketMessageHandlerRef.current = handleWebSocketMessage;
    manualUploadTriggerRef.current = manualUploadTrigger;
  }, [handleWebSocketMessage, manualUploadTrigger]);
```
- Finally, a `useEffect` hook updates the placeholder refs with the real functions (`handleWebSocketMessage`, `manualUploadTrigger`). Now all the hooks are fully interconnected and functional.

### 5. `useEffect` Hooks for Component Lifecycle

```javascript
  // --- Load all sessions every 2s ---
  useEffect(() => {
    if (isDbReady) {
      const interval = setInterval(async () => {
        setAllRecordingSessions(await getAllSessions());
      }, 2000);
      return () => clearInterval(interval);
    }
  }, [isDbReady, getAllSessions]);
```
- This effect runs when the database is ready (`isDbReady`). It sets up an interval that polls the local IndexedDB every 2 seconds to get the latest list of local sessions, ensuring the UI stays up-to-date with any changes (e.g., upload progress).

```javascript
  // --- Device enumeration on mount ---
  useEffect(() => {
    if (videoDevices.length === 0) {
      getDevices();
    }
  }, [getDevices, videoDevices.length]);
```
- This effect runs once when the component mounts. It calls `getDevices()` (from the `useRecordingSession` hook) to populate the list of available cameras for the dropdown menu.

### 6. UI Action Handlers

```javascript
  const handleManualUpload = useCallback(async (sessionId) => { ... });
  const handleDeleteSession = useCallback(async (sessionId) => { ... });
  const handleClearAllSessions = useCallback(async () => { ... });
```
- These are memoized callback functions that are passed to the UI buttons in the "Local Recording Sessions" table. They handle triggering a manual upload for a specific session, deleting a single session, and clearing all local data, respectively. They include `window.confirm` prompts to prevent accidental data loss.

### 7. Helper Functions

```javascript
  const getWebSocketStatusColor = () => { ... };
  const getSessionStatusColor = (status) => { ... };
  const formatDuration = (ms) => { ... };
```
- These are simple utility functions used for rendering. They take a status or value and return a corresponding CSS class name or a formatted string, helping to keep the JSX rendering logic clean.

### 8. JSX Rendering

The `return` statement contains the JSX code that defines the component's HTML structure.

- **`renderPreRecordingControls()`:** This function conditionally renders the controls shown to the user *before* a recording starts.
    - If the DB is not ready, it shows an "Initializing" message.
    - If the user has clicked "Start Recording," it shows the "Enter Survey Name" input field.
    - Otherwise, it shows the camera selection dropdown and the main "Start Recording" button.
- **Main Structure:** The component renders the main title, the `<video>` element for the camera preview, and the recording controls.
- **Status Sections:** It includes sections for:
    - **Upload Notification:** A success message shown when `uploadComplete` is true.
    - **Status Indicators:** A dashboard showing the status of Recording, Server Connection, local chunk count, and the Uploader.
    - **GPS Status:** A section to display the current GPS coordinates, speed, and heading, or an error if GPS is unavailable.
- **Local Recording Sessions Table:**
    - This section displays a table of all the sessions stored locally in IndexedDB (`allRecordingSessions` state).
    - It includes buttons to "View Server Sessions" (which opens the `SessionsModal`) and "Clear All Local" data.
    - The table maps over the `allRecordingSessions` array, rendering a row for each session with its name, status, upload progress, duration, and available actions ("Upload" or "Delete").
- **`SessionsModal`:**
    - The modal component is rendered at the end. Its visibility is controlled by the `isSessionsModalOpen` state, and it is passed the `userId` so it can fetch the correct sessions from the server.
