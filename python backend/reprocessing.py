# python backend/reprocessing.py

import os
from subtitle import generate_srt_from_json
from video_convert import convert_webm_to_mkv
from session_manager import DATA_DIR, sanitize_filename

def post_process_session(session_name: str) -> bool:
    """
    Generates SRT and MKV files for a given session name from existing
    .webm and .json files.
    Returns True on success, False on failure.
    """
    sanitized_name = sanitize_filename(session_name)
    session_dir = os.path.join(DATA_DIR, sanitized_name)
    
    webm_path = os.path.join(session_dir, f"{sanitized_name}.webm")
    json_path = os.path.join(session_dir, f"{sanitized_name}.json")
    srt_path = os.path.join(session_dir, "temp_subs.srt")
    mkv_path = os.path.join(session_dir, f"{sanitized_name}.mkv")

    if not os.path.exists(webm_path) or not os.path.exists(json_path):
        print(f"Error during post-processing for '{sanitized_name}': missing webm or json file.")
        return False

    print(f"Post-processing for session '{sanitized_name}'...")
    
    if generate_srt_from_json(json_path, srt_path):
        try:
            convert_webm_to_mkv(webm_path, srt_path, mkv_path)
            print(f"Successfully created '{mkv_path}'.")
            return True
        finally:
            if os.path.exists(srt_path):
                os.remove(srt_path) # Clean up temp file
    else:
        print(f"Skipping MKV generation for session '{sanitized_name}' due to SRT generation failure.")
        return False
    
    return False
