import { useRef, useState, useEffect, useCallback } from 'react';
import { useIndexedDB } from './useIndexedDB'; // Assuming this is in the same hooks folder

const MAX_CHUNK_RETRIES = 5; // Define MAX_CHUNK_RETRIES for use in this file.

/**
 * useUploadQueue Hook
 * Manages the robust, offline-first chunk upload process using IndexedDB and WebSocket.
 * It polls for pending chunks, sends them, handles retries, and processes server ACKs.
 *
 * @param {object} wsSenders - Object containing sendJsonMessage and sendBinaryMessage from useWebSocket.
 * @param {string | null} currentRecordingSessionId - The ID of the session currently being recorded (from useRecordingSession).
 * @param {function} setUploadCompleteNotification - Callback to trigger UI notification for upload completion.
 */
export const useUploadQueue = (wsSenders, currentRecordingSessionIdRef, setUploadCompleteNotification, webSocketStatus) => {
  const { sendJsonMessage, sendBinaryMessage, userId } = wsSenders;
  const { 
    addChunk, getNextChunkForUpload, updateChunkStatus, deleteChunk, 
    getSession, updateSession, getChunksCount, getAllSessions 
  } = useIndexedDB();

  const [isUploaderActive, setIsUploaderActive] = useState(false);
  const isUploadingChunkRef = useRef(false); // Flag to prevent multiple concurrent chunk uploads

  // --- Core Logic: Uploader ---
  const tryUpload = useCallback(async (manualSessionId = null) => {
    if (isUploadingChunkRef.current) return; // Prevent concurrent uploads
    
    // Check WebSocket status. If not 'Connected', do not proceed.
    if (webSocketStatus !== 'Connected') {
        if (isUploaderActive) setIsUploaderActive(false); // Update state if it was active
        return;
    }

    setIsUploaderActive(true); // Mark uploader as potentially active
    isUploadingChunkRef.current = true; // Lock uploader
    
    const chunk = await getNextChunkForUpload(manualSessionId);

    if (!chunk) {
      // No chunks left to upload or none meeting retry criteria
      isUploadingChunkRef.current = false; // Release lock
      setIsUploaderActive(false); // Mark uploader inactive
      return;
    }
    
    // Update chunk status to UPLOADING in DB
    await updateChunkStatus(chunk.id, 'UPLOADING', Date.now(), chunk.retryCount + 1);

    // Get the corresponding session to include surveyName and userId
    const session = await getSession(chunk.sessionId);
    if (!session) {
        console.error(`Session ${chunk.sessionId} not found for chunk ${chunk.id}. Marking chunk as FAILED.`);
        await updateChunkStatus(chunk.id, 'FAILED', Date.now(), MAX_CHUNK_RETRIES); // Mark as permanently failed
        isUploadingChunkRef.current = false; // Release lock
        requestAnimationFrame(() => tryUpload(manualSessionId)); // Try next chunk
        return;
    }

    // Protocol: Send JSON metadata first, then the binary video data.
    const controlMessage = {
      type: 'chunk',
      session_id: chunk.sessionId,
      client_chunk_id: chunk.id,
      user_id: session.userId, // Pass the user ID from the session
      survey_name: session.surveyName,
      chunk_index: chunk.chunkIndex,
      metadata: chunk.metadata,
    };
    
    try {
        const jsonSent = sendJsonMessage(controlMessage);
        const binarySent = sendBinaryMessage(chunk.videoBlob);

        if (!jsonSent || !binarySent) {
            throw new Error("WebSocket not open or send failed immediately.");
        }
    } catch (error) {
        console.error("WebSocket send failed for chunk:", chunk.id, error);
        // If send fails, mark chunk as FAILED for retry
        await updateChunkStatus(chunk.id, 'FAILED', Date.now(), chunk.retryCount + 1);
        isUploadingChunkRef.current = false; // Release lock
        // The uploadPollingInterval will naturally pick this up for retry
    }
  }, [sendJsonMessage, sendBinaryMessage, getNextChunkForUpload, updateChunkStatus, getSession, isUploaderActive, webSocketStatus]);

  // --- WebSocket Message Processor (called by Home.jsx's onmessage) ---
  const processWebSocketMessage = useCallback(async (msg) => {
    if (msg.type === 'session_started') {
      // Server confirmed session started.
      const acknowledgedSessionId = msg.session_id;
      const session = await getSession(acknowledgedSessionId);
      if (session) {
          await updateSession({...session, status: 'RECORDING'});
      }
      console.log(`Server confirmed session ID: ${acknowledgedSessionId}`);
    } else if (msg.type === 'ack') {
      // Server confirmed chunk receipt for client_chunk_id.
      const acknowledgedChunkId = msg.client_chunk_id;
      const sessionIdForAck = msg.session_id;

      await deleteChunk(acknowledgedChunkId);
      
      // Update session progress
      const session = await getSession(sessionIdForAck);
      if (session) {
          session.uploadedChunks++;
          await updateSession(session);

          // After successful upload, check if session is ready for finalization
          const remainingPendingChunks = await getChunksCount(session.id, 'QUEUED') + 
                                         await getChunksCount(session.id, 'FAILED') + 
                                         await getChunksCount(session.id, 'UPLOADING'); 
          
          // Only finalize if all chunks are uploaded AND this is not the currently active recording session
          if (remainingPendingChunks === 0 && session.id !== currentRecordingSessionIdRef.current) {
              if (sendJsonMessage({ type: 'finalize_session', session_id: session.id, survey_name: session.surveyName })) {
                  await updateSession({...session, status: 'UPLOADING'}); // Status changes to 'UPLOADING' during finalization request
              } else {
                  await updateSession({...session, status: 'PENDING_FINALIZATION'}); // Awaiting connection to finalize
              }
          } else {
               await updateSession({...session, status: 'UPLOADING'}); // Keep status as UPLOADING until all chunks are done
          }
      }
      
      isUploadingChunkRef.current = false; // Release uploader lock
      requestAnimationFrame(() => tryUpload()); // Try next chunk immediately
    } else if (msg.type === 'stop_ack') {
      // Server acknowledged recording stopped, but not finalized.
      // Client has already updated its session status to PENDING_UPLOAD or PENDING_FINALIZATION.
      // No further action needed here.
    } else if (msg.type === 'session_finalized') {
      // Server confirmed session finalization (MKV creation etc.).
      const session = await getSession(msg.session_id);
      if (session) {
          await updateSession({...session, status: 'UPLOADED', endTime: Date.now()});
          setUploadCompleteNotification(true); // Trigger UI notification
          setTimeout(() => setUploadCompleteNotification(false), 5000);
      }
    } else if (msg.type === 'error') {
        console.error(`Server error for session ${msg.session_id}: ${msg.message}. Chunk ID: ${msg.client_chunk_id || 'N/A'}`);
        // If a specific chunk error, mark it FAILED for retry
        if (msg.client_chunk_id) {
            await updateChunkStatus(msg.client_chunk_id, 'FAILED', Date.now(), MAX_CHUNK_RETRIES); 
        }
        isUploadingChunkRef.current = false; // Release lock
        requestAnimationFrame(() => tryUpload()); // Try next chunk
    }
  }, [sendJsonMessage, getNextChunkForUpload, updateChunkStatus, deleteChunk, getSession, updateSession, getChunksCount, setUploadCompleteNotification, tryUpload]);

  // --- Background Polling for Upload ---
  useEffect(() => {
    const uploadPollingInterval = setInterval(() => {
        requestAnimationFrame(() => tryUpload()); // Use a wrapper to prevent tryUpload being direct dependency
    }, 1000); 

    return () => {
      clearInterval(uploadPollingInterval);
    };
  }, [tryUpload]);

  const manualUploadTrigger = useCallback((sessionId) => {
    requestAnimationFrame(() => tryUpload(sessionId));
  }, [tryUpload]);

  return {
    isUploaderActive,
    processWebSocketMessage,
    manualUploadTrigger, // Exposed for manual UI button
  };
};