import matplotlib.pyplot as plt
import numpy as np
import os

os.makedirs('presentation_v3_assets', exist_ok=True)

# Styling constants matching presentation
BG_COLOR = "#FAFAF9"
CARD_WHITE = "#FFFFFF"
BORDER_LIGHT = "#E5E7EB"
TEXT_DARK = "#1F2937"
TEXT_MUTED = "#4B5563"
ORANGE = "#EA580C"
TEAL = "#0D9488"
ORANGE_LIGHT = "#FED7AA"
TEAL_LIGHT = "#CCFBF1"

plt.rcParams['font.sans-serif'] = 'Calibri', 'Arial', 'DejaVu Sans'
plt.rcParams['font.family'] = 'sans-serif'

# -------------------------------------------------------------
# 1. RESEARCH FINDINGS: HORIZONTAL BAR CHART (Slide 6)
# -------------------------------------------------------------
fig, ax = plt.subplots(figsize=(6.2, 4.8), dpi=220)
fig.patch.set_facecolor(CARD_WHITE)
ax.set_facecolor(CARD_WHITE)

categories = [
    'Cannot Afford\nPaid Tutors',
    'Experience Study\nBuddy Ghosting',
    'Confused by\nFragmented Tools',
    'Want Direct\nPeer Help'
]
percentages = [78, 67, 74, 88]
colors = [ORANGE, TEAL, ORANGE, TEAL]

y_pos = np.arange(len(categories))
bars = ax.barh(y_pos, percentages, color=colors, height=0.55, edgecolor=BORDER_LIGHT, linewidth=1, zorder=3)

ax.set_xlim(0, 100)
ax.set_yticks(y_pos)
ax.set_yticklabels(categories, fontsize=12, fontweight='bold', color=TEXT_DARK)
ax.set_xlabel('Surveyed Student Percentage (%)', fontsize=12, fontweight='bold', color=TEXT_DARK)
ax.grid(axis='x', linestyle='--', alpha=0.6, color='#E5E7EB', zorder=1)
ax.set_axisbelow(True)

for spine in ['top', 'right', 'left']:
    ax.spines[spine].set_visible(False)
ax.spines['bottom'].set_color(BORDER_LIGHT)
ax.spines['bottom'].set_linewidth(1.2)

for bar in bars:
    w = bar.get_width()
    ax.text(w + 1.5, bar.get_y() + bar.get_height()/2.0, f'{w}%', ha='left', va='center', fontsize=12, fontweight='bold', color=TEXT_DARK)

plt.title('Campus Survey Barriers & Preferences', fontsize=14, fontweight='bold', color=TEXT_DARK, pad=15)
plt.tight_layout()
plt.savefig('presentation_v3_assets/research_chart.png', dpi=220, bbox_inches='tight')
plt.close()
print("Saved research_chart.png")

# -------------------------------------------------------------
# 2. USER JOURNEY EMOTION LINE CHART (Slide 10)
# -------------------------------------------------------------
fig, ax = plt.subplots(figsize=(12.0, 2.3), dpi=220)
fig.patch.set_facecolor(CARD_WHITE)
ax.set_facecolor(CARD_WHITE)

stages = ['1. Awareness', '2. Discovery', '3. UPI Booking', '4. Live Class', '5. Completion']
x = np.arange(len(stages))
emotions = [2.0, 3.8, 4.3, 4.8, 5.0]

ax.plot(x, emotions, marker='o', markersize=10, linewidth=3, color=ORANGE, zorder=4)
ax.fill_between(x, emotions, 1.0, color=ORANGE_LIGHT, alpha=0.3, zorder=2)

for px, py in zip(x, emotions):
    ax.text(px, py + 0.35, f"{py:.1f} / 5.0", ha='center', va='bottom', fontsize=12, fontweight='bold', color=ORANGE)

ax.set_xticks(x)
ax.set_xticklabels(stages, fontsize=12, fontweight='bold', color=TEXT_DARK)
ax.set_ylim(1.0, 6.0)
ax.set_yticks([2, 3, 4, 5])
ax.set_yticklabels(['Frustrated', 'Curious', 'Confident', 'Delighted'], fontsize=11, color=TEXT_MUTED)
ax.grid(axis='y', linestyle='--', alpha=0.5, color='#E5E7EB', zorder=1)

