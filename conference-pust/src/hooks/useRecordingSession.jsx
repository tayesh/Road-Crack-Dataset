import { useRef, useState, useEffect, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useIndexedDB } from './useIndexedDB';

// --- Configuration ---
const RECORDING_TIMESLICE_MS = 1000; // Record in 1-second chunks

/**
 * useRecordingSession Hook
 * Manages the entire recording session lifecycle, including media capture,
 * GPS tracking, interaction with IndexedDB for session/chunk creation,
 * and sending session control messages via WebSocket.
 *
 * @param {object} wsSenders - Object containing sendJsonMessage from useWebSocket.
 * @param {function} tryUpload - Function from useUploadQueue to poke the uploader.
 * @param {function} setSurveyNameInput - Setter for the survey name input field.
 */
export const useRecordingSession = (
  wsSenders, 
  tryUpload, 
  videoRef, 
  isAskingForSurveyName, 
  setIsAskingForSurveyName, 
  surveyNameInput, 
  setSurveyNameInput
) => {
  const { sendJsonMessage, userId } = wsSenders;
  const { addSession, getSession, updateSession, deleteSession, addChunk, getChunksCount } = useIndexedDB();

  // --- State Management ---
  const [isRecording, setIsRecording] = useState(false);
  const [currentLocation, setCurrentLocation] = useState(null);
  const [locationError, setLocationError] = useState(null);
  const [videoDevices, setVideoDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');

  // Refs for data that doesn't need to trigger re-renders or for stable references in callbacks
  const geoWatchIdRef = useRef(null);
  const locationRef = useRef(null); 
  const currentRecordingSessionIdRef = useRef(null); // ID of the session currently being recorded
  const recorderRef = useRef(null); // MediaRecorder instance
  const streamRef = useRef(null); // MediaStream instance
  const chunkIndexRef = useRef(0); // Counter for chunk sequence

  // Update locationRef to always hold the latest currentLocation state
  useEffect(() => {
    locationRef.current = currentLocation;
  }, [currentLocation]);

  // --- Device Enumeration ---
  const getDevices = useCallback(async () => {
    try {
      // Request media permissions on load to get device labels
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true }); 
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoDevs = devices.filter(d => d.kind === 'videoinput');
      setVideoDevices(videoDevs);
      if (videoDevs.length > 0) {
        const backCamera = videoDevs.find(d => d.label.toLowerCase().includes('back') || d.label.toLowerCase().includes('rear'));
        setSelectedDeviceId(backCamera ? backCamera.deviceId : videoDevs[0].deviceId);
      }
      // Stop the temporary stream immediately after enumerating devices
      stream.getTracks().forEach(track => track.stop());
    } catch (err) {
      console.error("Could not enumerate devices or get media permissions:", err);
      alert("Please allow camera and microphone access to use the recorder.");
    }
  }, []);

  // --- Core Recording Logic ---
  const startRecording = useCallback(async () => {
    if (!selectedDeviceId) {
      alert("No camera selected or available.");
      return;
    }
    if (!surveyNameInput.trim()) {
      alert("Please enter a survey name.");
      return;
    }
    if (!userId) {
      alert("User ID not found. Cannot start recording.");
      return;
    }

    setIsAskingForSurveyName(false); // Close survey name input UI
    
    try {
      // Create new session in IndexedDB immediately with a client-generated ID
      const clientGeneratedSessionId = uuidv4();
      const newSession = {
          id: clientGeneratedSessionId,
          userId: userId, // Associate session with user
          surveyName: surveyNameInput.trim(),
          startTime: Date.now(),
          endTime: null,
          status: 'RECORDING',
          totalChunks: 0,
          uploadedChunks: 0
      };
      await addSession(newSession);
      currentRecordingSessionIdRef.current = clientGeneratedSessionId; // Set current recording session ID
      
      // --- Start GPS tracking ---
      setLocationError(null);
      geoWatchIdRef.current = navigator.geolocation.watchPosition(
          (position) => {
              setCurrentLocation(position.coords);
          },
          (err) => {
              console.error("Geolocation error:", err);
              setLocationError(err.message);
              setCurrentLocation(null);
          },
          { enableHighAccuracy: true }
      );

      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { deviceId: { exact: selectedDeviceId } },
        audio: true 
      });
      streamRef.current = stream;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();

      // Reset state for a new recording.
      chunkIndexRef.current = 0;
      
      // Send start_session message to server with client-generated ID and survey name
      if (sendJsonMessage) { // Check if sendJsonMessage is available (WS connected)
          sendJsonMessage({ 
              type: 'start_session', 
              session_id: clientGeneratedSessionId, // Client sends its ID
              user_id: userId,
              survey_name: surveyNameInput.trim() 
          });
      } else {
          console.warn("WebSocket is not connected. Recording started offline. Server will be informed later.");
      }

      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm; codecs=vp9,opus' });
      recorderRef.current = recorder;

      recorder.ondataavailable = async (event) => {
        if (event.data.size > 0 && currentRecordingSessionIdRef.current) {
          // Add chunk to IndexedDB
          const chunkData = {
            sessionId: currentRecordingSessionIdRef.current,
            userId: userId, // Associate chunk with user
            chunkIndex: chunkIndexRef.current++,
            videoBlob: event.data,
            metadata: {
              timestamp: Date.now(),
              gps: locationRef.current ? {
                lat: locationRef.current.latitude,
                lon: locationRef.current.longitude,
                accuracy: locationRef.current.accuracy,
                speed: locationRef.current.speed,
                heading: locationRef.current.heading,
              } : null 
            },
            status: 'QUEUED',
            lastAttemptTime: null,
            retryCount: 0
          };
          await addChunk(chunkData); 

          // Update session totalChunks
          const session = await getSession(currentRecordingSessionIdRef.current);
          if (session) {
              session.totalChunks++;
              await updateSession(session);
          }
          requestAnimationFrame(tryUpload); // Poke the uploader
        }
      };

      recorder.start(RECORDING_TIMESLICE_MS);
      setIsRecording(true);
    } catch (err) {
      console.error('Failed to start recording:', err);
      alert(`Error starting recording: ${err.message}`);
      setIsAskingForSurveyName(true); // Re-show the input on failure

      // Clean up newly created session and its chunks if recording fails immediately
      if (currentRecordingSessionIdRef.current) {
          await deleteSession(currentRecordingSessionIdRef.current);
          currentRecordingSessionIdRef.current = null;
      }
      if (geoWatchIdRef.current) navigator.geolocation.clearWatch(geoWatchIdRef.current);
    }
  }, [selectedDeviceId, surveyNameInput, addSession, addChunk, getSession, updateSession, deleteSession, tryUpload, isAskingForSurveyName, setIsAskingForSurveyName, sendJsonMessage, videoRef, userId]);

  const stopRecording = useCallback(async () => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
    
    if (geoWatchIdRef.current !== null) {
      navigator.geolocation.clearWatch(geoWatchIdRef.current);
      geoWatchIdRef.current = null;
    }
    setCurrentLocation(null);
    
    // Update session status to PENDING_UPLOAD or PENDING_FINALIZATION
    if (currentRecordingSessionIdRef.current) {
        const session = await getSession(currentRecordingSessionIdRef.current);
        if (session) {
            session.endTime = Date.now();
            // Count remaining QUEUED, FAILED, or UPLOADING chunks
            const pendingChunks = await getChunksCount(session.id, 'QUEUED') + 
                                   await getChunksCount(session.id, 'FAILED') +
                                   await getChunksCount(session.id, 'UPLOADING'); 
            
            session.status = pendingChunks === 0 ? 'PENDING_FINALIZATION' : 'PENDING_UPLOAD';
            await updateSession(session);
        }
    }

    // Send the stop signal to the server (if connected). Server will NOT finalize yet.
    if (sendJsonMessage && currentRecordingSessionIdRef.current) {
        sendJsonMessage({ 
            type: 'stop_session', 
            session_id: currentRecordingSessionIdRef.current
        });
    }

    streamRef.current?.getTracks().forEach(track => track.stop());
    videoRef.current.srcObject = null;
    setIsRecording(false);
    currentRecordingSessionIdRef.current = null; // No longer actively recording this session
  }, [getSession, getChunksCount, updateSession, sendJsonMessage, videoRef]);

  const handleStartRecordingClick = useCallback(() => {
    setIsAskingForSurveyName(true);
  }, [setIsAskingForSurveyName]);

  return {
    isRecording,
    currentLocation,
    locationError,
    videoDevices,
    selectedDeviceId,
    setSelectedDeviceId,
    isAskingForSurveyName,
    handleStartRecordingClick,
    startRecording,
    stopRecording,
    getDevices, // Expose to be called on initial load
    currentRecordingSessionIdRef, // Expose for other hooks if needed, but primarily internal
  };
};