import asyncio, subprocess, os, edge_tts
# (texte, debit, hauteur, pause apres en s)
A = [("Ugh. Another night, and still zero sales.", "-12%", "-6Hz", 0.35),
     ("Wait, I actually need customers?", "+8%", "+10Hz", 0.35),
     ("My first thousand dollars!", "+6%", "+4Hz", 0.2)]
B = [("Uuugh.", "-45%", "-28Hz", 0.45), ("Another night,", "-22%", "-14Hz", 0.12), ("and still, zero sales.", "-28%", "-22Hz", 0.5),
     ("Wait.", "+0%", "+30Hz", 0.25), ("I actually need customers?!", "+18%", "+38Hz", 0.5),
     ("My first", "+10%", "+25Hz", 0.0), ("thousand dollars!", "+22%", "+48Hz", 0.2)]
async def synth(parts, voice, name, post=None):
    files = []
    for i, (t, r, p, pause) in enumerate(parts):
        f = f"_{name}_{i}.mp3"
        for attempt in range(5):
            try:
                await edge_tts.Communicate(t, voice, rate=r, pitch=p).save(f)
                if os.path.getsize(f) > 500: break
            except Exception as e:
                await asyncio.sleep(2)
        files.append((f, pause))
    args = ["ffmpeg", "-y", "-v", "error"]
    for f, _ in files: args += ["-i", f]
    fc = "".join(f"[{i}:a]aresample=48000,silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,apad=pad_dur={p}[a{i}];" for i, (_, p) in enumerate(files))
    fc += "".join(f"[a{i}]" for i in range(len(files))) + f"concat=n={len(files)}:v=0:a=1" + (("," + post) if post else "") + "[o]"
    subprocess.run(args + ["-filter_complex", fc, "-map", "[o]", "-b:a", "160k", name + ".mp3"], check=True)
    for f, _ in files: os.remove(f)
    print("ok", name)
async def main():
    await synth(A, "en-US-AndrewNeural", "A_actuelle")
    await synth(B, "en-US-AndrewMultilingualNeural", "B_jouee_par_morceaux")
    await synth(B, "en-US-AndrewMultilingualNeural", "C_voix_de_personnage", post="rubberband=pitch=1.16:formant=preserved,acompressor=threshold=-18dB:ratio=3:makeup=3")
asyncio.run(main())
