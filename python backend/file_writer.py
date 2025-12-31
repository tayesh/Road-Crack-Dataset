# python backend/file_writer.py

import os
import json
import traceback

def write_video_chunk(session, video_data):
    """Appends a video data chunk to the session's WebM file."""
    try:
        session["video_file_handle"].write(video_data)
        return True
    except Exception as e:
        print(f"Error writing video chunk for session {session.get('survey_name', 'N/A')}: {e}")
        traceback.print_exc()
        return False

def write_final_metadata(json_path, metadata_accumulator, user_id=None):
    """Sorts accumulated metadata and writes it to the final JSON file, including the user ID."""
    try:
        # Sort metadata by chunk index before writing
        sorted_chunk_indices = sorted(metadata_accumulator.keys())
        sorted_metadata = [metadata_accumulator.get(idx) for idx in sorted_chunk_indices]
        
        # Structure the final JSON with user_id and gps_data
        final_data = {
            "user_id": user_id,
            "gps_data": sorted_metadata
        }
        
        with open(json_path, "w", encoding="utf-8") as f:
            json.dump(final_data, f, indent=2)
        
        print(f"Successfully wrote final metadata (with user ID) to {json_path}")
        return sorted_metadata # Return just the sorted list for post-processing
    except Exception as e:
        print(f"Error writing final metadata to {json_path}: {e}")
        traceback.print_exc()
        return None
