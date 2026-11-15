import os
from pptx import Presentation
from pptx.util import Inches

prs = Presentation('Mindroot_17_Slide_Presentation.pptx')
for idx, slide in enumerate(prs.slides):
    print(f"=== SLIDE {idx+1} ===")
    cards = [s for s in slide.shapes if s.shape_type == 1 and s.width > Inches(2)]
    tboxes = [s for s in slide.shapes if s.has_text_frame and s.text_frame.text.strip()]
    
    for tb in tboxes:
        txt = tb.text_frame.text.strip()
        lines = [l for l in txt.split('\n') if l.strip()]
        if not lines:
            continue
        first_line = lines[0][:35]
        tb_bottom = tb.top + tb.height
        
        # Count total characters and lines in text frame
        total_p = len(tb.text_frame.paragraphs)
        char_count = len(txt)
        
        # Match with enclosing card
        for c in cards:
            if c.left <= tb.left + Inches(0.1) and (c.left + c.width) >= (tb.left + tb.width - Inches(0.5)):
                if c.top <= tb.top + Inches(0.1):
                    card_bottom = c.top + c.height
                    # Estimate rendered height:
                    # An average line at width ~5 inches holds ~55 chars.
                    # Each line is approx 0.22 inches.
                    est_lines = sum(max(1, len(p.text) // 45 + 1) for p in tb.text_frame.paragraphs if p.text.strip())
                    est_height = est_lines * 0.23 + 0.3 # title
                    card_h_in = c.height / 914400.0
                    margin = card_h_in - (tb.top - c.top)/914400.0 - est_lines * 0.23
                    
                    if est_height > card_h_in * 0.9:
                        print(f"  POTENTIAL TIGHT/OVERFLOW: '{first_line}' | est_lines={est_lines}, est_h={est_height:.2f}\", card_h={card_h_in:.2f}\"")
                    else:
                        print(f"  OK: '{first_line}' | est_lines={est_lines}, card_h={card_h_in:.2f}\"")
