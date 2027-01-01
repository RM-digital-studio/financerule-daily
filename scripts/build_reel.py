#!/usr/bin/env python3
"""
Builds an Instagram-compliant vertical 1080x1920 Reel (.mp4) from rendered slide PNGs
and post.json, combining:
  1. Natural English AI voiceover (edge-tts neural narrator) synced to each slide
  2. Warm, copyright-free dark ambient luxury chord progression synthesized cleanly
  3. H.264 + AAC MP4 encoding optimized for Instagram Reels
"""
import asyncio
import json
import math
import os
import struct
import subprocess
import sys
import wave


VOICE_NAME = "en-US-AndrewMultilingualNeural"
VOICE_RATE = "+5%"


def run(cmd):
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"Command failed ({' '.join(cmd[:4])}): {proc.stderr[-800:]}")
    return proc.stdout.strip()


def probe_duration(path):
    out = run([
        "ffprobe", "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        path,
    ])
    return float(out)


def build_slide_scripts(post):
    scripts = [f"{post['title']}. {post.get('subtitle', '')}".strip()]
    for slide in post.get("slides", []):
        heading = slide.get("heading", "").strip()
        body = slide.get("body", "").strip()
        scripts.append(f"{heading}. {body}".strip())
    cta = post.get("ctaHeading", "Save this and follow Finance Rule Daily.").strip()
    scripts.append(f"{cta}. Save this reel and follow Finance Rule Daily for daily AI and wealth playbooks.")
    return scripts


async def synthesize_voiceover(scripts, out_dir):
    try:
        import edge_tts
    except ImportError:
        return None

    voice_files = []
    for idx, text in enumerate(scripts):
        mp3_path = os.path.join(out_dir, f"voice-{idx + 1:02d}.mp3")
        comm = edge_tts.Communicate(text=text, voice=VOICE_NAME, rate=VOICE_RATE)
        await comm.save(mp3_path)
        voice_files.append(mp3_path)
    return voice_files


