import React, { useRef, useState, useEffect, useCallback } from 'react';

// --- Hooks ---
import { useIndexedDB } from '../../hooks/useIndexedDB';
import { useWebSocket } from '../../hooks/useWebSocket';
import { useUploadQueue } from '../../hooks/useUploadQueue';
import { useRecordingSession } from '../../hooks/useRecordingSession';
import { useUserId } from '../../hooks/useUserId';
import SessionsModal from '../SessionsModal';

const WEBSOCKET_URL = 'wss://delitescent-cheery-amos.ngrok-free.dev/ws';

const Home = () => {
  // --- Global UI States ---
  const [allRecordingSessions, setAllRecordingSessions] = useState([]);
  const [uploadComplete, setUploadComplete] = useState(false);
  const [isSessionsModalOpen, setIsSessionsModalOpen] = useState(false);

  // --- Custom Hooks ---
  const userId = useUserId();
  const { getAllSessions, getSession, deleteSession, deleteAllSessions, updateSession, isDbReady } = useIndexedDB();

  // --- Hooks Initialization (Reordered to fix circular dependencies) ---

  // 1. Refs and state for child hooks
  const videoRef = useRef(null);
  const [isAskingForSurveyName, setIsAskingForSurveyName] = useState(false);
  const [surveyNameInput, setSurveyNameInput] = useState('');
  const webSocketMessageHandlerRef = useRef();

  // 2. Call useWebSocket with a temporary handler that calls a ref.
  // This breaks the cycle by providing sender functions immediately.
  const { webSocketStatus, sendJsonMessage, sendBinaryMessage } = useWebSocket(
    WEBSOCKET_URL,
    (event) => webSocketMessageHandlerRef.current && webSocketMessageHandlerRef.current(event)
  );

  // 3. Define a placeholder for manualUploadTrigger which useRecordingSession needs.
  // It will be replaced by the real function from useUploadQueue.
  const manualUploadTriggerRef = useRef(() => {});

  // 4. Call useRecordingSession. It needs sendJsonMessage (now available) and a trigger function.
  const {
    isRecording,
    currentLocation,
    locationError,
    videoDevices,
    selectedDeviceId,
    setSelectedDeviceId,
    handleStartRecordingClick,
    startRecording,
    stopRecording,
    currentRecordingSessionIdRef,
    getDevices
  } = useRecordingSession(
    { sendJsonMessage, userId }, // Pass userId to the recording session
    manualUploadTriggerRef.current,
    videoRef,
    isAskingForSurveyName,
    setIsAskingForSurveyName,
    surveyNameInput,
    setSurveyNameInput
  );

  // 5. Call useUploadQueue. It needs senders (available) and session ID (available).
  // It provides the real processWebSocketMessage and manualUploadTrigger.
  const { isUploaderActive, processWebSocketMessage, manualUploadTrigger } = useUploadQueue(
    { sendJsonMessage, sendBinaryMessage, userId }, // Pass userId to the upload queue
    currentRecordingSessionIdRef,
    setUploadComplete,
    webSocketStatus
  );

  // 6. NOW create the real WebSocket message handler, since processWebSocketMessage is available.
  const handleWebSocketMessage = useCallback((event) => {
    try {
      const msg = JSON.parse(event.data);
      if (processWebSocketMessage) {
        processWebSocketMessage(msg);
      }
    } catch (err) {
      console.error("Failed to parse WebSocket message:", err);
    }
  }, [processWebSocketMessage]);

  // 7. Update the refs with the real functions now that they exist.
  useEffect(() => {
    webSocketMessageHandlerRef.current = handleWebSocketMessage;
    manualUploadTriggerRef.current = manualUploadTrigger;
  }, [handleWebSocketMessage, manualUploadTrigger]);

  // --- Load all sessions every 2s ---
  useEffect(() => {
    if (isDbReady) {
      const interval = setInterval(async () => {
        setAllRecordingSessions(await getAllSessions());
      }, 2000);
      return () => clearInterval(interval);
    }
  }, [isDbReady, getAllSessions]);

  // --- Device enumeration on mount ---
  useEffect(() => {
    // getDevices is returned by the useRecordingSession hook.
    // We call it once on mount to populate the camera list.
    if (videoDevices.length === 0) {
      getDevices();
    }
  }, [getDevices, videoDevices.length]);

  const handleManualUpload = useCallback(async (sessionId) => {
    const session = await getSession(sessionId);
    if (session) manualUploadTrigger(sessionId);
  }, [manualUploadTrigger, getSession]);

  const handleDeleteSession = useCallback(async (sessionId) => {
    if (window.confirm("Delete this session and all recorded data?")) {
      await deleteSession(sessionId);
      setAllRecordingSessions(await getAllSessions());
    }
  }, [deleteSession, getAllSessions]);

  const handleClearAllSessions = useCallback(async () => {
    if (window.confirm("ARE YOU SURE you want to delete ALL sessions and ALL recorded data? This cannot be undone.")) {
      await deleteAllSessions();
      setAllRecordingSessions([]); // Immediately clear UI
    }
  }, [deleteAllSessions]);

  // --- Helpers ---
  const getWebSocketStatusColor = () => {
    switch (webSocketStatus) {
      case 'Connected': return 'text-green-600';
      case 'Connecting': return 'text-yellow-600';
      default: return 'text-red-600';
    }
  };

  const getSessionStatusColor = (status) => {
    switch(status) {
      case 'RECORDING': return 'text-blue-500';
      case 'PENDING_UPLOAD': return 'text-orange-500';
      case 'UPLOADING': return 'text-blue-500';
      case 'PENDING_FINALIZATION': return 'text-purple-500';
      case 'UPLOADED': return 'text-green-600';
      case 'FAILED': return 'text-red-600';
      default: return 'text-gray-500';
    }
  };

  const formatDuration = (ms) => {
    if (!ms) return 'N/A';
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    return `${minutes.toString().padStart(2,'0')}:${(seconds % 60).toString().padStart(2,'0')}`;
  };

  // --- Pre-recording controls ---
  const renderPreRecordingControls = () => {
    if (!isDbReady) {
      return (
        <div className="w-full flex flex-col items-center gap-3 p-4 bg-gray-200 rounded-lg">
          <h4 className="font-bold text-gray-700">Initializing database...</h4>
          <p className="text-sm text-gray-500">Please wait while the local storage is prepared.</p>
        </div>
      );
    }

    if (isAskingForSurveyName) {
      return (
        <div className="w-full flex flex-col items-center gap-3 p-4 bg-gray-200 rounded-lg">
          <h4 className="font-bold">Enter Survey Name</h4>
          <input
            type="text"
            placeholder="e.g., road_test_01"
            className="input input-bordered w-full max-w-xs"
            value={surveyNameInput}
            onChange={e => setSurveyNameInput(e.target.value)}
            onKeyPress={e => e.key === 'Enter' && surveyNameInput.trim() && startRecording()}
          />
          <div className="flex gap-2">
            <button onClick={() => setIsAskingForSurveyName(false)} className="btn btn-ghost">Cancel</button>
            <button onClick={startRecording} className="btn btn-success text-white" disabled={!surveyNameInput.trim()}>Begin Recording</button>
          </div>
        </div>
      );
    }

    return (
      <div className="w-full flex flex-col items-center gap-4 mb-2">
        <label className="text-sm font-medium text-gray-700">Select Camera:</label>
        <select
          value={selectedDeviceId}
          onChange={e => setSelectedDeviceId(e.target.value)}
          className="select select-bordered w-full max-w-xs"
        >
          {videoDevices.length === 0 && <option value="">No cameras found</option>}
          {videoDevices.map((device, idx) => (
            <option key={device.deviceId} value={device.deviceId}>{device.label || `Camera ${idx+1}`}</option>
          ))}
        </select>
        <button onClick={handleStartRecordingClick} className="btn btn-success text-white" disabled={!selectedDeviceId || isRecording || !isDbReady}>▶ Start Recording</button>
      </div>
    );
  };

  return (
    <>
      <div className="font-sans flex flex-col items-center p-5 max-w-4xl mx-auto bg-gray-100 rounded-lg gap-4">
        <h3 className="text-2xl font-bold mb-4">Offline-First Drive Recorder</h3>

        {/* Video Preview */}
        <video ref={videoRef} className="w-full aspect-video bg-black rounded-md border-2 border-gray-300" playsInline muted />

        {/* Controls */}
        {!isRecording ? renderPreRecordingControls() : (
          <div className="flex gap-3">
            <button onClick={stopRecording} className="btn btn-error text-white">⏹ Stop Recording</button>
          </div>
        )}

        {/* Upload Notification */}
        {uploadComplete && (
          <div role="alert" className="alert alert-success mt-4">
            <span>Upload Complete! All data saved to server.</span>
          </div>
        )}

        {/* Status Indicators */}
        <div className="w-full bg-gray-200 p-4 rounded-md grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 text-center gap-4">
          <div>
            <div className="text-sm text-gray-600">Recording</div>
            <div className={`text-lg font-bold ${isRecording ? 'text-blue-500' : 'text-gray-500'}`}>{isRecording ? 'ACTIVE' : 'STOPPED'}</div>
          </div>
          <div>
            <div className="text-sm text-gray-600">Server Connection</div>
            <div className={`text-lg font-bold ${getWebSocketStatusColor()}`}>{webSocketStatus.toUpperCase()}</div>
          </div>
          <div>
            <div className="text-sm text-gray-600">Total Client Chunks</div>
            <div className="text-lg font-bold text-black">{allRecordingSessions.reduce((acc, sess) => acc + sess.totalChunks, 0)}</div>
          </div>
          <div>
            <div className="text-sm text-gray-600">Uploader</div>
            <div className={`text-lg font-bold ${isUploaderActive ? 'text-blue-500' : 'text-gray-500'}`}>{isUploaderActive ? 'UPLOADING' : 'IDLE'}</div>
          </div>
        </div>

        {/* GPS Status */}
        <div className="w-full bg-gray-200 p-4 rounded-md text-center">
          <h4 className="text-md font-bold text-gray-700 mb-2">GPS Status</h4>
          {locationError ? (
            <div className="text-red-600 font-mono">{locationError}</div>
          ) : currentLocation ? (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 font-mono text-sm">
              <div><span className="font-bold">Lat:</span> {currentLocation.latitude.toFixed(6)}</div>
              <div><span className="font-bold">Lon:</span> {currentLocation.longitude.toFixed(6)}</div>
              <div><span className="font-bold">Speed:</span> {currentLocation.speed ? `${(currentLocation.speed*3.6).toFixed(2)} km/h` : 'N/A'}</div>
              <div><span className="font-bold">Heading:</span> {currentLocation.heading ? `${currentLocation.heading.toFixed(1)}°` : 'N/A'}</div>
            </div>
          ) : (
            <div className="text-gray-500">{isRecording ? 'Acquiring signal...' : 'GPS Idle'}</div>
          )}
        </div>

        <p className="text-xs text-gray-500 text-center mt-2">
          This system records video and queues it locally. You can stop recording safely; uploads continue when connected.
        </p>

        {/* Recording Sessions Table */}
        <div className="w-full mt-4">
            <div className="flex lg:flex-row flex-col justify-between items-center mb-3">
              <h4 className="text-xl font-bold mb-5">Local Recording Sessions ({allRecordingSessions.length})</h4>
              <div className="flex lg:flex-row flex-col gap-2">
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => setIsSessionsModalOpen(true)}
                  disabled={isRecording || !isDbReady}
                >
                  View Server Sessions
                </button>
                <button 
                  className="btn btn-sm btn-error text-white"
                  onClick={handleClearAllSessions}
                  disabled={isRecording}
                >
                  Clear All Local
                </button>
              </div>
            </div>
            { allRecordingSessions.length > 0 ? (
                <div className="overflow-x-auto bg-white p-4 rounded-lg shadow">
                <table className="table w-full">
                    <thead>
                    <tr>
                        <th>Survey Name</th>
                        <th>Status</th>
                        <th>Progress</th>
                        <th>Duration</th>
                        <th>Actions</th>
                    </tr>
                    </thead>
                    <tbody>
                    {allRecordingSessions
                        .sort((a, b) => b.startTime - a.startTime)
                        .map(session => (
                        <tr key={session.id}>
                        <td>{session.surveyName}</td>
                        <td><span className={`font-bold ${getSessionStatusColor(session.status)}`}>{session.status.replace('_', ' ')}</span></td>
                        <td>{session.uploadedChunks}/{session.totalChunks}</td>
                        <td>{formatDuration((session.endTime || Date.now()) - session.startTime)}</td>
                        <td>
                            {(session.status === 'PENDING_UPLOAD' || session.status === 'FAILED' || session.status === 'PENDING_FINALIZATION') && (
                            <button 
                                className="btn btn-sm btn-info text-white mr-2"
                                onClick={() => handleManualUpload(session.id)}
                                disabled={isUploaderActive} 
                            >Upload</button>
                            )}
                            <button 
                            className="btn btn-sm btn-warning text-white"
                            onClick={() => handleDeleteSession(session.id)}
                            disabled={isRecording && currentRecordingSessionIdRef.current === session.id}
                            >Delete</button>
                        </td>
                        </tr>
                    ))}
                    </tbody>
                </table>
                </div>
            ) : (
                <div className="text-center p-4 bg-white rounded-lg shadow">
                    <p>No local recordings found.</p>
                </div>
            )
          }
        </div>
      </div>
      <SessionsModal 
        isOpen={isSessionsModalOpen}
        onClose={() => setIsSessionsModalOpen(false)}
        userId={userId}
      />
    </>
  );
};

export default Home;
