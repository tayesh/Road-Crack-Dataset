# `useIndexedDB.jsx` Documentation

This document provides a line-by-line explanation of the `useIndexedDB.jsx` custom React hook.

## Overview

`useIndexedDB` is the foundational hook for the application's "offline-first" capability. It abstracts all interactions with the browser's IndexedDB, a low-level API for client-side storage of significant amounts of structured data.

This hook is responsible for:
-   Initializing the database and defining its schema (tables and indexes).
-   Providing a set of stable, asynchronous functions (a public API) for other hooks to interact with the database.
-   Handling all CRUD (Create, Read, Update, Delete) operations for both "sessions" and "chunks".
-   Encapsulating the complex, event-based nature of the IndexedDB API into modern, `async/await` Promise-based functions.

---

## Code Explanation

### 1. Imports and Configuration

```javascript
import { useRef, useEffect, useState, useCallback } from 'react';

// --- Configuration ---
const DB_NAME = 'OfflineDriveRecorderDB';
const SESSIONS_STORE = 'recording_sessions';
const CHUNKS_STORE = 'video_chunks_queue';
const UPLOAD_RETRY_DELAY_MS = 3000;
const MAX_CHUNK_RETRIES = 5;
```
- **Imports:** Core React hooks for managing state, refs, and memoized callbacks.
- **Configuration Constants:**
    - `DB_NAME`: The name of the database.
    - `SESSIONS_STORE`: The name of the "table" (Object Store) for storing session metadata.
    - `CHUNKS_STORE`: The name of the "table" for storing individual video and GPS data chunks.
    - `UPLOAD_RETRY_DELAY_MS`: The minimum time (3 seconds) to wait before retrying a chunk that failed to upload.
    - `MAX_CHUNK_RETRIES`: The maximum number of times the app will try to upload a single chunk before marking it as permanently failed.

### 2. Hook Definition and State

```javascript
export const useIndexedDB = () => {
  const dbRef = useRef(null);
  const [isDbReady, setIsDbReady] = useState(false);
  // ...
};
```
- **`dbRef`:** A ref to hold the database connection instance. Using a ref ensures the connection object persists across component re-renders without causing them.
- **`isDbReady`:** A crucial state variable that is `false` by default and set to `true` only after the database has been successfully initialized. Other parts of the application wait for this signal before attempting any DB operations.

### 3. Database Initialization (`initDb`)

```javascript
  const initDb = useCallback(async () => {
    return new Promise((resolve, reject) => {
      // ...
      const request = indexedDB.open(DB_NAME, 4);
```
- **`initDb`:** A memoized function that opens a connection to the IndexedDB database. It returns a Promise that resolves when the connection is successful.
- **`indexedDB.open(DB_NAME, 4)`:** This is the command to open the database. The number `4` is the **version** of the database schema. If this number is higher than the version of the database currently stored in the browser, the `onupgradeneeded` event will fire.

#### Schema Definition (`onupgradeneeded`)

```javascript
      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        // ... store and index creation ...
      };
```
- This event handler is the **only place where you can modify the database schema**. It runs if the user doesn't have the database yet, or if they have an older version.
- **`db.createObjectStore(...)`:** This is how "tables" are created.
    - `SESSIONS_STORE`: A store for session objects, using the session `id` as the unique key.
    - `CHUNKS_STORE`: A store for video chunks, using a unique, auto-incrementing `id` as the key.
- **`chunkStore.createIndex(...)`:** This creates indexes on the `CHUNKS_STORE`. Indexes are essential for performance, allowing for fast lookups of data without having to scan the entire table.
    - `'sessionId'`: Allows quickly finding all chunks belonging to a specific session.
    - `'status'`: Allows quickly finding all chunks with a certain status (e.g., `QUEUED`, `FAILED`).
    - `'sessionId_status'`: A compound index to efficiently find chunks of a specific session that also have a specific status.

#### Connection Success/Error

```javascript
      request.onsuccess = (event) => {
        dbRef.current = event.target.result;
        setIsDbReady(true); // <-- Signal that the DB is ready
        resolve(dbRef.current);
      };

      request.onerror = (event) => { ... };
```
- **`onsuccess`:** When the connection is successful, the database instance is stored in `dbRef`, and `isDbReady` is set to `true`.
- **`onerror`:** If the connection fails, an error is logged to the console.

### 4. Transaction Helper (`performTransaction`)

```javascript
  const performTransaction = useCallback(async (storeName, mode, operation) => {
    // ...
  });
```
- This is a generic helper function that encapsulates the verbose IndexedDB transaction pattern. It makes all the subsequent CRUD operations much cleaner and easier to write.
- It takes a `storeName` (which table to operate on), a `mode` (`readonly` or `readwrite`), and an `operation` function.
- It wraps the entire transaction in a `Promise`, converting the event-based API into an `async/await`-friendly one.

### 5. Public API Methods

The hook returns an object containing a set of functions that other hooks can call. All of these functions use the `performTransaction` helper for consistency and brevity.

#### Session Operations

- **`addSession(session)`:** Adds a new session object to the `SESSIONS_STORE`.
- **`getSession(sessionId)`:** Retrieves a single session object by its ID.
- **`getAllSessions()`:** Retrieves all session objects from the store.
- **`updateSession(session)`:** Updates an existing session object.
- **`deleteSession(sessionId)`:** Atomically deletes a session and all of its associated chunks from both stores.
- **`deleteAllSessions()`:** Clears all data from both the session and chunk stores.

#### Chunk Operations

- **`addChunk(chunk)`:** Adds a new video/GPS chunk object to the `CHUNKS_STORE`.
- **`getNextChunkForUpload(targetSessionId)`:** This is a complex and important read operation. It uses an index cursor to efficiently find the next chunk that is ready for upload. It prioritizes chunks from a specific session if `targetSessionId` is provided. It finds chunks that are either `QUEUED` or `FAILED` (and have not exceeded their retry limit).
- **`updateChunkStatus(chunkId, status, ...)`:** Updates the status of a specific chunk (e.g., from `QUEUED` to `UPLOADING`).
- **`deleteChunk(chunkId)`:** Deletes a single chunk from the store, typically after it has been successfully uploaded.
- **`getChunksCount(sessionId, status)`:** A utility function that uses indexes to efficiently count how many chunks match certain criteria (e.g., how many chunks are left to upload for a given session).

### 6. Return Value

```javascript
  return {
    isDbReady,
    addSession,
    // ... all other functions
  };
```
- The hook returns an object containing the `isDbReady` flag and all the public methods, making them available to any component or hook that uses `useIndexedDB`.
