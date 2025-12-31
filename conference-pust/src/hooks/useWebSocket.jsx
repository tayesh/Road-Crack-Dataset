import { useRef, useState, useEffect, useCallback } from 'react';

/**
 * useWebSocket Hook
 * Manages a WebSocket connection with automatic reconnection using exponential backoff,
 * status tracking, and message sending/receiving.
 *
 * @param {string} url - The WebSocket URL to connect to.
 * @param {function} onMessageCallback - Callback to handle incoming messages.
 */
export const useWebSocket = (url, onMessageCallback) => {
  const wsRef = useRef(null);
  const [webSocketStatus, setWebSocketStatus] = useState('Disconnected');
  const onMessageCallbackRef = useRef(onMessageCallback);

  const reconnectAttemptsRef = useRef(0);
  const reconnectTimeoutRef = useRef(null);

  // Keep the latest callback in ref
  useEffect(() => {
    onMessageCallbackRef.current = onMessageCallback;
  }, [onMessageCallback]);

  const setupWebSocket = useCallback(() => {
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return; // Already connected or connecting
    }

    setWebSocketStatus('Connecting');
    wsRef.current = new WebSocket(url);

    wsRef.current.onopen = () => {
      console.log("WebSocket connected.");
      setWebSocketStatus('Connected');
      reconnectAttemptsRef.current = 0; // Reset reconnect attempts on success
    };

    wsRef.current.onmessage = (event) => {
      if (onMessageCallbackRef.current) {
        onMessageCallbackRef.current(event);
      }
    };

    wsRef.current.onclose = (event) => {
      setWebSocketStatus('Disconnected');
      const attempt = reconnectAttemptsRef.current;
      const delay = Math.min(30000, 1000 * 2 ** attempt); // Exponential backoff (max 30s)
      console.log(`WebSocket disconnected. Reconnecting in ${delay / 1000}s.`);
      reconnectAttemptsRef.current += 1;
      reconnectTimeoutRef.current = setTimeout(setupWebSocket, delay);
    };

    wsRef.current.onerror = (err) => {
      console.error("WebSocket error:", err);
      setWebSocketStatus('Error');
    };
  }, [url]);

  useEffect(() => {
    setupWebSocket();

    return () => {
      if (wsRef.current) {
        wsRef.current.close(1000, "Component unmounted");
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
    };
  }, [setupWebSocket]);

  const sendJsonMessage = useCallback((message) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message));
      return true;
    }
    console.warn("WebSocket not open. Message not sent:", message);
    return false;
  }, []);

  const sendBinaryMessage = useCallback((data) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(data);
      return true;
    }
    console.warn("WebSocket not open. Binary data not sent.");
    return false;
  }, []);

  return {
    webSocketStatus,
    sendJsonMessage,
    sendBinaryMessage,
  };
};
