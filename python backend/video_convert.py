# python backend/video_convert.py

import subprocess
import traceback

def convert_webm_to_mkv(webm_path, srt_path, mkv_path):
    """
    Converts a WebM video to MKV using FFmpeg, embedding subtitles.
    Stream-copies codecs for speed and quality preservation.
    """
    command = [
        'ffmpeg',
        '-i', webm_path,      # Input WebM
        '-i', srt_path,       # Input SRT
        '-c', 'copy',         # Stream copy codecs
        '-c:s', 'srt',      # Use a compatible subtitle codec for MKV
        '-y',                 # Overwrite output file
        mkv_path              # Output MKV
    ]
    try:
        print(f"Running FFmpeg command: {' '.join(command)}")
        process = subprocess.run(command, check=True, capture_output=True, text=True, encoding='utf-8')
        if process.stderr:
             print(f"FFmpeg output: {process.stderr.strip()}")
        print(f"Successfully converted to MKV at {mkv_path}")
        return True
    except subprocess.CalledProcessError as e:
        print(f"FFmpeg conversion failed with exit code {e.returncode}. Stderr: {e.stderr.strip()}")
        traceback.print_exc()
        return False
    except FileNotFoundError:
        print("FFmpeg command not found. Make sure FFmpeg is installed and in your system's PATH.")
        traceback.print_exc()
        return False
    except Exception as e:
        print(f"An unexpected error occurred during FFmpeg conversion: {e}")
        traceback.print_exc()
        return False
