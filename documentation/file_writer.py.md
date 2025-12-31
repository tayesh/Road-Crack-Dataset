# `file_writer.py` Documentation

This document provides a line-by-line explanation of the `file_writer.py` file.

## Overview

`file_writer.py` is a focused utility module with a clear responsibility: handling the direct file I/O (Input/Output) operations for writing video and metadata to disk.

By encapsulating the write logic here, other modules like `session_manager` can remain focused on state management without needing to know the low-level details of how files are written.

Its responsibilities are:
-   Writing raw binary video data to the appropriate `.webm` file.
-   Writing the final, sorted metadata to the `.json` file upon session completion.

---

## Code Explanation

### 1. Imports

```python
import os
import json
import traceback
```
-   **`json`:** The standard Python library for encoding Python objects into JSON formatted strings.
-   **`traceback`:** Used for printing detailed error information (stack traces) if a file write fails.

### 2. `write_video_chunk` function

```python
def write_video_chunk(session, video_data):
    """Appends a video data chunk to the session's WebM file."""
    try:
        session["video_file_handle"].write(video_data)
        return True
    except Exception as e:
        print(f"Error writing video chunk for session {session.get('survey_name', 'N/A')}: {e}")
        traceback.print_exc()
        return False
```
-   **Purpose:** This function takes a chunk of binary video data and writes it to the end of the `.webm` file for a given session.
-   **Parameters:**
    -   `session`: The in-memory session object from `session_manager`.
    -   `video_data`: The raw bytes of the video chunk received from the client.
-   **`session["video_file_handle"]`:** It accesses the `video_file_handle` from the session object. This handle was created and opened for writing when the session was first started in `session_manager`.
-   **`.write(video_data)`:** This is the core operation. It simply appends the raw `video_data` bytes to the open file. Because the file was opened in binary mode (`"wb"` or `"ab"`), no encoding or decoding is necessary.
-   **`try...except`:** The operation is wrapped in a `try...except` block to gracefully handle any potential `IOError` that might occur during the file write (e.g., disk full, permissions error).

### 3. `write_final_metadata` function

```python
def write_final_metadata(json_path, metadata_accumulator, user_id=None):
    """Sorts accumulated metadata and writes it to the final JSON file, including the user ID."""
    try:
        # 1. Sort metadata by chunk index
        sorted_chunk_indices = sorted(metadata_accumulator.keys())
        sorted_metadata = [metadata_accumulator.get(idx) for idx in sorted_chunk_indices]
        
        # 2. Structure the final JSON object
        final_data = {
            "user_id": user_id,
            "gps_data": sorted_metadata
        }
        
        # 3. Open the file and write the JSON
        with open(json_path, "w", encoding="utf-8") as f:
            json.dump(final_data, f, indent=2)
        
        return sorted_metadata
    # ... error handling
```
-   **Purpose:** This function is called once at the end of a session. It takes all the metadata that was collected in memory and writes it to the final `.json` file in a structured and sorted format.
-   **Parameters:**
    -   `json_path`: The full path to the `.json` file where the data should be saved.
    -   `metadata_accumulator`: The dictionary from the in-memory session object that holds all the GPS/timestamp metadata, keyed by chunk index.
    -   `user_id`: The user ID associated with the session.
-   **Logic:**
    1.  **Sort Data:** It first gets all the keys (chunk indices) from the `metadata_accumulator` and sorts them numerically. This is crucial because network latency could cause chunks to arrive out of order. This step ensures the final metadata in the file is in the correct chronological sequence. It then creates a new list, `sorted_metadata`, in the correct order.
    2.  **Structure Data:** It creates a final dictionary, `final_data`, which will be the root object of the JSON file. This object contains the `user_id` and a `gps_data` key, whose value is the `sorted_metadata` list.
    3.  **Write File:** It opens the `json_path` in write mode (`"w"`). **This is important because `"w"` mode will automatically delete any existing content in the file before writing the new content**, which prevents file corruption from multiple finalization attempts. `json.dump()` is then used to serialize the `final_data` dictionary into a pretty-printed JSON string and write it to the file.
-   **Return Value:** It returns the `sorted_metadata` list, although this return value is not currently used in the `ws_handler`.
