import React, { useState, useEffect, useCallback } from 'react';

// This should be your backend server address
const SERVER_URL = 'https://delitescent-cheery-amos.ngrok-free.dev';

const SessionsModal = ({ isOpen, onClose, userId }) => {
  const [serverSessions, setServerSessions] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [processingSession, setProcessingSession] = useState(null); // Track which session is being processed

  const fetchSessions = useCallback(() => {
    if (!userId) {
      setError('User ID not available. Cannot fetch sessions.');
      return;
    }
    setIsLoading(true);
    setError(null);
    fetch(`${SERVER_URL}/sessions?user_id=${userId}`, {
      headers: {
        'ngrok-skip-browser-warning': 'true'
      }
    })
      .then(response => {
        if (!response.ok) {
          throw new Error('Network response was not ok');
        }
        return response.json();
      })
      .then(data => {
        setServerSessions(data);
        setIsLoading(false);
      })
      .catch(err => {
        setError('Failed to fetch sessions. Is the Python server running?');
        setIsLoading(false);
        console.error("Error fetching server sessions:", err);
      });
  }, [userId]);

  useEffect(() => {
    if (isOpen) {
      fetchSessions();
    }
  }, [isOpen, fetchSessions]);
  
  const handleReprocess = async (sessionName) => {
    setProcessingSession(sessionName);
    setError(null);

    try {
      const response = await fetch(`${SERVER_URL}/reprocess`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true'
        },
        body: JSON.stringify({
          user_id: userId,
          session_name: sessionName,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || 'Failed to reprocess session.');
      }

      // Success! Trigger the robust download function and then refresh the list.
      await handleDownload(sessionName);
      fetchSessions(); // Re-fetch to update status

    } catch (err) {
      setError(err.message);
      alert(`Error reprocessing session: ${err.message}`); // Simple user feedback
    } finally {
      setProcessingSession(null);
    }
  };

  const handleDownload = async (sessionName) => {
    setProcessingSession(sessionName); // Use the same state to show loading
    try {
      const response = await fetch(`${SERVER_URL}/download/${sessionName}`, {
        headers: {
          'ngrok-skip-browser-warning': 'true',
        },
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || 'Failed to download file.');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = `${sessionName}.mkv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      a.remove();

    } catch (err) {
      setError(err.message);
      alert(`Download failed: ${err.message}`);
    } finally {
      setProcessingSession(null);
    }
  };

  const getStatusClass = (status) => {
    switch (status) {
      case 'PROCESSED':
        return 'text-green-600';
      case 'NEEDS_PROCESSING':
        return 'text-blue-600';
      case 'MISSING_DATA':
        return 'text-red-600';
      default:
        return 'text-gray-500';
    }
  };

  if (!isOpen) {
    return null;
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex justify-center items-center z-50">
      <div className="bg-white p-6 rounded-lg shadow-xl w-full max-w-4xl">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-2xl font-bold">Processed Server Sessions</h3>
          <button onClick={onClose} className="btn btn-sm btn-circle btn-ghost">✕</button>
        </div>

        <div className="max-h-96 overflow-y-auto">
          {isLoading && <p className="text-center">Loading...</p>}
          {error && <p className="text-center text-red-500">{error}</p>}
          {!isLoading && !error && serverSessions.length === 0 && (
            <p className="text-center text-gray-500">No sessions found on the server for this user.</p>
          )}
          
          {serverSessions.length > 0 && (
            <table className="table w-full">
              <thead>
                <tr>
                  <th>Session Name</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {serverSessions.map(session => (
                  <tr key={session.name} className={processingSession === session.name ? 'opacity-50' : ''}>
                    <td className="font-mono">{session.name}</td>
                    <td className={`font-bold ${getStatusClass(session.status)}`}>
                      {session.status ? session.status.replace('_', ' ') : 'UNKNOWN'}
                    </td>
                    <td>
                      {session.status === 'PROCESSED' && (
                        <button
                          onClick={() => handleDownload(session.name)}
                          className="btn btn-sm btn-success text-white"
                          disabled={processingSession}
                        >
                          {processingSession === session.name ? 'Downloading...' : 'Download MKV'}
                        </button>
                      )}
                      {session.status === 'NEEDS_PROCESSING' && (
                        <button
                          onClick={() => handleReprocess(session.name)}
                          className="btn btn-sm btn-info text-white"
                          disabled={processingSession} // Disable all process buttons while one is running
                        >
                          {processingSession === session.name ? 'Processing...' : 'Process MKV'}
                        </button>
                      )}
                       {session.status === 'MISSING_DATA' && (
                        <span className="text-sm text-gray-400">Cannot process</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

export default SessionsModal;
