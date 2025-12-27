import subprocess
from pathlib import Path
from typing import Optional


def transcode_to_lowres(input_path: Path, output_path: Path) -> bool:
    """
    Transcode video to FullHD (1080p, H.264, 10mbps bitrate).
    All videos are converted to 1920x1080 at 10Mbps video bitrate.
    Returns True on success, False on failure.
    """
    try:
        _ = subprocess.run(
            [
                "ffmpeg",
                "-i", str(input_path),
                "-vf", "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2",
                "-c:v", "libx264",
                "-preset", "medium",
                "-b:v", "10M",
                "-maxrate", "10M",
                "-bufsize", "20M",
                "-c:a", "aac",
                "-b:a", "192k",
                "-movflags", "+faststart",
                "-y",
                str(output_path),
            ],
            check=True,
            capture_output=True,
            text=True,
            timeout=600,  # 10 min max for larger files
        )
        return True
    except subprocess.CalledProcessError as e:
        error_msg = e.stderr if isinstance(e.stderr, str) else (e.stderr.decode() if e.stderr else "No stderr")
        print(f"Transcoding failed: {e}")
        print(f"FFmpeg stderr: {error_msg}")
        return False
    except subprocess.TimeoutExpired as e:
        print(f"Transcoding timeout: {e}")
        return False
    except Exception as e:
        print(f"Unexpected transcoding error: {e}")
        return False


def get_video_duration(video_path: Path) -> Optional[int]:
    """Extract video duration in seconds using ffprobe."""
    try:
        result = subprocess.run(
            [
                "ffprobe",
                "-v", "error",
                "-show_entries", "format=duration",
                "-of", "default=noprint_wrappers=1:nokey=1",
                str(video_path),
            ],
            capture_output=True,
            text=True,
            check=True,
        )
        duration = float(result.stdout.strip())
        return int(duration)
    except (subprocess.CalledProcessError, ValueError):
        return None

