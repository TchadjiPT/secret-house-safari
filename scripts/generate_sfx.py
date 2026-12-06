import os
import wave
import numpy as np

os.makedirs("assets/audio", exist_ok=True)
SR = 24000

def save_wav(path, samples):
    samples = np.clip(samples, -1.0, 1.0)
    pcm = (samples * 32767.0).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())

# 1. Footstep: wood floor (warm hollow tap)
t = np.linspace(0, 0.14, int(SR * 0.14), endpoint=False)
wood = (np.sin(2 * np.pi * 165 * np.exp(-t * 14) * t) * 0.6 +
        np.random.normal(0, 0.15, len(t)) * np.exp(-t * 35)) * np.exp(-t * 22)
save_wav("assets/audio/sfx_step_wood.wav", wood * 0.85)

# 2. Footstep: rug (soft muffled thud)
t = np.linspace(0, 0.12, int(SR * 0.12), endpoint=False)
noise = np.convolve(np.random.normal(0, 1, len(t)), np.ones(12)/12, mode="same")
rug = (np.sin(2 * np.pi * 95 * t) * 0.35 + noise * 0.25) * np.exp(-t * 28)
save_wav("assets/audio/sfx_step_rug.wav", rug * 0.75)

# 3. Footstep: grass (crisp rustle)
t = np.linspace(0, 0.16, int(SR * 0.16), endpoint=False)
grass_n = np.random.normal(0, 1, len(t))
grass_hp = np.diff(grass_n, prepend=0)
grass = grass_hp * 0.35 * np.exp(-t * 18) * (0.6 + 0.4 * np.sin(2 * np.pi * 32 * t))
save_wav("assets/audio/sfx_step_grass.wav", grass * 0.8)

# 4. Father's heavy footstep (booming low thump + floor creak)
t = np.linspace(0, 0.28, int(SR * 0.28), endpoint=False)
heavy = (np.sin(2 * np.pi * (82 * np.exp(-t * 8) + 38) * t) * 0.85 +
         np.sin(2 * np.pi * 140 * t) * 0.2 * np.exp(-t * 20) +
         np.random.normal(0, 0.12, len(t)) * np.exp(-t * 24)) * np.exp(-t * 10)
save_wav("assets/audio/sfx_step_heavy.wav", heavy * 0.95)

# 5. Grandma gentle humming cue (warm 3-note cozy hum)
dur = 1.15
t = np.linspace(0, dur, int(SR * dur), endpoint=False)
hum = np.zeros_like(t)
notes = [(0.0, 0.35, 329.63), (0.36, 0.35, 392.00), (0.72, 0.42, 349.23)]
for start, nd, freq in notes:
    mask = (t >= start) & (t < start + nd)
    lt = t[mask] - start
    vib = 1.0 + 0.008 * np.sin(2 * np.pi * 5.2 * lt)
    env = np.sin(np.pi * lt / nd) ** 0.7
    tone = (np.sin(2 * np.pi * freq * vib * lt) * 0.6 +
            np.sin(2 * np.pi * freq * 2 * vib * lt) * 0.18 +
            np.sin(2 * np.pi * freq * 3 * vib * lt) * 0.05)
    hum[mask] = tone * env
save_wav("assets/audio/sfx_grandma_hum.wav", hum * 0.55)

# 6. Wind-up toy rattle/chime
dur = 1.0
t = np.linspace(0, dur, int(SR * dur), endpoint=False)
toy = np.zeros_like(t)
for i in range(8):
    st = i * 0.11
    m = (t >= st) & (t < st + 0.09)
    lt = t[m] - st
    f = [587.3, 783.9, 659.2, 880.0][i % 4]
    click = np.random.normal(0, 0.2, len(lt)) * np.exp(-lt * 80)
    ding = np.sin(2 * np.pi * f * lt) * np.exp(-lt * 24) * 0.5
    toy[m] += click + ding
save_wav("assets/audio/sfx_toy_rattle.wav", toy * 0.85)

# 7. Pickup chime
dur = 0.42
t = np.linspace(0, dur, int(SR * dur), endpoint=False)
pickup = np.zeros_like(t)
for idx, f in enumerate([523.25, 659.25, 783.99, 1046.5]):
    st = idx * 0.065
    m = t >= st
    lt = t[m] - st
    pickup[m] += np.sin(2 * np.pi * f * lt) * np.exp(-lt * 12) * 0.35
save_wav("assets/audio/sfx_pickup.wav", pickup)

# 8. UI click
t = np.linspace(0, 0.06, int(SR * 0.06), endpoint=False)
ui_click = np.sin(2 * np.pi * (680 * np.exp(-t * 35) + 280) * t) * np.exp(-t * 45) * 0.65
save_wav("assets/audio/sfx_ui_click.wav", ui_click)

# 9. Door unlock
dur = 0.45
t = np.linspace(0, dur, int(SR * dur), endpoint=False)
clack = np.random.normal(0, 0.35, len(t)) * np.exp(-t * 55)
chime = (np.sin(2 * np.pi * 587.3 * t) + np.sin(2 * np.pi * 880.0 * t)) * 0.28 * np.exp(-t * 9)
save_wav("assets/audio/sfx_door_unlock.wav", clack + chime)

