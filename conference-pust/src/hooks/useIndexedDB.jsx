import { useRef, useEffect, useState, useCallback } from 'react';

// --- Configuration ---
const DB_NAME = 'OfflineDriveRecorderDB';
const SESSIONS_STORE = 'recording_sessions';
const CHUNKS_STORE = 'video_chunks_queue';
const UPLOAD_RETRY_DELAY_MS = 3000; // Delay before retrying a FAILED chunk
const MAX_CHUNK_RETRIES = 5; // Max retries before marking a chunk as permanently FAILED

/**
 * useIndexedDB Hook
 * Manages IndexedDB operations for recording sessions and video chunks.
 * Provides methods to interact with the 'recording_sessions' and 'video_chunks_queue' object stores.
 */
export const useIndexedDB = () => {
  const dbRef = useRef(null); // useRef to hold the IndexedDB instance
  const [isDbReady, setIsDbReady] = useState(false);

  // --- IndexedDB Initialization ---
  const initDb = useCallback(async () => {
    return new Promise((resolve, reject) => {
      if (dbRef.current) {
          resolve(dbRef.current);
          return;
      }
      
      const request = indexedDB.open(DB_NAME, 4); // Keep version at 4

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        const tx = event.target.transaction;

        // --- Sessions Store ---
        if (!db.objectStoreNames.contains(SESSIONS_STORE)) {
            db.createObjectStore(SESSIONS_STORE, { keyPath: 'id' });
        }

        // --- Chunks Store (Idempotent creation) ---
        let chunkStore;
        if (!db.objectStoreNames.contains(CHUNKS_STORE)) {
            chunkStore = db.createObjectStore(CHUNKS_STORE, { keyPath: 'id', autoIncrement: true });
        } else {
            chunkStore = tx.objectStore(CHUNKS_STORE);
        }

        // --- Indexes for Chunks Store (Idempotent creation) ---
        if (!chunkStore.indexNames.contains('sessionId')) {
            chunkStore.createIndex('sessionId', 'sessionId', { unique: false });
        }
        if (!chunkStore.indexNames.contains('status')) {
            chunkStore.createIndex('status', 'status', { unique: false });
        }
        if (!chunkStore.indexNames.contains('sessionId_status')) {
            chunkStore.createIndex('sessionId_status', ['sessionId', 'status'], { unique: false });
        }
      };
      
      request.onsuccess = (event) => {
        dbRef.current = event.target.result;
        setIsDbReady(true); // Signal that the DB is ready
        console.log("IndexedDB initialized successfully.");
        resolve(dbRef.current);
      };

      request.onerror = (event) => {
        console.error("IndexedDB error:", event.target.error);
        reject(event.target.error);
      };
    });
  }, []);

  // Ensure DB is initialized when the hook is used
  useEffect(() => {
    initDb();
  }, [initDb]);

  // --- Common Transaction Helper ---
  const performTransaction = useCallback(async (storeName, mode, operation) => {
    if (!dbRef.current) {
      console.error("IndexedDB not initialized.");
      throw new Error("IndexedDB not initialized.");
    }
    const tx = dbRef.current.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    
    return new Promise((resolve, reject) => {
      const req = operation(store); // Perform the requested operation
      if (req instanceof IDBRequest) { // Check if operation returned a request
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } else { // For operations like store.delete(key), which return void
        resolve(); 
      }
      tx.oncomplete = () => resolve(tx.db.result); // Resolve with a dummy result on complete for some ops
      tx.onerror = () => reject(tx.error);
    });
  }, []);

  // --- Session Operations ---
  const addSession = useCallback(async (session) => {
    return performTransaction(SESSIONS_STORE, 'readwrite', (store) => store.add(session));
  }, [performTransaction]);

  const getSession = useCallback(async (sessionId) => {
    return performTransaction(SESSIONS_STORE, 'readonly', (store) => store.get(sessionId));
  }, [performTransaction]);

  const getAllSessions = useCallback(async () => {
    return performTransaction(SESSIONS_STORE, 'readonly', (store) => store.getAll());
  }, [performTransaction]);

  const updateSession = useCallback(async (session) => {
    return performTransaction(SESSIONS_STORE, 'readwrite', (store) => store.put(session));
  }, [performTransaction]);

  const deleteSession = useCallback(async (sessionId) => {
    if (!dbRef.current) throw new Error("IndexedDB not initialized.");
    
    // Use a single transaction for atomicity
    const tx = dbRef.current.transaction([SESSIONS_STORE, CHUNKS_STORE], 'readwrite');
    const chunkStore = tx.objectStore(CHUNKS_STORE);
    const sessionStore = tx.objectStore(SESSIONS_STORE);
    const chunkIndex = chunkStore.index('sessionId');

    return new Promise((resolve, reject) => {
        // Step 1: Delete all associated chunks
        const deleteRequest = chunkIndex.openCursor(IDBKeyRange.only(sessionId));
        deleteRequest.onsuccess = (event) => {
            const cursor = event.target.result;
            if (cursor) {
                cursor.delete();
                cursor.continue();
            } else {
                // Step 2: Once all chunks are deleted, delete the session
                sessionStore.delete(sessionId);
            }
        };

        tx.oncomplete = () => resolve();
        tx.onerror = (e) => reject(e.target.error);
    });
  }, []);

  const deleteAllSessions = useCallback(async () => {
    if (!dbRef.current) throw new Error("IndexedDB not initialized.");
    
    const tx = dbRef.current.transaction([SESSIONS_STORE, CHUNKS_STORE], 'readwrite');
    const sessionStore = tx.objectStore(SESSIONS_STORE);
    const chunkStore = tx.objectStore(CHUNKS_STORE);

    return new Promise((resolve, reject) => {
      sessionStore.clear();
      chunkStore.clear();

      tx.oncomplete = () => resolve();
      tx.onerror = (e) => reject(e.target.error);
    });
  }, []);

  // --- Chunk Operations ---
  const addChunk = useCallback(async (chunk) => {
    return performTransaction(CHUNKS_STORE, 'readwrite', (store) => store.add(chunk));
  }, [performTransaction]);

  const getNextChunkForUpload = useCallback(async (targetSessionId = null) => {
      if (!dbRef.current) return null;
      const tx = dbRef.current.transaction([CHUNKS_STORE], 'readonly');
      const store = tx.objectStore(CHUNKS_STORE);
      
      let cursorRequest;

      const FAILED_UPPER_BOUND = 'FAILED\xff'; 

      if (targetSessionId) {
          const sessionIdStatusIndex = store.index('sessionId_status');
          cursorRequest = sessionIdStatusIndex.openCursor(IDBKeyRange.bound([targetSessionId, 'FAILED'], [targetSessionId, 'QUEUED\xff']));
      } else {
          const statusIndex = store.index('status');
          cursorRequest = statusIndex.openCursor(IDBKeyRange.bound('FAILED', 'QUEUED\xff'));
      }
      
      return new Promise((resolve, reject) => {
          cursorRequest.onsuccess = e => {
              const cursor = e.target.result;
              if (cursor) {
                  const chunk = cursor.value;
                  if (chunk.status === 'QUEUED' || 
                     (chunk.status === 'FAILED' && chunk.retryCount < MAX_CHUNK_RETRIES && 
                      (!chunk.lastAttemptTime || (Date.now() - chunk.lastAttemptTime) > UPLOAD_RETRY_DELAY_MS))) {
                      resolve(chunk);
                      return;
                  }
                  cursor.continue();
              } else {
                  resolve(null);
              }
          };
          cursorRequest.onerror = e => reject(e.target.error);
      });
  }, []);

  const updateChunkStatus = useCallback(async (chunkId, status, lastAttemptTime = null, retryCount = null) => {
    if (!dbRef.current) throw new Error("DB not initialized.");
    const tx = dbRef.current.transaction([CHUNKS_STORE], 'readwrite');
    const store = tx.objectStore(CHUNKS_STORE);
    const request = store.get(chunkId);
    return new Promise((resolve, reject) => {
      request.onsuccess = () => {
        const chunk = request.result;
        if (chunk) {
          chunk.status = status;
          if (lastAttemptTime !== null) chunk.lastAttemptTime = lastAttemptTime;
          if (retryCount !== null) chunk.retryCount = retryCount;
          store.put(chunk);
          resolve();
        } else {
          reject(new Error("Chunk not found."));
        }
      };
      request.onerror = (e) => reject(e.target.error);
    });
  }, []);

  const deleteChunk = useCallback(async (chunkId) => {
    return performTransaction(CHUNKS_STORE, 'readwrite', (store) => store.delete(chunkId));
  }, [performTransaction]);

  const getChunksCount = useCallback(async (sessionId = null, status = null) => {
    if (!dbRef.current) return 0;
    const tx = dbRef.current.transaction([CHUNKS_STORE], 'readonly');
    const store = tx.objectStore(CHUNKS_STORE);
    
    return new Promise((resolve, reject) => {
        let request;
        if (sessionId && status) {
            const sessionIdStatusIndex = store.index('sessionId_status');
            request = sessionIdStatusIndex.count(IDBKeyRange.only([sessionId, status]));
        } else if (sessionId) {
            const sessionIdIndex = store.index('sessionId');
            request = sessionIdIndex.count(IDBKeyRange.only(sessionId)); 
        } else if (status) {
            const statusIndex = store.index('status');
            request = statusIndex.count(IDBKeyRange.only(status)); 
        } else {
            request = store.count(); // Total count
        }

        request.onsuccess = () => resolve(request.result);
        request.onerror = e => reject(e.target.error);
    });
  }, []);

  return {
    isDbReady,
    addSession,
    getSession,
    getAllSessions,
    updateSession,
    deleteSession,
    deleteAllSessions,
    addChunk,
    getNextChunkForUpload,
    updateChunkStatus,
    deleteChunk,
    getChunksCount,
  };
};