def generate_ambient_music_wav(wav_path, duration_sec, sample_rate=44100):
    """
    Synthesizes a warm, copyright-free dark ambient chord pad (Am9 -> Fmaj7 -> Cmaj7 -> Em7)
    with gentle stereo drift and smooth fade-in / fade-out.
    """
    chords = [
        [110.00, 220.00, 261.63, 329.63, 493.88],  # Am9
        [87.31,  174.61, 220.00, 261.63, 329.63],  # Fmaj7
        [130.81, 196.00, 246.94, 329.63, 392.00],  # Cmaj7
        [82.41,  164.81, 246.94, 293.66, 392.00],  # Em7
    ]
    chord_len = 4.0
    total_samples = int(duration_sec * sample_rate)
    two_pi = 2.0 * math.pi

    frames = bytearray()
    for n in range(total_samples):
        t = n / sample_rate
        chord_idx = int(t // chord_len) % len(chords)
        local_t = t % chord_len

        # Smooth crossfade envelope inside each 4-second bar
        env = 1.0
        if local_t < 0.6:
            env = local_t / 0.6
        elif local_t > chord_len - 0.6:
            env = (chord_len - local_t) / 0.6

        # Global fade-in / fade-out
        g_env = 1.0
        if t < 1.0:
            g_env = t
        elif t > duration_sec - 1.5:
            g_env = max(0.0, (duration_sec - t) / 1.5)

        # Gentle rhythmic sub-pulse (90 BPM quarter-note feel)
        pulse = 0.82 + 0.18 * math.sin(two_pi * 1.5 * t)

        freqs = chords[chord_idx]
        left = 0.0
        right = 0.0
        for i, f in enumerate(freqs):
            weight = 0.28 if i == 0 else 0.16
            detune = 1.0 + (0.0025 if i % 2 == 0 else -0.0025)
            s_l = math.sin(two_pi * f * t) + 0.25 * math.sin(two_pi * (f * 2.0) * t)
            s_r = math.sin(two_pi * (f * detune) * t + 0.4) + 0.25 * math.sin(two_pi * (f * 2.0 * detune) * t)
            left += weight * s_l
            right += weight * s_r

        amp = env * g_env * pulse * 0.48
        l_val = max(-1.0, min(1.0, left * amp))
        r_val = max(-1.0, min(1.0, right * amp))
        frames += struct.pack("<hh", int(l_val * 32767), int(r_val * 32767))

    with wave.open(wav_path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(frames)


def main():
    if len(sys.argv) < 4:
        print("Usage: build_reel.py <post.json> <frames_dir> <output.mp4>", file=sys.stderr)
        sys.exit(1)

    post_json_path = sys.argv[1]
    frames_dir = sys.argv[2]
    output_mp4 = sys.argv[3]

    with open(post_json_path, "r", encoding="utf-8") as f:
        post = json.load(f)

    frame_files = sorted(
        os.path.join(frames_dir, fn)
        for fn in os.listdir(frames_dir)
        if fn.startswith("reel-") and fn.endswith(".png")
    )
    if not frame_files:
        raise RuntimeError(f"No reel-*.png frames found in {frames_dir}")

    scripts = build_slide_scripts(post)
    if len(scripts) != len(frame_files):
        scripts = (scripts + [""] * len(frame_files))[: len(frame_files)]

    voice_files = None
    try:
        voice_files = asyncio.run(synthesize_voiceover(scripts, frames_dir))
    except Exception as exc:
        print(f"[Reel] edge-tts unavailable ({exc}); continuing with ambient music track.", file=sys.stderr)
        voice_files = None

    segment_mp4s = []
    total_duration = 0.0

    for idx, frame_path in enumerate(frame_files):
        seg_path = os.path.join(frames_dir, f"seg-{idx + 1:02d}.mp4")
        if voice_files and os.path.exists(voice_files[idx]):
            v_dur = probe_duration(voice_files[idx])
            seg_dur = max(2.6, v_dur + 0.45)
            total_duration += seg_dur

            # Render still frame + subtle fade-in/out paired with padded voiceover
            run([
                "ffmpeg", "-y",
                "-loop", "1", "-framerate", "30", "-t", f"{seg_dur:.3f}", "-i", frame_path,
                "-i", voice_files[idx],
                "-filter_complex",
                f"[0:v]scale=1080:1920,fade=t=in:st=0:d=0.22,fade=t=out:st={max(0.1, seg_dur - 0.22):.3f}:d=0.22[v];"
                f"[1:a]aresample=44100,aformat=channel_layouts=stereo,apad=whole_dur={seg_dur:.3f}[a]",
                "-map", "[v]", "-map", "[a]",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
                "-t", f"{seg_dur:.3f}",
                seg_path,
            ])
        else:
            seg_dur = 3.8 if idx == 0 else (4.4 if idx < len(frame_files) - 1 else 3.5)
            total_duration += seg_dur
            run([
                "ffmpeg", "-y",
                "-loop", "1", "-framerate", "30", "-t", f"{seg_dur:.3f}", "-i", frame_path,
                "-f", "lavfi", "-t", f"{seg_dur:.3f}", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100",
                "-filter_complex",
                f"[0:v]scale=1080:1920,fade=t=in:st=0:d=0.25,fade=t=out:st={max(0.1, seg_dur - 0.25):.3f}:d=0.25[v]",
                "-map", "[v]", "-map", "1:a",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
                "-t", f"{seg_dur:.3f}",
                seg_path,
            ])
        segment_mp4s.append(seg_path)

    concat_list = os.path.join(frames_dir, "concat.txt")
    with open(concat_list, "w", encoding="utf-8") as cf:
        for seg in segment_mp4s:
            safe = seg.replace("\\", "/").replace("'", "'\\''")
            cf.write(f"file '{safe}'\n")

    merged_mp4 = os.path.join(frames_dir, "merged-voice.mp4")
    run([
        "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", concat_list,
        "-c", "copy", merged_mp4,
    ])

    music_wav = os.path.join(frames_dir, "ambient-bed.wav")
    generate_ambient_music_wav(music_wav, total_duration + 0.5)

    has_voice = bool(voice_files)
    music_vol = "0.18" if has_voice else "0.60"

    if has_voice:
        audio_filter = (
            f"[0:a]volume=1.05[voice];"
            f"[1:a]lowpass=f=2400,volume={music_vol}[bed];"
            f"[voice][bed]amix=inputs=2:duration=first:dropout_transition=2,alimiter=limit=0.95[aout]"
        )
    else:
        audio_filter = f"[1:a]lowpass=f=2800,volume={music_vol}[aout]"

    run([
        "ffmpeg", "-y",
        "-i", merged_mp4,
        "-i", music_wav,
        "-filter_complex", audio_filter,
        "-map", "0:v", "-map", "[aout]",
        "-c:v", "copy",
        "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
        "-movflags", "+faststart",
        "-shortest",
        output_mp4,
    ])

    size_mb = os.path.getsize(output_mp4) / (1024 * 1024)
    print(f"[Reel] Built {output_mp4} ({total_duration:.1f}s, {size_mb:.2f} MB, voice={'AI' if has_voice else 'music-only'})")


if __name__ == "__main__":
    main()