# 10. Alert notice
t = np.linspace(0, 0.26, int(SR * 0.26), endpoint=False)
freq_sweep = 440 + 480 * (t / 0.26)
notice = np.sin(2 * np.pi * freq_sweep * t) * np.exp(-t * 8) * 0.55
save_wav("assets/audio/sfx_alert_notice.wav", notice)

# 11. Caught sting
dur = 0.65
t = np.linspace(0, dur, int(SR * dur), endpoint=False)
f_drop = 340 * np.exp(-t * 2.2) + 110
caught = (np.sin(2 * np.pi * f_drop * t) * 0.5 +
          np.sin(2 * np.pi * f_drop * 1.498 * t) * 0.3 +
          np.sin(2 * np.pi * f_drop * 0.5 * t) * 0.3) * np.exp(-t * 3.5)
save_wav("assets/audio/sfx_caught.wav", caught * 0.85)

# 12. Excuse pass
dur = 0.5
t = np.linspace(0, dur, int(SR * dur), endpoint=False)
exc = np.zeros_like(t)
for idx, f in enumerate([440, 554.37, 659.25]):
    st = idx * 0.08
    m = t >= st
    lt = t[m] - st
    exc[m] += np.sin(2 * np.pi * f * lt) * np.exp(-lt * 10) * 0.38
save_wav("assets/audio/sfx_excuse_pass.wav", exc)

# 13. Mission win fanfare
dur = 1.1
t = np.linspace(0, dur, int(SR * dur), endpoint=False)
win = np.zeros_like(t)
for idx, (st, f) in enumerate([(0.0, 523.25), (0.11, 659.25), (0.22, 783.99), (0.35, 1046.5)]):
    m = t >= st
    lt = t[m] - st
    win[m] += (np.sin(2 * np.pi * f * lt) + 0.3 * np.sin(2 * np.pi * f * 2 * lt)) * np.exp(-lt * (5 if idx == 3 else 11)) * 0.35
save_wav("assets/audio/sfx_mission_win.wav", win)

# 14. Thunder crack & rumble
dur = 2.2
t = np.linspace(0, dur, int(SR * dur), endpoint=False)
n = np.random.normal(0, 1, len(t))
rumble = np.convolve(n, np.ones(45)/45, mode="same")
crack = n * np.exp(-t * 14) * 0.7
thunder = (crack + rumble * 1.4 * np.exp(-t * 1.4)) * (1 - np.exp(-t * 30))
save_wav("assets/audio/sfx_thunder_crack.wav", thunder * 0.9)

# 15. Lock dial tick
t = np.linspace(0, 0.05, int(SR * 0.05), endpoint=False)
tick = (np.sin(2 * np.pi * 1200 * t) * 0.4 + np.random.normal(0, 0.15, len(t))) * np.exp(-t * 70)
save_wav("assets/audio/sfx_lock_tick.wav", tick)

# 16. Reflex trigger (tense alert sting + quicktime chime)
dur = 0.32
t = np.linspace(0, dur, int(SR * dur), endpoint=False)
sweep = np.sin(2 * np.pi * (520 + 780 * (t / dur)) * t) * 0.45
pulse = np.sin(2 * np.pi * 1046.5 * t) * (0.35 * np.exp(-t * 14))
save_wav("assets/audio/sfx_reflex_trigger.wav", (sweep + pulse) * np.exp(-t * 4.5))

# 17. Reflex escape success (snappy dodge whoosh + bright stun chime)
dur = 0.46
t = np.linspace(0, dur, int(SR * dur), endpoint=False)
whoosh = np.diff(np.random.normal(0, 1, len(t)), prepend=0) * 0.32 * np.exp(-t * 14)
chime = np.zeros_like(t)
for idx, (st, f) in enumerate([(0.04, 659.25), (0.12, 987.77), (0.20, 1318.5)]):
    m = t >= st
    lt = t[m] - st
    chime[m] += np.sin(2 * np.pi * f * lt) * np.exp(-lt * 11) * 0.36
save_wav("assets/audio/sfx_reflex_success.wav", whoosh + chime)

# 18. Hide in / out (soft wardrobe creak & cloth rustle)
dur = 0.24
t = np.linspace(0, dur, int(SR * dur), endpoint=False)
rustle = np.convolve(np.random.normal(0, 1, len(t)), np.ones(8)/8, mode="same") * 0.25 * np.exp(-t * 16)
creak = np.sin(2 * np.pi * (240 + 60 * np.sin(2 * np.pi * 14 * t)) * t) * 0.22 * np.exp(-t * 14)
save_wav("assets/audio/sfx_hide_in.wav", rustle + creak)

# 19. Star earned sparkle
dur = 0.35
t = np.linspace(0, dur, int(SR * dur), endpoint=False)
star = (np.sin(2 * np.pi * 880 * t) * 0.3 + np.sin(2 * np.pi * 1318.5 * t) * 0.35) * np.exp(-t * 10)
save_wav("assets/audio/sfx_star_earn.wav", star)

print("Generated 19 WAV SFX files.")
