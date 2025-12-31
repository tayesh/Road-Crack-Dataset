# `subtitle.py` Documentation

This document provides a line-by-line explanation of the `subtitle.py` file.

## Overview

`subtitle.py` is a specialized utility module responsible for converting the GPS and timestamp metadata from a session's `.json` file into a standard subtitle format. The format used is SubRip, or `.srt`, which is a simple text-based format widely supported by video players.

The primary purpose of this module is to create a time-stamped text track of the vehicle's location, which can then be "hardcoded" (burned) into the final video file by `ffmpeg`.

---

## Code Explanation

### 1. Imports

```python
import json
import traceback
from datetime import datetime
```
-   **`json`:** The standard Python library used to load and parse the session's `.json` file.
-   **`traceback`:** Used for printing detailed error information if the process fails.
-   **`datetime`:** A powerful library for working with dates and times. It's used here to convert simple millisecond timestamps into the complex `HH:MM:SS,ms` format required by the SRT standard.

### 2. `generate_srt_from_json` function

This is the only function in the module. It orchestrates the entire conversion process.

```python
def generate_srt_from_json(json_path, srt_path):
    """
    Reads a JSON metadata file and generates a SubRip (.srt) subtitle file.
    """
    try:
        # ... logic ...
    except Exception as e:
        # ... error handling
```
-   **`try...except`:** The entire function is wrapped in a `try...except` block to catch any errors during file I/O or data processing and prevent the server from crashing.

#### Step 1: Load JSON Data

```python
        with open(json_path, "r", encoding="utf-8") as f:
            metadata = json.load(f)
```
-   The function opens the session's `.json` file in read mode (`"r"`).
-   `json.load(f)` parses the entire file content into a Python dictionary, which is stored in the `metadata` variable.

#### Step 2: Initialize and Loop

```python
        srt_content = ""
        # Assuming 1-second chunks, each record corresponds to one second.
        for i, record in enumerate(metadata['gps_data']):
            # ... loop body ...
```
-   **`srt_content = ""`:** An empty string is initialized. The content for the entire `.srt` file will be built up by appending to this string.
-   **`for i, record in enumerate(metadata['gps_data']):`:** The code iterates over the `gps_data` list within the loaded `metadata`. The `enumerate` function provides both the index of the item (`i`) and the item itself (`record`). Because the video is recorded in 1-second chunks, the index `i` also represents the current second of the video (0, 1, 2, ...).

#### Step 3: Timestamp Calculation and Formatting

```python
            start_ms = i * 1000
            end_ms = (i + 1) * 1000

            # Convert milliseconds to SRT time format (HH:MM:SS,ms)
            start_dt = datetime.utcfromtimestamp(start_ms / 1000.0)
            end_dt = datetime.utcfromtimestamp(end_ms / 1000.0)
            start_time = f"{start_dt.hour:02}:{start_dt.minute:02}:{start_dt.second:02},{start_ms % 1000:03}"
            end_time = f"{end_dt.hour:02}:{end_dt.minute:02}:{end_dt.second:02},{end_ms % 1000:03}"
```
-   For each record in the loop, it calculates the start and end time for that subtitle entry in milliseconds. For the first record (index `i=0`), the timestamp will be from 0ms to 1000ms. For the second (index `i=1`), it's 1000ms to 2000ms, and so on.
-   It then uses `datetime.utcfromtimestamp()` to convert these millisecond values into `datetime` objects.
-   Finally, it uses an f-string to format the `datetime` objects into the precise `HH:MM:SS,ms` string format required by the SRT standard. For example, `00:00:01,000`.

#### Step 4: GPS Data Formatting

```python
            gps_data = record.get("gps")
            if gps_data and gps_data.get("lat") is not None and gps_data.get("lon") is not None:
                lat = f"{gps_data['lat']:.6f}"
                lon = f"{gps_data['lon']:.6f}"
                subtitle_text = f"Lat: {lat}, Lon: {lon}"
            else:
                subtitle_text = "GPS: No Signal"
```
-   This block safely extracts the GPS data for the current record.
-   **`gps_data = record.get("gps")`:** It uses `.get("gps")` which will return the GPS dictionary if it exists, or `None` if the key is missing (e.g., in a corrupted record).
-   **`if gps_data and ...`:** This robust `if` condition checks that the `gps` object itself is not null, and that it contains both a `lat` and a `lon` value.
-   If all data is present, it formats the latitude and longitude into a string, rounded to 6 decimal places.
-   If any data is missing, it creates a fallback `subtitle_text` of `