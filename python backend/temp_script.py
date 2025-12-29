import os
import json

UPLOAD_DIR = "uploads"
TEMP_DIR = "temp"
video_files = sorted(
    [f for f in os.listdir(UPLOAD_DIR) if f.endswith(".webm")],
    key=lambda f: int(f.split('_')[1])
)
temp_video = os.path.join(TEMP_DIR, "temp_video.mkv")
mkv_options = ["-o", os.path.abspath(temp_video)]
for vf in video_files:
    mkv_options.append(os.path.abspath(os.path.join(UPLOAD_DIR, vf)))

options_file = os.path.join(TEMP_DIR, "mkv_options.json")
with open(options_file, "w") as f:
    json.dump(mkv_options, f, indent=2)
