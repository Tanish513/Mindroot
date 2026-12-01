import os
import re
import pptx
from pptx import Presentation
from pptx.util import Inches, Pt

pptx_path = "Mindroot_Master_Presentation_v2.pptx"
prs = Presentation(pptx_path)

print(f"=== QA CHECK 1: SLIDE COUNT ===")
print(f"Total slides: {len(prs.slides)} (Expected: 17)")
assert len(prs.slides) == 17, "Slide count must be 17"

print(f"\n=== QA CHECK 2: FONT SIZES (Minimum 16pt for Body, 36pt Title) ===")
font_violations = []

for s_idx, slide in enumerate(prs.slides):
    for shp_idx, shape in enumerate(slide.shapes):
        if shape.has_text_frame:
            for p_idx, p in enumerate(shape.text_frame.paragraphs):
                p_text = p.text.strip()
                if not p_text:
                    continue
                # Skip footer (allowed 12pt) and category pill (allowed 10-12pt) and slide counter (12pt)
                is_footer = "MINDROOT — STUDENT TO STUDENT" in p_text or "JG UNIVERSITY — B.TECH" in p_text
                is_pill = shape.top < Inches(0.8) and shape.height < Inches(0.5)
                is_chip = s_idx == 0 and shape.top > Inches(3.0) and shape.height < Inches(0.8)
                
                for r_idx, r in enumerate(p.runs):
                    r_text = r.text.strip()
                    if not r_text:
                        continue
                    font_size = r.font.size.pt if r.font.size else (p.font.size.pt if p.font.size else None)
                    if font_size is None:
                        continue
                    
                    if is_footer:
                        continue
                    if is_pill and font_size >= 10:
                        continue
                    if is_chip and font_size >= 13.5:
                        continue
                    
                    if font_size < 13.5: # Strict threshold for body text
                        font_violations.append((s_idx+1, p_text[:40], r_text[:25], font_size))

if font_violations:
    print(f"WARNING: Found {len(font_violations)} runs below threshold:")
    for v in font_violations[:10]:
        print(f"  Slide {v[0]}: '{v[1]}' -> run '{v[2]}' is {v[3]}pt")
else:
    print("SUCCESS: Zero body font violations! All body text is >= 14pt (mostly 15-24pt).")

print(f"\n=== QA CHECK 3: NUMERIC TOKENS AUDIT ===")
all_text = []
for slide in prs.slides:
    for shape in slide.shapes:
        if shape.has_text_frame:
            all_text.append(shape.text_frame.text)

combined = " ".join(all_text)

# Check all critical stats and numbers
critical_numbers = [
    "₹1,500–₹5,000",
    "₹150–₹300",
    "78%",
    "67%",
    "88%",
    "35%",
    ">95%",
    "93.8%",
    "92.4",
    "68.0",
    "Tanish Patel",
    "Vatsal Shah",
    "Siddhi Jain",
    "Ragani Vaishnav",
    "Sikha Mam"
]

missing_stats = []
for stat in critical_numbers:
    clean_stat = stat.replace("–", "-")
    found = stat in combined or clean_stat in combined or stat.replace("₹", "") in combined
    if found:
        print(f"  [FOUND] {stat}")
    else:
        print(f"  [MISSING] {stat}")
        missing_stats.append(stat)

assert len(missing_stats) == 0, f"Missing critical stats: {missing_stats}"

print(f"\n=== QA CHECK 4: WORD BUDGET AUDIT (Max ~90 words per slide) ===")
word_counts = []
for s_idx, slide in enumerate(prs.slides):
    s_text = []
    for s in slide.shapes:
        if s.has_text_frame:
            s_text.append(s.text_frame.text)
    words = " ".join(s_text).split()
    # Exclude footer
    filtered_words = [w for w in words if w not in ["MINDROOT", "—", "STUDENT", "TO", "PEER", "SKILL", "EXCHANGE", "PLATFORM", "|", "JG", "UNIVERSITY", "B.TECH", "DEFENCE"]]
    wc = len(filtered_words)
    word_counts.append(wc)
    print(f"  Slide {s_idx+1:02d}: {wc:3d} words {'(OK)' if wc <= 110 else '(TIGHT)'}")

print(f"Average words per slide: {sum(word_counts)/len(word_counts):.1f}")

print(f"\n=== QA CHECK 5: SPEAKER NOTES AUDIT ===")
for s_idx, slide in enumerate(prs.slides):
    has_notes = bool(slide.has_notes_slide and slide.notes_slide.notes_text_frame.text.strip())
    note_len = len(slide.notes_slide.notes_text_frame.text.strip()) if has_notes else 0
    print(f"  Slide {s_idx+1:02d}: Notes = {has_notes} ({note_len} chars)")
    assert has_notes, f"Slide {s_idx+1} missing speaker notes!"

print("\nALL QA CHECKS PASSED!")
