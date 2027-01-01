#!/usr/bin/env python3
"""
Builds a high-retention viral vertical 1080x1920 Instagram Reel (.mp4):
  1. Natural AI English Voiceover (edge-tts neural voice: en-US-BrianNeural)
     with exact word-level timestamps (WordBoundary events)
  2. LIVE WORD-BY-WORD KINETIC CAPTIONS (Hormozi / Dan Koe / Ali Abdaal style)
     burned in ASS format with active-word bright highlight in the center-lower stage
  3. Smooth cinematic Ken Burns zoom motion on each editorial visual beat
  4. Copyright-free 88 BPM lo-fi wealth beat (Rhodes chords + sub-bass + soft kick/snare/hat)
"""
import asyncio
import json
import math
import os
import random
import struct
import subprocess
import sys
import wave


VOICE_NAME = "en-US-BrianNeural"
VOICE_RATE = "+8%"


def run(cmd):
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"Command failed ({' '.join(cmd[:5])}): {proc.stderr[-900:]}")
    return proc.stdout.strip()


def probe_duration(path):
    out = run([
        "ffprobe", "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        path,
    ])
    return float(out)


def build_punchy_scripts(post):
    """Creates tight, conversational, high-retention spoken narration per visual beat."""
    scripts = [f"{post['title']}. {post.get('subtitle', '')}".strip()]
    for idx, slide in enumerate(post.get("slides", []), start=1):
        heading = slide.get("heading", "").strip()
        body = slide.get("body", "").strip()
        scripts.append(f"Number {idx}: {heading}. {body}".strip())
    cta = post.get("ctaHeading", "Build smarter money systems.").strip()
    scripts.append(f"{cta} Save this reel right now and follow Finance Rule Daily.")
    return scripts


async def synthesize_voice_with_timings(scripts, out_dir):
    """
    Uses edge-tts to generate per-slide MP3 voiceovers AND capture exact
    per-word timestamps (start_sec, end_sec, text) for live kinetic captions!
    """
    try:
        import edge_tts
    except ImportError:
        return None

    results = []
    for idx, text in enumerate(scripts):
        mp3_path = os.path.join(out_dir, f"voice-{idx + 1:02d}.mp3")
        comm = edge_tts.Communicate(text=text, voice=VOICE_NAME, rate=VOICE_RATE, boundary="WordBoundary")
        words = []
        with open(mp3_path, "wb") as audio_file:
            async for chunk in comm.stream():
                if chunk["type"] == "audio":
                    audio_file.write(chunk["data"])
                elif chunk["type"] == "WordBoundary":
                    start_s = chunk["offset"] / 10_000_000.0
                    dur_s = chunk["duration"] / 10_000_000.0
                    words.append({
                        "text": chunk["text"],
                        "start": start_s,
                        "end": start_s + max(0.08, dur_s),
                    })
        results.append({"mp3": mp3_path, "words": words})
    return results


