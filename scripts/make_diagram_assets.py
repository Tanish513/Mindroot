import matplotlib.pyplot as plt
import matplotlib.patches as patches
import numpy as np
import os

os.makedirs('presentation_assets', exist_ok=True)

# Common styling constants for warm, cosy aesthetic
BG_WARM = "#FFFBF5"
CARD_WARM = "#FFFFFF"
BORDER_WARM = "#E7D8C9"
TEXT_DARK = "#292524"
TEXT_MUTED = "#78716C"
TERRACOTTA = "#C2410C"
AMBER = "#D97706"
SAGE = "#059669"
CORAL = "#EA580C"
HONEY = "#F59E0B"
ROSE = "#BE185D"

plt.rcParams['font.sans-serif'] = 'Segoe UI', 'DejaVu Sans', 'Arial'

# -------------------------------------------------------------
# 1. RESEARCH FINDINGS CHARTS (Slide 4)
# -------------------------------------------------------------
fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11, 4.8), dpi=220)
fig.patch.set_facecolor(BG_WARM)

# Subplot 1: Student Barriers (Bar Chart)
categories = ['Cannot Afford\nPaid Tutors', 'Experience\nStudy Ghosting', 'Confused by\nFragmented Tools', 'Want Direct\nPeer Help']
percentages = [78, 67, 74, 88]
colors = [TERRACOTTA, CORAL, AMBER, SAGE]

bars = ax1.bar(categories, percentages, color=colors, width=0.55, edgecolor='#D1BAA2', linewidth=1.2, zorder=3)
ax1.set_facecolor(CARD_WARM)
ax1.set_ylim(0, 105)
ax1.set_ylabel('Percentage of Surveyed Students (%)', fontsize=11, fontweight='bold', color=TEXT_DARK)
ax1.set_title('Primary Student Academic Barriers (Student Surveys & Interviews)', fontsize=12.5, fontweight='bold', color=TEXT_DARK, pad=12)
ax1.grid(axis='y', linestyle='--', alpha=0.5, color='#D1BAA2', zorder=1)

for bar in bars:
    yval = bar.get_height()
    ax1.text(bar.get_x() + bar.get_width()/2.0, yval + 2.5, f'{yval}%', ha='center', va='bottom', fontsize=11, fontweight='bold', color=TEXT_DARK)

for spine in ax1.spines.values():
    spine.set_edgecolor(BORDER_WARM)
    spine.set_linewidth(1.2)

# Subplot 2: Willingness to Teach vs Learn (Donut Chart)
sizes = [84, 16]
donut_colors = [SAGE, '#E2D4C3']
wedges, texts, autotexts = ax2.pie(sizes, labels=['Willing to Teach\nKnown Skills (84%)', 'Unsure / Only Learn\n(16%)'],
                                  colors=donut_colors, autopct='%1.0f%%', pctdistance=0.75,
                                  startangle=140, textprops={'fontsize': 10.5, 'fontweight': 'bold', 'color': TEXT_DARK},
                                  wedgeprops={'width': 0.45, 'edgecolor': CARD_WARM, 'linewidth': 2})

for autotext in autotexts:
    autotext.set_color('white')
    autotext.set_fontweight('bold')
    autotext.set_fontsize(11.5)

ax2.set_title('Campus Willingness to Reciprocate Knowledge', fontsize=12.5, fontweight='bold', color=TEXT_DARK, pad=12)

plt.tight_layout()
plt.savefig('presentation_assets/research_charts.png', dpi=220, bbox_inches='tight')
plt.close()
print("Saved research_charts.png")


# -------------------------------------------------------------
# 2. USER JOURNEY MAP (Slide 7)
# -------------------------------------------------------------
fig, ax = plt.subplots(figsize=(12, 5.2), dpi=220)
fig.patch.set_facecolor(BG_WARM)
ax.set_facecolor(CARD_WARM)

stages = ['1. Awareness\n(Problem Trigger)', '2. Discovery\n(Search Peer)', '3. Direct UPI Booking\n(₹150-₹300 Slot)', '4. Live Classroom\n(P2P Learning)', '5. Completion\n(Tokens + Review)']
x = np.arange(len(stages))
emotions = [2, 3.8, 4.3, 4.8, 5.0] # 1=low/anxious, 5=delighted

# Plot sentiment curve
ax.plot(x, emotions, marker='o', markersize=14, linewidth=3.5, color=CORAL, zorder=4)
ax.fill_between(x, emotions, 1, color='#FED7AA', alpha=0.35, zorder=2)

# Stage descriptions
stage_details = [
    "Frustrated with DSA;\nPrivate tutors ask ₹1,500/hr;\nStudy groups lack focus.",
    "Opens Mindroot on web;\nMatches 4th-year peer mentor;\nReviews ratings & credentials.",
    "Selects 6:00 PM slot;\nPays ₹200 directly via UPI;\nInstant .ics calendar sync.",
    "Enters WebRTC classroom;\nDraws binary trees on board\n& runs code together.",
    "Gains Mindroot Reward Tokens;\nRates mentor 5 stars;\nUnlocks study perks!"
]

