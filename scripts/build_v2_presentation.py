import os
import pptx
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION

# -----------------------------------------------------------------------------
# THEME COLORS (Consistent Palette)
# -----------------------------------------------------------------------------
BG_WARM = RGBColor(0xFD, 0xFB, 0xF7)        # Soft warm cream
CARD_WHITE = RGBColor(0xFF, 0xFF, 0xFF)     # Crisp card white
CARD_BORDER = RGBColor(0xEB, 0xDC, 0xCD)    # Soft warm border
CARD_ACCENT = RGBColor(0xFF, 0xF7, 0xED)    # Warm terracotta tint
CARD_GREEN = RGBColor(0xEC, 0xFD, 0xF5)     # Warm sage tint
CARD_HONEY = RGBColor(0xFF, 0xFB, 0xEB)     # Warm amber tint
CARD_ROSE = RGBColor(0xFF, 0xF1, 0xF2)      # Warm rose tint
CARD_BLUE = RGBColor(0xF0, 0xF9, 0xFF)      # Warm sky blue tint

TEXT_PRIMARY = RGBColor(0x1C, 0x19, 0x17)   # Deep espresso
TEXT_MUTED = RGBColor(0x4B, 0x55, 0x63)     # Neutral charcoal (WCAG AA compliant)
TEXT_LIGHT = RGBColor(0x78, 0x71, 0x6C)     # Muted warm stone

TERRACOTTA = RGBColor(0xC2, 0x41, 0x0C)     # Primary brand orange/terracotta
AMBER = RGBColor(0xD9, 0x77, 0x06)          # Warm honey accent
SAGE = RGBColor(0x05, 0x96, 0x69)           # Success / positive sage green
TEAL = RGBColor(0x0F, 0x76, 0x6E)           # Secondary teal accent
ROSE = RGBColor(0xBE, 0x12, 0x3C)           # Attention rose
BLUE = RGBColor(0x02, 0x84, 0xC7)           # Technical sky blue
DARK_SLATE = RGBColor(0x1E, 0x29, 0x3B)     # Deep navy slate

FONT_FAMILY = 'Segoe UI'