def fmt_ass_time(sec):
    sec = max(0.0, sec)
    h = int(sec // 3600)
    m = int((sec % 3600) // 60)
    s = int(sec % 60)
    cs = int(round((sec - int(sec)) * 100))
    if cs >= 100:
        cs = 99
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def escape_ass(text):
    return text.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}")


def write_kinetic_ass(all_words, ass_path):
    """
    Creates viral 3-word phrase kinetic captions with LIVE active-word highlight
    in electric emerald/gold, positioned cleanly in the center-lower safe zone (y ~ 1340).
    """
    header = """[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Kinetic,Arial Black,74,&H00F6F2E9,&H0034D399,&H00080A0D,&H80000000,-1,0,0,0,100,100,1,0,1,7,3,5,70,70,470,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    # Group words into crisp 3-word chunks (max ~18 chars per chunk)
    chunks = []
    cur = []
    cur_len = 0
    for w in all_words:
        t = w["text"].strip()
        if not t:
            continue
        if cur and (len(cur) >= 3 or cur_len + len(t) > 19):
            chunks.append(cur)
            cur = []
            cur_len = 0
        cur.append(w)
        cur_len += len(t) + 1
    if cur:
        chunks.append(cur)

    lines = [header]
    for chunk in chunks:
        # For each word in the 3-word chunk, render an event highlighting THAT word in bright gold/emerald
        for active_idx, active_w in enumerate(chunk):
            ev_start = active_w["start"]
            if active_idx + 1 < len(chunk):
                ev_end = max(ev_start + 0.06, chunk[active_idx + 1]["start"])
            else:
                ev_end = max(ev_start + 0.14, active_w["end"] + 0.06)

            parts = []
            for j, w in enumerate(chunk):
                word_txt = escape_ass(w["text"].upper())
                if j == active_idx:
                    # Bright electric emerald-mint pop + slight scale boost
                    parts.append(r"{\c&H0081D334&\fscx108\fscy108}" + word_txt + r"{\c&H00F6F2E9&\fscx100\fscy100}")
                else:
                    parts.append(word_txt)
            # Position cleanly in the reserved dark caption stage (x=540, y=1320)
            styled_text = r"{\an5\pos(540,1320)}" + " ".join(parts)
            lines.append(
                f"Dialogue: 0,{fmt_ass_time(ev_start)},{fmt_ass_time(ev_end)},Kinetic,,0,0,0,,{styled_text}\n"
            )

    with open(ass_path, "w", encoding="utf-8") as f:
        f.writelines(lines)


def generate_lofi_beat_wav(wav_path, sample_rate=44100):
    """
    Synthesizes a sleek, copyright-free 88 BPM dark lo-fi wealth beat (4 bars = 10.909s loop):
      - Warm Rhodes electric-piano chords (Am9 -> Fmaj7 -> Dm9 -> E7)
      - Deep sub-bass root pulse
      - Subtle lo-fi punchy kick, soft brushed snare, and rhythmic hi-hat groove
    """
    bpm = 88.0
    beat_sec = 60.0 / bpm
    bar_sec = beat_sec * 4.0
    chords = [
        (110.00, [220.00, 261.63, 329.63, 392.00, 493.88]),  # Am9
        (87.31,  [174.61, 220.00, 261.63, 329.63]),          # Fmaj7
        (73.42,  [146.83, 220.00, 261.63, 329.63]),          # Dm9
        (82.41,  [164.81, 207.65, 246.94, 293.66]),          # E7
    ]
    total_sec = bar_sec * len(chords)
    total_samples = int(total_sec * sample_rate)
    two_pi = 2.0 * math.pi
    rng = random.Random(42)

    frames = bytearray()
    for n in range(total_samples):
        t = n / sample_rate
        bar_idx = int(t // bar_sec) % len(chords)
        bar_t = t % bar_sec
        beat_pos = bar_t / beat_sec  # 0.0 to 4.0
        beat_frac = beat_pos % 1.0
        eighth_frac = (beat_pos * 2.0) % 1.0

        bass_f, chord_freqs = chords[bar_idx]

        # 1. Warm Rhodes chord strike on beat 0 & gentle sustain decay
        chord_env = min(1.0, bar_t / 0.04) * math.exp(-bar_t * 0.55)
        rhodes_l = 0.0
        rhodes_r = 0.0
        for i, f in enumerate(chord_freqs):
            det = 1.0 + (0.002 if i % 2 == 0 else -0.002)
            tone = math.sin(two_pi * f * t) + 0.18 * math.sin(two_pi * f * 2.0 * t) * math.exp(-bar_t * 2.2)
            rhodes_l += tone * 0.16
            rhodes_r += math.sin(two_pi * f * det * t + 0.25) * 0.16

        # 2. Deep warm sub-bass following root
        sub_env = min(1.0, bar_t / 0.03) * math.exp(-bar_t * 0.4)
        sub = math.sin(two_pi * bass_f * t) * 0.28 * sub_env

        # 3. Soft lo-fi kick on beats 0 and 2.5
        kick = 0.0
        for k_beat in (0.0, 2.5):
            dt = (beat_pos - k_beat) * beat_sec
            if 0.0 <= dt < 0.18:
                k_freq = 48.0 + 95.0 * math.exp(-dt * 32.0)
                kick += math.sin(two_pi * k_freq * dt) * math.exp(-dt * 18.0) * 0.42

        # 4. Crisp brushed lo-fi snare on beats 1 and 3
        snare = 0.0
        for s_beat in (1.0, 3.0):
            dt = (beat_pos - s_beat) * beat_sec
            if 0.0 <= dt < 0.11:
                noise = (rng.random() * 2.0 - 1.0)
                snare += (noise * 0.55 + math.sin(two_pi * 195.0 * dt) * 0.45) * math.exp(-dt * 28.0) * 0.20

        # 5. Subtle 8th-note closed hi-hat groove
        hat = 0.0
        hat_dt = eighth_frac * (beat_sec * 0.5)
        if hat_dt < 0.035:
            hat = (rng.random() * 2.0 - 1.0) * math.exp(-hat_dt * 95.0) * 0.065

        left = rhodes_l * chord_env + sub + kick + snare + hat
        right = rhodes_r * chord_env + sub + kick + snare + hat * 0.9

        l_val = max(-1.0, min(1.0, left * 0.72))
        r_val = max(-1.0, min(1.0, right * 0.72))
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

    scripts = build_punchy_scripts(post)
    if len(scripts) != len(frame_files):
        scripts = (scripts + [""] * len(frame_files))[: len(frame_files)]

    voice_data = None
    try:
        voice_data = asyncio.run(synthesize_voice_with_timings(scripts, frames_dir))
    except Exception as exc:
        print(f"[Reel] edge-tts unavailable ({exc}); continuing with lo-fi beat.", file=sys.stderr)
        voice_data = None

    segment_mp4s = []
    global_words = []
    cursor_sec = 0.0

    for idx, frame_path in enumerate(frame_files):
        seg_path = os.path.join(frames_dir, f"seg-{idx + 1:02d}.mp4")
        has_seg_voice = bool(voice_data and idx < len(voice_data) and os.path.exists(voice_data[idx]["mp3"]))

        if has_seg_voice:
            mp3_path = voice_data[idx]["mp3"]
            v_dur = probe_duration(mp3_path)
            seg_dur = max(2.2, v_dur + 0.30)
            for w in voice_data[idx]["words"]:
                global_words.append({
                    "text": w["text"],
                    "start": cursor_sec + w["start"],
                    "end": cursor_sec + w["end"],
                })
        else:
            seg_dur = 3.2 if idx == 0 else (3.8 if idx < len(frame_files) - 1 else 3.0)

        frames_count = max(30, int(round(seg_dur * 30)))
        # Smooth Ken Burns subtle push-in zoom (1.00 -> 1.055) at 30fps
        zoom_step = 0.055 / frames_count
        zoom_filter = (
            f"scale=1188:2112,"
            f"zoompan=z='min(zoom+{zoom_step:.6f},1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
            f"d={frames_count}:s=1080x1920:fps=30,"
            f"fade=t=in:st=0:d=0.18,fade=t=out:st={max(0.1, seg_dur - 0.18):.3f}:d=0.18"
        )

        if has_seg_voice:
            run([
                "ffmpeg", "-y",
                "-i", frame_path,
                "-i", voice_data[idx]["mp3"],
                "-filter_complex",
                f"[0:v]{zoom_filter}[v];"
                f"[1:a]aresample=44100,aformat=channel_layouts=stereo,apad=whole_dur={seg_dur:.3f}[a]",
                "-map", "[v]", "-map", "[a]",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
                "-t", f"{seg_dur:.3f}",
                seg_path,
            ])
        else:
            run([
                "ffmpeg", "-y",
                "-i", frame_path,
                "-f", "lavfi", "-t", f"{seg_dur:.3f}", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100",
                "-filter_complex", f"[0:v]{zoom_filter}[v]",
                "-map", "[v]", "-map", "1:a",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
                "-t", f"{seg_dur:.3f}",
                seg_path,
            ])

        segment_mp4s.append(seg_path)
        cursor_sec += seg_dur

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

    beat_wav = os.path.join(frames_dir, "lofi-beat.wav")
    generate_lofi_beat_wav(beat_wav)

    has_voice = bool(voice_data)
    beat_vol = "0.17" if has_voice else "0.62"
    fade_out_start = max(0.5, cursor_sec - 1.2)

    if has_voice:
        audio_filter = (
            f"[0:a]volume=1.18[voice];"
            f"[1:a]lowpass=f=3200,volume={beat_vol},afade=t=in:st=0:d=0.6,afade=t=out:st={fade_out_start:.2f}:d=1.2[bed];"
            f"[voice][bed]amix=inputs=2:duration=first:dropout_transition=2,alimiter=limit=0.95[aout]"
        )
    else:
        audio_filter = (
            f"[1:a]lowpass=f=3600,volume={beat_vol},afade=t=in:st=0:d=0.6,afade=t=out:st={fade_out_start:.2f}:d=1.2[aout]"
        )

    if global_words:
        ass_path = os.path.join(frames_dir, "captions.ass")
        write_kinetic_ass(global_words, ass_path)
        # Escape path cleanly for ffmpeg ass filter (handles Windows drive colon too)
        ass_escaped = ass_path.replace("\\", "/").replace(":", "\\:")
        run([
            "ffmpeg", "-y",
            "-i", merged_mp4,
            "-stream_loop", "-1", "-i", beat_wav,
            "-filter_complex", f"[0:v]ass='{ass_escaped}'[vout];{audio_filter}",
            "-map", "[vout]", "-map", "[aout]",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
            "-movflags", "+faststart",
            "-shortest",
            output_mp4,
        ])
    else:
        run([
            "ffmpeg", "-y",
            "-i", merged_mp4,
            "-stream_loop", "-1", "-i", beat_wav,
            "-filter_complex", audio_filter,
            "-map", "0:v", "-map", "[aout]",
            "-c:v", "copy",
            "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
            "-movflags", "+faststart",
            "-shortest",
            output_mp4,
        ])

    size_mb = os.path.getsize(output_mp4) / (1024 * 1024)
    print(
        f"[Reel] Built {output_mp4} ({cursor_sec:.1f}s, {size_mb:.2f} MB, "
        f"voice={'AI+' + str(len(global_words)) + 'w-captions' if global_words else 'beat-only'})"
    )


if __name__ == "__main__":
    main()
