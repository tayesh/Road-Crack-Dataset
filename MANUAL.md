# Project Setup Manual

This guide explains how to set up and run the video recording and processing application on a new device.

## 1. Prerequisites

Before you begin, ensure you have the following software installed on your system:

- **Node.js and npm:** Required for the frontend application. You can download it from [https://nodejs.org/](https://nodejs.org/).
- **Python:** Required for the backend server and processing scripts. You can download it from [https://www.python.org/](https://www.python.org/).
- **ffmpeg:** A command-line tool for video processing.
  - **Installation:** Follow the official guide for your operating system: [https://ffmpeg.org/download.html](https://ffmpeg.org/download.html). Ensure the `ffmpeg` executable is in your system's PATH.
- **MKVToolNix (`mkvmerge`):** A tool for combining video files.
  - **Installation:** Download and install from the official website: [https://mkvtoolnix.download/](https://mkvtoolnix.download/). Ensure the installation directory (e.g., `C:\Program Files\MKVToolNix`) is added to your system's PATH.

---

## 2. Backend Setup

The backend is a Python server that handles video uploads and metadata.

1.  **Navigate to the Backend Directory:**
    ```bash
    cd "python backend"
    ```

2.  **Create and Activate a Virtual Environment:**
    ```bash
    # Create the environment
    python -m venv venv

    # Activate it (on Windows)
    .\venv\Scripts\activate

    # On macOS/Linux, you would use: source venv/bin/activate
    ```

3.  **Install Python Dependencies:**
    Install all required packages using the `requirements.txt` file.
    ```bash
    pip install -r requirements.txt
    ```

4.  **Run the Backend Server:**
    Start the server using `uvicorn`. It will run on `http://127.0.0.1:8000`.
    ```bash
    uvicorn main:app --reload
    ```
    Keep this terminal open.

---

## 3. Frontend Setup

The frontend is a React application that captures video and audio from the browser.

1.  **Open a new terminal.**

2.  **Navigate to the Frontend Directory:**
    ```bash
    cd conference-pust
    ```

3.  **Install Node Dependencies:**
    ```bash
    npm install
    ```

4.  **Run the Frontend Application:**
    This will start the development server, usually on `http://localhost:5173`.
    ```bash
    npm run dev
    ```
    Your default browser should open with the application.

---

## 4. Recording a Video

1.  With both the backend and frontend servers running, open the application in your browser.
2.  The browser will ask for **Camera and Microphone permission** and **Location permission**. You must **Allow** both for the application to work correctly.
3.  Click **"Start Recording"** to begin capturing video.
4.  Click **"Stop Recording"** to end. The video chunks and metadata will be saved in the `python backend/uploads` and `python backend/metadata` directories, respectively.

---

## 5. Assembling the Final Video

After recording, you need to run the assembly script to combine the video chunks and metadata into a single `.mkv` file.

1.  **Go to the backend terminal** where you have the virtual environment activated. If the server is still running, you can stop it with `Ctrl+C`.

2.  **Run the Assembly Script:**
    ```bash
    python assemble_mkv.py
    ```

3.  The script will process the files and create `output.mkv` in the `python backend` directory. This final video file will contain the subtitles with the frame and geolocation data.
