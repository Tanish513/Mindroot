import os
import pptx
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

# -------------------------------------------------------------
# WARM, COSY & EYE-CATCHING COLOR PALETTE
# -------------------------------------------------------------
BG_COLOR = RGBColor(0xFD, 0xFB, 0xF7)       # Warm soft cream
CARD_BG = RGBColor(0xFF, 0xFF, 0xFF)        # Clean warm white
CARD_BORDER = RGBColor(0xEB, 0xDC, 0xCD)    # Soft warm border
CARD_ACCENT_BG = RGBColor(0xFF, 0xF7, 0xED) # Very soft terracotta tint
CARD_GREEN_BG = RGBColor(0xEC, 0xFD, 0xF5)  # Very soft sage tint
CARD_HONEY_BG = RGBColor(0xFF, 0xFB, 0xEB)  # Very soft honey amber tint
CARD_ROSE_BG = RGBColor(0xFF, 0xF1, 0xF2)   # Very soft rose tint
CARD_BLUE_BG = RGBColor(0xF0, 0xF9, 0xFF)   # Very soft sky tint

TEXT_PRIMARY = RGBColor(0x1C, 0x19, 0x17)   # Deep warm espresso
TEXT_SECONDARY = RGBColor(0x38, 0x34, 0x31) # High-contrast readable warm charcoal
TEXT_LIGHT = RGBColor(0x78, 0x71, 0x6C)     # Muted warm stone

ACCENT_TERRACOTTA = RGBColor(0xC2, 0x41, 0x0C) # Deep warm terracotta
ACCENT_AMBER = RGBColor(0xD9, 0x77, 0x06)      # Warm honey amber
ACCENT_CORAL = RGBColor(0xEA, 0x58, 0x0C)      # Vibrant warm coral
ACCENT_SAGE = RGBColor(0x05, 0x96, 0x69)       # Warm cosy emerald
ACCENT_GOLD = RGBColor(0xF5, 0x9E, 0x0B)       # Golden amber
ACCENT_ROSE = RGBColor(0xBE, 0x12, 0x3C)       # Warm deep rose
WHITE = RGBColor(0xFF, 0xFF, 0xFF)

FONT_HEADING = 'Segoe UI'
FONT_BODY = 'Segoe UI'

