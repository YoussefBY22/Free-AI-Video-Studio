"""Transcription d'une reference (meme methode que clip-studio/prep.py).
Usage : python reference_whisper.py <video> <transcript.txt> [langue]"""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "clip-studio"))
import prep

src, out = sys.argv[1], sys.argv[2]
lang = sys.argv[3] if len(sys.argv) > 3 else None
words, lg = prep.transcribe(prep.decode_audio(src), "small", lang)
sents = prep.to_sentences(words)
lines = [f"{int(s['s'] // 60):02d}:{s['s'] % 60:04.1f} {s['text']}" for s in sents]
open(out, "w", encoding="utf-8").write("\n".join(lines) + "\n" if lines else "(aucune voix detectee)\n")
print(f"{len(words)} mots, {len(sents)} phrases, langue {lg}")
