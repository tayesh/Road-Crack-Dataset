import React, { useRef, useState } from 'react';

const WS_URL = 'ws://127.0.0.1:8000/ws'; // backend WebSocket

const Home = () => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);

  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const rafRef = useRef(null);
  const wsRef = useRef(null);
  const locationRef = useRef(null); // To store latest GPS coordinates
  const geoWatchIdRef = useRef(null); // To store the geolocation watch ID

  const frameIdRef = useRef(0);
  const isRecordingRef = useRef(false);

  const [recording, setRecording] = useState(false);
  const [wsStatus, setWsStatus] = useState('Disconnected'); // ✅ WebSocket status

  const startRecording = async () => {
    if (isRecordingRef.current) return;

    try {
      // 📍 Start watching geolocation
      locationRef.current = null; // Reset location
      geoWatchIdRef.current = navigator.geolocation.watchPosition(
        position => {
          const { latitude, longitude } = position.coords;
          locationRef.current = { lat: latitude, lon: longitude };
          console.log('Location updated:', locationRef.current);
        },
        err => {
          console.warn(`Geolocation ERROR(${err.code}): ${err.message}`);
          locationRef.current = null; // Clear location on error
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0
        }
      );

      // 1️⃣ Open WebSocket
      wsRef.current = new WebSocket(WS_URL);

      wsRef.current.onopen = () => {
        console.log('WebSocket connected');
        setWsStatus('Connected'); // update UI
      };

      wsRef.current.onclose = () => {
        console.log('WebSocket disconnected');
        setWsStatus('Disconnected');
      };

      wsRef.current.onerror = e => {
        console.error('WebSocket error', e);
        setWsStatus('Error');
      };

      wsRef.current.onmessage = e => console.log('Server:', e.data);

      // 2️⃣ Access camera
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false
      });
      streamRef.current = stream;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();

      frameIdRef.current = 0;
      isRecordingRef.current = true;
      setRecording(true);

      // 3️⃣ Setup MediaRecorder
      const chunks = [];
      recorderRef.current = new MediaRecorder(stream, {
        mimeType: 'video/webm; codecs=vp8'
      });

      recorderRef.current.ondataavailable = e => {
        if (!e.data || e.data.size === 0) return;

        const reader = new FileReader();
        reader.onloadend = () => {
          const base64data = reader.result.split(',')[1];
          const metadata = chunks.splice(0); // collect frames in this interval

          // 🧐ടുന്ന Log for debugging
          console.log('--- Sending data ---');
          console.log('Metadata:', metadata);
          console.log('Base64 data (first 50 chars):', base64data.substring(0, 50));
          console.log('--- End of data ---');

          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({
                type: 'video_chunk',
                blob: base64data,
                metadata
              })
            );
          }
        };
        reader.readAsDataURL(e.data);
      };

      recorderRef.current.start(500);

      // 4️⃣ Frame capture loop
      const captureFrame = () => {
        if (!isRecordingRef.current) return;

        const video = videoRef.current;
        const canvas = canvasRef.current;

        if (video && canvas && video.readyState === 4) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;

          const ctx = canvas.getContext('2d');
          ctx.drawImage(video, 0, 0);

          frameIdRef.current += 1;
          const timestamp = performance.now();

          // Add GPS data to the frame metadata if available
          chunks.push({
            frameId: frameIdRef.current,
            timestamp,
            gps: locationRef.current
          });
        }

        rafRef.current = requestAnimationFrame(captureFrame);
      };

      rafRef.current = requestAnimationFrame(captureFrame);

    } catch (err) {
      console.error('Camera access error:', err);
      setWsStatus('Error');
    }
  };

  const stopRecording = () => {
    if (!isRecordingRef.current) return;

    // 📍 Stop watching geolocation
    if (geoWatchIdRef.current !== null) {
      navigator.geolocation.clearWatch(geoWatchIdRef.current);
      geoWatchIdRef.current = null;
    }

    isRecordingRef.current = false;
    setRecording(false);

    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    recorderRef.current?.stop();
    recorderRef.current = null;

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'stop' }));
      wsRef.current.close();
    }
    wsRef.current = null;

    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;

    videoRef.current.srcObject = null;
  };

  return (
    <div>
      <h3>DroidCam Recorder</h3>

      <video
        ref={videoRef}
        style={{ width: '100%', maxWidth: 400, background: '#000' }}
        playsInline
        muted
      />

      <div style={{ marginTop: 10 }}>
        {!recording ? (
          <button onClick={startRecording}>▶ Start Recording</button>
        ) : (
          <button onClick={stopRecording}>⏹ Stop Recording</button>
        )}
      </div>

      {/* ✅ WebSocket status display */}
      <div style={{ marginTop: 10 }}>
        <strong>WebSocket Status:</strong> {wsStatus}
      </div>

      <canvas ref={canvasRef} style={{ display: 'none' }} />
    </div>
  );
};

export default Home;