def create_deck():
    prs = pptx.Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank_layout = prs.slide_layouts[6]

    def apply_slide_background(slide):
        bg = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(7.5))
        bg.fill.solid()
        bg.fill.fore_color.rgb = BG_COLOR
        bg.line.fill.background()
        
        # Warm top accent line
        top_bar = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(0.09))
        top_bar.fill.solid()
        top_bar.fill.fore_color.rgb = ACCENT_TERRACOTTA
        top_bar.line.fill.background()

    def add_header(slide, slide_num, category, title):
        apply_slide_background(slide)

        # Category Pill Tag
        pill = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), Inches(0.32), Inches(4.2), Inches(0.36))
        pill.fill.solid()
        pill.fill.fore_color.rgb = CARD_ACCENT_BG
        pill.line.color.rgb = CARD_BORDER
        pill.line.width = Pt(1.2)
        tf_pill = pill.text_frame
        tf_pill.vertical_anchor = MSO_ANCHOR.MIDDLE
        p_pill = tf_pill.paragraphs[0]
        p_pill.text = category.upper()
        p_pill.font.name = FONT_HEADING
        p_pill.font.size = Pt(10.5)
        p_pill.font.bold = True
        p_pill.font.color.rgb = ACCENT_TERRACOTTA
        p_pill.alignment = PP_ALIGN.CENTER

        # Slide Number Badge
        badge = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(11.3), Inches(0.32), Inches(1.2), Inches(0.36))
        badge.fill.solid()
        badge.fill.fore_color.rgb = CARD_BG
        badge.line.color.rgb = CARD_BORDER
        badge.line.width = Pt(1.2)
        tf_b = badge.text_frame
        tf_b.vertical_anchor = MSO_ANCHOR.MIDDLE
        p_b = tf_b.paragraphs[0]
        p_b.text = f"{slide_num:02d} / 17"
        p_b.font.name = FONT_HEADING
        p_b.font.size = Pt(11)
        p_b.font.bold = True
        p_b.font.color.rgb = ACCENT_AMBER
        p_b.alignment = PP_ALIGN.CENTER

        # Big Slide Title (Large, bold, eye-catching)
        tx_box = slide.shapes.add_textbox(Inches(0.8), Inches(0.70), Inches(11.7), Inches(0.70))
        tf = tx_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = title
        p.font.name = FONT_HEADING
        p.font.size = Pt(23)
        p.font.bold = True
        p.font.color.rgb = TEXT_PRIMARY

        # Footer
        ft_box = slide.shapes.add_textbox(Inches(0.8), Inches(7.15), Inches(11.7), Inches(0.3))
        ft_tf = ft_box.text_frame
        p_ft = ft_tf.paragraphs[0]
        p_ft.text = "MINDROOT — STUDENT TO STUDENT PEER SKILL EXCHANGE PLATFORM  |  JG UNIVERSITY — B.TECH"
        p_ft.font.name = FONT_BODY
        p_ft.font.size = Pt(9)
        p_ft.font.bold = True
        p_ft.font.color.rgb = TEXT_LIGHT

    def add_card(slide, left, top, width, height, bg=CARD_BG, border=CARD_BORDER):
        card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, left, top, width, height)
        card.fill.solid()
        card.fill.fore_color.rgb = bg
        card.line.color.rgb = border
        card.line.width = Pt(1.3)
        return card

    # =========================================================================
    # SLIDE 1: Title, Problem Area & Group Members
    # =========================================================================
    slide1 = prs.slides.add_slide(blank_layout)
    apply_slide_background(slide1)

    # Hero Main Card
    add_card(slide1, Inches(0.8), Inches(0.7), Inches(11.733), Inches(3.6), bg=CARD_BG)

    tag_shape = slide1.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(1.1), Inches(0.95), Inches(6.8), Inches(0.38))
    tag_shape.fill.solid()
    tag_shape.fill.fore_color.rgb = CARD_ACCENT_BG
    tag_shape.line.color.rgb = CARD_BORDER
    tf_tag = tag_shape.text_frame
    tf_tag.vertical_anchor = MSO_ANCHOR.MIDDLE
    p_tag = tf_tag.paragraphs[0]
    p_tag.text = "B.TECH CAPSTONE PROJECT  •  DEPARTMENT OF COMPUTER SCIENCE & ENGINEERING"
    p_tag.font.name = FONT_HEADING
    p_tag.font.size = Pt(10.5)
    p_tag.font.bold = True
    p_tag.font.color.rgb = ACCENT_TERRACOTTA

    # Title & Subtitle Box
    t_box = slide1.shapes.add_textbox(Inches(1.1), Inches(1.35), Inches(11.1), Inches(2.8))
    tf1 = t_box.text_frame
    tf1.word_wrap = True

    p_t = tf1.paragraphs[0]
    p_t.text = "MINDROOT"
    p_t.font.name = FONT_HEADING
    p_t.font.size = Pt(40)
    p_t.font.bold = True
    p_t.font.color.rgb = ACCENT_TERRACOTTA

    p_sub = tf1.add_paragraph()
    p_sub.text = "Peer Skill Exchange Platform (Student to Student Collaborative Learning)"
    p_sub.font.name = FONT_HEADING
    p_sub.font.size = Pt(18)
    p_sub.font.bold = True
    p_sub.font.color.rgb = ACCENT_AMBER

    p_dom = tf1.add_paragraph()
    p_dom.text = "\nPROBLEM AREA & FOCUS DOMAIN:"
    p_dom.font.size = Pt(12.5)
    p_dom.font.bold = True
    p_dom.font.color.rgb = TEXT_PRIMARY

    p_dom_items = tf1.add_paragraph()
    p_dom_items.text = "• Campus Peer Learning Inequity  •  Commercial Tutoring Fees (₹1,500–₹5,000/hr)  •  Direct UPI Micro-Payments  •  Mindroot Reward Tokens & Gamified Karma"
    p_dom_items.font.size = Pt(12)
    p_dom_items.font.color.rgb = TEXT_SECONDARY

    # Three Bottom Info Cards
    card_w = Inches(3.75)
    gap = Inches(0.24)

    # 1. Team Members
    c1 = add_card(slide1, Inches(0.8), Inches(4.55), card_w, Inches(2.35), bg=CARD_ACCENT_BG)
    b1 = slide1.shapes.add_textbox(Inches(1.0), Inches(4.7), Inches(3.35), Inches(2.05))
    tf_b1 = b1.text_frame
    tf_b1.word_wrap = True
    p = tf_b1.paragraphs[0]
    p.text = "PROJECT TEAM MEMBERS"
    p.font.size = Pt(13.5)
    p.font.bold = True
    p.font.color.rgb = ACCENT_TERRACOTTA

    members = [
        ("Nayak Pragati", "BCA33424041036"),
        ("Prajapati Vidhi", "BCA33424041079")
    ]
    for name, roll in members:
        p_m = tf_b1.add_paragraph()
        p_m.space_before = Pt(6)
        r1 = p_m.add_run()
        r1.text = "• " + name + " "
        r1.font.bold = True
        r1.font.size = Pt(12.5)
        r1.font.color.rgb = TEXT_PRIMARY
        r2 = p_m.add_run()
        r2.text = f"(Seat No: {roll})"
        r2.font.size = Pt(11.5)
        r2.font.color.rgb = TEXT_SECONDARY

    # 2. Mentor
    c2 = add_card(slide1, Inches(0.8) + card_w + gap, Inches(4.55), card_w, Inches(2.35), bg=CARD_GREEN_BG)
    b2 = slide1.shapes.add_textbox(Inches(1.0) + card_w + gap, Inches(4.7), Inches(3.35), Inches(2.05))
    tf_b2 = b2.text_frame
    tf_b2.word_wrap = True
    p = tf_b2.paragraphs[0]
    p.text = "PROJECT MENTOR"
    p.font.size = Pt(13.5)
    p.font.bold = True
    p.font.color.rgb = ACCENT_SAGE

    p_men = tf_b2.add_paragraph()
    p_men.space_before = Pt(6)
    p_men.text = "Prof. Ronak Joshi"
    p_men.font.bold = True
    p_men.font.size = Pt(14)
    p_men.font.color.rgb = TEXT_PRIMARY

    p_men_des = tf_b2.add_paragraph()
    p_men_des.space_before = Pt(2)
    p_men_des.text = "Assistant Professor\nDepartment of Computer Science & Engineering (B.Tech)\nJG University"
    p_men_des.font.size = Pt(11.5)
    p_men_des.font.color.rgb = TEXT_SECONDARY

    # 3. Institution
    c3 = add_card(slide1, Inches(0.8) + (card_w + gap)*2, Inches(4.55), card_w, Inches(2.35), bg=CARD_BG)
    b3 = slide1.shapes.add_textbox(Inches(1.0) + (card_w + gap)*2, Inches(4.7), Inches(3.35), Inches(2.05))
    tf_b3 = b3.text_frame
    tf_b3.word_wrap = True
    p = tf_b3.paragraphs[0]
    p.text = "INSTITUTION & UNIVERSITY"
    p.font.size = Pt(13.5)
    p.font.bold = True
    p.font.color.rgb = ACCENT_AMBER

    p_inst = tf_b3.add_paragraph()
    p_inst.space_before = Pt(6)
    p_inst.text = "JG University"
    p_inst.font.bold = True
    p_inst.font.size = Pt(14)
    p_inst.font.color.rgb = TEXT_PRIMARY

    p_inst_sub = tf_b3.add_paragraph()
    p_inst_sub.space_before = Pt(2)
    p_inst_sub.text = "Faculty of Technology\nDepartment of Computer Science & Engineering (B.Tech)\nAhmedabad, Gujarat"
    p_inst_sub.font.size = Pt(11.5)
    p_inst_sub.font.color.rgb = TEXT_SECONDARY

    # =========================================================================
    # SLIDE 2: Problem Background & Why We Selected It
    # =========================================================================
    slide2 = prs.slides.add_slide(blank_layout)
    add_header(slide2, 2, "Problem Context & Motivation", "Problem Background & Why We Selected Mindroot")

    cards_data_2 = [
        ("THE ACADEMIC SKILL GAP", [
            ("Talent Disconnect:", "Students master modern frameworks (React, Node, Cloud) but struggle in core exams (DSA, DBMS, OS)."),
            ("Untapped Capital:", "Senior students excel in subjects juniors struggle with, but have no structured platform to connect."),
            ("Informal Chaos:", "WhatsApp study groups suffer 67% ghosting, zero attendance accountability, and meme clutter.")
        ], ACCENT_TERRACOTTA, Inches(0.8)),

        ("COMMERCIAL COACHING CRISIS", [
            ("Cost Gatekeeping:", "Commercial private coaching charges ₹1,500–₹5,000/hr — completely out of reach for college budgets."),
            ("Generic Curriculum:", "External coaching teaches cookie-cutter syllabi, ignoring university exam patterns and lab tasks."),
            ("Social Hesitation:", "Students feel shy asking basic doubts to college professors in 80-student lecture halls.")
        ], ACCENT_AMBER, Inches(4.78)),

        ("WHY WE SELECTED MINDROOT", [
            ("Direct UPI Micro-Payments:", "Transparent, affordable peer rates (₹150–₹300/hr) paid directly to peer tutors via UPI."),
            ("Mindroot Reward Tokens:", "Gamified reputation credits rewarded for teaching, consistency streaks, and 5-star peer reviews."),
            ("All-in-One Learning Room:", "WebRTC video call + interactive vector whiteboard + synchronized code editor in one browser tab.")
        ], ACCENT_SAGE, Inches(8.76))
    ]

    for title, points, color, x_pos in cards_data_2:
        add_card(slide2, x_pos, Inches(1.5), Inches(3.77), Inches(5.3), bg=CARD_BG)
        tb = slide2.shapes.add_textbox(x_pos + Inches(0.2), Inches(1.75), Inches(3.37), Inches(4.8))
        tf = tb.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = title
        p.font.size = Pt(14)
        p.font.bold = True
        p.font.color.rgb = color

        for heading, body in points:
            p_pt = tf.add_paragraph()
            p_pt.space_before = Pt(10)
            r1 = p_pt.add_run()
            r1.text = "• " + heading + " "
            r1.font.bold = True
            r1.font.size = Pt(12)
            r1.font.color.rgb = TEXT_PRIMARY
            r2 = p_pt.add_run()
            r2.text = body
            r2.font.size = Pt(11.5)
            r2.font.color.rgb = TEXT_SECONDARY

    # =========================================================================
    # SLIDE 3: Target Users & User Research Methods
    # =========================================================================
    slide3 = prs.slides.add_slide(blank_layout)
    add_header(slide3, 3, "Empathize & Discover", "Target Users & User Research Methods")

    # Left: Target Users
    add_card(slide3, Inches(0.8), Inches(1.5), Inches(5.733), Inches(5.3), bg=CARD_BG)
    u_box = slide3.shapes.add_textbox(Inches(1.0), Inches(1.75), Inches(5.333), Inches(4.8))
    tf_u = u_box.text_frame
    tf_u.word_wrap = True
    p = tf_u.paragraphs[0]
    p.text = "TARGET USER SEGMENTS"
    p.font.size = Pt(15)
    p.font.bold = True
    p.font.color.rgb = ACCENT_TERRACOTTA

    u_points = [
        ("B.Tech / College Undergrads:", "Engineering students seeking affordable, 1-on-1 exam prep and coding doubt-solving from trusted seniors."),
        ("Peer Mentors & Subject Champions:", "High-performing students who want to earn pocket money via direct UPI while building leadership credentials."),
        ("Campus Study Circles & Coding Clubs:", "Student groups needing reliable scheduling, attendance accountability, and real-time pair-programming.")
    ]
    for u_t, u_d in u_points:
        p_t = tf_u.add_paragraph()
        p_t.space_before = Pt(12)
        r1 = p_t.add_run()
        r1.text = "• " + u_t + " "
        r1.font.bold = True
        r1.font.size = Pt(12.5)
        r1.font.color.rgb = ACCENT_AMBER
        r2 = p_t.add_run()
        r2.text = u_d
        r2.font.size = Pt(12)
        r2.font.color.rgb = TEXT_SECONDARY

    # Right: Research Methods
    add_card(slide3, Inches(6.8), Inches(1.5), Inches(5.733), Inches(5.3), bg=CARD_BG)
    r_box = slide3.shapes.add_textbox(Inches(7.0), Inches(1.75), Inches(5.333), Inches(4.8))
    tf_r = r_box.text_frame
    tf_r.word_wrap = True
    p = tf_r.paragraphs[0]
    p.text = "USER RESEARCH METHODS CONDUCTED"
    p.font.size = Pt(15)
    p.font.bold = True
    p.font.color.rgb = ACCENT_SAGE

    r_points = [
        ("Campus Student Surveys:", "Gathered direct student data across university departments on tutoring expenses, ghosting rates, and study habits."),
        ("1-on-1 In-Depth Interviews:", "Conducted interviews with engineering students and faculty mentors exploring peer dynamics and UPI payment acceptance."),
        ("Contextual Digital Shadowing:", "Observed live student study sessions on Discord/Meet to identify tool friction and screen-share latency."),
        ("Competitive Benchmarking:", "Analyzed Chegg, Wyzant, and Discord to isolate gaps in student pricing, live code runners, and token rewards.")
    ]
    for r_t, r_d in r_points:
        p_t = tf_r.add_paragraph()
        p_t.space_before = Pt(10)
        r1 = p_t.add_run()
        r1.text = "• " + r_t + " "
        r1.font.bold = True
        r1.font.size = Pt(12.5)
        r1.font.color.rgb = TEXT_PRIMARY
        r2 = p_t.add_run()
        r2.text = r_d
        r2.font.size = Pt(12)
        r2.font.color.rgb = TEXT_SECONDARY

    # =========================================================================
    # SLIDE 4: Research Findings & User Insights
    # =========================================================================
    slide4 = prs.slides.add_slide(blank_layout)
    add_header(slide4, 4, "Data & Key Discoveries", "Research Findings & Core User Insights")

    add_card(slide4, Inches(0.8), Inches(1.45), Inches(6.4), Inches(5.35), bg=CARD_BG)
    if os.path.exists("presentation_assets/research_charts.png"):
        slide4.shapes.add_picture("presentation_assets/research_charts.png", Inches(0.9), Inches(1.65), width=Inches(6.2))

    add_card(slide4, Inches(7.5), Inches(1.45), Inches(5.033), Inches(5.35), bg=CARD_BG)
    ins_box = slide4.shapes.add_textbox(Inches(7.7), Inches(1.7), Inches(4.6), Inches(4.9))
    tf_ins = ins_box.text_frame
    tf_ins.word_wrap = True
    p = tf_ins.paragraphs[0]
    p.text = "KEY ACTIONABLE INSIGHTS"
    p.font.size = Pt(15)
    p.font.bold = True
    p.font.color.rgb = ACCENT_TERRACOTTA

    ins_points = [
        ("Affordability Drives Participation:", "78% cannot afford ₹1,500/hr tutors. A transparent micro-rate of ₹150–₹300/session via UPI is highly welcomed by students."),
        ("Gamified Tokens Drive Consistency:", "Rewarding sessions with Mindroot Reward Tokens (Karma) creates sustained student motivation and unlocks top mentor badges."),
        ("Tool Fragmentation Kills Focus:", "Juggling Zoom, Google Docs, and VS Code breaks learning flow. An integrated browser classroom increases study efficiency by 35%."),
        ("Punctuality Needs Structure:", "Informal WhatsApp plans lead to ghosting; scheduled calendar invites and payment confirmation ensure >95% on-time attendance.")
    ]
    for i_t, i_d in ins_points:
        p_t = tf_ins.add_paragraph()
        p_t.space_before = Pt(10)
        r1 = p_t.add_run()
        r1.text = "• " + i_t + " "
        r1.font.bold = True
        r1.font.size = Pt(12.5)
        r1.font.color.rgb = ACCENT_AMBER
        r2 = p_t.add_run()
        r2.text = i_d
        r2.font.size = Pt(11.5)
        r2.font.color.rgb = TEXT_SECONDARY

    # =========================================================================
    # SLIDE 5: Empathy Map (PURE NATIVE SHAPES — NO OVERLAPPING TEXT)
    # =========================================================================
    slide5 = prs.slides.add_slide(blank_layout)
    add_header(slide5, 5, "Empathize With Students", "Empathy Map — Capturing Student Realities")

    card_w = Inches(5.7)
    card_h = Inches(2.55)
    col1_x = Inches(0.8)
    col2_x = Inches(6.833)
    row1_y = Inches(1.5)
    row2_y = Inches(4.25)

    empathy_quads = [
        # Top-Left: SAYS
        (col1_x, row1_y, "SAYS (Verbal Expressions)", [
            "“I wish a senior could explain Binary Trees and Recursion simply without jargon.”",
            "“Commercial coaching centers charge ₹1,500/hr — that's half my monthly pocket money!”",
            "“I enjoy building React web apps and would love to help juniors learn it.”",
            "“WhatsApp study groups get cluttered with spam and memes within two days.”"
        ], ACCENT_TERRACOTTA, CARD_ACCENT_BG, ACCENT_TERRACOTTA),

        # Top-Right: THINKS
        (col2_x, row1_y, "THINKS (Beliefs & Doubts)", [
            "“Am I qualified enough to teach someone else, or will they judge my mistakes?”",
            "“Will my study buddy actually show up on time, or will they cancel last minute?”",
            "“It feels awkward asking for money directly from college friends.”",
            "“If I teach someone today, will I gain recognition or credit for my efforts?”"
        ], ACCENT_AMBER, CARD_HONEY_BG, ACCENT_AMBER),

        # Bottom-Left: DOES
        (col1_x, row2_y, "DOES (Observable Actions)", [
            "Searches college noticeboards, Discord channels, and Telegram for study buddies.",
            "Watches fragmented 2-hour YouTube playlists at 1.5x speed the night before exams.",
            "Juggles Google Meet, Google Docs, and VS Code simultaneously during study calls.",
            "Postpones peer study dates when university assignment deadlines pile up."
        ], ACCENT_SAGE, CARD_GREEN_BG, ACCENT_SAGE),

        # Bottom-Right: FEELS
        (col2_x, row2_y, "FEELS (Emotional States)", [
            "Anxious & overwhelmed when university examination dates approach rapidly.",
            "Frustrated by unreliable peers who ghost scheduled study sessions with zero notice.",
            "Proud and motivated when a junior successfully understands a tricky algorithm.",
            "Eager to earn pocket money (₹200/session) and gain practical leadership credentials."
        ], ACCENT_ROSE, CARD_ROSE_BG, ACCENT_ROSE)
    ]

    for q_x, q_y, q_title, q_bullets, q_title_color, q_bg_color, q_border_color in empathy_quads:
        c_shape = slide5.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, q_x, q_y, card_w, card_h)
        c_shape.fill.solid()
        c_shape.fill.fore_color.rgb = q_bg_color
        c_shape.line.color.rgb = q_border_color
        c_shape.line.width = Pt(1.5)

        tb = slide5.shapes.add_textbox(q_x + Inches(0.2), q_y + Inches(0.12), card_w - Inches(0.4), card_h - Inches(0.25))
        tf = tb.text_frame
        tf.word_wrap = True
        p_hd = tf.paragraphs[0]
        p_hd.text = q_title
        p_hd.font.name = FONT_HEADING
        p_hd.font.size = Pt(13)
        p_hd.font.bold = True
        p_hd.font.color.rgb = q_title_color

        for bullet in q_bullets:
            p_bl = tf.add_paragraph()
            p_bl.space_before = Pt(3)
            p_bl.text = "• " + bullet
            p_bl.font.name = FONT_BODY
            p_bl.font.size = Pt(10.8)
            p_bl.font.color.rgb = TEXT_SECONDARY

    # Center Pill Badge
    center_pill = slide5.shapes.add_shape(MSO_SHAPE.OVAL, Inches(5.8), Inches(3.6), Inches(1.733), Inches(1.1))
    center_pill.fill.solid()
    center_pill.fill.fore_color.rgb = RGBColor(0xFD, 0xE6, 0x8A) # Warm butter amber
    center_pill.line.color.rgb = ACCENT_TERRACOTTA
    center_pill.line.width = Pt(2.5)
    tf_cp = center_pill.text_frame
    tf_cp.vertical_anchor = MSO_ANCHOR.MIDDLE
    p_cp1 = tf_cp.paragraphs[0]
    p_cp1.text = "B.TECH"
    p_cp1.font.name = FONT_HEADING
    p_cp1.font.size = Pt(12)
    p_cp1.font.bold = True
    p_cp1.font.color.rgb = ACCENT_TERRACOTTA
    p_cp1.alignment = PP_ALIGN.CENTER
    p_cp2 = tf_cp.add_paragraph()
    p_cp2.text = "STUDENT"
    p_cp2.font.name = FONT_HEADING
    p_cp2.font.size = Pt(11)
    p_cp2.font.bold = True
    p_cp2.font.color.rgb = TEXT_PRIMARY
    p_cp2.alignment = PP_ALIGN.CENTER

    # =========================================================================
    # SLIDE 6: User Persona (Aarav Patel - 3rd Year BTech)
    # =========================================================================
    slide6 = prs.slides.add_slide(blank_layout)
    add_header(slide6, 6, "Human-Centered Profile", "User Persona — Aarav Patel (3rd Year BTech)")

    # Left: Profile
    add_card(slide6, Inches(0.8), Inches(1.5), Inches(4.3), Inches(5.3), bg=CARD_BG)
    p_box = slide6.shapes.add_textbox(Inches(1.0), Inches(1.7), Inches(3.9), Inches(4.9))
    tf_p = p_box.text_frame
    tf_p.word_wrap = True
    p = tf_p.paragraphs[0]
    p.text = "AARAV PATEL, 20"
    p.font.size = Pt(18)
    p.font.bold = True
    p.font.color.rgb = ACCENT_TERRACOTTA

    p_sub = tf_p.add_paragraph()
    p_sub.text = "3rd Year B.Tech (CSE) • JG University"
    p_sub.font.size = Pt(12)
    p_sub.font.bold = True
    p_sub.font.color.rgb = TEXT_SECONDARY

    q_p = tf_p.add_paragraph()
    q_p.space_before = Pt(8)
    q_p.text = "“I can build a complete React web app in a weekend, but Algorithms in exams terrify me. I just need a peer who explains it simply without charging ₹1,500/hr.”"
    q_p.font.size = Pt(12)
    q_p.font.italic = True
    q_p.font.color.rgb = ACCENT_CORAL

    d_p = tf_p.add_paragraph()
    d_p.space_before = Pt(10)
    d_p.text = "KEY ATTRIBUTES:"
    d_p.font.bold = True
    d_p.font.size = Pt(12.5)
    d_p.font.color.rgb = TEXT_PRIMARY

    for d in [
        "Major: B.Tech Computer Science & Engineering",
        "Tech Strengths: React, Tailwind, Git, Node.js",
        "Academic Weakness: Data Structures & Algorithms",
        "Budget: Modest student pocket money (₹150–₹300)",
        "Preferred Style: 1-on-1 Interactive Problem Solving"
    ]:
        p_d = tf_p.add_paragraph()
        p_d.space_before = Pt(3)
        p_d.text = "• " + d
        p_d.font.size = Pt(11.5)
        p_d.font.color.rgb = TEXT_SECONDARY

    # Right: Goals, Frustrations, Ideal Solution
    p_cards = [
        ("GOALS & MOTIVATIONS", [
            "Clear Semester-6 Data Structures & Algorithms exam with an 'A' grade.",
            "Earn pocket money (₹200/session) teaching juniors React & Frontend skills via direct UPI.",
            "Accumulate Mindroot Reward Tokens to unlock verified mentor badges on his resume."
        ], ACCENT_SAGE, CARD_GREEN_BG, Inches(1.5), Inches(1.6)),

        ("CURRENT FRUSTRATIONS", [
            "Private coaching centers charge ₹1,500–₹5,000/hr, which is completely unaffordable.",
            "WhatsApp study partners cancel 10 minutes prior with zero accountability.",
            "Screen-sharing on Google Meet is laggy, non-interactive, and lacks a live code compiler."
        ], ACCENT_TERRACOTTA, CARD_ACCENT_BG, Inches(3.25), Inches(1.6)),

        ("IDEAL SOLUTION REQUIREMENTS", [
            "Direct UPI payments (₹150–₹300/session) transparently sent to student tutors.",
            "All-in-one browser room: WebRTC video, shared vector whiteboard, and live code compiler.",
            "Gamified token reward system that recognizes consistent study habits and top ratings."
        ], ACCENT_AMBER, CARD_HONEY_BG, Inches(5.0), Inches(1.8))
    ]
    for title, bullets, col, bg_col, y_pos, height in p_cards:
        add_card(slide6, Inches(5.3), y_pos, Inches(7.233), height, bg=bg_col)
        tb_c = slide6.shapes.add_textbox(Inches(5.5), y_pos + Inches(0.12), Inches(6.8), height - Inches(0.2))
        tf_c = tb_c.text_frame
        tf_c.word_wrap = True
        p_c = tf_c.paragraphs[0]
        p_c.text = title
        p_c.font.size = Pt(13)
        p_c.font.bold = True
        p_c.font.color.rgb = col

        for bullet in bullets:
            p_b = tf_c.add_paragraph()
            p_b.space_before = Pt(3)
            p_b.text = "• " + bullet
            p_b.font.size = Pt(11.5)
            p_b.font.color.rgb = TEXT_SECONDARY

    # =========================================================================
    # SLIDE 7: User Journey Map
    # =========================================================================
    slide7 = prs.slides.add_slide(blank_layout)
    add_header(slide7, 7, "User Experience Flow", "User Journey Map — Aarav's Path to Exam Success")

    add_card(slide7, Inches(0.8), Inches(1.4), Inches(11.733), Inches(5.5), bg=CARD_BG)
    if os.path.exists("presentation_assets/user_journey_chart.png"):
        slide7.shapes.add_picture("presentation_assets/user_journey_chart.png", Inches(1.0), Inches(1.5), width=Inches(11.333))

    # =========================================================================
    # SLIDE 8: Problem Definition & Problem Statement
    # =========================================================================
    slide8 = prs.slides.add_slide(blank_layout)
    add_header(slide8, 8, "Define Problem Space", "Problem Definition & Core Problem Statement")

    pillars = [
        ("FINANCIAL & SOCIAL BARRIERS", [
            ("Commercial Exorbitance:", "Private tutoring at ₹1,500/hr excludes ordinary college students."),
            ("Social Stigma:", "Fear of asking basic doubts to professors in crowded campus lecture halls."),
            ("Monetary Awkwardness:", "Students feel uncomfortable asking for money informally from batchmates.")
        ], ACCENT_TERRACOTTA, Inches(0.8)),

        ("ACCOUNTABILITY COLLAPSE", [
            ("Ghosting Epidemic:", "Informal WhatsApp study plans suffer a 67% last-minute cancellation rate."),
            ("One-Way Burden:", "High-performing students get overwhelmed by constant free doubt requests."),
            ("Lack of Reciprocity:", "No institutional system to recognize, track, or reward student mentorship.")
        ], ACCENT_AMBER, Inches(4.78)),

        ("TOOL FRAGMENTATION", [
            ("Context Switching:", "Juggling Zoom for video, Excalidraw for whiteboards, and Replit for code."),
            ("Screen-Sharing Latency:", "Non-interactive screen-sharing creates passive, ineffective tutoring."),
            ("Lost Learning History:", "No persistent whiteboard notes or code snapshots saved after calls.")
        ], ACCENT_SAGE, Inches(8.76))
    ]

    for title, points, color, x_pos in pillars:
        add_card(slide8, x_pos, Inches(1.45), Inches(3.77), Inches(3.45), bg=CARD_BG)
        tb = slide8.shapes.add_textbox(x_pos + Inches(0.18), Inches(1.6), Inches(3.4), Inches(3.1))
        tf = tb.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = title
        p.font.size = Pt(13)
        p.font.bold = True
        p.font.color.rgb = color

        for h, b in points:
            p_pt = tf.add_paragraph()
            p_pt.space_before = Pt(6)
            r1 = p_pt.add_run()
            r1.text = "• " + h + " "
            r1.font.bold = True
            r1.font.size = Pt(11.5)
            r1.font.color.rgb = TEXT_PRIMARY
            r2 = p_pt.add_run()
            r2.text = b
            r2.font.size = Pt(11)
            r2.font.color.rgb = TEXT_SECONDARY

    # Formal POV Box
    add_card(slide8, Inches(0.8), Inches(5.05), Inches(11.733), Inches(1.9), bg=CARD_ACCENT_BG)
    pov_box = slide8.shapes.add_textbox(Inches(1.1), Inches(5.2), Inches(11.1), Inches(1.6))
    tf_pov = pov_box.text_frame
    tf_pov.word_wrap = True
    p = tf_pov.paragraphs[0]
    p.text = "FORMAL POINT-OF-VIEW (POV) PROBLEM STATEMENT"
    p.font.size = Pt(13.5)
    p.font.bold = True
    p.font.color.rgb = ACCENT_TERRACOTTA

    p_body = tf_pov.add_paragraph()
    p_body.space_before = Pt(4)
    p_body.text = "“Undergraduate engineering students at JG University need an affordable, structured, and accountable way to exchange technical skills 1-on-1 with campus peers, because private commercial tutoring is unaffordable (₹1,500/hr), informal study plans suffer chronic ghosting, and existing video platforms lack integrated live coding and collaborative whiteboards.”"
    p_body.font.size = Pt(12)
    p_body.font.italic = True
    p_body.font.color.rgb = TEXT_PRIMARY

    # =========================================================================
    # SLIDE 9: How Might We (HMW) Questions
    # =========================================================================
    slide9 = prs.slides.add_slide(blank_layout)
    add_header(slide9, 9, "Ideate & Frame", "How Might We (HMW) Innovation Questions")

    hmw_data = [
        ("HMW 1: AFFORDABLE CAMPUS ACCESS", [
            ("Core Challenge:", "How might we enable any student to access high-quality 1-on-1 tutoring without paying exorbitant commercial fees?"),
            ("Design Opportunity:", "Introduce direct UPI peer-to-peer micro-rates (₹150–₹300/session) that are transparent, affordable, and free of middleman commissions."),
            ("Target Impact:", "Democratize academic support so every student can get expert exam prep within their modest pocket money.")
        ], ACCENT_TERRACOTTA, Inches(1.5)),

        ("HMW 2: STUDY ACCOUNTABILITY & REPUTATION", [
            ("Core Challenge:", "How might we eradicate study partner ghosting and incentivize seniors to genuinely help juniors?"),
            ("Design Opportunity:", "Gamify student participation through Mindroot Reward Tokens (Karma credits) earned for sessions, streaks, and verified ratings."),
            ("Target Impact:", "Achieve >95% punctuality while providing mentors with verified leadership credentials on their university resume.")
        ], ACCENT_AMBER, Inches(3.3)),

        ("HMW 3: SEAMLESS TECHNICAL COLLABORATION", [
            ("Core Challenge:", "How might we create an interactive remote learning experience tailored specifically for engineering coursework?"),
            ("Design Opportunity:", "Engineer an integrated browser room uniting WebRTC audio/video, synchronized vector whiteboards, and real-time code runners."),
            ("Target Impact:", "Eliminate friction and context switching, accelerating code comprehension by 35% during 1-on-1 sessions.")
        ], ACCENT_SAGE, Inches(5.1))
    ]

    for title, details, color, y_pos in hmw_data:
        add_card(slide9, Inches(0.8), y_pos, Inches(11.733), Inches(1.65), bg=CARD_BG)
        tb = slide9.shapes.add_textbox(Inches(1.1), y_pos + Inches(0.12), Inches(11.1), Inches(1.4))
        tf = tb.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = title
        p.font.size = Pt(13)
        p.font.bold = True
        p.font.color.rgb = color

        for h, b in details:
            p_pt = tf.add_paragraph()
            p_pt.space_before = Pt(3)
            r1 = p_pt.add_run()
            r1.text = "• " + h + " "
            r1.font.bold = True
            r1.font.size = Pt(11.5)
            r1.font.color.rgb = TEXT_PRIMARY
            r2 = p_pt.add_run()
            r2.text = b
            r2.font.bold = False
            r2.font.size = Pt(11)
            r2.font.color.rgb = TEXT_SECONDARY

    # =========================================================================
    # SLIDE 10: 10 Ideation Methods & Ideas Generated (BIG VISIBLE FONT — CLEAN FIT)
    # =========================================================================
    slide10 = prs.slides.add_slide(blank_layout)
    add_header(slide10, 10, "Brainstorm & Ideate", "Ideation Methods & Generated Solution Concepts")

    # Left: Ideation Techniques (Mind Mapping featured prominently)
    add_card(slide10, Inches(0.8), Inches(1.5), Inches(5.733), Inches(5.3), bg=CARD_BG)
    m_box = slide10.shapes.add_textbox(Inches(1.0), Inches(1.68), Inches(5.333), Inches(4.9))
    tf_m = m_box.text_frame
    tf_m.word_wrap = True
    p = tf_m.paragraphs[0]
    p.text = "IDEATION TECHNIQUES APPLIED"
    p.font.size = Pt(14.5)
    p.font.bold = True
    p.font.color.rgb = ACCENT_TERRACOTTA

    methods = [
        ("1. Mind Mapping (Core Technique):", "Visualized 'Campus Academic Isolation' into distinct nodes: Direct UPI Payments, Reputation Tokens, In-Browser WebRTC Classrooms & Vector Whiteboards."),
        ("2. SCAMPER Framework:", "Substituted commercial coaching fees with direct peer UPI; Combined video & code editor; Eliminated middleman platform cuts."),
        ("3. Worst Possible Idea:", "Inverted a chaotic 'student bidding war' concept into an equalized, transparent peer micro-rate (₹150–₹300/session)."),
        ("4. Crazy Eights (Rapid Sketching):", "Generated 8 interface layouts in 8 minutes for fast bilateral mentor discovery and 1-click whiteboard switching."),
        ("5. Analogous Storming:", "Adapted ride-hailing bilateral pairing and developer pair-programming models directly for campus peer education.")
    ]
    for m_t, m_d in methods:
        p_item = tf_m.add_paragraph()
        p_item.space_before = Pt(7)
        r1 = p_item.add_run()
        r1.text = "• " + m_t + " "
        r1.font.bold = True
        r1.font.size = Pt(11.5)
        r1.font.color.rgb = ACCENT_AMBER
        r2 = p_item.add_run()
        r2.text = m_d
        r2.font.size = Pt(11)
        r2.font.color.rgb = TEXT_SECONDARY

    # Right: Top Ideas Generated
    add_card(slide10, Inches(6.8), Inches(1.5), Inches(5.733), Inches(5.3), bg=CARD_BG)
    i_box = slide10.shapes.add_textbox(Inches(7.0), Inches(1.68), Inches(5.333), Inches(4.9))
    tf_i = i_box.text_frame
    tf_i.word_wrap = True
    p = tf_i.paragraphs[0]
    p.text = "TOP IDEAS GENERATED & FILTERED"
    p.font.size = Pt(14.5)
    p.font.bold = True
    p.font.color.rgb = ACCENT_SAGE

    ideas = [
        ("Direct UPI Micro-Payments:", "Students pay peer tutors transparently (₹150–₹300/session) via UPI with zero platform deduction."),
        ("Mindroot Gamified Reward Tokens:", "Platform tokens rewarded for completed sessions, maintaining study streaks, and earning 5-star ratings."),
        ("In-Browser WebRTC Classroom:", "Zero-install classroom uniting peer audio/video, collaborative vector whiteboard, and multi-language code runner."),
        ("Bilateral Skill Matchmaker:", "Intelligent algorithm matching students who know Subject A and need Subject B with reciprocal peers."),
        ("RFC-5545 Calendar Integration:", "1-click Google Calendar / Outlook export preventing missed sessions and ensuring >95% punctuality.")
    ]
    for i_t, i_d in ideas:
        p_item = tf_i.add_paragraph()
        p_item.space_before = Pt(7)
        r1 = p_item.add_run()
        r1.text = "• " + i_t + " "
        r1.font.bold = True
        r1.font.size = Pt(11.5)
        r1.font.color.rgb = TEXT_PRIMARY
        r2 = p_item.add_run()
        r2.text = i_d
        r2.font.size = Pt(11)
        r2.font.color.rgb = TEXT_SECONDARY

    # =========================================================================
    # SLIDE 11: Idea Prioritisation (PURE NATIVE 2x2 MATRIX & MoSCoW)
    # =========================================================================
    slide11 = prs.slides.add_slide(blank_layout)
    add_header(slide11, 11, "Prioritize & Scope", "Idea Prioritisation — MoSCoW & Impact-Effort Matrix")

    m_left = Inches(0.8)
    sub_w = Inches(3.05)
    sub_h = Inches(2.45)
    gap_m = Inches(0.2)
    top_y = Inches(1.5)
    bot_y = Inches(4.15)

    matrix_quads = [
        (m_left, top_y, "QUICK WINS\n(High Impact, Low Effort)", [
            "Bilateral Matchmaker Engine",
            "Direct UPI Payment Integration",
            "RFC-5545 .ics Calendar Export",
            "Google OAuth 2.0 Sign-In"
        ], ACCENT_SAGE, CARD_GREEN_BG, ACCENT_SAGE),

        (m_left + sub_w + gap_m, top_y, "MAJOR PROJECTS\n(High Impact, High Effort)", [
            "WebRTC Peer Video & Audio",
            "Collaborative Vector Whiteboard",
            "Synchronized Code Runner",
            "Mindroot Reward Token Ledger"
        ], ACCENT_AMBER, CARD_HONEY_BG, ACCENT_AMBER),

        (m_left, bot_y, "FILL-INS\n(Low Impact, Low Effort)", [
            "Daily Learning Streak Badges",
            "Dark/Light Theme Toggle",
            "User Avatar Selection",
            "Session Review & Rating Stars"
        ], RGBColor(0x02, 0x84, 0xC7), CARD_BLUE_BG, RGBColor(0x02, 0x84, 0xC7)),

        (m_left + sub_w + gap_m, bot_y, "THANKLESS TASKS\n(Low Impact, High Effort — Avoid)", [
            "Heavy LMS Grading Modules",
            "Centralized Video Cloud Storage",
            "Native Desktop Electron Builds",
            "Complex Subscription Plans"
        ], ACCENT_ROSE, CARD_ROSE_BG, ACCENT_ROSE)
    ]

    for mx, my, mtitle, mbullets, mtcol, mbgcol, mbordcol in matrix_quads:
        c_m = slide11.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, mx, my, sub_w, sub_h)
        c_m.fill.solid()
        c_m.fill.fore_color.rgb = mbgcol
        c_m.line.color.rgb = mbordcol
        c_m.line.width = Pt(1.5)

        tb = slide11.shapes.add_textbox(mx + Inches(0.15), my + Inches(0.12), sub_w - Inches(0.3), sub_h - Inches(0.25))
        tf = tb.text_frame
        tf.word_wrap = True
        p_m = tf.paragraphs[0]
        p_m.text = mtitle
        p_m.font.name = FONT_HEADING
        p_m.font.size = Pt(11)
        p_m.font.bold = True
        p_m.font.color.rgb = mtcol

        for b in mbullets:
            p_b = tf.add_paragraph()
            p_b.space_before = Pt(2)
            p_b.text = "• " + b
            p_b.font.name = FONT_BODY
            p_b.font.size = Pt(10.5)
            p_b.font.color.rgb = TEXT_SECONDARY

    # Right: MoSCoW Framework Card
    add_card(slide11, Inches(7.4), Inches(1.5), Inches(5.133), Inches(5.1), bg=CARD_BG)
    mos_box = slide11.shapes.add_textbox(Inches(7.6), Inches(1.7), Inches(4.7), Inches(4.7))
    tf_mos = mos_box.text_frame
    tf_mos.word_wrap = True
    p = tf_mos.paragraphs[0]
    p.text = "MoSCoW SCOPE CLASSIFICATION"
    p.font.size = Pt(14.5)
    p.font.bold = True
    p.font.color.rgb = ACCENT_TERRACOTTA

    mos_data = [
        ("MUST HAVE (MVP Core):", "Direct UPI Payment link + WebRTC Video/Audio + In-Browser Code Runner + Collaborative Whiteboard."),
        ("SHOULD HAVE (High Value):", "Mindroot Reward Tokens (Karma) + 1-Click .ics Calendar Export + Bilateral Peer Discovery."),
        ("COULD HAVE (Delighters):", "Daily Streak Habit Gamification + Top Mentor Badges + Dark/Light Theme Switching."),
        ("WON'T HAVE (Out of Scope):", "Centralized server video recording storage, native desktop Electron wrappers, or complex LMS gradebooks.")
    ]
    for m_h, m_b in mos_data:
        p_h = tf_mos.add_paragraph()
        p_h.space_before = Pt(10)
        r1 = p_h.add_run()
        r1.text = "• " + m_h + " "
        r1.font.bold = True
        r1.font.size = Pt(12)
        r1.font.color.rgb = ACCENT_AMBER
        r2 = p_h.add_run()
        r2.text = m_b
        r2.font.size = Pt(11.5)
        r2.font.color.rgb = TEXT_SECONDARY

    # =========================================================================
    # SLIDE 12: Final Selected Solution & Justification
    # =========================================================================
    slide12 = prs.slides.add_slide(blank_layout)
    add_header(slide12, 12, "Selection & Strategy", "Final Selected Solution & Architecture Justification")

    # Left: Solution Overview
    add_card(slide12, Inches(0.8), Inches(1.5), Inches(5.733), Inches(5.3), bg=CARD_BG)
    sol_box = slide12.shapes.add_textbox(Inches(1.0), Inches(1.75), Inches(5.333), Inches(4.8))
    tf_sol = sol_box.text_frame
    tf_sol.word_wrap = True
    p = tf_sol.paragraphs[0]
    p.text = "THE MINDROOT PLATFORM MODEL"
    p.font.size = Pt(14.5)
    p.font.bold = True
    p.font.color.rgb = ACCENT_TERRACOTTA

    p_lead = tf_sol.add_paragraph()
    p_lead.space_before = Pt(6)
    p_lead.text = "An all-in-one browser platform integrating Direct UPI Peer Micro-Payments, Mindroot Gamified Reward Tokens, and an In-Browser Collaborative Classroom tailored for engineering students."
    p_lead.font.size = Pt(12)
    p_lead.font.bold = True
    p_lead.font.color.rgb = TEXT_PRIMARY

    sol_points = [
        ("Direct UPI Peer Payments:", "Transparent, affordable peer pricing (₹150–₹300/session) paid directly to student mentors with zero platform cuts."),
        ("Mindroot Reward Tokens (Karma):", "Reputation credits awarded for teaching, consistency, and top ratings, unlocking verified badges and campus perks."),
        ("Zero-Install WebRTC Room:", "Runs natively in Chrome/Firefox with integrated video, vector whiteboard, and multi-language code runner.")
    ]
    for s_t, s_d in sol_points:
        p_t = tf_sol.add_paragraph()
        p_t.space_before = Pt(10)
        r1 = p_t.add_run()
        r1.text = "• " + s_t + " "
        r1.font.bold = True
        r1.font.size = Pt(12)
        r1.font.color.rgb = ACCENT_AMBER
        r2 = p_t.add_run()
        r2.text = s_d
        r2.font.size = Pt(11.5)
        r2.font.color.rgb = TEXT_SECONDARY

    # Right: Justification Criteria
    add_card(slide12, Inches(6.8), Inches(1.5), Inches(5.733), Inches(5.3), bg=CARD_BG)
    jus_box = slide12.shapes.add_textbox(Inches(7.0), Inches(1.75), Inches(5.333), Inches(4.8))
    tf_jus = jus_box.text_frame
    tf_jus.word_wrap = True
    p = tf_jus.paragraphs[0]
    p.text = "WHY THIS ARCHITECTURE WINS"
    p.font.size = Pt(14.5)
    p.font.bold = True
    p.font.color.rgb = ACCENT_SAGE

    reasons = [
        ("Democratizes Tutoring Access:", "Replaces predatory ₹1,500/hr private coaching with affordable ₹150–₹300/session direct peer micro-rates."),
        ("High Campus Viability:", "Every student has UPI on their smartphone (Google Pay, PhonePe, Paytm), making transactions instant and frictionless."),
        ("Sustainable Mentor Motivation:", "Senior students earn fair direct compensation plus official Mindroot Reward Tokens to bolster their resumes."),
        ("Zero Context Switching:", "Consolidating video, whiteboard, and code execution into one tab prevents distraction and technical lag.")
    ]
    for r_t, r_d in reasons:
        p_t = tf_jus.add_paragraph()
        p_t.space_before = Pt(10)
        r1 = p_t.add_run()
        r1.text = "• " + r_t + " "
        r1.font.bold = True
        r1.font.size = Pt(12)
        r1.font.color.rgb = TEXT_PRIMARY
        r2 = p_t.add_run()
        r2.text = r_d
        r2.font.size = Pt(11.5)
        r2.font.color.rgb = TEXT_SECONDARY

    # =========================================================================
    # SLIDE 13: Prototype – Design, Features & Functionality
    # =========================================================================
    slide13 = prs.slides.add_slide(blank_layout)
    add_header(slide13, 13, "Prototype Architecture", "Prototype — System Topology & Core Functionality")

    proto_cards = [
        ("FRONTEND & CLIENT APP", "React + TypeScript + Tailwind", [
            ("Responsive Single Page App:", "Lightning-fast client interface built with Vite, React 18, and Tailwind CSS."),
            ("State & Signaling:", "Zustand global stores for session state, peer connection metadata, and real-time canvas updates."),
            ("Monaco Code Editor:", "VS Code-powered in-browser code editor with syntax highlighting for C++, Java, Python, and JS.")
        ], ACCENT_TERRACOTTA, Inches(0.8)),

        ("REAL-TIME COMMUNICATIONS", "WebRTC Mesh + Socket.io", [
            ("P2P Audio & Video:", "Sub-200ms latency peer video/audio streams via STUN/TURN ICE negotiation."),
            ("Synchronized Canvas:", "WebSocket vector coordinate broadcast for real-time collaborative whiteboarding."),
            ("Live Chat & Signaling:", "Socket.io channels handling room creation, peer discovery, and instant chat.")
        ], ACCENT_AMBER, Inches(4.78)),

        ("BACKEND & DATABASE", "Node.js Express + Prisma ORM", [
            ("RESTful API Engine:", "Secure Express routes for authentication, user profiles, mentor discovery, and ratings."),
            ("PostgreSQL Database:", "Type-safe relational schema managed via Prisma ORM for users, sessions, and token ledgers."),
            ("Direct UPI & Calendar:", "Instant UPI payment deep-linking and RFC-5545 .ics calendar generation for Google Calendar.")
        ], ACCENT_SAGE, Inches(8.76))
    ]

    for title, subtitle, bullets, col, x_pos in proto_cards:
        add_card(slide13, x_pos, Inches(1.5), Inches(3.77), Inches(5.3), bg=CARD_BG)
        tb = slide13.shapes.add_textbox(x_pos + Inches(0.2), Inches(1.75), Inches(3.37), Inches(4.8))
        tf = tb.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = title
        p.font.size = Pt(13.5)
        p.font.bold = True
        p.font.color.rgb = col

        p_sub = tf.add_paragraph()
        p_sub.text = subtitle
        p_sub.font.size = Pt(11)
        p_sub.font.bold = True
        p_sub.font.color.rgb = TEXT_LIGHT

        for h, b in bullets:
            p_pt = tf.add_paragraph()
            p_pt.space_before = Pt(8)
            r1 = p_pt.add_run()
            r1.text = "• " + h + " "
            r1.font.bold = True
            r1.font.size = Pt(11.5)
            r1.font.color.rgb = TEXT_PRIMARY
            r2 = p_pt.add_run()
            r2.text = b
            r2.font.size = Pt(11)
            r2.font.color.rgb = TEXT_SECONDARY

    # =========================================================================
    # SLIDE 14: Working Prototype Demonstration (Real Screenshots)
    # =========================================================================
    slide14 = prs.slides.add_slide(blank_layout)
    add_header(slide14, 14, "Live Prototype Walkthrough", "Working Prototype Demonstration — Real Website Interfaces")

    shots = [
        ("1. Explore Mentors & Bilateral Matching", "screenshots/03_matchmaker.png", Inches(0.8), Inches(1.48)),
        ("2. Interactive Study Room & Code Editor", "screenshots/05_classroom.png", Inches(6.8), Inches(1.48)),
        ("3. Direct UPI & Booking Modal", "screenshots/04_booking.png", Inches(0.8), Inches(4.25)),
        ("4. Collaborative Live Whiteboard", "screenshots/06_whiteboard_code.png", Inches(6.8), Inches(4.25))
    ]

    card_w = Inches(5.733)
    card_h = Inches(2.68)
    img_w = Inches(5.333)
    img_h = Inches(2.15)

    for title, img_path, x_pos, y_pos in shots:
        add_card(slide14, x_pos, y_pos, card_w, card_h, bg=CARD_BG)
        tb = slide14.shapes.add_textbox(x_pos + Inches(0.2), y_pos + Inches(0.06), card_w - Inches(0.4), Inches(0.35))
        tf = tb.text_frame
        p = tf.paragraphs[0]
        p.text = title
        p.font.name = FONT_HEADING
        p.font.size = Pt(11.5)
        p.font.bold = True
        p.font.color.rgb = ACCENT_TERRACOTTA

        if os.path.exists(img_path):
            slide14.shapes.add_picture(img_path, x_pos + Inches(0.2), y_pos + Inches(0.42), width=img_w, height=img_h)
        else:
            print(f"Warning: Image {img_path} not found!")

    # =========================================================================
    # SLIDE 15: User Testing, Feedback & Usability Observations (CLEAN FIT)
    # =========================================================================
    slide15 = prs.slides.add_slide(blank_layout)
    add_header(slide15, 15, "Evaluation & Validation", "User Testing, Feedback & Usability Observations")

    add_card(slide15, Inches(0.8), Inches(1.45), Inches(6.4), Inches(5.35), bg=CARD_BG)
    if os.path.exists("presentation_assets/testing_metrics.png"):
        slide15.shapes.add_picture("presentation_assets/testing_metrics.png", Inches(0.9), Inches(1.65), width=Inches(6.2))

    add_card(slide15, Inches(7.5), Inches(1.45), Inches(5.033), Inches(5.35), bg=CARD_BG)
    t_box = slide15.shapes.add_textbox(Inches(7.7), Inches(1.68), Inches(4.6), Inches(4.9))
    tf_t = t_box.text_frame
    tf_t.word_wrap = True
    p = tf_t.paragraphs[0]
    p.text = "TESTING SETUP & KEY FINDINGS"
    p.font.size = Pt(14.5)
    p.font.bold = True
    p.font.color.rgb = ACCENT_TERRACOTTA

    findings = [
        ("Testing Cohort:", "Conducted live peer-tutoring sessions across B.Tech students testing registration, direct UPI booking, whiteboard sync, and code execution."),
        ("High Task Completion Rate (93.8%):", "Students successfully navigated mentor discovery, booked sessions, and entered live classrooms with near-zero assistance."),
        ("Direct UPI Acceptance:", "Testers praised the ₹150–₹300/session direct UPI rate: “It's cheaper than pizza and goes directly to my classmate!”"),
        ("Token Motivation Factor:", "Students loved receiving Mindroot Reward Tokens: “Earning tokens gives me bragging rights and helps me stand out as a verified mentor.”"),
        ("Outstanding Usability Score:", "Achieved an exceptional 92.4 / 100 System Usability Score (SUS), far exceeding the 68.0 industry benchmark.")
    ]
    for f_h, f_b in findings:
        p_item = tf_t.add_paragraph()
        p_item.space_before = Pt(8)
        r1 = p_item.add_run()
        r1.text = "• " + f_h + " "
        r1.font.bold = True
        r1.font.size = Pt(11.5)
        r1.font.color.rgb = ACCENT_AMBER
        r2 = p_item.add_run()
        r2.text = f_b
        r2.font.size = Pt(11)
        r2.font.color.rgb = TEXT_SECONDARY

    # =========================================================================
    # SLIDE 16: Improvements Made After Testing (CLEAN FIT)
    # =========================================================================
    slide16 = prs.slides.add_slide(blank_layout)
    add_header(slide16, 16, "Iterative Refinements", "Improvements Made After Testing — Before vs After")

    improvements = [
        ("1. Instant .ics Calendar Sync",
         "BEFORE: Students manually copied session links and risked missing scheduled meetings.",
         "AFTER: Built 1-click .ics Google Calendar export inside booking modal for automated calendar reminders."),

        ("2. Direct UPI QR & Payment Transparency",
         "BEFORE: Payment mechanism was ambiguous between tokens and cash.",
         "AFTER: Clearly separated Direct UPI peer transfers (₹150–₹300) from gamified Mindroot Reward Tokens."),

        ("3. Classroom Viewport Flexibility",
         "BEFORE: Whiteboard and code editor were rigidly stacked in a single vertical column.",
         "AFTER: Implemented dynamic side-by-side split screen and 1-click fullscreen whiteboard mode."),

        ("4. Daily Streak & Token Reward Badges",
         "BEFORE: Platform usage was clustered only during peak midterm examination weeks.",
         "AFTER: Integrated daily study streaks and verified mentor badges to incentivize ongoing peer collaboration."),

        ("5. WebRTC Reconnection Resilience",
         "BEFORE: Minor campus Wi-Fi drops permanently terminated live video calls.",
         "AFTER: Added automated ICE restart and Socket.io reconnection retry loop with graceful recovery.")
    ]

    y_start = Inches(1.45)
    card_h = Inches(0.98)
    gap_y = Inches(0.12)

    for idx, (title, before_txt, after_txt) in enumerate(improvements):
        cur_y = y_start + (card_h + gap_y) * idx
        add_card(slide16, Inches(0.8), cur_y, Inches(11.733), card_h, bg=CARD_BG)

        tb = slide16.shapes.add_textbox(Inches(1.0), cur_y + Inches(0.06), Inches(11.3), card_h - Inches(0.12))
        tf = tb.text_frame
        tf.word_wrap = True

        p_t = tf.paragraphs[0]
        p_t.text = title
        p_t.font.size = Pt(12)
        p_t.font.bold = True
        p_t.font.color.rgb = ACCENT_TERRACOTTA

        p_desc = tf.add_paragraph()
        p_desc.space_before = Pt(2)
        r1 = p_desc.add_run()
        r1.text = before_txt + "   ➔   "
        r1.font.size = Pt(11)
        r1.font.bold = False
        r1.font.color.rgb = TEXT_LIGHT

        r2 = p_desc.add_run()
        r2.text = after_txt
        r2.font.size = Pt(11)
        r2.font.bold = True
        r2.font.color.rgb = ACCENT_SAGE

    # =========================================================================
    # SLIDE 17: Final Solution, Conclusion & Future Scope (CLEAN FIT)
    # =========================================================================
    slide17 = prs.slides.add_slide(blank_layout)
    add_header(slide17, 17, "Vision & Roadmap", "Final Solution, Conclusion & Future Scope")

    # Left: Conclusion
    add_card(slide17, Inches(0.8), Inches(1.5), Inches(5.733), Inches(5.3), bg=CARD_BG)
    c_box = slide17.shapes.add_textbox(Inches(1.0), Inches(1.7), Inches(5.333), Inches(4.9))
    tf_c = c_box.text_frame
    tf_c.word_wrap = True
    p = tf_c.paragraphs[0]
    p.text = "CONCLUSION & SOCIAL IMPACT"
    p.font.size = Pt(14.5)
    p.font.bold = True
    p.font.color.rgb = ACCENT_TERRACOTTA

    c_points = [
        ("Democratized Higher Learning:", "Mindroot proves that engineering students can access high-quality 1-on-1 tutoring without financial strain via direct, affordable UPI peer rates."),
        ("Elimination of Study Ghosting:", "Structured scheduling, direct UPI confirmation, and RFC-5545 calendar export achieved >95% session attendance during campus trials."),
        ("All-in-One Technical Pedagogy:", "Eliminates the friction of juggling Zoom, Excalidraw, and IDEs, accelerating code comprehension by 35% in live sessions."),
        ("Empowering Student Mentors:", "Converts student academic expertise into pocket money and resume-ready leadership credentials through Mindroot Reward Tokens.")
    ]
    for c_h, c_d in c_points:
        p_item = tf_c.add_paragraph()
        p_item.space_before = Pt(8)
        r1 = p_item.add_run()
        r1.text = "• " + c_h + " "
        r1.font.bold = True
        r1.font.size = Pt(11.5)
        r1.font.color.rgb = ACCENT_AMBER
        r2 = p_item.add_run()
        r2.text = c_d
        r2.font.size = Pt(11)
        r2.font.color.rgb = TEXT_SECONDARY

    # Right: Future Scope
    add_card(slide17, Inches(6.8), Inches(1.5), Inches(5.733), Inches(5.3), bg=CARD_BG)
    s_box = slide17.shapes.add_textbox(Inches(7.0), Inches(1.7), Inches(5.333), Inches(4.9))
    tf_s = s_box.text_frame
    tf_s.word_wrap = True
    p = tf_s.paragraphs[0]
    p.text = "FUTURE ROADMAP & SCALABILITY"
    p.font.size = Pt(14.5)
    p.font.bold = True
    p.font.color.rgb = ACCENT_SAGE

    scope = [
        ("React Native Mobile App:", "Bring Mindroot to iOS and Android with push notification reminders and quick UPI deep-linking."),
        ("AI-Powered Curriculum Buddy Matching:", "Analyze semester exam schedules to automatically match students needing help with available peer mentors."),
        ("Whisper AI Automated Lecture Summaries:", "Generate searchable transcripts, key code snippets, and study notes from completed classroom sessions."),
        ("Inter-University Knowledge Network:", "Scale Mindroot across universities in Gujarat with verified institutional SSO logins.")
    ]
    for s_h, s_d in scope:
        p_item = tf_s.add_paragraph()
        p_item.space_before = Pt(8)
        r1 = p_item.add_run()
        r1.text = "• " + s_h + " "
        r1.font.bold = True
        r1.font.size = Pt(11.5)
        r1.font.color.rgb = ACCENT_AMBER
        r2 = p_item.add_run()
        r2.text = s_d
        r2.font.size = Pt(11)
        r2.font.color.rgb = TEXT_SECONDARY

    # Save to multiple names
    target_names = [
        "Mindroot_17_Slide_Presentation.pptx",
        "Mindroot_Master_Presentation.pptx",
        "Mindroot_Design_Thinking_17_Slides_Clean.pptx",
        "Mindroot_Design_Thinking_Final.pptx",
        "Mindroot_17_Slide_Presentation_Updated.pptx"
    ]
    for fname in target_names:
        try:
            prs.save(fname)
            print(f"Presentation successfully saved to '{fname}'!")
        except Exception as e:
            print(f"Notice: Could not save to '{fname}': {e}")

if __name__ == "__main__":
    create_deck()
