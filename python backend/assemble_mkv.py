import os
import json
import subprocess
import pysrt

# ---------------- CONFIG ----------------
UPLOAD_DIR = "uploads"        # folder containing MediaRecorder .webm chunks
METADATA_DIR = "metadata"     # folder containing metadata JSON files
OUTPUT_FILE = "output.mkv"    # final MKV output
TEMP_DIR = "temp"             # temporary files
FPS = 25                      # approximate FPS of recording
# ---------------------------------------

os.makedirs(TEMP_DIR, exist_ok=True)

# --- Step 1: Use mkvmerge to correctly append all video chunks ---
# Find all webm files
all_files = [f for f in os.listdir(UPLOAD_DIR) if f.endswith(".webm")]
if not all_files:
    raise ValueError("No video chunks found in uploads folder!")

# Sort files numerically based on the chunk number in the filename
# e.g., "chunk_99_..." should come before "chunk_100_..."
video_files = sorted(
    all_files,
    key=lambda f: int(f.split('_')[1])
)

temp_video = os.path.join(TEMP_DIR, "temp_video.mkv")

# mkvmerge command construction
# A more robust syntax uses parentheses to group all files for appending.
# Format: mkvmerge -o output.mkv ( file1.webm file2.webm ... )
cmd_merge = [r"C:\Program Files\MKVToolNix\mkvmerge.exe", "-o", temp_video]
# Add the opening parenthesis
cmd_merge.append("(")
# Add all the sorted video files
for vf in video_files:
    cmd_merge.append(os.path.join(UPLOAD_DIR, vf))
# Add the closing parenthesis
cmd_merge.append(")")

print("Using mkvmerge to combine chunks...")
try:
    subprocess.run(cmd_merge, check=True, capture_output=True, text=True)
    print("Successfully merged chunks with mkvmerge.")
except subprocess.CalledProcessError as e:
    print("--- mkvmerge Error ---")
    print("Command:", e.cmd)
    print("Exit Code:", e.returncode)
    print("Stdout:", e.stdout)
    print("Stderr:", e.stderr)
    print("----------------------")
    raise

# --- Step 2, 3 are now replaced by Step 1 ---

# --- Step 4 (was 5): Convert metadata JSON -> SRT subtitles ---
# Sort metadata files numerically to ensure correct timestamp order
all_metadata = [f for f in os.listdir(METADATA_DIR) if f.endswith(".json")]
metadata_files = sorted(
    all_metadata,
    key=lambda f: int(f.split('_')[1])
)

# Load all frames into a single list to find the start time
all_frames = []
for mf in metadata_files:
    try:
        with open(os.path.join(METADATA_DIR, mf), "r") as f:
            all_frames.extend(json.load(f))
    except Exception as e:
        print(f"Warning: Failed to process metadata file {mf}: {e}")

if not all_frames:
    raise ValueError("No frame metadata found!")

# Normalize timestamps: find the first timestamp and subtract it from all others
start_time = all_frames[0]["timestamp"]
subs = pysrt.SubRipFile()

for frame in all_frames:
    try:
        # Calculate start and end times relative to the recording start
        start_ms = int(frame["timestamp"] - start_time)
        end_ms = start_ms + int(1000 / FPS)  # approximate frame duration

        start = pysrt.SubRipTime(milliseconds=start_ms)
        end = pysrt.SubRipTime(milliseconds=end_ms)

        gps = frame.get("gps", {})
        text = f"Frame {frame['frameId']}"
        if gps:
            text += f" | Lat: {gps.get('lat', 'N/A')} Lon: {gps.get('lon', 'N/A')}"

        subs.append(pysrt.SubRipItem(index=len(subs)+1, start=start, end=end, text=text))
    except Exception as e:
        print(f"Warning: Failed to process frame data: {frame}. Error: {e}")

srt_file = os.path.join(TEMP_DIR, "metadata_subs.srt")
subs.save(srt_file, encoding="utf-8")
print("Subtitle file created:", srt_file)

# --- Step 5: Merge video + subtitles into final MKV ---
cmd_final = [
    "ffmpeg",
    "-y",
    "-i", temp_video,
    "-i", srt_file,
    "-c:v", "copy",
    "-c:a", "copy",
    "-c:s", "srt",
    # Add metadata to the subtitle track to set language
    "-metadata:s:s:0", "language=eng",
    OUTPUT_FILE
]
subprocess.run(cmd_final, check=True)
print("Final MKV created:", OUTPUT_FILE)

# --- Step 6: Cleanup temporary files ---
if os.path.exists(temp_video):
    os.remove(temp_video)
# Keep the SRT file for inspection for now
# if os.path.exists(srt_file):
#     os.remove(srt_file)

# Also remove a file that might exist from previous failed runs
concat_list_path = os.path.join(TEMP_DIR, "concat_list.txt")
if os.path.exists(concat_list_path):
    os.remove(concat_list_path)

print("Temporary files cleaned up. Done!")