for spine in ['top', 'right', 'left']:
    ax.spines[spine].set_visible(False)
ax.spines['bottom'].set_color(BORDER_LIGHT)

plt.tight_layout()
plt.savefig('presentation_v3_assets/journey_curve.png', dpi=220, bbox_inches='tight')
plt.close()
print("Saved journey_curve.png")

# -------------------------------------------------------------
# 3. USABILITY TESTING METRICS (Slide 23)
# -------------------------------------------------------------
fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.5, 4.6), dpi=220)
fig.patch.set_facecolor(CARD_WHITE)

# Subplot 1: Task Success Rates (0-100)
tasks = ['Registration', 'UPI Booking', 'Class Connect', 'Whiteboard Sync', 'Token Credit']
rates = [100, 95, 90, 92, 98]
bar_colors = [TEAL, TEAL, ORANGE, TEAL, TEAL]

ax1.set_facecolor(CARD_WHITE)
y_pos1 = np.arange(len(tasks))
bars1 = ax1.barh(y_pos1, rates, color=bar_colors, height=0.52, edgecolor=BORDER_LIGHT, linewidth=1, zorder=3)
ax1.set_xlim(0, 100)
ax1.set_yticks(y_pos1)
ax1.set_yticklabels(tasks, fontsize=12, fontweight='bold', color=TEXT_DARK)
ax1.set_xlabel('Task Completion Rate (%)', fontsize=12, fontweight='bold', color=TEXT_DARK)
ax1.set_title('Task Success Rates (Starts at 0%)', fontsize=13, fontweight='bold', color=TEXT_DARK, pad=12)
ax1.grid(axis='x', linestyle='--', alpha=0.5, color='#E5E7EB', zorder=1)

for spine in ['top', 'right', 'left']:
    ax1.spines[spine].set_visible(False)
ax1.spines['bottom'].set_color(BORDER_LIGHT)

for bar in bars1:
    w = bar.get_width()
    ax1.text(w - 7 if w > 90 else w + 1.5, bar.get_y() + bar.get_height()/2.0, f'{w}%',
             ha='center' if w > 90 else 'left', va='center', fontsize=11, fontweight='bold',
             color='white' if w > 90 else TEXT_DARK)

# Subplot 2: SUS Score (Starts strictly at 0!)
sus_labels = ['Industry Benchmark', 'Target Threshold', 'Mindroot Achieved']
sus_scores = [68.0, 80.0, 92.4]
sus_colors = ['#9CA3AF', TEAL, ORANGE]

ax2.set_facecolor(CARD_WHITE)
y_pos2 = np.arange(len(sus_labels))
bars2 = ax2.barh(y_pos2, sus_scores, color=sus_colors, height=0.52, edgecolor=BORDER_LIGHT, linewidth=1, zorder=3)
ax2.set_xlim(0, 100)
ax2.set_yticks(y_pos2)
ax2.set_yticklabels(sus_labels, fontsize=12, fontweight='bold', color=TEXT_DARK)
ax2.set_xlabel('System Usability Scale (SUS / 100)', fontsize=12, fontweight='bold', color=TEXT_DARK)
ax2.set_title('SUS Score vs Benchmark (Starts at 0)', fontsize=13, fontweight='bold', color=TEXT_DARK, pad=12)
ax2.grid(axis='x', linestyle='--', alpha=0.5, color='#E5E7EB', zorder=1)

for spine in ['top', 'right', 'left']:
    ax2.spines[spine].set_visible(False)
ax2.spines['bottom'].set_color(BORDER_LIGHT)

for bar in bars2:
    w = bar.get_width()
    ax2.text(w - 7 if w > 75 else w + 1.5, bar.get_y() + bar.get_height()/2.0, f'{w:.1f}',
             ha='center' if w > 75 else 'left', va='center', fontsize=11, fontweight='bold',
             color='white' if w > 75 else TEXT_DARK)

plt.tight_layout()
plt.savefig('presentation_v3_assets/usability_chart.png', dpi=220, bbox_inches='tight')
plt.close()
print("Saved usability_chart.png")
