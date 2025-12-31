# `reprocessing.py` Documentation

This document provides a line-by-line explanation of the `reprocessing.py` file.

## Overview

`reprocessing.py` contains the logic for the post-processing pipeline. Its purpose is to take the raw data files saved by the `session_manager` (`.webm` and `.json`) and convert them into the final, user-facing `.mkv` video file with embedded subtitles.

This logic was extracted into its own module so it could be reused by both the real-time `ws_handler` (when a session finishes uploading) and the on-demand `main.py` `/reprocess` endpoint.

---

## Code Explanation

### 1. Imports

```python
import os
from subtitle import generate_srt_from_json
from video_convert import convert_webm_to_mkv
from session_manager import DATA_DIR, sanitize_filename
```
-   **`os`:** Used for building file system paths (`os.path.join`) and checking for file existence (`os.path.exists`).
-   **`generate_srt_from_json`:** The function from `subtitle.py` that reads a session's JSON file and creates a SubRip subtitle file from the GPS data.
-   **`convert_webm_to_mkv`:** The function from `video_convert.py` that uses `ffmpeg` to merge the video and subtitle files.
-   **`DATA_DIR`, `sanitize_filename`:** Utilities imported from `session_manager` to ensure file paths are constructed correctly.

### 2. `post_process_session` function

```python
def post_process_session(session_name: str) -> bool:
    """
    Generates SRT and MKV files for a given session name from existing
    .webm and .json files.
    Returns True on success, False on failure.
    """
    # ...
```
-   **`def post_process_session(...)`:** Defines the single function in this module.
-   **Parameters:** It takes one argument, `session_name`, which is the unique name of the session to be processed (e.g., `"Dedd"`).
-   **Return Value:** It returns a boolean (`True` or `False`) to indicate whether the entire pipeline was successful.

#### Step 1: Path Construction

```python
    sanitized_name = sanitize_filename(session_name)
    session_dir = os.path.join(DATA_DIR, sanitized_name)
    
    webm_path = os.path.join(session_dir, f"{sanitized_name}.webm")
    json_path = os.path.join(session_dir, f"{sanitized_name}.json")
    srt_path = os.path.join(session_dir, "temp_subs.srt")
    mkv_path = os.path.join(session_dir, f"{sanitized_name}.mkv")
```
-   The function begins by constructing the full, absolute paths for all the files it needs to work with:
    -   The input `.webm` (raw video) file.
    -   The input `.json` (metadata) file.
    -   The temporary `.srt` (subtitle) file that will be created.
    -   The final output `.mkv` (processed video) file.

#### Step 2: Input Validation

```python
    if not os.path.exists(webm_path) or not os.path.exists(json_path):
        print(f"Error during post-processing for ...: missing webm or json file.")
        return False
```
-   This is a critical guard clause. It checks if the necessary input files (`.webm` and `.json`) actually exist. If either is missing, processing is impossible, so it prints an error and returns `False` immediately.

#### Step 3: SRT Generation

```python
    if generate_srt_from_json(json_path, srt_path):
        # ... MKV generation ...
    else:
        print(f"Skipping MKV generation ... due to SRT generation failure.")
        return False
```
-   The function calls `generate_srt_from_json`, passing the input JSON path and the desired output path for the temporary subtitle file.
-   This `if` statement checks the boolean return value. If `generate_srt_from_json` returns `False` (indicating an error), the `else` block is executed, an error is printed, and the entire function exits with `False`.

#### Step 4: MKV Generation and Cleanup

```python
    if generate_srt_from_json(...):
        try:
            convert_webm_to_mkv(webm_path, srt_path, mkv_path)
            print(f"Successfully created '{mkv_path}'.")
            return True
        finally:
            if os.path.exists(srt_path):
                os.remove(srt_path) # Clean up temp file
```
-   This block only runs if the SRT generation was successful.
-   **`try...finally`:** This is a very important structure for resource management.
    -   **`try`:** Inside the `try` block, it calls `convert_webm_to_mkv` to execute the final, potentially long-running `ffmpeg` command. If successful, it prints a success message and returns `True`.
    -   **`finally`:** The `finally` block is **guaranteed** to execute, regardless of whether the `try` block succeeded, failed, or returned. Its purpose here is to clean up the temporary subtitle file (`temp_subs.srt`). This ensures that no temporary files are left cluttering the session directory.