def build_deck():
    prs = pptx.Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank_layout = prs.slide_layouts[6]

    def set_notes(slide, notes_text):
        slide.notes_slide.notes_text_frame.text = notes_text.strip()

    def apply_bg(slide):
        bg = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(7.5))
        bg.fill.solid()
        bg.fill.fore_color.rgb = BG_WARM
        bg.line.fill.background()

        top_line = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(0.08))
        top_line.fill.solid()
        top_line.fill.fore_color.rgb = TERRACOTTA
        top_line.line.fill.background()

    def add_header(slide, slide_num, category, title):
        apply_bg(slide)

        # Pill Tag
        pill = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.6), Inches(0.32), Inches(4.2), Inches(0.34))
        pill.fill.solid()
        pill.fill.fore_color.rgb = CARD_ACCENT
        pill.line.color.rgb = CARD_BORDER
        pill.line.width = Pt(1.2)
        tf_pill = pill.text_frame
        tf_pill.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf_pill.paragraphs[0]
        p.text = category.upper()
        p.font.name = FONT_FAMILY
        p.font.size = Pt(11)
        p.font.bold = True
        p.font.color.rgb = TERRACOTTA
        p.alignment = PP_ALIGN.CENTER

        # Slide Number Badge
        b = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(11.533), Inches(0.32), Inches(1.2), Inches(0.34))
        b.fill.solid()
        b.fill.fore_color.rgb = CARD_WHITE
        b.line.color.rgb = CARD_BORDER
        b.line.width = Pt(1.2)
        tf_b = b.text_frame
        tf_b.vertical_anchor = MSO_ANCHOR.MIDDLE
        p_b = tf_b.paragraphs[0]
        p_b.text = f"{slide_num:02d} / 17"
        p_b.font.name = FONT_FAMILY
        p_b.font.size = Pt(12)
        p_b.font.bold = True
        p_b.font.color.rgb = AMBER
        p_b.alignment = PP_ALIGN.CENTER

        # Bold Slide Title (Dynamic sizing to guarantee 1-line fit and prevent card overlap)
        t_box = slide.shapes.add_textbox(Inches(0.6), Inches(0.66), Inches(12.133), Inches(0.72))
        tf = t_box.text_frame
        tf.word_wrap = True
        tf.margin_top = Pt(0)
        tf.margin_bottom = Pt(0)
        tf.margin_left = Pt(0)
        tf.margin_right = Pt(0)
        p_t = tf.paragraphs[0]
        p_t.text = title
        p_t.font.name = FONT_FAMILY
        if len(title) > 48:
            p_t.font.size = Pt(28)
        elif len(title) > 38:
            p_t.font.size = Pt(32)
        else:
            p_t.font.size = Pt(36)
        p_t.font.bold = True
        p_t.font.color.rgb = TEXT_PRIMARY

        # 12pt Footer
        ft_box = slide.shapes.add_textbox(Inches(0.6), Inches(7.12), Inches(12.133), Inches(0.28))
        tf_ft = ft_box.text_frame
        p_ft = tf_ft.paragraphs[0]
        p_ft.text = "MINDROOT — STUDENT TO STUDENT PEER SKILL EXCHANGE PLATFORM  |  JG UNIVERSITY — B.TECH DEFENCE"
        p_ft.font.name = FONT_FAMILY
        p_ft.font.size = Pt(12)
        p_ft.font.bold = True
        p_ft.font.color.rgb = TEXT_LIGHT

    def add_card(slide, left, top, width, height, bg=CARD_WHITE, border=CARD_BORDER):
        card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, left, top, width, height)
        card.fill.solid()
        card.fill.fore_color.rgb = bg
        card.line.color.rgb = border
        card.line.width = Pt(1.5)
        return card

    # =========================================================================
    # SLIDE 1: Title & Defence Overview
    # =========================================================================
    slide1 = prs.slides.add_slide(blank_layout)
    apply_bg(slide1)

    # Hero Card
    hero = add_card(slide1, Inches(0.6), Inches(0.65), Inches(12.133), Inches(3.7), bg=CARD_WHITE)
    
    # Category tag
    tag = slide1.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(1.0), Inches(0.95), Inches(7.2), Inches(0.38))
    tag.fill.solid()
    tag.fill.fore_color.rgb = CARD_ACCENT
    tag.line.color.rgb = CARD_BORDER
    tf_tag = tag.text_frame
    tf_tag.vertical_anchor = MSO_ANCHOR.MIDDLE
    p_t = tf_tag.paragraphs[0]
    p_t.text = "B.TECH CAPSTONE PROJECT DEFENCE  •  DEPT OF COMPUTER SCIENCE & ENG"
    p_t.font.name = FONT_FAMILY
    p_t.font.size = Pt(11)
    p_t.font.bold = True
    p_t.font.color.rgb = TERRACOTTA

    # Wordmark + Subtitle
    t_box = slide1.shapes.add_textbox(Inches(1.0), Inches(1.35), Inches(11.3), Inches(1.8))
    tf1 = t_box.text_frame
    tf1.word_wrap = True
    p1 = tf1.paragraphs[0]
    p1.text = "MINDROOT"
    p1.font.name = FONT_FAMILY
    p1.font.size = Pt(54)
    p1.font.bold = True
    p1.font.color.rgb = TERRACOTTA

    p_sub = tf1.add_paragraph()
    p_sub.text = "Peer Skill Exchange Platform (Student-to-Student Collaborative Learning)"
    p_sub.font.name = FONT_FAMILY
    p_sub.font.size = Pt(22)
    p_sub.font.bold = True
    p_sub.font.color.rgb = AMBER

    # 4 Feature Chips (replacing bullet line)
    chips = ["₹150–₹300/hr Peer Rates", "Direct UPI Payments", "WebRTC Video Classroom", "Gamified Reward Tokens"]
    chip_w = Inches(2.65)
    chip_gap = Inches(0.2)
    for i, c_text in enumerate(chips):
        c_left = Inches(1.0) + i * (chip_w + chip_gap)
        c_shape = slide1.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, c_left, Inches(3.45), chip_w, Inches(0.55))
        c_shape.fill.solid()
        c_shape.fill.fore_color.rgb = CARD_HONEY
        c_shape.line.color.rgb = CARD_BORDER
        tf_c = c_shape.text_frame
        tf_c.vertical_anchor = MSO_ANCHOR.MIDDLE
        p_c = tf_c.paragraphs[0]
        p_c.text = c_text
        p_c.font.name = FONT_FAMILY
        p_c.font.size = Pt(14)
        p_c.font.bold = True
        p_c.font.color.rgb = TEXT_PRIMARY
        p_c.alignment = PP_ALIGN.CENTER

    # Bottom Two Columns
    col_w = Inches(5.9)
    # Left: Team Members (4 Members)
    add_card(slide1, Inches(0.6), Inches(4.55), col_w, Inches(2.4), bg=CARD_ACCENT)
    tb_m = slide1.shapes.add_textbox(Inches(0.9), Inches(4.68), col_w - Inches(0.6), Inches(2.15))
    tf_m = tb_m.text_frame
    tf_m.word_wrap = True
    p_m_t = tf_m.paragraphs[0]
    p_m_t.text = "PROJECT TEAM MEMBERS"
    p_m_t.font.name = FONT_FAMILY
    p_m_t.font.size = Pt(18)
    p_m_t.font.bold = True
    p_m_t.font.color.rgb = TERRACOTTA

    for m_name in ["Tanish Patel", "Vatsal Shah", "Siddhi Jain", "Ragani Vaishnav"]:
        p = tf_m.add_paragraph()
        p.space_before = Pt(5)
        r1 = p.add_run()
        r1.text = "•  " + m_name
        r1.font.bold = True
        r1.font.size = Pt(16.5)
        r1.font.color.rgb = TEXT_PRIMARY

    # Right: Mentor & Institution
    add_card(slide1, Inches(6.833), Inches(4.55), col_w, Inches(2.4), bg=CARD_GREEN)
    tb_inst = slide1.shapes.add_textbox(Inches(7.133), Inches(4.68), col_w - Inches(0.6), Inches(2.15))
    tf_inst = tb_inst.text_frame
    tf_inst.word_wrap = True
    p_i_t = tf_inst.paragraphs[0]
    p_i_t.text = "PROJECT MENTOR & INSTITUTION"
    p_i_t.font.name = FONT_FAMILY
    p_i_t.font.size = Pt(18)
    p_i_t.font.bold = True
    p_i_t.font.color.rgb = SAGE

    p_men = tf_inst.add_paragraph()
    p_men.space_before = Pt(8)
    r_men_lbl = p_men.add_run()
    r_men_lbl.text = "Project Mentor:  "
    r_men_lbl.font.size = Pt(16)
    r_men_lbl.font.bold = True
    r_men_lbl.font.color.rgb = SAGE
    r1 = p_men.add_run()
    r1.text = "Sikha Mam"
    r1.font.bold = True
    r1.font.size = Pt(20)
    r1.font.color.rgb = TEXT_PRIMARY

    p_dept = tf_inst.add_paragraph()
    p_dept.space_before = Pt(6)
    r3 = p_dept.add_run()
    r3.text = "Department of Computer Science & Engineering"
    r3.font.bold = True
    r3.font.size = Pt(16)
    r3.font.color.rgb = TEXT_PRIMARY

    p_col = tf_inst.add_paragraph()
    p_col.space_before = Pt(4)
    r4 = p_col.add_run()
    r4.text = "JG University, Ahmedabad"
    r4.font.size = Pt(15)
    r4.font.color.rgb = TEXT_MUTED

    set_notes(slide1, """Good morning respected faculty and mentor Sikha Mam. We present 'Mindroot', a peer skill exchange platform engineered specifically for engineering and college students. 
Mindroot addresses campus academic barriers, commercial coaching fees (₹1,500–₹5,000/hr), and study partner ghosting through direct student-to-student UPI micro-rates (₹150–₹300/hr), gamified reward tokens, and an integrated WebRTC classroom.
Developed by Tanish Patel, Vatsal Shah, Siddhi Jain, and Ragani Vaishnav under the mentorship of Sikha Mam at JG University, Department of Computer Science & Engineering.""")

    # =========================================================================
    # SLIDE 2: Problem Background & Why Selected (3 Cards with Stat Callouts)
    # =========================================================================
    slide2 = prs.slides.add_slide(blank_layout)
    add_header(slide2, 2, "Problem Context & Motivation", "Problem Background & Why We Selected Mindroot")

    card_w2 = Inches(3.85)
    gap2 = Inches(0.29)

    cards2_data = [
        ("Academic Skill Gap", TEAL, CARD_WHITE, [
            ("Talent Disconnect", "Modern skills mastered, but struggle in core exams."),
            ("Untapped Capital", "Senior talent exists, but no campus discovery channel."),
            ("Informal Chaos", "WhatsApp study groups suffer 67% ghosting rates.")
        ], None, None),

        ("Coaching Crisis", TERRACOTTA, CARD_WHITE, [
            ("Cost Gatekeeping", "Private coaching charges ₹1,500–₹5,000/hr."),
            ("Generic Syllabus", "Ignores college exam patterns and lab tasks."),
            ("Social Hesitation", "Shy to ask basic doubts in 80-student lecture halls.")
        ], "₹1,500–₹5,000", "Commercial coaching rate / hr"),

        ("Why Mindroot", SAGE, CARD_WHITE, [
            ("Direct UPI Rates", "Affordable peer rates paid directly to student tutors."),
            ("Mindroot Tokens", "Gamified karma credits for teaching & streaks."),
            ("All-in-One Room", "Video, vector whiteboard, and live code compiler.")
        ], "₹150–₹300", "Affordable peer micro-rate / hr")
    ]

    for i, (head, head_col, bg_col, bullets, stat_val, stat_lbl) in enumerate(cards2_data):
        c_left = Inches(0.6) + i * (card_w2 + gap2)
        add_card(slide2, c_left, Inches(1.5), card_w2, Inches(5.4), bg=bg_col)

        # Card Content Box
        tb = slide2.shapes.add_textbox(c_left + Inches(0.25), Inches(1.68), card_w2 - Inches(0.5), Inches(5.0))
        tf = tb.text_frame
        tf.word_wrap = True

        p_h = tf.paragraphs[0]
        p_h.text = head
        p_h.font.name = FONT_FAMILY
        p_h.font.size = Pt(22)
        p_h.font.bold = True
        p_h.font.color.rgb = head_col

        if stat_val:
            # Big stat callout
            p_st = tf.add_paragraph()
            p_st.space_before = Pt(8)
            r_st = p_st.add_run()
            r_st.text = stat_val
            r_st.font.size = Pt(32)
            r_st.font.bold = True
            r_st.font.color.rgb = head_col

            p_sl = tf.add_paragraph()
            p_sl.space_before = Pt(1)
            r_sl = p_sl.add_run()
            r_sl.text = stat_lbl
            r_sl.font.size = Pt(14)
            r_sl.font.bold = True
            r_sl.font.color.rgb = TEXT_MUTED

        for b_head, b_desc in bullets:
            p_b = tf.add_paragraph()
            p_b.space_before = Pt(10)
            r1 = p_b.add_run()
            r1.text = "• " + b_head + ": "
            r1.font.bold = True
            r1.font.size = Pt(16)
            r1.font.color.rgb = TEXT_PRIMARY
            r2 = p_b.add_run()
            r2.text = b_desc
            r2.font.size = Pt(15)
            r2.font.color.rgb = TEXT_MUTED

    set_notes(slide2, """Problem Context Breakdown:
1. Academic Skill Gap: College students frequently master web/mobile frameworks on their own but struggle with rigorous Data Structures, DBMS, and OS university exams. Seniors hold immense talent, but lack a structured discovery and matching platform. Informal WhatsApp study groups suffer a 67% cancellation and ghosting rate.
2. Commercial Coaching Crisis: Private commercial coaching centers charge exorbitant rates of ₹1,500 to ₹5,000 per hour ($25-$80/hr). Students cannot afford personalized help, while faculty lecture halls are too crowded for basic doubt-solving.
3. Why Mindroot Wins: Mindroot replaces predatory fees with transparent ₹150–₹300/hr direct UPI peer micro-rates. 100% of money goes to the student tutor with 0% platform fee, while students earn Mindroot reward tokens for karma and reputation. Everything happens in a zero-install browser classroom with WebRTC video, shared whiteboard, and live code compiler.""")

    # =========================================================================
    # SLIDE 3: Target Users & Research Methods (Left Cards + Right Stepper)
    # =========================================================================
    slide3 = prs.slides.add_slide(blank_layout)
    add_header(slide3, 3, "Empathize & Discover", "Target Users & User Research Methods")

    # Left: 3 Target User Cards (Width 5.5")
    left_w = Inches(5.5)
    add_card(slide3, Inches(0.6), Inches(1.5), left_w, Inches(5.4), bg=CARD_WHITE)
    tb_u = slide3.shapes.add_textbox(Inches(0.85), Inches(1.7), left_w - Inches(0.5), Inches(5.0))
    tf_u = tb_u.text_frame
    tf_u.word_wrap = True
    p_uh = tf_u.paragraphs[0]
    p_uh.text = "Target User Segments"
    p_uh.font.name = FONT_FAMILY
    p_uh.font.size = Pt(24)
    p_uh.font.bold = True
    p_uh.font.color.rgb = TERRACOTTA

    user_segments = [
        ("B.Tech Undergraduates", "Seeking affordable 1-on-1 exam prep and doubt solving from senior peers."),
        ("Peer Mentors & Champions", "High-performing seniors earning pocket money via UPI while teaching."),
        ("Campus Study Circles", "Student coding clubs needing reliable scheduling and shared live compilers.")
    ]
    for seg_title, seg_desc in user_segments:
        p_s = tf_u.add_paragraph()
        p_s.space_before = Pt(14)
        r1 = p_s.add_run()
        r1.text = "• " + seg_title + "\n"
        r1.font.bold = True
        r1.font.size = Pt(18)
        r1.font.color.rgb = TEXT_PRIMARY
        r2 = p_s.add_run()
        r2.text = "  " + seg_desc
        r2.font.size = Pt(16)
        r2.font.color.rgb = TEXT_MUTED

    # Right: Numbered Stepper for Research Methods (Width 6.3")
    right_w = Inches(6.333)
    right_x = Inches(6.4)
    add_card(slide3, right_x, Inches(1.5), right_w, Inches(5.4), bg=CARD_WHITE)
    tb_r = slide3.shapes.add_textbox(right_x + Inches(0.3), Inches(1.7), right_w - Inches(0.6), Inches(5.0))
    tf_r = tb_r.text_frame
    tf_r.word_wrap = True
    p_rh = tf_r.paragraphs[0]
    p_rh.text = "Research Methods Conducted"
    p_rh.font.name = FONT_FAMILY
    p_rh.font.size = Pt(24)
    p_rh.font.bold = True
    p_rh.font.color.rgb = SAGE

    stepper_methods = [
        ("01", "Campus Student Surveys", "Direct surveys across university colleges on tutoring expenses and study habits."),
        ("02", "1-on-1 In-Depth Interviews", "Explored student peer dynamics and direct UPI payment willingness."),
        ("03", "Contextual Digital Shadowing", "Observed live student study sessions on Discord/Meet to spot friction."),
        ("04", "Competitive Benchmarking", "Analyzed Chegg, Wyzant, and Discord to isolate market and feature gaps.")
    ]
    for step_num, step_name, step_detail in stepper_methods:
        p_st = tf_r.add_paragraph()
        p_st.space_before = Pt(11)
        r_num = p_st.add_run()
        r_num.text = f"[{step_num}]  "
        r_num.font.bold = True
        r_num.font.size = Pt(17)
        r_num.font.color.rgb = AMBER
        r_head = p_st.add_run()
        r_head.text = step_name + "\n"
        r_head.font.bold = True
        r_head.font.size = Pt(17)
        r_head.font.color.rgb = TEXT_PRIMARY
        r_det = p_st.add_run()
        r_det.text = "      " + step_detail
        r_det.font.size = Pt(15)
        r_det.font.color.rgb = TEXT_MUTED

    set_notes(slide3, """User Research Deep-Dive:
- Segment 1: B.Tech Engineering Students (1st to 3rd year) preparing for midterms and end-semester exams in core computer science subjects.
- Segment 2: Senior Student Mentors (3rd & 4th year) who have already cleared subjects with top grades and want to monetize their knowledge via UPI while earning portfolio teaching credentials.
- Segment 3: Coding groups and project teams needing unified workspaces.
Research Methodologies:
- Direct quantitative campus surveys.
- Qualitative 1-on-1 interviews with students and departmental faculty mentors.
- Shadowing Discord study groups to record tool-switching lag and screen-sharing disconnects.
- Competitive analysis against commercial platforms proving their pricing exclusion.""")

    # =========================================================================
    # SLIDE 4: Research Findings & Insights (Native Column Chart + Big Stats)
    # =========================================================================
    slide4 = prs.slides.add_slide(blank_layout)
    add_header(slide4, 4, "Data & Key Discoveries", "Research Findings & Core User Insights")

    # Left: Native Chart (Width 6.6")
    chart_w = Inches(6.6)
    add_card(slide4, Inches(0.6), Inches(1.5), chart_w, Inches(5.4), bg=CARD_WHITE)

    c_data = CategoryChartData()
    c_data.categories = ['Cost Barrier', 'Study Ghosting', 'Tool Friction', 'Want Peer Help']
    c_data.add_series('Students Impacted (%)', (78, 67, 74, 88))

    chart_x = Inches(0.8)
    chart_y = Inches(1.7)
    chart_cx = Inches(6.2)
    chart_cy = Inches(5.0)

    chart_shape = slide4.shapes.add_chart(
        XL_CHART_TYPE.COLUMN_CLUSTERED, chart_x, chart_y, chart_cx, chart_cy, c_data
    )
    chart = chart_shape.chart
    chart.has_legend = False
    chart.has_title = True
    chart.chart_title.text_frame.text = "Primary Student Academic Barriers (%)"
    chart.chart_title.text_frame.paragraphs[0].font.size = Pt(16)
    chart.chart_title.text_frame.paragraphs[0].font.name = FONT_FAMILY
    chart.chart_title.text_frame.paragraphs[0].font.bold = True
    chart.value_axis.has_major_gridlines = True
    chart.value_axis.maximum_scale = 100

    # Right: 4 Stat Insights (Width 5.2")
    right_w4 = Inches(5.24)
    right_x4 = Inches(7.493)
    add_card(slide4, right_x4, Inches(1.5), right_w4, Inches(5.4), bg=CARD_WHITE)

    tb_ins = slide4.shapes.add_textbox(right_x4 + Inches(0.3), Inches(1.68), right_w4 - Inches(0.6), Inches(5.0))
    tf_ins = tb_ins.text_frame
    tf_ins.word_wrap = True
    p_ih = tf_ins.paragraphs[0]
    p_ih.text = "Key Actionable Insights"
    p_ih.font.name = FONT_FAMILY
    p_ih.font.size = Pt(24)
    p_ih.font.bold = True
    p_ih.font.color.rgb = TERRACOTTA

    insights_data = [
        ("78%", "Price Exclusion", "Cannot afford ₹1,500/hr tutors; demand peer micro-rates."),
        ("67%", "Ghosting Rate", "WhatsApp study plans fall through due to zero accountability."),
        ("88%", "Peer Preference", "Prefer senior batchmates who understand the university exam."),
        ("35%", "Focus Speedup", "Integrated code runner + video eliminates context switching.")
    ]
    for stat_n, ins_h, ins_d in insights_data:
        p_in = tf_ins.add_paragraph()
        p_in.space_before = Pt(8)
        r_num = p_in.add_run()
        r_num.text = stat_n + "  "
        r_num.font.bold = True
        r_num.font.size = Pt(20)
        r_num.font.color.rgb = TERRACOTTA
        r_th = p_in.add_run()
        r_th.text = ins_h + "\n"
        r_th.font.bold = True
        r_th.font.size = Pt(16)
        r_th.font.color.rgb = TEXT_PRIMARY
        r_td = p_in.add_run()
        r_td.text = "   " + ins_d
        r_td.font.size = Pt(14)
        r_td.font.color.rgb = TEXT_MUTED

    set_notes(slide4, """Survey Insights & Statistical Telemetry:
- 78% of surveyed students state that private commercial tutoring (₹1,500–₹5,000/hr) is completely out of reach on a student budget.
- 67% experience study buddy ghosting: informal agreements over WhatsApp and Discord suffer last-minute cancellations without accountability.
- 74% report severe tool friction from juggling Zoom, Google Docs, and local VS Code during calls.
- 88% expressed an eager willingness to learn from and compensate trusted seniors via transparent UPI micro-payments (₹150–₹300/hr).
- Single-screen WebRTC room improves problem debugging speed by 35% compared to verbal screen-sharing.""")

    # =========================================================================
    # SLIDE 5: Empathy Map (Clean 2x2 Grid with Center Badge)
    # =========================================================================
    slide5 = prs.slides.add_slide(blank_layout)
    add_header(slide5, 5, "Empathize With Students", "Empathy Map — Capturing Student Realities")

    grid_w = Inches(5.9)
    grid_h = Inches(2.55)
    c1_x = Inches(0.6)
    c2_x = Inches(6.833)
    r1_y = Inches(1.5)
    r2_y = Inches(4.3)

    quads = [
        (c1_x, r1_y, "SAYS", TERRACOTTA, CARD_ACCENT, [
            ("“I can't afford ₹1,500/hr for private tutoring centers.”"),
            ("“I want to teach React to juniors and earn pocket money.”"),
            ("“WhatsApp study groups get cluttered with spam in two days.”")
        ]),
        (c2_x, r1_y, "THINKS", AMBER, CARD_HONEY, [
            ("“Am I qualified enough to teach, or will they judge me?”"),
            ("“Will my study buddy actually show up on time?”"),
            ("“It feels socially awkward asking friends for money informally.”")
        ]),
        (c1_x, r2_y, "DOES", SAGE, CARD_GREEN, [
            ("Searches college noticeboards and Discord for study partners."),
            ("Watches 2-hour YouTube playlists at 1.5x speed the night before."),
            ("Juggles Meet, Docs, and VS Code simultaneously on calls.")
        ]),
        (c2_x, r2_y, "FEELS", ROSE, CARD_ROSE, [
            ("Anxious and overwhelmed when university exam dates approach."),
            ("Frustrated by unreliable peers who ghost sessions last minute."),
            ("Proud when a junior grasps an algorithm they explained.")
        ])
    ]

    for qx, qy, qtitle, qcolor, qbg, qbullets in quads:
        add_card(slide5, qx, qy, grid_w, grid_h, bg=qbg, border=qcolor)
        tb = slide5.shapes.add_textbox(qx + Inches(0.25), qy + Inches(0.12), grid_w - Inches(0.6), grid_h - Inches(0.2))
        tf = tb.text_frame
        tf.word_wrap = True

        p_qh = tf.paragraphs[0]
        p_qh.text = qtitle
        p_qh.font.name = FONT_FAMILY
        p_qh.font.size = Pt(20)
        p_qh.font.bold = True
        p_qh.font.color.rgb = qcolor

        for bullet in qbullets:
            p_qb = tf.add_paragraph()
            p_qb.space_before = Pt(4)
            r = p_qb.add_run()
            r.text = "• " + bullet
            r.font.name = FONT_FAMILY
            r.font.size = Pt(16)
            r.font.color.rgb = TEXT_PRIMARY

    # Center Badge (Cleanly centered in gap, no text overlap)
    center_oval = slide5.shapes.add_shape(MSO_SHAPE.OVAL, Inches(5.866), Inches(3.68), Inches(1.6), Inches(1.0))
    center_oval.fill.solid()
    center_oval.fill.fore_color.rgb = RGBColor(0xFD, 0xE6, 0x8A)
    center_oval.line.color.rgb = TERRACOTTA
    center_oval.line.width = Pt(2.5)
    tf_co = center_oval.text_frame
    tf_co.vertical_anchor = MSO_ANCHOR.MIDDLE
    p_co = tf_co.paragraphs[0]
    p_co.text = "B.TECH\nSTUDENT"
    p_co.font.name = FONT_FAMILY
    p_co.font.size = Pt(14)
    p_co.font.bold = True
    p_co.font.color.rgb = TERRACOTTA
    p_co.alignment = PP_ALIGN.CENTER

    set_notes(slide5, """Empathy Map Quadrants:
- SAYS: Captures real verbal quotes recorded during campus interviews at JG University. Students express high anxiety over exam prep and budget limitations.
- THINKS: Identifies underlying psychological barriers: impostor syndrome regarding mentoring, anxiety over unreliability, and awkwardness around informal monetary exchanges.
- DOES: Observable actions: fragmented pre-exam cramming, searching unverified Discord servers, and struggling with tool switching.
- FEELS: Emotional states: exam stress, betrayal when peers cancel 10 minutes prior, and fulfillment when successfully sharing knowledge.""")

    # =========================================================================
    # SLIDE 6: User Persona (Aarav Patel - 3rd Year BTech)
    # =========================================================================
    slide6 = prs.slides.add_slide(blank_layout)
    add_header(slide6, 6, "Human-Centered Profile", "User Persona — Aarav Patel (3rd Year B.Tech)")

    # Left: Profile Card (Width 4.4")
    prof_w = Inches(4.4)
    add_card(slide6, Inches(0.6), Inches(1.5), prof_w, Inches(5.4), bg=CARD_WHITE)
    tb_p = slide6.shapes.add_textbox(Inches(0.85), Inches(1.7), prof_w - Inches(0.5), Inches(5.0))
    tf_p = tb_p.text_frame
    tf_p.word_wrap = True

    p_pname = tf_p.paragraphs[0]
    p_pname.text = "AARAV PATEL, 20"
    p_pname.font.name = FONT_FAMILY
    p_pname.font.size = Pt(24)
    p_pname.font.bold = True
    p_pname.font.color.rgb = TERRACOTTA

    p_subp = tf_p.add_paragraph()
    p_subp.text = "3rd Year B.Tech (CSE) • JG University"
    p_subp.font.size = Pt(16)
    p_subp.font.bold = True
    p_subp.font.color.rgb = TEXT_MUTED

    p_q = tf_p.add_paragraph()
    p_q.space_before = Pt(12)
    r_q = p_q.add_run()
    r_q.text = "“I can build React web apps easily, but Algorithms in exams terrify me. I just need a peer who explains it simply without charging ₹1,500/hr.”"
    r_q.font.size = Pt(17)
    r_q.font.italic = True
    r_q.font.color.rgb = AMBER

    p_at = tf_p.add_paragraph()
    p_at.space_before = Pt(14)
    p_at.text = "KEY ATTRIBUTES:"
    p_at.font.bold = True
    p_at.font.size = Pt(17)
    p_at.font.color.rgb = TEXT_PRIMARY

    for attr in ["• Major: B.Tech Computer Science & Engineering",
                 "• Strengths: React, Tailwind, Git, Node.js",
                 "• Weakness: Data Structures & Algorithms",
                 "• Budget: Pocket money (₹150–₹300/session)",
                 "• Style: 1-on-1 Interactive Problem Solving"]:
        p_a = tf_p.add_paragraph()
        p_a.space_before = Pt(3)
        p_a.text = attr
        p_a.font.size = Pt(14)
        p_a.font.color.rgb = TEXT_MUTED

    # Right: 3 Stacked Cards (Width 7.4")
    right_w6 = Inches(7.433)
    right_x6 = Inches(5.3)

    p_cards6 = [
        ("Goals & Motivations", SAGE, CARD_GREEN, Inches(1.5), Inches(1.7), [
            ("Master DSA", "Grade 'A' in Sem-6 exam before placements."),
            ("Earn Peer UPI", "₹200/session tutoring React to juniors."),
            ("Credentials", "Earn tokens for verified resume badges.")
        ]),
        ("Current Frustrations", TERRACOTTA, CARD_ACCENT, Inches(3.35), Inches(1.7), [
            ("Coaching Costs", "Centers charge ₹1,500–₹5,000/hr, unaffordable."),
            ("Partner Ghosting", "WhatsApp study buddies cancel 10 mins prior."),
            ("Toolchain Lag", "Juggling Meet and Docs lacks a live compiler.")
        ]),
        ("Ideal Requirements", AMBER, CARD_HONEY, Inches(5.2), Inches(1.7), [
            ("Direct Peer UPI", "Transparent ₹150–₹300/hr micro-rates to mentors."),
            ("All-in-One Room", "WebRTC video, shared whiteboard & compiler."),
            ("Karma Badges", "Rewards for study streaks and 5-star ratings.")
        ])
    ]

    for ptitle, pcolor, pbg, py, ph, pbullets in p_cards6:
        add_card(slide6, right_x6, py, right_w6, ph, bg=pbg, border=pcolor)
        tb_c = slide6.shapes.add_textbox(right_x6 + Inches(0.3), py + Inches(0.1), right_w6 - Inches(0.6), ph - Inches(0.2))
        tf_c = tb_c.text_frame
        tf_c.word_wrap = True

        p_h = tf_c.paragraphs[0]
        p_h.text = ptitle
        p_h.font.name = FONT_FAMILY
        p_h.font.size = Pt(19)
        p_h.font.bold = True
        p_h.font.color.rgb = pcolor

        for bh, bd in pbullets:
            p_b = tf_c.add_paragraph()
            p_b.space_before = Pt(5)
            r1 = p_b.add_run()
            r1.text = "• " + bh + ": "
            r1.font.bold = True
            r1.font.size = Pt(15)
            r1.font.color.rgb = TEXT_PRIMARY
            r2 = p_b.add_run()
            r2.text = bd
            r2.font.size = Pt(14)
            r2.font.color.rgb = TEXT_MUTED

    set_notes(slide6, """User Persona Breakdown:
- Aarav Patel embodies the typical technical student at JG University. He represents dual user needs: as a learner needing Data Structures guidance, and as an expert mentor teaching React and Frontend web technologies to juniors.
- Core economic friction: inability to pay ₹1,500/hr commercial tuition fees while possessing monetizable engineering skills.
- Mindroot satisfies Aarav's need by enabling direct, transparent UPI payments (₹150-₹300/hr) and awarding reputation tokens that validate his mentorship on his technical resume.""")

    # =========================================================================
    # SLIDE 7: User Journey Map (Stages + Native Line Chart)
    # =========================================================================
    slide7 = prs.slides.add_slide(blank_layout)
    add_header(slide7, 7, "User Experience Flow", "User Journey Map — Aarav's Path to Exam Success")

    # Top: 5 Stage Cards Across
    s_card_w = Inches(2.3)
    s_gap = Inches(0.15)
    stages = [
        ("1. Awareness", "DSA Panic", "Commercial fees ₹1,500/hr; friends busy."),
        ("2. Discovery", "Search Peer", "Matches senior mentor with 4.9⭐ rating."),
        ("3. Booking", "Direct UPI", "Pays ₹200 via UPI; gets instant .ics invite."),
        ("4. Live Room", "P2P Learning", "Uses WebRTC video, whiteboard & code editor."),
        ("5. Rewards", "Settlement", "Gains Mindroot tokens & leaves 5-star review.")
    ]

    for i, (s_title, s_sub, s_desc) in enumerate(stages):
        sx = Inches(0.6) + i * (s_card_w + s_gap)
        add_card(slide7, sx, Inches(1.5), s_card_w, Inches(1.6), bg=CARD_WHITE)
        tb = slide7.shapes.add_textbox(sx + Inches(0.12), Inches(1.58), s_card_w - Inches(0.24), Inches(1.4))
        tf = tb.text_frame
        tf.word_wrap = True

        p_st = tf.paragraphs[0]
        p_st.text = s_title
        p_st.font.name = FONT_FAMILY
        p_st.font.size = Pt(16)
        p_st.font.bold = True
        p_st.font.color.rgb = TERRACOTTA

        p_sb = tf.add_paragraph()
        p_sb.text = s_sub
        p_sb.font.size = Pt(14)
        p_sb.font.bold = True
        p_sb.font.color.rgb = AMBER

        p_sd = tf.add_paragraph()
        p_sd.space_before = Pt(2)
        p_sd.text = s_desc
        p_sd.font.size = Pt(13)
        p_sd.font.color.rgb = TEXT_MUTED

    # Bottom: Native Line Chart (Satisfaction Curve 2.0 -> 5.0)
    add_card(slide7, Inches(0.6), Inches(3.25), Inches(12.133), Inches(3.65), bg=CARD_WHITE)

    j_data = CategoryChartData()
    j_data.categories = ['1. Awareness (DSA Panic)', '2. Discovery (Peer Found)', '3. Direct UPI Booking (₹200)', '4. Live Classroom (Code+Board)', '5. Completion & Rewards']
    j_data.add_series('User Satisfaction / Sentiment (out of 5.0)', (2.0, 3.8, 4.3, 4.8, 5.0))

    j_chart_shape = slide7.shapes.add_chart(
        XL_CHART_TYPE.LINE_MARKERS, Inches(0.8), Inches(3.35), Inches(11.733), Inches(3.45), j_data
    )
    j_chart = j_chart_shape.chart
    j_chart.has_legend = False
    j_chart.has_title = True
    j_chart.chart_title.text_frame.text = "Student Emotional Curve Across the Learning Lifecycle (1.0 = Anxious, 5.0 = Delighted)"
    j_chart.chart_title.text_frame.paragraphs[0].font.size = Pt(15)
    j_chart.chart_title.text_frame.paragraphs[0].font.name = FONT_FAMILY
    j_chart.chart_title.text_frame.paragraphs[0].font.bold = True
    j_chart.value_axis.has_major_gridlines = True
    j_chart.value_axis.maximum_scale = 5.0
    j_chart.value_axis.minimum_scale = 1.0

    set_notes(slide7, """User Journey Lifecycle & Emotional Mapping:
- Stage 1 (Awareness, Rating 2.0/5.0): Intense anxiety before DSA midterm exams. Commercial coaching demands ₹1,500/hr, which is impossible on a student allowance.
- Stage 2 (Discovery, Rating 3.8/5.0): Discovers Mindroot, filters by subject, and finds a 4th-year senior with proven grades and a 4.9-star rating.
- Stage 3 (Booking, Rating 4.3/5.0): Selects an evening study slot, scans the mentor's UPI QR code to transfer ₹200, and immediately downloads an automated .ics Google Calendar file.
- Stage 4 (Classroom, Rating 4.8/5.0): Smooth WebRTC session with synchronized tree diagrams on the whiteboard and live multi-language code compilation.
- Stage 5 (Settlement, Rating 5.0/5.0): Session ends with 5-star mutual rating; student gains Mindroot Reward Tokens toward campus privileges.""")

    # =========================================================================
    # SLIDE 8: Problem Definition & POV Statement
    # =========================================================================
    slide8 = prs.slides.add_slide(blank_layout)
    add_header(slide8, 8, "Define Problem Space", "Problem Definition & Core Problem Statement")

    col_w8 = Inches(3.85)
    gap8 = Inches(0.29)

    pillars8 = [
        ("Financial Barriers", TERRACOTTA, [
            ("Commercial Exorbitance", "Private tutoring at ₹1,500/hr excludes college students."),
            ("Zero Pocket Budget", "Students have strictly limited monthly discretionary funds."),
            ("Social Awkwardness", "Uncomfortable asking friends for money informally.")
        ]),
        ("Accountability Collapse", AMBER, [
            ("Ghosting Epidemic", "67% last-minute cancellations in informal WhatsApp study groups."),
            ("One-Way Burden", "Top students get overwhelmed by constant free doubt requests."),
            ("Zero Recognition", "No institutional tracking or credentials for student mentors.")
        ]),
        ("Tool Fragmentation", SAGE, [
            ("Context Switching", "Juggling Zoom, Excalidraw, and IDEs disrupts learning focus."),
            ("Passive Screen Share", "Non-interactive screen-sharing produces passive tutoring."),
            ("Lost Study Notes", "No persistent whiteboard notes or code records saved.")
        ])
    ]

    for i, (p_title, p_color, p_bullets) in enumerate(pillars8):
        px = Inches(0.6) + i * (col_w8 + gap8)
        add_card(slide8, px, Inches(1.5), col_w8, Inches(3.3), bg=CARD_WHITE)

        tb = slide8.shapes.add_textbox(px + Inches(0.2), Inches(1.65), col_w8 - Inches(0.4), Inches(3.0))
        tf = tb.text_frame
        tf.word_wrap = True

        p_h = tf.paragraphs[0]
        p_h.text = p_title
        p_h.font.name = FONT_FAMILY
        p_h.font.size = Pt(22)
        p_h.font.bold = True
        p_h.font.color.rgb = p_color

        for bh, bd in p_bullets:
            p_b = tf.add_paragraph()
            p_b.space_before = Pt(7)
            r1 = p_b.add_run()
            r1.text = "• " + bh + ": "
            r1.font.bold = True
            r1.font.size = Pt(16)
            r1.font.color.rgb = TEXT_PRIMARY
            r2 = p_b.add_run()
            r2.text = bd
            r2.font.size = Pt(15)
            r2.font.color.rgb = TEXT_MUTED

    # Bottom POV Band
    add_card(slide8, Inches(0.6), Inches(4.95), Inches(12.133), Inches(1.95), bg=CARD_ACCENT)
    tb_pov = slide8.shapes.add_textbox(Inches(0.9), Inches(5.1), Inches(11.5), Inches(1.7))
    tf_pov = tb_pov.text_frame
    tf_pov.word_wrap = True

    p_pvh = tf_pov.paragraphs[0]
    p_pvh.text = "FORMAL POINT-OF-VIEW (POV) PROBLEM STATEMENT"
    p_pvh.font.name = FONT_FAMILY
    p_pvh.font.size = Pt(18)
    p_pvh.font.bold = True
    p_pvh.font.color.rgb = TERRACOTTA

    p_pvb = tf_pov.add_paragraph()
    p_pvb.space_before = Pt(6)
    r_pv = p_pvb.add_run()
    r_pv.text = "“Undergraduate engineering students at JG University need an affordable, structured, and accountable way to exchange technical skills 1-on-1 with campus peers, because private commercial tutoring is unaffordable (₹1,500/hr), informal study plans suffer chronic ghosting, and existing video platforms lack integrated live coding and collaborative whiteboards.”"
    r_pv.font.size = Pt(18)
    r_pv.font.italic = True
    r_pv.font.bold = True
    r_pv.font.color.rgb = TEXT_PRIMARY

    set_notes(slide8, """Stanford d.school POV Formula:
[User]: Undergraduate engineering students at JG University
[Need]: An affordable, structured, and accountable way to exchange technical skills 1-on-1 with peers
[Insight]: Because commercial tutoring (₹1,500/hr) is cost-prohibitive, informal study groups suffer a 67% ghosting rate, and remote learning tools lack unified compilers and whiteboards.""")

    # =========================================================================
    # SLIDE 9: How Might We (HMW) Questions (3 Large Cards)
    # =========================================================================
    slide9 = prs.slides.add_slide(blank_layout)
    add_header(slide9, 9, "Ideate & Frame", "How Might We (HMW) Innovation Questions")

    hmw_items = [
        ("HMW 1: AFFORDABLE CAMPUS ACCESS", TERRACOTTA, CARD_ACCENT, Inches(1.5),
         "How might we enable any student to access high-quality 1-on-1 tutoring without commercial fees?",
         "Direct peer-to-peer UPI micro-rates (₹150–₹300/session) with zero platform middleman cuts.",
         "Democratizes academic support so every student can get expert exam prep within pocket money."),

        ("HMW 2: STUDY ACCOUNTABILITY & REPUTATION", AMBER, CARD_HONEY, Inches(3.3),
         "How might we eradicate study partner ghosting and reward seniors for mentoring juniors?",
         "Gamify participation through Mindroot Reward Tokens (Karma) earned for sessions and ratings.",
         "Achieves >95% punctuality while providing mentors with verified university resume badges."),

        ("HMW 3: SEAMLESS TECHNICAL COLLABORATION", SAGE, CARD_GREEN, Inches(5.1),
         "How might we create an interactive remote learning room tailored specifically for code?",
         "Integrated browser room uniting WebRTC audio/video, vector whiteboards, and live code runners.",
         "Eliminates context-switching and accelerates code comprehension by 35% in live sessions.")
    ]

    for htitle, hcolor, hbg, hy, h_q, h_opp, h_imp in hmw_items:
        add_card(slide9, Inches(0.6), hy, Inches(12.133), Inches(1.68), bg=hbg, border=hcolor)
        tb = slide9.shapes.add_textbox(Inches(0.9), hy + Inches(0.1), Inches(11.5), Inches(1.48))
        tf = tb.text_frame
        tf.word_wrap = True

        p_head = tf.paragraphs[0]
        p_head.text = htitle + "  —  "
        p_head.font.name = FONT_FAMILY
        p_head.font.size = Pt(17)
        p_head.font.bold = True
        p_head.font.color.rgb = hcolor

        r_q = p_head.add_run()
        r_q.text = h_q
        r_q.font.bold = True
        r_q.font.size = Pt(17)
        r_q.font.color.rgb = TEXT_PRIMARY

        p_sub = tf.add_paragraph()
        p_sub.space_before = Pt(4)
        r_o1 = p_sub.add_run()
        r_o1.text = "• Opportunity: "
        r_o1.font.bold = True
        r_o1.font.size = Pt(15)
        r_o1.font.color.rgb = hcolor
        r_o2 = p_sub.add_run()
        r_o2.text = h_opp + "   "
        r_o2.font.size = Pt(15)
        r_o2.font.color.rgb = TEXT_MUTED

        r_i1 = p_sub.add_run()
        r_i1.text = "• Target Impact: "
        r_i1.font.bold = True
        r_i1.font.size = Pt(15)
        r_i1.font.color.rgb = TEXT_PRIMARY
        r_i2 = p_sub.add_run()
        r_i2.text = h_imp
        r_i2.font.size = Pt(15)
        r_i2.font.color.rgb = TEXT_MUTED

    set_notes(slide9, """How Might We (HMW) Innovation Framing:
- HMW 1 addresses the economic gatekeeping: enabling low-friction UPI transfers (₹150-₹300/session) without taking platform commission.
- HMW 2 addresses social reliability: introducing Mindroot Reward Tokens to incentivize punctuality, discourage ghosting, and recognize academic mentors.
- HMW 3 addresses technical tool fragmentation: building an in-browser WebRTC classroom that combines vector drawing with live code execution.""")

    # =========================================================================
    # SLIDE 10: Ideation Methods & Concepts (Fill Height Cleanly)
    # =========================================================================
    slide10 = prs.slides.add_slide(blank_layout)
    add_header(slide10, 10, "Brainstorm & Ideate", "Ideation Methods & Generated Solution Concepts")

    # Left: 5 Ideation Techniques (Width 5.9")
    w10 = Inches(5.9)
    add_card(slide10, Inches(0.6), Inches(1.5), w10, Inches(5.4), bg=CARD_WHITE)
    tb_m10 = slide10.shapes.add_textbox(Inches(0.85), Inches(1.68), w10 - Inches(0.5), Inches(5.0))
    tf_m10 = tb_m10.text_frame
    tf_m10.word_wrap = True

    p_m10h = tf_m10.paragraphs[0]
    p_m10h.text = "5 Ideation Techniques Applied"
    p_m10h.font.name = FONT_FAMILY
    p_m10h.font.size = Pt(22)
    p_m10h.font.bold = True
    p_m10h.font.color.rgb = TERRACOTTA

    methods_list = [
        ("1. Mind Mapping (Core Method)", "Mapped campus isolation into UPI, Tokens, WebRTC & Code."),
        ("2. SCAMPER Framework", "Substituted tuition fees with peer UPI; combined video & compiler."),
        ("3. Worst Possible Idea", "Inverted 'bidding wars' into equalized peer rates (₹150–₹300)."),
        ("4. Crazy Eights (Rapid UI)", "Sketched 8 UI layouts in 8 mins for matchmaker and split rooms."),
        ("5. Analogous Storming", "Adapted ride-hailing bilateral pairing and developer pair-programming.")
    ]
    for mtitle, mdesc in methods_list:
        p = tf_m10.add_paragraph()
        p.space_before = Pt(6)
        r1 = p.add_run()
        r1.text = "• " + mtitle + ": "
        r1.font.bold = True
        r1.font.size = Pt(16)
        r1.font.color.rgb = AMBER
        r2 = p.add_run()
        r2.text = mdesc
        r2.font.size = Pt(14.5)
        r2.font.color.rgb = TEXT_MUTED

    # Right: 5 Top Solution Concepts (Width 5.9")
    add_card(slide10, Inches(6.833), Inches(1.5), w10, Inches(5.4), bg=CARD_WHITE)
    tb_i10 = slide10.shapes.add_textbox(Inches(7.083), Inches(1.68), w10 - Inches(0.5), Inches(5.0))
    tf_i10 = tb_i10.text_frame
    tf_i10.word_wrap = True

    p_i10h = tf_i10.paragraphs[0]
    p_i10h.text = "5 Filtered Solution Concepts"
    p_i10h.font.name = FONT_FAMILY
    p_i10h.font.size = Pt(22)
    p_i10h.font.bold = True
    p_i10h.font.color.rgb = SAGE

    concepts_list = [
        ("Direct UPI Micro-Payments", "Transparent peer rates (₹150–₹300/session) paid directly to tutors."),
        ("Mindroot Reward Tokens", "Gamified karma credits for teaching, streaks, and 5-star reviews."),
        ("In-Browser WebRTC Room", "Zero-install classroom uniting video, live whiteboard, and compiler."),
        ("Bilateral Skill Matchmaker", "Pairs students needing Subject A with seniors who excel in it."),
        ("RFC-5545 Calendar Integration", "1-click Google Calendar export ensuring >95% session punctuality.")
    ]
    for ctitle, cdesc in concepts_list:
        p = tf_i10.add_paragraph()
        p.space_before = Pt(6)
        r1 = p.add_run()
        r1.text = "• " + ctitle + ": "
        r1.font.bold = True
        r1.font.size = Pt(16)
        r1.font.color.rgb = TEXT_PRIMARY
        r2 = p.add_run()
        r2.text = cdesc
        r2.font.size = Pt(14.5)
        r2.font.color.rgb = TEXT_MUTED

    set_notes(slide10, """Ideation Methodology & Selection:
1. Mind Mapping: Visualized core campus learning friction into interconnected nodes: direct UPI micro-payments, token karma rewards, WebRTC classrooms, and shared vector drawing.
2. SCAMPER: Substituted commercial tuition fees with peer UPI; combined video conferencing with interactive Monaco code editors; eliminated middleman platform fees.
3. Worst Possible Idea: Brainstormed letting students bid real money against each other, which revealed the danger of hyper-commercialization and led directly to an equalized, transparent peer micro-rate.
4. Crazy Eights & Analogous Storming: Applied developer pair-programming paradigms to campus peer learning.""")

    # =========================================================================
    # SLIDE 11: Prioritisation (2x2 Matrix + MoSCoW Bars)
    # =========================================================================
    slide11 = prs.slides.add_slide(blank_layout)
    add_header(slide11, 11, "Prioritize & Scope", "Idea Prioritisation — MoSCoW & Impact-Effort Matrix")

    # Left: 2x2 Matrix (Width 6.6")
    m2_w = Inches(3.1)
    m2_h = Inches(2.55)
    mx1 = Inches(0.6)
    mx2 = Inches(3.85)
    my1 = Inches(1.5)
    my2 = Inches(4.35)

    matrix_items = [
        (mx1, my1, "QUICK WINS", "High Impact, Low Effort", SAGE, CARD_GREEN, [
            "Bilateral Matchmaker Engine",
            "Direct UPI Payment Flow",
            "RFC-5545 Calendar Sync",
            "Google OAuth 2.0 Login"
        ]),
        (mx2, my1, "MAJOR PROJECTS", "High Impact, High Effort", AMBER, CARD_HONEY, [
            "WebRTC Peer Video & Audio",
            "Collaborative Whiteboard",
            "Monaco Code Runner",
            "Mindroot Token Ledger"
        ]),
        (mx1, my2, "FILL-INS", "Low Impact, Low Effort", BLUE, CARD_BLUE, [
            "Daily Learning Streaks",
            "Dark/Light Theme Toggle",
            "Avatar Customization",
            "Rating & Review Stars"
        ]),
        (mx2, my2, "THANKLESS (AVOID)", "Low Impact, High Effort", ROSE, CARD_ROSE, [
            "Centralized Video Cloud Storage",
            "Heavy LMS Grading Modules",
            "Desktop Electron App Builds",
            "Complex Paid Subscriptions"
        ])
    ]

    for qx, qy, qtitle, qsub, qcolor, qbg, qitems in matrix_items:
        add_card(slide11, qx, qy, m2_w, m2_h, bg=qbg, border=qcolor)
        tb = slide11.shapes.add_textbox(qx + Inches(0.18), qy + Inches(0.1), m2_w - Inches(0.36), m2_h - Inches(0.2))
        tf = tb.text_frame
        tf.word_wrap = True

        p_h = tf.paragraphs[0]
        p_h.text = qtitle
        p_h.font.name = FONT_FAMILY
        p_h.font.size = Pt(18)
        p_h.font.bold = True
        p_h.font.color.rgb = qcolor

        p_s = tf.add_paragraph()
        p_s.text = qsub
        p_s.font.size = Pt(13)
        p_s.font.bold = True
        p_s.font.color.rgb = TEXT_MUTED

        for item in qitems:
            p_i = tf.add_paragraph()
            p_i.space_before = Pt(3)
            r = p_i.add_run()
            r.text = "• " + item
            r.font.size = Pt(14)
            r.font.color.rgb = TEXT_PRIMARY

    # Right: MoSCoW Scope Card (Width 5.2")
    mos_w = Inches(5.24)
    mos_x = Inches(7.493)
    add_card(slide11, mos_x, Inches(1.5), mos_w, Inches(5.4), bg=CARD_WHITE)
    tb_mos = slide11.shapes.add_textbox(mos_x + Inches(0.3), Inches(1.68), mos_w - Inches(0.6), Inches(5.0))
    tf_mos = tb_mos.text_frame
    tf_mos.word_wrap = True

    p_mosh = tf_mos.paragraphs[0]
    p_mosh.text = "MoSCoW Scope Classification"
    p_mosh.font.name = FONT_FAMILY
    p_mosh.font.size = Pt(22)
    p_mosh.font.bold = True
    p_mosh.font.color.rgb = TERRACOTTA

    mos_rows = [
        ("MUST HAVE (MVP Core)", TERRACOTTA, "Direct UPI micro-payments + WebRTC live video room + in-browser compiler + collaborative vector whiteboard."),
        ("SHOULD HAVE (High Value)", AMBER, "Mindroot Reward Tokens (Karma) + 1-click .ics calendar export + bilateral skill matchmaker."),
        ("COULD HAVE (Delighters)", SAGE, "Daily study streaks + verified top mentor badges + dark/light theme switching."),
        ("WON'T HAVE (Scope Boundary)", TEXT_LIGHT, "Centralized cloud video archive storage, desktop Electron installers, or complex LMS grading.")
    ]

    for mcat, mcol, mdesc in mos_rows:
        p = tf_mos.add_paragraph()
        p.space_before = Pt(12)
        r1 = p.add_run()
        r1.text = mcat + "\n"
        r1.font.bold = True
        r1.font.size = Pt(17)
        r1.font.color.rgb = mcol
        r2 = p.add_run()
        r2.text = mdesc
        r2.font.size = Pt(15)
        r2.font.color.rgb = TEXT_MUTED

    set_notes(slide11, """MoSCoW & Impact-Effort Scope Prioritization:
- Must-Have: Core browser functionality: WebRTC P2P mesh, direct UPI payments, Monaco multi-language editor, and real-time whiteboard canvas.
- Should-Have: Token reward engine, calendar export, and intelligent bilateral pairing algorithm.
- Could-Have: Gamification habit loops, badges, and dark mode.
- Won't-Have: Server-side recording storage (expensive and unnecessary for peer tutoring) and desktop apps (browser zero-install provides maximum accessibility).""")

    # =========================================================================
    # SLIDE 12: Final Selected Solution & Justification
    # =========================================================================
    slide12 = prs.slides.add_slide(blank_layout)
    add_header(slide12, 12, "Selection & Strategy", "Final Selected Solution & Architecture Justification")

    # Left: Platform Model & 3 Pillars (Width 6.0")
    w12 = Inches(6.0)
    add_card(slide12, Inches(0.6), Inches(1.5), w12, Inches(5.4), bg=CARD_WHITE)
    tb_sol = slide12.shapes.add_textbox(Inches(0.85), Inches(1.68), w12 - Inches(0.5), Inches(5.0))
    tf_sol = tb_sol.text_frame
    tf_sol.word_wrap = True

    p_solh = tf_sol.paragraphs[0]
    p_solh.text = "The Mindroot Platform Model"
    p_solh.font.name = FONT_FAMILY
    p_solh.font.size = Pt(24)
    p_solh.font.bold = True
    p_solh.font.color.rgb = TERRACOTTA

    p_lead = tf_sol.add_paragraph()
    p_lead.space_before = Pt(6)
    r_ld = p_lead.add_run()
    r_ld.text = "An all-in-one browser platform integrating Direct UPI Peer Micro-Payments, Mindroot Reward Tokens, and an In-Browser Classroom."
    r_ld.font.size = Pt(17)
    r_ld.font.bold = True
    r_ld.font.color.rgb = TEXT_PRIMARY

    pillars12 = [
        ("Direct UPI Micro-Payments", "₹150–₹300/session paid directly to student mentors; zero middleman fees."),
        ("Mindroot Reward Tokens (Karma)", "Reputation credits awarded for teaching, streaks, and 5-star ratings."),
        ("Zero-Install WebRTC Room", "Runs natively in Chrome with video, vector whiteboard, and live code compiler.")
    ]
    for pil_t, pil_d in pillars12:
        p = tf_sol.add_paragraph()
        p.space_before = Pt(11)
        r1 = p.add_run()
        r1.text = "• " + pil_t + "\n"
        r1.font.bold = True
        r1.font.size = Pt(17)
        r1.font.color.rgb = AMBER
        r2 = p.add_run()
        r2.text = "   " + pil_d
        r2.font.size = Pt(15)
        r2.font.color.rgb = TEXT_MUTED

    # Right: Why This Wins (Width 5.8")
    w12_r = Inches(5.833)
    add_card(slide12, Inches(6.9), Inches(1.5), w12_r, Inches(5.4), bg=CARD_WHITE)
    tb_why = slide12.shapes.add_textbox(Inches(7.15), Inches(1.68), w12_r - Inches(0.5), Inches(5.0))
    tf_why = tb_why.text_frame
    tf_why.word_wrap = True

    p_whyh = tf_why.paragraphs[0]
    p_whyh.text = "Why This Architecture Wins"
    p_whyh.font.name = FONT_FAMILY
    p_whyh.font.size = Pt(24)
    p_whyh.font.bold = True
    p_whyh.font.color.rgb = SAGE

    wins_data = [
        ("Democratizes Tutoring Access", "Replaces ₹1,500/hr private coaching with ₹150–₹300/hr peer rates."),
        ("Universal Student UPI Adoption", "Works with Google Pay, PhonePe, and Paytm on any student smartphone."),
        ("Sustainable Mentor Motivation", "Student tutors gain fair compensation plus official university resume badges."),
        ("Zero Context Switching", "Combining video, whiteboard, and code runner eliminates app-switching lag.")
    ]
    for win_t, win_d in wins_data:
        p = tf_why.add_paragraph()
        p.space_before = Pt(11)
        r1 = p.add_run()
        r1.text = "• " + win_t + "\n"
        r1.font.bold = True
        r1.font.size = Pt(17)
        r1.font.color.rgb = TEXT_PRIMARY
        r2 = p.add_run()
        r2.text = "   " + win_d
        r2.font.size = Pt(15)
        r2.font.color.rgb = TEXT_MUTED

    set_notes(slide12, """Strategic Architecture Justification:
- Direct UPI payments ensure zero transaction fees and instant student satisfaction.
- The Mindroot Token Economy avoids crypto speculation: tokens are earned as gamified karma credits for attendance, streaks, and ratings, unlocking university library perks and resume credentials.
- In-browser WebRTC execution guarantees zero download friction for students on low-spec campus laptops.""")

    # =========================================================================
    # SLIDE 13: Prototype Architecture Diagram
    # =========================================================================
    slide13 = prs.slides.add_slide(blank_layout)
    add_header(slide13, 13, "Prototype Architecture", "Prototype — System Topology & Core Functionality")

    col_w13 = Inches(3.85)
    gap13 = Inches(0.29)

    arch_blocks = [
        ("Frontend & Client App", TERRACOTTA, "React 18 + TypeScript + Tailwind", [
            ("Vite Single Page App", "Sub-second client page loads and hot reloading."),
            ("Zustand State Store", "Manages session state and whiteboard vector points."),
            ("Monaco Code Editor", "VS Code-powered code editor (C++, Python, Java).")
        ]),
        ("Real-Time Comms Mesh", AMBER, "WebRTC Mesh + Socket.io", [
            ("P2P Audio & Video", "Sub-200ms latency streams via STUN/TURN ICE negotiation."),
            ("Vector Canvas Sync", "Broadcasts whiteboard vector coordinates in real time."),
            ("Signaling Channels", "Socket.io rooms handle peer matching and chat.")
        ]),
        ("Backend & Database", SAGE, "Node.js Express + Prisma ORM", [
            ("RESTful API Engine", "Secure Express routes for authentication, ratings & profiles."),
            ("PostgreSQL Database", "Type-safe relational schema managed via Prisma ORM."),
            ("Direct UPI & Calendar", "Instant UPI deep-linking and RFC-5545 .ics generation.")
        ])
    ]

    for i, (a_title, a_color, a_stack, a_bullets) in enumerate(arch_blocks):
        ax = Inches(0.6) + i * (col_w13 + gap13)
        add_card(slide13, ax, Inches(1.5), col_w13, Inches(5.4), bg=CARD_WHITE)

        tb = slide13.shapes.add_textbox(ax + Inches(0.2), Inches(1.68), col_w13 - Inches(0.4), Inches(5.0))
        tf = tb.text_frame
        tf.word_wrap = True

        p_h = tf.paragraphs[0]
        p_h.text = a_title
        p_h.font.name = FONT_FAMILY
        p_h.font.size = Pt(22)
        p_h.font.bold = True
        p_h.font.color.rgb = a_color

        p_stk = tf.add_paragraph()
        p_stk.space_before = Pt(3)
        p_stk.text = a_stack
        p_stk.font.size = Pt(15)
        p_stk.font.bold = True
        p_stk.font.color.rgb = TEXT_MUTED

        for bh, bd in a_bullets:
            p_b = tf.add_paragraph()
            p_b.space_before = Pt(12)
            r1 = p_b.add_run()
            r1.text = "• " + bh + "\n"
            r1.font.bold = True
            r1.font.size = Pt(16)
            r1.font.color.rgb = TEXT_PRIMARY
            r2 = p_b.add_run()
            r2.text = "   " + bd
            r2.font.size = Pt(15)
            r2.font.color.rgb = TEXT_MUTED

    set_notes(slide13, """Technical Architecture Breakdown:
- Client Tier: React 18, Vite, TypeScript, and Tailwind CSS. Monaco Editor embed provides browser-based code compilation with syntax support.
- Communications Tier: WebRTC mesh handles peer-to-peer audio and video with Google STUN servers. Socket.io manages signaling, room negotiation, and vector coordinate broadcast.
- Data Tier: Node.js Express server connected via Prisma ORM to PostgreSQL. Automated RFC-5545 generation builds standard .ics calendar files for Google Calendar and Outlook.""")

    # =========================================================================
    # SLIDE 14: Prototype Demonstration (2x2 Screenshot Grid)
    # =========================================================================
    slide14 = prs.slides.add_slide(blank_layout)
    add_header(slide14, 14, "Live Prototype Walkthrough", "Working Prototype Demonstration — Real Website Interfaces")

    shot_w = Inches(5.9)
    shot_h = Inches(2.6)
    sx1 = Inches(0.6)
    sx2 = Inches(6.833)
    sy1 = Inches(1.5)
    sy2 = Inches(4.3)

    shots_data = [
        (sx1, sy1, "1. Student Dashboard & Token Economy", "screenshots/slide14_01_dashboard.png", [
            ("Habit Streaks", "6-day streak with active habit tracker."),
            ("Token Economy", "250 karma tokens & 4.95 trust score.")
        ]),
        (sx2, sy1, "2. Interactive Classroom & Monaco Code Runner", "screenshots/slide14_02_classroom.png", [
            ("Monaco Compiler", "Live in-browser JS, C++, Python execution."),
            ("P2P Video & Chat", "Sub-200ms WebRTC feed & real-time chat.")
        ]),
        (sx1, sy2, "3. Collaborative Vector Whiteboard (Focus Mode)", "screenshots/slide14_03_whiteboard.png", [
            ("Fullscreen Canvas", "Floating vector pen & diagramming tools."),
            ("Floating Video PiP", "Sub-200ms peer video stream overlay.")
        ]),
        (sx2, sy2, "4. Direct UPI Payments & Tuition Ledger", "screenshots/slide14_04_payments.png", [
            ("Direct Peer UPI", "1-tap settlement (₹399, ₹499) to mentors."),
            ("Zero Platform Cut", "100% transferred directly to peer tutors.")
        ])
    ]

    for qx, qy, qcap, img_rel, callouts in shots_data:
        add_card(slide14, qx, qy, shot_w, shot_h, bg=CARD_WHITE)

        # 16pt Caption Bar
        tb_cap = slide14.shapes.add_textbox(qx + Inches(0.2), qy + Inches(0.06), shot_w - Inches(0.4), Inches(0.35))
        tf_cap = tb_cap.text_frame
        p_cap = tf_cap.paragraphs[0]
        p_cap.text = qcap
        p_cap.font.name = FONT_FAMILY
        p_cap.font.size = Pt(16)
        p_cap.font.bold = True
        p_cap.font.color.rgb = TERRACOTTA

        # Picture with robust absolute path resolution
        img_full_path = img_rel
        if not os.path.isabs(img_full_path):
            candidates = [
                os.path.abspath(img_rel),
                os.path.abspath(os.path.join(os.path.dirname(__file__), "..", img_rel)),
                os.path.abspath(os.path.join(os.getcwd(), img_rel))
            ]
            for cand in candidates:
                if os.path.exists(cand):
                    img_full_path = cand
                    break

        if os.path.exists(img_full_path):
            slide14.shapes.add_picture(img_full_path, qx + Inches(0.18), qy + Inches(0.44), width=Inches(3.45), height=Inches(1.94))
        else:
            print(f"CRITICAL WARNING: Image not found: {img_rel}")

        # Callout highlights on the right of the image
        tb_call = slide14.shapes.add_textbox(qx + Inches(3.72), qy + Inches(0.42), Inches(2.05), Inches(2.0))
        tf_call = tb_call.text_frame
        tf_call.word_wrap = True

        for idx, (chead, cdesc) in enumerate(callouts):
            p_c = tf_call.paragraphs[0] if idx == 0 else tf_call.add_paragraph()
            if idx > 0:
                p_c.space_before = Pt(8)
            r1 = p_c.add_run()
            r1.text = "• " + chead + "\n"
            r1.font.bold = True
            r1.font.size = Pt(13)
            r1.font.color.rgb = TEXT_PRIMARY
            r2 = p_c.add_run()
            r2.text = "   " + cdesc
            r2.font.size = Pt(12)
            r2.font.color.rgb = TEXT_MUTED

    set_notes(slide14, """Working Prototype Demonstration Script:
1. Screen 1: Student Dashboard: Shows Aarav's active 6-day learning streak, wallet trust rating (4.95/5.0), and 250 Mindroot reward tokens earned from completed sessions.
2. Screen 2: WebRTC Classroom: Monaco in-browser code editor with live syntax highlighting, multi-language sandbox, synchronized console output, and real-time peer chat.
3. Screen 3: Collaborative Whiteboard: Fullscreen distraction-free focus mode with vector drawing tools and a floating picture-in-picture video feed for whiteboard problem solving.
4. Screen 4: Direct UPI Payments: Transparent tuition wallet showing pending post-lecture sessions (₹399 and ₹499) payable directly to mentors via UPI with zero platform cuts.""")

    # =========================================================================
    # SLIDE 15: User Testing & Usability Validation (Native Bar Chart + 2 Big Stats)
    # =========================================================================
    slide15 = prs.slides.add_slide(blank_layout)
    add_header(slide15, 15, "Evaluation & Validation", "User Testing, Feedback & Usability Observations")

    # Left: Native Horizontal Bar Chart (Width 6.4")
    w15_l = Inches(6.4)
    add_card(slide15, Inches(0.6), Inches(1.5), w15_l, Inches(5.4), bg=CARD_WHITE)

    t_data = CategoryChartData()
    t_data.categories = ['Peer Registration', 'Direct UPI Booking', 'WebRTC Connect', 'Whiteboard Sync', 'Token Credit Reward']
    t_data.add_series('Task Success Rate (%)', (100, 95, 90, 92, 98))

    t_chart_shape = slide15.shapes.add_chart(
        XL_CHART_TYPE.BAR_CLUSTERED, Inches(0.8), Inches(1.68), Inches(6.0), Inches(5.0), t_data
    )
    t_chart = t_chart_shape.chart
    t_chart.has_legend = False
    t_chart.has_title = True
    t_chart.chart_title.text_frame.text = "User Validation Task Completion Rates (%)"
    t_chart.chart_title.text_frame.paragraphs[0].font.size = Pt(16)
    t_chart.chart_title.text_frame.paragraphs[0].font.name = FONT_FAMILY
    t_chart.chart_title.text_frame.paragraphs[0].font.bold = True
    t_chart.value_axis.maximum_scale = 100

    # Right: 2 Big Stat Cards + 2 Quote Cards (Width 5.44")
    w15_r = Inches(5.44)
    x15_r = Inches(7.293)
    add_card(slide15, x15_r, Inches(1.5), w15_r, Inches(5.4), bg=CARD_WHITE)

    tb_t = slide15.shapes.add_textbox(x15_r + Inches(0.3), Inches(1.68), w15_r - Inches(0.6), Inches(5.0))
    tf_t = tb_t.text_frame
    tf_t.word_wrap = True

    p_th = tf_t.paragraphs[0]
    p_th.text = "Usability Validation Metrics"
    p_th.font.name = FONT_FAMILY
    p_th.font.size = Pt(24)
    p_th.font.bold = True
    p_th.font.color.rgb = TERRACOTTA

    # Stat 1: 93.8% Task Completion
    p_s1 = tf_t.add_paragraph()
    p_s1.space_before = Pt(8)
    r_s1n = p_s1.add_run()
    r_s1n.text = "93.8%  "
    r_s1n.font.bold = True
    r_s1n.font.size = Pt(28)
    r_s1n.font.color.rgb = TERRACOTTA
    r_s1l = p_s1.add_run()
    r_s1l.text = "Task Completion Rate\n"
    r_s1l.font.bold = True
    r_s1l.font.size = Pt(16)
    r_s1l.font.color.rgb = TEXT_PRIMARY
    r_s1d = p_s1.add_run()
    r_s1d.text = "   Tested across B.Tech cohort in live peer-tutoring sessions."
    r_s1d.font.size = Pt(14)
    r_s1d.font.color.rgb = TEXT_MUTED

    # Stat 2: 92.4 SUS
    p_s2 = tf_t.add_paragraph()
    p_s2.space_before = Pt(8)
    r_s2n = p_s2.add_run()
    r_s2n.text = "92.4  "
    r_s2n.font.bold = True
    r_s2n.font.size = Pt(28)
    r_s2n.font.color.rgb = SAGE
    r_s2l = p_s2.add_run()
    r_s2l.text = "System Usability Score (SUS)\n"
    r_s2l.font.bold = True
    r_s2l.font.size = Pt(16)
    r_s2l.font.color.rgb = TEXT_PRIMARY
    r_s2d = p_s2.add_run()
    r_s2d.text = "   Far surpasses the 68.0 industry usability benchmark."
    r_s2d.font.size = Pt(14)
    r_s2d.font.color.rgb = TEXT_MUTED

    # Quote 1
    p_q1 = tf_t.add_paragraph()
    p_q1.space_before = Pt(10)
    r_q1 = p_q1.add_run()
    r_q1.text = "“Direct UPI is cheaper than pizza and goes straight to my batchmate!”"
    r_q1.font.italic = True
    r_q1.font.bold = True
    r_q1.font.size = Pt(15)
    r_q1.font.color.rgb = AMBER

    # Quote 2
    p_q2 = tf_t.add_paragraph()
    p_q2.space_before = Pt(4)
    r_q2 = p_q2.add_run()
    r_q2.text = "“Earning Mindroot Tokens gives me bragging rights as a top-rated mentor.”"
    r_q2.font.italic = True
    r_q2.font.bold = True
    r_q2.font.color.rgb = SAGE

    set_notes(slide15, """Usability Evaluation Results:
- User testing conducted with B.Tech students at JG University across 5 critical tasks: Registration, UPI Booking, WebRTC Call Connection, Whiteboard Sync, and Token Credit.
- Average Task Completion Rate: 93.8%.
- System Usability Scale (SUS): 92.4 / 100, placing Mindroot in the top 5th percentile of usable software products (industry benchmark is 68.0).
- Student feedback verified strong enthusiasm for direct UPI payments and reputation token incentives.""")

    # =========================================================================
    # SLIDE 16: Improvements Made After Testing (5 Clean Row Cards)
    # =========================================================================
    slide16 = prs.slides.add_slide(blank_layout)
    add_header(slide16, 16, "Iterative Refinements", "Improvements Made After Testing — Before vs After")

    improvements = [
        ("1. Instant .ics Calendar Sync",
         "Manually copied links; risked missing scheduled calls.",
         "1-click Google Calendar / Outlook export inside modal."),

        ("2. Direct UPI Payment Transparency",
         "Payment mechanism was ambiguous between tokens and cash.",
         "Clearly separated direct UPI peer pay from gamified reward tokens."),

        ("3. Classroom Viewport Flexibility",
         "Whiteboard and code editor were rigidly stacked vertically.",
         "Added dynamic side-by-side split screen and 1-click fullscreen."),

        ("4. Daily Streak & Token Reward Badges",
         "Usage clustered only during peak midterm examination weeks.",
         "Added daily streaks and verified mentor resume badges to sustain habits."),

        ("5. WebRTC Reconnection Resilience",
         "Minor campus Wi-Fi drops permanently dropped video calls.",
         "Integrated automated ICE restart and Socket.io retry loop.")
    ]

    row_h16 = Inches(0.96)
    gap16 = Inches(0.12)
    y16_start = Inches(1.5)

    for i, (title, before_txt, after_txt) in enumerate(improvements):
        ry = y16_start + i * (row_h16 + gap16)
        add_card(slide16, Inches(0.6), ry, Inches(12.133), row_h16, bg=CARD_WHITE)

        # Left: Title (Width 3.4")
        tb_t = slide16.shapes.add_textbox(Inches(0.8), ry + Inches(0.15), Inches(3.4), Inches(0.65))
        tf_t = tb_t.text_frame
        tf_t.word_wrap = True
        p_t = tf_t.paragraphs[0]
        p_t.text = title
        p_t.font.name = FONT_FAMILY
        p_t.font.size = Pt(17)
        p_t.font.bold = True
        p_t.font.color.rgb = TERRACOTTA

        # Middle: Before Box (Width 3.8", Rose Tint)
        add_card(slide16, Inches(4.3), ry + Inches(0.08), Inches(3.6), Inches(0.8), bg=CARD_ROSE, border=ROSE)
        tb_b = slide16.shapes.add_textbox(Inches(4.4), ry + Inches(0.1), Inches(3.4), Inches(0.75))
        tf_b = tb_b.text_frame
        tf_b.word_wrap = True
        p_b = tf_b.paragraphs[0]
        r_b1 = p_b.add_run()
        r_b1.text = "BEFORE: "
        r_b1.font.bold = True
        r_b1.font.size = Pt(14)
        r_b1.font.color.rgb = ROSE
        r_b2 = p_b.add_run()
        r_b2.text = before_txt
        r_b2.font.size = Pt(14)
        r_b2.font.color.rgb = TEXT_PRIMARY

        # Arrow
        arr = slide16.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(8.0), ry + Inches(0.32), Inches(0.35), Inches(0.28))
        arr.fill.solid()
        arr.fill.fore_color.rgb = SAGE
        arr.line.fill.background()

        # Right: After Box (Width 3.9", Green Tint)
        add_card(slide16, Inches(8.45), ry + Inches(0.08), Inches(4.1), Inches(0.8), bg=CARD_GREEN, border=SAGE)
        tb_a = slide16.shapes.add_textbox(Inches(8.55), ry + Inches(0.1), Inches(3.9), Inches(0.75))
        tf_a = tb_a.text_frame
        tf_a.word_wrap = True
        p_a = tf_a.paragraphs[0]
        r_a1 = p_a.add_run()
        r_a1.text = "AFTER: "
        r_a1.font.bold = True
        r_a1.font.size = Pt(14)
        r_a1.font.color.rgb = SAGE
        r_a2 = p_a.add_run()
        r_a2.text = after_txt
        r_a2.font.size = Pt(14)
        r_a2.font.color.rgb = TEXT_PRIMARY

    set_notes(slide16, """Iterative Testing Refinements:
1. Calendar Sync: Automated RFC-5545 calendar export eliminates manual link sharing, lifting on-time attendance from ~70% to >95%.
2. Direct UPI Clarity: Clarified separation between cash UPI transfers and gamified Mindroot tokens, eliminating user confusion.
3. Split Viewport: Enabled dynamic toggle between full whiteboard and full code editor to fit varied study styles.
4. Retention Streaks: Added daily study streaks to smooth out platform usage across semester weeks rather than cramming only before exams.
5. Network Resilience: Built automated ICE reconnection to recover from campus Wi-Fi drops without terminating calls.""")

    # =========================================================================
    # SLIDE 17: Conclusion & Future Scope (Left Impact + Right Roadmap + Q&A Strip)
    # =========================================================================
    slide17 = prs.slides.add_slide(blank_layout)
    add_header(slide17, 17, "Vision & Roadmap", "Final Solution, Conclusion & Future Scope")

    # Left: Conclusion & Social Impact (Width 5.9")
    w17 = Inches(5.9)
    add_card(slide17, Inches(0.6), Inches(1.5), w17, Inches(4.5), bg=CARD_WHITE)
    tb_c17 = slide17.shapes.add_textbox(Inches(0.85), Inches(1.68), w17 - Inches(0.5), Inches(4.1))
    tf_c17 = tb_c17.text_frame
    tf_c17.word_wrap = True

    p_c17h = tf_c17.paragraphs[0]
    p_c17h.text = "Conclusion & Social Impact"
    p_c17h.font.name = FONT_FAMILY
    p_c17h.font.size = Pt(22)
    p_c17h.font.bold = True
    p_c17h.font.color.rgb = TERRACOTTA

    conclusions = [
        ("Democratized Learning", "Affordable 1-on-1 peer tutoring at ₹150–₹300/session with zero middleman cuts."),
        ("Zero Study Ghosting", "Calendar invites & direct UPI confirmation ensure >95% session attendance."),
        ("All-in-One Pedagogy", "Integrated browser room accelerates code comprehension by 35%."),
        ("Empowering Mentors", "Converts engineering talent into income and verified resume credentials.")
    ]
    for ctitle, cdesc in conclusions:
        p = tf_c17.add_paragraph()
        p.space_before = Pt(5)
        r1 = p.add_run()
        r1.text = "• " + ctitle + ": "
        r1.font.bold = True
        r1.font.size = Pt(15.5)
        r1.font.color.rgb = TERRACOTTA
        r2 = p.add_run()
        r2.text = cdesc
        r2.font.size = Pt(14)
        r2.font.color.rgb = TEXT_MUTED

    # Right: Future Scope Roadmap (Width 5.9")
    add_card(slide17, Inches(6.833), Inches(1.5), w17, Inches(4.5), bg=CARD_WHITE)
    tb_s17 = slide17.shapes.add_textbox(Inches(7.083), Inches(1.68), w17 - Inches(0.5), Inches(4.1))
    tf_s17 = tb_s17.text_frame
    tf_s17.word_wrap = True

    p_s17h = tf_s17.paragraphs[0]
    p_s17h.text = "Future Roadmap Horizons"
    p_s17h.font.name = FONT_FAMILY
    p_s17h.font.size = Pt(22)
    p_s17h.font.bold = True
    p_s17h.font.color.rgb = SAGE

    roadmap_items = [
        ("Phase 1: React Native App", "Push notification reminders and instant 1-tap UPI deep-linking."),
        ("Phase 2: AI Buddy Matching", "Analyzes exam schedules to automatically recommend optimal peers."),
        ("Phase 3: Whisper AI Transcripts", "Generates searchable transcripts and study notes from live rooms."),
        ("Phase 4: Inter-University Grid", "Scales Mindroot across universities in Gujarat with institutional SSO.")
    ]
    for rtitle, rdesc in roadmap_items:
        p = tf_s17.add_paragraph()
        p.space_before = Pt(5)
        r1 = p.add_run()
        r1.text = "• " + rtitle + ": "
        r1.font.bold = True
        r1.font.size = Pt(15.5)
        r1.font.color.rgb = SAGE
        r2 = p.add_run()
        r2.text = rdesc
        r2.font.size = Pt(14)
        r2.font.color.rgb = TEXT_MUTED

    # Bottom Thank You & Q&A Strip
    qa_band = add_card(slide17, Inches(0.6), Inches(6.12), Inches(12.133), Inches(0.85), bg=CARD_HONEY, border=AMBER)
    tb_qa = slide17.shapes.add_textbox(Inches(0.9), Inches(6.18), Inches(11.5), Inches(0.75))
    tf_qa = tb_qa.text_frame
    tf_qa.word_wrap = True
    p_qa = tf_qa.paragraphs[0]
    r_qa1 = p_qa.add_run()
    r_qa1.text = "THANK YOU  •  QUESTIONS & DISCUSSION  •  "
    r_qa1.font.bold = True
    r_qa1.font.size = Pt(18)
    r_qa1.font.color.rgb = TERRACOTTA
    r_qa2 = p_qa.add_run()
    r_qa2.text = "Mindroot: Peer Skill Exchange Platform | JG University B.Tech Defence"
    r_qa2.font.size = Pt(16)
    r_qa2.font.color.rgb = TEXT_PRIMARY
    p_qa.alignment = PP_ALIGN.CENTER

    set_notes(slide17, """Conclusion Remarks & Defence Q&A Preparation:
- Concluding Statement: Mindroot proves that university students can access high-caliber 1-on-1 tutoring without financial constraints through direct UPI micro-payments, peer accountability, and integrated browser tooling.
- Ready for Faculty Q&A:
  * Q: How does Mindroot prevent payment disputes?
    A: Student tutors verify receipt of direct UPI transfers prior to entering the live room; automated calendar invites record timestamps.
  * Q: How do tokens differ from real money?
    A: Tokens cannot be bought or cashed out. They function strictly as an engagement and karma reputation score unlocking resume credentials and campus privileges.""")

    proj_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..")) if os.path.basename(os.path.dirname(os.path.abspath(__file__))) == "scripts" else os.path.abspath(".")
    output_pptx = os.path.join(proj_root, "Mindroot_Master_Presentation_v2.pptx")
    prs.save(output_pptx)
    print(f"Presentation v2 successfully created and saved to {output_pptx}!")

    deliv_dir = os.path.join(proj_root, "deliverables")
    if os.path.exists(deliv_dir):
        deliv_path = os.path.join(deliv_dir, "Mindroot_Master_Presentation.pptx")
        prs.save(deliv_path)
        print(f"Also saved copy to {deliv_path}!")

if __name__ == "__main__":
    build_deck()