for idx, (px, py, txt) in enumerate(zip(x, emotions, stage_details)):
    ax.text(px, py + 0.22, f"{py:.1f} / 5.0", ha='center', va='bottom', fontsize=11, fontweight='bold', color=TERRACOTTA)
    ax.text(px, py - 0.75, txt, ha='center', va='top', fontsize=9.2, color=TEXT_DARK, bbox=dict(boxstyle="round,pad=0.5", facecolor="#FFFBEB", edgecolor=BORDER_WARM, alpha=0.9))

ax.set_xticks(x)
ax.set_xticklabels(stages, fontsize=10.5, fontweight='bold', color=TEXT_DARK)
ax.set_ylim(0.8, 5.8)
ax.set_yticks([1, 2, 3, 4, 5])
ax.set_yticklabels(['Severely Frustrated', 'Anxious', 'Neutral / Curious', 'Satisfied', 'Delighted & Empowered'], fontsize=9.5, fontweight='bold', color=TEXT_MUTED)
ax.set_title('End-to-End User Experience & Emotional Curve Across Learning Lifecycle', fontsize=13, fontweight='bold', color=TEXT_DARK, pad=15)
ax.grid(axis='y', linestyle='--', alpha=0.5, color='#D1BAA2', zorder=1)

for spine in ax.spines.values():
    spine.set_edgecolor(BORDER_WARM)
    spine.set_linewidth(1.2)

plt.tight_layout()
plt.savefig('presentation_assets/user_journey_chart.png', dpi=220, bbox_inches='tight')
plt.close()
print("Saved user_journey_chart.png")


# -------------------------------------------------------------
# 3. USABILITY TESTING METRICS (Slide 15)
# -------------------------------------------------------------
fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11, 4.8), dpi=220)
fig.patch.set_facecolor(BG_WARM)

# Subplot 1: Task Success Rate
tasks = ['Peer Registration', 'Direct UPI Booking', 'WebRTC Connect', 'Whiteboard Sync', 'Token Credit Reward']
rates = [100, 95, 90, 92, 98]
colors = [SAGE, SAGE, AMBER, SAGE, SAGE]

bars = ax1.barh(tasks, rates, color=colors, height=0.55, edgecolor='#D1BAA2', linewidth=1.2, zorder=3)
ax1.set_facecolor(CARD_WARM)
ax1.set_xlim(0, 115)
ax1.set_xlabel('Task Completion Rate (%)', fontsize=11, fontweight='bold', color=TEXT_DARK)
ax1.set_title('User Validation Task Success Rates', fontsize=12.5, fontweight='bold', color=TEXT_DARK, pad=12)
ax1.grid(axis='x', linestyle='--', alpha=0.5, color='#D1BAA2', zorder=1)

for bar in bars:
    wval = bar.get_width()
    ax1.text(wval + 2, bar.get_y() + bar.get_height()/2.0, f'{wval}%', ha='left', va='center', fontsize=11, fontweight='bold', color=TEXT_DARK)

for spine in ax1.spines.values():
    spine.set_edgecolor(BORDER_WARM)
    spine.set_linewidth(1.2)

# Subplot 2: System Usability Score Gauge / Bar
metrics = ['Standard\nBenchmark', 'Mindroot\nTarget', 'Achieved\nScore']
scores = [68.0, 80.0, 92.4]
bar_colors = ['#A8A29E', AMBER, TERRACOTTA]

bars2 = ax2.bar(metrics, scores, color=bar_colors, width=0.5, edgecolor='#D1BAA2', linewidth=1.2, zorder=3)
ax2.set_facecolor(CARD_WARM)
ax2.set_ylim(0, 110)
ax2.set_ylabel('System Usability Scale (SUS / 100)', fontsize=11, fontweight='bold', color=TEXT_DARK)
ax2.set_title('SUS Usability Score Evaluation', fontsize=12.5, fontweight='bold', color=TEXT_DARK, pad=12)
ax2.grid(axis='y', linestyle='--', alpha=0.5, color='#D1BAA2', zorder=1)

for bar in bars2:
    yval = bar.get_height()
    ax2.text(bar.get_x() + bar.get_width()/2.0, yval + 2.5, f'{yval:.1f}', ha='center', va='bottom', fontsize=11, fontweight='bold', color=TEXT_DARK)

for spine in ax2.spines.values():
    spine.set_edgecolor(BORDER_WARM)
    spine.set_linewidth(1.2)

plt.tight_layout()
plt.savefig('presentation_assets/testing_metrics.png', dpi=220, bbox_inches='tight')
plt.close()
print("Saved testing_metrics.png")
