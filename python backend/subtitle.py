# python backend/subtitle.py

import json
import traceback
from datetime import datetime

def generate_srt_from_json(json_path, srt_path):
    """
    Reads a JSON metadata file and generates a SubRip (.srt) subtitle file.
    """
    try:
        with open(json_path, "r", encoding="utf-8") as f:
            metadata = json.load(f)

        srt_content = ""
        # Assuming 1-second chunks, each record corresponds to one second.
        for i, record in enumerate(metadata['gps_data']):
            start_ms = i * 1000
            end_ms = (i + 1) * 1000

            # Convert milliseconds to SRT time format (HH:MM:SS,ms)
            start_dt = datetime.utcfromtimestamp(start_ms / 1000.0)
            end_dt = datetime.utcfromtimestamp(end_ms / 1000.0)
            start_time = f"{start_dt.hour:02}:{start_dt.minute:02}:{start_dt.second:02},{start_ms % 1000:03}"
            end_time = f"{end_dt.hour:02}:{end_dt.minute:02}:{end_dt.second:02},{end_ms % 1000:03}"
            
            # Format GPS data for subtitle text
            gps_data = record.get("gps")
            if gps_data and gps_data.get("lat") is not None and gps_data.get("lon") is not None:
                lat = f"{gps_data['lat']:.6f}"
                lon = f"{gps_data['lon']:.6f}"
                subtitle_text = f"Lat: {lat}, Lon: {lon}"
            else:
                subtitle_text = "GPS: No Signal"

            srt_content += f"{i + 1}\n"
            srt_content += f"{start_time} --> {end_time}\n"
            srt_content += f"{subtitle_text}\n\n"

        with open(srt_path, "w", encoding="utf-8") as f:
            f.write(srt_content)
        print(f"Successfully generated SRT file at {srt_path}")
        return True
    except Exception as e:
        print(f"Error generating SRT file from {json_path}: {e}")
        traceback.print_exc()
        return False
