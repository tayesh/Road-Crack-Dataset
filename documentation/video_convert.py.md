# `video_convert.py` Documentation

This document provides a line-by-line explanation of the `video_convert.py` file.

## Overview

`video_convert.py` is a utility module that serves as a wrapper around the powerful **FFmpeg** command-line tool. Its sole purpose is to execute a specific `ffmpeg` command to merge the raw `.webm` video file and the generated `.srt` subtitle file into a single, final `.mkv` container file.

**Constraint:** This module has an external dependency. The `ffmpeg` executable must be installed on the server and accessible via the system's PATH for this script to work.

---

## Code Explanation

### 1. Imports

```python
import subprocess
import traceback
```
-   **`subprocess`:** A standard Python library used to run external commands and processes. It's the core of this module, used to execute the `ffmpeg` command.
-   **`traceback`:** Used to print detailed error information for debugging.

### 2. `convert_webm_to_mkv` function

```python
def convert_webm_to_mkv(webm_path, srt_path, mkv_path):
    """
    Converts a WebM video to MKV using FFmpeg, embedding subtitles.
    Stream-copies codecs for speed and quality preservation.
    """
    # ...
```
-   **Purpose:** This function constructs and executes the `ffmpeg` command.
-   **Parameters:**
    -   `webm_path`: The file path for the input `.webm` video.
    -   `srt_path`: The file path for the input `.srt` subtitle file.
    -   `mkv_path`: The desired file path for the final `.mkv` output file.

#### Step 1: Command Construction

```python
    command = [
        'ffmpeg',
        '-i', webm_path,      # Input 1: WebM file
        '-i', srt_path,       # Input 2: SRT file
        '-c', 'copy',         # Command to copy all streams (video, audio)
        '-c:s', 'srt',        # Specify subtitle codec
        '-y',                 # Overwrite output file if it exists
        mkv_path              # The output file path
    ]
```
-   The function defines the command as a list of strings. This is the recommended way to pass commands to `subprocess` as it avoids issues with shell escaping.
-   **FFmpeg Flags Explained:**
    -   `'ffmpeg'`: The command itself.
    -   `'-i', webm_path`: Specifies the first input file (the video).
    -   `'-i', srt_path`: Specifies the second input file (the subtitles).
    -   `'-c', 'copy'`: This is a crucial command for **speed and quality**. It tells `ffmpeg` to "stream copy" all codecs. This means it will take the existing video (VP9) and audio (Opus) streams from the `.webm` container and place them directly into the `.mkv` container **without re-encoding**. This is extremely fast and preserves the original quality perfectly.
    -   `'-c:s', 'srt'`: This explicitly tells `ffmpeg` to use the `srt` codec for the subtitle stream when placing it in the MKV container. While often implicit, being explicit is good practice.
    -   `'-y'`: A flag that means "yes". It automatically overwrites the output file (`mkv_path`) if it already exists, which is useful for the reprocessing endpoint.

#### Step 2: Command Execution and Error Handling

```python
    try:
        print(f"Running FFmpeg command: {' '.join(command)}")
        process = subprocess.run(command, check=True, capture_output=True, text=True, encoding='utf-8')
        if process.stderr:
             print(f"FFmpeg output: {process.stderr.strip()}")
        print(f"Successfully converted to MKV at {mkv_path}")
        return True
    except subprocess.CalledProcessError as e:
        print(f"FFmpeg conversion failed... Stderr: {e.stderr.strip()}")
        return False
    except FileNotFoundError:
        print("FFmpeg command not found...")
        return False
    except Exception as e:
        print(f"An unexpected error occurred...")
        return False
```
-   **`try...except`:** The command execution is wrapped in a comprehensive `try...except` block to handle several potential failure modes.
-   **`subprocess.run(...)`:** This function executes the command.
    -   `command`: The list of command arguments.
    -   `check=True`: If the command returns a non-zero exit code (which indicates an error), this flag will cause a `CalledProcessError` exception to be raised automatically.
    -   `capture_output=True`: Captures the `stdout` and `stderr` streams from the `ffmpeg` process.
    -   `text=True, encoding='utf-8'`: Decodes the captured `stdout` and `stderr` as text.
-   **Success Case:** If `subprocess.run` completes without raising an exception, it means `ffmpeg` exited successfully (exit code 0). The code prints any output from `stderr` (ffmpeg often prints informational data here) and returns `True`.
-   **`except subprocess.CalledProcessError as e`:** This catches errors from the `ffmpeg` process itself (e.g., corrupted input file, invalid command). It prints the error message from `stderr` and returns `False`.
-   **`except FileNotFoundError:`:** This is a crucial exception handler. It catches the error that occurs if the `ffmpeg` command itself is not found on the system's PATH. It prints a user-friendly message and returns `False`.
-   **`except Exception as e:`:** A final catch-all for any other unexpected errors.
