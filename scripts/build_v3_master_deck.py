import os
import pptx
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

# -----------------------------------------------------------------------------
# PALETTE & TYPOGRAPHY CONSTANTS (Calibri only, strict brand colors)
# -----------------------------------------------------------------------------
BG_COLOR = RGBColor(0xFA, 0xFA, 0xF9)       # Neutral background #FAFAF9
CARD_WHITE = RGBColor(0xFF, 0xFF, 0xFF)     # Pure white #FFFFFF
BORDER_LIGHT = RGBColor(0xE5, 0xE7, 0xEB)   # 1px light gray #E5E7EB
TEXT_DARK = RGBColor(0x1F, 0x29, 0x37)      # Primary text #1F2937
TEXT_MUTED = RGBColor(0x4B, 0x55, 0x63)     # Secondary text #4B5563
ORANGE = RGBColor(0xEA, 0x58, 0x0C)         # Brand primary orange #EA580C
TEAL = RGBColor(0x0D, 0x94, 0x88)           # Brand secondary teal #0D9488
GREEN_ACCENT = RGBColor(0x16, 0xA3, 0x4A)   # Success green (Before/After only)
RED_ACCENT = RGBColor(0xDC, 0x26, 0x26)     # Alert red (Before/After only)
CHIP_BG = RGBColor(0xF3, 0xF4, 0xF6)        # Chip background #F3F4F6

FONT_NAME = 'Calibri'
TOTAL_SLIDES = 28

# -----------------------------------------------------------------------------
# HELPER FUNCTIONS
# -----------------------------------------------------------------------------
def set_notes(slide, notes_text):
    slide.notes_slide.notes_text_frame.text = notes_text.strip()

def apply_background(slide):
    bg = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(7.5))
    bg.fill.solid()
    bg.fill.fore_color.rgb = BG_COLOR
    bg.line.fill.background()

    top_line = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(0.055))
    top_line.fill.solid()
    top_line.fill.fore_color.rgb = ORANGE
    top_line.line.fill.background()

def add_header(slide, slide_num, category, title, subtitle=None):
    apply_background(slide)

    # Category Pill
    pill = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.6), Inches(0.30), Inches(3.6), Inches(0.32))
    pill.fill.solid()
    pill.fill.fore_color.rgb = CARD_WHITE
    pill.line.color.rgb = BORDER_LIGHT
    pill.line.width = Pt(1)
    tf_pill = pill.text_frame
    tf_pill.vertical_anchor = MSO_ANCHOR.MIDDLE
    tf_pill.margin_left = Inches(0.05)
    tf_pill.margin_right = Inches(0.05)
    tf_pill.margin_top = Inches(0.02)
    tf_pill.margin_bottom = Inches(0.02)
    p = tf_pill.paragraphs[0]
    p.text = category.upper()
    p.font.name = FONT_NAME
    p.font.size = Pt(12)
    p.font.bold = True
    p.font.color.rgb = ORANGE
    p.alignment = PP_ALIGN.CENTER

    # Page Counter
    counter = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(11.533), Inches(0.30), Inches(1.2), Inches(0.32))
    counter.fill.solid()
    counter.fill.fore_color.rgb = CARD_WHITE
    counter.line.color.rgb = BORDER_LIGHT
    counter.line.width = Pt(1)
    tf_c = counter.text_frame
    tf_c.vertical_anchor = MSO_ANCHOR.MIDDLE
    tf_c.margin_left = Inches(0.05)
    tf_c.margin_right = Inches(0.05)
    p_c = tf_c.paragraphs[0]
    p_c.text = f"{slide_num:02d} / {TOTAL_SLIDES}"
    p_c.font.name = FONT_NAME
    p_c.font.size = Pt(12)
    p_c.font.bold = True
    p_c.font.color.rgb = TEAL
    p_c.alignment = PP_ALIGN.CENTER

    # 34pt Bold Slide Title (1 line, fixed height, max 6 words)
    t_box = slide.shapes.add_textbox(Inches(0.6), Inches(0.68), Inches(12.133), Inches(0.55))
    tf_t = t_box.text_frame
    tf_t.word_wrap = False
    tf_t.margin_left = Inches(0)
    tf_t.margin_top = Inches(0)
    tf_t.margin_right = Inches(0)
    tf_t.margin_bottom = Inches(0)
    p_t = tf_t.paragraphs[0]
    p_t.text = title
    p_t.font.name = FONT_NAME
    p_t.font.size = Pt(34)
    p_t.font.bold = True
    p_t.font.color.rgb = TEXT_DARK

    # Optional 18pt Subtitle
    if subtitle:
        s_box = slide.shapes.add_textbox(Inches(0.6), Inches(1.25), Inches(12.133), Inches(0.32))
        tf_s = s_box.text_frame
        tf_s.word_wrap = False
        tf_s.margin_left = Inches(0)
        tf_s.margin_top = Inches(0)
        tf_s.margin_right = Inches(0)
        tf_s.margin_bottom = Inches(0)
        p_s = tf_s.paragraphs[0]
        p_s.text = subtitle
        p_s.font.name = FONT_NAME
        p_s.font.size = Pt(18)
        p_s.font.color.rgb = TEXT_MUTED

    # Footer (Quiet 12pt)
    f_box = slide.shapes.add_textbox(Inches(0.6), Inches(7.12), Inches(12.133), Inches(0.28))
    tf_f = f_box.text_frame
    tf_f.margin_left = Inches(0)
    tf_f.margin_top = Inches(0)
    p_f = tf_f.paragraphs[0]
    p_f.text = "MINDROOT — STUDENT TO STUDENT PEER SKILL EXCHANGE  |  JG UNIVERSITY B.TECH DEFENCE"
    p_f.font.name = FONT_NAME
    p_f.font.size = Pt(12)
    p_f.font.color.rgb = TEXT_MUTED

def add_standard_card(slide, left, top, width, height, accent_color=ORANGE):
    card = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, left, top, width, height)
    card.fill.solid()
    card.fill.fore_color.rgb = CARD_WHITE
    card.line.color.rgb = BORDER_LIGHT
    card.line.width = Pt(1)

    accent = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, left, top, width, Pt(4))
    accent.fill.solid()
    accent.fill.fore_color.rgb = accent_color
    accent.line.fill.background()

    return card

def add_card_content(slide, left, top, width, height, title, icon=None, stat=None, stat_label=None, bullets=None, accent_color=ORANGE):
    add_standard_card(slide, left, top, width, height, accent_color=accent_color)

    # Content box with >= 0.25" inner padding
    content_box = slide.shapes.add_textbox(left + Inches(0.28), top + Inches(0.25), width - Inches(0.56), height - Inches(0.40))
    tf = content_box.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0)
    tf.margin_top = Inches(0)
    tf.margin_right = Inches(0)
    tf.margin_bottom = Inches(0)

    # Title paragraph (22pt bold)
    p_title = tf.paragraphs[0]
    p_title.text = f"{icon + '  ' if icon else ''}{title}"
    p_title.font.name = FONT_NAME
    p_title.font.size = Pt(22)
    p_title.font.bold = True
    p_title.font.color.rgb = TEXT_DARK
    p_title.space_after = Pt(10)

    # Stat callout if present
    if stat:
        p_stat = tf.add_paragraph()
        p_stat.text = stat
        p_stat.font.name = FONT_NAME
        p_stat.font.size = Pt(46)
        p_stat.font.bold = True
        p_stat.font.color.rgb = accent_color
        p_stat.space_after = Pt(2)

        if stat_label:
            p_lbl = tf.add_paragraph()
            p_lbl.text = stat_label
            p_lbl.font.name = FONT_NAME
            p_lbl.font.size = Pt(18)
            p_lbl.font.bold = True
            p_lbl.font.color.rgb = TEXT_MUTED
            p_lbl.space_after = Pt(12)

    # Bullets (18pt minimum, max 4 bullets, max 10 words each)
    if bullets:
        for b in bullets:
            p_b = tf.add_paragraph()
            p_b.text = f"•  {b}"
            p_b.font.name = FONT_NAME
            p_b.font.size = Pt(18)
            p_b.font.color.rgb = TEXT_DARK
            p_b.space_after = Pt(8)

    return content_box

