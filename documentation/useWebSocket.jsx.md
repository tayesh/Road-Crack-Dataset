# `useWebSocket.jsx` Documentation

This document provides a line-by-line explanation of the `useWebSocket.jsx` custom React hook.

## Overview

The `useWebSocket` hook is a crucial piece of the application's networking layer. It abstracts away the complexity of managing a WebSocket connection. Its key features are:

-   Establishing and maintaining a connection to a specified WebSocket URL.
-   Providing a clear status of the connection (`Connecting`, `Connected`, `Disconnected`, `Error`).
-   **Automatic reconnection with exponential backoff:** If the connection is lost, it will automatically try to reconnect, waiting progressively longer between each attempt to avoid overwhelming the server.
-   Providing stable functions to send JSON and binary data over the connection.
-   Handling incoming messages and passing them to a callback function.

---

## Code Explanation

### 1. Imports

```javascript
import { useRef, useState, useEffect, useCallback } from 'react';
```
- Core React hooks are imported to manage state, side effects, and references.

### 2. Hook Definition

```javascript
export const useWebSocket = (url, onMessageCallback) => {
  // ... hook logic
};
```
- **`export const useWebSocket = (url, onMessageCallback) => { ... }`:** Defines and exports the custom hook.
- **Parameters:**
    - `url`: The `wss://` or `ws://` URL of the WebSocket server to connect to.
    - `onMessageCallback`: A function that will be called whenever a message is received from the server.

### 3. State and Refs

```javascript
  const wsRef = useRef(null);
  const [webSocketStatus, setWebSocketStatus] = useState('Disconnected');
  const onMessageCallbackRef = useRef(onMessageCallback);

  const reconnectAttemptsRef = useRef(0);
  const reconnectTimeoutRef = useRef(null);
```
- **`wsRef`:** A `useRef` hook to hold the actual WebSocket instance. Using a ref prevents re-renders when the WebSocket object itself changes and provides a stable reference to it across the component's lifecycle.
- **`webSocketStatus`:** A `useState` hook to store the current status of the connection as a string. This is the primary state value that the UI will use to display connection status.
- **`onMessageCallbackRef`:** A ref to hold the latest version of the `onMessageCallback` function passed in as a prop. This is an important optimization to prevent the `setupWebSocket` function from being re-created every time the parent component re-renders.
- **`reconnectAttemptsRef`, `reconnectTimeoutRef`:** Refs used to manage the state of the automatic reconnection logic. `reconnectAttemptsRef` tracks the number of failed attempts, and `reconnectTimeoutRef` holds the ID of the `setTimeout` timer, so it can be cleared when the component unmounts.

### 4. Connection Logic (`setupWebSocket`)

This `useCallback` hook contains the core logic for creating and managing the WebSocket connection and its event listeners.

```javascript
  const setupWebSocket = useCallback(() => {
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return; // Already connected or connecting
    }

    setWebSocketStatus('Connecting');
    wsRef.current = new WebSocket(url);
```
- The function first checks if a WebSocket is already open or trying to connect, and if so, it does nothing.
- It sets the status to `'Connecting'` to provide immediate UI feedback.
- It creates a new `WebSocket` instance and stores it in `wsRef`.

#### Event Handlers

```javascript
    wsRef.current.onopen = () => {
      console.log("WebSocket connected.");
      setWebSocketStatus('Connected');
      reconnectAttemptsRef.current = 0; // Reset reconnect attempts on success
    };
```
- **`onopen`:** When the connection is successfully established, it updates the status to `'Connected'` and resets the reconnection attempt counter to `0`.

```javascript
    wsRef.current.onmessage = (event) => {
      if (onMessageCallbackRef.current) {
        onMessageCallbackRef.current(event);
      }
    };
```
- **`onmessage`:** When a message is received from the server, it calls the `onMessageCallback` function that was passed into the hook (via the `onMessageCallbackRef`).

```javascript
    wsRef.current.onclose = (event) => {
      setWebSocketStatus('Disconnected');
      const attempt = reconnectAttemptsRef.current;
      const delay = Math.min(30000, 1000 * 2 ** attempt); // Exponential backoff
      console.log(`WebSocket disconnected. Reconnecting in ${delay / 1000}s.`);
      reconnectAttemptsRef.current += 1;
      reconnectTimeoutRef.current = setTimeout(setupWebSocket, delay);
    };
```
- **`onclose`:** This is where the **automatic reconnection** logic lives.
    - The status is set to `'Disconnected'`.
    - It calculates a `delay` using an **exponential backoff** formula (`1000 * 2 ** attempt`). This means it will wait 1s, then 2s, then 4s, 8s, and so on, up to a maximum of 30 seconds between attempts. This prevents spamming the server with connection requests.
    - It increments the attempt counter.
    - It uses `setTimeout` to schedule another call to `setupWebSocket` after the calculated delay.

```javascript
    wsRef.current.onerror = (err) => {
      console.error("WebSocket error:", err);
      setWebSocketStatus('Error');
    };
  }, [url]);
```
- **`onerror`:** If a connection error occurs, it updates the status to `'Error'`. The `onclose` event will typically fire immediately after an `onerror`, triggering the reconnection logic.

### 5. Lifecycle Management (`useEffect`)

```javascript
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
```
- This `useEffect` hook ensures that `setupWebSocket` is called once when the component using the hook mounts.
- The `return` function is a **cleanup function**. It runs when the component unmounts.
    - It explicitly closes the WebSocket connection.
    - It clears any pending reconnection `setTimeout` timers to prevent memory leaks and unnecessary connection attempts after the component is gone.

### 6. Sender Functions and Return Value

```javascript
  const sendJsonMessage = useCallback((message) => { ... });
  const sendBinaryMessage = useCallback((data) => { ... });

  return {
    webSocketStatus,
    sendJsonMessage,
    sendBinaryMessage,
  };
```
- **`sendJsonMessage` & `sendBinaryMessage`:** These are memoized helper functions that other parts of the application can use to send data. They check if the WebSocket is open before attempting to send, and they handle JSON serialization for `sendJsonMessage`.
- **`return { ... }`:** The hook exposes its public API: the current `webSocketStatus` string and the two sender functions.