def build_deck():
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank_layout = prs.slide_layouts[6]

    # =========================================================================
    # SLIDE 1: Title & Defence Overview (max 40 words)
    # =========================================================================
    slide1 = prs.slides.add_slide(blank_layout)
    apply_background(slide1)

    # Department Banner Pill
    pill1 = slide1.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), Inches(0.85), Inches(5.2), Inches(0.38))
    pill1.fill.solid()
    pill1.fill.fore_color.rgb = CARD_WHITE
    pill1.line.color.rgb = BORDER_LIGHT
    pill1.line.width = Pt(1)
    tf_p1 = pill1.text_frame
    tf_p1.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf_p1.paragraphs[0]
    p.text = "B.TECH CAPSTONE PROJECT DEFENCE"
    p.font.name = FONT_NAME
    p.font.size = Pt(13)
    p.font.bold = True
    p.font.color.rgb = ORANGE

    # College Logo
    if os.path.exists("college_logo.png"):
        slide1.shapes.add_picture("college_logo.png", Inches(10.6), Inches(0.75), width=Inches(1.8))

    # Main Title (36pt Bold) & Subtitle (18pt)
    t_box1 = slide1.shapes.add_textbox(Inches(0.8), Inches(1.35), Inches(11.3), Inches(1.5))
    tf1 = t_box1.text_frame
    tf1.word_wrap = True
    p1 = tf1.paragraphs[0]
    p1.text = "MINDROOT"
    p1.font.name = FONT_NAME
    p1.font.size = Pt(36)
    p1.font.bold = True
    p1.font.color.rgb = TEXT_DARK
    p1.space_after = Pt(4)

    p1_sub = tf1.add_paragraph()
    p1_sub.text = "Student-to-Student Peer Skill Exchange Platform"
    p1_sub.font.name = FONT_NAME
    p1_sub.font.size = Pt(18)
    p1_sub.font.color.rgb = TEXT_MUTED

    # 4 Key Metric Chips (Horizontal row)
    chips = [
        "₹150–₹300/hr Rates",
        "Direct UPI Pay",
        "WebRTC Room",
        "Reward Tokens"
    ]
    for idx, chip_text in enumerate(chips):
        left_c = Inches(0.8 + idx * 2.95)
        ch = slide1.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, left_c, Inches(3.25), Inches(2.75), Inches(0.52))
        ch.fill.solid()
        ch.fill.fore_color.rgb = CARD_WHITE
        ch.line.color.rgb = BORDER_LIGHT
        ch.line.width = Pt(1)
        tf_ch = ch.text_frame
        tf_ch.vertical_anchor = MSO_ANCHOR.MIDDLE
        p_c = tf_ch.paragraphs[0]
        p_c.text = chip_text
        p_c.font.name = FONT_NAME
        p_c.font.size = Pt(14)
        p_c.font.bold = True
        p_c.font.color.rgb = ORANGE if idx % 2 == 0 else TEAL
        p_c.alignment = PP_ALIGN.CENTER

    # Presenters Card
    add_standard_card(slide1, Inches(0.8), Inches(4.35), Inches(5.65), Inches(2.2), accent_color=ORANGE)
    b_pres = slide1.shapes.add_textbox(Inches(1.08), Inches(4.55), Inches(5.1), Inches(1.8))
    tf_pr = b_pres.text_frame
    p_pr1 = tf_pr.paragraphs[0]
    p_pr1.text = "PROJECT TEAM"
    p_pr1.font.name = FONT_NAME
    p_pr1.font.size = Pt(18)
    p_pr1.font.bold = True
    p_pr1.font.color.rgb = ORANGE
    p_pr1.space_after = Pt(8)

    p_pr2 = tf_pr.add_paragraph()
    p_pr2.text = "•  Nayak Pragati (BCA33424041036)"
    p_pr2.font.name = FONT_NAME
    p_pr2.font.size = Pt(18)
    p_pr2.font.color.rgb = TEXT_DARK
    p_pr2.space_after = Pt(4)

    p_pr3 = tf_pr.add_paragraph()
    p_pr3.text = "•  Prajapati Vidhi (BCA33424041079)"
    p_pr3.font.name = FONT_NAME
    p_pr3.font.size = Pt(18)
    p_pr3.font.color.rgb = TEXT_DARK

    # Guide Card
    add_standard_card(slide1, Inches(6.85), Inches(4.35), Inches(5.65), Inches(2.2), accent_color=TEAL)
    b_gd = slide1.shapes.add_textbox(Inches(7.13), Inches(4.55), Inches(5.1), Inches(1.8))
    tf_gd = b_gd.text_frame
    p_gd1 = tf_gd.paragraphs[0]
    p_gd1.text = "GUIDE & INSTITUTION"
    p_gd1.font.name = FONT_NAME
    p_gd1.font.size = Pt(18)
    p_gd1.font.bold = True
    p_gd1.font.color.rgb = TEAL
    p_gd1.space_after = Pt(8)

    p_gd2 = tf_gd.add_paragraph()
    p_gd2.text = "•  Prof. Ronak Joshi (Project Guide)"
    p_gd2.font.name = FONT_NAME
    p_gd2.font.size = Pt(18)
    p_gd2.font.color.rgb = TEXT_DARK
    p_gd2.space_after = Pt(4)

    p_gd3 = tf_gd.add_paragraph()
    p_gd3.text = "•  JG University, Ahmedabad"
    p_gd3.font.name = FONT_NAME
    p_gd3.font.size = Pt(18)
    p_gd3.font.color.rgb = TEXT_DARK

    set_notes(slide1, """Good morning respected faculty and mentors. We present 'Mindroot', a peer skill exchange platform engineered specifically for engineering and college students. 
Mindroot addresses campus academic barriers, commercial coaching fees ($25-$80/hr or ₹1,500-₹5,000/hr), and study partner ghosting through direct student-to-student UPI micro-rates (₹150-₹300/hr), gamified reward tokens, and an integrated WebRTC classroom.
Developed by Nayak Pragati and Prajapati Vidhi under the guidance of Prof. Ronak Joshi at JG University.""")

    # =========================================================================
    # SLIDE 2 (v2 2a): Academic Skill Gap Crisis
    # =========================================================================
    slide2 = prs.slides.add_slide(blank_layout)
    add_header(slide2, 2, "Problem Context", "Academic Skill Gap Crisis", "Engineering Students Face Disconnect & High Coaching Costs")
    add_card_content(slide2, Inches(0.6), Inches(1.75), Inches(5.91), Inches(5.1),
                     "Untapped Talent Gap", icon="🎓", stat="67%", stat_label="Study Ghosting Rate",
                     bullets=[
                         "Independent mastery of frameworks",
                         "Struggle with university core exams",
                         "Senior talent remains unindexed"
                     ], accent_color=ORANGE)
    add_card_content(slide2, Inches(6.81), Inches(1.75), Inches(5.91), Inches(5.1),
                     "Commercial Coaching Crisis", icon="💸", stat="₹1,500–₹5,000", stat_label="Private Tutor Rate / hr",
                     bullets=[
                         "Exorbitant fees exclude students",
                         "Crowded lecture halls lack support",
                         "High cost restricts personal access"
                     ], accent_color=TEAL)
    set_notes(slide2, """Problem Context Breakdown:
1. Academic Skill Gap: College students frequently master web/mobile frameworks on their own but struggle with rigorous Data Structures, DBMS, and OS university exams. Seniors hold immense talent, but lack a structured discovery and matching platform. Informal WhatsApp study groups suffer a 67% cancellation and ghosting rate.
2. Commercial Coaching Crisis: Private commercial coaching centers charge exorbitant rates of ₹1,500 to ₹5,000 per hour ($25-$80/hr). Students cannot afford personalized help, while faculty lecture halls are too crowded for basic doubt-solving.""")

    # =========================================================================
    # SLIDE 3 (v2 2b): The Mindroot Peer Advantage
    # =========================================================================
    slide3 = prs.slides.add_slide(blank_layout)
    add_header(slide3, 3, "Motivation & Solution", "The Mindroot Peer Advantage", "Democratizing Campus Learning Through Direct Micro-Rates")
    add_card_content(slide3, Inches(0.6), Inches(1.75), Inches(5.91), Inches(5.1),
                     "Direct Micro-Rates", icon="⚡", stat="₹150–₹300", stat_label="Hourly Peer Rate / hr",
                     bullets=[
                         "Direct UPI to student tutors",
                         "Zero middleman platform fee",
                         "Instant verified booking confirmation"
                     ], accent_color=ORANGE)
    add_card_content(slide3, Inches(6.81), Inches(1.75), Inches(5.91), Inches(5.1),
                     "Zero-Install Classroom", icon="💻", stat="0", stat_label="Required Software Installs",
                     bullets=[
                         "Low-latency WebRTC video mesh",
                         "Collaborative vector whiteboard",
                         "Integrated live Monaco code editor"
                     ], accent_color=TEAL)
    set_notes(slide3, """Why Mindroot Wins: Mindroot replaces predatory fees with transparent ₹150–₹300/hr direct UPI peer micro-rates. 100% of money goes to the student tutor with 0% platform fee, while students earn Mindroot reward tokens for karma and reputation. Everything happens in a zero-install browser classroom with WebRTC video, shared whiteboard, and live code compiler.""")

    # =========================================================================
    # SLIDE 4 (v2 3a): Target Campus User Segments
    # =========================================================================
    slide4 = prs.slides.add_slide(blank_layout)
    add_header(slide4, 4, "Empathize & Discover", "Target Campus User Segments", "Three Primary Cohorts Across University Ecosystem")
    add_card_content(slide4, Inches(0.6), Inches(1.75), Inches(3.84), Inches(5.1),
                     "Junior Learners", icon="📚",
                     bullets=[
                         "1st to 3rd year undergraduates",
                         "1-on-1 exam prep and doubts",
                         "High pre-midterm demand"
                     ], accent_color=ORANGE)
    add_card_content(slide4, Inches(4.74), Inches(1.75), Inches(3.84), Inches(5.1),
                     "Senior Mentors", icon="🎖️",
                     bullets=[
                         "3rd and 4th year seniors",
                         "Top grades in core subjects",
                         "Monetize skills via direct UPI"
                     ], accent_color=TEAL)
    add_card_content(slide4, Inches(8.88), Inches(1.75), Inches(3.84), Inches(5.1),
                     "Study Teams", icon="👥",
                     bullets=[
                         "Hackathon & project groups",
                         "Collaborative code debugging",
                         "Unified whiteboard canvas"
                     ], accent_color=ORANGE)
    set_notes(slide4, """User Research Deep-Dive Segments:
- Segment 1: B.Tech Engineering Students (1st to 3rd year) preparing for midterms and end-semester exams in core computer science subjects.
- Segment 2: Senior Student Mentors (3rd & 4th year) who have already cleared subjects with top grades and want to monetize their knowledge via UPI while earning portfolio teaching credentials.
- Segment 3: Coding groups and project teams needing unified workspaces.""")

    # =========================================================================
    # SLIDE 5 (v2 3b): Rigorous Research Methodologies
    # =========================================================================
    slide5 = prs.slides.add_slide(blank_layout)
    add_header(slide5, 5, "Empathize & Discover", "Rigorous Research Methodologies", "Combining Quantitative Telemetry With Qualitative Immersion")
    add_card_content(slide5, Inches(0.6), Inches(1.75), Inches(3.84), Inches(5.1),
                     "Campus Surveys", icon="📊",
                     bullets=[
                         "Cross-department student surveys",
                         "Quantified budget barriers",
                         "Measured exam stress levels"
                     ], accent_color=ORANGE)
    add_card_content(slide5, Inches(4.74), Inches(1.75), Inches(3.84), Inches(5.1),
                     "In-Depth Interviews", icon="🎙️",
                     bullets=[
                         "1-on-1 student interviews",
                         "Consultations with faculty",
                         "Identified tutoring shame stigma"
                     ], accent_color=TEAL)
    add_card_content(slide5, Inches(8.88), Inches(1.75), Inches(3.84), Inches(5.1),
                     "Observational Study", icon="🔍",
                     bullets=[
                         "Shadowed Discord study groups",
                         "Measured tool-switching friction",
                         "Documented screen-share latency"
                     ], accent_color=ORANGE)
    set_notes(slide5, """Research Methodologies Conducted:
- Direct quantitative campus surveys across engineering departments.
- Qualitative 1-on-1 interviews with students and departmental faculty mentors.
- Shadowing Discord study groups to record tool-switching lag and screen-sharing disconnects.
- Competitive analysis against commercial platforms proving their pricing exclusion.""")

    # =========================================================================
    # SLIDE 6 (v2 4): Empirical Student Survey Findings
    # =========================================================================
    slide6 = prs.slides.add_slide(blank_layout)
    add_header(slide6, 6, "Data & Key Discoveries", "Empirical Student Survey Findings", "Quantifying Student Pricing Exclusion & Peer Demand")

    # Left: Horizontal Bar Chart Image (Starts at 0%, 0-100 ratio)
    add_standard_card(slide6, Inches(0.6), Inches(1.75), Inches(6.2), Inches(5.1), accent_color=ORANGE)
    if os.path.exists("presentation_v3_assets/research_chart.png"):
        slide6.shapes.add_picture("presentation_v3_assets/research_chart.png", Inches(0.8), Inches(1.85), width=Inches(5.8), height=Inches(4.8))

    # Right: Stat Callouts Card
    add_card_content(slide6, Inches(7.1), Inches(1.75), Inches(5.63), Inches(5.1),
                     "Key Survey Insights", icon="📈", stat="78%", stat_label="Commercial Price Exclusion",
                     bullets=[
                         "78% cannot afford ₹1,500/hr tutors",
                         "88% demand peer micro-tutoring",
                         "35% faster debugging in WebRTC room"
                     ], accent_color=TEAL)
    set_notes(slide6, """Survey Insights & Statistical Telemetry:
- 78% of surveyed students state that private commercial tutoring (₹1,500–₹5,000/hr) is completely out of reach on a student budget.
- 67% experience study buddy ghosting: informal agreements over WhatsApp and Discord suffer last-minute cancellations without accountability.
- 74% report severe tool friction from juggling Zoom, Google Docs, and local VS Code during calls.
- 88% expressed an eager willingness to learn from and compensate trusted seniors via transparent UPI micro-payments (₹150–₹300/hr).
- Single-screen WebRTC room improves problem debugging speed by 35% compared to verbal screen-sharing.""")

    # =========================================================================
    # SLIDE 7 (v2 5): Student Empathy Map (Clean 2x2 Grid with Center Badge)
    # =========================================================================
    slide7 = prs.slides.add_slide(blank_layout)
    add_header(slide7, 7, "Empathize With Students", "Student Empathy Map", "Capturing Daily Emotional & Academic Realities")

    # 4 Quadrants: 2x2 grid with dedicated central gap for badge
    # SAYS (Top-Left)
    add_card_content(slide7, Inches(0.6), Inches(1.75), Inches(5.91), Inches(2.45),
                     "SAYS", icon="💬",
                     bullets=[
                         "Cannot afford ₹1,500/hr coaching",
                         "Want to teach React to juniors"
                     ], accent_color=ORANGE)
    # THINKS (Top-Right)
    add_card_content(slide7, Inches(6.81), Inches(1.75), Inches(5.91), Inches(2.45),
                     "THINKS", icon="🧠",
                     bullets=[
                         "Am I qualified enough to mentor?",
                         "Will study partners cancel last-minute?"
                     ], accent_color=TEAL)
    # DOES (Bottom-Left)
    add_card_content(slide7, Inches(0.6), Inches(4.45), Inches(5.91), Inches(2.45),
                     "DOES", icon="🏃",
                     bullets=[
                         "Searches college Discord groups",
                         "Juggles Zoom, Docs, and IDEs"
                     ], accent_color=ORANGE)
    # FEELS (Bottom-Right)
    add_card_content(slide7, Inches(6.81), Inches(4.45), Inches(5.91), Inches(2.45),
                     "FEELS", icon="❤️",
                     bullets=[
                         "Severe anxiety before midterm exams",
                         "Pride when helping junior peers"
                     ], accent_color=TEAL)

    # Center Badge in dedicated gap (Zero overlap with quadrant titles!)
    c_badge = slide7.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(5.366), Inches(4.02), Inches(2.6), Inches(0.42))
    c_badge.fill.solid()
    c_badge.fill.fore_color.rgb = CARD_WHITE
    c_badge.line.color.rgb = ORANGE
    c_badge.line.width = Pt(1.5)
    tf_cb = c_badge.text_frame
    tf_cb.vertical_anchor = MSO_ANCHOR.MIDDLE
    p_cb = tf_cb.paragraphs[0]
    p_cb.text = "B.TECH STUDENT"
    p_cb.font.name = FONT_NAME
    p_cb.font.size = Pt(14)
    p_cb.font.bold = True
    p_cb.font.color.rgb = ORANGE
    p_cb.alignment = PP_ALIGN.CENTER

    set_notes(slide7, """Empathy Map Quadrants:
- SAYS: Captures real verbal quotes recorded during campus interviews at JG University. Students express high anxiety over exam prep and budget limitations.
- THINKS: Identifies underlying psychological barriers: impostor syndrome regarding mentoring, anxiety over unreliability, and awkwardness around informal monetary exchanges.
- DOES: Observable actions: fragmented pre-exam cramming, searching unverified Discord servers, and struggling with tool switching.
- FEELS: Emotional states: exam stress, betrayal when peers cancel 10 minutes prior, and fulfillment when successfully sharing knowledge.""")

    # =========================================================================
    # SLIDE 8 (v2 6a): User Persona: Aarav Patel
    # =========================================================================
    slide8 = prs.slides.add_slide(blank_layout)
    add_header(slide8, 8, "Human-Centered Profile", "User Persona: Aarav Patel", "Third-Year Computer Science Undergraduate")
    add_card_content(slide8, Inches(0.6), Inches(1.75), Inches(5.91), Inches(5.1),
                     "Student Profile", icon="👤",
                     bullets=[
                         "3rd Year B.Tech CSE • Age 20",
                         "Strong web frontend builder",
                         "Struggles with core Data Structures",
                         "Monthly budget: ₹500–₹1,000"
                     ], accent_color=ORANGE)
    add_card_content(slide8, Inches(6.81), Inches(1.75), Inches(5.91), Inches(5.1),
                     "Dual Campus Roles", icon="🔄",
                     bullets=[
                         "Learner: Needs 1-on-1 exam prep",
                         "Mentor: Teaches React to juniors",
                         "Seeks affordable micro-tutoring",
                         "Desires validated resume credentials"
                     ], accent_color=TEAL)
    set_notes(slide8, """User Persona Breakdown:
- Aarav Patel embodies the typical technical student at JG University. He represents dual user needs: as a learner needing Data Structures guidance, and as an expert mentor teaching React and Frontend web technologies to juniors.
- Core economic friction: inability to pay ₹1,500/hr commercial tuition fees while possessing monetizable engineering skills.
- Mindroot satisfies Aarav's need by enabling direct, transparent UPI payments (₹150-₹300/hr) and awarding reputation tokens that validate his mentorship on his technical resume.""")

    # =========================================================================
    # SLIDE 9 (v2 6b): Persona Goals & Frustrations
    # =========================================================================
    slide9 = prs.slides.add_slide(blank_layout)
    add_header(slide9, 9, "Human-Centered Profile", "Persona Goals & Frustrations", "Translating User Obstacles Into Core Requirements")
    add_card_content(slide9, Inches(0.6), Inches(1.75), Inches(5.91), Inches(5.1),
                     "Critical Frustrations", icon="⚠️",
                     bullets=[
                         "Commercial tutoring costs ₹1,500/hr",
                         "WhatsApp study partners cancel often",
                         "Impostor syndrome blocks peer help",
                         "Tool fragmentation causes screen lag"
                     ], accent_color=ORANGE)
    add_card_content(slide9, Inches(6.81), Inches(1.75), Inches(5.91), Inches(5.1),
                     "Platform Requirements", icon="🎯",
                     bullets=[
                         "Direct UPI micro-rates (₹150–₹300/hr)",
                         "Transparent peer reviews and ratings",
                         "Zero-install WebRTC browser classroom",
                         "Gamified reputation badges for resume"
                     ], accent_color=TEAL)
    set_notes(slide9, """Persona Frustrations & Platform Needs:
- Frustrations: High cost of private tuition (₹1,500/hr), unreliable informal study buddies with 67% ghosting, fear of peer judgment, and fragmented video/code tools.
- Requirements: Transparent direct UPI pricing, reputation badges, single-window WebRTC room, and automated calendar reminders to ensure reliable attendance.""")

    # =========================================================================
    # SLIDE 10 (v2 7): User Journey: Exam Experience
    # =========================================================================
    slide10 = prs.slides.add_slide(blank_layout)
    add_header(slide10, 10, "User Experience Flow", "User Journey: Exam Experience", "Tracking Emotional Progression Across Learning Lifecycle")

    # Top: Emotion Line Chart
    if os.path.exists("presentation_v3_assets/journey_curve.png"):
        slide10.shapes.add_picture("presentation_v3_assets/journey_curve.png", Inches(0.6), Inches(1.75), width=Inches(12.133), height=Inches(2.3))

    # Bottom: 5 Stage Columns (Aligned with chart, max 6 words per cell)
    stages_info = [
        ("1. Awareness", "Score: 2.0 / 5.0", "Exam panic; ₹1,500/hr coaching unaffordable.", ORANGE),
        ("2. Discovery", "Score: 3.8 / 5.0", "Matches 4th-year senior peer mentor.", TEAL),
        ("3. UPI Booking", "Score: 4.3 / 5.0", "Pays ₹200 directly via UPI.", ORANGE),
        ("4. Live Class", "Score: 4.8 / 5.0", "Interactive whiteboard and Monaco editor.", TEAL),
        ("5. Completion", "Score: 5.0 / 5.0", "Earns reward tokens and rating.", ORANGE)
    ]
    col_w = Inches(2.26)
    for idx, (st_name, st_score, st_desc, st_color) in enumerate(stages_info):
        left_s = Inches(0.6 + idx * 2.46)
        add_standard_card(slide10, left_s, Inches(4.25), col_w, Inches(2.65), accent_color=st_color)
        tb_s = slide10.shapes.add_textbox(left_s + Inches(0.15), Inches(4.45), col_w - Inches(0.3), Inches(2.3))
        tf_s = tb_s.text_frame
        tf_s.word_wrap = True
        p_s1 = tf_s.paragraphs[0]
        p_s1.text = st_name
        p_s1.font.name = FONT_NAME
        p_s1.font.size = Pt(18)
        p_s1.font.bold = True
        p_s1.font.color.rgb = TEXT_DARK
        p_s1.space_after = Pt(4)

        p_s2 = tf_s.add_paragraph()
        p_s2.text = st_score
        p_s2.font.name = FONT_NAME
        p_s2.font.size = Pt(16)
        p_s2.font.bold = True
        p_s2.font.color.rgb = st_color
        p_s2.space_after = Pt(6)

        p_s3 = tf_s.add_paragraph()
        p_s3.text = st_desc
        p_s3.font.name = FONT_NAME
        p_s3.font.size = Pt(16)
        p_s3.font.color.rgb = TEXT_MUTED

    set_notes(slide10, """User Journey Lifecycle & Emotional Mapping:
- Stage 1 (Awareness, Rating 2.0/5.0): Intense anxiety before DSA midterm exams. Commercial coaching demands ₹1,500/hr, which is impossible on a student allowance.
- Stage 2 (Discovery, Rating 3.8/5.0): Discovers Mindroot; browses peer profiles and reviews ratings, subject specialties, and rates.
- Stage 3 (UPI Booking, Rating 4.3/5.0): Books a ₹200 slot via direct UPI payment; receives instant Google Calendar confirmation.
- Stage 4 (Live Classroom, Rating 4.8/5.0): Joins interactive WebRTC room; solves tree problems on vector whiteboard and runs code in Monaco editor.
- Stage 5 (Completion, Rating 5.0/5.0): Session ends with mutual 5-star ratings; learner masters concepts and tutor earns karma reward tokens.""")

    # =========================================================================
    # SLIDE 11 (v2 8a): Core Barriers to Learning
    # =========================================================================
    slide11 = prs.slides.add_slide(blank_layout)
    add_header(slide11, 11, "Define Problem Space", "Core Barriers to Learning", "Three Critical Friction Points Discovered In Research")
    add_card_content(slide11, Inches(0.6), Inches(1.75), Inches(3.84), Inches(5.1),
                     "Financial Exclusion", icon="💳", stat="₹1,500/hr", stat_label="Commercial Tutor Fee",
                     bullets=[
                         "High commercial coaching fees",
                         "Exceeds student monthly budgets"
                     ], accent_color=ORANGE)
    add_card_content(slide11, Inches(4.74), Inches(1.75), Inches(3.84), Inches(5.1),
                     "Study Ghosting", icon="👻", stat="67%", stat_label="Cancellation Rate",
                     bullets=[
                         "Informal groups lack stakes",
                         "Frequent last-minute cancellations"
                     ], accent_color=TEAL)
    add_card_content(slide11, Inches(8.88), Inches(1.75), Inches(3.84), Inches(5.1),
                     "Tool Fragmentation", icon="⚙️", stat="74%", stat_label="Tool Switching Friction",
                     bullets=[
                         "Juggling Zoom, Docs, and IDEs",
                         "Screen sharing causes lag"
                     ], accent_color=ORANGE)
    set_notes(slide11, """Problem Definition Breakdown:
- Financial Barrier: ₹1,500–₹5,000/hr commercial fees exclude 78% of undergraduates.
- Accountability Barrier: 67% cancellation rate in informal study groups due to lack of mutual commitment and schedule structure.
- Fragmentation Barrier: 74% struggle juggling disparate tools (video conferencing, text editors, document sharing).""")

    # =========================================================================
    # SLIDE 12 (v2 8b): Point of View Framing (Full-slide 28pt)
    # =========================================================================
    slide12 = prs.slides.add_slide(blank_layout)
    add_header(slide12, 12, "Define Problem Space", "Point of View Framing", "Stanford d.school Problem Statement Definition")

    # Large Center Card
    add_standard_card(slide12, Inches(0.6), Inches(1.75), Inches(12.133), Inches(5.1), accent_color=ORANGE)
    tb_pov = slide12.shapes.add_textbox(Inches(1.2), Inches(2.2), Inches(10.933), Inches(4.2))
    tf_pov = tb_pov.text_frame
    tf_pov.word_wrap = True
    p_pv1 = tf_pov.paragraphs[0]
    p_pv1.text = "STANFORD d.school PROBLEM FRAMING"
    p_pv1.font.name = FONT_NAME
    p_pv1.font.size = Pt(20)
    p_pv1.font.bold = True
    p_pv1.font.color.rgb = ORANGE
    p_pv1.space_after = Pt(20)

    p_pv2 = tf_pov.add_paragraph()
    p_pv2.text = "“Engineering undergraduates need an affordable, accountable way to exchange technical skills directly with trusted peers, because commercial coaching is cost-prohibitive and informal study groups suffer high cancellation rates.”"
    p_pv2.font.name = FONT_NAME
    p_pv2.font.size = Pt(28)
    p_pv2.font.bold = True
    p_pv2.font.color.rgb = TEXT_DARK
    p_pv2.space_after = Pt(24)

    # 3 Summary Chips
    chips_pov = [
        ("USER", "B.Tech Undergraduates"),
        ("NEED", "Affordable 1-on-1 Tutoring"),
        ("INSIGHT", "Direct Peer Accountability")
    ]
    for idx, (role_lbl, desc_lbl) in enumerate(chips_pov):
        left_cp = Inches(1.2 + idx * 3.7)
        ch_p = slide12.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, left_cp, Inches(5.6), Inches(3.4), Inches(0.6))
        ch_p.fill.solid()
        ch_p.fill.fore_color.rgb = CHIP_BG
        ch_p.line.color.rgb = BORDER_LIGHT
        ch_p.line.width = Pt(1)
        tf_cp = ch_p.text_frame
        tf_cp.vertical_anchor = MSO_ANCHOR.MIDDLE
        p_c1 = tf_cp.paragraphs[0]
        p_c1.text = f"{role_lbl}:  {desc_lbl}"
        p_c1.font.name = FONT_NAME
        p_c1.font.size = Pt(14)
        p_c1.font.bold = True
        p_c1.font.color.rgb = TEXT_DARK
        p_c1.alignment = PP_ALIGN.CENTER

    set_notes(slide12, """POV (Point of View) Statement:
'Engineering undergraduates need an accessible, structured, and financially fair ecosystem to exchange technical skills directly with trusted campus peers, because commercial coaching is cost-prohibitive and informal peer study groups suffer from lack of accountability, high ghosting rates, and fragmented tools.'""")

    # =========================================================================
    # SLIDE 13 (v2 9): How Might We Prompts (3 Large Cards)
    # =========================================================================
    slide13 = prs.slides.add_slide(blank_layout)
    add_header(slide13, 13, "Ideate & Frame", "How Might We Prompts", "Translating User Research Into Actionable Innovation Drivers")

    hmw_items = [
        ("Democratize Access?", "💡", "Enable affordable 1-on-1 peer learning without middleman markups?", "Direct UPI at ₹150–₹300/hr.", ORANGE),
        ("Prevent Ghosting?", "🛡️", "Guarantee study commitment without high financial stakes?", "Automated calendar sync & tokens.", TEAL),
        ("Streamline Learning?", "🚀", "Provide a single-window browser classroom without installs?", "WebRTC, whiteboard & Monaco.", ORANGE)
    ]
    for idx, (title_h, icon_h, prompt_h, focus_h, color_h) in enumerate(hmw_items):
        left_h = Inches(0.6 + idx * 4.14)
        add_standard_card(slide13, left_h, Inches(1.75), Inches(3.84), Inches(5.1), accent_color=color_h)
        tb_h = slide13.shapes.add_textbox(left_h + Inches(0.25), Inches(1.95), Inches(3.34), Inches(4.7))
        tf_h = tb_h.text_frame
        tf_h.word_wrap = True
        p_h1 = tf_h.paragraphs[0]
        p_h1.text = f"{icon_h}  HMW {title_h}"
        p_h1.font.name = FONT_NAME
        p_h1.font.size = Pt(22)
        p_h1.font.bold = True
        p_h1.font.color.rgb = TEXT_DARK
        p_h1.space_after = Pt(14)

        p_h2 = tf_h.add_paragraph()
        p_h2.text = prompt_h
        p_h2.font.name = FONT_NAME
        p_h2.font.size = Pt(18)
        p_h2.font.color.rgb = TEXT_DARK
        p_h2.space_after = Pt(18)

        p_h3 = tf_h.add_paragraph()
        p_h3.text = f"KEY FOCUS:\n{focus_h}"
        p_h3.font.name = FONT_NAME
        p_h3.font.size = Pt(16)
        p_h3.font.bold = True
        p_h3.font.color.rgb = color_h

    set_notes(slide13, """HMW Brainstorming Prompts:
1. HMW Democratize Access: How might we create a peer-driven micro-economy where learning is affordable ($2-$4 or ₹150-₹300/hr) and 100% of revenue goes directly to student tutors?
2. HMW Eliminate Ghosting: How might we guarantee session attendance and peer reliability without punitive financial barriers?
3. HMW Unify Collaborative Tools: How might we combine audio/video, whiteboard, and live code editing into a zero-install browser classroom?""")

    # =========================================================================
    # SLIDE 14 (v2 10a): Ideation & Brainstorming Methods
    # =========================================================================
    slide14 = prs.slides.add_slide(blank_layout)
    add_header(slide14, 14, "Brainstorm & Ideate", "Ideation & Brainstorming Methods", "Systematic Divergent Thinking Approaches Employed")
    add_card_content(slide14, Inches(0.6), Inches(1.75), Inches(3.84), Inches(5.1),
                     "Brainwriting 6-3-5", icon="✍️",
                     bullets=[
                         "6 participants generated 3 ideas",
                         "Silent peer rotations every 5 min",
                         "Neutralized dominant voices"
                     ], accent_color=ORANGE)
    add_card_content(slide14, Inches(4.74), Inches(1.75), Inches(3.84), Inches(5.1),
                     "SCAMPER Method", icon="🔄",
                     bullets=[
                         "Substituted commercial coaching fees",
                         "Combined video with Monaco editor",
                         "Eliminated middleman commission"
                     ], accent_color=TEAL)
    add_card_content(slide14, Inches(8.88), Inches(1.75), Inches(3.84), Inches(5.1),
                     "Worst Possible Idea", icon="💡",
                     bullets=[
                         "Brainstormed bidding cash for peers",
                         "Highlighted danger of bidding",
                         "Informed equalized peer micro-rates"
                     ], accent_color=ORANGE)
    set_notes(slide14, """Ideation Methodologies Conducted:
1. Brainwriting 6-3-5: 6 participants generated 3 ideas every 5 minutes across rotating sheets, yielding 36 rapid concepts without hierarchy.
2. SCAMPER Analysis: Substituted expensive tutors with peers; Combined video conferencing with interactive Monaco code editors; eliminated middleman platform fees.
3. Worst Possible Idea: Brainstormed letting students bid real money against each other, which revealed the danger of hyper-commercialization and led directly to an equalized, transparent peer micro-rate.
4. Crazy Eights & Analogous Storming: Applied developer pair-programming paradigms to campus peer learning.""")

    # =========================================================================
    # SLIDE 15 (v2 10b): Top Solution Concepts
    # =========================================================================
    slide15 = prs.slides.add_slide(blank_layout)
    add_header(slide15, 15, "Brainstorm & Ideate", "Top Solution Concepts", "Four Candidate Architectures Evaluated During Ideation")
    add_card_content(slide15, Inches(0.6), Inches(1.75), Inches(2.80), Inches(5.1),
                     "Direct UPI Pay", icon="⚡",
                     bullets=[
                         "Instant peer payments",
                         "0% platform commission",
                         "₹150–₹300/hr standard"
                     ], accent_color=ORANGE)
    add_card_content(slide15, Inches(3.70), Inches(1.75), Inches(2.80), Inches(5.1),
                     "WebRTC Room", icon="💻",
                     bullets=[
                         "Zero-install browser mesh",
                         "Shared Monaco editor",
                         "Collaborative whiteboard"
                     ], accent_color=TEAL)
    add_card_content(slide15, Inches(6.80), Inches(1.75), Inches(2.80), Inches(5.1),
                     "Karma Tokens", icon="🏅",
                     bullets=[
                         "Gamified karma score",
                         "Unlocks campus perks",
                         "Validates teaching portfolio"
                     ], accent_color=ORANGE)
    add_card_content(slide15, Inches(9.90), Inches(1.75), Inches(2.80), Inches(5.1),
                     "Calendar Sync", icon="📅",
                     bullets=[
                         "Automated RFC-5545 `.ics`",
                         "1-click Google Calendar",
                         "Cuts ghosting below 5%"
                     ], accent_color=TEAL)
    set_notes(slide15, """Selected Solution Concepts:
- Direct UPI Peer Exchange: Eliminates middleman transaction fees and guarantees 100% tutor earnings.
- WebRTC Zero-Install Room: In-browser audio/video mesh with embedded code compilation.
- Karma Reputation Tokens: Gamified karma score rewarding attendance, ratings, and peer helpfulness.
- Automated RFC-5545 Calendar Sync: Direct Google Calendar integration preventing missed sessions.""")

    # =========================================================================
    # SLIDE 16 (v2 11a): Impact vs Effort Prioritisation (Real 2x2 Matrix)
    # =========================================================================
    slide16 = prs.slides.add_slide(blank_layout)
    add_header(slide16, 16, "Prioritize & Scope", "Impact vs Effort Prioritisation", "2x2 Decision Matrix Guiding Feature Implementation")

    # 4 Quadrants:
    # Q1: Quick Wins - Top Left
    add_card_content(slide16, Inches(1.1), Inches(1.75), Inches(5.6), Inches(2.45),
                     "Quick Wins", icon="🚀",
                     bullets=[
                         "Direct UPI Pay",
                         "Calendar Sync",
                         "Peer Profiles"
                     ], accent_color=ORANGE)

    # Q2: Major Projects - Top Right
    add_card_content(slide16, Inches(7.0), Inches(1.75), Inches(5.6), Inches(2.45),
                     "Major Projects", icon="⭐",
                     bullets=[
                         "WebRTC Video Mesh",
                         "Monaco Editor",
                         "Vector Board"
                     ], accent_color=TEAL)

    # Q3: Fill-Ins - Bottom Left
    add_card_content(slide16, Inches(1.1), Inches(4.45), Inches(5.6), Inches(2.45),
                     "Fill-Ins", icon="📌",
                     bullets=[
                         "Streak Badges",
                         "Dark Theme",
                         "Sound Cues"
                     ], accent_color=ORANGE)

    # Q4: Deprioritized - Bottom Right
    add_card_content(slide16, Inches(7.0), Inches(4.45), Inches(5.6), Inches(2.45),
                     "Deprioritized", icon="⏸️",
                     bullets=[
                         "Cloud Video Storage",
                         "Desktop Apps",
                         "Fiat Escrow"
                     ], accent_color=TEAL)

    # Axis Labels (Effort X-Axis, Impact Y-Axis)
    x_lbl = slide16.shapes.add_textbox(Inches(1.1), Inches(6.92), Inches(11.5), Inches(0.28))
    tf_xl = x_lbl.text_frame
    p_xl = tf_xl.paragraphs[0]
    p_xl.text = "EFFORT  →  (Low to High)"
    p_xl.font.name = FONT_NAME
    p_xl.font.size = Pt(14)
    p_xl.font.bold = True
    p_xl.font.color.rgb = TEXT_MUTED
    p_xl.alignment = PP_ALIGN.CENTER

    set_notes(slide16, """MoSCoW & Impact-Effort Scope Prioritization:
- Must-Have: Core browser functionality: WebRTC P2P mesh, direct UPI payments, Monaco multi-language editor, and real-time whiteboard canvas.
- Should-Have: Token reward engine, calendar export, and intelligent bilateral pairing algorithm.
- Could-Have: Gamification habit loops, badges, and dark mode.
- Won't-Have: Server-side recording storage (expensive and unnecessary for peer tutoring) and desktop apps (browser zero-install provides maximum accessibility).""")

    # =========================================================================
    # SLIDE 17 (v2 11b): MoSCoW Scope Prioritisation
    # =========================================================================
    slide17 = prs.slides.add_slide(blank_layout)
    add_header(slide17, 17, "Prioritize & Scope", "MoSCoW Scope Prioritisation", "Categorizing Platform Scope For Minimum Viable Product")
    add_card_content(slide17, Inches(0.6), Inches(1.75), Inches(2.80), Inches(5.1),
                     "MUST HAVE", icon="🔴",
                     bullets=[
                         "WebRTC Video Mesh",
                         "Direct UPI Payments",
                         "Monaco Code Editor"
                     ], accent_color=ORANGE)
    add_card_content(slide17, Inches(3.70), Inches(1.75), Inches(2.80), Inches(5.1),
                     "SHOULD HAVE", icon="🟡",
                     bullets=[
                         "Karma Reward Tokens",
                         "Calendar .ics Sync",
                         "Bilateral Matchmaker"
                     ], accent_color=TEAL)
    add_card_content(slide17, Inches(6.80), Inches(1.75), Inches(2.80), Inches(5.1),
                     "COULD HAVE", icon="🟢",
                     bullets=[
                         "Study Streak Badges",
                         "Mentor Resume Badges",
                         "Live Code Compiler"
                     ], accent_color=ORANGE)
    add_card_content(slide17, Inches(9.90), Inches(1.75), Inches(2.80), Inches(5.1),
                     "WON'T HAVE", icon="⚪",
                     bullets=[
                         "Server Video Storage",
                         "Native Desktop Apps",
                         "Fiat Escrow Accounts"
                     ], accent_color=TEAL)
    set_notes(slide17, """MoSCoW Prioritization Breakdown:
- Must-Have: Browser WebRTC video, direct UPI payments, Monaco multi-language editor, synchronized vector whiteboard.
- Should-Have: Gamified token reward engine, calendar .ics export, peer matching algorithms.
- Could-Have: Daily study streak tracking, verified resume badges, multi-language compiler integrations.
- Won't-Have: Costly server-side cloud video storage, desktop executable apps, and centralized fiat escrow accounts.""")

    # =========================================================================
    # SLIDE 18 (v2 12a): Platform Operating Model
    # =========================================================================
    slide18 = prs.slides.add_slide(blank_layout)
    add_header(slide18, 18, "Selection & Strategy", "Platform Operating Model", "Direct Peer Economics Combined With In-Browser Workspace")
    add_card_content(slide18, Inches(0.6), Inches(1.75), Inches(5.91), Inches(5.1),
                     "Direct Peer Economics", icon="🤝", stat="₹150–₹300", stat_label="Hourly Peer Micro-Rate",
                     bullets=[
                         "Transparent hourly rates (₹150–₹300)",
                         "100% direct payout to student tutor",
                         "Zero middleman transaction fee",
                         "Instant UPI QR payment verification"
                     ], accent_color=ORANGE)
    add_card_content(slide18, Inches(6.81), Inches(1.75), Inches(5.91), Inches(5.1),
                     "Karma Token Engine", icon="🎖️", stat="100%", stat_label="Non-Monetary Karma Credits",
                     bullets=[
                         "Non-monetary reputation tokens",
                         "Awarded for ratings and streaks",
                         "Unlocks university library perks",
                         "Validates peer teaching portfolio"
                     ], accent_color=TEAL)
    set_notes(slide18, """Strategic Architecture Justification:
- Direct UPI payments ensure zero transaction fees and instant student satisfaction.
- The Mindroot Token Economy avoids crypto speculation: tokens are earned as gamified karma credits for attendance, streaks, and ratings, unlocking university library perks and resume credentials.
- In-browser WebRTC execution guarantees zero download friction for students on low-spec campus laptops.""")

    # =========================================================================
    # SLIDE 19 (v2 12b): Strategic Competitive Edge
    # =========================================================================
    slide19 = prs.slides.add_slide(blank_layout)
    add_header(slide19, 19, "Selection & Strategy", "Strategic Competitive Edge", "How Mindroot Solves The Flaws Of Commercial EdTech")
    add_card_content(slide19, Inches(0.6), Inches(1.75), Inches(5.91), Inches(5.1),
                     "Accessibility Advantage", icon="⚡",
                     bullets=[
                         "10x cheaper than commercial tuition",
                         "Zero software installation required",
                         "Runs smoothly on low-spec laptops",
                         "Instant WebRTC connection in browser"
                     ], accent_color=ORANGE)
    add_card_content(slide19, Inches(6.81), Inches(1.75), Inches(5.91), Inches(5.1),
                     "Accountability Advantage", icon="🛡️",
                     bullets=[
                         "Calendar sync cuts ghosting below 5%",
                         "Peer reviews ensure mentor quality",
                         "Interactive code editor boosts learning",
                         "Direct UPI ensures mutual commitment"
                     ], accent_color=TEAL)
    set_notes(slide19, """Why Mindroot Outperforms Existing Alternatives:
- Commercial Coaching Platforms: Charge ₹1,500–₹5,000/hr ($25-$80) and take 30-50% commission cuts. Mindroot provides transparent ₹150–₹300/hr peer rates with 0% platform fee.
- Informal WhatsApp Groups: Suffer 67% cancellation and ghosting rates due to lack of scheduling structure and financial commitment. Mindroot uses automated RFC-5545 calendar invites and micro-commitments to achieve >95% attendance.""")

    # =========================================================================
    # SLIDE 20 (v2 13): System Architecture Topology (Real Visual Diagram)
    # =========================================================================
    slide20 = prs.slides.add_slide(blank_layout)
    add_header(slide20, 20, "Prototype Architecture", "System Architecture Topology", "Production Three-Tier Web Application Infrastructure")

    tiers = [
        ("Client Tier", "React 18 & Monaco", ["React 18", "Vite", "TypeScript", "Monaco Editor"], ORANGE, Inches(0.6)),
        ("Real-Time Tier", "WebRTC & Signaling", ["Socket.io", "STUN Servers", "ICE Reconnect"], TEAL, Inches(4.74)),
        ("Backend & DB Tier", "Express & PostgreSQL", ["Node.js", "Express API", "Prisma ORM", "PostgreSQL"], ORANGE, Inches(8.88))
    ]

    for title_tr, role_tr, chips_tr, color_tr, left_tr in tiers:
        add_standard_card(slide20, left_tr, Inches(1.75), Inches(3.84), Inches(4.7), accent_color=color_tr)
        tb_tr = slide20.shapes.add_textbox(left_tr + Inches(0.25), Inches(1.95), Inches(3.34), Inches(4.3))
        tf_tr = tb_tr.text_frame
        tf_tr.word_wrap = True
        p_t1 = tf_tr.paragraphs[0]
        p_t1.text = title_tr
        p_t1.font.name = FONT_NAME
        p_t1.font.size = Pt(22)
        p_t1.font.bold = True
        p_t1.font.color.rgb = TEXT_DARK
        p_t1.space_after = Pt(6)

        p_t2 = tf_tr.add_paragraph()
        p_t2.text = f"ROLE:  {role_tr}"
        p_t2.font.name = FONT_NAME
        p_t2.font.size = Pt(16)
        p_t2.font.bold = True
        p_t2.font.color.rgb = color_tr
        p_t2.space_after = Pt(16)

        for c_text in chips_tr:
            p_ch = tf_tr.add_paragraph()
            p_ch.text = f"•  {c_text}"
            p_ch.font.name = FONT_NAME
            p_ch.font.size = Pt(18)
            p_ch.font.color.rgb = TEXT_DARK
            p_ch.space_after = Pt(6)

    # Connector Arrows between tiers
    arr1 = slide20.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(4.45), Inches(3.7), Inches(0.28), Inches(0.4))
    arr1.fill.solid()
    arr1.fill.fore_color.rgb = ORANGE
    arr1.line.fill.background()

    arr2 = slide20.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(8.59), Inches(3.7), Inches(0.28), Inches(0.4))
    arr2.fill.solid()
    arr2.fill.fore_color.rgb = TEAL
    arr2.line.fill.background()

    # Flow label bar at bottom
    flow_bar = slide20.shapes.add_textbox(Inches(0.6), Inches(6.6), Inches(12.133), Inches(0.35))
    tf_fb = flow_bar.text_frame
    p_fb = tf_fb.paragraphs[0]
    p_fb.text = "CLIENT (React/Monaco)  ⟷  REAL-TIME (WebRTC/Socket.io)  ⟷  BACKEND (Express/Postgres)"
    p_fb.font.name = FONT_NAME
    p_fb.font.size = Pt(14)
    p_fb.font.bold = True
    p_fb.font.color.rgb = TEXT_MUTED
    p_fb.alignment = PP_ALIGN.CENTER

    set_notes(slide20, """Technical Architecture Breakdown:
- Client Tier: React 18, Vite, TypeScript, and Tailwind CSS. Monaco Editor embed provides browser-based code compilation with syntax support.
- Communications Tier: WebRTC mesh handles peer-to-peer audio and video with Google STUN servers. Socket.io manages signaling, room negotiation, and vector coordinate broadcast.
- Data Tier: Node.js Express server connected via Prisma ORM to PostgreSQL. Automated RFC-5545 generation builds standard .ics calendar files for Google Calendar and Outlook.""")

    # =========================================================================
    # SLIDE 21 (v2 14a): Prototype: Matching & Booking
    # =========================================================================
    slide21 = prs.slides.add_slide(blank_layout)
    add_header(slide21, 21, "Live Prototype Walkthrough", "Prototype: Matching & Booking", "Peer Mentor Search & Direct UPI Payment Verification")

    # Left Screenshot: Matchmaker (>= 6" x 3.4")
    card_ss1 = add_standard_card(slide21, Inches(0.55), Inches(1.75), Inches(6.0), Inches(5.1), accent_color=ORANGE)
    if os.path.exists("screenshots/03_matchmaker.png"):
        slide21.shapes.add_picture("screenshots/03_matchmaker.png", Inches(0.65), Inches(1.95), width=Inches(5.8), height=Inches(3.45))
    cap1 = slide21.shapes.add_textbox(Inches(0.65), Inches(5.65), Inches(5.8), Inches(0.6))
    tf_cp1 = cap1.text_frame
    tf_cp1.word_wrap = True
    p_cp1 = tf_cp1.paragraphs[0]
    p_cp1.text = "Explore Mentors & Bilateral Matchmaker"
    p_cp1.font.name = FONT_NAME
    p_cp1.font.size = Pt(18)
    p_cp1.font.bold = True
    p_cp1.font.color.rgb = TEXT_DARK
    p_cp1.alignment = PP_ALIGN.CENTER

    # Right Screenshot: Booking (>= 6" x 3.4")
    card_ss2 = add_standard_card(slide21, Inches(6.78), Inches(1.75), Inches(6.0), Inches(5.1), accent_color=TEAL)
    if os.path.exists("screenshots/04_booking.png"):
        slide21.shapes.add_picture("screenshots/04_booking.png", Inches(6.88), Inches(1.95), width=Inches(5.8), height=Inches(3.45))
    cap2 = slide21.shapes.add_textbox(Inches(6.88), Inches(5.65), Inches(5.8), Inches(0.6))
    tf_cp2 = cap2.text_frame
    tf_cp2.word_wrap = True
    p_cp2 = tf_cp2.paragraphs[0]
    p_cp2.text = "Direct UPI Payment & Calendar Sync"
    p_cp2.font.name = FONT_NAME
    p_cp2.font.size = Pt(18)
    p_cp2.font.bold = True
    p_cp2.font.color.rgb = TEXT_DARK
    p_cp2.alignment = PP_ALIGN.CENTER

    set_notes(slide21, """Working Prototype Demonstration Script (Discovery & Booking):
1. Screen 1: Explore & Matchmaker: Search peer mentors by subject (Data Structures, React, Python). Displays hourly UPI rate (₹200/hr) and peer reputation score.
2. Screen 2: Direct UPI Modal: Displays peer tutor's UPI QR code and payment verification with automated Google Calendar .ics export.""")

    # =========================================================================
    # SLIDE 22 (v2 14b): Prototype: Live Workspace
    # =========================================================================
    slide22 = prs.slides.add_slide(blank_layout)
    add_header(slide22, 22, "Live Prototype Walkthrough", "Prototype: Live Workspace", "Real-Time WebRTC Video Classroom & Collaborative Whiteboard")

    # Left Screenshot: Classroom (>= 6" x 3.4")
    card_ss3 = add_standard_card(slide22, Inches(0.55), Inches(1.75), Inches(6.0), Inches(5.1), accent_color=ORANGE)
    if os.path.exists("screenshots/05_classroom.png"):
        slide22.shapes.add_picture("screenshots/05_classroom.png", Inches(0.65), Inches(1.95), width=Inches(5.8), height=Inches(3.45))
    cap3 = slide22.shapes.add_textbox(Inches(0.65), Inches(5.65), Inches(5.8), Inches(0.6))
    tf_cp3 = cap3.text_frame
    tf_cp3.word_wrap = True
    p_cp3 = tf_cp3.paragraphs[0]
    p_cp3.text = "WebRTC Video Classroom & Code Editor"
    p_cp3.font.name = FONT_NAME
    p_cp3.font.size = Pt(18)
    p_cp3.font.bold = True
    p_cp3.font.color.rgb = TEXT_DARK
    p_cp3.alignment = PP_ALIGN.CENTER

    # Right Screenshot: Whiteboard (>= 6" x 3.4")
    card_ss4 = add_standard_card(slide22, Inches(6.78), Inches(1.75), Inches(6.0), Inches(5.1), accent_color=TEAL)
    if os.path.exists("screenshots/06_whiteboard_code.png"):
        slide22.shapes.add_picture("screenshots/06_whiteboard_code.png", Inches(6.88), Inches(1.95), width=Inches(5.8), height=Inches(3.45))
    cap4 = slide22.shapes.add_textbox(Inches(6.88), Inches(5.65), Inches(5.8), Inches(0.6))
    tf_cp4 = cap4.text_frame
    tf_cp4.word_wrap = True
    p_cp4 = tf_cp4.paragraphs[0]
    p_cp4.text = "Collaborative Vector Whiteboard Canvas"
    p_cp4.font.name = FONT_NAME
    p_cp4.font.size = Pt(18)
    p_cp4.font.bold = True
    p_cp4.font.color.rgb = TEXT_DARK
    p_cp4.alignment = PP_ALIGN.CENTER

    set_notes(slide22, """Working Prototype Demonstration Script (Classroom & Whiteboard):
1. Screen 3: WebRTC Classroom: Zero-install room with sub-200ms video call, Monaco code runner supporting C++, Java, and Python.
2. Screen 4: Collaborative Whiteboard: Synchronized vector canvas for drawing binary trees, graph traversals, and system diagrams.""")

    # =========================================================================
    # SLIDE 23 (v2 15): Usability Testing Metrics (Starts at 0!)
    # =========================================================================
    slide23 = prs.slides.add_slide(blank_layout)
    add_header(slide23, 23, "Evaluation & Validation", "Usability Testing Metrics", "Empirical Validation With B.Tech Students Across Core Tasks")

    # Left: Usability Chart (Starts strictly at 0!)
    add_standard_card(slide23, Inches(0.6), Inches(1.75), Inches(7.6), Inches(5.1), accent_color=ORANGE)
    if os.path.exists("presentation_v3_assets/usability_chart.png"):
        slide23.shapes.add_picture("presentation_v3_assets/usability_chart.png", Inches(0.8), Inches(1.95), width=Inches(7.2), height=Inches(4.6))

    # Right: Benchmarks Card
    add_card_content(slide23, Inches(8.5), Inches(1.75), Inches(4.233), Inches(5.1),
                     "Validation Scores", icon="🏆", stat="93.8%", stat_label="Task Completion Rate",
                     bullets=[
                         "SUS Score: 92.4 / 100",
                         "Benchmark: 68.0 industry avg",
                         "Student Rating: 4.9 / 5.0"
                     ], accent_color=TEAL)

    set_notes(slide23, """Usability Evaluation Results:
- User testing conducted with B.Tech students at JG University across 5 critical tasks: Registration, UPI Booking, WebRTC Call Connection, Whiteboard Sync, and Token Credit.
- Average Task Completion Rate: 93.8%.
- System Usability Scale (SUS): 92.4 / 100, placing Mindroot in the top 5th percentile of usable software products (industry benchmark is 68.0).
- Student feedback verified strong enthusiasm for direct UPI payments and reputation token incentives.""")

    # =========================================================================
    # SLIDE 24 (v2 16a): Iterative Refinements: Workflow (3 Rows Before/After)
    # =========================================================================
    slide24 = prs.slides.add_slide(blank_layout)
    add_header(slide24, 24, "Iterative Refinements", "Iterative Refinements: Workflow", "UX Enhancements Implemented Based On User Testing")

    rows24 = [
        ("Calendar Sync", "Manually copied links; risked missing calls.", "1-click Google Calendar export inside modal."),
        ("UPI Payment", "Payment mechanism ambiguous between tokens and cash.", "Separated direct UPI payments from tokens."),
        ("Classroom View", "Whiteboard and code rigidly stacked vertically.", "Added dynamic split-screen and 1-click fullscreen.")
    ]

    for idx, (title_rw, before_txt, after_txt) in enumerate(rows24):
        top_rw = Inches(1.75 + idx * 1.7)
        add_standard_card(slide24, Inches(0.6), top_rw, Inches(12.133), Inches(1.5), accent_color=ORANGE if idx % 2 == 0 else TEAL)

        # Title column
        tb_rt = slide24.shapes.add_textbox(Inches(0.85), top_rw + Inches(0.2), Inches(3.2), Inches(1.1))
        tf_rt = tb_rt.text_frame
        p_rt = tf_rt.paragraphs[0]
        p_rt.text = f"{idx+1}. {title_rw}"
        p_rt.font.name = FONT_NAME
        p_rt.font.size = Pt(20)
        p_rt.font.bold = True
        p_rt.font.color.rgb = TEXT_DARK

        # Before cell (small red label [BEFORE])
        tb_bf = slide24.shapes.add_textbox(Inches(4.2), top_rw + Inches(0.2), Inches(3.8), Inches(1.1))
        tf_bf = tb_bf.text_frame
        tf_bf.word_wrap = True
        p_bf1 = tf_bf.paragraphs[0]
        p_bf1.text = "BEFORE:"
        p_bf1.font.name = FONT_NAME
        p_bf1.font.size = Pt(14)
        p_bf1.font.bold = True
        p_bf1.font.color.rgb = RED_ACCENT
        p_bf1.space_after = Pt(2)
        p_bf2 = tf_bf.add_paragraph()
        p_bf2.text = before_txt
        p_bf2.font.name = FONT_NAME
        p_bf2.font.size = Pt(18)
        p_bf2.font.color.rgb = TEXT_DARK

        # After cell (small green label [AFTER])
        tb_af = slide24.shapes.add_textbox(Inches(8.2), top_rw + Inches(0.2), Inches(4.3), Inches(1.1))
        tf_af = tb_af.text_frame
        tf_af.word_wrap = True
        p_af1 = tf_af.paragraphs[0]
        p_af1.text = "AFTER:"
        p_af1.font.name = FONT_NAME
        p_af1.font.size = Pt(14)
        p_af1.font.bold = True
        p_af1.font.color.rgb = GREEN_ACCENT
        p_af1.space_after = Pt(2)
        p_af2 = tf_af.add_paragraph()
        p_af2.text = after_txt
        p_af2.font.name = FONT_NAME
        p_af2.font.size = Pt(18)
        p_af2.font.bold = True
        p_af2.font.color.rgb = TEXT_DARK

    set_notes(slide24, """Iterative Testing Refinements (Workflow & Interface):
1. Calendar Sync: Automated RFC-5545 calendar export eliminates manual link sharing, lifting on-time attendance from ~70% to >95%.
2. Direct UPI Clarity: Clarified separation between cash UPI transfers and gamified Mindroot tokens, eliminating user confusion.
3. Split Viewport: Enabled dynamic toggle between full whiteboard and full code editor to fit varied study styles.""")

    # =========================================================================
    # SLIDE 25 (v2 16b): Iterative Refinements: Platform (2 Rows Before/After)
    # =========================================================================
    slide25 = prs.slides.add_slide(blank_layout)
    add_header(slide25, 25, "Iterative Refinements", "Iterative Refinements: Platform", "Sustaining Student Habits & Engineering Resilience")

    rows25 = [
        ("Daily Study Streaks", "Usage clustered only during peak exam weeks.", "Added daily streaks and mentor badges."),
        ("Network Resilience", "Wi-Fi drops permanently dropped video calls.", "Integrated automated ICE restart and retries.")
    ]

    for idx, (title_rw, before_txt, after_txt) in enumerate(rows25):
        top_rw = Inches(2.1 + idx * 2.4)
        add_standard_card(slide25, Inches(0.6), top_rw, Inches(12.133), Inches(2.0), accent_color=ORANGE if idx % 2 == 0 else TEAL)

        # Title column
        tb_rt = slide25.shapes.add_textbox(Inches(0.85), top_rw + Inches(0.35), Inches(3.2), Inches(1.4))
        tf_rt = tb_rt.text_frame
        p_rt = tf_rt.paragraphs[0]
        p_rt.text = f"{idx+4}. {title_rw}"
        p_rt.font.name = FONT_NAME
        p_rt.font.size = Pt(22)
        p_rt.font.bold = True
        p_rt.font.color.rgb = TEXT_DARK

        # Before cell
        tb_bf = slide25.shapes.add_textbox(Inches(4.2), top_rw + Inches(0.35), Inches(3.8), Inches(1.4))
        tf_bf = tb_bf.text_frame
        tf_bf.word_wrap = True
        p_bf1 = tf_bf.paragraphs[0]
        p_bf1.text = "BEFORE:"
        p_bf1.font.name = FONT_NAME
        p_bf1.font.size = Pt(14)
        p_bf1.font.bold = True
        p_bf1.font.color.rgb = RED_ACCENT
        p_bf1.space_after = Pt(2)
        p_bf2 = tf_bf.add_paragraph()
        p_bf2.text = before_txt
        p_bf2.font.name = FONT_NAME
        p_bf2.font.size = Pt(18)
        p_bf2.font.color.rgb = TEXT_DARK

        # After cell
        tb_af = slide25.shapes.add_textbox(Inches(8.2), top_rw + Inches(0.35), Inches(4.3), Inches(1.4))
        tf_af = tb_af.text_frame
        tf_af.word_wrap = True
        p_af1 = tf_af.paragraphs[0]
        p_af1.text = "AFTER:"
        p_af1.font.name = FONT_NAME
        p_af1.font.size = Pt(14)
        p_af1.font.bold = True
        p_af1.font.color.rgb = GREEN_ACCENT
        p_af1.space_after = Pt(2)
        p_af2 = tf_af.add_paragraph()
        p_af2.text = after_txt
        p_af2.font.name = FONT_NAME
        p_af2.font.size = Pt(18)
        p_af2.font.bold = True
        p_af2.font.color.rgb = TEXT_DARK

    set_notes(slide25, """Iterative Testing Refinements (Habits & Resilience):
4. Retention Streaks: Added daily study streaks to smooth out platform usage across semester weeks rather than cramming only before exams.
5. Network Resilience: Built automated ICE reconnection to recover from campus Wi-Fi drops without terminating calls.""")

    # =========================================================================
    # SLIDE 26 (v2 17a): Project Impact & Outcomes
    # =========================================================================
    slide26 = prs.slides.add_slide(blank_layout)
    add_header(slide26, 26, "Vision & Roadmap", "Project Impact & Outcomes", "Validating Social & Academic Impact Across University Cohorts")
    add_card_content(slide26, Inches(0.6), Inches(1.75), Inches(5.91), Inches(5.1),
                     "Democratized Learning", icon="🎓", stat="₹150–₹300", stat_label="Affordable Peer Micro-Rate",
                     bullets=[
                         "Eliminates coaching barriers",
                         "Accessible to all undergraduates",
                         "1-on-1 personalized doubt solving"
                     ], accent_color=ORANGE)
    add_card_content(slide26, Inches(6.81), Inches(1.75), Inches(5.91), Inches(5.1),
                     "Economic Empowerment", icon="💼", stat="100%", stat_label="Direct UPI Peer Payout",
                     bullets=[
                         "Seniors monetize academic skills",
                         "Earn verified teaching credentials",
                         "Builds campus collaborative culture"
                     ], accent_color=TEAL)
    set_notes(slide26, """Project Impact & Social Significance:
- Democratized Higher Learning: Affordable 1-on-1 peer tutoring at ₹150–₹300/session breaks private coaching monopolies, making personalized technical mentorship accessible to all engineering students.
- Peer Economic Empowerment: Top-performing senior students earn direct, dignified academic income via UPI without platform commission fees while building validated resume credentials.""")

    # =========================================================================
    # SLIDE 27 (v2 17b): Future Production Roadmap
    # =========================================================================
    slide27 = prs.slides.add_slide(blank_layout)
    add_header(slide27, 27, "Vision & Roadmap", "Future Production Roadmap", "Three Execution Horizons for Campus Scale & Enterprise Reach")
    add_card_content(slide27, Inches(0.6), Inches(1.75), Inches(3.84), Inches(5.1),
                     "Phase 1: Mobile App", icon="📱",
                     bullets=[
                         "React Native iOS & Android apps",
                         "1-tap UPI deep-linking alerts",
                         "Mobile whiteboard viewing mode"
                     ], accent_color=ORANGE)
    add_card_content(slide27, Inches(4.74), Inches(1.75), Inches(3.84), Inches(5.1),
                     "Phase 2: AI Matching", icon="🤖",
                     bullets=[
                         "NLP syllabus & timetable pairing",
                         "Automated session notes summaries",
                         "Intelligent mentor recommendations"
                     ], accent_color=TEAL)
    add_card_content(slide27, Inches(8.88), Inches(1.75), Inches(3.84), Inches(5.1),
                     "Phase 3: Campus Fleet", icon="🏛️",
                     bullets=[
                         "Multi-college institutional federation",
                         "Departmental faculty dashboard",
                         "Formal academic credit recognition"
                     ], accent_color=ORANGE)
    set_notes(slide27, """Future Roadmap Horizons:
- Phase 1: React Native Mobile App: Push notification reminders and instant 1-tap UPI deep-linking for mobile devices.
- Phase 2: AI Semantic Matching: NLP-based matching pairing students based on syllabus weaknesses and exam timetables.
- Phase 3: University Institutional Federation: Multi-college deployments allowing cross-campus peer exchange with academic credit recognition.""")

    # =========================================================================
    # SLIDE 28 (v2 17c): Capstone Defence: Thank You
    # =========================================================================
    slide28 = prs.slides.add_slide(blank_layout)
    add_header(slide28, 28, "B.Tech Capstone Defence", "Capstone Defence: Thank You", "Open for Questions & Technical Discussion")
    add_card_content(slide28, Inches(0.6), Inches(1.75), Inches(5.91), Inches(5.1),
                     "Mindroot Summary", icon="🚀",
                     bullets=[
                         "Student-to-student peer exchange",
                         "Transparent UPI rates (₹150–₹300/hr)",
                         "Zero-install WebRTC classroom",
                         "Gamified karma tokens and credentials"
                     ], accent_color=ORANGE)
    add_card_content(slide28, Inches(6.81), Inches(1.75), Inches(5.91), Inches(5.1),
                     "Project Team & Institution", icon="👥",
                     bullets=[
                         "Nayak Pragati (Seat: BCA33424041036)",
                         "Prajapati Vidhi (Seat: BCA33424041079)",
                         "Prof. Ronak Joshi (Project Guide)",
                         "JG University, Ahmedabad • CSE Dept"
                     ], accent_color=TEAL)
    set_notes(slide28, """Conclusion Remarks & Defence Q&A Preparation:
- Concluding Statement: Mindroot proves that university students can access high-caliber 1-on-1 tutoring without financial constraints through direct UPI micro-payments, peer accountability, and integrated browser tooling.
- Ready for Faculty Q&A:
  * Q: How does Mindroot prevent payment disputes?
    A: Student tutors verify receipt of direct UPI transfers prior to entering the live room; automated calendar invites record timestamps.
  * Q: How do tokens differ from real money?
    A: Tokens cannot be bought or cashed out. They function strictly as an engagement and karma reputation score unlocking resume credentials and campus privileges.""")

    output_path = "Mindroot_Master_Presentation_v3.pptx"
    prs.save(output_path)
    print(f"Presentation successfully saved to: {output_path}")

if __name__ == '__main__':
    build_deck()
